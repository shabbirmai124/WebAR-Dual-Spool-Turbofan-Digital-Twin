"""Static hand pose classifiers operating purely on scale-invariant features."""

from __future__ import annotations

from typing import Tuple


def classify_pose(
    fingers_extended: Tuple[bool, bool, bool, bool, bool],
    pinch_ratio: float,
    engage_ratio: float = 0.28,
) -> str:
    """Classify canonical pose from (thumb, index, middle, ring, pinky) + pinch ratio."""
    thumb, index, middle, ring, pinky = fingers_extended

    # Open palm takes priority when all four main fingers + thumb are extended cleanly.
    if index and middle and ring and pinky and thumb:
        return "open_palm"

    # Fist: all four fingers curled and thumb tucked.
    if not index and not middle and not ring and not pinky and not thumb:
        return "fist"

    # Also treat four curled fingers with tight pinch distance as fist only if clearly curled.
    if not index and not middle and not ring and not pinky:
        return "fist"

    # Pinch: thumb-index tip distance below engage threshold while not a full open palm.
    if pinch_ratio <= engage_ratio:
        return "pinch"

    # Point up: only index extended.
    if index and not middle and not ring and not pinky:
        return "point_up"

    # Victory / Peace sign: index and middle extended, ring and pinky curled.
    if index and middle and not ring and not pinky:
        return "victory"

    return "neutral"
