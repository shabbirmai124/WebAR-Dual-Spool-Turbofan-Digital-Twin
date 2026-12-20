# Production delivery

## Run

Run `npm install`, then `npm run dev`. Use `npm run build` and `npm run preview` to inspect the production bundle.

## Data

The default telemetry is simulated and labeled as demonstration data. To use a JSON feed, set `VITE_TELEMETRY_URL` in the build environment. The app polls every five seconds. The endpoint may return a flat object or a `values` object with numeric fields such as:

```json
{"values":{"rpm":12960,"temp":689,"maint":42,"power":121.4,"thermal":34.5,"health":18}}
```

The first screen uses built-in values. After a successful response, a failed poll preserves the last values and marks them stale. Connect the endpoint to your own source before a live deployment.

## Delivery

Deploy the contents of `dist` to a HTTPS host. The phone handoff QR points to the current app directory. Use a stable URL on your own domain for printed materials. Configure that redirect and your CDN with your hosting provider. Publish the three HTML entry points together.

The WebXR path requires a compatible device and browser. The printed-marker path loads A-Frame and AR.js when started. Quick Look exports a static USDZ model. The 3D preview works without camera access. Snapshot export currently captures the studio scene only. WebXR camera compositing requires additional device-specific support.

## Release checks

- Verify launch, preview, permission denial, placement, reset, exit, card selection, motion preferences, audio, QR handoff, and snapshot download.
- Test Chrome on a mid-range Android and a flagship Android, Safari on an older and current iPhone, and desktop Firefox.
- Test matte wood, glass, white laminate, bright daylight, desk lamps, and the final printed target.
- Run a ten-minute session on physical phones and record frame pacing, heat, memory behavior, tracking loss, and interruption recovery.
- Verify USDZ appearance on a physical iPhone. Check printed target dimensions and scan the final printed QR.
- Test with five new users and record time to placement and first card interaction.

## Operations

The current event log is local to the browser session. Connect the event stream to your chosen analytics service before using funnel reporting in production. Track launch rate, permission acceptance, placement within ten seconds, card interactions and dwell time, and device errors. Review results weekly and repeat device checks after browser updates.

Physical device results, stakeholder sign-off, hosting, and a live analytics dashboard remain release activities.
