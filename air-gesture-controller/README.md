# Production Webcam Air-Gesture Controller (Python · Windows)

A **100% local, privacy-preserving** desktop air-gesture controller built on **Google MediaPipe Tasks Hand Landmarker** (float16 `hand_landmarker.task` bundle — zero deprecated `mediapipe.solutions.hands`), **OpenCV**, **One Euro filtering**, **dual-threshold pinch hysteresis**, **directional wave retraction lockout**, and **Windows Core Audio / keyboard adapters**.

## Architecture

```
air-gesture-controller/
├── models/       # Automated fetch/verify script + local hand_landmarker.task
├── config/       # settings.yaml, loader.py & profiles (music, slides, browser_game)
├── core/         # Immutable data contracts + monotonic ms clock & FPS tracker
├── capture/      # 720p@30 webcam init, single mirror-flip, BGR→RGB, auto-reconnect
├── vision/       # MediaPipe Tasks HandLandmarker wrapper & single-hand owner selector
├── processing/   # Aspect-ratio fix, palm-span normalization, One Euro Filter & dropout reset
├── gestures/     # Static poses, sliding-window wave detector, 4-state machine & Clutch guard
├── actions/      # Profile dispatcher, Windows Core Audio (pycaw), pynput key-up safety & preflight
├── ui/           # Diagnostic HUD, minimized pill mode & 5-second calibration wizard
└── tests/        # Deterministic offline replay suite covering QA-01 through QA-10
```

## Quick Start (Windows)

```powershell
cd air-gesture-controller
.venv\Scripts\python.exe models\fetch_model.py
.venv\Scripts\python.exe main.py --preflight
.venv\Scripts\python.exe main.py --sandbox          # Safe practice mode (zero OS actions)
.venv\Scripts\python.exe main.py --profile music    # Live Music Control
.venv\Scripts\python.exe main.py --profile slides   # Live Slide Deck Control
.venv\Scripts\python.exe main.py --profile browser_game
```

Run the automated 10-scenario QA suite anytime:

```powershell
.venv\Scripts\python.exe -m pytest -v
```

## Privacy Guarantee

- **100% on-device inference** using your local `models/hand_landmarker.task` bundle.
- Frames are **never uploaded** and raw webcam video is **never saved to disk**.
- Offline QA fixtures contain **anonymized numerical landmark coordinates only**.

## Controls & Safety

| Key / Gesture | Behavior |
| --- | --- |
| **Open Palm (hold 1s)** or **`C`** | Wake Clutch (`Gray=Sleeping → Amber=Arming → Green=Active`) |
| **Idle 15 seconds** | Automatic Clutch sleep + releases any held keys |
| **`ESC`** | Universal Emergency Sleep (immediately releases held keys) |
| **Pinch Tap** | Play/Pause (`music`), Advance (`slides`), Jump (`browser_game`) |
| **Pinch + Slide Vertical** | Smooth analog Master Volume (`music`, 2.5% deadband, 18 Hz cap) |
| **Wave Right / Left** | Next/Prev track or slide, Dodge right/left (`850 ms` retraction lockout) |
| **Fist Hold (800 ms)** | Mute/Unmute (`music`), Blackout (`slides`), Pause (`browser_game`) |
| **`K`** | Launch 5-second pinch calibration wizard (`config/calibration.json`) |
| **`M`** | Toggle minimized pill HUD |
| **`P`** | Cycle profiles (`music` → `slides` → `browser_game`) |
| **`Q`** | Quit cleanly (guaranteed key-up cleanup) |

## Windows Permissions & Troubleshooting

| Symptom | Root Cause | Fix |
| --- | --- | --- |
| Camera fails to open | Windows Privacy blocks desktop apps or camera busy | Settings → Privacy & security → Camera → Allow desktop apps; close Zoom/Teams |
| `Missing model bundle` | `hand_landmarker.task` not fetched yet | Run `python models/fetch_model.py` |
| Keys ignored in elevated game/app | Windows UIPI blocks non-admin input to admin windows | Run terminal normally with matching elevation |
| False swipes in dim room | High noise bursts / low confidence | Add soft desk lamp lighting; verify `min_hand_detection_confidence: 0.65` |
| Pinch feels too tight/loose | Hand anatomy differs from defaults | Press **`K`** to run the 5-second calibration wizard |

## Packaging (Optional `.exe`)

```powershell
.venv\Scripts\pip.exe install pyinstaller
.venv\Scripts\pyinstaller.exe --noconfirm --onedir --name AirGestureController ^
  --add-data "models/hand_landmarker.task;models" ^
  --add-data "config;config" main.py
```
