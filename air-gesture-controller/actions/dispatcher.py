"""Profile-driven Gesture Event dispatcher isolating gestures from OS/app adapters."""

from __future__ import annotations

import logging
from typing import List, Protocol

from config.loader import ProfileConfig
from core.types import GestureEvent

logger = logging.getLogger(__name__)


class ActionAdapter(Protocol):
    def get_master_volume(self) -> float | None: ...
    def set_master_volume(self, level: float) -> bool: ...
    def toggle_mute(self) -> bool: ...
    def tap_media_key(self, target: str) -> bool: ...
    def tap_key(self, target: str) -> bool: ...
    def hold_key_down(self, target: str) -> bool: ...
    def hold_key_up(self, target: str) -> bool: ...
    def release_all_held(self) -> None: ...


class ActionDispatcher:
    """Safely executes profile-bound actions and records sandbox logs when sandbox=True."""

    def __init__(
        self,
        profile: ProfileConfig,
        adapter: ActionAdapter,
        sandbox: bool = False,
    ) -> None:
        self._profile = profile
        self._adapter = adapter
        self._sandbox = sandbox
        self._history: List[str] = []

    @property
    def history(self) -> List[str]:
        return list(self._history)

    def set_profile(self, profile: ProfileConfig) -> None:
        self.release_all()
        self._profile = profile

    def dispatch(self, event: GestureEvent) -> str:
        # System events release any held keys on sleep or emergency stop.
        if event.event_type == "system":
            if event.name in ("clutch_sleep", "clutch_auto_sleep", "emergency_sleep"):
                self.release_all()
            msg = f"[system] {event.name}"
            self._record(msg)
            return msg

        binding = self._profile.actions.get(event.name)
        if binding is None:
            return ""

        prefix = "[SANDBOX] " if self._sandbox else ""
        if event.event_type == "hold_end":
            if not self._sandbox and binding.action_type == "key_hold":
                self._adapter.hold_key_up(binding.target)
            msg = f"{prefix}Released {binding.label} ({binding.target})"
            self._record(msg)
            return msg

        if event.event_type == "hold_start":
            if not self._sandbox and binding.action_type == "key_hold":
                self._adapter.hold_key_down(binding.target)
            msg = f"{prefix}Holding {binding.label} ({binding.target})"
            self._record(msg)
            return msg

        if binding.action_type == "audio_volume":
            if not self._sandbox:
                self._adapter.set_master_volume(event.value)
            msg = f"{prefix}{binding.label}: {int(round(event.value * 100))}%"
            self._record(msg)
            return msg

        if binding.action_type == "audio_mute":
            if not self._sandbox:
                self._adapter.toggle_mute()
            msg = f"{prefix}{binding.label}"
            self._record(msg)
            return msg

        if binding.action_type == "media_key":
            if not self._sandbox:
                self._adapter.tap_media_key(binding.target)
            msg = f"{prefix}{binding.label}"
            self._record(msg)
            return msg

        if binding.action_type == "key_tap":
            if not self._sandbox:
                self._adapter.tap_key(binding.target)
            msg = f"{prefix}{binding.label} [{binding.target}]"
            self._record(msg)
            return msg

        return ""

    def release_all(self) -> None:
        self._adapter.release_all_held()

    def _record(self, message: str) -> None:
        self._history.append(message)
        if len(self._history) > 12:
            self._history.pop(0)
        logger.debug(message)
