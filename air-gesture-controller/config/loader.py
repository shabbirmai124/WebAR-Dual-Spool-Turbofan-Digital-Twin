"""Validated YAML/JSON config & profile loader with safe fallback defaults."""

from __future__ import annotations

import json
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Any, Dict, Optional

try:
    import yaml
except ImportError:  # pragma: no cover
    yaml = None

BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_SETTINGS_PATH = BASE_DIR / "config" / "settings.yaml"
DEFAULT_PROFILES_DIR = BASE_DIR / "config" / "profiles"
DEFAULT_CALIBRATION_PATH = BASE_DIR / "config" / "calibration.json"


@dataclass(frozen=True)
class CameraConfig:
    device_index: int = 0
    target_width: int = 1280
    target_height: int = 720
    fallback_width: int = 640
    fallback_height: int = 480
    target_fps: int = 30
    mirror_frame: bool = True
    reconnect_backoff_sec: float = 1.0
    max_reconnect_attempts: int = 5


@dataclass(frozen=True)
class VisionConfig:
    model_path: str = "models/hand_landmarker.task"
    running_mode: str = "VIDEO"
    num_hands: int = 1
    min_hand_detection_confidence: float = 0.65
    min_hand_presence_confidence: float = 0.60
    min_tracking_confidence: float = 0.55
    min_palm_span: float = 0.055


@dataclass(frozen=True)
class ActiveZoneConfig:
    x_min: float = 0.16
    x_max: float = 0.84
    y_min: float = 0.30
    y_max: float = 0.96


@dataclass(frozen=True)
class FilterConfig:
    min_cutoff: float = 1.0
    beta: float = 0.02
    pinch_beta: float = 0.65
    d_cutoff: float = 1.0
    dropout_reset_frames: int = 4


@dataclass(frozen=True)
class GestureConfig:
    pinch_engage_ratio: float = 0.28
    pinch_release_ratio: float = 0.38
    pinch_slide_axis_deadband: float = 0.025
    pinch_slide_rate_limit_hz: float = 18.0
    pinch_slide_gain: float = 1.6
    pinch_slide_start_delta: float = 0.35
    toggle_arm_ms: int = 150
    destructive_hold_ms: int = 800
    game_tap_arm_ms: int = 20
    toggle_cooldown_ms: int = 600
    wave_cooldown_ms: int = 800
    destructive_cooldown_ms: int = 900
    wave_window_ms: int = 300
    wave_min_displacement: float = 0.95
    wave_min_velocity: float = 2.3
    wave_horizontal_ratio: float = 2.0
    retraction_lockout_ms: int = 850
    retraction_zero_vel: float = 0.35
    clutch_wake_hold_ms: int = 1000
    idle_auto_sleep_ms: int = 15000
    emergency_kill_key: str = "esc"
    clutch_toggle_key: str = "c"


@dataclass(frozen=True)
class UIConfig:
    window_title: str = "Air-Gesture Controller"
    minimized_start: bool = False
    show_skeleton: bool = True
    show_debug_overlay: bool = True


@dataclass(frozen=True)
class ActionBinding:
    action_type: str
    target: str
    label: str = ""


@dataclass(frozen=True)
class ProfileConfig:
    name: str = "music"
    display_name: str = "Music Control"
    description: str = ""
    filter_min_cutoff: float = 1.0
    continuous_mode: str = "volume_slide"
    toggle_arm_ms: int = 150
    destructive_hold_ms: int = 800
    wave_cooldown_ms: int = 800
    toggle_cooldown_ms: int = 600
    actions: Dict[str, ActionBinding] = field(default_factory=dict)


@dataclass(frozen=True)
class AppConfig:
    camera: CameraConfig = field(default_factory=CameraConfig)
    vision: VisionConfig = field(default_factory=VisionConfig)
    active_zone: ActiveZoneConfig = field(default_factory=ActiveZoneConfig)
    filter: FilterConfig = field(default_factory=FilterConfig)
    gestures: GestureConfig = field(default_factory=GestureConfig)
    ui: UIConfig = field(default_factory=UIConfig)
    profile: ProfileConfig = field(default_factory=ProfileConfig)


def _read_yaml(path: Path) -> Dict[str, Any]:
    if not path.is_file() or yaml is None:
        return {}
    raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    return raw if isinstance(raw, dict) else {}


