"""Automated one-time fetch & verification script for MediaPipe float16 hand_landmarker.task."""

from __future__ import annotations

import hashlib
import os
import sys
import urllib.request
from pathlib import Path

MODEL_URL = (
    "https://storage.googleapis.com/mediapipe-models/hand_landmarker/"
    "hand_landmarker/float16/latest/hand_landmarker.task"
)
DEFAULT_MODEL_PATH = Path(__file__).resolve().parent / "hand_landmarker.task"
MIN_EXPECTED_BYTES = 1_000_000  # Sanity floor: float16 bundle is ~7.5 MB.


def compute_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def verify_model(path: Path = DEFAULT_MODEL_PATH) -> bool:
    if not path.is_file():
        return False
    return path.stat().st_size >= MIN_EXPECTED_BYTES


def fetch_model(target: Path = DEFAULT_MODEL_PATH, force: bool = False) -> Path:
    target.parent.mkdir(parents=True, exist_ok=True)
    if verify_model(target) and not force:
        size_mb = target.stat().st_size / (1024 * 1024)
        print(f"[models] Verified existing model: {target} ({size_mb:.2f} MB)")
        return target

    tmp_path = target.with_suffix(".task.download")
    print(f"[models] Downloading float16 hand_landmarker.task from:\n  {MODEL_URL}")
    urllib.request.urlretrieve(MODEL_URL, tmp_path)

    size = tmp_path.stat().st_size
    if size < MIN_EXPECTED_BYTES:
        tmp_path.unlink(missing_ok=True)
        raise RuntimeError(f"Downloaded model is unexpectedly small ({size} bytes).")

    os.replace(tmp_path, target)
    sha = compute_sha256(target)
    print(
        f"[models] Saved {target} ({size / (1024 * 1024):.2f} MB) "
        f"SHA-256: {sha[:16]}..."
    )
    return target


if __name__ == "__main__":
    force_flag = "--force" in sys.argv[1:]
    try:
        fetch_model(force=force_flag)
    except Exception as exc:  # pragma: no cover
        print(f"[models] ERROR: {exc}", file=sys.stderr)
        sys.exit(1)
