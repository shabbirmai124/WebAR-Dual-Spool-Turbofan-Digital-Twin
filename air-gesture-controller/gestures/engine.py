"""4-State Gesture Engine with dual-threshold hysteresis, wave retraction lockout & Clutch safety."""

from __future__ import annotations

from typing import List, Optional, Tuple

from config.loader import AppConfig
from core.types import ClutchState, EngineSnapshot, FeatureVector, GestureEvent, GesturePhase


class GestureEngine:
    """Deterministic gesture recognizer converting FeatureVectors into GestureEvents."""

    def __init__(self, config: AppConfig, start_active: bool = False) -> None:
        self._cfg = config
        self._clutch_state = ClutchState.ACTIVE if start_active else ClutchState.SLEEPING
        self._phase = GesturePhase.IDLE

        # Pinch hysteresis state
        self._pinch_engaged = False
        self._pinch_arm_start_ms: Optional[int] = None
        self._pinch_triggered_this_press = False
        self._pinch_slide_active = False
        self._pinch_anchor_y: Optional[float] = None
        self._pinch_anchor_span: float = 0.16
        self._last_volume_value: float = 0.50
        self._last_volume_emit_ms: int = -10_000
        self._last_emitted_volume: float = -1.0

        # Fist / hold state (for Mute or Pause)
        self._fist_arm_start_ms: Optional[int] = None
        self._fist_triggered = False

        # Point-up sustained hold (for game boost / continuous key hold)
        self._point_hold_active = False
        self._point_arm_start_ms: Optional[int] = None

        # Victory pose debounce
        self._victory_arm_start_ms: Optional[int] = None
        self._victory_triggered = False

        # Open-palm clutch wake timer
        self._wake_hold_start_ms: Optional[int] = None
        self._last_activity_ms: int = 0

        # Cooldowns & directional wave retraction lockout
        self._cooldown_until_ms: int = 0
        self._retraction_lockout_until_ms: int = 0
        self._locked_opposite_dir: Optional[str] = None  # "left" or "right"

        # HUD snapshot fields
        self._last_event_label: str = "None"
        self._last_hold_progress: float = 0.0
        self._last_hold_label: str = ""
        self._last_clutch_progress: float = 0.0
        self._last_pose: str = "neutral"
        self._last_pinch_ratio: float = 1.0
        self._last_in_zone: bool = False
        self._tracking_ok: bool = False
        self._dropout_frames: int = 0

    @property
    def clutch_state(self) -> ClutchState:
        return self._clutch_state

    @property
    def pinch_engaged(self) -> bool:
        return self._pinch_engaged

    def update_config(self, config: AppConfig) -> None:
        self._cfg = config

    def set_volume_baseline(self, volume: float) -> None:
        self._last_volume_value = max(0.0, min(1.0, float(volume)))

    def toggle_clutch_manual(self, timestamp_ms: int) -> GestureEvent:
        """Keyboard clutch toggle / wake hotkey."""
        if self._clutch_state == ClutchState.ACTIVE:
            self._clutch_state = ClutchState.SLEEPING
            self._wake_hold_start_ms = None
            events = self._release_all_held(timestamp_ms)
            self._last_event_label = "Clutch: Sleeping"
            return GestureEvent(timestamp_ms, "clutch_sleep", "system", phase=GesturePhase.IDLE)
        self._clutch_state = ClutchState.ACTIVE
        self._last_activity_ms = timestamp_ms
        self._wake_hold_start_ms = None
        self._last_event_label = "Clutch: Active"
        return GestureEvent(timestamp_ms, "clutch_wake", "system", phase=GesturePhase.TRIGGERED)

    def emergency_sleep(self, timestamp_ms: int) -> List[GestureEvent]:
        """Universal emergency pause/kill: releases held keys immediately and sleeps clutch."""
        events = self._release_all_held(timestamp_ms)
        self._clutch_state = ClutchState.SLEEPING
        self._phase = GesturePhase.IDLE
        self._wake_hold_start_ms = None
        self._last_event_label = "EMERGENCY SLEEP"
        events.append(GestureEvent(timestamp_ms, "emergency_sleep", "system", phase=GesturePhase.IDLE))
        return events

    def _release_all_held(self, timestamp_ms: int) -> List[GestureEvent]:
        events: List[GestureEvent] = []
        if self._point_hold_active:
            self._point_hold_active = False
            events.append(GestureEvent(timestamp_ms, "point_up_hold", "hold_end", value=0.0, phase=GesturePhase.IDLE))
        if self._pinch_slide_active:
            self._pinch_slide_active = False
            events.append(GestureEvent(timestamp_ms, "pinch_slide_end", "hold_end", value=self._last_volume_value, phase=GesturePhase.IDLE))
        self._pinch_engaged = False
        self._pinch_arm_start_ms = None
        self._pinch_triggered_this_press = False
        self._pinch_anchor_y = None
        self._fist_arm_start_ms = None
        self._fist_triggered = False
        self._point_arm_start_ms = None
        self._victory_arm_start_ms = None
        self._victory_triggered = False
        self._last_hold_progress = 0.0
        self._last_hold_label = ""
        return events

    def reset_on_dropout(self, timestamp_ms: int) -> List[GestureEvent]:
        """Flush gesture state machine to Idle and release any held actions cleanly."""
        events = self._release_all_held(timestamp_ms)
        self._phase = GesturePhase.IDLE
        self._wake_hold_start_ms = None
        self._last_clutch_progress = 0.0
        self._tracking_ok = False
        return events

    def _update_retraction_lockout(self, feat: FeatureVector) -> None:
        if self._locked_opposite_dir is None:
            return
        if feat.timestamp_ms >= self._retraction_lockout_until_ms:
            self._locked_opposite_dir = None
            return
        # Also release lockout early if hand clearly came to a near-zero stop.
        if abs(feat.vel_x) <= self._cfg.gestures.retraction_zero_vel and abs(feat.displacement_x) < 0.25:
            self._locked_opposite_dir = None

    def _detect_wave(self, feat: FeatureVector) -> Optional[GestureEvent]:
        g = self._cfg.gestures
        if feat.timestamp_ms < self._cooldown_until_ms:
            return None

        dx = feat.displacement_x
        dy = feat.displacement_y
        abs_dx = abs(dx)
        abs_dy = abs(dy)

        if abs_dx < g.wave_min_displacement:
            return None
        if abs(feat.vel_x) < g.wave_min_velocity:
            return None
        # Horizontal travel must be at least 2.0x vertical travel.
        if abs_dx < g.wave_horizontal_ratio * max(1e-4, abs_dy):
            return None

        direction = "right" if dx > 0 else "left"
        opposite = "left" if direction == "right" else "right"

        # Block opposite-direction return-to-center retraction!
        if self._locked_opposite_dir == direction:
            return None

        self._phase = GesturePhase.COOLDOWN
        self._cooldown_until_ms = feat.timestamp_ms + g.wave_cooldown_ms
        self._locked_opposite_dir = opposite
        self._retraction_lockout_until_ms = feat.timestamp_ms + g.retraction_lockout_ms
        self._last_activity_ms = feat.timestamp_ms
        name = f"wave_{direction}"
        self._last_event_label = name
        return GestureEvent(
            timestamp_ms=feat.timestamp_ms,
            name=name,
            event_type="discrete",
            value=1.0,
            phase=GesturePhase.TRIGGERED,
            metadata={"dx": dx, "dy": dy, "vel_x": feat.vel_x},
        )

    def step(
        self,
        feat: Optional[FeatureVector],
        timestamp_ms: int,
        did_dropout_reset: bool = False,
        dropout_frames: int = 0,
        fps: float = 0.0,
    ) -> Tuple[List[GestureEvent], EngineSnapshot]:
        events: List[GestureEvent] = []
        g = self._cfg.gestures
        self._dropout_frames = dropout_frames

        if did_dropout_reset:
            events.extend(self.reset_on_dropout(timestamp_ms))

        # Auto-sleep after idle timeout while active.
        if self._clutch_state == ClutchState.ACTIVE and self._last_activity_ms > 0:
            if (timestamp_ms - self._last_activity_ms) >= g.idle_auto_sleep_ms:
                events.extend(self._release_all_held(timestamp_ms))
                self._clutch_state = ClutchState.SLEEPING
                self._last_event_label = "Auto-Sleep (Idle)"
                events.append(GestureEvent(timestamp_ms, "clutch_auto_sleep", "system", phase=GesturePhase.IDLE))

        if feat is None or not feat.is_reliable:
            self._tracking_ok = False
            self._last_in_zone = False
            return events, self._snapshot(timestamp_ms, fps)

        self._tracking_ok = True
        self._last_pose = feat.pose_name
        self._last_pinch_ratio = feat.pinch_ratio
        self._last_in_zone = feat.in_active_zone

        # Enforce ergonomic lower-center active control box strictly.
        if not feat.in_active_zone:
            events.extend(self._release_all_held(timestamp_ms))
            self._wake_hold_start_ms = None
            self._last_clutch_progress = 0.0
            if self._clutch_state == ClutchState.ARMING:
                self._clutch_state = ClutchState.SLEEPING
            return events, self._snapshot(timestamp_ms, fps)

        # --- Clutch Safety Gate (1-second open-palm wake when sleeping) ---
        if self._clutch_state != ClutchState.ACTIVE:
            if feat.pose_name == "open_palm":
                if self._wake_hold_start_ms is None:
                    self._wake_hold_start_ms = timestamp_ms
                held_ms = timestamp_ms - self._wake_hold_start_ms
                self._last_clutch_progress = min(1.0, held_ms / max(1, g.clutch_wake_hold_ms))
                self._clutch_state = ClutchState.ARMING
                self._last_hold_label = "Open Palm Wake"
                if held_ms >= g.clutch_wake_hold_ms:
                    self._clutch_state = ClutchState.ACTIVE
                    self._last_activity_ms = timestamp_ms
                    self._wake_hold_start_ms = None
                    self._last_clutch_progress = 1.0
                    self._last_hold_label = ""
                    self._last_event_label = "Clutch: Active"
                    events.append(GestureEvent(timestamp_ms, "clutch_wake", "system", phase=GesturePhase.TRIGGERED))
            else:
                self._wake_hold_start_ms = None
                self._last_clutch_progress = 0.0
                self._last_hold_label = ""
                self._clutch_state = ClutchState.SLEEPING
            return events, self._snapshot(timestamp_ms, fps)

        # --- Active State ---
        self._last_clutch_progress = 1.0
        self._last_hold_progress = 0.0
        self._last_hold_label = ""
        self._update_retraction_lockout(feat)

        # Clear cooldown phase label cleanly once timer elapses.
        if self._phase == GesturePhase.COOLDOWN and timestamp_ms >= self._cooldown_until_ms:
            self._phase = GesturePhase.IDLE

        # 1. Dual-Threshold Pinch Hysteresis + Continuous Pinch-Slide Axis
        if not self._pinch_engaged:
            # Engage strictly when <= engage ratio (default 0.28).
            if feat.pinch_ratio <= g.pinch_engage_ratio and timestamp_ms >= self._cooldown_until_ms:
                self._pinch_engaged = True
                self._pinch_arm_start_ms = timestamp_ms
                # Anchor on stable palm center (NOT shifting fingertip midpoint) for distance-invariant slides.
                self._pinch_anchor_y = feat.palm_center_ay
                self._pinch_anchor_span = max(0.05, feat.palm_span)
                self._pinch_triggered_this_press = False
                self._pinch_slide_active = False
                self._phase = GesturePhase.ARMED
        else:
            # While engaged, keep activity timer fresh.
            self._last_activity_ms = timestamp_ms
            held_ms = timestamp_ms - (self._pinch_arm_start_ms or timestamp_ms)

            # Check release strictly when >= release ratio (default 0.38 -> full hysteresis band!).
            if feat.pinch_ratio >= g.pinch_release_ratio:
                was_slide = self._pinch_slide_active
                # Fire discrete pinch_tap on release only if not converted into continuous slide.
                if not was_slide and not self._pinch_triggered_this_press and held_ms >= g.toggle_arm_ms:
                    self._pinch_triggered_this_press = True
                    self._phase = GesturePhase.COOLDOWN
                    self._cooldown_until_ms = timestamp_ms + g.toggle_cooldown_ms
                    self._last_event_label = "pinch_tap"
                    events.append(GestureEvent(timestamp_ms, "pinch_tap", "discrete", 1.0, GesturePhase.TRIGGERED))

                if was_slide:
                    # Suppress accidental wave right after releasing volume slide.
                    self._cooldown_until_ms = max(self._cooldown_until_ms, timestamp_ms + 350)
                    events.append(GestureEvent(timestamp_ms, "pinch_slide_end", "hold_end", self._last_volume_value, GesturePhase.IDLE))
                self._pinch_engaged = False
                self._pinch_slide_active = False
                self._pinch_arm_start_ms = None
                self._pinch_anchor_y = None
                self._pinch_triggered_this_press = False
                if self._phase == GesturePhase.ARMED:
                    self._phase = GesturePhase.IDLE
            else:
                # Continuous Pinch-Slide volume control using scale-invariant palm travel in music mode.
                if self._cfg.profile.continuous_mode == "volume_slide" and self._pinch_anchor_y is not None:
                    dy_palm_norm = (self._pinch_anchor_y - feat.palm_center_ay) / self._pinch_anchor_span  # Up = louder
                    if not self._pinch_slide_active and abs(dy_palm_norm) >= g.pinch_slide_start_delta:
                        self._pinch_slide_active = True
                        self._pinch_triggered_this_press = True

                    if self._pinch_slide_active:
                        min_interval_ms = 1000.0 / max(1.0, g.pinch_slide_rate_limit_hz)
                        if (timestamp_ms - self._last_volume_emit_ms) >= min_interval_ms:
                            delta_vol = dy_palm_norm * (g.pinch_slide_gain * 0.25)
                            target_vol = max(0.0, min(1.0, self._last_volume_value + delta_vol))
                            if (
                                self._last_emitted_volume < 0.0
                                or abs(target_vol - self._last_emitted_volume) >= g.pinch_slide_axis_deadband
                            ):
                                self._last_volume_value = target_vol
                                self._last_emitted_volume = target_vol
                                self._pinch_anchor_y = feat.palm_center_ay
                                self._last_volume_emit_ms = timestamp_ms
                                self._last_event_label = f"Volume {int(round(target_vol * 100))}%"
                                events.append(
                                    GestureEvent(
                                        timestamp_ms,
                                        "pinch_slide",
                                        "continuous",
                                        value=target_vol,
                                        phase=GesturePhase.TRIGGERED,
                                    )
                                )
                        self._last_hold_progress = self._last_volume_value
                        self._last_hold_label = f"VOL {int(round(self._last_volume_value * 100))}%"
                # Immediate tap fire if already held past debounce in low-latency game mode.
                elif (
                    self._cfg.profile.continuous_mode != "volume_slide"
                    and not self._pinch_triggered_this_press
                    and held_ms >= g.toggle_arm_ms
                ):
                    self._pinch_triggered_this_press = True
                    self._phase = GesturePhase.COOLDOWN
                    self._cooldown_until_ms = timestamp_ms + g.toggle_cooldown_ms
                    self._last_event_label = "pinch_tap"
                    events.append(GestureEvent(timestamp_ms, "pinch_tap", "discrete", 1.0, GesturePhase.TRIGGERED))
                elif not self._pinch_slide_active:
                    self._last_hold_progress = min(1.0, held_ms / max(1, g.toggle_arm_ms))
                    self._last_hold_label = "Pinch Arm"

        # 2. Sustained Fist Hold (Mute / Blackout / Pause) — ignores short fists!
        if feat.pose_name == "fist" and not self._pinch_engaged:
            if self._fist_arm_start_ms is None:
                self._fist_arm_start_ms = timestamp_ms
                self._fist_triggered = False
            held_ms = timestamp_ms - self._fist_arm_start_ms
            self._last_hold_progress = min(1.0, held_ms / max(1, g.destructive_hold_ms))
            self._last_hold_label = "Fist Hold"
            self._phase = GesturePhase.ARMED if not self._fist_triggered else GesturePhase.COOLDOWN
            if not self._fist_triggered and held_ms >= g.destructive_hold_ms and timestamp_ms >= self._cooldown_until_ms:
                self._fist_triggered = True
                self._cooldown_until_ms = timestamp_ms + g.destructive_cooldown_ms
                self._last_activity_ms = timestamp_ms
                self._last_event_label = "fist_hold"
                events.append(GestureEvent(timestamp_ms, "fist_hold", "discrete", 1.0, GesturePhase.TRIGGERED))
        else:
            if self._fist_arm_start_ms is not None and not self._fist_triggered and self._phase == GesturePhase.ARMED:
                self._phase = GesturePhase.IDLE
            self._fist_arm_start_ms = None
            self._fist_triggered = False

        # 3. Point-Up Hold (Game Boost / Continuous Key Hold)
        if feat.pose_name == "point_up" and not self._pinch_engaged and "point_up_hold" in self._cfg.profile.actions:
            if self._point_arm_start_ms is None:
                self._point_arm_start_ms = timestamp_ms
            held_ms = timestamp_ms - self._point_arm_start_ms
            if not self._point_hold_active and held_ms >= g.toggle_arm_ms:
                self._point_hold_active = True
                self._last_activity_ms = timestamp_ms
                self._last_event_label = "point_up_hold ON"
                events.append(GestureEvent(timestamp_ms, "point_up_hold", "hold_start", 1.0, GesturePhase.TRIGGERED))
        else:
            self._point_arm_start_ms = None
            if self._point_hold_active:
                self._point_hold_active = False
                self._last_event_label = "point_up_hold OFF"
                events.append(GestureEvent(timestamp_ms, "point_up_hold", "hold_end", 0.0, GesturePhase.IDLE))

        # 4. Victory Tap (Slideshow start)
        if feat.pose_name == "victory" and not self._pinch_engaged and "victory_tap" in self._cfg.profile.actions:
            if self._victory_arm_start_ms is None:
                self._victory_arm_start_ms = timestamp_ms
            held_ms = timestamp_ms - self._victory_arm_start_ms
            if not self._victory_triggered and held_ms >= g.toggle_arm_ms and timestamp_ms >= self._cooldown_until_ms:
                self._victory_triggered = True
                self._cooldown_until_ms = timestamp_ms + g.toggle_cooldown_ms
                self._last_activity_ms = timestamp_ms
                self._last_event_label = "victory_tap"
                events.append(GestureEvent(timestamp_ms, "victory_tap", "discrete", 1.0, GesturePhase.TRIGGERED))
        else:
            self._victory_arm_start_ms = None
            self._victory_triggered = False

        # 5. Sliding-window Directional Waves (suppressed while pinching or holding fist)
        if not self._pinch_engaged and feat.pose_name != "fist":
            wave_event = self._detect_wave(feat)
            if wave_event is not None:
                events.append(wave_event)

        return events, self._snapshot(timestamp_ms, fps)

    def _snapshot(self, timestamp_ms: int, fps: float) -> EngineSnapshot:
        lockout_rem = 0
        if self._locked_opposite_dir is not None:
            lockout_rem = max(0, self._retraction_lockout_until_ms - timestamp_ms)

        idle_rem = 0
        if self._clutch_state == ClutchState.ACTIVE and self._last_activity_ms > 0:
            idle_rem = max(0, self._cfg.gestures.idle_auto_sleep_ms - (timestamp_ms - self._last_activity_ms))

        return EngineSnapshot(
            timestamp_ms=timestamp_ms,
            clutch_state=self._clutch_state,
            clutch_progress=self._last_clutch_progress,
            gesture_phase=self._phase,
            active_pose=self._last_pose,
            pinch_ratio=self._last_pinch_ratio,
            pinch_engaged=self._pinch_engaged,
            in_active_zone=self._last_in_zone,
            hold_progress=self._last_hold_progress,
            hold_label=self._last_hold_label,
            tracking_ok=self._tracking_ok,
            dropout_frames=self._dropout_frames,
            last_event=self._last_event_label,
            retraction_lockout_remaining_ms=lockout_rem,
            idle_remaining_ms=idle_rem,
            fps=fps,
            volume_level=self._last_volume_value if self._cfg.profile.continuous_mode == "volume_slide" else None,
        )