def _safe_subset(cls: type, data: Dict[str, Any]) -> Dict[str, Any]:
    valid_keys = cls.__dataclass_fields__.keys()
    return {k: v for k, v in data.items() if k in valid_keys and v is not None}


def _clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def load_calibration(path: Path = DEFAULT_CALIBRATION_PATH) -> Dict[str, float]:
    if not path.is_file():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}
    out: Dict[str, float] = {}
    if isinstance(data.get("pinch_engage_ratio"), (int, float)):
        out["pinch_engage_ratio"] = _clamp(float(data["pinch_engage_ratio"]), 0.14, 0.45)
    if isinstance(data.get("pinch_release_ratio"), (int, float)):
        out["pinch_release_ratio"] = _clamp(float(data["pinch_release_ratio"]), 0.22, 0.65)
    if "pinch_engage_ratio" in out and "pinch_release_ratio" in out:
        if out["pinch_release_ratio"] <= out["pinch_engage_ratio"] + 0.05:
            out["pinch_release_ratio"] = round(out["pinch_engage_ratio"] + 0.10, 3)
    return out


def save_calibration(
    engage_ratio: float,
    release_ratio: float,
    path: Path = DEFAULT_CALIBRATION_PATH,
) -> Path:
    engage = round(_clamp(engage_ratio, 0.14, 0.45), 3)
    release = round(_clamp(max(release_ratio, engage + 0.08), 0.24, 0.65), 3)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(
            {
                "pinch_engage_ratio": engage,
                "pinch_release_ratio": release,
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    return path


def load_profile(
    profile_name: str = "music",
    profiles_dir: Path = DEFAULT_PROFILES_DIR,
) -> ProfileConfig:
    path = profiles_dir / f"{profile_name}.yaml"
    data = _read_yaml(path)
    actions_raw = data.get("actions", {})
    actions: Dict[str, ActionBinding] = {}
    if isinstance(actions_raw, dict):
        for gesture_key, spec in actions_raw.items():
            if isinstance(spec, dict) and spec.get("type") and spec.get("target"):
                actions[str(gesture_key)] = ActionBinding(
                    action_type=str(spec["type"]),
                    target=str(spec["target"]),
                    label=str(spec.get("label", gesture_key)),
                )
    base_kwargs = _safe_subset(ProfileConfig, {k: v for k, v in data.items() if k != "actions"})
    return ProfileConfig(**base_kwargs, actions=actions)


def load_config(
    settings_path: Path = DEFAULT_SETTINGS_PATH,
    profile_name: str = "music",
    calibration_path: Optional[Path] = DEFAULT_CALIBRATION_PATH,
) -> AppConfig:
    raw = _read_yaml(settings_path)
    camera = CameraConfig(**_safe_subset(CameraConfig, raw.get("camera", {})))
    vision = VisionConfig(**_safe_subset(VisionConfig, raw.get("vision", {})))
    active_zone = ActiveZoneConfig(**_safe_subset(ActiveZoneConfig, raw.get("active_zone", {})))
    flt = FilterConfig(**_safe_subset(FilterConfig, raw.get("filter", {})))
    gestures = GestureConfig(**_safe_subset(GestureConfig, raw.get("gestures", {})))
    ui = UIConfig(**_safe_subset(UIConfig, raw.get("ui", {})))
    profile = load_profile(profile_name)

    # Apply profile tuning overrides cleanly.
    flt = replace(flt, min_cutoff=float(profile.filter_min_cutoff))
    gestures = replace(
        gestures,
        toggle_arm_ms=int(profile.toggle_arm_ms),
        destructive_hold_ms=int(profile.destructive_hold_ms),
        wave_cooldown_ms=int(profile.wave_cooldown_ms),
        toggle_cooldown_ms=int(profile.toggle_cooldown_ms),
    )

    # Apply user calibration overrides if present.
    if calibration_path is not None:
        cal = load_calibration(calibration_path)
        if cal:
            gestures = replace(gestures, **cal)

    # Enforce strict hysteresis invariant: release > engage.
    if gestures.pinch_release_ratio <= gestures.pinch_engage_ratio:
        gestures = replace(gestures, pinch_release_ratio=round(gestures.pinch_engage_ratio + 0.10, 3))

    return AppConfig(
        camera=camera,
        vision=vision,
        active_zone=active_zone,
        filter=flt,
        gestures=gestures,
        ui=ui,
        profile=profile,
    )
