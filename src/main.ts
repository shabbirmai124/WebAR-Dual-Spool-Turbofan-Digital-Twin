import { CONFIG } from './config.ts';
import { probeCapabilities } from './capabilityRouter.ts';
import { PortalScene } from './portalScene.ts';
import { TrackingManager } from './trackingManager.ts';
import { SpatialCards } from './spatialCards.ts';
import { UIAndMediaController, trackEvent } from './uiAndMedia.ts';

async function bootstrap(): Promise<void> {
  const container = document.getElementById('canvas-container');
  const videoEl = document.getElementById('live-camera') as HTMLVideoElement | null;
  const overlayEl = document.getElementById('ui-overlay');
  const hudCardsEl = document.getElementById('hud-cards-layer');
  const leaderSvgEl = document.getElementById('leader-svg') as unknown as SVGSVGElement | null;

  if (!container || !videoEl || !overlayEl || !hudCardsEl || !leaderSvgEl) {
    throw new Error('Missing required portal DOM containers.');
  }

  const caps = await probeCapabilities();
  if (caps.isSoftwareGl) {
    document.body.classList.add('is-software-gl');
  }
  if (caps.prefersReducedMotion) {
    document.body.classList.add('is-reduced-motion');
  }

  const portal = new PortalScene({
    container,
    isSoftwareGl: caps.isSoftwareGl,
    prefersReducedMotion: caps.prefersReducedMotion,
    initialMode: CONFIG.defaultVisualMode,
  });

  let uiController: UIAndMediaController;

  const tracking = new TrackingManager(portal, videoEl, overlayEl, {
    onScanningState: () => uiController?.onTrackingScanning(),
    onPlaced: () => uiController?.onTrackingPlaced(),
    onTrackingLost: (lost) => uiController?.onTrackingLost(lost),
    onSessionEnded: (reason) => uiController?.onSessionEnded(reason),
    onCameraDenied: (reason) => uiController?.onCameraDenied(reason),
  });

  const cards = new SpatialCards({
    hudContainer: hudCardsEl,
    svgLayer: leaderSvgEl,
    heroPivot: portal.heroPivot,
    turbineAssembly: portal.turbineAssembly,
    anchors: portal.anchors,
    prefersReducedMotion: caps.prefersReducedMotion,
    onCardSelect: (id) => uiController?.focusCard(id),
    onCardHover: (id) => portal.setHighlightedSubsystem(id),
    onTelemetryUpdate: (reading) => uiController?.updateTelemetry(reading),
  });

  uiController = new UIAndMediaController({
    portal,
    tracking,
    cards,
    caps,
  });

  // Start immediately in Virtual Dark Lab 3D Studio preview (camera NEVER auto-requested on load!)
  tracking.enterStudio();
  portal.setRevealedInstant();

  // Single unified animation loop (WebXR-compatible setAnimationLoop)
  let lastTime = performance.now();
  let disposed = false;

  const tick = (now: number, frame?: XRFrame) => {
    if (disposed) return;
    const dt = Math.min((now - lastTime) * 0.001, 0.05);
    lastTime = now;

    const paused = document.hidden || uiController.getState() === 'interrupted';
    tracking.updateFrame(frame);
    portal.update(dt, paused);
    cards.update(dt, portal.camera, (idx) => portal.getCardRevealProgress(idx), paused);
    portal.render();
  };

  portal.renderer.setAnimationLoop(tick);
  trackEvent('app_ready', {
    tier: caps.tier,
    webXRSupported: caps.webXRSupported,
    isSoftwareGl: caps.isSoftwareGl,
  });

  // Explicit clean disposal on unload to prevent iOS Safari OOM crashes
  const teardown = () => {
    if (disposed) return;
    disposed = true;
    portal.renderer.setAnimationLoop(null);
    uiController.dispose();
    cards.dispose();
    tracking.stopAll();
    portal.dispose();
  };
  window.addEventListener('pagehide', teardown, { once: true });
}

void bootstrap().catch((err) => {
  console.error('[Desk Hologram Portal] Initialization failed:', err);
});
