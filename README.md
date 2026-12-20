# Desk Hologram Portal

Three.js desk hologram with a procedural turbine, four telemetry cards, WebXR placement, orientation-assisted live camera placement, printed-marker mode, and a desktop 3D studio.

## Run

```sh
npm install
npm run dev
```

Open the address printed by Vite. For a production build run `npm run typecheck`, `npm test`, and `npm run build`. Preview the build with `npm run preview`.

## Configuration

Edit [src/portalConfig.ts](./src/portalConfig.ts).

- Set `customModelUrl` to a GLB path to replace the turbine. Draco and KTX2 decoders are included locally. Failed loads retain the procedural model.
- Set `customUsdzUrl` to a USDZ path for the Quick Look button. With no path, the app generates a static USDZ.
- Set `telemetryUrl` or the `VITE_TELEMETRY_URL` build environment value to a JSON endpoint. The expected numeric keys are `rpm`, `temp`, `efficiency`, `maint`, `power`, `thermal`, and `health`. A flat object or a `values` object is accepted.
- Edit card labels and descriptions in [src/telemetry.js](./src/telemetry.js).

## Phones

Use a browser-accessible HTTPS deployment for camera and WebXR testing. Open the same deployment on Android or iPhone and select Launch Desk Portal. Compatible Android browsers can start WebXR. Safari can start Live Camera Mode, then tap the desk to place the hologram. Drag to rotate and pinch to scale.

Live Camera Mode uses device orientation when available and a virtual horizontal plane for placement. It has no positional tracking or real-world depth sensing. Moving the phone sideways can cause drift. Relocate to correct placement. Quick Look provides native placement for the exported static model.

The printed-marker page and print target are included locally. Use matte paper and print the target at actual size. The phone QR handoff points to the current app address.

## Verification

Type checking covers the TypeScript configuration and live-camera module. The remaining application uses ES modules. Automated tests cover telemetry behavior. Physical-device checks and release operations are listed in [PRODUCTION.md](./PRODUCTION.md).
