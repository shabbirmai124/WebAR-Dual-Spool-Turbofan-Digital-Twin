import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { DeliveryTier } from './capabilityRouter.ts';
import type { PortalScene } from './portalScene.ts';

// Pre-allocated scratch helpers (zero allocations inside XR/animation loop)
const _hitMat4 = new THREE.Matrix4();
const _hitPos = new THREE.Vector3();
const _hitQuat = new THREE.Quaternion();
const _hitScale = new THREE.Vector3();
const _deskPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.35);
const _rayOrigin = new THREE.Vector2();
const _rayIntersect = new THREE.Vector3();

// Minimal WebXR ambient types so TypeScript compiles cleanly with strict mode
interface XRAnchorLike {
  anchorSpace: XRSpace;
  delete(): void;
}
interface XRHitTestResultLike {
  getPose(baseSpace: XRSpace): XRPose | undefined;
  createAnchor?(): Promise<XRAnchorLike>;
}
type XRFrameLike = Omit<XRFrame, 'getHitTestResults'> & {
  getHitTestResults?(source: XRHitTestSource): XRHitTestResultLike[];
  getLightEstimate?(lightProbe: unknown): {
    primaryLightDirection?: DOMPointReadOnly;
    primaryLightIntensity?: DOMPointReadOnly;
  } | null;
};

export interface TrackingCallbacks {
  onScanningState: () => void;
  onPlaced: () => void;
  onTrackingLost: (lost: boolean) => void;
  onSessionEnded: (reason: 'user' | 'system') => void;
  onCameraDenied: () => void;
}

export class TrackingManager {
  private readonly portal: PortalScene;
  private readonly videoEl: HTMLVideoElement;
  private readonly overlayRoot: HTMLElement;
  private readonly callbacks: TrackingCallbacks;

  private activeTier: DeliveryTier = 'studio';
  private controls: OrbitControls | null = null;
  private mediaStream: MediaStream | null = null;

  // WebXR state
  private xrSession: XRSession | null = null;
  private xrHitTestSource: XRHitTestSource | null = null;
  private xrRefSpace: XRReferenceSpace | null = null;
  private xrAnchor: XRAnchorLike | null = null;
  private lastHitResult: XRHitTestResultLike | null = null;
  private xrLightProbe: unknown = null;
  private hasReticleHit = false;
  private isPlaced = false;
  private trackingLost = false;
  private sessionEndingByUser = false;

  // Light estimation scratch
  private readonly _estColor = new THREE.Color();
  private readonly _estDir = new THREE.Vector3();
  private readonly _raycaster = new THREE.Raycaster();

  constructor(
    portal: PortalScene,
    videoEl: HTMLVideoElement,
    overlayRoot: HTMLElement,
    callbacks: TrackingCallbacks,
  ) {
    this.portal = portal;
    this.videoEl = videoEl;
    this.overlayRoot = overlayRoot;
    this.callbacks = callbacks;
  }

  public getTier(): DeliveryTier {
    return this.activeTier;
  }

  public hasActiveReticle(): boolean {
    return this.hasReticleHit;
  }

  public isPortalPlaced(): boolean {
    return this.isPlaced;
  }

  public getVideoElement(): HTMLVideoElement {
    return this.videoEl;
  }

  /** Tier 3: Virtual Walnut Desk 3D Studio with OrbitControls. */
  public enterStudio(): void {
    this.stopAll();
    this.activeTier = 'studio';
    this.portal.setStudioMode(true);
    this.portal.reticleGroup.visible = false;
    this.portal.portalRoot.visible = true;
    this.portal.portalRoot.position.set(0, 0, 0);
    this.portal.portalRoot.quaternion.identity();
    this.portal.camera.position.set(0.0, 0.23, 0.79);

    this.controls = new OrbitControls(this.portal.camera, this.portal.renderer.domElement);
    this.controls.enableDamping = !this.portal.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.target.set(0, 0.115, 0);
    this.controls.minDistance = 0.34;
    this.controls.maxDistance = 1.45;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minPolarAngle = 0.14;
    this.controls.enablePan = false;
    this.controls.update();

    this.isPlaced = true;
    document.body.classList.remove('is-xr-active', 'is-camera-active');
    this.videoEl.hidden = true;
  }

