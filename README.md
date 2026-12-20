# Desk Hologram Portal

A cross-device **WebAR Hologram Portal** built with Vite, TypeScript, and Three.js that places a physically grounded, interactive translucent cyan & amber-orange cutaway jet turbine hologram and four optical-glass telemetry cards onto a real desk.

Zero external CDN models, HDRIs, audio files, or fonts are required. All procedural PBR textures, `RoomEnvironment` IBL reflections, GLSL shaders, SVG telemetry charts, QR codes, and Web Audio cues run locally out of the box.

---

## 1. Project Overview & Live Capabilities

- **Hero 3D Object:** High-detail procedural horizontal jet turbine cutaway with:
  - Translucent sapphire-cyan Fresnel outer shroud & CAD wireframe overlays (`EdgesGeometry`)
  - Tapered intake nose spinner cone and **24 spinning twisted airfoil fan blades** (`InstancedMesh`)
  - Counter-rotating Stage 2 fan blades + **5 axial compressor rotor stages** visible right through the glass casing
  - Glowing electric cyan central coaxial shaft, stator rings, and curved `TubeGeometry` coolant conduits
  - Pulsing saturated **amber-orange (`#FF6B00` / `#FFB020`) internal combustion chamber** flame loops & manifolds
- **Visual Modes (1-Tap Toggle):**
  - **Hologram Cutaway (default):** Crystal-clear translucent cyan Fresnel shell with glowing internal blades and amber combustion core.
  - **Hybrid Physical + Holo:** Brushed gunmetal titanium PBR hardware blended with subtle cyan Fresnel optical scanlines.
- **Four Razor-Sharp Optical-Glass Telemetry Cards (2D HTML/CSS + Live Projected SVG Elbow Leaders):**
  1. `ROTOR STAGE 1` — Core Velocity (`14,106 RPM` · `Nominal`) with live tachometer arc & waveform sparkline
  2. `COMBUSTION CHAMBER` — Thermal Output (`644 °C` · `Stable`) with glowing thermal cutaway graphic
  3. `THERMODYNAMICS` — Energy Efficiency (`94.6 %` · `Optimal`) with filled area sparkline
  4. `DIAGNOSTICS` — Maintenance Cycle (`In 14d` · `Active`) with 4-channel health bars
- **Drop-In Asset Slots:** Optional `customModelUrl` (`.glb` with local Draco + KTX2 decoders) and `usdzModelUrl` (Apple AR Quick Look) in `src/config.ts`.

---

## 2. Three-Tier Cross-Device Compatibility Matrix

| Tier | Target Platforms & Browsers | Tracking & Rendering Strategy | Fallbacks & Safeguards |
| --- | --- | --- | --- |
| **Tier 1 — WebXR** | Android Chrome, Samsung Internet, XR Headsets | `immersive-ar` with `requiredFeatures: ['hit-test']` and optional `dom-overlay`, `anchors`, `light-estimation`, `local-floor`. | Automatically drops to Tier 2 or Tier 3 if WebXR is unsupported or rejected. |
| **Tier 2 — Live Camera Desk AR** | iOS Safari (iPhone/iPad) & non-WebXR mobile browsers | Rear camera `getUserMedia` into `<video playsinline muted autoplay>` behind transparent WebGL canvas (`alpha: true`, `scene.background = null`). | Tap-to-place on virtual horizontal desk plane; optional native Apple AR Quick Look `<a rel="ar">` when `CONFIG.usdzModelUrl` is set. |
| **Tier 3 — Virtual Desk 3D Studio** | Desktop browsers, Firefox without WebXR, or camera-denied sessions | Dark architectural obsidian matte desk with subtle cyan perspective drafting grid, `OrbitControls`, keyboard controls, and offline scannable QR handoff. | Zero dead ends; always usable immediately even without camera permissions. |
| **In-App Browser Guard** | Instagram, TikTok, Facebook, Messenger, LinkedIn, WeChat, LINE WebViews | Detects restricted embedded WebView user agents before camera/WebXR can fail. | Clean "Copy Link / Open in Chrome or Safari" escape card + 1-tap Desktop Studio option. |

---

## 3. Architecture & Complete Module Map

