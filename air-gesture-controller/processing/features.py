"""Aspect-ratio correction, palm-span normalization, One Euro filtering & feature extraction."""

from __future__ import annotations

import math
from collections import deque
from typing import Deque, Optional, Tuple

from config.loader import ActiveZoneConfig, FilterConfig, VisionConfig
from core.types import FeatureVector, HandObservation, LandmarkPoint
from gestures.poses import classify_pose
from processing.one_euro import OneEuroFilter


def _aspect_dist(a: LandmarkPoint, b: LandmarkPoint, aspect: float) -> float:
    return math.hypot((a.x - b.x) * aspect, a.y - b.y)


def _finger_extended(
    lms: Tuple[LandmarkPoint, ...],
    tip_id: int,
    pip_id: int,
    mcp_id: int,
    aspect: float,
) -> bool:
    """Scale-invariant finger extension check comparing wrist-to-tip vs wrist-to-PIP."""
    wrist = lms[0]
    d_tip = _aspect_dist(lms[tip_id], wrist, aspect)
    d_pip = _aspect_dist(lms[pip_id], wrist, aspect)
    d_mcp = _aspect_dist(lms[mcp_id], wrist, aspect)
    return d_tip > d_pip * 1.12 and d_tip > d_mcp * 1.25


def _thumb_extended(lms: Tuple[LandmarkPoint, ...], aspect: float, palm_span: float) -> bool:
    """Scale-invariant thumb extension measuring distance from thumb tip (4) to pinky MCP (17) & index MCP (5)."""
    d_to_pinky = _aspect_dist(lms[4], lms[17], aspect) / max(1e-4, palm_span)
    d_to_index_mcp = _aspect_dist(lms[4], lms[5], aspect) / max(1e-4, palm_span)
    d_ip_to_pinky = _aspect_dist(lms[3], lms[17], aspect) / max(1e-4, palm_span)
    return d_to_pinky > d_ip_to_pinky * 1.12 and d_to_index_mcp > 0.52