  public resetStudioCamera(): void {
    if (!this.controls) return;
    this.portal.camera.position.set(0.0, 0.23, 0.79);
    this.controls.target.set(0, 0.115, 0);
    this.controls.update();
  }

  /** Tier 1: Markerless WebXR with optional anchors, dom-overlay, and light-estimation. */
  public async enterWebXR(): Promise<boolean> {
    if (!('xr' in navigator) || !navigator.xr) return false;
    try {
      this.stopAll();
      this.sessionEndingByUser = false;

      const session = await navigator.xr.requestSession('immersive-ar', {
        requiredFeatures: ['hit-test'],
        optionalFeatures: ['dom-overlay', 'anchors', 'light-estimation', 'local-floor'],
        domOverlay: { root: this.overlayRoot },
      } as XRSessionInit);

      this.xrSession = session;
      this.activeTier = 'webxr';
      this.portal.setStudioMode(false);
      this.portal.portalRoot.visible = false;
      this.portal.reticleGroup.visible = false;
      this.isPlaced = false;
      this.hasReticleHit = false;
      this.trackingLost = false;
      document.body.classList.add('is-xr-active');
      document.body.classList.remove('is-camera-active');

      const renderer = this.portal.renderer;
      renderer.xr.enabled = true;
      renderer.xr.setReferenceSpaceType('local');
      await renderer.xr.setSession(session);

      this.xrRefSpace = renderer.xr.getReferenceSpace();
      const viewerSpace = await session.requestReferenceSpace('viewer');
      const requestHitTest = (
        session as unknown as {
          requestHitTestSource?: (opts: { space: XRSpace }) => Promise<XRHitTestSource>;
        }
      ).requestHitTestSource;
      if (requestHitTest) {
        this.xrHitTestSource = await requestHitTest.call(session, { space: viewerSpace });
      }

      // Optional light estimation probe (older ARCore devices skip gracefully)
      const requestLightProbe = (
        session as unknown as { requestLightProbe?: () => Promise<unknown> }
      ).requestLightProbe;
      if (requestLightProbe) {
        try {
          this.xrLightProbe = await requestLightProbe.call(session);
        } catch {
          this.xrLightProbe = null;
        }
      }

      session.addEventListener('end', this.handleXRSessionEnd);
      session.addEventListener('select', this.handleXRSelect);
      this.callbacks.onScanningState();
      return true;
    } catch {
      this.stopAll();
      return false;
    }
  }

  private handleXRSessionEnd = (): void => {
    const reason = this.sessionEndingByUser ? 'user' : 'system';
    this.cleanupXR();
    this.callbacks.onSessionEnded(reason);
  };

  private handleXRSelect = (): void => {
    if (!this.isPlaced && this.hasReticleHit) {
      this.placeAtReticle();
    }
  };