```text
index.html (DOM Shell + Video Passthrough + SVG Leader Layer + Modals)
   │
   ▼
src/main.ts (Unified WebXR-compatible setAnimationLoop + Disposal)
   ├── src/types.ts              Strict TypeScript interfaces & state types
   ├── src/config.ts             Centralized configuration, cards & scale caps
   ├── src/capabilityRouter.ts   OS/Browser/WebXR/WebView/Software-GL detection
   ├── src/texturesAndShaders.ts Procedural PBR textures & GLSL Fresnel/combustor shaders
   ├── src/portalScene.ts        Renderer, IBL, occlusion cloak, pedestal, turbine & GLB loader
   ├── src/trackingManager.ts    Tier 1 WebXR, Tier 2 Live Camera, Tier 3 OrbitControls
   ├── src/spatialCards.ts       2D frosted glass HUD cards, 1 Hz telemetry & SVG elbow lines
   ├── src/audioAndHaptics.ts    Procedural Web Audio synth & guarded navigator.vibrate
   ├── src/uiAndMedia.ts         9-state UX controller, gestures, snapshot PNG & QR modal
   └── src/uiController.ts       Public facade re-exporting UIController & helpers
```

| File | Responsibility |
| --- | --- |
| `src/types.ts` | Defines `VisualMode`, `DeliveryTier`, `AppUXState`, `CardDefinition`, `TelemetryReading`, `CapabilityReport`, and analytics event types. |
| `src/config.ts` | Single edit point for `customModelUrl`, `usdzModelUrl`, `telemetryEndpoint`, colors, real-world meter scale, reveal timings, and all 4 card specs. |
| `src/capabilityRouter.ts` | Safely feature-detects `'xr' in navigator`, `isSessionSupported('immersive-ar')`, `getUserMedia`, embedded social WebViews, `prefers-reduced-motion`, and software WebGL rasterizers. |
| `src/texturesAndShaders.ts` | Generates brushed gunmetal titanium albedo/roughness/bump maps, obsidian desk maps, AO contact halo, restrained light-spill decal, cyan drafting grid, dust mote sprite, dark aerospace lab dome, and WebGL1/WebGL2-safe GLSL shaders. |
| `src/portalScene.ts` | Initializes ACES Filmic PBR renderer, `RoomEnvironment` IBL, tight 1024×1024 shadow map, 3-layer desk grounding, invisible occlusion cloak (`renderOrder: 0`), dark gunmetal pedestal (`renderOrder: 1`), translucent cutaway turbine (`renderOrder: 2–3`), and Draco/KTX2 `.glb` auto-loader. |
| `src/trackingManager.ts` | Manages WebXR hit-test/anchors/light-estimation, iOS Safari rear-camera passthrough, tap placement, tracking-loss dimming, and Desktop `OrbitControls`. |
| `src/spatialCards.ts` | Renders 4 razor-sharp HTML/CSS frosted glass cards with live inline SVG gauges/charts, caps `fetchTelemetry()` strictly at 1 Hz, and projects 3D `turbineAssembly` sub-component anchors to crisp SVG elbow leader lines every frame. |
| `src/audioAndHaptics.ts` | Synthesizes portal ignition hum, crystalline card click, and relocate sweep with native Web Audio API (unlocked inside click handler for iOS Safari) plus guarded haptics. |
| `src/uiAndMedia.ts` / `src/uiController.ts` | Implements the 9-state UX machine, touch/pinch gestures, `beforexrselect` UI isolation, PNG snapshot compositor, local QR code modal, ARIA-live telemetry mirror, and interruption recovery. |
| `src/main.ts` | Boots capabilities, wires all modules, runs the unified `setAnimationLoop`, and tears down GPU/MediaStream resources on `pagehide`. |

---

## 4. Spatial Engineering, Visual Realism & Performance Budgets

### Real-World Meter Scale
| Element | Dimension |
| --- | --- |
| Emitter Pedestal Outer Diameter | `0.28 m` |
| Emitter Aperture Inner Diameter | `0.20 m` |
| Hero Assembly Height | `0.28 m` |
| Custom GLB Auto-Normalization | `0.26 m` max extent, bottom-centered |
| Camera Clipping Planes | `near: 0.05 m`, `far: 25 m` |
| Pinch Scale Range | `0.6x` – `1.6x` |

### Recessed Portal Occlusion & 3-Layer Desk Grounding
- **`renderOrder = 0` (Occlusion Cloak):** Invisible open-top cylinder (`colorWrite: false`, `depthWrite: true`) beneath `Y = 0` masks the lower turbine smoothly as it rises from `Y = -0.32 m` to `Y = 0.015 m`.
- **`renderOrder = 1` (Emitter Pedestal & Grounding):**
  - `Y = 0.0005`: `THREE.ShadowMaterial({ opacity: 0.42 })` real-time shadow catcher
  - `Y = 0.0008`: Soft radial dark AO contact halo underneath pedestal flange
  - `Y = 0.0011`: Restrained feathered cyan tabletop light-spill decal
  - Flush brushed gunmetal collar with concentric LED aperture rings and 16 instanced hex bolts
- **`renderOrder = 2–3` (Cutaway Turbine & Volumetric Cone):** Translucent cyan Fresnel glass shell (`depthWrite: false`, additive blending, zero white blowout), crisp CAD `EdgesGeometry` outlines, fiery amber combustion loops, and floating dust motes inside a soft rising beam.

