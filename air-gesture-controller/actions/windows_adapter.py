"""Windows OS adapter: Core Audio (pycaw) + safe media/keyboard injection (pynput)."""

from __future__ import annotations

import logging
import sys
from typing import Dict, Optional, Set

logger = logging.getLogger(__name__)


class WindowsActionAdapter:
    """Routes actions to Windows Core Audio and keyboard/media APIs with guaranteed key-up safety."""

    def __init__(self, dry_run: bool = False) -> None:
        self._dry_run = dry_run
        self._keyboard = None
        self._key_enum = None
        self._volume_iface = None
        self._held_keys: Set[str] = set()
        self._media_key_map: Dict[str, object] = {}
        self._normal_key_map: Dict[str, object] = {}

        if not dry_run:
            self._init_keyboard()
            self._init_audio()

    def _init_keyboard(self) -> None:
        try:
            from pynput.keyboard import Controller, Key

            self._keyboard = Controller()
            self._key_enum = Key
            self._media_key_map = {
                "play_pause": Key.media_play_pause,
                "next_track": Key.media_next,
                "prev_track": Key.media_previous,
                "volume_mute": Key.media_volume_mute,
            }
            self._normal_key_map = {
                "space": Key.space,
                "left": Key.left,
                "right": Key.right,
                "up": Key.up,
                "down": Key.down,
                "f5": Key.f5,
                "esc": Key.esc,
            }
        except Exception as exc:
            logger.warning("pynput keyboard unavailable (running dry-run for keys): %s", exc)

    def _init_audio(self) -> None:
        if sys.platform != "win32":
            return
        try:
            from ctypes import POINTER, cast

            from comtypes import CLSCTX_ALL
            from pycaw.pycaw import AudioUtilities, IAudioEndpointVolume

            devices = AudioUtilities.GetSpeakers()
            interface = devices.Activate(IAudioEndpointVolume._iid_, CLSCTX_ALL, None)
            self._volume_iface = cast(interface, POINTER(IAudioEndpointVolume))
        except Exception as exc:
            logger.warning("Windows Core Audio (pycaw) unavailable: %s", exc)

    def get_master_volume(self) -> Optional[float]:
        if self._volume_iface is None:
            return None
        try:
            return float(self._volume_iface.GetMasterVolumeLevelScalar())
        except Exception:
            return None

    def set_master_volume(self, level: float) -> bool:
        clamped = max(0.0, min(1.0, float(level)))
        if self._dry_run or self._volume_iface is None:
            logger.info("[dry-run/fallback] set_master_volume(%.2f)", clamped)
            return True
        try:
            self._volume_iface.SetMasterVolumeLevelScalar(clamped, None)
            return True
        except Exception as exc:
            logger.warning("Failed to set master volume: %s", exc)
            return False

    def toggle_mute(self) -> bool:
        if self._dry_run or self._volume_iface is None:
            if not self._dry_run:
                return self.tap_media_key("volume_mute")
            logger.info("[dry-run] toggle_mute()")
            return True
        try:
            muted = bool(self._volume_iface.GetMute())
            self._volume_iface.SetMute(0 if muted else 1, None)
            return True
        except Exception as exc:
            logger.warning("Failed to toggle mute via Core Audio: %s", exc)
            return self.tap_media_key("volume_mute")

    def tap_media_key(self, target: str) -> bool:
        if self._dry_run or self._keyboard is None:
            logger.info("[dry-run] media_key(%s)", target)
            return True
        key_obj = self._media_key_map.get(target)
        if key_obj is None:
            return False
        try:
            self._keyboard.press(key_obj)
            self._keyboard.release(key_obj)
            return True
        except Exception as exc:
            logger.warning("Failed media key '%s': %s", target, exc)
            return False

    def _resolve_key(self, target: str) -> object:
        key_obj = self._normal_key_map.get(target.lower())
        if key_obj is not None:
            return key_obj
        return target.lower()

    def tap_key(self, target: str) -> bool:
        if self._dry_run or self._keyboard is None:
            logger.info("[dry-run] key_tap(%s)", target)
            return True
        key_obj = self._resolve_key(target)
        try:
            self._keyboard.press(key_obj)
            self._keyboard.release(key_obj)
            return True
        except Exception as exc:
            logger.warning("Failed key tap '%s': %s", target, exc)
            return False

    def hold_key_down(self, target: str) -> bool:
        if target in self._held_keys:
            return True
        if self._dry_run or self._keyboard is None:
            self._held_keys.add(target)
            logger.info("[dry-run] key_down(%s)", target)
            return True
        key_obj = self._resolve_key(target)
        try:
            self._keyboard.press(key_obj)
            self._held_keys.add(target)
            return True
        except Exception as exc:
            logger.warning("Failed key down '%s': %s", target, exc)
            return False

    def hold_key_up(self, target: str) -> bool:
        if target not in self._held_keys:
            return True
        self._held_keys.discard(target)
        if self._dry_run or self._keyboard is None:
            logger.info("[dry-run] key_up(%s)", target)
            return True
        key_obj = self._resolve_key(target)
        try:
            self._keyboard.release(key_obj)
            return True
        except Exception as exc:
            logger.warning("Failed key up '%s': %s", target, exc)
            return False

    def release_all_held(self) -> None:
        """Guaranteed key-up cleanup called on dropout, sleep, shutdown, or crash."""
        for target in list(self._held_keys):
            self.hold_key_up(target)

    @property
    def held_keys(self) -> Set[str]:
        return set(self._held_keys)
