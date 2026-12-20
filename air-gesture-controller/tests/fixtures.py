"""Synthetic anonymized 21-landmark hand fixtures for deterministic offline QA replay."""

from __future__ import annotations

import math
from typing import Tuple

from core.types import HandObservation, LandmarkPoint


def make_hand(
    timestamp_ms: int,
    palm_cx: float = 0.50,
    palm_cy: float = 0.62,
    palm_span: float = 0.16,
    frame_width: int = 1280,
    frame_height: int = 720,
    pinch_ratio: float = 0.72,
    fingers: Tuple[bool, bool, bool, bool, bool] = (True, True, True, True, True),
    confidence: float = 0.92,
    handedness: str = "Right",
) -> HandObservation:
    """Build a geometrically consistent 21-landmark observation scaled by palm_span.

    `palm_span` is expressed in aspect-corrected normalized units (same metric as `0->9`).
    `pinch_ratio` sets the exact aspect-corrected distance between Thumb Tip (4) and Index Tip (8)
    relative to `palm_span`.
    """
    aspect = float(frame_width) / max(1.0, float(frame_height))
    inv_aspect = 1.0 / aspect

    def pt(dx_ps: float, dy_ps: float) -> LandmarkPoint:
        # dx_ps, dy_ps are palm-span offsets relative to palm center.
        x = palm_cx + (dx_ps * palm_span) * inv_aspect
        y = palm_cy + (dy_ps * palm_span)
        return LandmarkPoint(x=x, y=y, z=0.0)

    # Canonical metacarpal base geometry so avg(0,5,9,13,17) ≈ (palm_cx, palm_cy) and |0->9| == palm_span.
    wrist = pt(0.0, 0.58)
    index_mcp = pt(-0.24, -0.32)
    middle_mcp = pt(0.0, -0.42)  # distance(0, 9) == 1.0 palm_span exactly!
    ring_mcp = pt(0.22, -0.34)
    pinky_mcp = pt(0.42, -0.22)

    pts = [LandmarkPoint(0.0, 0.0)] * 21
    pts[0] = wrist
    pts[5] = index_mcp
    pts[9] = middle_mcp
    pts[13] = ring_mcp
    pts[17] = pinky_mcp

    thumb_ext, idx_ext, mid_ext, rng_ext, pnk_ext = fingers

    # Helper to populate PIP/DIP/TIP for fingers 1..4 cleanly relative to wrist distance.
    def set_finger(mcp_idx: int, base_dx: float, base_dy: float, extended: bool) -> None:
        if extended:
            pts[mcp_idx + 1] = pt(base_dx, base_dy - 0.34)
            pts[mcp_idx + 2] = pt(base_dx, base_dy - 0.60)
            pts[mcp_idx + 3] = pt(base_dx, base_dy - 0.88)
        else:
            # Curled downward into palm so d_tip < d_pip.
            pts[mcp_idx + 1] = pt(base_dx, base_dy - 0.14)
            pts[mcp_idx + 2] = pt(base_dx, base_dy + 0.06)
            pts[mcp_idx + 3] = pt(base_dx, base_dy + 0.22)

    set_finger(5, -0.24, -0.32, idx_ext)
    set_finger(9, 0.0, -0.42, mid_ext)
    set_finger(13, 0.22, -0.34, rng_ext)
    set_finger(17, 0.42, -0.22, pnk_ext)

    # Thumb base & position controlled to achieve exact requested `pinch_ratio`.
    pts[1] = pt(-0.30, 0.24)
    pts[2] = pt(-0.46, 0.02)

    if idx_ext and pinch_ratio <= 0.62:
        # Place thumb tip at exact aspect-corrected `pinch_ratio * palm_span` from index tip.
        idx_tip = pts[8]
        angle = 2.65
        t_dx = math.cos(angle) * pinch_ratio * palm_span * inv_aspect
        t_dy = math.sin(angle) * pinch_ratio * palm_span
        pts[4] = LandmarkPoint(idx_tip.x + t_dx, idx_tip.y + t_dy, 0.0)
        pts[3] = LandmarkPoint(
            (pts[2].x + pts[4].x) * 0.5,
            (pts[2].y + pts[4].y) * 0.5,
            0.0,
        )
    elif thumb_ext:
        pts[3] = pt(-0.62, -0.18)
        pts[4] = pt(-0.78, -0.42)
    else:
        pts[3] = pt(-0.14, 0.02)
        pts[4] = pt(0.06, 0.14)

    return HandObservation(
        timestamp_ms=timestamp_ms,
        frame_width=frame_width,
        frame_height=frame_height,
        landmarks=tuple(pts),
        handedness=handedness,
        detection_confidence=confidence,
        presence_confidence=confidence,
        tracking_confidence=confidence,
        is_valid=True,
    )