### Mobile Performance & Thermal Ceilings
- **Pixel Ratio:** Clamped strictly to `Math.min(window.devicePixelRatio || 1, 1.75)` (`1.0` on software WebGL).
- **Post-Processing:** Zero `UnrealBloomPass` or heavy full-screen shaders—preserves crisp blade detail, dark contrast, mobile FPS, and transparent camera passthrough.
- **Triangle & Draw-Call Budget:** Designed for **< 45,000 triangles** and **< 30 draw calls** via `InstancedMesh` and `mergeGeometries`.
- **GC Discipline:** Pre-allocated module-level scratch math objects (`_mat4`, `_quat`, `_euler`, `_vec3`, `_scale`) ensure zero per-frame allocations inside the render loop.
- **Memory Lifecycle:** `dispose()` tears down geometries, materials, procedural textures, `PMREMGenerator` render targets, loaders, `AudioContext`, and stops all `MediaStream` tracks on exit.

---

## 5. Complete 9-State User Journey & Gesture Reference

1. **Landing Screen:** Live dark lab preview visible immediately behind a sleek bottom-center glass card with **Launch Desk Portal** (never auto-requests camera on load).
2. **In-App Browser Guard:** Intercepts Instagram, TikTok, Facebook, Messenger, LinkedIn, WeChat, and LINE WebViews with copy-link guidance.
3. **Camera Permission Primer:** Displays strict on-device privacy notice before OS dialog + 1-tap fallback to Virtual Desk 3D Studio.
4. **Surface Scanning & Alignment:** Animated reticle and guidance banner; shows a helpful low-texture desk hint after `6 s`.
5. **Choreographed 1.8 s Reveal:**
   - `0.0–0.4 s`: Pedestal LED rings illuminate + haptic pulse + synthesized hum
   - `0.4–0.7 s`: Soft cyan volumetric beam rises
   - `0.7–1.3 s`: Cutaway turbine rises smoothly out of the occlusion cloak
   - `1.3–1.8 s`: Telemetry cards fan in with `120 ms` stagger
6. **Active Exploration:** Tap any card to focus its subsystem & open the synced ARIA-live Detail Drawer; drag horizontally with 1 finger to rotate (`Y`-axis); pinch with 2 fingers to scale (`0.6x–1.6x`). UI overlays block `beforexrselect` and `pointerdown`/`touchstart` propagation.
7. **Relocate Mode:** Smoothly retracts the turbine into the portal, deletes the old `XRAnchor`, and re-enters reticle scanning without reloading.
8. **Tracking Loss Recovery:** Smoothly dims the hologram and displays a calm re-lock prompt—never snaps or teleports.
9. **Interruption & Context Recovery:** Handles `visibilitychange`, `webglcontextlost`, `webglcontextrestored`, and WebXR `end` with a clean **Tap to Resume Portal** screen.

### Keyboard Shortcuts (Desktop 3D Studio)
- `1`–`4`: Inspect telemetry cards (`Rotor Stage 1`, `Combustion Chamber`, `Thermodynamics`, `Diagnostics`)
- `V`: Toggle `Hologram` / `Hybrid` visual mode
- `C`: Toggle telemetry cards visibility
- `M`: Mute / unmute procedural Web Audio
- `R`: Reset camera and portal scale/rotation
- `Esc`: Close open drawer or modal

---

## 6. Quick Start & Local HTTPS Mobile Testing Guide

```sh
npm install
npm run typecheck   # strict TypeScript check (tsc --noEmit)
npm run build       # production bundle into dist/
```

- **Standard local dev (HTTP on port 3000):**
  ```sh
  npm run dev
  ```
- **Local Wi-Fi HTTPS for real phones (camera & WebXR require HTTPS):**
  ```sh
  npm run dev:https
  ```
  (Enables `@vitejs/plugin-basic-ssl` with `server: { host: '0.0.0.0', port: 3000 }`.)

### Testing on Android (Chrome / Samsung Internet)
1. Ensure your PC and Android phone are on the same Wi-Fi network.
2. Open `https://<your-pc-lan-ip>:3000` in Chrome.
3. Accept the temporary self-signed certificate (*Advanced → Proceed*).
4. Tap **Launch Desk Portal** → **Allow Camera & Start** to enter markerless WebXR.
5. For live logs & shader inspection, connect via USB and open `chrome://inspect#devices` on desktop Chrome.

### Testing on iPhone (Safari)
1. Open `https://<your-pc-lan-ip>:3000` in Safari (or tap **Open on Phone** in Studio mode and scan the QR code).
2. Tap *Show Details → Visit this website* to trust the temporary local dev certificate.
3. Tap **Launch Desk Portal** → **Allow Camera & Start** to enter Live Camera Desk AR, then tap your desk to place the hologram.

