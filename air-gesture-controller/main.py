"""CLI entrypoint for the local, privacy-preserving Webcam Air-Gesture Controller."""

from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path

import cv2

from actions.dispatcher import ActionDispatcher
from actions.preflight import run_preflight
from actions.windows_adapter import WindowsActionAdapter
from capture.webcam import WebcamCapture
from config.loader import load_config, load_profile
from core.clock import FPSTracker, MonotonicClock
from gestures.engine import GestureEngine
from models.fetch_model import fetch_model
from processing.features import FeatureProcessor
from ui.calibration import run_calibration_wizard
from ui.hud import draw_hud
from vision.hand_tracker import HandTracker

PROFILES = ("music", "slides", "browser_game")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Local Webcam Air-Gesture Controller (MediaPipe Tasks)")
    parser.add_argument("--profile", choices=PROFILES, default="music", help="Initial control profile")
    parser.add_argument("--sandbox", action="store_true", help="Safe practice mode (zero OS actions)")
    parser.add_argument("--dry-run", action="store_true", help="Log actions without sending OS keys/audio")
    parser.add_argument("--calibrate", action="store_true", help="Run 5-second pinch calibration wizard on start")
    parser.add_argument("--minimized", action="store_true", help="Start in compact pill HUD mode")
    parser.add_argument("--camera", type=int, default=None, help="Override webcam device index")
    parser.add_argument("--mode", choices=("VIDEO", "LIVE_STREAM"), default=None, help="Override MediaPipe running mode")
    parser.add_argument("--preflight", action="store_true", help="Run diagnostics preflight and exit")
    parser.add_argument("--fetch-model", action="store_true", help="Download/verify hand_landmarker.task and exit")
    parser.add_argument("--debug", action="store_true", help="Enable verbose logging")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    logging.basicConfig(
        level=logging.DEBUG if args.debug else logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )

    if args.fetch_model:
        fetch_model()
        return 0

    cfg = load_config(profile_name=args.profile)
    if args.camera is not None:
        from dataclasses import replace
        cfg = replace(cfg, camera=replace(cfg.camera, device_index=args.camera))
    if args.mode is not None:
        from dataclasses import replace
        cfg = replace(cfg, vision=replace(cfg.vision, running_mode=args.mode))

    model_path = Path(__file__).resolve().parent / cfg.vision.model_path
    if args.preflight:
        results = run_preflight(model_path)
        all_ok = True
        for r in results:
            status = "OK" if r.ok else "FAIL"
            print(f"[{status:4s}] {r.name}: {r.detail}")
            if not r.ok:
                all_ok = False
        return 0 if all_ok else 1

    # Ensure local float16 model bundle exists before opening webcam.
    if not model_path.is_file():
        print("[startup] Model bundle missing; fetching float16 hand_landmarker.task...")
        fetch_model(model_path)

    clock = MonotonicClock()
    fps_tracker = FPSTracker(window_size=30)
    capture = WebcamCapture(cfg.camera, clock=clock)
    tracker = HandTracker(cfg.vision, cfg.active_zone)
    processor = FeatureProcessor(cfg.filter, cfg.active_zone, cfg.vision, cfg.gestures.wave_window_ms)
    engine = GestureEngine(cfg, start_active=False)
    adapter = WindowsActionAdapter(dry_run=(args.dry_run or args.sandbox))
    dispatcher = ActionDispatcher(cfg.profile, adapter, sandbox=args.sandbox)

    # Seed analog volume baseline from OS when available.
    current_vol = adapter.get_master_volume()
    if current_vol is not None:
        engine.set_volume_baseline(current_vol)

    profile_idx = PROFILES.index(args.profile)
    minimized = args.minimized or cfg.ui.minimized_start
    window_title = cfg.ui.window_title

    try:
        if not capture.open():
            print("[error] Unable to open webcam. Check camera permissions or index.", file=sys.stderr)
            return 1
        tracker.start()

        if args.calibrate:
            res = run_calibration_wizard(capture, tracker, processor, window_title)
            if res is not None:
                cfg = load_config(profile_name=PROFILES[profile_idx])
                engine.update_config(cfg)

        print(f"[ready] Running profile '{cfg.profile.display_name}' ({'SANDBOX' if args.sandbox else 'LIVE'}).")
        print("[controls] Hold Open Palm 1s or press [C] to wake | [ESC] Emergency Sleep | [Q] Quit")

        while True:
            frame = capture.read()
            if frame is None or frame.image_bgr is None:
                if not capture.reconnect():
                    print("[error] Webcam disconnected permanently.", file=sys.stderr)
                    break
                processor.reset_state()
                engine.reset_on_dropout(clock.now_ms())
                adapter.release_all_held()
                continue

            obs = tracker.detect(frame)
            feat, did_reset = processor.process(obs)
            if did_reset:
                adapter.release_all_held()

            fps = fps_tracker.tick(frame.timestamp_ms)
            events, snapshot = engine.step(
                feat=feat,
                timestamp_ms=frame.timestamp_ms,
                did_dropout_reset=did_reset,
                dropout_frames=processor.consecutive_dropouts,
                fps=fps,
            )

            for ev in events:
                dispatcher.dispatch(ev)

            hud_img = draw_hud(
                frame_bgr=frame.image_bgr,
                snapshot=snapshot,
                observation=obs,
                active_zone=cfg.active_zone,
                gesture_cfg=cfg.gestures,
                profile_name=cfg.profile.display_name,
                recent_actions=dispatcher.history,
                minimized=minimized,
                sandbox=args.sandbox,
                show_skeleton=cfg.ui.show_skeleton,
            )
            cv2.imshow(window_title, hud_img)

            key = cv2.waitKey(1) & 0xFF
            if key == ord("q"):
                break
            elif key == 27:  # ESC = Universal emergency kill/pause hotkey
                for ev in engine.emergency_sleep(clock.now_ms()):
                    dispatcher.dispatch(ev)
                adapter.release_all_held()
            elif key == ord("c"):
                ev = engine.toggle_clutch_manual(clock.now_ms())
                dispatcher.dispatch(ev)
            elif key == ord("m"):
                minimized = not minimized
            elif key == ord("p"):
                profile_idx = (profile_idx + 1) % len(PROFILES)
                next_name = PROFILES[profile_idx]
                cfg = load_config(profile_name=next_name)
                processor.update_filter_cutoff(cfg.filter.min_cutoff)
                engine.update_config(cfg)
                dispatcher.set_profile(cfg.profile)
                print(f"[profile] Switched to {cfg.profile.display_name}")
            elif key == ord("k"):
                res = run_calibration_wizard(capture, tracker, processor, window_title)
                if res is not None:
                    cfg = load_config(profile_name=PROFILES[profile_idx])
                    engine.update_config(cfg)

    finally:
        # Guaranteed key-up & resource cleanup on normal exit, exception, or Ctrl+C.
        adapter.release_all_held()
        tracker.close()
        capture.close()
        cv2.destroyAllWindows()

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
