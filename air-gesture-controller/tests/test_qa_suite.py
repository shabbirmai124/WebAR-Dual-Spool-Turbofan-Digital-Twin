"""Deterministic offline replay QA suite covering ALL 10 mandatory scenarios + safety regressions."""

from __future__ import annotations

import math
from pathlib import Path
from typing import List, Tuple

import pytest

from actions.dispatcher import ActionDispatcher
from actions.windows_adapter import WindowsActionAdapter
from config.loader import load_config
from core.types import ClutchState, GestureEvent
from gestures.engine import GestureEngine
from processing.features import FeatureProcessor
from tests.fixtures import make_hand
from vision.hand_tracker import select_owned_hand


def _build_pipeline(profile_name: str = "music", start_active: bool = True):
    cfg = load_config(profile_name=profile_name, calibration_path=None)
    processor = FeatureProcessor(cfg.filter, cfg.active_zone, cfg.vision, cfg.gestures.wave_window_ms)
    engine = GestureEngine(cfg, start_active=start_active)
    return cfg, processor, engine


def _replay(processor: FeatureProcessor, engine: GestureEngine, observations) -> List[GestureEvent]:
    all_events: List[GestureEvent] = []
    for ts_ms, obs in observations:
        feat, did_reset = processor.process(obs)
        events, _ = engine.step(feat, ts_ms, did_dropout_reset=did_reset, dropout_frames=processor.consecutive_dropouts)
        all_events.extend(events)
    return all_events


def test_qa01_distance_invariance():
    """QA-01: Pinch fires identically at 45 cm (large), 75 cm (medium), and 110 cm (small)."""
    for palm_span in (0.28, 0.16, 0.095):
        _, proc, eng = _build_pipeline("music", start_active=True)
        seq = []
        ts = 0
        # Settle open hand
        for _ in range(5):
            seq.append((ts, make_hand(ts, palm_span=palm_span, pinch_ratio=0.72, fingers=(True, True, True, True, True))))
            ts += 33
        # Engage pinch for 260 ms (past 150 ms arm debounce)
        for _ in range(8):
            seq.append((ts, make_hand(ts, palm_span=palm_span, pinch_ratio=0.18, fingers=(False, True, True, True, True))))
            ts += 33
        # Release cleanly
        for _ in range(6):
            seq.append((ts, make_hand(ts, palm_span=palm_span, pinch_ratio=0.68, fingers=(True, True, True, True, True))))
            ts += 33

        events = _replay(proc, eng, seq)
        taps = [e for e in events if e.name == "pinch_tap"]
        assert len(taps) == 1, f"Expected 1 pinch_tap at palm_span={palm_span}, got {len(taps)}"


def test_qa02_boundary_hover_hysteresis():
    """QA-02: Finger trembling between 0.27 and 0.35 (inside [0.28, 0.38] hysteresis band) fires at most once."""
    _, proc, eng = _build_pipeline("music", start_active=True)
    seq = []
    ts = 0
    for _ in range(4):
        seq.append((ts, make_hand(ts, pinch_ratio=0.70, fingers=(True, True, True, True, True))))
        ts += 33
    # Dip just below engage (0.27), then jitter 40 frames inside the hysteresis dead zone (0.27..0.35).
    for i in range(40):
        ratio = 0.26 if i % 2 == 0 else 0.34
        seq.append((ts, make_hand(ts, pinch_ratio=ratio, fingers=(False, True, True, True, True))))
        ts += 33
    # Finally release cleanly past 0.38.
    for _ in range(6):
        seq.append((ts, make_hand(ts, pinch_ratio=0.68, fingers=(True, True, True, True, True))))
        ts += 33

    events = _replay(proc, eng, seq)
    taps = [e for e in events if e.name == "pinch_tap"]
    assert len(taps) <= 1, f"Hysteresis violated! Expected <=1 pinch_tap, got {len(taps)}"


def test_qa03_wave_plus_retraction_no_double_trigger():
    """QA-03: Right wave followed by return-to-center fires exactly one wave_right and zero wave_left."""
    _, proc, eng = _build_pipeline("music", start_active=True)
    seq = []
    ts = 0
    # Wave right smoothly from x=0.32 -> x=0.68 in 240 ms.
    for i in range(9):
        cx = 0.32 + (i / 8.0) * 0.36
        seq.append((ts, make_hand(ts, palm_cx=cx, palm_cy=0.60, palm_span=0.16)))
        ts += 30
    # Immediate retraction back to center x=0.68 -> x=0.36 within lockout window.
    for i in range(9):
        cx = 0.68 - (i / 8.0) * 0.32
        seq.append((ts, make_hand(ts, palm_cx=cx, palm_cy=0.60, palm_span=0.16)))
        ts += 30

    events = _replay(proc, eng, seq)
    rights = [e for e in events if e.name == "wave_right"]
    lefts = [e for e in events if e.name == "wave_left"]
    assert len(rights) == 1, f"Expected 1 wave_right, got {len(rights)}"
    assert len(lefts) == 0, f"Retraction leaked! Expected 0 wave_left, got {len(lefts)}"