class FeatureProcessor:
    """Converts raw HandObservations into filtered, scale- & aspect-invariant FeatureVectors."""

    def __init__(
        self,
        filter_cfg: FilterConfig,
        active_zone: ActiveZoneConfig,
        vision_cfg: VisionConfig,
        wave_window_ms: int = 300,
    ) -> None:
        self._filter_cfg = filter_cfg
        self._active_zone = active_zone
        self._vision_cfg = vision_cfg
        self._wave_window_ms = int(wave_window_ms)

        self._f_palm_x = OneEuroFilter(filter_cfg.min_cutoff, filter_cfg.beta, filter_cfg.d_cutoff)
        self._f_palm_y = OneEuroFilter(filter_cfg.min_cutoff, filter_cfg.beta, filter_cfg.d_cutoff)
        self._f_pinch = OneEuroFilter(filter_cfg.min_cutoff, filter_cfg.pinch_beta, filter_cfg.d_cutoff)
        self._f_pinch_y = OneEuroFilter(filter_cfg.min_cutoff, filter_cfg.beta, filter_cfg.d_cutoff)

        # Rolling history: (timestamp_ms, palm_ax, palm_ay, palm_span)
        self._motion_history: Deque[Tuple[int, float, float, float]] = deque(maxlen=60)
        self._consecutive_dropouts = 0
        self._last_reliable_span = 0.0

    @property
    def consecutive_dropouts(self) -> int:
        return self._consecutive_dropouts

    def update_filter_cutoff(self, min_cutoff: float) -> None:
        for flt in (self._f_palm_x, self._f_palm_y, self._f_pinch, self._f_pinch_y):
            flt.min_cutoff = float(min_cutoff)

    def reset_state(self) -> None:
        """Immediately flush all One Euro histories and velocity ring buffers."""
        self._f_palm_x.reset()
        self._f_palm_y.reset()
        self._f_pinch.reset()
        self._f_pinch_y.reset()
        self._motion_history.clear()
        self._last_reliable_span = 0.0

    def record_dropout(self) -> bool:
        """Track missing/unreliable frame. Returns True when dropout triggers a full state flush."""
        self._consecutive_dropouts += 1
        if self._consecutive_dropouts > self._filter_cfg.dropout_reset_frames:
            self.reset_state()
            return True
        return False

    def process(self, obs: Optional[HandObservation]) -> Tuple[Optional[FeatureVector], bool]:
        """Process one observation. Returns (FeatureVector | None, did_dropout_reset)."""
        if obs is None or not obs.is_valid or len(obs.landmarks) < 21:
            return None, self.record_dropout()

        # Confidence gates reject low-light noise bursts cleanly.
        if (
            obs.detection_confidence < self._vision_cfg.min_hand_detection_confidence
            or obs.presence_confidence < self._vision_cfg.min_hand_presence_confidence
            or obs.tracking_confidence < self._vision_cfg.min_tracking_confidence
        ):
            return None, self.record_dropout()

        lms = obs.landmarks
        aspect = float(obs.frame_width) / max(1.0, float(obs.frame_height))
        palm_span = _aspect_dist(lms[0], lms[9], aspect)

        if palm_span < self._vision_cfg.min_palm_span:
            return None, self.record_dropout()

        # If recovering right after a dropout reset, history is already clear so re-entry velocity = 0.
        self._consecutive_dropouts = 0
        self._last_reliable_span = palm_span

        # Palm center from stable metacarpal anchor landmarks.
        palm_ids = (0, 5, 9, 13, 17)
        cx_raw = sum(lms[i].x for i in palm_ids) / len(palm_ids)
        cy_raw = sum(lms[i].y for i in palm_ids) / len(palm_ids)

        in_zone = (
            self._active_zone.x_min <= cx_raw <= self._active_zone.x_max
            and self._active_zone.y_min <= cy_raw <= self._active_zone.y_max
        )

        # Aspect-corrected filtered palm coordinates.
        cx_ax = self._f_palm_x.filter(cx_raw * aspect, obs.timestamp_ms)
        cy_ay = self._f_palm_y.filter(cy_raw, obs.timestamp_ms)

        # Scale- and aspect-invariant pinch ratio (Thumb Tip 4 <-> Index Tip 8 / Palm Span 0->9).
        pinch_ratio_raw = _aspect_dist(lms[4], lms[8], aspect) / palm_span
        pinch_ratio = self._f_pinch.filter(pinch_ratio_raw, obs.timestamp_ms)
        pinch_mid_y_raw = 0.5 * (lms[4].y + lms[8].y)
        pinch_mid_y = self._f_pinch_y.filter(pinch_mid_y_raw, obs.timestamp_ms)

        # Update rolling motion window for velocity & wave displacement (in palm spans).
        self._motion_history.append((obs.timestamp_ms, cx_ax, cy_ay, palm_span))
        cutoff_ms = obs.timestamp_ms - self._wave_window_ms
        while len(self._motion_history) > 2 and self._motion_history[0][0] < cutoff_ms:
            self._motion_history.popleft()

        vel_x = 0.0
        vel_y = 0.0
        disp_x = 0.0
        disp_y = 0.0
        if len(self._motion_history) >= 2:
            t0, x0, y0, _ = self._motion_history[0]
            t1, x1, y1, _ = self._motion_history[-1]
            dt_sec = (t1 - t0) / 1000.0
            if dt_sec >= 0.015:
                disp_x = (x1 - x0) / palm_span
                disp_y = (y1 - y0) / palm_span
                vel_x = disp_x / dt_sec
                vel_y = disp_y / dt_sec

        fingers = (
            _thumb_extended(lms, aspect, palm_span),
            _finger_extended(lms, 8, 6, 5, aspect),
            _finger_extended(lms, 12, 10, 9, aspect),
            _finger_extended(lms, 16, 14, 13, aspect),
            _finger_extended(lms, 20, 18, 17, aspect),
        )
        spread_ratio = _aspect_dist(lms[8], lms[20], aspect) / palm_span
        pose_name = classify_pose(fingers, pinch_ratio, engage_ratio=0.28)

        return (
            FeatureVector(
                timestamp_ms=obs.timestamp_ms,
                palm_span=palm_span,
                palm_center_x=cx_raw,
                palm_center_y=cy_raw,
                palm_center_ax=cx_ax,
                palm_center_ay=cy_ay,
                in_active_zone=in_zone,
                pinch_ratio=pinch_ratio,
                pinch_ratio_raw=pinch_ratio_raw,
                pinch_mid_y=pinch_mid_y,
                vel_x=vel_x,
                vel_y=vel_y,
                displacement_x=disp_x,
                displacement_y=disp_y,
                fingers_extended=fingers,
                spread_ratio=spread_ratio,
                pose_name=pose_name,
                is_reliable=True,
            ),
            False,
        )
