"""Strictly monotonic millisecond clock and rolling FPS tracker."""

from __future__ import annotations

import time
from collections import deque
from typing import Deque


class MonotonicClock:
    """Guarantees strictly increasing millisecond timestamps for MediaPipe VIDEO/LIVE_STREAM."""

    def __init__(self) -> None:
        self._start_ns = time.monotonic_ns()
        self._last_ms = -1

    def now_ms(self) -> int:
        raw_ms = (time.monotonic_ns() - self._start_ns) // 1_000_000
        if raw_ms <= self._last_ms:
            raw_ms = self._last_ms + 1
        self._last_ms = raw_ms
        return raw_ms

    def reset(self) -> None:
        self._start_ns = time.monotonic_ns()
        self._last_ms = -1


class FPSTracker:
    """Rolling-window FPS estimator immune to zero-division."""

    def __init__(self, window_size: int = 30) -> None:
        self._timestamps_ms: Deque[int] = deque(maxlen=max(2, window_size))

    def tick(self, timestamp_ms: int) -> float:
        self._timestamps_ms.append(timestamp_ms)
        if len(self._timestamps_ms) < 2:
            return 0.0
        span_ms = self._timestamps_ms[-1] - self._timestamps_ms[0]
        if span_ms <= 0:
            return 0.0
        return (len(self._timestamps_ms) - 1) * 1000.0 / span_ms

    def reset(self) -> None:
        self._timestamps_ms.clear()