---

## 7. Customization Guide

All primary configuration lives in `src/config.ts`:

- **Custom `.glb` (Draco + KTX2):**
  ```ts
  customModelUrl: './models/my-turbine.glb',
  ```
  Place Draco/Basis-compressed assets in `public/models/`. Local decoders are already bundled in `public/decoders/`. Loaded meshes automatically receive cyan Fresnel hologram shading; meshes whose names match `/combust|burn|flame|core|chamber|hot|plasma/i` automatically receive the pulsing amber-orange thermal shader.
- **Custom Apple AR Quick Look `.usdz`:**
  ```ts
  usdzModelUrl: './models/my-turbine.usdz',
  ```
  When non-empty, the native `<a rel="ar">` **Quick Look** button automatically appears in the bottom thumb bar.
- **Live Telemetry Endpoint (1 Hz cap):**
  ```ts
  telemetryEndpoint: 'https://api.example.com/turbine/telemetry',
  ```
  Or set `VITE_TELEMETRY_URL` in `.env`. Accepted JSON numeric keys (flat object or nested under `values`): `rpm`/`velocity`, `temp`/`thermal`, `efficiency`, `maint`/`maintenance`.
- **Printed Marker / Coaster Guidelines (Optional Future Extension):** Use matte uncoated paper/cardstock (`>= 12 cm × 12 cm`, `300 DPI`), avoid glossy lamination to prevent desk glare, and use high-contrast asymmetric geometric artwork.

---

## 8. Production Deployment & QR Code Governance

Deploy `dist/` to **Vercel**, **Netlify**, or **Cloudflare Pages** (all provide automatic HTTPS + global CDN caching).

Recommended HTTP response headers when embedding inside an iframe:
```http
Permissions-Policy: camera=(self), xr-spatial-tracking=(self)
```

For printed QR codes on desks or trade-show cards, always encode a **short redirect URL on your own domain** (for example `https://your-domain.com/ar`) rather than a transient preview URL, so deployments can be upgraded or rolled back without reprinting cards.

---

## 9. Real-World Troubleshooting Playbook

| Issue | Likely Cause | Fix |
| --- | --- | --- |
| Reticle won't lock on desk | Smooth glass, mirror, or pure blank white surface | Place a matte notebook, coaster, or textured sheet in view and move the phone slowly side-to-side. |
| Hologram washed out in sunlight | Direct harsh window glare on white desk | Increase contrast by keeping `Hybrid` mode available or dim desk glare; Fresnel edges stay legible without full-screen bloom. |
| Floating text looks blurry/tilted | Low-res 3D world-space canvas text | Solved: cards render as razor-sharp 2D HTML/CSS overlays with projected SVG elbow leader lines. |
| Camera fails inside Instagram/TikTok | Restricted embedded WebView | The In-App Browser Guard intercepts these user agents and prompts the user to copy the link into Safari or Chrome. |
| Mobile device gets warm | Uncapped DPR or heavy post-processing | DPR is capped at `1.75` and `UnrealBloomPass` is disabled; total scene stays lightweight using `InstancedMesh`. |
| iOS Safari reloads tab | GPU memory leak on mode switch | Explicit `dispose()` cleans geometries, materials, textures, PMREM targets, and stops all `MediaStream` tracks on exit. |
| No audio plays on iPhone | iOS Safari autoplay policy | `AudioContext` is unlocked strictly inside the **Launch Desk Portal** user click handler. |
| Black/paused screen after phone call | Background tab suspension or WebGL context loss | `visibilitychange` and `webglcontextlost` listeners pause the loop and present the **Tap to Resume Portal** screen. |

---

## 10. Pre-Launch Real-Device QA Checklist

- [ ] Tested desk lock on **dark wood**, **white laminate**, **matte fabric**, and **patterned notebook**
- [ ] Tested under **bright daylight**, **warm desk lamp**, and **office fluorescent** lighting
- [ ] Verified WebXR placement, `XRAnchor` drift stability, and `Relocate` cycle on Android Chrome
- [ ] Verified iOS Safari rear-camera `playsinline` playback, tap-to-place, pinch scale, and PNG snapshot download
- [ ] Verified Desktop `OrbitControls`, keyboard shortcuts (`1–4`, `V`, `C`, `M`, `R`, `Esc`), and local QR code scan
- [ ] Verified In-App Browser Guard copy-link flow and camera-denied fallback into Virtual Desk 3D Studio
- [ ] Verified lock-screen/call interruption recovery and zero console errors on throttled 4G
- [ ] Verified `npm run typecheck` and `npm run build` exit with code `0`
