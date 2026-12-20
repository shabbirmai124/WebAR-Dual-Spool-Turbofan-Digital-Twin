"""Per-axis One Euro Filter (Casiez et al., CHI 2012) with instant dropout reset."""

from __future__ import annotations

import math
from typing import Optional


def _smoothing_factor(dt_sec: float, cutoff_hz: float) -> float:
    tau = 1.0 / (2.0 * math.pi * max(1e-4, cutoff_hz))
    return 1.0 / (1.0 + tau / max(1e-5, dt_sec))


def _exp_smooth(alpha: float, value: float, prev: float) -> float:
    return alpha * value + (1.0 - alpha) * prev


class OneEuroFilter:
    """Adaptive low-pass filter balancing jitter suppression and low-latency responsiveness."""

    def __init__(
        self,
        min_cutoff: float = 1.0,
        beta: float = 0.02,
        d_cutoff: float = 1.0,
    ) -> None:
        self.min_cutoff = float(min_cutoff)
        self.beta = float(beta)
        self.d_cutoff = float(d_cutoff)
        self._x_prev: Optional[float] = None
        self._dx_prev: float = 0.0
        self._t_prev_ms: Optional[int] = None

    def reset(self) -> None:
        self._x_prev = None
        self._dx_prev = 0.0
        self._t_prev_ms = None

    def filter(self, value: float, timestamp_ms: int) -> float:
        if self._t_prev_ms is None or self._x_prev is None:
            self._x_prev = float(value)
            self._dx_prev = 0.0
            self._t_prev_ms = int(timestamp_ms)
            return float(value)

        dt_ms = timestamp_ms - self._t_prev_ms
        if dt_ms <= 0:
            return self._x_prev

        dt_sec = dt_ms / 1000.0
        dx = (value - self._x_prev) / dt_sec

        a_d = _smoothing_factor(dt_sec, self.d_cutoff)
        dx_hat = _exp_smooth(a_d, dx, self._dx_prev)

        cutoff = self.min_cutoff + self.beta * abs(dx_hat)
        a_x = _smoothing_factor(dt_sec, cutoff)
        x_hat = _exp_smooth(a_x, value, self._x_prev)

        self._x_prev = x_hat
        self._dx_prev = dx_hat
        self._t_prev_ms = int(timestamp_ms)
        return x_hat