  /** Tier 2: iOS Safari / non-WebXR Mobile Live Rear-Camera Desk Mode. */
  public async enterLiveCamera(): Promise<boolean> {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.callbacks.onCameraDenied();
      return false;
    }
    try {
      this.stopAll();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      this.mediaStream = stream;
      this.videoEl.srcObject = stream;
      this.videoEl.setAttribute('playsinline', '');
      this.videoEl.setAttribute('muted', '');
      this.videoEl.setAttribute('autoplay', '');
      this.videoEl.playsInline = true;
      this.videoEl.muted = true;
      this.videoEl.autoplay = true;
      this.videoEl.hidden = false;
      await this.videoEl.play().catch(() => {});

      this.activeTier = 'live-camera';
      this.portal.setStudioMode(false);
      this.portal.portalRoot.visible = false;
      this.portal.reticleGroup.visible = true;
      this.portal.reticleGroup.position.set(0, -0.35, -0.78);
      this.portal.camera.position.set(0, 0.02, 0);
      this.portal.camera.rotation.set(-0.26, 0, 0);
      this.hasReticleHit = true;
      this.isPlaced = false;
      document.body.classList.add('is-camera-active');
      document.body.classList.remove('is-xr-active');

      this.callbacks.onScanningState();
      return true;
    } catch {
      this.callbacks.onCameraDenied();
      return false;
    }
  }

  /** Place portal at current reticle pose (WebXR) or tapped screen position (Live Camera). */
  public placeAtReticle(clientX?: number, clientY?: number): boolean {
    if (this.activeTier === 'live-camera') {
      if (typeof clientX === 'number' && typeof clientY === 'number') {
        const rect = this.portal.renderer.domElement.getBoundingClientRect();
        _rayOrigin.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        _rayOrigin.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        this._raycaster.setFromCamera(_rayOrigin, this.portal.camera);
        if (this._raycaster.ray.intersectPlane(_deskPlane, _rayIntersect)) {
          _rayIntersect.x = THREE.MathUtils.clamp(_rayIntersect.x, -0.45, 0.45);
          _rayIntersect.z = THREE.MathUtils.clamp(_rayIntersect.z, -1.25, -0.42);
          this.portal.portalRoot.position.copy(_rayIntersect);
        } else {
          this.portal.portalRoot.position.copy(this.portal.reticleGroup.position);
        }
      } else {
        this.portal.portalRoot.position.copy(this.portal.reticleGroup.position);
      }
      this.portal.portalRoot.rotation.set(0, 0, 0);
      this.portal.reticleGroup.visible = false;
      this.portal.portalRoot.visible = true;
      this.isPlaced = true;
      this.callbacks.onPlaced();
      return true;
    }

    if (this.activeTier === 'webxr' && this.hasReticleHit) {
      this.portal.portalRoot.position.copy(this.portal.reticleGroup.position);
      this.portal.portalRoot.quaternion.copy(this.portal.reticleGroup.quaternion);
      this.portal.reticleGroup.visible = false;
      this.portal.portalRoot.visible = true;
      this.isPlaced = true;

      // Bind to native XRAnchor when supported to eliminate spatial drift
      const hit = this.lastHitResult;
      if (hit?.createAnchor) {
        void hit
          .createAnchor()
          .then((anchor) => {
            if (!this.isPlaced) {
              try {
                anchor.delete();
              } catch {
                // Ignore
              }
              return;
            }
            this.xrAnchor = anchor;
          })
          .catch(() => {
            // Older ARCore devices without anchor support keep static pose
          });
      }
      this.callbacks.onPlaced();
      return true;
    }

    return false;
  }

  /** Relocate Mode: disposes old anchor and returns smoothly to reticle scanning. */
  public beginRelocate(): void {
    if (this.xrAnchor) {
      try {
        this.xrAnchor.delete();
      } catch {
        // Ignore already-invalidated anchor
      }
      this.xrAnchor = null;
    }
    this.isPlaced = false;
    this.portal.portalRoot.visible = false;
    if (this.activeTier === 'live-camera') {
      this.portal.reticleGroup.visible = true;
      this.hasReticleHit = true;
    } else if (this.activeTier === 'webxr') {
      this.hasReticleHit = false;
    }
    this.callbacks.onScanningState();
  }

  /** Called every frame inside setAnimationLoop. Zero per-frame heap allocations. */
  public updateFrame(frame?: XRFrame): void {
    if (this.controls) {
      this.controls.update();
      return;
    }

    if (this.activeTier !== 'webxr' || !frame || !this.xrRefSpace) return;

    const xrFrame = frame as XRFrameLike;

    // 1. Check pose tracking health (State 8: Tracking Loss Recovery)
    const viewerPose = xrFrame.getViewerPose(this.xrRefSpace);
    const lostNow = !viewerPose;
    if (lostNow !== this.trackingLost) {
      this.trackingLost = lostNow;
      this.portal.setTrackingDimmed(lostNow);
      this.callbacks.onTrackingLost(lostNow);
    }

    // 2. Dynamic room light estimation when supported
    if (this.xrLightProbe && xrFrame.getLightEstimate) {
      const est = xrFrame.getLightEstimate(this.xrLightProbe);
      if (est?.primaryLightIntensity) {
        const li = est.primaryLightIntensity;
        const maxC = Math.max(0.15, li.x, li.y, li.z);
        this._estColor.setRGB(li.x / maxC, li.y / maxC, li.z / maxC);
        const strength = THREE.MathUtils.clamp(maxC * 1.4, 0.85, 2.8);
        if (est.primaryLightDirection) {
          this._estDir.set(
            est.primaryLightDirection.x,
            est.primaryLightDirection.y,
            est.primaryLightDirection.z,
          );
          this.portal.adaptLighting(this._estColor, strength, this._estDir);
        } else {
          this.portal.adaptLighting(this._estColor, strength);
        }
      }
    }

    // 3. Keep placed portal locked to XRAnchor when available (eliminates drift)
    if (this.isPlaced && this.xrAnchor) {
      const anchorPose = xrFrame.getPose(this.xrAnchor.anchorSpace, this.xrRefSpace);
      if (anchorPose) {
        _hitMat4.fromArray(anchorPose.transform.matrix);
        _hitMat4.decompose(_hitPos, _hitQuat, _hitScale);
        this.portal.portalRoot.position.copy(_hitPos);
        this.portal.portalRoot.quaternion.copy(_hitQuat);
      }
      return;
    }

    // 4. Cast horizontal hit-test reticle rays while scanning
    if (!this.isPlaced && this.xrHitTestSource && xrFrame.getHitTestResults) {
      const results = xrFrame.getHitTestResults(this.xrHitTestSource);
      if (results.length > 0) {
        const pose = results[0].getPose(this.xrRefSpace);
        if (pose) {
          _hitMat4.fromArray(pose.transform.matrix);
          _hitMat4.decompose(_hitPos, _hitQuat, _hitScale);
          this.portal.reticleGroup.position.copy(_hitPos);
          this.portal.reticleGroup.quaternion.copy(_hitQuat);
          this.portal.reticleGroup.visible = true;
          this.hasReticleHit = true;
          this.lastHitResult = results[0];
          return;
        }
      }
      this.portal.reticleGroup.visible = false;
      this.hasReticleHit = false;
      this.lastHitResult = null;
    }
  }

  private cleanupXR(): void {
    if (this.xrAnchor) {
      try {
        this.xrAnchor.delete();
      } catch {
        // Ignore
      }
      this.xrAnchor = null;
    }
    if (this.xrHitTestSource) {
      try {
        this.xrHitTestSource.cancel();
      } catch {
        // Ignore
      }
      this.xrHitTestSource = null;
    }
    if (this.xrSession) {
      this.xrSession.removeEventListener('end', this.handleXRSessionEnd);
      this.xrSession.removeEventListener('select', this.handleXRSelect);
      this.xrSession = null;
    }
    this.xrRefSpace = null;
    this.xrLightProbe = null;
    this.lastHitResult = null;
    this.portal.renderer.xr.enabled = false;
    document.body.classList.remove('is-xr-active');
  }

  public stopAll(): void {
    if (this.controls) {
      this.controls.dispose();
      this.controls = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => track.stop());
      this.mediaStream = null;
    }
    this.videoEl.srcObject = null;
    this.videoEl.hidden = true;
    document.body.classList.remove('is-camera-active');

    if (this.xrSession) {
      this.sessionEndingByUser = true;
      const s = this.xrSession;
      this.cleanupXR();
      void s.end().catch(() => {});
    } else {
      this.cleanupXR();
    }
  }
}
