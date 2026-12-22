import QRCode from 'qrcode';
import { CONFIG, type CardDefinition, type CardId, type TelemetryReading, type VisualMode } from './config.ts';
import type { CapabilityReport } from './capabilityRouter.ts';
import type { PortalScene } from './portalScene.ts';
import type { CameraDeniedReason, TrackingManager } from './trackingManager.ts';
import type { SpatialCards } from './spatialCards.ts';
import { AudioAndHaptics } from './audioAndHaptics.ts';

export type AppUXState =
  | 'landing'
  | 'in-app-guard'
  | 'primer'
  | 'scanning'
  | 'materializing'
  | 'exploring'
  | 'relocating'
  | 'tracking-lost'
  | 'interrupted';

const GALLERY_ITEMS: ReadonlyArray<{ src: string; title: string; caption: string }> = [
  {
    src: './assets/gallery/01_metal_hero_cutaway.jpg',
    title: '01 · Hero Titanium Cutaway',
    caption:
      'Full 115° stepped cutaway displaying the machined gunmetal acoustic nacelle, wide-chord fan, 6-stage HP compressor, 12-burner annular combustor, and optical cyan pedestal.',
  },
  {
    src: './assets/gallery/02_metal_fan_blades.jpg',
    title: '02 · 22 Wide-Chord S-Swept Fan Blades',
    caption:
      'Macro front intake showing woven carbon-composite blades (56° root to 18° tip), Ti-6Al-4V leading-edge erosion sheaths, interlocking dovetail platforms, painted safety swirl, and 22 clip tabs.',
  },
  {
    src: './assets/gallery/03_metal_compressor_stages.jpg',
    title: '03 · 6-Stage HP Axial Compressor',
    caption:
      'Counter-rotating HP spool stepping from 36 to 68 blades per stage (308 rotor blades + 272 opposite-pitch stators) with stepped drum spacers and VIGV actuator rail.',
  },
  {
    src: './assets/gallery/04_metal_combustor_cutaway.jpg',
    title: '04 · 12-Burner Annular Combustor Core',
    caption:
      'Toroidal SiC ceramic-matrix liner housing 12 swirl-cup burner arches fed by radial fuel-injector stems and an exterior manifold ring at 644 °C nominal.',
  },
  {
    src: './assets/gallery/05_metal_exhaust_turbine.jpg',
    title: '05 · HP/LP Turbine & Scalloped Chevrons',
    caption:
      '2-stage HP + 2-stage LP shrouded turbine, 3 NGV rings, 12 radial airfoil exhaust struts, double-walled convergent nozzle, 16 beveled chevron petals, and ribbed tailcone.',
  },
  {
    src: './assets/gallery/06_metal_exploded_assembly.jpg',
    title: '06 · Exploded Dual-Spool Assembly',
    caption:
      'Longitudinal axial separation of the spinner cone, fan disk, booster/compressor, combustor core, and exhaust nozzle mirroring the live Exploded View slider.',
  },
  {
    src: './assets/gallery/07_metal_ogv_booster.jpg',
    title: '07 · Core Splitter, 40 OGVs & LP Booster',
    caption:
      'Bypass core flow splitter lip separating cold bypass air across 40 cambered Outlet Guide Vanes from the 3-stage LP booster compressor (32/36/42 rotors).',
  },
  {
    src: './assets/gallery/08_metal_bearing_shaft.jpg',
    title: '08 · Coaxial Dual-Spool & Bearing Cage',
    caption:
      'Nested LP inner shaft and HP outer drum separated by labyrinth knife-edge seal collars and two 16-ball epicyclic roller bearing cages orbiting at 0.46× shaft speed.',
  },
  {
    src: './assets/gallery/09_metal_gearbox_hydraulics.jpg',
    title: '09 · Finned Accessory Gearbox & Hydraulics',
    caption:
      'CNC-machined lower accessory gearbox featuring longitudinal cooling fins, mounting pylons, side pump housing, bleed-air ducts, and VIGV pushrod lines.',
  },
  {
    src: './assets/gallery/10_metal_blueprint_hud.jpg',
    title: '10 · Full Metal View HUD Studio',
    caption:
      'Complete Desk Hologram Portal desktop experience coupling real-time 1 Hz aerospace telemetry cards and SVG elbow leaders to exact 3D sub-assembly anchors.',
  },
];

/** Pluggable analytics hook (no external beacons; safe no-op console hook in dev). */
export function trackEvent(name: string, detail?: Record<string, unknown>): void {
  try {
    window.dispatchEvent(new CustomEvent('portal:analytics', { detail: { name, ...detail } }));
  } catch {
    // Ignore
  }
}

/** Safe micro-haptic helper. */
export function triggerHaptic(ms = 15): void {
  try {
    navigator.vibrate?.(ms);
  } catch {
    // Unsupported
  }
}

export interface UIControllerOptions {
  portal: PortalScene;
  tracking: TrackingManager;
  cards: SpatialCards;
  caps: CapabilityReport;
}

export class UIAndMediaController {
  private readonly portal: PortalScene;
  private readonly tracking: TrackingManager;
  private readonly cards: SpatialCards;
  private readonly caps: CapabilityReport;
  private readonly audio = new AudioAndHaptics();
  private controlsOpen = false;
  private heatCoupled = true;
  private isAnomaly = false;
  private cameraRequestInFlight = false;

  private state: AppUXState = 'landing';
  private scanHintTimer: number | null = null;
  private toastTimer: number | null = null;
  private lastSnapshotUrl: string | null = null;
  private latestReading: TelemetryReading;

  // Touch & drag gesture state
  private activePointers = new Map<number, { x: number; y: number }>();
  private pointerDownPos: { x: number; y: number; time: number } | null = null;
  private lastDragX = 0;
  private pinchStartDist = 0;
  private pinchStartScale = 1;

