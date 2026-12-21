# Desk Hologram Portal — High-Bypass Dual-Spool Turbofan Cutaway

A cross-device **WebAR Hologram Portal & Metal-View Aerospace Simulation** built with Vite, TypeScript, and Three.js. It launches directly into the photorealistic **100% Metal / Hybrid Cutaway** view featuring woven carbon-composite fan blades, gleaming Ti-6Al-4V leading-edge erosion sheaths, a 115° stepped gunmetal nacelle cutaway, 1,198 instanced blades and vanes, dual-spool counter-rotating kinematics, a 12-burner annular combustor, and four razor-sharp optical-glass telemetry cards anchored directly to live 3D sub-assemblies.

Zero external CDN models, HDRIs, audio files, or fonts are required. Every procedural PBR texture, `RoomEnvironment` IBL reflection, GLSL shader, SVG telemetry chart, QR code, and Web Audio cue runs locally out of the box.

---

## 1. Metal View Engineering Gallery (10 Detailed Reference Renders)

All 10 renders are also viewable inside the live app via the **Gallery** button (top bar, bottom thumb bar, or keyboard shortcut **`G`**).

### 01 · Hero Titanium Cutaway
![01 Hero Titanium Cutaway](./public/assets/gallery/01_metal_hero_cutaway.jpg)
Full 115° stepped cutaway displaying the machined double-walled gunmetal acoustic nacelle (`#141923`), wide-chord fan mouth, 6-stage HP axial compressor, 12-burner annular combustor, and recessed electric cyan optical emitter pedestal (`#00E5FF`).

### 02 · 22 Wide-Chord S-Swept Composite Fan Blades
![02 Wide-Chord S-Swept Fan Blades](./public/assets/gallery/02_metal_fan_blades.jpg)
Macro front intake view modeled after wide-chord GEnx / GE90 architecture: **22 lofted NACA cambered S-swept woven carbon-composite blades** twisting from **56° pitch at the root to 18° at the tip**, separate **Ti-6Al-4V leading-edge erosion sheaths** wrapped onto the front 17% of every blade, interlocking dovetail root platforms, glossy obsidian spinner cone with painted white spiral safety swirl, **22 anodized retainer clip tabs**, and **36 axial intake flange bolts**.

### 03 · 6-Stage HP Axial Compressor
![03 6-Stage HP Axial Compressor](./public/assets/gallery/03_metal_compressor_stages.jpg)
Six progressively tighter-radius counter-rotating high-pressure rotor disks stepping from **36 → 42 → 48 → 54 → 60 → 68 blades** (**308 rotor blades**), alternated with six opposite-pitch stationary stator rings (**30 → 36 → 42 → 48 → 54 → 62 = 272 vanes**), inter-stage stepped rotor drum spacers, outer stator shrouds, and an external **VIGV (Variable Inlet Guide Vane)** actuator rail.

### 04 · 12-Burner Annular Combustor Core
![04 12-Burner Annular Combustor Core](./public/assets/gallery/04_metal_combustor_cutaway.jpg)
Toroidal SiC ceramic-matrix liner housing **12 curved swirl-cup burner arches** fed by **12 radial fuel-injector stems** tied directly into an exterior manifold ring. Dynamic combustion plasma glows organically inside the core (nominal **644 °C**, TIT **1350 K**) with tightly scoped point-light attenuation so warm bounce light never leaks onto the front fan or cyan pedestal rings. Burner can `#1` serves as the localized pulsing thermal-anomaly zone.

### 05 · HP/LP Turbine, 12 Radial Struts & 16 Scalloped Chevrons
![05 HP/LP Turbine & Scalloped Chevrons](./public/assets/gallery/05_metal_exhaust_turbine.jpg)
Rear propulsion section pairing a **2-stage HP turbine** (`38 / 44` blades on the counter-rotating HP spool) and **2-stage LP turbine** (`48 / 54` blades on the LP spool) with **3 stationary NGV rings** (`36 / 40 / 44` vanes). Terminates in a closed double-walled convergent `LatheGeometry` exhaust nozzle with **24 flange bolts**, **12 straight radial airfoil frame struts**, **16 sculpted beveled chevron petals** contoured along the tapered rear rim, and a multi-ribbed supersonic inner tailcone.

