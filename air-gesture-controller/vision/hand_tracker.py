"""MediaPipe Tasks Hand Landmarker wrapper (strictly NO legacy solutions.hands)."""

from __future__ import annotations

import logging
import math
import threading
from pathlib import Path
from typing import Any, List, Optional, Tuple

from config.loader import ActiveZoneConfig, VisionConfig
from core.types import FramePacket, HandObservation, LandmarkPoint

logger = logging.getLogger(__name__)


def _palm_span_aspect(landmarks: Tuple[LandmarkPoint, ...], width: int, height: int) -> float:
    aspect = float(width) / max(1.0, float(height))
    dx = (landmarks[9].x - landmarks[0].x) * aspect
    dy = landmarks[9].y - landmarks[0].y
    return math.hypot(dx, dy)


def _palm_center(landmarks: Tuple[LandmarkPoint, ...]) -> Tuple[float, float]:
    ids = (0, 5, 9, 13, 17)
    cx = sum(landmarks[i].x for i in ids) / len(ids)
    cy = sum(landmarks[i].y for i in ids) / len(ids)
    return cx, cy


def select_owned_hand(
    observations: List[HandObservation],
    active_zone: ActiveZoneConfig,
    min_palm_span: float,
    min_detection_conf: float,
    min_presence_conf: float,
) -> Optional[HandObservation]:
    """Single-hand ownership selector: prioritizes hands inside the active zone, then largest palm span."""
    candidates: List[Tuple[int, float, HandObservation]] = []
    for obs in observations:
        if not obs.is_valid or len(obs.landmarks) < 21:
            continue
        if obs.detection_confidence < min_detection_conf:
            continue
        if obs.presence_confidence < min_presence_conf:
            continue
        span = _palm_span_aspect(obs.landmarks, obs.frame_width, obs.frame_height)
        if span < min_palm_span:
            continue
        cx, cy = _palm_center(obs.landmarks)
        in_zone = (
            active_zone.x_min <= cx <= active_zone.x_max
            and active_zone.y_min <= cy <= active_zone.y_max
        )
        # Prioritize active-zone hands strictly over background hands, tie-break by palm span.
        candidates.append((1 if in_zone else 0, span, obs))

    if not candidates:
        return None
    candidates.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return candidates[0][2]