  // DOM references
  private readonly overlay: HTMLElement;
  private readonly modeBadge: HTMLElement;
  private readonly landingCard: HTMLElement;
  private readonly inAppCard: HTMLElement;
  private readonly primerModal: HTMLElement;
  private readonly scanBanner: HTMLElement;
  private readonly scanText: HTMLElement;
  private readonly thumbBar: HTMLElement;
  private readonly detailDrawer: HTMLElement;
  private readonly detailContent: HTMLElement;
  private readonly resumeCard: HTMLElement;
  private readonly qrModal: HTMLElement;
  private readonly snapshotModal: HTMLElement;
  private readonly toast: HTMLElement;
  private readonly ariaMirror: HTMLElement;
  private readonly btnModeToggle: HTMLButtonElement;
  private readonly btnCardsToggle: HTMLButtonElement;
  private readonly btnMute: HTMLButtonElement;
  private readonly quickLookLink: HTMLAnchorElement;
  private readonly btnPrimerAllow: HTMLButtonElement;
  private readonly btnPlaceReticle: HTMLButtonElement;
  private readonly controlsPanel: HTMLElement;
  private readonly btnControlsTop: HTMLButtonElement;
  private readonly btnControlsBar: HTMLButtonElement;
  private readonly ctrlRpm: HTMLInputElement;
  private readonly ctrlTemp: HTMLInputElement;
  private readonly ctrlExplode: HTMLInputElement;
  private readonly ctrlYaw: HTMLInputElement;
  private readonly ctrlBlend: HTMLInputElement;
  private readonly ctrlBeam: HTMLInputElement;
  private readonly ctrlMaint: HTMLInputElement;
  private readonly ctrlVol: HTMLInputElement;
  private readonly ctrlVolVal: HTMLElement;
  private readonly btnCtrlAudio: HTMLButtonElement;
  private readonly btnStream: HTMLButtonElement;
  private readonly btnAutoSpin: HTMLButtonElement;
  private readonly btnCoupledHeat: HTMLButtonElement;
  private readonly btnResetAll: HTMLButtonElement;
  private readonly galleryModal: HTMLElement;
  private readonly galleryImage: HTMLImageElement;
  private readonly galleryTitle: HTMLElement;
  private readonly galleryCaption: HTMLElement;
  private readonly galleryThumbs: HTMLElement;
  private galleryIndex = 0;

  private cleanupFns: Array<() => void> = [];

  constructor(options: UIControllerOptions) {
    this.portal = options.portal;
    this.tracking = options.tracking;
    this.cards = options.cards;
    this.caps = options.caps;
    this.latestReading = options.cards.getLatestReading();

    const get = <T extends HTMLElement>(id: string): T => {
      const el = document.getElementById(id) as T | null;
      if (!el) throw new Error(`Missing required DOM element: #${id}`);
      return el;
    };

    this.overlay = get('ui-overlay');
    this.modeBadge = get('mode-badge');
    this.landingCard = get('landing-card');
    this.inAppCard = get('in-app-guard');
    this.primerModal = get('primer-modal');
    this.scanBanner = get('scan-banner');
    this.scanText = get('scan-text');
    this.thumbBar = get('thumb-bar');
    this.detailDrawer = get('detail-drawer');
    this.detailContent = get('detail-content');
    this.resumeCard = get('resume-card');
    this.qrModal = get('qr-modal');
    this.snapshotModal = get('snapshot-modal');
    this.toast = get('toast-banner');
    this.ariaMirror = get('aria-telemetry-mirror');
    this.btnModeToggle = get<HTMLButtonElement>('btn-visual-mode');
    this.btnCardsToggle = get<HTMLButtonElement>('btn-cards-toggle');
    this.btnMute = get<HTMLButtonElement>('btn-mute');
    this.quickLookLink = get<HTMLAnchorElement>('quicklook-link');
    this.btnPrimerAllow = get<HTMLButtonElement>('btn-primer-allow');
    this.btnPlaceReticle = get<HTMLButtonElement>('btn-place-portal');
    this.controlsPanel = get('controls-panel');
    this.btnControlsTop = get<HTMLButtonElement>('btn-controls-top');
    this.btnControlsBar = get<HTMLButtonElement>('btn-controls-bar');
    this.ctrlRpm = get<HTMLInputElement>('ctrl-rpm');
    this.ctrlTemp = get<HTMLInputElement>('ctrl-temp');
    this.ctrlExplode = get<HTMLInputElement>('ctrl-explode');
    this.ctrlYaw = get<HTMLInputElement>('ctrl-yaw');
    this.ctrlBlend = get<HTMLInputElement>('ctrl-blend');
    this.ctrlBeam = get<HTMLInputElement>('ctrl-beam');
    this.ctrlMaint = get<HTMLInputElement>('ctrl-maint');
    this.ctrlVol = get<HTMLInputElement>('ctrl-vol');
    this.ctrlVolVal = get('ctrl-vol-val');
    this.btnCtrlAudio = get<HTMLButtonElement>('btn-ctrl-audio');
    this.btnStream = get<HTMLButtonElement>('btn-ctrl-stream');
    this.btnAutoSpin = get<HTMLButtonElement>('btn-ctrl-autospin');
    this.btnCoupledHeat = get<HTMLButtonElement>('btn-ctrl-sync');
    this.btnResetAll = get<HTMLButtonElement>('btn-ctrl-reset');
    this.galleryModal = get('gallery-modal');
    this.galleryImage = get<HTMLImageElement>('gallery-image');
    this.galleryTitle = get('gallery-title');
    this.galleryCaption = get('gallery-caption');
    this.galleryThumbs = get('gallery-thumbs');

    this.buildGalleryThumbs();

    // Optional Apple AR Quick Look launcher shows only when CONFIG.usdzModelUrl is provided
    if (CONFIG.usdzModelUrl) {
      this.quickLookLink.href = CONFIG.usdzModelUrl;
      this.quickLookLink.hidden = false;
    }

    this.syncAudioControls();
    this.syncModeButton(this.portal.getVisualMode());
    this.syncLayerButtons(this.portal.getVisualLayer());
    this.updateModeBadge();
    this.isolateAllUIInteractions();
    this.bindEvents();
    this.setState('landing');
    this.updateAriaMirror(this.latestReading);
  }

