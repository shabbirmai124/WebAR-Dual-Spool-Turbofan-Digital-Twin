"""Diagnostic OpenCV HUD: mirrored skeleton, active zone box, pinch meter, radial hold ring & pill mode."""

from __future__ import annotations

import math
from typing import List, Optional, Tuple

import cv2
import numpy as np

from config.loader import ActiveZoneConfig, GestureConfig
from core.types import ClutchState, EngineSnapshot, HandObservation

HAND_CONNECTIONS: Tuple[Tuple[int, int], ...] = (
    (0, 1), (1, 2), (2, 3), (3, 4),
    (0, 5), (5, 6), (6, 7), (7, 8),
    (5, 9), (9, 10), (10, 11), (11, 12),
    (9, 13), (13, 14), (14, 15), (15, 16),
    (13, 17), (17, 18), (18, 19), (19, 20),
    (0, 17),
)

STATE_COLORS_BGR = {
    ClutchState.SLEEPING: (148, 148, 148),  # Gray = Sleeping
    ClutchState.ARMING: (0, 191, 255),      # Amber = Arming
    ClutchState.ACTIVE: (80, 220, 110),     # Green = Active
}


def draw_hud(
    frame_bgr: np.ndarray,
    snapshot: EngineSnapshot,
    observation: Optional[HandObservation],
    active_zone: ActiveZoneConfig,
    gesture_cfg: GestureConfig,
    profile_name: str,
    recent_actions: List[str],
    minimized: bool = False,
    sandbox: bool = False,
    show_skeleton: bool = True,
) -> np.ndarray:
    """Render either the compact minimized status pill or full diagnostic HUD."""
    if minimized:
        pill = np.full((76, 360, 3), (18, 22, 30), dtype=np.uint8)
        badge_col = STATE_COLORS_BGR[snapshot.clutch_state]
        cv2.circle(pill, (28, 38), 11, badge_col, -1, cv2.LINE_AA)
        state_lbl = snapshot.clutch_state.value.upper()
        mode_lbl = f"{profile_name}{' [SANDBOX]' if sandbox else ''}"
        cv2.putText(pill, f"{state_lbl} | {mode_lbl}", (50, 32), cv2.FONT_HERSHEY_SIMPLEX, 0.56, (240, 245, 250), 1, cv2.LINE_AA)
        cv2.putText(pill, f"FPS {snapshot.fps:4.1f} | Last: {snapshot.last_event[:22]}", (50, 56), cv2.FONT_HERSHEY_SIMPLEX, 0.48, (175, 190, 210), 1, cv2.LINE_AA)
        return pill

    out = frame_bgr.copy()
    h, w = out.shape[:2]

    # 1. Ergonomic lower-center active control box.
    x1, y1 = int(active_zone.x_min * w), int(active_zone.y_min * h)
    x2, y2 = int(active_zone.x_max * w), int(active_zone.y_max * h)
    zone_color = (80, 220, 110) if snapshot.in_active_zone else (130, 140, 160)
    cv2.rectangle(out, (x1, y1), (x2, y2), zone_color, 2, cv2.LINE_AA)
    cv2.putText(out, "ACTIVE CONTROL ZONE (ELBOWS ON DESK)", (x1 + 10, max(24, y1 - 8)), cv2.FONT_HERSHEY_SIMPLEX, 0.48, zone_color, 1, cv2.LINE_AA)

    # 2. Mirrored 21-landmark skeleton overlay.
    if show_skeleton and observation is not None and len(observation.landmarks) >= 21:
        pts = [(int(lm.x * w), int(lm.y * h)) for lm in observation.landmarks]
        for a, b in HAND_CONNECTIONS:
            cv2.line(out, pts[a], pts[b], (240, 210, 40), 2, cv2.LINE_AA)
        for idx, pt in enumerate(pts):
            col = (0, 255, 170) if idx in (4, 8) else (255, 255, 255)
            r = 6 if idx in (0, 4, 8, 9) else 3
            cv2.circle(out, pt, r, col, -1, cv2.LINE_AA)

        # Pinch connector line between thumb tip (4) and index tip (8).
        pinch_col = (0, 255, 120) if snapshot.pinch_engaged else (255, 180, 50)
        cv2.line(out, pts[4], pts[8], pinch_col, 3, cv2.LINE_AA)

    # 3. Top translucent status banner with 3-color state badge.
    overlay = out.copy()
    cv2.rectangle(overlay, (0, 0), (w, 56), (12, 16, 26), -1)
    cv2.addWeighted(overlay, 0.72, out, 0.28, 0, out)

    badge_col = STATE_COLORS_BGR[snapshot.clutch_state]
    cv2.circle(out, (28, 28), 11, badge_col, -1, cv2.LINE_AA)
    state_text = snapshot.clutch_state.value.upper()
    cv2.putText(out, state_text, (48, 34), cv2.FONT_HERSHEY_SIMPLEX, 0.68, badge_col, 2, cv2.LINE_AA)

    tag = f"PROFILE: {profile_name.upper()}{' [SANDBOX]' if sandbox else ''}"
    cv2.putText(out, tag, (190, 33), cv2.FONT_HERSHEY_SIMPLEX, 0.56, (230, 238, 248), 1, cv2.LINE_AA)
    cv2.putText(out, f"FPS: {snapshot.fps:4.1f}  POSE: {snapshot.active_pose}", (w - 300, 33), cv2.FONT_HERSHEY_SIMPLEX, 0.52, (165, 225, 245), 1, cv2.LINE_AA)

    # 4. Live Pinch Meter with dual-threshold engage/release markers (bottom-left).
    mx, my, mw, mh = 22, h - 54, 240, 18
    cv2.rectangle(out, (mx - 6, my - 26), (mx + mw + 14, my + mh + 26), (14, 18, 28), -1)
    cv2.putText(out, f"PINCH RATIO: {snapshot.pinch_ratio:.2f}", (mx, my - 8), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (210, 220, 235), 1, cv2.LINE_AA)
    cv2.rectangle(out, (mx, my), (mx + mw, my + mh), (55, 65, 80), -1)

    max_scale = 0.80
    val_px = int(max(0.0, min(1.0, snapshot.pinch_ratio / max_scale)) * mw)
    fill_col = (80, 230, 120) if snapshot.pinch_engaged else (240, 190, 40)
    cv2.rectangle(out, (mx, my), (mx + val_px, my + mh), fill_col, -1)

    eng_x = mx + int(min(1.0, gesture_cfg.pinch_engage_ratio / max_scale) * mw)
    rel_x = mx + int(min(1.0, gesture_cfg.pinch_release_ratio / max_scale) * mw)
    cv2.line(out, (eng_x, my - 3), (eng_x, my + mh + 3), (80, 255, 130), 2)
    cv2.line(out, (rel_x, my - 3), (rel_x, my + mh + 3), (0, 190, 255), 2)
    cv2.putText(out, f"E:{gesture_cfg.pinch_engage_ratio:.2f}", (eng_x - 18, my + mh + 16), cv2.FONT_HERSHEY_SIMPLEX, 0.36, (80, 255, 130), 1)
    cv2.putText(out, f"R:{gesture_cfg.pinch_release_ratio:.2f}", (rel_x - 12, my + mh + 16), cv2.FONT_HERSHEY_SIMPLEX, 0.36, (0, 190, 255), 1)

    # 5. Radial Hold / Clutch Progress Ring (bottom-center-right).
    ring_progress = snapshot.clutch_progress if snapshot.clutch_state == ClutchState.ARMING else snapshot.hold_progress
    if ring_progress > 0.02:
        cx, cy, radius = w - 82, h - 78, 34
        cv2.circle(out, (cx, cy), radius, (50, 60, 75), 5, cv2.LINE_AA)
        end_angle = int(360 * min(1.0, ring_progress))
        ring_col = (0, 191, 255) if snapshot.clutch_state == ClutchState.ARMING else (80, 230, 130)
        cv2.ellipse(out, (cx, cy), (radius, radius), -90, 0, end_angle, ring_col, 6, cv2.LINE_AA)
        pct_text = f"{int(round(ring_progress * 100))}%"
        cv2.putText(out, pct_text, (cx - 18, cy + 5), cv2.FONT_HERSHEY_SIMPLEX, 0.48, (245, 250, 255), 1, cv2.LINE_AA)
        if snapshot.hold_label:
            cv2.putText(out, snapshot.hold_label, (cx - 50, cy + radius + 18), cv2.FONT_HERSHEY_SIMPLEX, 0.42, ring_col, 1, cv2.LINE_AA)

    # 6. Recent actions / sandbox feedback (top-right).
    if recent_actions:
        y_log = 80
        for line in recent_actions[-4:]:
            cv2.putText(out, line[:42], (max(12, w - 340), y_log), cv2.FONT_HERSHEY_SIMPLEX, 0.44, (200, 235, 255), 1, cv2.LINE_AA)
            y_log += 18

    # 7. Footer keybinding legend.
    footer = "[C] Clutch  [M] Mini HUD  [P] Profile  [K] Calibrate  [ESC] Emergency Sleep  [Q] Quit"
    cv2.putText(out, footer, (22, h - 8), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (160, 175, 195), 1, cv2.LINE_AA)
    return out
