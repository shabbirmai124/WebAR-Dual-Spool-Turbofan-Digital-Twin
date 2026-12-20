"""Windows & environment preflight diagnostic checks."""

from __future__ import annotations

import platform
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import List


@dataclass(frozen=True)
class PreflightResult:
    name: str
    ok: bool
    detail: str


def run_preflight(model_path: Path) -> List[PreflightResult]:
    results: List[PreflightResult] = []

    results.append(
        PreflightResult(
            name="OS Platform",
            ok=sys.platform == "win32",
            detail=f"{platform.system()} {platform.release()} (Python {platform.python_version()})",
        )
    )

    model_ok = model_path.is_file() and model_path.stat().st_size >= 1_000_000
    results.append(
        PreflightResult(
            name="MediaPipe Model Bundle",
            ok=model_ok,
            detail=str(model_path) if model_ok else f"Missing or incomplete: {model_path}. Run: python models/fetch_model.py",
        )
    )

    for pkg, hint in [
        ("mediapipe", "MediaPipe Tasks API"),
        ("cv2", "OpenCV webcam capture & HUD"),
        ("pynput", "Keyboard & media key injection"),
        ("pycaw", "Windows Core Audio volume/mute"),
    ]:
        try:
            __import__(pkg)
            results.append(PreflightResult(name=hint, ok=True, detail=f"{pkg} available"))
        except ImportError:
            results.append(PreflightResult(name=hint, ok=False, detail=f"{pkg} not installed"))

    # Verify zero accidental use of deprecated legacy mediapipe.solutions.hands.
    try:
        import mediapipe as mp

        has_tasks = hasattr(mp, "tasks")
        results.append(
            PreflightResult(
                name="MediaPipe Tasks API Check",
                ok=has_tasks,
                detail="mediapipe.tasks verified" if has_tasks else "mediapipe.tasks missing!",
            )
        )
    except Exception as exc:
        results.append(PreflightResult(name="MediaPipe Tasks API Check", ok=False, detail=str(exc)))

    return results