### 06 · Exploded Dual-Spool Assembly
![06 Exploded Dual-Spool Assembly](./public/assets/gallery/06_metal_exploded_assembly.jpg)
Clean longitudinal separation along the engine `X` axis showing `intake_cone`, `fan_stage_1`, `compressor_stages`, `combustion_chamber`, and `exhaust_nozzle`. Mirrors the live **Exploded View** slider (`0–100%`) while keeping the scoped combustor light locked to `combustion_chamber`.

### 07 · Core Flow Splitter, 40 Bypass OGVs & 3-Stage LP Booster
![07 Core Splitter, 40 OGVs & LP Booster](./public/assets/gallery/07_metal_ogv_booster.jpg)
Aerodynamic core flow splitter lip cleanly dividing cold bypass airflow across **40 cambered Bypass Outlet Guide Vanes (OGVs)** from core airflow entering the **3-stage LP booster compressor** (`32 / 36 / 42` rotors + `28 / 32 / 38` stators). Eliminates any hollow void behind the front fan.

### 08 · Coaxial Dual-Spool Shaft & Epicyclic Bearing Cages
![08 Coaxial Dual-Spool & Bearing Cage](./public/assets/gallery/08_metal_bearing_shaft.jpg)
Concentric inner LP shaft nested inside a thicker ribbed HP outer drum with labyrinth knife-edge seal collars and **two exposed 16-ball steel roller bearing cages** orbiting at true epicyclic `0.46×` shaft angular velocity.

### 09 · Finned Accessory Gearbox & Bleed-Air Hydraulics
![09 Finned Accessory Gearbox & Hydraulics](./public/assets/gallery/09_metal_gearbox_hydraulics.jpg)
CNC-machined lower accessory gearbox featuring longitudinal cooling fins, dual chamfered end caps, side accessory pump cylinder, structural shroud mounting brackets, hydraulic manifolds, and top pylon mounting deck.

### 10 · Full Metal View HUD Studio
![10 Full Metal View HUD Studio](./public/assets/gallery/10_metal_blueprint_hud.jpg)
Complete Desktop 3D Studio presentation with the four frosted optical-glass telemetry cards (`ROTOR STAGE 1`, `COMBUSTION CHAMBER`, `THERMODYNAMICS`, `DIAGNOSTICS`), dynamic SVG elbow leaders tracking exact 3D `Object3D` anchor nodes, and automatic right-card reflow when the **Parameter Controls** drawer opens.

---

## 2. Mechanical Bill of Blades & Coupled Physics

| Sub-Assembly | Named Node | Blade / Hardware Count | Spool / Motion |
| --- | --- | --- | --- |
| **Ogive Spinner** | `intake_cone` | Spiral safety swirl + `22` clip tabs | LP Spool (`1.00×`) |
| **Front Wide-Chord Fan** | `fan_stage_1` | `22` S-swept carbon blades + `22` Ti sheaths + `22` root platforms | LP Spool (`1.00×`) |
| **Bypass Transition** | `fan_stage_1` / `compressor_stages` | Core splitter lip + `40` OGVs + 3-stage LP booster (`32/36/42` rotors, `28/32/38` stators) | Rotors on LP (`1.00×`) |
| **HP Axial Compressor** | `compressor_stages` | 6 stages: `36/42/48/54/60/68` rotors (`308`) + `30/36/42/48/54/62` stators (`272`) | HP Spool (`-1.48×`) |
| **Dual-Spool Shaft** | `central_shaft` | LP shaft + HP drum + `11` seal collars + `2 × 16` bearing balls | Bearing cages (`0.46×`) |
| **Annular Combustor** | `combustion_chamber` | `12` burner arches + `12` radial fuel stems + manifold ring | Stationary (live flame shader) |
| **HP Turbine** | `exhaust_nozzle` | 2 stages: `38/44` rotors + `36/40` NGVs | HP Spool (`-1.48×`) |
| **LP Turbine** | `exhaust_nozzle` | 2 stages: `48/54` rotors + `44/44` NGVs | LP Spool (`1.00×`) |
| **Exhaust Nozzle** | `exhaust_nozzle` | Double-walled convergent nozzle + `12` radial struts + `16` beveled chevrons + `24` flange bolts + ribbed tailcone | Stationary |
| **Outer Nacelle** | `outer_shroud` | 115° stepped cutaway + `36` intake bolts + pylon deck + finned gearbox + bleed ducts | Stationary |

