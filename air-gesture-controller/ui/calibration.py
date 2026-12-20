"""5-second first-run calibration wizard measuring natural open-hand vs. pinch ratios."""

from __future__ import annotations

import statistics
import time
from typing import List, Optional, Tuple

import cv2

from capture.webcam import WebcamCapture
from config.loader import save_calibration
from processing.features import FeatureProcessor
from vision.hand_tracker import HandTracker


def run_calibration_wizard(
    capture: WebcamCapture,
    tracker: HandTracker,
    processor: FeatureProcessor,
    window_title: str = "Air-Gesture Calibration",
) -> Optional[Tuple[float, float]]:
    """Guides user through 2.5s open-hand + 2.5s natural pinch to persist custom thresholds."""
    stages = [
        ("STEP 1/2: Relax & OPEN your hand in the frame", 2.5),
        ("STEP 2/2: Hold a comfortable PINCH (thumb + index)", 2.5),
    ]
    samples: List[List[float]] = [[], []]

    for stage_idx, (prompt, duration_sec) in enumerate(stages):
        start = time.monotonic()
        while (time.monotonic() - start) < duration_sec:
            frame = capture.read()
            if frame is None or frame.image_bgr is None:
                continue
            obs = tracker.detect(frame)
            feat, _ = processor.process(obs)
            if feat is not None:
                samples[stage_idx].append(feat.pinch_ratio_raw)

            elapsed = time.monotonic() - start
            pct = min(1.0, elapsed / duration_sec)
            canvas = frame.image_bgr.copy()
            h, w = canvas.shape[:2]
            cv2.rectangle(canvas, (0, 0), (w, 84), (10, 14, 24), -1)
            cv2.putText(canvas, prompt, (24, 38), cv2.FONT_HERSHEY_SIMPLEX, 0.72, (120, 235, 255), 2, cv2.LINE_AA)
            cv2.rectangle(canvas, (24, 54), (w - 24, 70), (50, 60, 75), -1)
            cv2.rectangle(canvas, (24, 54), (24 + int((w - 48) * pct), 70), (80, 230, 130), -1)
            if feat is not None:
                cv2.putText(canvas, f"Pinch Ratio: {feat.pinch_ratio_raw:.2f}", (24, h - 24), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 1, cv2.LINE_AA)
            cv2.imshow(window_title, canvas)
            key = cv2.waitKey(1) & 0xFF
            if key in (27, ord("q")):
                return None

    if len(samples[0]) < 5 or len(samples[1]) < 5:
        print("[calibration] Not enough hand samples collected; keeping existing thresholds.")
        return None

    open_med = statistics.median(samples[0])
    pinch_med = statistics.median(samples[1])

    # Place engage comfortably above median pinch, release well below median open-hand.
    span = max(0.18, open_med - pinch_med)
    engage = max(0.18, min(0.36, pinch_med + span * 0.22))
    release = max(engage + 0.10, min(0.55, pinch_med + span * 0.52))

    path = save_calibration(engage, release)
    print(f"[calibration] Saved thresholds to {path}: engage={engage:.3f}, release={release:.3f}")
    return engage, release
