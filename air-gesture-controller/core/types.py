"""Immutable internal data contracts shared across all decoupled pipeline layers."""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Dict, Optional, Tuple


class ClutchState(str, Enum):
    SLEEPING = "sleeping"
    ARMING = "arming"
    ACTIVE = "active"


class GesturePhase(str, Enum):
    IDLE = "idle"
    ARMED = "armed"
    TRIGGERED = "triggered"
    COOLDOWN = "cooldown"


@dataclass(frozen=True)
class LandmarkPoint:
    """Single normalized 3D hand landmark in mirrored image coordinates."""

    x: float
    y: float
    z: float = 0.0


@dataclass(frozen=True)
class FramePacket:
    """Immutable metadata and image payload from the capture layer."""

    timestamp_ms: int
    width: int
    height: int
    frame_index: int
    is_mirrored: bool = True
    # Raw NumPy BGR frame stored as Any-compatible object (None in offline replay tests).
    image_bgr: Optional[object] = None
    image_rgb: Optional[object] = None


@dataclass(frozen=True)
class HandObservation:
    """Normalized observation for a single owned hand (21 landmarks)."""

    timestamp_ms: int
    frame_width: int
    frame_height: int
    landmarks: Tuple[LandmarkPoint, ...]
    handedness: str = "Right"
    detection_confidence: float = 1.0
    presence_confidence: float = 1.0
    tracking_confidence: float = 1.0
    is_valid: bool = True
    rejected_reason: Optional[str] = None


@dataclass(frozen=True)
class FeatureVector:
    """Scale- and aspect-ratio-invariant geometric features extracted from a hand."""

    timestamp_ms: int
    palm_span: float
    palm_center_x: float  # Raw normalized [0..1] for active-zone box checks.
    palm_center_y: float
    palm_center_ax: float  # Aspect-corrected filtered horizontal position.
    palm_center_ay: float  # Filtered vertical position.
    in_active_zone: bool
    pinch_ratio: float
    pinch_ratio_raw: float
    pinch_mid_y: float
    vel_x: float  # Palm-spans per second (positive = right in mirrored frame).
    vel_y: float  # Palm-spans per second (positive = down).
    displacement_x: float  # Rolling window delta in palm spans.
    displacement_y: float
    fingers_extended: Tuple[bool, bool, bool, bool, bool]  # thumb, index, middle, ring, pinky
    spread_ratio: float
    pose_name: str
    is_reliable: bool = True


@dataclass(frozen=True)
class GestureEvent:
    """Discrete or continuous event emitted by the gesture engine."""

    timestamp_ms: int
    name: str
    event_type: str  # "discrete", "continuous", "hold_start", "hold_end", "system"
    value: float = 1.0
    phase: GesturePhase = GesturePhase.TRIGGERED
    metadata: Dict[str, float] = field(default_factory=dict)


@dataclass(frozen=True)
class EngineSnapshot:
    """Read-only HUD & telemetry snapshot emitted each tick."""

    timestamp_ms: int
    clutch_state: ClutchState
    clutch_progress: float  # 0..1 radial ring for open-palm wake or hold.
    gesture_phase: GesturePhase
    active_pose: str
    pinch_ratio: float
    pinch_engaged: bool
    in_active_zone: bool
    hold_progress: float  # 0..1 radial ring for fist/mute/toggle arming.
    hold_label: str
    tracking_ok: bool
    dropout_frames: int
    last_event: str
    retraction_lockout_remaining_ms: int
    idle_remaining_ms: int
    fps: float
    volume_level: Optional[float] = None