  /**
   * CRITICAL TOUCH-ISOLATION FIX:
   * Prevent `beforexrselect` (WebXR) and stopPropagation() on pointerdown/touchstart
   * across ALL interactive UI controls so tapping UI never raycasts or relocates the portal.
   */
  private isolateAllUIInteractions(): void {
    const selectors = '[data-ui-interactive], button, a, input, .drawer-sheet, .modal-surface';
    const els = this.overlay.querySelectorAll<HTMLElement>(selectors);
    els.forEach((el) => {
      const stop = (e: Event) => e.stopPropagation();
      const stopXR = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
      };
      el.addEventListener('pointerdown', stop);
      el.addEventListener('touchstart', stop, { passive: true });
      el.addEventListener('click', stop);
      el.addEventListener('beforexrselect', stopXR);
      this.cleanupFns.push(() => {
        el.removeEventListener('pointerdown', stop);
        el.removeEventListener('touchstart', stop);
        el.removeEventListener('click', stop);
        el.removeEventListener('beforexrselect', stopXR);
      });
    });
  }

  private on<K extends keyof HTMLElementEventMap>(
    target: EventTarget,
    type: string,
    handler: EventListenerOrEventListenerObject,
    opts?: AddEventListenerOptions,
  ): void {
    target.addEventListener(type, handler, opts);
    this.cleanupFns.push(() => target.removeEventListener(type, handler, opts));
  }

  private bindEvents(): void {
    // Primary landing actions (AudioContext strictly unlocked inside click handler!)
    this.on(document.getElementById('btn-launch-portal')!, 'click', () => {
      this.audio.unlock();
      trackEvent('launch_clicked', { tier: this.caps.tier });
      if (this.caps.isInAppBrowser) {
        this.setState('in-app-guard');
        return;
      }
      if (this.caps.tier === 'studio') {
        this.launchStudioMode();
        return;
      }
      this.setState('primer');
    });

    this.on(document.getElementById('btn-open-studio')!, 'click', () => {
      this.audio.unlock();
      this.launchStudioMode();
    });

    this.on(document.getElementById('btn-header-studio')!, 'click', () => {
      this.audio.unlock();
      if (this.state === 'landing') {
        this.launchStudioMode();
      } else {
        void this.openQRModal();
      }
    });

    // In-app browser guard actions
    this.on(document.getElementById('btn-inapp-copy')!, 'click', () => void this.copyCurrentLink());
    this.on(document.getElementById('btn-inapp-studio')!, 'click', () => this.launchStudioMode());

    // Camera permission primer actions
    this.on(this.btnPrimerAllow, 'click', async () => {
      if (this.cameraRequestInFlight) return;
      this.audio.unlock();
      this.cameraRequestInFlight = true;
      const origLabel = this.btnPrimerAllow.textContent;
      this.btnPrimerAllow.disabled = true;
      this.btnPrimerAllow.textContent = 'Starting Camera...';
      try {
        if (this.caps.tier === 'webxr') {
          const ok = await this.tracking.enterWebXR();
          if (!ok) {
            await this.tracking.enterLiveCamera();
          }
        } else if (this.caps.tier === 'live-camera') {
          await this.tracking.enterLiveCamera();
        } else {
          this.launchStudioMode();
        }
        this.updateModeBadge();
      } finally {
        this.cameraRequestInFlight = false;
        this.btnPrimerAllow.disabled = false;
        this.btnPrimerAllow.textContent = origLabel;
      }
    });

    this.on(document.getElementById('btn-primer-studio')!, 'click', () => {
      this.audio.unlock();
      this.launchStudioMode();
    });

    // Scanning place CTA
    this.on(this.btnPlaceReticle, 'click', () => {
      if (this.tracking.placeAtReticle()) {
        triggerHaptic(18);
      }
    });

    // Bottom thumb bar controls
    this.on(document.getElementById('btn-relocate')!, 'click', () => {
      this.audio.unlock();
      if (this.tracking.getTier() === 'studio') {
        this.portal.resetTransform();
        this.tracking.resetStudioCamera();
        this.portal.startReveal();
        this.audio.playPortalOpen();
        this.showToast('Portal re-centered');
        return;
      }
      this.closeDrawer();
      this.audio.playRelocateSweep();
      this.setState('relocating');
      this.portal.startRetract(() => {
        this.tracking.beginRelocate();
      });
    });

    this.on(this.btnModeToggle, 'click', () => {
      this.audio.unlock();
      const next: VisualMode = this.portal.getVisualMode() === 'hybrid' ? 'holo' : 'hybrid';
      this.portal.setVisualMode(next);
      this.syncLayerButtons(this.portal.getVisualLayer());
      this.syncModeButton(next);
      this.audio.playCardClick();
      triggerHaptic(12);
      trackEvent('visual_mode_changed', { mode: next });
    });

    this.on(this.btnCardsToggle, 'click', () => {
      this.audio.unlock();
      const nextVis = !this.cards.isVisible();
      this.cards.setVisible(nextVis);
      this.btnCardsToggle.setAttribute('aria-pressed', String(nextVis));
      this.btnCardsToggle.textContent = nextVis ? 'Cards: On' : 'Cards: Off';
      if (!nextVis) this.closeDrawer();
      this.audio.playCardClick();
    });

    this.on(document.getElementById('btn-snapshot')!, 'click', () => {
      this.audio.unlock();
      this.captureSnapshot();
    });

    this.on(this.btnMute, 'click', () => {
      this.audio.toggleMute();
      this.syncAudioControls();
      if (!this.audio.isMuted()) this.audio.playCardClick();
    });

    this.on(document.getElementById('btn-exit')!, 'click', () => {
      this.closeDrawer();
      this.tracking.enterStudio();
      this.portal.setRevealedInstant();
      this.resetTransformAndControls();
      this.setState('landing');
      this.updateModeBadge();
    });

    // Detail drawer close
    this.on(document.getElementById('btn-drawer-close')!, 'click', () => this.closeDrawer());

    // Live Parameter Controls panel wiring
    this.bindParameterControls();

    // QR Modal
    this.on(document.getElementById('btn-open-phone')!, 'click', () => void this.openQRModal());
    this.on(document.getElementById('btn-qr-copy')!, 'click', () => void this.copyCurrentLink());
    this.on(document.getElementById('btn-qr-close')!, 'click', () => {
      this.qrModal.hidden = true;
    });

    // Snapshot modal
    this.on(document.getElementById('btn-snap-close')!, 'click', () => {
      this.snapshotModal.hidden = true;
    });
    this.on(document.getElementById('btn-snap-download')!, 'click', () => this.downloadSnapshot());

    // Engineering Gallery modal
    this.on(document.getElementById('btn-gallery-top')!, 'click', () => {
      this.audio.unlock();
      this.openGallery(this.galleryIndex);
    });
    this.on(document.getElementById('btn-gallery-bar')!, 'click', () => {
      this.audio.unlock();
      this.openGallery(this.galleryIndex);
    });
    this.on(document.getElementById('btn-gallery-close')!, 'click', () => {
      this.galleryModal.hidden = true;
    });
    this.on(document.getElementById('btn-gallery-prev')!, 'click', () => {
      this.showGalleryItem(this.galleryIndex - 1);
    });
    this.on(document.getElementById('btn-gallery-next')!, 'click', () => {
      this.showGalleryItem(this.galleryIndex + 1);
    });
    this.on(this.galleryModal, 'click', (e) => {
      if (e.target === this.galleryModal) this.galleryModal.hidden = true;
    });

    // Resume card after interruption
    this.on(document.getElementById('btn-resume')!, 'click', () => {
      this.audio.unlock();
      this.audio.setPaused(false);
      this.tracking.resumeCameraVideo();
      this.resumeCard.hidden = true;
      this.setState(this.tracking.isPortalPlaced() ? 'exploring' : 'landing');
    });

    // Gesture listeners on the WebGL canvas only (never colliding with UI overlay)
    const canvas = this.portal.renderer.domElement;
    this.on(canvas, 'pointerdown', (e) => this.handlePointerDown(e as PointerEvent));
    this.on(canvas, 'pointermove', (e) => this.handlePointerMove(e as PointerEvent));
    this.on(canvas, 'pointerup', (e) => this.handlePointerUp(e as PointerEvent));
    this.on(canvas, 'pointercancel', (e) => this.handlePointerUp(e as PointerEvent));

    // Keyboard controls for accessible Desktop Studio navigation
    this.on(window, 'keydown', (e) => this.handleKeyDown(e as KeyboardEvent));

    // Resize, visibilitychange, and WebGL context recovery
    this.on(window, 'resize', () => this.portal.resize());
    this.on(document, 'visibilitychange', () => {
      this.audio.setPaused(document.hidden);
      if (
        document.hidden &&
        !this.cameraRequestInFlight &&
        (this.state === 'exploring' || this.state === 'scanning')
      ) {
        this.setState('interrupted');
      }
    });
    this.on(canvas, 'webglcontextlost', (e) => {
      e.preventDefault();
      this.setState('interrupted');
    });
    this.on(canvas, 'webglcontextrestored', () => {
      this.showToast('Graphics context restored');
    });
  }

  private handlePointerDown(e: PointerEvent): void {
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.activePointers.size === 1) {
      this.pointerDownPos = { x: e.clientX, y: e.clientY, time: performance.now() };
      this.lastDragX = e.clientX;
    } else if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      this.pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      this.pinchStartScale = this.portal.getTargetScale();
      this.pointerDownPos = null;
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.activePointers.has(e.pointerId)) return;
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Only apply custom drag/pinch rotation in AR modes (OrbitControls owns Studio drag)
    if (this.tracking.getTier() === 'studio') return;

    if (this.activePointers.size === 1 && this.state === 'exploring') {
      const dx = e.clientX - this.lastDragX;
      this.lastDragX = e.clientX;
      this.portal.addYawDelta(dx * 0.0085);
    } else if (this.activePointers.size === 2 && this.pinchStartDist > 12) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      this.portal.setTargetScale(this.pinchStartScale * (dist / this.pinchStartDist));
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    const down = this.pointerDownPos;
    this.activePointers.delete(e.pointerId);

    if (down && this.activePointers.size === 0) {
      const moveDist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      const elapsed = performance.now() - down.time;
      this.pointerDownPos = null;

      if (moveDist < 10 && elapsed < 360) {
        if (this.state === 'scanning' && this.tracking.getTier() === 'live-camera') {
          this.tracking.placeAtReticle(e.clientX, e.clientY);
          triggerHaptic(18);
          return;
        }
        if (this.state === 'exploring' || this.state === 'landing') {
          if (this.cards.getSelectedCard() !== null) {
            this.closeDrawer();
          }
        }
      }
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.key === '1') this.focusCard('velocity');
    else if (e.key === '2') this.focusCard('thermal');
    else if (e.key === '3') this.focusCard('efficiency');
    else if (e.key === '4') this.focusCard('maintenance');
    else if (e.key === 'v' || e.key === 'V') this.btnModeToggle.click();
    else if (e.key === 'c' || e.key === 'C') this.btnCardsToggle.click();
    else if (e.key === 'm' || e.key === 'M') this.btnMute.click();
    else if (e.key === 'p' || e.key === 'P') {
      this.toggleControlsPanel();
    } else if (e.key === 'r' || e.key === 'R') {
      this.resetTransformAndControls();
      this.tracking.resetStudioCamera();
    } else if (e.key === 'g' || e.key === 'G') {
      this.openGallery(this.galleryIndex);
    } else if (e.key === 'ArrowLeft' && !this.galleryModal.hidden) {
      this.showGalleryItem(this.galleryIndex - 1);
    } else if (e.key === 'ArrowRight' && !this.galleryModal.hidden) {
      this.showGalleryItem(this.galleryIndex + 1);
    } else if (e.key === 'Escape') {
      this.closeDrawer();
      this.setControlsOpen(false);
      this.qrModal.hidden = true;
      this.snapshotModal.hidden = true;
      this.galleryModal.hidden = true;
    }
  }

  private setControlsOpen(open: boolean): void {
    this.controlsOpen = open;
    this.controlsPanel.hidden = !open;
    this.overlay.classList.toggle('is-controls-open', open);
    this.btnControlsTop.setAttribute('aria-expanded', String(open));
    this.btnControlsBar.setAttribute('aria-expanded', String(open));
    this.btnControlsTop.classList.toggle('is-active', open);
    this.btnControlsBar.classList.toggle('is-active', open);
  }

  private buildGalleryThumbs(): void {
    this.galleryThumbs.innerHTML = '';
    GALLERY_ITEMS.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gallery-thumb';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-label', item.title);
      btn.innerHTML = `<img src="${item.src}" alt="${item.title}" loading="lazy" />`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.showGalleryItem(idx);
      });
      btn.addEventListener('pointerdown', (e) => e.stopPropagation());
      btn.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
      btn.addEventListener('beforexrselect', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      this.galleryThumbs.appendChild(btn);
    });
  }

  private openGallery(index: number): void {
    this.audio.playCardClick();
    this.showGalleryItem(index);
    this.galleryModal.hidden = false;
  }

  private showGalleryItem(index: number): void {
    const n = GALLERY_ITEMS.length;
    this.galleryIndex = ((index % n) + n) % n;
    const item = GALLERY_ITEMS[this.galleryIndex];
    this.galleryImage.src = item.src;
    this.galleryImage.alt = item.title;
    this.galleryTitle.textContent = item.title;
    this.galleryCaption.textContent = item.caption;
    this.galleryThumbs.querySelectorAll<HTMLButtonElement>('.gallery-thumb').forEach((b, i) => {
      b.classList.toggle('is-active', i === this.galleryIndex);
      b.setAttribute('aria-selected', String(i === this.galleryIndex));
    });
  }

  private toggleControlsPanel(): void {
    this.audio.unlock();
    this.audio.playCardClick();
    this.setControlsOpen(!this.controlsOpen);
  }

  private applyControlPreset(preset: string): void {
    const curBlend = Number(this.ctrlBlend.value);
    const presets: Record<
      string,
      {
        rpm: number;
        temp: number;
        yaw: number;
        explode: number;
        blend: number;
        beam: number;
        maint: number;
        anomaly: boolean;
      }
    > = {
      idle: { rpm: 9200, temp: 466, yaw: 0, explode: 0, blend: curBlend, beam: 75, maint: 22, anomaly: false },
      nominal: { rpm: 14106, temp: 644, yaw: 0, explode: 0, blend: curBlend, beam: 100, maint: 14, anomaly: false },
      afterburner: { rpm: 16400, temp: 812, yaw: 0, explode: 0, blend: curBlend, beam: 135, maint: 8, anomaly: false },
      anomaly: { rpm: 15850, temp: 792, yaw: 0, explode: 22, blend: curBlend, beam: 120, maint: 3, anomaly: true },
      reset: { rpm: 14106, temp: 644, yaw: 0, explode: 0, blend: 100, beam: 100, maint: 14, anomaly: false },
    };
    const cfg = presets[preset] || presets.nominal;
    this.isAnomaly = cfg.anomaly;
    this.heatCoupled = preset !== 'afterburner' && preset !== 'anomaly';
    this.btnCoupledHeat.setAttribute('aria-pressed', String(this.heatCoupled));
    this.btnCoupledHeat.classList.toggle('is-active', this.heatCoupled);

    this.ctrlRpm.value = String(cfg.rpm);
    this.ctrlTemp.value = String(cfg.temp);
    this.ctrlExplode.value = String(cfg.explode);
    this.ctrlYaw.value = String(cfg.yaw);
    this.ctrlBlend.value = String(cfg.blend);
    this.ctrlBeam.value = String(cfg.beam);
    this.ctrlMaint.value = String(cfg.maint);
    this.portal.setThermalAnomaly(cfg.anomaly);

    if (preset === 'reset') {
      this.portal.setAutoSpin(false);
      this.btnAutoSpin.setAttribute('aria-pressed', 'false');
      this.btnAutoSpin.classList.remove('is-active');
      this.btnAutoSpin.textContent = 'Auto-Spin: Off';
      this.portal.setStreamlinesVisible(false);
      this.btnStream.setAttribute('aria-pressed', 'false');
      this.btnStream.classList.remove('is-active');
      this.btnStream.textContent = 'Airflow: Off';
      this.portal.setVisualLayer('hybrid');
      this.syncLayerButtons('hybrid');
      this.portal.resetTransform();
      this.tracking.resetStudioCamera();
    }

    this.controlsPanel
      .querySelectorAll<HTMLButtonElement>('.ctrl-preset')
      .forEach((b) => b.classList.toggle('is-active', b.dataset.preset === preset));
    this.syncParametersFromSliders(preset === 'reset');
  }

  private syncLayerButtons(layer: 'holo' | 'hybrid' | 'thermal'): void {
    this.controlsPanel
      .querySelectorAll<HTMLButtonElement>('.ctrl-layer')
      .forEach((b) => b.classList.toggle('is-active', b.dataset.layer === layer));
  }

  private resetTransformAndControls(): void {
    this.portal.resetTransform();
    this.portal.setAutoSpin(false);
    this.btnAutoSpin.setAttribute('aria-pressed', 'false');
    this.btnAutoSpin.classList.remove('is-active');
    this.btnAutoSpin.textContent = 'Auto-Spin: Off';
    this.ctrlYaw.value = '0';
    document.getElementById('ctrl-yaw-val')!.textContent = '0°';
    this.ctrlExplode.value = '0';
    document.getElementById('ctrl-explode-val')!.textContent = '0%';
  }

  private syncParametersFromSliders(updateLayer = false): void {
    const rpm = Number(this.ctrlRpm.value);
    const rpmNorm = (rpm - 8000) / 8500;
    let temp = Number(this.ctrlTemp.value);
    if (this.heatCoupled) {
      temp = Math.round(422 + rpmNorm * 310);
      this.ctrlTemp.value = String(temp);
    }
    const explode = Number(this.ctrlExplode.value);
    const yaw = Number(this.ctrlYaw.value);
    const blend = Number(this.ctrlBlend.value);
    const beam = Number(this.ctrlBeam.value);
    const maint = Number(this.ctrlMaint.value);

    document.getElementById('ctrl-rpm-val')!.textContent = `${rpm.toLocaleString('en-US')} RPM`;
    document.getElementById('ctrl-temp-val')!.textContent = `${temp} °C`;
    document.getElementById('ctrl-explode-val')!.textContent = `${explode}%`;
    document.getElementById('ctrl-yaw-val')!.textContent = `${yaw}°`;
    document.getElementById('ctrl-blend-val')!.textContent = `${blend}% Metal`;
    document.getElementById('ctrl-beam-val')!.textContent = `${beam}%`;
    document.getElementById('ctrl-maint-val')!.textContent = `${maint} Days`;

    this.portal.setRpmNormalized(rpmNorm);
    this.portal.setThermalNormalized((temp - 450) / 400);
    this.portal.setExplodedFactor(explode / 100);
    this.portal.setManualYawDeg(yaw);
    this.portal.setHybridBlendTarget(blend / 100, updateLayer);
    this.portal.setBeamIntensity(beam / 100);
    this.audio.setEngineParams(rpmNorm, (temp - 450) / 400, this.isAnomaly);
    this.syncModeButton(this.portal.getVisualMode());

    this.cards.setParameterOverrides({
      rpm,
      thermal: this.heatCoupled ? null : temp,
      maintDays: maint,
    });
  }

  private bindParameterControls(): void {
    this.on(this.btnControlsTop, 'click', () => this.toggleControlsPanel());
    this.on(this.btnControlsBar, 'click', () => this.toggleControlsPanel());
    this.on(document.getElementById('btn-controls-close')!, 'click', () =>
      this.setControlsOpen(false),
    );

    const onRpmOrTemp = (source: 'rpm' | 'temp') => {
      if (source === 'temp' && this.heatCoupled) {
        this.heatCoupled = false;
        this.btnCoupledHeat.setAttribute('aria-pressed', 'false');
        this.btnCoupledHeat.classList.remove('is-active');
      }
      this.isAnomaly = false;
      this.portal.setThermalAnomaly(false);
      this.controlsPanel
        .querySelectorAll('.ctrl-preset')
        .forEach((b) => b.classList.remove('is-active'));
      this.syncParametersFromSliders(false);
    };

    this.on(this.ctrlRpm, 'input', () => onRpmOrTemp('rpm'));
    this.on(this.ctrlTemp, 'input', () => onRpmOrTemp('temp'));
    this.on(this.ctrlExplode, 'input', () => this.syncParametersFromSliders(false));
    this.on(this.ctrlYaw, 'input', () => {
      this.portal.setAutoSpin(false);
      this.btnAutoSpin.setAttribute('aria-pressed', 'false');
      this.btnAutoSpin.classList.remove('is-active');
      this.btnAutoSpin.textContent = 'Auto-Spin: Off';
      this.syncParametersFromSliders(false);
    });
    this.on(this.ctrlBlend, 'input', () => {
      this.syncParametersFromSliders(true);
      this.syncLayerButtons(this.portal.getVisualLayer());
    });
    this.on(this.ctrlBeam, 'input', () => this.syncParametersFromSliders(false));
    this.on(this.ctrlMaint, 'input', () => this.syncParametersFromSliders(false));

    this.on(this.ctrlVol, 'input', () => {
      this.audio.unlock();
      const pct = Number(this.ctrlVol.value);
      this.audio.setVolume(pct / 100);
      this.ctrlVolVal.textContent = `${pct}%`;
    });

    this.on(this.btnCtrlAudio, 'click', () => {
      this.audio.toggleMute();
      this.syncAudioControls();
      if (!this.audio.isMuted()) this.audio.playCardClick();
    });

    this.controlsPanel.querySelectorAll<HTMLButtonElement>('.ctrl-preset').forEach((btn) => {
      this.on(btn, 'click', () => {
        this.audio.unlock();
        this.audio.playCardClick();
        this.applyControlPreset(btn.dataset.preset || 'nominal');
      });
    });

    this.controlsPanel.querySelectorAll<HTMLButtonElement>('.ctrl-layer').forEach((btn) => {
      this.on(btn, 'click', () => {
        this.audio.unlock();
        this.audio.playCardClick();
        const layer = (btn.dataset.layer as 'holo' | 'hybrid' | 'thermal') || 'holo';
        this.portal.setVisualLayer(layer);
        this.syncLayerButtons(layer);
        const pct = layer === 'hybrid' ? 100 : 0;
        this.ctrlBlend.value = String(pct);
        document.getElementById('ctrl-blend-val')!.textContent = `${pct}% Metal`;
        this.syncModeButton(this.portal.getVisualMode());
      });
    });

    this.on(this.btnStream, 'click', () => {
      this.audio.unlock();
      const next = this.btnStream.getAttribute('aria-pressed') !== 'true';
      this.portal.setStreamlinesVisible(next);
      this.btnStream.setAttribute('aria-pressed', String(next));
      this.btnStream.classList.toggle('is-active', next);
      this.btnStream.textContent = next ? 'Airflow: On' : 'Airflow: Off';
      this.audio.playCardClick();
    });

    this.on(this.btnAutoSpin, 'click', () => {
      this.audio.unlock();
      const next = this.btnAutoSpin.getAttribute('aria-pressed') !== 'true';
      this.portal.setAutoSpin(next);
      this.btnAutoSpin.setAttribute('aria-pressed', String(next));
      this.btnAutoSpin.classList.toggle('is-active', next);
      this.btnAutoSpin.textContent = next ? 'Auto-Spin: On' : 'Auto-Spin: Off';
      this.audio.playCardClick();
    });

    this.on(this.btnCoupledHeat, 'click', () => {
      this.audio.unlock();
      this.heatCoupled = !this.heatCoupled;
      this.btnCoupledHeat.setAttribute('aria-pressed', String(this.heatCoupled));
      this.btnCoupledHeat.classList.toggle('is-active', this.heatCoupled);
      this.audio.playCardClick();
      this.syncParametersFromSliders();
    });

    this.on(this.btnResetAll, 'click', () => {
      this.audio.unlock();
      this.audio.playPortalOpen();
      this.applyControlPreset('reset');
    });
  }

  private launchStudioMode(): void {
    this.tracking.enterStudio();
    this.setState('materializing');
    this.updateModeBadge();
    this.audio.playPortalOpen();
    triggerHaptic(15);
    this.portal.startReveal(() => {
      if (this.state === 'materializing') {
        this.setState('exploring');
      }
    });
  }

  public onTrackingScanning(): void {
    this.setState('scanning');
    this.updateModeBadge();
    if (this.scanHintTimer !== null) window.clearTimeout(this.scanHintTimer);
    this.scanText.textContent =
      this.tracking.getTier() === 'live-camera'
        ? 'Aim at your desk and tap where you want to place the portal.'
        : 'Move your phone slowly over a textured desk surface.';
    this.btnPlaceReticle.hidden = this.tracking.getTier() !== 'live-camera';

    this.scanHintTimer = window.setTimeout(() => {
      if (this.state === 'scanning') {
        this.scanText.textContent =
          'Aim at a textured desk area, notebook, or coaster in good light.';
      }
    }, CONFIG.scanHintDelayMs);
  }

  public onTrackingPlaced(): void {
    if (this.scanHintTimer !== null) {
      window.clearTimeout(this.scanHintTimer);
      this.scanHintTimer = null;
    }
    this.setState('materializing');
    this.audio.playPortalOpen();
    triggerHaptic(20);
    this.portal.startReveal(() => {
      if (this.state === 'materializing') {
        this.setState('exploring');
      }
    });
  }

  public onTrackingLost(lost: boolean): void {
    if (lost && this.state === 'exploring') {
      this.setState('tracking-lost');
    } else if (!lost && this.state === 'tracking-lost') {
      this.setState('exploring');
    }
  }

  public onSessionEnded(reason: 'user' | 'system'): void {
    this.closeDrawer();
    this.tracking.enterStudio();
    this.portal.setRevealedInstant();
    this.updateModeBadge();
    this.setState(reason === 'system' ? 'interrupted' : 'landing');
  }

  public onCameraDenied(reason: CameraDeniedReason = 'error'): void {
    const messages: Record<CameraDeniedReason, string> = {
      denied: 'Camera permission denied — opening 3D Desk Studio',
      insecure: 'Camera requires HTTPS — opening 3D Desk Studio',
      'not-found': 'No camera found on this device — opening 3D Desk Studio',
      'in-use': 'Camera is busy in another app — opening 3D Desk Studio',
      unsupported: 'Camera unavailable in this browser — opening 3D Desk Studio',
      error: 'Could not start camera — opening 3D Desk Studio',
    };
    this.showToast(messages[reason]);
    this.launchStudioMode();
  }

  public setState(next: AppUXState): void {
    this.state = next;
    this.landingCard.hidden = next !== 'landing';
    this.inAppCard.hidden = next !== 'in-app-guard';
    this.primerModal.hidden = next !== 'primer';
    this.scanBanner.hidden = next !== 'scanning' && next !== 'tracking-lost';
    this.thumbBar.hidden =
      next !== 'exploring' && next !== 'materializing' && next !== 'tracking-lost';
    this.resumeCard.hidden = next !== 'interrupted';

    if (next === 'tracking-lost') {
      this.scanText.textContent = 'Move slowly over your desk to re-lock the portal.';
      this.btnPlaceReticle.hidden = true;
    }
    trackEvent('state_change', { state: next });
  }

  public getState(): AppUXState {
    return this.state;
  }

  public focusCard(id: CardId): void {
    if (this.cards.getSelectedCard() === id) {
      this.closeDrawer();
      return;
    }
    this.cards.selectCard(id);
    this.portal.triggerGlitchPulse();
    this.audio.playCardClick();
    triggerHaptic(14);
    this.renderDrawer(id);
    this.detailDrawer.hidden = false;
    trackEvent('card_selected', { id });
  }

  public closeDrawer(): void {
    this.cards.selectCard(null);
    this.detailDrawer.hidden = true;
  }

  public updateTelemetry(r: TelemetryReading): void {
    this.latestReading = r;
    this.updateAriaMirror(r);
    const active = this.cards.getSelectedCard();
    if (active && !this.detailDrawer.hidden) {
      this.renderDrawer(active);
    }
  }

  private getCardStatus(id: CardId, def: CardDefinition, r: TelemetryReading): { label: string; tone: string } {
    if (id === 'velocity' && r.velocity >= 15600) return { label: 'High Load', tone: 'warning' };
    if (id === 'thermal' && r.thermal >= 740) return { label: 'Peak Heat', tone: 'warning' };
    if (id === 'maintenance' && r.maintenance <= 5) return { label: 'Service Due', tone: 'warning' };
    return { label: def.statusLabel, tone: def.statusTone };
  }

  private renderDrawer(id: CardId): void {
    const def: CardDefinition | undefined = CONFIG.cards.find((c) => c.id === id);
    if (!def) return;
    const r = this.latestReading;
    const status = this.getCardStatus(id, def, r);
    const rawVal =
      id === 'velocity'
        ? r.velocity
        : id === 'thermal'
          ? r.thermal
          : id === 'efficiency'
            ? r.efficiency
            : r.maintenance;
    const valStr = `${def.valuePrefix || ''}${rawVal.toLocaleString('en-US', {
      minimumFractionDigits: def.decimals,
      maximumFractionDigits: def.decimals,
    })}${def.valueSuffix || (def.unit ? ` ${def.unit}` : '')}`;

    const specsHtml = def.specs
      .map(
        (s) =>
          `<div class="spec-item"><span class="spec-label">${s.label}</span><span class="spec-value">${s.value}</span></div>`,
      )
      .join('');

    this.detailContent.innerHTML = `
      <div class="drawer-head">
        <div>
          <p class="drawer-eyebrow">${def.eyebrow}</p>
          <h2 class="drawer-title">${def.title}</h2>
        </div>
        <div class="drawer-metric">
          <span class="drawer-val">${valStr}</span>
          <span class="drawer-status" data-tone="${status.tone}">${status.label}</span>
        </div>
      </div>
      <p class="drawer-desc">${def.description}</p>
      <div class="spec-grid">${specsHtml}</div>
      <p class="drawer-source">${r.source === 'live' ? 'Live telemetry endpoint' : 'Simulated 1 Hz engineering feed'}</p>
    `;
  }

  private updateAriaMirror(r: TelemetryReading): void {
    const velDef = CONFIG.cards.find((c) => c.id === 'velocity')!;
    const thmDef = CONFIG.cards.find((c) => c.id === 'thermal')!;
    const effDef = CONFIG.cards.find((c) => c.id === 'efficiency')!;
    const mntDef = CONFIG.cards.find((c) => c.id === 'maintenance')!;
    const velSt = this.getCardStatus('velocity', velDef, r).label;
    const thmSt = this.getCardStatus('thermal', thmDef, r).label;
    const effSt = this.getCardStatus('efficiency', effDef, r).label;
    const mntSt = this.getCardStatus('maintenance', mntDef, r).label;
    this.ariaMirror.textContent =
      `Core Velocity ${r.velocity} RPM (${velSt}). ` +
      `Thermal Output ${r.thermal} °C (${thmSt}). ` +
      `Energy Efficiency ${r.efficiency.toFixed(1)} % (${effSt}). ` +
      `Maintenance Cycle in ${r.maintenance} Days (${mntSt}).`;
  }

  private syncModeButton(mode: VisualMode): void {
    const layer = this.portal.getVisualLayer();
    const isHolo = mode === 'holo';
    this.btnModeToggle.textContent = layer === 'thermal' ? 'Thermal' : isHolo ? 'Hologram' : 'Hybrid';
    this.btnModeToggle.setAttribute('aria-pressed', String(isHolo));
    const blendPct = Math.round(this.portal.getHybridBlendTarget() * 100);
    if (this.ctrlBlend && Math.abs(Number(this.ctrlBlend.value) - blendPct) > 2) {
      this.ctrlBlend.value = String(blendPct);
      const lbl = document.getElementById('ctrl-blend-val');
      if (lbl) lbl.textContent = `${blendPct}% Metal`;
    }
  }

  private syncAudioControls(): void {
    const muted = this.audio.isMuted();
    const volPct = Math.round(this.audio.getVolume() * 100);
    this.btnMute.textContent = muted ? 'Muted' : 'Audio On';
    this.btnMute.setAttribute('aria-pressed', String(!muted));
    this.btnMute.classList.toggle('is-active', !muted);
    this.btnCtrlAudio.textContent = muted ? 'Sound: Off' : 'Sound: On';
    this.btnCtrlAudio.setAttribute('aria-pressed', String(!muted));
    this.btnCtrlAudio.classList.toggle('is-active', !muted);
    this.ctrlVol.value = String(volPct);
    this.ctrlVolVal.textContent = `${volPct}%`;
  }

  private updateModeBadge(): void {
    const tier = this.tracking.getTier();
    const label =
      tier === 'webxr'
        ? 'WebXR Live AR'
        : tier === 'live-camera'
          ? 'Live Camera AR'
          : 'Desktop 3D Studio';
    this.modeBadge.textContent = this.state === 'landing' ? label : 'Open on Phone';
  }

  private captureSnapshot(): void {
    const glCanvas = this.portal.renderer.domElement;
    // Render synchronously right before copying so drawing buffer is never blank
    this.portal.render();

    const w = glCanvas.width;
    const h = glCanvas.height;
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const ctx = out.getContext('2d')!;

    // Layer 1: Live camera video frame (preserving cover aspect crop) or studio backdrop
    const video = this.tracking.getVideoElement();
    if (!video.hidden && video.readyState >= 2 && video.videoWidth > 0) {
      const vAspect = video.videoWidth / video.videoHeight;
      const cAspect = w / h;
      let sx = 0;
      let sy = 0;
      let sw = video.videoWidth;
      let sh = video.videoHeight;
      if (vAspect > cAspect) {
        sw = video.videoHeight * cAspect;
        sx = (video.videoWidth - sw) * 0.5;
      } else {
        sh = video.videoWidth / cAspect;
        sy = (video.videoHeight - sh) * 0.5;
      }
      if (video.classList.contains('is-mirrored')) {
        ctx.save();
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(video, sx, sy, sw, sh, 0, 0, w, h);
        ctx.restore();
      } else {
        ctx.drawImage(video, sx, sy, sw, sh, 0, 0, w, h);
      }
    } else {
      ctx.fillStyle = '#070b14';
      ctx.fillRect(0, 0, w, h);
    }

    // Layer 2: WebGL 3D hologram composite
    ctx.drawImage(glCanvas, 0, 0, w, h);

    const dataUrl = out.toDataURL('image/png');
    this.lastSnapshotUrl = dataUrl;
    const img = document.getElementById('snapshot-preview') as HTMLImageElement;
    img.src = dataUrl;
    this.snapshotModal.hidden = false;
    this.audio.playCardClick();
    triggerHaptic(15);
    trackEvent('snapshot_captured');
  }

  private downloadSnapshot(): void {
    if (!this.lastSnapshotUrl) return;
    const a = document.createElement('a');
    a.href = this.lastSnapshotUrl;
    a.download = `desk-hologram-portal-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    this.showToast('Snapshot saved as PNG');
  }

  private async openQRModal(): Promise<void> {
    const canvas = document.getElementById('qr-canvas') as HTMLCanvasElement;
    const urlText = document.getElementById('qr-url')!;
    const url = window.location.href;
    urlText.textContent = url;
    try {
      await QRCode.toCanvas(canvas, url, {
        width: 210,
        margin: 2,
        color: { dark: '#080D16', light: '#FFFFFF' },
      });
    } catch {
      // Ignore
    }
    this.qrModal.hidden = false;
  }

  private async copyCurrentLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(window.location.href);
      this.showToast('Link copied — open in Safari or Chrome');
    } catch {
      this.showToast('Copy the address bar URL to open on mobile');
    }
  }

  public showToast(msg: string): void {
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toast.textContent = msg;
    this.toast.hidden = false;
    this.toastTimer = window.setTimeout(() => {
      this.toast.hidden = true;
    }, 3200);
  }

  public dispose(): void {
    if (this.scanHintTimer !== null) window.clearTimeout(this.scanHintTimer);
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.cleanupFns.forEach((fn) => fn());
    this.cleanupFns = [];
    this.audio.dispose();
  }
}
