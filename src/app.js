import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ASSET_CATALOG, createTelemetryStore } from './telemetry.js';
import { trackEvent, onAnalyticsEvent } from './analytics.js';
import { createDeskStage } from './assets/deskStage.js';
import { createPortalRig } from './assets/portalRig.js';
import { createPortalAsset, disposeObjectTree } from './assets/models.js';
import { createDataCardRig } from './assets/dataCards.js';
import { exportAssetToUSDZ } from './usdzExport.js';
import { createSoundCues, drawShareCode, saveSceneSnapshot } from './experienceTools.js';
import { CONFIG } from './portalConfig.ts';
import { loadCustomModel } from './customModel.js';
import { createLiveCamera } from './liveCamera.ts';

const TRIANGLE_BUDGET = 50000;

function detectPlatform() {
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isFirefox = /Firefox/i.test(ua);
  return { isIOS, isAndroid, isFirefox, isSecure: window.isSecureContext };
}

export async function initPortalApp() {
  const platform = detectPlatform();
  const canvasWrap = document.getElementById('canvas-container');
  const overlayRoot = document.getElementById('ui-overlay');
  const welcome = document.getElementById('welcome-panel');
  document.title = CONFIG.projectName;
  const sound = createSoundCues();
  const embeddedBrowser = /Instagram|FBAN|FBAV|TikTok|LinkedInApp|MicroMessenger|Messenger|\bLine\//i.test(navigator.userAgent);
  const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = motionPreference.matches;
  motionPreference.addEventListener('change', event => { reducedMotion = event.matches; });

  // --- DOM references ---
  const elStatusPill = document.getElementById('status-pill');
  const elStatusText = document.getElementById('status-text');
  const elLaunchBtn = document.getElementById('btn-launch-ar');
  const elExitArBtn = document.getElementById('btn-exit-ar');
  const elReplayBtn = document.getElementById('btn-replay');
  const elResetBtn = document.getElementById('btn-reset');
  const elUsdzBtn = document.getElementById('btn-usdz');
  const elDiagToggle = document.getElementById('btn-diag-toggle');
  const elDiagPanel = document.getElementById('diagnostics-panel');
  const elScaleLockBtn = document.getElementById('btn-scale-lock');
  const elThermalBtn = document.getElementById('btn-thermal-mode');
  const elDrawerToggle = document.getElementById('btn-drawer-toggle');
  const elTelemetryDrawer = document.getElementById('telemetry-drawer');
  const elCardGrid = document.getElementById('card-grid');
  const elSelectedDetail = document.getElementById('selected-card-detail');
  const elAssetButtons = document.querySelectorAll('[data-asset-switch]');
  const elReticleHint = document.getElementById('ar-guidance-banner');
  const elReticleText = document.getElementById('ar-guidance-text');
  const elPlaceBtn = document.getElementById('btn-place-portal');
  const elRecoveryToast = document.getElementById('recovery-toast');
  const elRecoveryText = document.getElementById('recovery-text');

  // Primer modal elements
  const elPrimerModal = document.getElementById('primer-modal');
  const elPrimerClose = document.getElementById('btn-primer-close');
  const elPrimerConfirm = document.getElementById('btn-primer-confirm');
  const elPrimerNotice = document.getElementById('primer-platform-notice');
  const elPrimerUsdz = document.getElementById('btn-primer-usdz');

  // Diagnostics elements
  const elDiagFps = document.getElementById('diag-fps');
  const elDiagTris = document.getElementById('diag-tris');
  const elDiagTrisBar = document.getElementById('diag-tris-bar');
  const elDiagCalls = document.getElementById('diag-calls');
  const elDiagDpr = document.getElementById('diag-dpr');
  const elDiagModules = document.getElementById('diag-modules');
  const elDiagLog = document.getElementById('diag-event-log');

  // --- Scene & Renderer ---
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.05, 20);
  camera.position.set(0.38, 0.36, 0.66);
  const liveCamera = createLiveCamera(document.getElementById('live-camera'), camera);
  const livePosition = new THREE.Vector3();

  let powerSaver = false;
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance'
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.localClippingEnabled = true;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.xr.enabled = true;
  canvasWrap.appendChild(renderer.domElement);

  // Studio Orbit Controls (active only when NOT inside live WebXR session).
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.target.set(0, 0.055, 0);
  controls.minDistance = 0.28;
  controls.maxDistance = 1.6;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minPolarAngle = 0.12;
  controls.update();

  // Studio lighting (soft warm desk lamp + cool cyan rim light).
  const hemiLight = new THREE.HemisphereLight('#cbd5e1', '#1e293b', 0.95);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight('#fff7ed', 1.45);
  keyLight.position.set(1.2, 2.2, 1.4);
  scene.add(keyLight);


  // Studio wooden desk environment (hidden during live WebXR camera passthrough).
  const deskStage = createDeskStage();
  deskStage.traverse(object => { if (object.isMesh) object.renderOrder = -1; });
  scene.add(deskStage);

  // Portal container positioned on the desk (y=0 in preview, hit-test matrix in WebXR).
  const portalRoot = new THREE.Group();
  portalRoot.name = 'portal-anchor-root';
  scene.add(portalRoot);

  // Rotating inner content group so 1-finger drag rotates hologram around the emitter center.
  const portalSpinGroup = new THREE.Group();
  portalSpinGroup.name = 'portal-spin-group';
  portalRoot.add(portalSpinGroup);

  // Surface-lock reticle used during WebXR hit-test desk scanning.
  const reticle = new THREE.Group();
  reticle.visible = false;
  const retOuter = new THREE.Mesh(
    new THREE.RingGeometry(0.115, 0.132, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.92, side: THREE.DoubleSide })
  );
  const retInner = new THREE.Mesh(
    new THREE.RingGeometry(0.02, 0.028, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, side: THREE.DoubleSide })
  );
  reticle.add(retOuter, retInner);
  scene.add(reticle);

  // --- App State ---
  let currentAssetId = 'turbine';
  let activeCardId = 'rpm';
  let scaleLocked = false;
  let spatialCardsVisible = true;
  let inXR = false;
  let inLiveCamera = false;
  let resumePending = false;
  let scanHintTimer = null;
  function scheduleScanHint() {
    clearTimeout(scanHintTimer);
    scanHintTimer = setTimeout(() => {
      if ((inXR || inLiveCamera) && !portalPlaced) {
        elReticleText.textContent = 'Try aiming at a textured desk area, notebook, or coaster.';
      }
    }, 6000);
  }
  let xrSession = null;
  let xrHitTestSource = null;
  let xrViewerSpace = null;
  let xrLocalRefSpace = null;
  let xrAnchor = null;
  let xrLightProbe = null;
  let portalPlaced = true;
  let hasSurfaceLock = false;
  let lastTrackingWarning = false;
  let xrSupport = false;
  let availableXRModules = {
    'hit-test': false,
    anchors: false,
    'light-estimation': false,
    'depth-sensing': false,
    'dom-overlay': false
  };

  // Telemetry store (1 Hz calm cadence).
  const telemetry = createTelemetryStore(currentAssetId);
  let currentSnapshot = telemetry.getSnapshot();

  // Portal emitter rig + initial asset + floating data cards.
  const portalRig = createPortalRig({ primaryColor: ASSET_CATALOG[currentAssetId].primaryColor });
  portalRoot.add(portalRig.group);

  let currentModel = null;
  let currentCardRig = null;
  let modelGeneration = 0;

  function mountAsset(assetId, replay = true) {
    const meta = ASSET_CATALOG[assetId];
    if (!meta) return;
    const generation = ++modelGeneration;

    // Clean GPU memory lifecycle: fully dispose prior geometry, textures & materials before swapping.
    if (currentModel) {
      portalSpinGroup.remove(currentModel.root);
      disposeObjectTree(currentModel.root);
      currentModel = null;
    }
    if (currentCardRig) {
      portalRoot.remove(currentCardRig.group);
      currentCardRig.dispose();
      currentCardRig = null;
    }

    currentAssetId = assetId;
    activeCardId = meta.cards[0].id;
    telemetry.setAsset(assetId);
    portalRig.setPrimaryColor(meta.primaryColor);

    currentModel = createPortalAsset(assetId, meta);
    currentModel.root.traverse(object => { if (object.isMesh) object.renderOrder = 2; });
    portalSpinGroup.add(currentModel.root);
    if (assetId === 'turbine' && CONFIG.customModelUrl) {
      loadCustomModel(renderer).then(model => {
        if (generation !== modelGeneration) {
          disposeObjectTree(model.root);
          return;
        }
        portalSpinGroup.remove(currentModel.root);
        disposeObjectTree(currentModel.root);
        currentModel = model;
        portalSpinGroup.add(model.root);
        updatePortalClipY();
      }).catch(() => {
        if (generation === modelGeneration) showToast('Custom model unavailable. Using the procedural portal.');
      });
    }

    currentCardRig = createDataCardRig(meta, renderer.capabilities.getMaxAnisotropy());
    currentCardRig.group.visible = spatialCardsVisible;
    portalRoot.add(currentCardRig.group);

    // Sync shader uniforms immediately with initial clip plane height.
    updatePortalClipY();
    currentCardRig.updateTelemetry(telemetry.getSnapshot(), activeCardId);

    for (const btn of elAssetButtons) {
      const active = btn.dataset.assetSwitch === assetId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    if (replay) portalRig.replayReveal();
    renderAccessibleDrawer(telemetry.getSnapshot());
  }

  function updatePortalClipY() {
    const clipY = portalRoot.position.y + 0.002;
    portalRig.setWorldClipY(clipY);
    if (currentModel) {
      for (const m of currentModel.shaderMats) {
        m.uniforms.uClipY.value = clipY;
        m.uniforms.uRevealMaxY.value = clipY + 0.28 * portalRoot.scale.y;
      }
    }
  }

  // --- Accessible DOM Drawer Rendering ---
  function renderAccessibleDrawer(snapshot) {
    const focusedCard = elCardGrid.contains(document.activeElement)
      ? document.activeElement.dataset.cardId : null;
    const feedStatus = document.getElementById('feed-status');
    const feedLabel = snapshot.feed.state === 'demo' ? 'Demonstration data'
      : snapshot.feed.state === 'live' ? 'Live feed · synced ' + new Date(snapshot.feed.lastSync).toLocaleTimeString()
      : snapshot.feed.state === 'stale' ? 'Last synced ' + new Date(snapshot.feed.lastSync).toLocaleTimeString() + ' · offline'
      : 'Showing initial snapshot';
    if (feedStatus.textContent !== feedLabel) feedStatus.textContent = feedLabel;
    elCardGrid.innerHTML = '';
    for (const card of snapshot.cards) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.cardId = card.id;
      btn.className = `telemetry-card status-${card.status}${card.id === activeCardId ? ' is-selected' : ''}`;
      btn.setAttribute('aria-pressed', card.id === activeCardId ? 'true' : 'false');
      btn.setAttribute('aria-label', `${card.title}: ${card.displayValue} ${card.unit}, status ${card.statusLabel}`);
      btn.innerHTML = `
        <div class="tc-header">
          <span class="tc-title">${card.title}</span>
          <span class="tc-badge" aria-hidden="true">${card.statusGlyph} ${card.statusLabel}</span>
        </div>
        <div class="tc-value-row">
          <span class="tc-value">${card.displayValue}</span>
          <span class="tc-unit">${card.unit}</span>
        </div>
        <div class="tc-meter" aria-hidden="true">
          <div class="tc-meter-fill" style="width:${Math.round(card.ratio * 100)}%"></div>
        </div>
      `;
      btn.addEventListener('click', () => selectCard(card.id, 'drawer'));
      elCardGrid.appendChild(btn);
    }
    if (focusedCard) {
      Array.from(elCardGrid.children).find(button => button.dataset.cardId === focusedCard)?.focus({ preventScroll: true });
    }

    const active = snapshot.cards.find((c) => c.id === activeCardId) || snapshot.cards[0];
    if (active) {
      const detailKey = active.id + '|' + active.statusLabel;
      if (elSelectedDetail.dataset.detailKey !== detailKey) {
        elSelectedDetail.dataset.detailKey = detailKey;
        elSelectedDetail.innerHTML = `<strong>${active.title} (${active.statusGlyph} ${active.statusLabel}):</strong> ${active.detail}<div class="detail-trend"><span>Recent trend</span><svg viewBox="0 0 120 28" aria-hidden="true"><polyline fill="none" stroke="currentColor" stroke-width="2" /></svg><button type="button" class="chip-btn">Next metric</button></div>`;
        elSelectedDetail.querySelector('button').addEventListener('click', () => {
          const cards = telemetry.getSnapshot().cards;
          const index = cards.findIndex(card => card.id === activeCardId);
          selectCard(cards[(index + 1) % cards.length].id, 'detail');
        });
      }
      const min = Math.min(...active.history);
      const range = Math.max(1, Math.max(...active.history) - min);
      const points = active.history.map((value, i) =>
        `${i * 120 / Math.max(1, active.history.length - 1)},${25 - (value - min) / range * 22}`).join(' ');
      elSelectedDetail.querySelector('polyline').setAttribute('points', points);
    }
  }

  function selectCard(cardId, source = '3d') {
    sound.play('select');
    activeCardId = cardId;
    const snap = telemetry.getSnapshot();
    if (currentCardRig) currentCardRig.updateTelemetry(snap, activeCardId);
    renderAccessibleDrawer(snap);
    trackEvent('card_tap', { asset: currentAssetId, cardId, source });
  }

  // --- Toast & Status Helpers ---
  let toastTimer = null;
  function showToast(message, durationMs = 4500) {
    elRecoveryText.textContent = message;
    elRecoveryToast.hidden = false;
    window.clearTimeout(toastTimer);
    if (durationMs > 0) {
      toastTimer = window.setTimeout(() => {
        elRecoveryToast.hidden = true;
      }, durationMs);
    }
  }

  function setStatus(label, state = 'preview') {
    elStatusText.textContent = label;
    elStatusPill.dataset.state = state;
  }

  // --- Feature Detection ---
  async function checkXRSupport() {
    if (!('xr' in navigator) || !platform.isSecure) {
      xrSupport = false;
      return;
    }
    try {
      xrSupport = await navigator.xr.isSessionSupported('immersive-ar');
      availableXRModules['hit-test'] = xrSupport;
      availableXRModules['dom-overlay'] = xrSupport;
      availableXRModules.anchors = xrSupport && ('createAnchor' in (globalThis.XRHitTestResult?.prototype || {}) || 'createAnchor' in (globalThis.XRFrame?.prototype || {}));
      availableXRModules['light-estimation'] = xrSupport && typeof XRWebGLLightEstimation !== 'undefined';
      availableXRModules['depth-sensing'] = xrSupport && typeof XRDepthInformation !== 'undefined';
    } catch {
      xrSupport = false;
    }
    renderDiagnosticsModules();
  }

  function renderDiagnosticsModules() {
    const entries = [
      ['WebXR AR', xrSupport],
      ['hit-test', availableXRModules['hit-test']],
      ['anchors', availableXRModules.anchors],
      ['light-est', availableXRModules['light-estimation']],
      ['depth-opt', availableXRModules['depth-sensing']],
      ['dom-overlay', availableXRModules['dom-overlay']]
    ];
    elDiagModules.innerHTML = entries
      .map(([name, ok]) => `<span class="mod-chip ${ok ? 'is-ok' : 'is-off'}">${ok ? '✓' : '–'} ${name}</span>`)
      .join('');
  }

  // --- WebXR Session Lifecycle ---
  async function startWebXRSession() {
    if (!xrSupport) {
      showToast('WebXR is not available in this browser. Try AR Quick Look (.USDZ) on iPhone or AR.js Marker Mode.');
      return;
    }
    try {
      trackEvent('permission_primer_accept', { mode: 'webxr' });
      const optionalFeatures = ['dom-overlay', 'anchors', 'light-estimation', 'depth-sensing', 'local-floor'];
      const sessionInit = {
        requiredFeatures: ['hit-test'],
        optionalFeatures,
        domOverlay: { root: overlayRoot },
        depthSensing: {
          usagePreference: ['gpu-optimized', 'cpu-optimized'],
          dataFormatPreference: ['luminance-alpha', 'float32']
        }
      };

      const session = await navigator.xr.requestSession('immersive-ar', sessionInit);
      xrSession = session;
      inXR = true;
      welcome.hidden = true;
      portalPlaced = false;
      hasSurfaceLock = false;

      deskStage.visible = false;
      controls.enabled = false;
      portalRoot.visible = false;
      reticle.visible = false;

      document.body.classList.add('is-xr-active');
      elLaunchBtn.hidden = true;
      elExitArBtn.hidden = false;
      elReticleHint.hidden = false;
      elPlaceBtn.hidden = true;
      elReticleText.textContent = 'Move phone slowly over a well-lit textured desk surface';
      scheduleScanHint();
      setStatus('SCANNING DESK', 'scanning');

      renderer.xr.setReferenceSpaceType('local');
      await renderer.xr.setSession(session);

      xrViewerSpace = await session.requestReferenceSpace('viewer');
      xrLocalRefSpace = renderer.xr.getReferenceSpace();
      xrHitTestSource = await session.requestHitTestSource({ space: xrViewerSpace });

      if (typeof session.requestLightProbe === 'function') {
        try {
          xrLightProbe = await session.requestLightProbe();
        } catch {
          xrLightProbe = null;
        }
      }

      session.addEventListener('end', handleXRSessionEnd);
      session.addEventListener('select', handleXRSelect);

      trackEvent('session_start', {
        asset: currentAssetId,
        enabledFeatures: session.enabledFeatures ? Array.from(session.enabledFeatures) : []
      });
    } catch (err) {
      const msg = String(err?.name || err?.message || err);
      if (msg.includes('NotAllowed') || msg.includes('Security')) {
        showToast('Camera permission denied. You can re-enable camera access in browser settings or continue in Studio Preview.', 6000);
        trackEvent('permission_denied', { reason: msg });
      } else {
        showToast(`Could not start WebXR session (${msg}). Try Marker Mode or Studio Preview.`, 6000);
        trackEvent('session_error', { reason: msg });
      }
      setStatus('STUDIO PREVIEW', 'preview');
    }
  }

  function endLiveCamera() {
    clearTimeout(scanHintTimer);
    liveCamera.stop();
    inLiveCamera = false;
    document.body.classList.remove('is-camera-active');
    deskStage.visible = true;
    controls.enabled = true;
    portalRoot.visible = true;
    portalRoot.position.set(0, 0, 0);
    portalRoot.rotation.set(0, 0, 0);
    portalRoot.scale.setScalar(1);
    portalSpinGroup.rotation.set(0, 0, 0);
    camera.position.set(0.38, 0.36, 0.66);
    controls.target.set(0, 0.055, 0);
    controls.update();
    updatePortalClipY();
    elLaunchBtn.hidden = false;
    elExitArBtn.hidden = true;
    elReticleHint.hidden = true;
    elPlaceBtn.hidden = true;
    welcome.hidden = false;
    setStatus('STUDIO PREVIEW', 'preview');
    trackEvent('session_end', { mode: 'live-camera' });
  }

  async function startLiveCamera() {
    const button = document.getElementById('btn-live-camera');
    button.disabled = true;
    try {
      await liveCamera.start();
      inLiveCamera = true;
      deskStage.visible = false;
      controls.enabled = false;
      portalPlaced = false;
      portalRoot.visible = false;
      welcome.hidden = true;
      document.body.classList.add('is-camera-active');
      elPrimerModal.hidden = true;
      elLaunchBtn.hidden = true;
      elExitArBtn.hidden = false;
      elReticleHint.hidden = false;
      elPlaceBtn.hidden = true;
      elReticleText.textContent = 'Aim down at your desk and tap a spot to place the portal.';
      scheduleScanHint();
      setStatus('LIVE CAMERA', 'scanning');
      trackEvent('session_start', { mode: 'live-camera' });
    } catch {
      elPrimerModal.hidden = true;
      showToast('Camera unavailable or permission denied. Continue in 3D Studio.', 6000);
      welcome.hidden = true;
      trackEvent('permission_denied', { mode: 'live-camera' });
    } finally {
      button.disabled = false;
    }
  }

  function placeLivePortal(x, y) {
    if (!liveCamera.intersect(x, y, renderer.domElement.getBoundingClientRect(), livePosition)) {
      elReticleText.textContent = 'Point farther down toward the desk and tap again.';
      return;
    }
    portalRoot.position.copy(livePosition);
    clearTimeout(scanHintTimer);
    portalRoot.visible = true;
    portalPlaced = true;
    elReticleHint.hidden = true;
    setStatus('PLACED IN CAMERA', 'locked');
    updatePortalClipY();
    portalRig.replayReveal();
    sound.play('open');
    navigator.vibrate?.(15);
    trackEvent('portal_placed', { mode: 'live-camera' });
  }

  function handleXRSessionEnd() {
    clearTimeout(scanHintTimer);
    if (xrAnchor && typeof xrAnchor.delete === 'function') {
      try { xrAnchor.delete(); } catch { /* ignore */ }
    }
    xrAnchor = null;
    xrHitTestSource = null;
    xrViewerSpace = null;
    xrLightProbe = null;
    xrSession = null;
    inXR = false;
    portalPlaced = true;
    hasSurfaceLock = false;
    lastTrackingWarning = false;

    deskStage.visible = true;
    controls.enabled = true;
    portalRoot.visible = true;
    portalRoot.position.set(0, 0, 0);
    portalRoot.rotation.set(0, 0, 0);
    portalRoot.scale.setScalar(1);
    portalSpinGroup.rotation.set(0, 0, 0);
    reticle.visible = false;
    portalRig.setDimmed(false);
    resetShaderLighting();
    updatePortalClipY();

    document.body.classList.remove('is-xr-active');
    welcome.hidden = false;
    elLaunchBtn.hidden = false;
    elExitArBtn.hidden = true;
    elReticleHint.hidden = true;
    elPlaceBtn.hidden = true;
    setStatus('STUDIO PREVIEW', 'preview');

    // Reset studio camera cleanly.
    camera.position.set(0.38, 0.36, 0.66);
    controls.target.set(0, 0.055, 0);
    controls.update();

    trackEvent('session_end', { asset: currentAssetId });
  }

  function placePortalAtReticle(hitResult) {
    if (!reticle.visible) return;
    clearTimeout(scanHintTimer);
    portalRoot.position.setFromMatrixPosition(reticle.matrix);
    // Keep portal upright on the desk plane while facing toward visitor horizontally.
    const camPos = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    const lookAngle = Math.atan2(camPos.x - portalRoot.position.x, camPos.z - portalRoot.position.z);
    portalRoot.rotation.set(0, lookAngle, 0);
    portalRoot.visible = true;
    portalPlaced = true;
    reticle.visible = false;
    elPlaceBtn.hidden = true;
    elReticleHint.hidden = true;
    setStatus('DESK ANCHORED', 'locked');

    if (hitResult && typeof hitResult.createAnchor === 'function') {
      hitResult.createAnchor().then((anchor) => {
        if (xrAnchor && typeof xrAnchor.delete === 'function') {
          try { xrAnchor.delete(); } catch { /* ignore */ }
        }
        xrAnchor = anchor;
      }).catch(() => {
        xrAnchor = null;
      });
    }

    if (navigator.vibrate) navigator.vibrate(25);
    sound.play('open');
    updatePortalClipY();
    portalRig.replayReveal();
    trackEvent('portal_placed', { asset: currentAssetId, anchored: Boolean(hitResult?.createAnchor) });
  }

  let latestHitResult = null;
  function handleXRSelect() {
    if (inXR && !portalPlaced && reticle.visible) {
      placePortalAtReticle(latestHitResult);
    }
  }

  function resetShaderLighting() {
    if (!currentModel) return;
    for (const m of currentModel.shaderMats) {
      m.uniforms.uLightTint.value.set('#ffffff');
      m.uniforms.uLightIntensity.value = 1.0;
    }
  }

  // --- Gestures: Raycast tap, 1-finger drag rotate, 2-finger pinch resize ---
  const raycaster = new THREE.Raycaster();
  const pointerNDC = new THREE.Vector2();
  const activePointers = new Map();
  let lastDragX = 0;
  let lastPinchDist = 0;
  let pointerMovedDist = 0;
  let tapStartPos = { x: 0, y: 0 };

  function handlePointerDown(e) {
    if (e.target.closest('.ui-interactive')) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointers.size === 1) {
      tapStartPos = { x: e.clientX, y: e.clientY };
      lastDragX = e.clientX;
      pointerMovedDist = 0;
    } else if (activePointers.size === 2) {
      const pts = Array.from(activePointers.values());
      lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    }
  }

  function handlePointerMove(e) {
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 1) {
      const dx = e.clientX - lastDragX;
      lastDragX = e.clientX;
      pointerMovedDist += Math.hypot(e.clientX - tapStartPos.x, e.clientY - tapStartPos.y);
      if ((inXR || inLiveCamera) && portalPlaced) {
        portalSpinGroup.rotation.y += dx * 0.011;
      }
    } else if (activePointers.size === 2 && (inXR || inLiveCamera) && portalPlaced && !scaleLocked) {
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (lastPinchDist > 8) {
        const factor = dist / lastPinchDist;
        const nextScale = Math.max(0.6, Math.min(1.6, portalRoot.scale.x * factor));
        portalRoot.scale.setScalar(nextScale);
        updatePortalClipY();
      }
      lastPinchDist = dist;
    }
  }

  function handlePointerUp(e) {
    if (activePointers.has(e.pointerId)) {
      const wasSingle = activePointers.size === 1;
      activePointers.delete(e.pointerId);
      if (wasSingle && pointerMovedDist < 12 && !e.target.closest('.ui-interactive')) {
        if (inLiveCamera && !portalPlaced) placeLivePortal(e.clientX, e.clientY);
        else performRaycastTap(e.clientX, e.clientY);
      }
    }
  }

  function performRaycastTap(clientX, clientY) {
    if (!portalRoot.visible || !currentModel || !currentCardRig) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNDC, camera);

    const targets = [
      ...(spatialCardsVisible ? currentCardRig.getInteractiveMeshes() : []),
      ...currentModel.hotspots
    ];
    const hits = raycaster.intersectObjects(targets, true);
    if (hits.length > 0) {
      const cardId = hits[0].object.userData.cardId;
      if (cardId) {
        selectCard(cardId, '3d-tap');
        if (navigator.vibrate) navigator.vibrate(12);
      }
    }
  }

  window.addEventListener('pointerdown', handlePointerDown);
  window.addEventListener('pointermove', handlePointerMove);
  window.addEventListener('pointerup', handlePointerUp);
  window.addEventListener('pointercancel', handlePointerUp);
  overlayRoot.addEventListener('beforexrselect', event => {
    if (event.target.closest('.ui-interactive')) event.preventDefault();
  });

  // --- Wire UI Controls ---
  elLaunchBtn.addEventListener('click', () => {
    sound.unlock();
    document.getElementById('btn-live-camera').hidden = embeddedBrowser || !(platform.isIOS || platform.isAndroid) || !navigator.mediaDevices?.getUserMedia || xrSupport;
    trackEvent('ar_launch_click', { xrSupport, isIOS: platform.isIOS });
    if (!xrSupport && !platform.isIOS && !platform.isAndroid && !embeddedBrowser) {
      welcome.hidden = true;
      showToast('3D Studio is ready. Drag to orbit and select a metric to inspect it.');
      return;
    }
    document.getElementById('btn-primer-copy').hidden = !embeddedBrowser;
    if (embeddedBrowser) {
      elPrimerNotice.textContent = 'Open this page in Chrome or Safari for desk tracking. Copy the page link and paste it into your browser.';
      elPrimerConfirm.hidden = true;
      elPrimerUsdz.hidden = true;
    } else if (xrSupport) {
      elPrimerNotice.textContent = 'WebXR Desk Tracking detected on this device. Point your camera at a textured desk surface after accepting.';
      elPrimerConfirm.hidden = false;
      elPrimerUsdz.hidden = !platform.isIOS;
    } else if (platform.isIOS) {
      elPrimerNotice.textContent = 'Start Live Camera Mode to place the hologram manually, or choose Quick Look or the printed marker.';
      elPrimerConfirm.hidden = true;
      elPrimerUsdz.hidden = false;
    } else {
      elPrimerNotice.textContent = 'This browser does not expose WebXR immersive-ar. Open this link on Android Chrome for markerless tracking, or use AR.js Marker Mode below.';
      elPrimerConfirm.hidden = true;
      elPrimerUsdz.hidden = false;
    }
    elPrimerModal.hidden = false;
  });

  elPrimerClose.addEventListener('click', () => {
    elPrimerModal.hidden = true;
  });
  document.getElementById('btn-primer-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast('Portal link copied. Open it in Chrome or Safari.');
    } catch {
      elPrimerNotice.textContent = 'Copy this address from your browser: ' + window.location.href;
    }
  });

  elPrimerConfirm.addEventListener('click', () => {
    elPrimerModal.hidden = true;
    startWebXRSession();
  });
  document.getElementById('btn-live-camera').addEventListener('click', startLiveCamera);

  document.getElementById('btn-welcome-launch').addEventListener('click', () => elLaunchBtn.click());
  document.getElementById('btn-preview').addEventListener('click', () => {
    welcome.hidden = true;
    sound.play('open');
    trackEvent('preview_start');
  });
  document.getElementById('btn-home').addEventListener('click', () => {
    if (inLiveCamera) endLiveCamera();
    if (inXR && xrSession) xrSession.end();
    if (!inXR) welcome.hidden = false;
  });
  const cardsButton = document.getElementById('btn-cards');
  cardsButton.addEventListener('click', () => {
    spatialCardsVisible = !spatialCardsVisible;
    if (currentCardRig) currentCardRig.group.visible = spatialCardsVisible;
    cardsButton.setAttribute('aria-pressed', String(spatialCardsVisible));
    cardsButton.textContent = 'Spatial Cards: ' + (spatialCardsVisible ? 'On' : 'Off');
  });
  const audioButton = document.getElementById('btn-audio');
  try {
    const enabled = localStorage.getItem('portal-audio') === 'on';
    sound.setEnabled(enabled);
    audioButton.setAttribute('aria-pressed', String(enabled));
    audioButton.textContent = enabled ? 'Audio: On' : 'Audio: Off';
  } catch { /* storage may be unavailable */ }
  audioButton.addEventListener('click', () => {
    const enabled = sound.setEnabled(audioButton.getAttribute('aria-pressed') !== 'true');
    audioButton.setAttribute('aria-pressed', String(enabled));
    audioButton.textContent = enabled ? 'Audio: On' : 'Audio: Off';
    try { localStorage.setItem('portal-audio', enabled ? 'on' : 'off'); } catch { /* storage unavailable */ }
    if (enabled) sound.play('select');
  });
  document.getElementById('btn-snapshot').addEventListener('click', () => {
    if (inXR) {
      showToast('Camera snapshots are unavailable in this browser session. Exit AR to save a 3D preview.');
      return;
    }
    saveSceneSnapshot(renderer, scene, camera, currentAssetId, inLiveCamera ? document.getElementById('live-camera') : null);
    trackEvent('snapshot_save', { asset: currentAssetId });
  });
  const shareDialog = document.getElementById('share-dialog');
  const shareUrl = new URL('./', window.location.href).href;
  document.getElementById('btn-share').addEventListener('click', async () => {
    document.getElementById('share-url').textContent = shareUrl;
    shareDialog.querySelector('h2').textContent = 'Continue on Phone';
    shareDialog.querySelector('p').textContent = location.hostname === 'localhost'
      ? 'This link points to localhost. Open the portal at a phone-accessible address to generate a usable code.'
      : 'Scan this code to open the portal on your phone.';
    shareDialog.showModal();
    try { await drawShareCode(document.getElementById('share-qr'), shareUrl); }
    catch { showToast('Could not generate the QR code. Copy the link instead.'); }
  });
  document.getElementById('btn-share-close').addEventListener('click', () => shareDialog.close());
  document.getElementById('btn-share-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Portal link copied.');
    } catch {
      showToast('Select and copy the displayed link.');
    }
  });

  elExitArBtn.addEventListener('click', () => {
    if (inLiveCamera) endLiveCamera();
    if (xrSession) xrSession.end();
  });

  elPlaceBtn.addEventListener('click', () => {
    placePortalAtReticle(latestHitResult);
  });

  elReplayBtn.addEventListener('click', () => {
    portalRig.replayReveal();
    trackEvent('portal_replay', { asset: currentAssetId });
  });

  elResetBtn.addEventListener('click', () => {
    sound.play('reset');
    if (inLiveCamera) {
      portalPlaced = false;
      portalRoot.visible = false;
      portalRoot.scale.setScalar(1);
      portalSpinGroup.rotation.set(0, 0, 0);
      elReticleHint.hidden = false;
      elReticleText.textContent = 'Tap a new spot on your desk to relocate the portal.';
      scheduleScanHint();
      setStatus('LIVE CAMERA', 'scanning');
    } else if (inXR) {
      if (xrAnchor && typeof xrAnchor.delete === 'function') {
        try { xrAnchor.delete(); } catch { /* already released */ }
      }
      xrAnchor = null;
      lastTrackingWarning = false;
      portalRig.setDimmed(false);
      portalSpinGroup.rotation.set(0, 0, 0);
      portalRoot.scale.setScalar(1);
      portalPlaced = false;
      portalRoot.visible = false;
      elReticleHint.hidden = false;
      elReticleText.textContent = 'Aim at a new desk spot to re-center the portal';
      scheduleScanHint();
      setStatus('SCANNING DESK', 'scanning');
    } else {
      portalSpinGroup.rotation.set(0, 0, 0);
      portalRoot.scale.setScalar(1);
      camera.position.set(0.38, 0.36, 0.66);
      controls.target.set(0, 0.055, 0);
      controls.update();
      portalRig.replayReveal();
    }
    trackEvent('portal_reset', { inXR });
  });

  async function triggerUsdzExport() {
    if (CONFIG.customUsdzUrl) {
      const link = document.createElement('a');
      link.href = CONFIG.customUsdzUrl;
      link.rel = 'ar';
      link.appendChild(document.createElement('img'));
      document.body.appendChild(link);
      link.click();
      link.remove();
      return;
    }
    elUsdzBtn.disabled = true;
    try {
      const { sizeBytes, isIOS } = await exportAssetToUSDZ(currentAssetId);
      const kb = (sizeBytes / 1024).toFixed(0);
      trackEvent('usdz_export', { asset: currentAssetId, sizeKB: Number(kb), isIOS });
      showToast(isIOS
        ? `Launching Apple AR Quick Look (${kb} KB USDZ)…`
        : `Exported desk-portal-${currentAssetId}.usdz (${kb} KB) for iPhone/iPad AR Quick Look.`);
    } catch (err) {
      showToast(`USDZ export failed: ${err.message}`);
    } finally {
      elUsdzBtn.disabled = false;
    }
  }

  elUsdzBtn.addEventListener('click', triggerUsdzExport);
  elPrimerUsdz.addEventListener('click', () => {
    elPrimerModal.hidden = true;
    triggerUsdzExport();
  });

  elDiagToggle.addEventListener('click', () => {
    const isHidden = elDiagPanel.hidden;
    elDiagPanel.hidden = !isHidden;
    elDiagToggle.setAttribute('aria-expanded', isHidden ? 'true' : 'false');
  });

  elDrawerToggle.addEventListener('click', () => {
    const collapsed = elTelemetryDrawer.classList.toggle('is-collapsed');
    elDrawerToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    elDrawerToggle.textContent = collapsed ? 'Show Telemetry ▲' : 'Hide Telemetry ▼';
  });

  elScaleLockBtn.addEventListener('click', () => {
    scaleLocked = !scaleLocked;
    elScaleLockBtn.classList.toggle('is-active', scaleLocked);
    elScaleLockBtn.setAttribute('aria-pressed', scaleLocked ? 'true' : 'false');
    elScaleLockBtn.textContent = scaleLocked ? 'Scale Locked (28 cm)' : 'Pinch Scale: On';
    if (scaleLocked) {
      portalRoot.scale.setScalar(1);
      updatePortalClipY();
    }
  });

  elThermalBtn.addEventListener('click', () => {
    powerSaver = !powerSaver;
    const cap = powerSaver ? 1.0 : 1.75;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
    elThermalBtn.classList.toggle('is-active', powerSaver);
    elThermalBtn.setAttribute('aria-pressed', powerSaver ? 'true' : 'false');
    elThermalBtn.textContent = powerSaver ? 'Thermal: Saver' : 'Thermal: Balanced';
    elDiagDpr.textContent = `${renderer.getPixelRatio().toFixed(2)}×`;
    trackEvent('quality_mode', { powerSaver, dpr: renderer.getPixelRatio() });
  });

  for (const btn of elAssetButtons) {
    btn.addEventListener('click', () => {
      const nextId = btn.dataset.assetSwitch;
      if (nextId !== currentAssetId) {
        mountAsset(nextId, true);
        trackEvent('asset_switch', { asset: nextId });
      }
    });
  }

  // Subscribe to calm 1 Hz telemetry updates.
  telemetry.subscribe((snapshot) => {
    currentSnapshot = snapshot;
    if (currentCardRig) currentCardRig.updateTelemetry(snapshot, activeCardId);
    renderAccessibleDrawer(snapshot);
  });

  // Subscribe to analytics event log for diagnostics drawer.
  onAnalyticsEvent((_entry, all) => {
    elDiagLog.innerHTML = all.slice(-8).reverse()
      .map((ev) => `<li><span class="ev-time">${ev.timeLabel}</span> <strong>${ev.name}</strong></li>`)
      .join('');
  });

  // Resize handler.
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // Handle screen visibility interruptions gracefully.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      telemetry.stop();
      activePointers.clear();
      if (inLiveCamera) {
        resumePending = true;
        endLiveCamera();
      } else liveCamera.stop();
    } else {
      telemetry.start();
      if (resumePending) {
        resumePending = false;
        showToast('Portal paused. Tap Launch Desk Portal to resume.', 6000);
      }
    }
  });
  window.addEventListener('pagehide', () => {
    telemetry.stop();
    if (inLiveCamera) endLiveCamera();
    sound.dispose();
  }, { once: true });

  // Mount initial turbine hologram & start 1 Hz telemetry loop.
  mountAsset('turbine', true);
  telemetry.start();
  await checkXRSupport();
  elDiagDpr.textContent = `${renderer.getPixelRatio().toFixed(2)}×`;
  trackEvent('page_load', { xrSupport, isIOS: platform.isIOS, isAndroid: platform.isAndroid });

  // --- Main Render Loop ---
  let prevTime = performance.now();
  let startTime = prevTime;
  let fpsAccum = 0;
  let fpsFrames = 0;
  let fpsUpdateAt = prevTime + 500;
  const tmpMatrix = new THREE.Matrix4();

  renderer.setAnimationLoop((now, xrFrame) => {
    if (document.hidden && !inXR) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
    prevTime = now;
    const elapsed = (now - startTime) / 1000;

    // WebXR per-frame hit-testing, anchor refinement & environmental light estimation.
    if (inXR && xrFrame && xrLocalRefSpace) {
      if (!portalPlaced && xrHitTestSource) {
        const hitResults = xrFrame.getHitTestResults(xrHitTestSource);
        if (hitResults.length > 0) {
          latestHitResult = hitResults[0];
          const pose = latestHitResult.getPose(xrLocalRefSpace);
          if (pose) {
            reticle.visible = true;
            tmpMatrix.fromArray(pose.transform.matrix);
            reticle.matrix.copy(tmpMatrix);
            reticle.matrixAutoUpdate = false;
            if (!hasSurfaceLock) {
              hasSurfaceLock = true;
              setStatus('DESK LOCKED', 'locked');
              elReticleText.textContent = 'Desk locked — tap "Place Portal" or tap screen';
              elPlaceBtn.hidden = false;
              if (navigator.vibrate) navigator.vibrate(25);
              trackEvent('surface_lock', { asset: currentAssetId });
            }
          }
        } else {
          reticle.visible = false;
          elPlaceBtn.hidden = true;
          latestHitResult = null;
          if (hasSurfaceLock) {
            hasSurfaceLock = false;
            elReticleText.textContent = 'Surface lost — point toward a textured desk area (avoid glass)';
          }
        }
      } else if (portalPlaced && xrAnchor) {
        const anchorPose = xrFrame.getPose(xrAnchor.anchorSpace, xrLocalRefSpace);
        if (anchorPose) {
          portalRoot.position.set(
            anchorPose.transform.position.x,
            anchorPose.transform.position.y,
            anchorPose.transform.position.z
          );
          updatePortalClipY();
          if (lastTrackingWarning) {
            lastTrackingWarning = false;
            portalRig.setDimmed(false);
            setStatus('DESK ANCHORED', 'locked');
          }
        } else if (!lastTrackingWarning) {
          lastTrackingWarning = true;
          portalRig.setDimmed(true);
          setStatus('RE-AIM DESK', 'scanning');
          showToast('Tracking briefly lost — re-aim at your desk surface.', 3000);
          trackEvent('tracking_loss', { asset: currentAssetId });
        }
      }

      if (xrLightProbe && typeof xrFrame.getLightEstimate === 'function' && currentModel) {
        const est = xrFrame.getLightEstimate(xrLightProbe);
        if (est && est.primaryLightIntensity) {
          const r = est.primaryLightIntensity.x;
          const g = est.primaryLightIntensity.y;
          const b = est.primaryLightIntensity.z;
          const mag = Math.max(0.25, Math.min(2.0, (r + g + b) / 3));
          for (const m of currentModel.shaderMats) {
            m.uniforms.uLightTint.value.setRGB(r / mag, g / mag, b / mag);
            m.uniforms.uLightIntensity.value = mag;
          }
        }
      }
    } else {
      if (!inLiveCamera) controls.update();
    }

    // Portal choreography + hologram shader updates.
    if (reducedMotion) portalRig.completeRevealInstant();
    const motionTime = reducedMotion ? 0 : elapsed;
    const rigState = portalRig.update(reducedMotion ? 0 : dt, motionTime);
    const snap = currentSnapshot;

    if (currentModel) {
      for (const m of currentModel.shaderMats) {
        m.uniforms.uTime.value = motionTime;
        m.uniforms.uReveal.value = rigState.modelProgress;
        m.uniforms.uDimFactor.value = rigState.dimFactor;
      }
      for (const wm of currentModel.wireMats) {
        wm.opacity = (0.11 * rigState.modelProgress) * rigState.dimFactor;
      }
      currentModel.updateAsset(reducedMotion ? 0 : dt, motionTime, snap.rawValues, activeCardId);
    }

    if (currentCardRig) {
      currentCardRig.updateTransforms(
        camera,
        currentModel?.root,
        rigState.cardProgress,
        rigState.dimFactor,
        motionTime,
        activeCardId
      );
    }

    renderer.render(scene, camera);

    // Lightweight diagnostics update (2 Hz).
    fpsAccum += dt;
    fpsFrames += 1;
    if (now >= fpsUpdateAt) {
      const fps = Math.round(fpsFrames / Math.max(0.001, fpsAccum));
      const tris = renderer.info.render.triangles;
      const calls = renderer.info.render.calls;
      elDiagFps.textContent = `${fps} FPS`;
      elDiagTris.textContent = `${tris.toLocaleString()} / 50K`;
      const pct = Math.min(100, Math.round((tris / TRIANGLE_BUDGET) * 100));
      elDiagTrisBar.style.width = `${pct}%`;
      elDiagTrisBar.dataset.warn = tris > 40000 ? 'true' : 'false';
      elDiagCalls.textContent = String(calls);
      fpsAccum = 0;
      fpsFrames = 0;
      fpsUpdateAt = now + 500;
    }
  });
}

initPortalApp();

