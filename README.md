# Desk Hologram Portal — High-Bypass Dual-Spool Turbofan Cutaway

> An interactive, cross-device **WebAR Hologram Portal & Metal-View Aerospace Telemetry Simulation** built with **Vite**, **TypeScript**, and **Three.js**. Launches directly into a photorealistic **100% Metal / Hybrid Cutaway** view of a dual-spool high-bypass turbofan engine featuring **1,198 instanced airfoil blades and vanes**, custom GLSL Fresnel & combustion shaders, **4 floating optical-glass telemetry cards** anchored to live 3D sub-assemblies, and seamless delivery across **Android WebXR**, **iOS Safari Live Camera AR**, and **Desktop 3D Studio**.

[![Runtime](https://img.shields.io/badge/Runtime-Node.js%2022%20%7C%20WebGL2-00E5FF?style=flat-square)](https://nodejs.org/)
[![Three.js](https://img.shields.io/badge/Three.js-0.172.0-000000?style=flat-square&logo=three.js)](https://threejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict%20Mode-3178C6?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6.1.0-646CFF?style=flat-square&logo=vite)](https://vitejs.dev/)
[![WebXR](https://img.shields.io/badge/WebXR-immersive--ar-FF6B00?style=flat-square)](https://www.w3.org/TR/webxr/)
[![License](https://img.shields.io/badge/License-BSL--1.0-34D399?style=flat-square)](./LICENSE)

**Created & maintained by [Md Shabbir Mia](mailto:shabbirmia520@gmail.com)** (`shabbirmia520@gmail.com`).

**Zero external CDN dependencies.** Every procedural PBR texture, `RoomEnvironment` IBL reflection, GLSL shader, SVG telemetry chart, Draco/KTX2 decoder, QR code generator, and Web Audio synthesizer cue runs 100% locally out of the box.

---

## Table of Contents

1. [Overview & Key Highlights](#1-overview--key-highlights)
2. [Engineering Render Gallery (All 10 Views)](#2-engineering-render-gallery-all-10-views)
3. [Live App Captures, Visual Modes & Engineering Evolution](#3-live-app-captures-visual-modes--engineering-evolution)
4. [Mechanical Bill of Blades & Coupled Physics](#4-mechanical-bill-of-blades--coupled-physics)
5. [Visual Modes, Shaders & Procedural PBR Pipeline](#5-visual-modes-shaders--procedural-pbr-pipeline)
6. [Live Simulation Controls & Telemetry System](#6-live-simulation-controls--telemetry-system)
7. [Three-Tier Cross-Device Compatibility Matrix](#7-three-tier-cross-device-compatibility-matrix)
8. [9-State UX Flow & Safety Safeguards](#8-9-state-ux-flow--safety-safeguards)
9. [Keyboard Shortcuts & Touch Gestures](#9-keyboard-shortcuts--touch-gestures)
10. [Architecture, Module Map & Project Structure](#10-architecture-module-map--project-structure)
11. [Quick Start, Scripts & Local HTTPS Mobile Testing](#11-quick-start-scripts--local-https-mobile-testing)
12. [Configuration & Customization](#12-configuration--customization)
13. [Audio, Haptics & Snapshot Export](#13-audio-haptics--snapshot-export)
14. [Performance Engineering & Troubleshooting](#14-performance-engineering--troubleshooting)
15. [Author & Contact](#15-author--contact)
16. [License](#16-license)

---

## 1. Overview & Key Highlights

**Desk Hologram Portal** places a precision-engineered, meter-scaled (`0.28 m` emitter pedestal, `0.28 m` hero height) high-bypass dual-spool turbofan hologram directly onto a real or virtual desk surface:

- **1,198 Instanced Airfoil Elements:** Lofted GEnx/GE90-inspired wide-chord S-swept woven carbon-composite fan blades, Ti-6Al-4V leading-edge erosion sheaths, 40 cambered bypass Outlet Guide Vanes (OGVs), 3-stage LP booster, 6-stage counter-rotating HP axial compressor, 2-stage HP turbine, 2-stage LP turbine, and 4 stationary NGV rings.
- **12-Burner Annular Combustor:** Toroidal SiC ceramic-matrix liner, 12 swirl-cup burner arches, 12 radial fuel-injector stems linked to an exterior manifold ring, dynamic GLSL plasma flames, and a localized thermal-anomaly simulation on burner can `#1`.
- **115° Stepped Acoustic Nacelle Cutaway:** Machined double-walled gunmetal shell (`#141923`) with 36 axial intake flange bolts, top pylon mounting deck, finned CNC accessory gearbox, bleed-air ducts, VIGV actuator rail, and a double-walled convergent exhaust nozzle with 12 radial struts, 16 beveled chevron petals, 24 rear flange bolts, and a multi-ribbed tailcone.
- **Optical-Glass Telemetry HUD:** Four frosted glassmorphism readout cards (`ROTOR STAGE 1`, `COMBUSTION CHAMBER`, `THERMODYNAMICS`, `DIAGNOSTICS`) with live 1 Hz updates, dynamic SVG elbow leader lines projected from exact 3D `Object3D` anchor nodes, and automatic screen-reader (`aria-live="polite"`) mirroring.
- **Cross-Device AR & Studio Routing:** Automatic capability probing selects **Tier 1 (WebXR `immersive-ar`)**, **Tier 2 (Live Rear-Camera Desk AR for iOS Safari / non-WebXR mobile)**, or **Tier 3 (Virtual Dark Lab 3D Studio with `OrbitControls`)**, complete with an embedded social WebView guard.
- **100% On-Device Privacy:** Camera frames are never recorded, stored, or uploaded. All processing stays strictly in the browser.
- **Built-in 10-Image Reference Gallery:** Browse all ten engineering reference renders directly inside the app via the **Gallery** button or keyboard shortcut **`G`**.

---

## 2. Engineering Render Gallery (All 10 Views)

All 10 engineering reference renders are stored locally under `./public/assets/gallery/` and integrated directly into the app's interactive **Gallery** modal (with thumbnail strip, prev/next buttons, and `←` / `→` arrow navigation).

### Quick Visual Index

| | | | | |
| :---: | :---: | :---: | :---: | :---: |
| [![01 Hero Titanium Cutaway](./public/assets/gallery/01_metal_hero_cutaway.jpg)](#01--hero-titanium-cutaway) | [![02 Wide-Chord Fan Blades](./public/assets/gallery/02_metal_fan_blades.jpg)](#02--22-wide-chord-s-swept-composite-fan-blades) | [![03 6-Stage HP Compressor](./public/assets/gallery/03_metal_compressor_stages.jpg)](#03--6-stage-hp-axial-compressor) | [![04 12-Burner Combustor](./public/assets/gallery/04_metal_combustor_cutaway.jpg)](#04--12-burner-annular-combustor-core) | [![05 Exhaust Turbine & Chevrons](./public/assets/gallery/05_metal_exhaust_turbine.jpg)](#05--hplp-turbine-12-radial-struts--16-scalloped-chevrons) |
| **01 · Hero Cutaway** | **02 · Fan Blades** | **03 · HP Compressor** | **04 · Combustor** | **05 · Exhaust & Chevrons** |
| [![06 Exploded Dual-Spool](./public/assets/gallery/06_metal_exploded_assembly.jpg)](#06--exploded-dual-spool-assembly) | [![07 Core Splitter & OGVs](./public/assets/gallery/07_metal_ogv_booster.jpg)](#07--core-flow-splitter-40-bypass-ogvs--3-stage-lp-booster) | [![08 Dual-Spool & Bearings](./public/assets/gallery/08_metal_bearing_shaft.jpg)](#08--coaxial-dual-spool-shaft--epicyclic-bearing-cages) | [![09 Accessory Gearbox](./public/assets/gallery/09_metal_gearbox_hydraulics.jpg)](#09--finned-accessory-gearbox--bleed-air-hydraulics) | [![10 Full Metal HUD Studio](./public/assets/gallery/10_metal_blueprint_hud.jpg)](#10--full-metal-view-hud-studio) |
| **06 · Exploded View** | **07 · Splitter & OGVs** | **08 · Dual-Spool Shaft** | **09 · Gearbox & Hydraulics** | **10 · Full HUD Studio** |

---

### 01 · Hero Titanium Cutaway
![01 Hero Titanium Cutaway](./public/assets/gallery/01_metal_hero_cutaway.jpg)
- **File:** `public/assets/gallery/01_metal_hero_cutaway.jpg`
- **Focus:** Full 115° stepped cutaway displaying the machined double-walled gunmetal acoustic nacelle (`#141923`), wide-chord fan intake mouth, 6-stage HP axial compressor, 12-burner annular combustor, exhaust chevron nozzle, and recessed electric cyan optical emitter pedestal (`#00E5FF`).

### 02 · 22 Wide-Chord S-Swept Composite Fan Blades
![02 Wide-Chord S-Swept Fan Blades](./public/assets/gallery/02_metal_fan_blades.jpg)
- **File:** `public/assets/gallery/02_metal_fan_blades.jpg`
- **Focus:** Macro front intake modeled after wide-chord GEnx / GE90 architecture: **22 lofted NACA cambered S-swept woven carbon-composite blades** twisting from **56° pitch at the root to 18° at the tip**, separate **Ti-6Al-4V leading-edge erosion sheaths** wrapped onto the front 17% of every blade, interlocking dovetail root platforms, glossy obsidian spinner cone with painted white spiral safety swirl, **22 anodized retainer clip tabs**, **8 spinner bolts**, and **36 axial intake flange bolts**.

### 03 · 6-Stage HP Axial Compressor
![03 6-Stage HP Axial Compressor](./public/assets/gallery/03_metal_compressor_stages.jpg)
- **File:** `public/assets/gallery/03_metal_compressor_stages.jpg`
- **Focus:** Six progressively tighter-radius counter-rotating high-pressure rotor disks stepping from **36 → 42 → 48 → 54 → 60 → 68 blades** (**308 rotor blades**), alternated with six opposite-pitch stationary stator rings (**30 → 36 → 42 → 48 → 54 → 62 = 272 vanes**), inter-stage stepped rotor drum spacers, outer stator shrouds, and an external **VIGV (Variable Inlet Guide Vane)** actuator rail.

### 04 · 12-Burner Annular Combustor Core
![04 12-Burner Annular Combustor Core](./public/assets/gallery/04_metal_combustor_cutaway.jpg)
- **File:** `public/assets/gallery/04_metal_combustor_cutaway.jpg`
- **Focus:** Toroidal SiC ceramic-matrix liner housing **12 curved swirl-cup burner arches** fed by **12 radial fuel-injector stems** tied directly into an exterior manifold ring. Dynamic combustion plasma glows organically inside the core (nominal **644 °C**, TIT **1350 K**) with tightly scoped point-light attenuation (`distance: 0.11`, `decay: 2.8`) so warm bounce light never washes out the front fan or cyan pedestal rings. Burner can `#1` serves as the localized pulsing thermal-anomaly zone.

### 05 · HP/LP Turbine, 12 Radial Struts & 16 Scalloped Chevrons
![05 HP/LP Turbine & Scalloped Chevrons](./public/assets/gallery/05_metal_exhaust_turbine.jpg)
- **File:** `public/assets/gallery/05_metal_exhaust_turbine.jpg`
- **Focus:** Rear propulsion section pairing a **2-stage HP turbine** (`38 / 44` blades on the counter-rotating HP spool) and **2-stage LP turbine** (`48 / 54` blades on the LP spool) with **4 stationary NGV rings** (`36 / 40` HP NGVs + `44 / 44` LP NGVs = `164` vanes). Terminates in a closed double-walled convergent `LatheGeometry` exhaust nozzle with **24 flange bolts**, **12 straight radial airfoil frame struts**, **16 sculpted beveled chevron petals** contoured along the tapered rear rim, and a multi-ribbed supersonic inner tailcone.

### 06 · Exploded Dual-Spool Assembly
![06 Exploded Dual-Spool Assembly](./public/assets/gallery/06_metal_exploded_assembly.jpg)
- **File:** `public/assets/gallery/06_metal_exploded_assembly.jpg`
- **Focus:** Clean longitudinal separation along the engine `X` axis revealing `intake_cone`, `fan_stage_1`, `compressor_stages`, `combustion_chamber`, and `exhaust_nozzle`. Mirrors the live **Exploded View** slider (`0–100%`) while keeping the scoped combustor point light locked inside `combustion_chamber`.

### 07 · Core Flow Splitter, 40 Bypass OGVs & 3-Stage LP Booster
![07 Core Splitter, 40 OGVs & LP Booster](./public/assets/gallery/07_metal_ogv_booster.jpg)
- **File:** `public/assets/gallery/07_metal_ogv_booster.jpg`
- **Focus:** Aerodynamic core flow splitter lip cleanly dividing cold bypass airflow across **40 cambered Bypass Outlet Guide Vanes (OGVs)** from core airflow entering the **3-stage LP booster compressor** (`32 / 36 / 42` rotors + `28 / 32 / 38` stators). Eliminates any hollow void behind the front wide-chord fan disk.

### 08 · Coaxial Dual-Spool Shaft & Epicyclic Bearing Cages
![08 Coaxial Dual-Spool & Bearing Cage](./public/assets/gallery/08_metal_bearing_shaft.jpg)
- **File:** `public/assets/gallery/08_metal_bearing_shaft.jpg`
- **Focus:** Concentric inner LP shaft nested inside a thicker ribbed HP outer drum with **11 labyrinth knife-edge seal collars** and **two exposed 16-ball steel roller bearing cages** orbiting at true epicyclic `0.46×` shaft angular velocity.

### 09 · Finned Accessory Gearbox & Bleed-Air Hydraulics
![09 Finned Accessory Gearbox & Hydraulics](./public/assets/gallery/09_metal_gearbox_hydraulics.jpg)
- **File:** `public/assets/gallery/09_metal_gearbox_hydraulics.jpg`
- **Focus:** CNC-machined lower accessory gearbox featuring longitudinal cooling fins, dual chamfered end caps, side accessory pump cylinder, structural shroud mounting brackets, hydraulic manifolds, bleed-air ducts, VIGV pushrod lines, and the top pylon mounting deck.

### 10 · Full Metal View HUD Studio
![10 Full Metal View HUD Studio](./public/assets/gallery/10_metal_blueprint_hud.jpg)
- **File:** `public/assets/gallery/10_metal_blueprint_hud.jpg`
- **Focus:** Complete Desktop 3D Studio presentation with the four frosted optical-glass telemetry cards (`ROTOR STAGE 1`, `COMBUSTION CHAMBER`, `THERMODYNAMICS`, `DIAGNOSTICS`), dynamic SVG elbow leaders tracking exact 3D `Object3D` anchor nodes continuously, and automatic right-card reflow (`right: 348px` on desktop `>= 1120px`) when the **Parameter Controls** drawer opens.

---

## 3. Live App Captures, Visual Modes & Engineering Evolution

All 9 live captures, concept targets, hangar reference photos, and QA iteration snapshots stored under `./public/assets/aistudio/` document how the rendering pipeline, visual modes, and telemetry HUD evolved from early prototype to production.

### Quick Visual Index

| | | |
| :---: | :---: | :---: |
| [![Hybrid Metal Cutaway Studio](./public/assets/aistudio/image_19cc4982.png)](#a1--hybrid-metal-cutaway-live-studio-capture) | [![Thermal FLIR / CFD Solid Mode](./public/assets/aistudio/image_52e5a8aa.png)](#a2--flir--cfd-solid-thermal-mode-with-live-controls) | [![Pure Hologram Cutaway Mode](./public/assets/aistudio/image_7ddd459e.png)](#a3--hologram-cutaway-mode-with-parameter-controls) |
| **A1 · Hybrid Metal Cutaway** | **A2 · Thermal FLIR / CFD** | **A3 · Hologram Mode** |
| [![Exploring State AR Thumb Bar](./public/assets/aistudio/image_df0c1b0d.png)](#a4--exploring-state--compact-ar-thumb-bar-hud) | [![Concept Design Target Render](./public/assets/aistudio/image_f2c26bbd.png)](#a5--target-concept-render-dark-lab-studio) | [![Real-World Fan Blade Reference](./public/assets/aistudio/image_1d1c7b13.png)](#a6--real-world-wide-chord-fan-blade-hangar-reference) |
| **A4 · AR Thumb Bar HUD** | **A5 · Concept Design Target** | **A6 · Hangar Reference** |
| [![Early Wireframe Prototype](./public/assets/aistudio/image_8fc3887f.png)](#a7--early-wireframe-hologram-prototype-historical) | [![Legacy Additive Thermal](./public/assets/aistudio/image_de9fbd8c.png)](#a8--legacy-additive-thermal-view-historical-before-rewrite) | [![Parameter Sync Diagnostic](./public/assets/aistudio/image_71b661c1.png)](#a9--thermal--hologram-sync-diagnostic-capture-historical-qa) |
| **A7 · Wireframe Prototype** | **A8 · Legacy Additive Thermal** | **A9 · Sync QA Capture** |

---

### A1 · Hybrid Metal Cutaway (Live Studio Capture)
![Hybrid Metal Cutaway Live Studio Capture](./public/assets/aistudio/image_19cc4982.png)
- **File:** `public/assets/aistudio/image_19cc4982.png`
- **Visual Mode:** `Hybrid` (100% Metal cutaway paired with subtle cyan holographic edge traces).
- **Telemetry Snapshot:** `14,116 RPM` (`N1: 96.6%`, `VIB: 0.13 mm/s`, `BEARING T: 71°C`), `643 °C` (`TIT: 1347 K`, `FUEL FLOW: 1.85 kg/s`, `PRESS: 3.1 MPa`, `NOx: LOW`), `95.4%` Energy Efficiency (`PR: 32.4:1`, `MASS FLOW: 482 kg/s`), Maintenance `In 14d`.
- **Technical Details:** Demonstrates the machined double-walled gunmetal acoustic nacelle (`#141923`), brushed titanium rotor/stator stages, tightly scoped orange combustor point light (`distance: 0.11`, `decay: 2.8`), finned lower accessory gearbox, recessed electric-cyan optical emitter pedestal (`#00E5FF`), matte obsidian desk with drafting grid, and four frosted glassmorphism telemetry cards anchored via dynamic SVG elbow leaders.

### A2 · FLIR / CFD Solid Thermal Mode with Live Controls
![FLIR CFD Solid Thermal Mode with Live Controls](./public/assets/aistudio/image_52e5a8aa.png)
- **File:** `public/assets/aistudio/image_52e5a8aa.png`
- **Visual Mode:** `Thermal` — opaque, depth-buffered FLIR/CFD Brayton-cycle thermography (`THERMAL_SOLID_VERT` / `THERMAL_SOLID_FRAG`) with calibrated top-center colorbar legend (`FLIR / CFD THERMAL SCALE · BRAYTON CYCLE`).
- **Telemetry & Controls:** Captured at `16,500 RPM` throttle / `732 °C` combustor heat with the **Parameter Controls** drawer open on the right (`Idle`, `Cruise`, `Max`, `Anomaly` presets; `Hologram`, `Hybrid`, `Thermal` mode selector; Throttle, Heat, Exploded View, Rotation, Blend, Beam & Bloom, and Maintenance sliders).
- **Subsequent Refinements Applied After This Capture:**
  - Synced the legend's right-hand `Peak TIT` endpoint directly to the card's exact Kelvin formula (`Math.round(980 + heatNorm * 760)`).
  - Updated the blend slider readout to `Thermal (Solid)` when Thermal mode is active (instead of `0% Metal`).
  - Clamped telemetry card RPM and temperature directly to slider overrides so there is zero drift or overshoot.
  - Compacted the Parameter Controls drawer with a slim dark-cyan scrollbar to prevent clipping.
  - Widened `uThrottle` and `uHeat` dynamic temperature scaling in `THERMAL_SOLID_FRAG` and added `uThermalMode` infrared crimson-orange wake rendering to the exhaust plume.

### A3 · Hologram Cutaway Mode with Parameter Controls
![Hologram Cutaway Mode with Parameter Controls](./public/assets/aistudio/image_7ddd459e.png)
- **File:** `public/assets/aistudio/image_7ddd459e.png`
- **Visual Mode:** `Hologram` — translucent sapphire-cyan Fresnel cutaway shell exposing internal blade disks, combustor arches, and coaxial shaft geometry.
- **Telemetry & Controls:** Captured at `16,500 RPM` slider / `732 °C` heat (`High Load` status on `ROTOR STAGE 1`, `Stable` on `COMBUSTION CHAMBER`, `Optimal` on `THERMODYNAMICS`, `Active` on `DIAGNOSTICS`).
- **Subsequent Refinements Applied After This Capture:**
  - Fixed telemetry card drift/overshoot (shown here as `16,559 RPM` and `730 °C`) by clamping overridden values directly to exact slider inputs (`16,500 RPM` and `732 °C`).
  - Replaced the bright white-cream exhaust washout with a translucent cyan-amber holographic Mach shock cone (`uHoloPlume`) inside `EXHAUST_PLUME_FRAG`.
  - Coupled live `uThrottle` into the LiDAR sweep velocity and live `uHeat` into a subtle warm amber combustor core tint inside `HOLO_SHELL_FRAG`, while balancing pure Hologram intensities (`holoShell`, `holoCore`, `holoBlade`, `holoSheath`, `holoWire`, `bloom`).

### A4 · Exploring State & Compact AR Thumb Bar HUD
![Exploring State AR Thumb Bar HUD](./public/assets/aistudio/image_df0c1b0d.png)
- **File:** `public/assets/aistudio/image_df0c1b0d.png`
- **UX State:** `exploring` — active portal mode hiding the landing card and revealing the compact bottom thumb bar (`Relocate`, `Hologram` / visual-mode cycle, `Cards: On`, `Snapshot`, `Phone QR`, `Audio On`, `Exit`).
- **Technical Details:** Early brightness pass used to calibrate bloom restraint and pedestal light spill (`aoHalo` + `lightSpill`) so WebXR / Live Camera passthrough remains crisp without blowing out the HUD or SVG leader lines. Also showcases the `Open on Phone` handoff button in the top-right corner.

### A5 · Target Concept Render (Dark Lab Studio)
![Target Concept Render Dark Lab Studio](./public/assets/aistudio/image_f2c26bbd.png)
- **File:** `public/assets/aistudio/image_f2c26bbd.png`
- **Purpose:** North-star visual concept defining the Desk Hologram Portal aesthetic — deep obsidian lab desk, precision blueprint ring reticle beneath a brushed aluminum emitter base, cyan Fresnel turbofan cutaway, warm orange annular combustor chamber contrast, and four corner optical-glass telemetry cards (`14,106 RPM`, `644 °C`, `94.6%`, `In 14d`) linked by crisp elbow leader lines.

### A6 · Real-World Wide-Chord Fan Blade Hangar Reference
![Real-World Wide-Chord Fan Blade Hangar Reference](./public/assets/aistudio/image_1d1c7b13.png)
- **File:** `public/assets/aistudio/image_1d1c7b13.png`
- **Purpose:** Real-world turbofan maintenance hangar reference used to model the geometry and material separation of `fan_stage_1` and `intake_cone`: **22 lofted wide-chord S-swept woven carbon-composite fan blades**, bright **Ti-6Al-4V leading-edge erosion sheaths**, interlocking root platforms, glossy obsidian spinner cone with painted white spiral safety swirl, and anodized retainer clip tabs surrounding the spinner rim.

### A7 · Early Wireframe Hologram Prototype *(Historical)*
![Early Wireframe Hologram Prototype](./public/assets/aistudio/image_8fc3887f.png)
- **File:** `public/assets/aistudio/image_8fc3887f.png`
- **Purpose:** Milestone archive of the initial procedural cylinder/ring turbine wireframe before the 1,198-blade `InstancedMesh` architecture, double-walled stepped acoustic nacelle, finned accessory gearbox, and matte desk surface calibration were implemented.

### A8 · Legacy Additive Thermal View *(Historical — Before Rewrite)*
![Legacy Additive Thermal View](./public/assets/aistudio/image_de9fbd8c.png)
- **File:** `public/assets/aistudio/image_de9fbd8c.png`
- **Purpose:** Historical before-state capture documenting two issues that prompted the complete Thermal pipeline rewrite:
  1. Reusing `AdditiveBlending` + `depthWrite: false` hologram shaders caused severe milky white washout over the core.
  2. Low desk roughness (`0.44` × texture map) created harsh silver specular glare from the intake fill light.
- **Resolution:** Replaced with opaque depth-buffered `THERMAL_SOLID` shaders, matte desk PBR settings (`roughness: 0.88`, `metalness: 0.03`, `envMapIntensity: 0.02`), and hidden translucent overlay meshes while in Thermal mode.

### A9 · Thermal → Hologram Sync Diagnostic Capture *(Historical QA)*
![Thermal Hologram Sync Diagnostic Capture](./public/assets/aistudio/image_71b661c1.png)
- **File:** `public/assets/aistudio/image_71b661c1.png`
- **Purpose:** Historical QA capture showing the `Thermal` tab active in the UI while dragging **Throttle / RPM** (`11,650 RPM`) or **Combustor Heat** (`555 °C`) unexpectedly switched the 3D scene back to the cyan **Hologram** mesh.
- **Root Cause & Fix:** `syncParametersFromSliders()` previously invoked `portal.setHybridBlendTarget()` on every slider event, overwriting `visualLayer` when the blend slider stood at `0`. Fixed by gating blend updates strictly behind `updateBlend = true` on the blend slider's own `input` handler, ensuring all simulation sliders and presets stay locked to the active **Hologram**, **Hybrid**, or **Thermal** tab.

---

## 4. Mechanical Bill of Blades & Coupled Physics

| Sub-Assembly | Named Scene Node | Blade / Hardware Breakdown | Airfoil Count | Spool / Motion |
| --- | --- | --- | ---: | --- |
| **Ogive Spinner** | `intake_cone` | Glossy obsidian cone, spiral safety swirl, `22` clip tabs, `8` spinner bolts | — | LP Spool (`1.00×`) |
| **Front Wide-Chord Fan** | `fan_stage_1` | `22` S-swept carbon blades + `22` Ti sheaths + `22` root platforms + `22` pins | `22` | LP Spool (`1.00×`) |
| **Bypass OGVs** | `fan_stage_1` | `40` cambered Bypass Outlet Guide Vanes + core splitter lip | `40` | Stationary |
| **LP Booster Compressor** | `compressor_stages` | 3 stages: `32 / 36 / 42` rotors (`110`) + `28 / 32 / 38` stators (`98`) | `208` | Rotors on LP (`1.00×`) |
| **HP Axial Compressor** | `compressor_stages` | 6 stages: `36 / 42 / 48 / 54 / 60 / 68` rotors (`308`) + `30 / 36 / 42 / 48 / 54 / 62` stators (`272`) | `580` | Rotors on HP (`-1.48×`) |
| **Dual-Spool Shaft** | `central_shaft` | Inner LP shaft, ribbed HP drum, `11` seal collars, `2 × 16` steel bearing balls | — | Bearing cages (`0.46×`) |
| **Annular Combustor** | `combustion_chamber` | `12` burner arches + `12` radial fuel stems + manifold ring + `24` bolts | — | Stationary (live plasma shader) |
| **HP Turbine** | `exhaust_nozzle` | 2 stages: `38 / 44` rotors (`82`) + `36 / 40` NGVs (`76`) | `158` | Rotors on HP (`-1.48×`) |
| **LP Turbine** | `exhaust_nozzle` | 2 stages: `48 / 54` rotors (`102`) + `44 / 44` NGVs (`88`) | `190` | Rotors on LP (`1.00×`) |
| **Exhaust Nozzle** | `exhaust_nozzle` | Double-walled convergent nozzle, `12` radial struts, `16` beveled chevrons, `24` flange bolts, ribbed tailcone | — | Stationary |
| **Outer Nacelle** | `outer_shroud` | 115° stepped cutaway, `36` intake flange bolts, pylon deck, finned gearbox, bleed ducts | — | Stationary |
| **Total Instanced Airfoils** | — | **All precision blades, stators, OGVs, and NGVs via `InstancedMesh`** | **1,198** | Dual-spool coupled |

---

## 5. Visual Modes, Shaders & Procedural PBR Pipeline

### Visual Layers (1-Tap Switching & Independent Slider Lock)
Non-blend sliders (**Throttle / RPM**, **Combustor Heat**, **Exploded View**, **Turbine Rotation**, **Beam & Bloom**, **Maintenance Cycle**) and presets (**Idle**, **Cruise**, **Max**, **Anomaly**) stay strictly synchronized with your active visual tab and never force an unexpected switch between modes. The bottom thumb bar cycles `Hybrid → Hologram → Thermal → Hybrid`.

- **Hybrid (Default — 100% Metal):** Woven carbon-composite fan blades (`#161D27`), brushed Ti-6Al-4V sheaths (`#D0DCE8`), glossy obsidian spinner dome (`#101620`), steel bearing balls and flange bolts (`#CBD5E1`), cool aerospace front-left fill lighting (`#D8EFFF`), subtle cyan holographic edge traces (`holoAccentWireMat`), and restrained selective bloom (`threshold: 0.95`, `strength: 0.065`).
- **Hologram:** Translucent sapphire-cyan Fresnel cutaway powered by custom GLSL scanline shaders with live `uThrottle`-coupled LiDAR sweep speed, `uHeat`-coupled warm amber combustor core tint, balanced shell/wire/bloom levels, and a crisp translucent cyan-amber holographic Mach shock cone (`uHoloPlume`) eliminating white exhaust washout.
- **Thermal (FLIR / CFD Solid):** Opaque, depth-buffered Brayton-cycle thermography using 7 cloned per-sub-assembly thermal materials (`outerShroud`, `centralShaft`, `intakeCone`, `fanStage1`, `compressor`, `combustor`, `exhaust`), `flirScientificRamp`, extension-free `smoothstep` isotherm contours, 12 azimuthal burner lobes with pulsing burner `#1` anomaly highlight, unexploded axial mapping (`uPartAxialOffset`), infrared exhaust wake (`uThermalMode`), a calibrated live top-center colorbar legend (`#thermal-legend`) matching the card's exact `TIT` in Kelvin, and a `Thermal (Solid)` blend readout.

### Custom GLSL Shaders (`src/texturesAndShaders.ts`)
| Shader Pair | Purpose |
| --- | --- |
| `HOLO_SHELL_VERT` / `HOLO_SHELL_FRAG` | Translucent Fresnel rim glow, scanlines, `uThrottle`-coupled LiDAR sweep, `uHeat` amber core tint, and reveal clip |
| `THERMAL_SOLID_VERT` / `THERMAL_SOLID_FRAG` | Opaque depth-buffered FLIR/CFD Brayton-cycle thermography with `smoothstep` isotherms, 12 burner lobes, thermal barriers & burner `#1` fault pulsing |
| `COMBUSTOR_VERT` / `COMBUSTOR_FRAG` | Animated toroidal plasma combustion flames with temperature coupling & burner `#1` anomaly pulsing |
| `BEAM_VERT` / `BEAM_FRAG` | Vertical volumetric hologram projection cone rising from the emitter pedestal |
| `APERTURE_VERT` / `APERTURE_FRAG` | Animated concentric emitter pedestal optical rings and inner light aperture |
| `EXHAUST_PLUME_VERT` / `EXHAUST_PLUME_FRAG` | Exhaust jet plume switching cleanly between metal shock diamonds, cyan-amber holographic Mach cone (`uHoloPlume`), and infrared wake (`uThermalMode`) |

### Procedural Canvas Textures (`createProceduralTextureSet`)
Generated deterministically on startup (seeded PRNG) with hardware anisotropic filtering — zero external image downloads:
- `titaniumAlbedo`, `titaniumRoughness`, `titaniumBump` (512×512 brushed anodized gunmetal PBR set)
- `deskAlbedo`, `deskRoughness`, `deskGrid` (virtual architectural dark desk + subtle cyan drafting grid)
- `aoHalo`, `lightSpill` (contact ambient occlusion and tightly scoped optical light spill maps)
- `moteSprite`, `smokePuff`, `labBackdrop` (280 floating dust motes, 110 exhaust smoke puffs, and studio backdrop)

---

## 6. Live Simulation Controls & Telemetry System

### Operating Regime Presets
| Preset | RPM | Combustor Temp | Exploded | Beam & Bloom | Maintenance | Special Behavior |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| **Idle** | `9,200` | `492 °C` | `0%` | `75%` | `22 Days` | Coupled heat ON |
| **Cruise** *(default)* | `14,106` | `644 °C` | `0%` | `100%` | `14 Days` | Coupled heat ON |
| **Max** | `16,400` | `812 °C` | `0%` | `135%` | `8 Days` | Coupled heat OFF, exhaust shock rings active |
| **Anomaly** | `15,850` | `792 °C` | `22%` | `120%` | `3 Days` | Coupled heat OFF, localized pulsing burner `#1` fault |

*Presets preserve your active Hologram/Metal blend ratio.*

### Parameter Sliders & Toggles
- **Throttle / RPM:** `8,000` – `16,500 RPM` (step `50`)
- **Combustor Heat:** `450` – `850 °C` (step `2`, optionally linked to RPM via **Coupled Heat**)
- **Exploded View:** `0%` – `100%` (smooth axial separation along engine `X` axis)
- **Turbine Rotation:** `-180°` – `180°` (disables Auto-Spin on manual drag)
- **Hologram / Metal Blend:** `0%` – `100% Metal`
- **Beam & Bloom:** `0%` – `150%` (step `5%`)
- **Maintenance Cycle:** `1` – `45 Days`
- **Toggles:** `Airflow` (`120` accelerating aerodynamic streamline ribbons), `Auto-Spin`, `Coupled Heat`, and `Reset All` (restores Hybrid 100% Metal defaults & camera pose).

### Four Floating Optical-Glass Telemetry Cards (`src/config.ts` & `src/spatialCards.ts`)
| Card | Eyebrow | Default Value | Status Tone | Visualization | Live Sub-Metrics |
| --- | --- | ---: | --- | --- | --- |
| **Core Velocity** | `ROTOR STAGE 1` | `14,106 RPM` | `Nominal` | `tach-spark` | `N1`, `VIB`, `BEARING T` |
| **Thermal Output** | `COMBUSTION CHAMBER` | `644 °C` | `Stable` | `thermal-chamber` | `TIT`, `FUEL FLOW`, `PRESS`, `NOx` |
| **Energy Efficiency** | `THERMODYNAMICS` | `94.6 %` | `Optimal` | `area-spark` | `PR`, `MASS FLOW`, `ENTROPY` |
| **Maintenance Cycle** | `DIAGNOSTICS` | `In 14d` | `Active` | `diag-bars` | `LUBE SYS`, `BLADE WEAR`, `VIBRATION`, `ELECTRICAL` |

- Updates at **≤ 1 Hz** (`telemetryIntervalMs: 1000`), either from the built-in coupled physics simulation or a live JSON endpoint configured via `VITE_TELEMETRY_URL`.
- Clicking any card opens the single-expansion accessible **Subsystem Detail Drawer** with full specs and triggers a subtle hologram glitch pulse + Web Audio cue.
- Projected SVG elbow leader lines track exact 3D anchor offsets every frame without clipping when the **Parameter Controls** drawer opens.

---

## 7. Three-Tier Cross-Device Compatibility Matrix

| Tier | Target Platforms & Browsers | Tracking & Rendering Strategy | Fallbacks & Safeguards |
| --- | --- | --- | --- |
| **Tier 1 — WebXR** | Android Chrome, Samsung Internet, XR headsets | `immersive-ar` session with `requiredFeatures: ['hit-test']` and optional `dom-overlay`, `anchors`, `light-estimation`, `local-floor`. | Automatically drops to Tier 2 or Tier 3 if unsupported or declined. |
| **Tier 2 — Live Camera AR** | iOS Safari (iPhone/iPad) & non-WebXR mobile browsers | Rear camera `getUserMedia` (`1280×720`, `facingMode: environment`) behind transparent WebGL canvas (`alpha: true`). | Tap-to-place onto virtual horizontal desk plane; optional Apple AR Quick Look `<a rel="ar">` link when `CONFIG.usdzModelUrl` is set. |
| **Tier 3 — Desktop 3D Studio** | Desktop browsers, Firefox without WebXR, camera-denied sessions | Architectural obsidian matte desk with subtle cyan drafting grid, `OrbitControls` damping, keyboard navigation, and offline QR phone handoff. | Zero dead ends; works immediately with no camera permission needed. |
| **In-App Browser Guard** | Instagram, TikTok, Facebook, Messenger, LinkedIn, WeChat, LINE | Detects embedded WebView user agents prior to camera/WebXR requests. | Clean copy-link escape modal + 1-tap Desktop 3D Studio fallback. |

---

## 8. 9-State UX Flow & Safety Safeguards

The UI state machine (`AppUXState` in `src/types.ts` & `src/uiAndMedia.ts`) governs every screen transition cleanly:

1. `landing` — Bottom-center frosted glass card over live 3D studio preview (never auto-requests camera on load).
2. `in-app-guard` — Prompts users inside social WebViews to open in Safari/Chrome or continue in Studio.
3. `primer` — On-device privacy explanation prior to triggering the browser camera/WebXR permission prompt.
4. `scanning` — Reticle surface scanning (WebXR hit-test or Live Camera tap-to-place) with a helpful light/texture tip after `6 s`.
5. `materializing` — Choreographed `1.8 s` reveal sequence (`ringEnd: 0.4 s` → `beamEnd: 0.7 s` → `heroEnd: 1.3 s` → staggered cards at `0.12 s` intervals).
6. `exploring` — Full interactive portal with compact bottom thumb bar, Controls, Gallery, Cards toggle, Snapshot, Phone QR, Audio Mute, and Exit.
7. `relocating` — Retract animation, safe `XRAnchor` disposal, and return to surface scanning.
8. `tracking-lost` — Dimmed portal recovery banner instructing the user to pan slowly over their desk.
9. `interrupted` — Handles `visibilitychange` and `webglcontextlost` gracefully with a clean `Tap to Resume Portal` card.

**Touch Isolation:** All buttons, sliders, cards, drawers, and modals call `stopPropagation()` and prevent `beforexrselect` so interacting with the HUD never accidentally raycasts or relocates the portal in WebXR.

---

## 9. Keyboard Shortcuts & Touch Gestures

### Desktop Keyboard Shortcuts
| Key | Action |
| :---: | --- |
| `1` – `4` | Inspect telemetry card (`Core Velocity`, `Thermal Output`, `Energy Efficiency`, `Maintenance Cycle`) |
| `V` | Toggle `Hybrid` (Metal) / `Hologram` visual mode |
| `P` | Open / close **Parameter Controls** drawer |
| `G` | Open **Metal View Engineering Gallery** |
| `←` / `→` | Navigate previous / next render inside the open Gallery modal |
| `C` | Toggle telemetry cards & SVG leader lines visibility |
| `M` | Mute / unmute procedural Web Audio synthesizer |
| `R` | Reset portal transform, manual yaw, and Studio camera |
| `Esc` | Close active detail drawer, Controls panel, Gallery, QR, or Snapshot modal |

### Mobile AR & Studio Gestures
- **Desktop Studio:** Left-drag to orbit, scroll to zoom (`OrbitControls`, clamped distance `0.34 m` – `1.45 m`, polar angle `0.14` – `0.485π`).
- **AR / Live Camera:** Tap to place at reticle, single-finger horizontal drag to rotate turbine yaw, two-finger pinch to scale (`0.6×` – `1.6×`).

---

## 10. Architecture, Module Map & Project Structure

### Runtime Data Flow
```text
index.html (DOM Shell + Video Passthrough + SVG Leader Layer + Modals & Gallery)
   │
   ▼
src/main.ts (Unified WebXR-compatible setAnimationLoop + clean pagehide disposal)
   ├── src/types.ts              Strict TypeScript interfaces, telemetry & state types
   ├── src/config.ts             Central config, defaultVisualMode ('hybrid'), cards & scale caps
   ├── src/capabilityRouter.ts   WebXR, iOS/Android, WebView & software-WebGL detection
   ├── src/texturesAndShaders.ts Procedural PBR textures & 6 custom GLSL shader pairs
   ├── src/portalScene.ts        Three.js renderer, IBL, pedestal, 1,198-blade turbine & GLB loader
   ├── src/trackingManager.ts    Tier 1 WebXR, Tier 2 Live Camera, Tier 3 OrbitControls
   ├── src/spatialCards.ts       2D frosted telemetry cards, 1 Hz feed & SVG elbow leaders
   ├── src/audioAndHaptics.ts    Procedural Web Audio cues & guarded navigator.vibrate
   ├── src/uiAndMedia.ts         9-state UX controller, Parameter Controls, 10-image Gallery, QR & PNG snapshot
   └── src/uiController.ts       Public facade re-exporting UIAndMediaController & helpers
```

### Repository Structure
```text
.
├── index.html                        # App entry HTML shell, HUD overlay, drawers & modals
├── metadata.json                     # App metadata & camera permission declaration
├── package.json                      # Dependencies & npm scripts
├── tsconfig.json                     # Strict ES2022 TypeScript configuration
├── vite.config.ts                    # Vite build, manual chunks, HTTP/HTTPS dev server
├── .env.example                      # Optional VITE_TELEMETRY_URL definition
├── LICENSE                           # Boost Software License 1.0
├── README.md                         # Project documentation (this file)
├── public/
│   ├── assets/
│   │   ├── gallery/                  # All 10 Metal View engineering reference renders
│   │   │   ├── 01_metal_hero_cutaway.jpg
│   │   │   ├── 02_metal_fan_blades.jpg
│   │   │   ├── 03_metal_compressor_stages.jpg
│   │   │   ├── 04_metal_combustor_cutaway.jpg
│   │   │   ├── 05_metal_exhaust_turbine.jpg
│   │   │   ├── 06_metal_exploded_assembly.jpg
│   │   │   ├── 07_metal_ogv_booster.jpg
│   │   │   ├── 08_metal_bearing_shaft.jpg
│   │   │   ├── 09_metal_gearbox_hydraulics.jpg
│   │   │   └── 10_metal_blueprint_hud.jpg
│   │   └── aistudio/                 # 9 live captures, concepts, hangar ref & QA history
│   │       ├── image_19cc4982.png    # Hybrid Metal Cutaway live capture
│   │       ├── image_52e5a8aa.png    # FLIR/CFD Thermal solid mode + Controls
│   │       ├── image_7ddd459e.png    # Hologram cutaway mode + Controls
│   │       ├── image_df0c1b0d.png    # Exploring state AR thumb bar HUD
│   │       ├── image_f2c26bbd.png    # Concept design target render
│   │       ├── image_1d1c7b13.png    # Real-world fan blade hangar reference
│   │       ├── image_8fc3887f.png    # Early wireframe prototype (historical)
│   │       ├── image_de9fbd8c.png    # Legacy additive Thermal (historical)
│   │       └── image_71b661c1.png    # Sync diagnostic QA capture (historical)
│   └── decoders/                     # Local Draco & Basis/KTX2 WASM decoders (zero CDN)
│       ├── basis_transcoder.js / .wasm
│       ├── draco_decoder.js / .wasm
│       ├── draco_wasm_wrapper.js
│       ├── BASIS-README.md
│       └── DRACO-README.md
└── src/
    ├── audioAndHaptics.ts
    ├── capabilityRouter.ts
    ├── config.ts
    ├── main.ts
    ├── portalScene.ts
    ├── spatialCards.ts
    ├── styles.css
    ├── texturesAndShaders.ts
    ├── trackingManager.ts
    ├── types.ts
    ├── uiAndMedia.ts
    └── uiController.ts
```

---

## 11. Quick Start, Scripts & Local HTTPS Mobile Testing

### Prerequisites
- **Node.js** 18+ (tested on Node.js 22)
- **npm** 9+

### Installation & Build
```bash
git clone https://github.com/shabbirmai124/WebAR-Dual-Spool-Turbofan-Digital-Twin.git
cd WebAR-Dual-Spool-Turbofan-Digital-Twin

npm install
npm run typecheck   # Strict TypeScript validation (tsc --noEmit)
npm run build       # Production bundle output to dist/
```

### Available npm Scripts
| Script | Command | Description |
| --- | --- | --- |
| `npm run dev` | `vite --host 0.0.0.0 --port 3000` | Start local HTTP dev server on port `3000` |
| `npm run dev:https` | `VITE_DEV_HTTPS=true vite --host 0.0.0.0 --port 3000` | Start HTTPS dev server via `@vitejs/plugin-basic-ssl` for real-phone testing |
| `npm run typecheck` | `tsc --noEmit` | Run strict TypeScript checking |
| `npm run lint` | `tsc --noEmit` | Alias for TypeScript check |
| `npm run build` | `vite build` | Build production assets with manual chunk splitting (`three-core`, `three-renderer`, `three-addons`, `qrcode`) |
| `npm run preview` | `vite preview --host 0.0.0.0 --port 3000` | Serve the production `dist/` bundle locally |

### Testing on a Real Phone (Camera & WebXR Require HTTPS)
1. Run `npm run dev:https` on your development machine.
2. Open the printed local network HTTPS URL on your phone over the same Wi-Fi (or scan the in-app **Phone QR** button).
3. Accept the local self-signed certificate warning once.
4. **Android Chrome:** Tap **Launch Desk Portal** to enter Tier 1 markerless WebXR AR.
5. **iOS Safari:** Tap **Launch Desk Portal** to enter Tier 2 live rear-camera Desk AR.

### Production Environment Note
- This repository uses **npm** only (no Yarn/pnpm/Bun lockfiles).
- `vite.config.ts` binds to `0.0.0.0:3000` with `allowedHosts: true` and `base: './'`.
- SSL plugin (`@vitejs/plugin-basic-ssl`) is enabled automatically **only** when `VITE_DEV_HTTPS=true` or `1`, so hosted HTTPS reverse-proxy environments connect cleanly over plain HTTP on port `3000`.
- An unused legacy folder `air-gesture-controller/` contains only compiled Python `__pycache__/*.pyc` files and is not imported or required by the web application.

---

## 12. Configuration & Customization

### Environment Variables (`.env.example`)
```env
VITE_TELEMETRY_URL=
```
Set `VITE_TELEMETRY_URL` to any CORS-enabled JSON endpoint returning telemetry readings; the portal will poll it at most once per second (`1 Hz`) and fall back gracefully to the built-in physics simulation if unset or unreachable.

### Central Options (`src/config.ts`)
- **`customModelUrl`:** Load any external Draco + KTX2 compressed `.glb` model (e.g. `'./models/my-product.glb'`). Bundled local decoders reside in `public/decoders/`.
- **`usdzModelUrl`:** Supply an Apple AR Quick Look `.usdz` file (e.g. `'./models/my-product.usdz'`) to automatically reveal the native `<a rel="ar">` **Quick Look** button on iOS Safari.
- **`defaultVisualMode`:** `'hybrid'` (default 100% Metal) or `'holo'` (translucent cyan/amber hologram).
- **`scale`:** Meter-scale pedestal diameter (`0.28 m`), hero height (`0.28 m`), pinch limits (`0.6×` – `1.6×`), and camera clip planes (`0.05` – `25`).
- **`reveal`:** Reveal timeline timings (`ringEnd`, `beamEnd`, `heroEnd`, `cardsStart`, `cardStagger`, `totalDuration`).
- **`performance`:** `maxPixelRatio: 1.75`, target triangle budget (`95,000`), and draw-call ceiling (`45`).

---

## 13. Audio, Haptics & Snapshot Export

- **Procedural Web Audio (`src/audioAndHaptics.ts`):** Zero `.mp3`/`.wav` assets. Synthesizes `playPortalOpen()`, `playCardClick()`, and `playRelocateSweep()` using oscillators and exponential ramps. `AudioContext` is unlocked strictly inside user click/tap handlers for iOS Safari compliance, and mute preference persists via `localStorage` (`portal_muted`).
- **Guarded Haptics:** Calls `navigator.vibrate?.(ms)` inside safe `try/catch` guards on supported mobile devices.
- **Composite PNG Snapshot:** Synchronously renders the WebGL frame, composites the live camera `<video>` frame (when active, preserving cover aspect crop) beneath the transparent WebGL layer, previews the result inside the Snapshot modal, and downloads `desk-hologram-portal-<timestamp>.png`.
- **Offline QR Code Handoff:** Uses the local `qrcode` package to render a crisp `210×210` scannable QR code pointing to `window.location.href` with a 1-tap copy link button.

---

## 14. Performance Engineering & Troubleshooting

- **Zero Glare Blowout in Metal View:** `combustorLight` is parented inside `combustion_chamber` with tight attenuation (`distance: 0.11`, `decay: 2.8`), `amberSpill` stays strictly beneath the cyan emitter pedestal rings, and `UnrealBloomPass` runs at `threshold: 0.95` / `strength: 0.065` in Metal mode (disabled automatically during AR passthrough for crisp alpha and mobile battery efficiency).
- **Zero Mesh Gaps or Winding Issues:** Core flow splitter and double-walled convergent exhaust nozzle share clean `+X` lathe orientation, radial exhaust struts and combustor fuel stems align with exact right-handed `rotateX` phase math, and the 16 beveled chevron petals use `InstancedMesh` so geometries never mix indexed/non-indexed buffers.
- **Software WebGL Protection:** Detects SwiftShader, llvmpipe, softpipe, and WARP via `WEBGL_debug_renderer_info`, caps pixel ratio at `1.0`, disables orbit damping overhead, and adds `.is-software-gl` for lighter CSS compositing.
- **Zero Per-Frame Heap Leaks:** Pre-allocated `Matrix4`, `Vector3`, `Quaternion`, `Plane`, and `Raycaster` scratch objects are reused across WebXR `setAnimationLoop` ticks. Full GPU, listener, stream, and session cleanup executes on `pagehide`.
- **TypeScript & Bundle Checks:** Verified clean with `tsc --noEmit` and `vite build` with manual vendor chunking.

---

## 15. Author & Contact

Developed and maintained by **Md Shabbir Mia**.

- **Name:** Md Shabbir Mia
- **Email:** [shabbirmia520@gmail.com](mailto:shabbirmia520@gmail.com)
- **GitHub:** [shabbirmai124/WebAR-Dual-Spool-Turbofan-Digital-Twin](https://github.com/shabbirmai124/WebAR-Dual-Spool-Turbofan-Digital-Twin)

For questions, collaborations, aerospace visualization inquiries, or bug reports, please reach out via email or open an issue on GitHub.

---

## 16. License

This project is licensed under the **Boost Software License 1.0 (BSL-1.0)** — see the [`LICENSE`](./LICENSE) file for full details.