class HandTracker:
    """Lifecycle-managed MediaPipe Tasks HandLandmarker supporting VIDEO and LIVE_STREAM modes."""

    def __init__(
        self,
        vision_cfg: VisionConfig,
        active_zone: ActiveZoneConfig,
        base_dir: Optional[Path] = None,
    ) -> None:
        self._cfg = vision_cfg
        self._active_zone = active_zone
        self._base_dir = base_dir or Path(__file__).resolve().parent.parent
        self._landmarker: Any = None
        self._mp: Any = None
        self._last_timestamp_ms = -1
        self._stream_lock = threading.Lock()
        self._latest_stream_obs: Optional[HandObservation] = None
        self._running_mode = vision_cfg.running_mode.upper()

    @property
    def model_path(self) -> Path:
        candidate = Path(self._cfg.model_path)
        return candidate if candidate.is_absolute() else (self._base_dir / candidate)

    def start(self) -> None:
        if not self.model_path.is_file():
            raise FileNotFoundError(
                f"Missing MediaPipe Tasks model bundle at '{self.model_path}'. "
                "Run: python models/fetch_model.py"
            )

        import mediapipe as mp
        from mediapipe.tasks import python as mp_python
        from mediapipe.tasks.python import vision as mp_vision

        self._mp = mp
        base_options = mp_python.BaseOptions(model_asset_path=str(self.model_path))

        if self._running_mode == "LIVE_STREAM":
            mode = mp_vision.RunningMode.LIVE_STREAM
            options = mp_vision.HandLandmarkerOptions(
                base_options=base_options,
                running_mode=mode,
                num_hands=self._cfg.num_hands,
                min_hand_detection_confidence=self._cfg.min_hand_detection_confidence,
                min_hand_presence_confidence=self._cfg.min_hand_presence_confidence,
                min_tracking_confidence=self._cfg.min_tracking_confidence,
                result_callback=self._on_live_result,
            )
        else:
            mode = mp_vision.RunningMode.VIDEO
            options = mp_vision.HandLandmarkerOptions(
                base_options=base_options,
                running_mode=mode,
                num_hands=self._cfg.num_hands,
                min_hand_detection_confidence=self._cfg.min_hand_detection_confidence,
                min_hand_presence_confidence=self._cfg.min_hand_presence_confidence,
                min_tracking_confidence=self._cfg.min_tracking_confidence,
            )

        self._landmarker = mp_vision.HandLandmarker.create_from_options(options)
        self._last_timestamp_ms = -1
        logger.info("MediaPipe Tasks HandLandmarker started in %s mode", self._running_mode)

    def _safe_timestamp_ms(self, ts_ms: int) -> int:
        # Strictly monotonic guard prevents MediaPipe VIDEO/LIVE_STREAM crashes.
        if ts_ms <= self._last_timestamp_ms:
            ts_ms = self._last_timestamp_ms + 1
        self._last_timestamp_ms = ts_ms
        return ts_ms

    def _convert_result(self, result: Any, ts_ms: int, width: int, height: int) -> Optional[HandObservation]:
        hand_list = getattr(result, "hand_landmarks", None) or []
        handedness_list = getattr(result, "handedness", None) or []
        observations: List[HandObservation] = []

        for idx, lms in enumerate(hand_list):
            points = tuple(LandmarkPoint(x=float(p.x), y=float(p.y), z=float(p.z)) for p in lms)
            handed_label = "Right"
            score = 1.0
            if idx < len(handedness_list) and handedness_list[idx]:
                cat = handedness_list[idx][0]
                handed_label = str(getattr(cat, "category_name", "Right") or "Right")
                score = float(getattr(cat, "score", 1.0) or 1.0)

            observations.append(
                HandObservation(
                    timestamp_ms=ts_ms,
                    frame_width=width,
                    frame_height=height,
                    landmarks=points,
                    handedness=handed_label,
                    detection_confidence=score,
                    presence_confidence=score,
                    tracking_confidence=score,
                    is_valid=True,
                )
            )

        return select_owned_hand(
            observations=observations,
            active_zone=self._active_zone,
            min_palm_span=self._cfg.min_palm_span,
            min_detection_conf=self._cfg.min_hand_detection_confidence,
            min_presence_conf=self._cfg.min_hand_presence_confidence,
        )

    def _on_live_result(self, result: Any, output_image: Any, timestamp_ms: int) -> None:
        width = getattr(output_image, "width", 1280)
        height = getattr(output_image, "height", 720)
        obs = self._convert_result(result, int(timestamp_ms), int(width), int(height))
        with self._stream_lock:
            self._latest_stream_obs = obs

    def detect(self, frame: FramePacket) -> Optional[HandObservation]:
        if self._landmarker is None or frame.image_rgb is None:
            return None

        ts_ms = self._safe_timestamp_ms(frame.timestamp_ms)
        mp_image = self._mp.Image(image_format=self._mp.ImageFormat.SRGB, data=frame.image_rgb)

        if self._running_mode == "LIVE_STREAM":
            self._landmarker.detect_async(mp_image, ts_ms)
            with self._stream_lock:
                return self._latest_stream_obs

        result = self._landmarker.detect_for_video(mp_image, ts_ms)
        return self._convert_result(result, ts_ms, frame.width, frame.height)

    def close(self) -> None:
        if self._landmarker is not None:
            try:
                self._landmarker.close()
            finally:
                self._landmarker = None

    def __enter__(self) -> "HandTracker":
        self.start()
        return self

    def __exit__(self, *_exc: object) -> None:
        self.close()