**Total Instanced Blades & Vanes:** **1,198** precision airfoil elements rendered via `InstancedMesh` for smooth real-time performance.

---

## 3. Visual Modes & Live Simulation Controls

- **Default Launch Mode — Metal / Hybrid Cutaway (`100% Metal`):**
  - Woven dark carbon-composite fan blades (`#161D27`), brushed Ti-6Al-4V sheaths (`#D0DCE8`), glossy obsidian spinner dome (`#101620`), steel bearing balls & flange bolts (`#CBD5E1`), cool aerospace front-left intake fill light (`#D8EFFF`), and ultra-restrained selective bloom (`threshold: 0.95`, `strength: 0.065`) so zero white or orange glare ever fogs blade detail or tints the cyan emitter pedestal.
  - Retains crisp subtle cyan holographic edge traces (`holoAccentWireMat` at `0.14` opacity) along the cutaway nacelle.
- **1-Tap Layer Switches:** `Hybrid` (default 100% Metal), `Hologram` (translucent sapphire-cyan Fresnel cutaway), and `Thermal` (false-color thermal gradient).
- **Operating Regime Presets:** `Idle`, `Cruise` (`14,106 RPM` / `644 °C`), `Max` (`16,400 RPM` with pulsing exhaust shock rings), and `Anomaly` (localized unstable burner can `#1`, exploded inspection, elevated vibration & warning pills). Presets preserve your active Metal/Hologram blend.
- **Parameter Sliders & Toggles:** Throttle/RPM, Combustor Heat (with `Coupled Heat` toggle), Exploded View (`0–100%`), Turbine Rotation, Hologram/Metal blend, Beam & Bloom, Maintenance Cycle, `Airflow` streamlines (`120` accelerating ribbons), `Auto-Spin`, and `Reset All` (returns cleanly to Hybrid 100% Metal).
- **Non-Overlapping Layout:** Opening **Controls** on desktop (`>= 1120px`) smoothly shifts the right telemetry cards left (`right: 348px`) and updates projected SVG elbow leaders live every frame so zero card text is ever clipped.

---

## 4. Three-Tier Cross-Device Compatibility Matrix

| Tier | Target Platforms & Browsers | Tracking & Rendering Strategy | Fallbacks & Safeguards |
| --- | --- | --- | --- |
| **Tier 1 — WebXR** | Android Chrome, Samsung Internet, XR Headsets | `immersive-ar` with `requiredFeatures: ['hit-test']` and optional `dom-overlay`, `anchors`, `light-estimation`, `local-floor`. | Automatically drops to Tier 2 or Tier 3 if WebXR is unsupported or rejected. |
| **Tier 2 — Live Camera Desk AR** | iOS Safari (iPhone/iPad) & non-WebXR mobile browsers | Rear camera `getUserMedia` into `<video playsinline muted autoplay>` behind transparent WebGL canvas (`alpha: true`, `scene.background = null`). | Tap-to-place on virtual horizontal desk plane; optional native Apple AR Quick Look `<a rel="ar">` when `CONFIG.usdzModelUrl` is set. |
| **Tier 3 — Virtual Desk 3D Studio** | Desktop browsers, Firefox without WebXR, or camera-denied sessions | Dark architectural obsidian matte desk with subtle cyan perspective drafting grid, `OrbitControls`, keyboard shortcuts, and offline QR handoff. | Zero dead ends; immediately usable without camera permissions. |
| **In-App Browser Guard** | Instagram, TikTok, Facebook, Messenger, LinkedIn, WeChat, LINE WebViews | Detects restricted embedded WebView user agents before camera/WebXR can fail. | Clean copy-link escape card + 1-tap Desktop Studio option. |