def test_qa04_talking_with_hands_zero_triggers():
    """QA-04: 60 seconds of natural conversational hand motion triggers zero actions."""
    _, proc, eng = _build_pipeline("music", start_active=True)
    seq = []
    # 60 seconds at ~15 FPS = 900 samples.
    for i in range(900):
        ts = i * 66
        cx = 0.50 + math.sin(i * 0.14) * 0.06
        cy = 0.56 + math.cos(i * 0.19) * 0.07
        seq.append((ts, make_hand(ts, palm_cx=cx, palm_cy=cy, palm_span=0.16, pinch_ratio=0.72)))

    events = _replay(proc, eng, seq)
    action_events = [e for e in events if e.event_type != "system"]
    assert len(action_events) == 0, f"Conversational motion caused false triggers: {action_events}"


def test_qa05_pinch_slide_volume_monotonic_and_rate_capped():
    """QA-05: Pinch-slide emits monotonic volume updates capped <=20 Hz with no trailing swipe."""
    _, proc, eng = _build_pipeline("music", start_active=True)
    eng.set_volume_baseline(0.30)
    seq = []
    ts = 0
    # Engage pinch steadily at y=0.76
    for _ in range(5):
        seq.append((ts, make_hand(ts, palm_cy=0.76, pinch_ratio=0.16, fingers=(False, True, True, True, True))))
        ts += 20
    # Slide hand smoothly upward from y=0.76 -> y=0.40 over 1.2s at 50 Hz (testing rate limit!).
    for i in range(60):
        cy = 0.76 - (i / 59.0) * 0.36
        seq.append((ts, make_hand(ts, palm_cy=cy, pinch_ratio=0.16, fingers=(False, True, True, True, True))))
        ts += 20
    # Release cleanly
    for _ in range(8):
        seq.append((ts, make_hand(ts, palm_cy=0.40, pinch_ratio=0.70, fingers=(True, True, True, True, True))))
        ts += 25

    events = _replay(proc, eng, seq)
    vol_events = [e for e in events if e.name == "pinch_slide"]
    wave_events = [e for e in events if e.name.startswith("wave_")]

    assert len(vol_events) >= 3, "Expected multiple smooth analog volume updates"
    assert len(wave_events) == 0, "Release from pinch-slide must not trigger a wave"
    # Verify monotonic increase & minimum interval >= ~50 ms (<=20 Hz).
    for a, b in zip(vol_events, vol_events[1:]):
        assert b.value >= a.value - 1e-6, "Volume updates should be monotonic"
        assert (b.timestamp_ms - a.timestamp_ms) >= 50, "Volume rate limit exceeded 20 Hz"


def test_qa06_tracking_dropout_resets_filters_and_prevents_spike():
    """QA-06: Abrupt 6-frame dropout mid-hold flushes state, releases held keys & avoids re-entry velocity spike."""
    _, proc, eng = _build_pipeline("browser_game", start_active=True)
    seq = []
    ts = 0
    # Hold point-up boost key on the left side of active box (x=0.25)
    for _ in range(8):
        seq.append((ts, make_hand(ts, palm_cx=0.25, palm_cy=0.60, fingers=(False, True, False, False, False))))
        ts += 33
    # 6-frame abrupt tracking dropout (>4 frame threshold)
    for _ in range(6):
        seq.append((ts, None))
        ts += 33
    # Re-enter on opposite side (x=0.75) — must NOT trigger false wave_right spike!
    for _ in range(4):
        seq.append((ts, make_hand(ts, palm_cx=0.75, palm_cy=0.60, fingers=(True, True, True, True, True))))
        ts += 33

    events = _replay(proc, eng, seq)
    names = [e.name for e in events]
    assert "point_up_hold" in names
    assert any(e.name == "point_up_hold" and e.event_type == "hold_end" for e in events), "Held key must release on dropout"
    assert "wave_right" not in names and "wave_left" not in names, "Re-entry after dropout caused velocity spike!"


