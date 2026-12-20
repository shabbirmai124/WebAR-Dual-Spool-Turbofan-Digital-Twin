"""Webcam capture layer: single mirror-flip at capture, RGB inference copy, clean reconnect."""

from __future__ import annotations

import logging
import time
from typing import Optional

import cv2

from config.loader import CameraConfig
from core.clock import MonotonicClock
from core.types import FramePacket

logger = logging.getLogger(__name__)


class WebcamCapture:
    """Manages local OpenCV camera lifecycle with zero raw-frame disk persistence."""

    def __init__(self, config: CameraConfig, clock: Optional[MonotonicClock] = None) -> None:
        self._cfg = config
        self._clock = clock or MonotonicClock()
        self._cap: Optional[cv2.VideoCapture] = None
        self._frame_index = 0
        self._actual_width = config.target_width
        self._actual_height = config.target_height

    @property
    def is_open(self) -> bool:
        return self._cap is not None and self._cap.isOpened()

    def open(self) -> bool:
        """Open camera using Windows DirectShow fallback for fast startup."""
        self.close()
        backend = cv2.CAP_DSHOW if hasattr(cv2, "CAP_DSHOW") else cv2.CAP_ANY
        cap = cv2.VideoCapture(self._cfg.device_index, backend)
        if not cap.isOpened():
            cap.release()
            cap = cv2.VideoCapture(self._cfg.device_index)
        if not cap.isOpened():
            cap.release()
            logger.error("Could not open webcam index %d", self._cfg.device_index)
            return False

        # Request target 720p@30; gracefully accept hardware fallback (e.g., 640x480).
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, self._cfg.target_width)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, self._cfg.target_height)
        cap.set(cv2.CAP_PROP_FPS, self._cfg.target_fps)

        w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
        h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
        if w <= 0 or h <= 0:
            cap.set(cv2.CAP_PROP_FRAME_WIDTH, self._cfg.fallback_width)
            cap.set(cv2.CAP_PROP_FRAME_HEIGHT, self._cfg.fallback_height)
            w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)) or self._cfg.fallback_width
            h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)) or self._cfg.fallback_height

        self._cap = cap
        self._actual_width = w
        self._actual_height = h
        logger.info("Opened webcam %d at %dx%d", self._cfg.device_index, w, h)
        return True

    def read(self) -> Optional[FramePacket]:
        """Capture one frame, mirror ONCE immediately, and prepare an RGB copy for MediaPipe."""
        if not self.is_open or self._cap is None:
            return None

        ok, frame_bgr = self._cap.read()
        if not ok or frame_bgr is None:
            return None

        # Single canonical mirror-flip so inference, handedness, wave direction & HUD align.
        if self._cfg.mirror_frame:
            frame_bgr = cv2.flip(frame_bgr, 1)

        # BGR-to-RGB strictly for MediaPipe inference; HUD draws onto BGR frame.
        frame_rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
        height, width = frame_bgr.shape[:2]
        self._frame_index += 1

        return FramePacket(
            timestamp_ms=self._clock.now_ms(),
            width=width,
            height=height,
            frame_index=self._frame_index,
            is_mirrored=self._cfg.mirror_frame,
            image_bgr=frame_bgr,
            image_rgb=frame_rgb,
        )

    def reconnect(self) -> bool:
        """Attempt clean camera recovery with bounded exponential backoff."""
        delay = max(0.25, self._cfg.reconnect_backoff_sec)
        for attempt in range(1, self._cfg.max_reconnect_attempts + 1):
            logger.warning("Reconnecting webcam (attempt %d/%d)...", attempt, self._cfg.max_reconnect_attempts)
            if self.open():
                return True
            time.sleep(delay)
            delay = min(5.0, delay * 1.6)
        return False

    def close(self) -> None:
        if self._cap is not None:
            try:
                self._cap.release()
            finally:
                self._cap = None

    def __enter__(self) -> "WebcamCapture":
        self.open()
        return self

    def __exit__(self, *_exc: object) -> None:
        self.close()