---

## 5. Architecture & Module Map

```text
index.html (DOM Shell + Video Passthrough + SVG Leader Layer + Gallery & Modals)
   │
   ▼
src/main.ts (Unified WebXR-compatible setAnimationLoop + Disposal)
   ├── src/types.ts              Strict TypeScript interfaces & state types
   ├── src/config.ts             Centralized configuration, defaultVisualMode ('hybrid'), cards & scale caps
   ├── src/capabilityRouter.ts   OS/Browser/WebXR/WebView/Software-GL detection
   ├── src/texturesAndShaders.ts Procedural PBR textures & GLSL Fresnel/combustor shaders
   ├── src/portalScene.ts        Renderer, IBL, occlusion cloak, pedestal, 1,198-blade turbine & GLB loader
   ├── src/trackingManager.ts    Tier 1 WebXR, Tier 2 Live Camera, Tier 3 OrbitControls
   ├── src/spatialCards.ts       2D frosted glass HUD cards, 1 Hz telemetry & SVG elbow lines
   ├── src/audioAndHaptics.ts    Procedural Web Audio synth & guarded navigator.vibrate
   ├── src/uiAndMedia.ts         9-state UX controller, Parameter Controls, 10-image Gallery, snapshot & QR
   └── src/uiController.ts       Public facade re-exporting UIController & helpers
```

---

## 6. Keyboard Shortcuts (Desktop 3D Studio)

- `1`–`4`: Inspect telemetry cards (`Rotor Stage 1`, `Combustion Chamber`, `Thermodynamics`, `Diagnostics`)
- `V`: Toggle `Hybrid` (Metal) / `Hologram` visual mode
- `P`: Open / close **Parameter Controls** drawer
- `G`: Open **Metal View Engineering Gallery** (use `←` / `→` to step through all 10 renders)
- `C`: Toggle telemetry cards visibility
- `M`: Mute / unmute procedural Web Audio
- `R`: Reset camera and portal scale/rotation
- `Esc`: Close open drawer, Controls, Gallery, or modal

---

## 7. Quick Start & Local HTTPS Mobile Testing

```sh
npm install
npm run typecheck   # strict TypeScript check (tsc --noEmit)
npm run build       # production bundle into dist/
```

- **Local dev (HTTP on port 3000):** `npm run dev`
- **Local Wi-Fi HTTPS for real phones (camera & WebXR require HTTPS):** `npm run dev:https`

### Customization (`src/config.ts`)
- **Custom `.glb` (Draco + KTX2):** Set `customModelUrl: './models/my-turbine.glb'` (local decoders live in `public/decoders/`).
- **Apple AR Quick Look `.usdz`:** Set `usdzModelUrl: './models/my-turbine.usdz'`.
- **Live Telemetry Endpoint (1 Hz cap):** Set `telemetryEndpoint` or `VITE_TELEMETRY_URL`.

---

## 8. Troubleshooting & Performance Notes

- **Zero Glare Blowout in Metal View:** `combustorLight` is parented inside `combustion_chamber` with `distance: 0.11, decay: 2.8`, `amberSpill` sits strictly behind the emitter pedestal rings (`0.16 × 0.16`, opacity `0.05–0.11`), and `UnrealBloomPass` runs at `threshold: 0.95` / `strength: 0.065` in Metal mode (disabled entirely during AR passthrough for crisp alpha and mobile battery life).
- **Zero Mesh Gaps or Twisted Geometry:** Both the core flow splitter and the double-walled convergent exhaust nozzle orient cleanly along `+X`, radial exhaust struts and combustor fuel stems share exact right-handed `rotateX` phase math, and the 16 beveled chevron petals use an `InstancedMesh` row so `mergeGeometries` never mixes indexed and non-indexed geometries.
- **Software WebGL Safety:** Caps DPR at `1.0`, disables CSS backdrop blur over CPU canvases, and guards all GPU/MediaStream cleanup inside `dispose()`.