def test_qa07_background_person_does_not_steal_focus():
    """QA-07: Smaller/out-of-zone background hand cannot steal focus from active-zone hand."""
    cfg = load_config(profile_name="music", calibration_path=None)
    foreground = make_hand(100, palm_cx=0.50, palm_cy=0.62, palm_span=0.16, confidence=0.90)
    background_waver = make_hand(100, palm_cx=0.10, palm_cy=0.15, palm_span=0.22, confidence=0.95)

    owned = select_owned_hand(
        observations=[background_waver, foreground],
        active_zone=cfg.active_zone,
        min_palm_span=cfg.vision.min_palm_span,
        min_detection_conf=cfg.vision.min_hand_detection_confidence,
        min_presence_conf=cfg.vision.min_hand_presence_confidence,
    )
    assert owned is foreground, "Active-zone foreground hand must win ownership over background person"


def test_qa08_low_light_noise_burst_rejected():
    """QA-08: Low-confidence jittery frames are rejected cleanly with zero crashes or phantom triggers."""
    _, proc, eng = _build_pipeline("music", start_active=True)
    seq = []
    for i in range(30):
        ts = i * 33
        noisy_cx = 0.20 if i % 2 == 0 else 0.80
        seq.append((ts, make_hand(ts, palm_cx=noisy_cx, palm_cy=0.60, confidence=0.35)))

    events = _replay(proc, eng, seq)
    action_events = [e for e in events if e.event_type != "system"]
    assert len(action_events) == 0


def test_qa09_out_of_zone_reach_ignored():
    """QA-09: Reaching across frame outside the active control box produces zero triggers."""
    _, proc, eng = _build_pipeline("music", start_active=True)
    seq = []
    ts = 0
    # Wave rapidly along the top strip (y=0.12, strictly above active zone y_min=0.30).
    for i in range(12):
        cx = 0.15 + (i / 11.0) * 0.70
        seq.append((ts, make_hand(ts, palm_cx=cx, palm_cy=0.12, pinch_ratio=0.18)))
        ts += 30

    events = _replay(proc, eng, seq)
    assert len([e for e in events if e.event_type != "system"]) == 0


def test_qa10_short_fist_vs_sustained_mute():
    """QA-10: 250 ms fist resets to Idle; 1,000 ms fist triggers fist_hold (Mute) exactly once."""
    _, proc, eng = _build_pipeline("music", start_active=True)
    seq = []
    ts = 0
    # Short 250 ms fist (below 800 ms hold requirement)
    for _ in range(8):
        seq.append((ts, make_hand(ts, fingers=(False, False, False, False, False))))
        ts += 33
    # Relax
    for _ in range(6):
        seq.append((ts, make_hand(ts, fingers=(True, True, True, True, True))))
        ts += 33
    events_short = _replay(proc, eng, seq)
    assert len([e for e in events_short if e.name == "fist_hold"]) == 0

    # Sustained 1,000 ms fist
    seq_long = []
    for _ in range(32):
        seq_long.append((ts, make_hand(ts, fingers=(False, False, False, False, False))))
        ts += 33
    events_long = _replay(proc, eng, seq_long)
    mutes = [e for e in events_long if e.name == "fist_hold"]
    assert len(mutes) == 1, f"Expected exactly 1 fist_hold mute trigger, got {len(mutes)}"


def test_regression_no_deprecated_solutions_hands_import():
    """Audit: Verify codebase AST contains zero legacy mediapipe.solutions imports/references."""
    import ast

    root = Path(__file__).resolve().parent.parent
    offenders = []
    for py_file in root.rglob("*.py"):
        if ".venv" in py_file.parts or "tests" in py_file.parts:
            continue
        tree = ast.parse(py_file.read_text(encoding="utf-8"), filename=str(py_file))
        for node in ast.walk(tree):
            if isinstance(node, ast.ImportFrom) and node.module and "mediapipe.solutions" in node.module:
                offenders.append(f"{py_file}:{node.lineno}")
            elif isinstance(node, ast.Attribute) and node.attr == "solutions":
                offenders.append(f"{py_file}:{node.lineno}")
    assert not offenders, f"Deprecated mediapipe.solutions usage found in: {offenders}"


def test_regression_emergency_sleep_releases_held_keys():
    """Safety: Emergency sleep immediately releases any held game keys."""
    cfg, _, eng = _build_pipeline("browser_game", start_active=True)
    adapter = WindowsActionAdapter(dry_run=True)
    dispatcher = ActionDispatcher(cfg.profile, adapter, sandbox=False)

    adapter.hold_key_down("up")
    assert "up" in adapter.held_keys

    for ev in eng.emergency_sleep(timestamp_ms=1000):
        dispatcher.dispatch(ev)

    assert len(adapter.held_keys) == 0
    assert eng.clutch_state == ClutchState.SLEEPING
