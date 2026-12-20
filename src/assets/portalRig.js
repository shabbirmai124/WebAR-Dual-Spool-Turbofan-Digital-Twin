import * as THREE from 'three';
import { createLightConeMaterial, createRadialGlowTexture } from '../shaders/hologramMaterial.js';

/**
 * Flush-mounted 28 cm Desk Portal Emitter Rig with sequential 1.4s reveal choreography:
 *   0.00 - 0.35s : emitter ring & recess ignite on desk
 *   0.25 - 0.75s : volumetric light cone rises from portal rim
 *   0.35 - 1.15s : hologram materializes bottom-to-top through desk aperture
 *   0.92 - 1.40s : floating data cards fan outward with leader lines
 */
export function createPortalRig({ primaryColor = '#22d3ee' } = {}) {
  const group = new THREE.Group();
  group.name = 'portal-emitter-rig';

  const outerRadius = 0.14; // Exact 28 cm diameter physical footprint.
  const innerRadius = 0.114;

  // Depth-only tabletop around the circular aperture.
  const deskMaskShape = new THREE.Shape();
  deskMaskShape.moveTo(-2, -2);
  deskMaskShape.lineTo(2, -2);
  deskMaskShape.lineTo(2, 2);
  deskMaskShape.lineTo(-2, 2);
  deskMaskShape.closePath();
  const opening = new THREE.Path();
  opening.absarc(0, 0, innerRadius, 0, Math.PI * 2, true);
  deskMaskShape.holes.push(opening);
  const maskGeometry = new THREE.ShapeGeometry(deskMaskShape, 48);
  maskGeometry.rotateX(-Math.PI / 2);
  const deskMask = new THREE.Mesh(maskGeometry, new THREE.MeshBasicMaterial({
    colorWrite: false, depthWrite: true, side: THREE.DoubleSide
  }));
  deskMask.renderOrder = 0;
  group.add(deskMask);

  // Recessed dark aperture disc creating the illusion of a window into the desk.
  const recessGeo = new THREE.CircleGeometry(innerRadius, 48);
  recessGeo.rotateX(-Math.PI / 2);
  const recessMat = new THREE.MeshBasicMaterial({
    color: '#030712',
    transparent: true,
    opacity: 0.78,
    depthWrite: true
  });
  const recessDisc = new THREE.Mesh(recessGeo, recessMat);
  recessDisc.position.y = 0.0012;
  group.add(recessDisc);

  // Inner concentric emitter depth rings inside the recessed well.
  const innerGlowTex = createRadialGlowTexture('rgba(34,211,238,0.52)', 'rgba(14,165,233,0.16)');
  const floorGlowGeo = new THREE.PlaneGeometry(outerRadius * 2.5, outerRadius * 2.5);
  floorGlowGeo.rotateX(-Math.PI / 2);
  const floorGlowMat = new THREE.MeshBasicMaterial({
    map: innerGlowTex,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const floorGlow = new THREE.Mesh(floorGlowGeo, floorGlowMat);
  floorGlow.position.y = 0.0022;
  group.add(floorGlow);

  // Subtle dark contact shadow disc directly beneath the hovering object for height clarity.
  const contactTex = createRadialGlowTexture('rgba(0,0,0,0.48)', 'rgba(0,0,0,0.18)');
  const contactGeo = new THREE.PlaneGeometry(0.24, 0.24);
  contactGeo.rotateX(-Math.PI / 2);
  const contactMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    opacity: 0.55,
    depthWrite: false
  });
  const contactShadow = new THREE.Mesh(contactGeo, contactMat);
  contactShadow.position.y = 0.0018;
  group.add(contactShadow);

  // Chamfered metallic bezel ring sitting flush on the desk.
  const bezelGeo = new THREE.TorusGeometry(outerRadius - 0.006, 0.0065, 14, 64);
  bezelGeo.rotateX(Math.PI / 2);
  const bezelMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    emissive: new THREE.Color(primaryColor),
    emissiveIntensity: 0.42,
    metalness: 0.85,
    roughness: 0.28
  });
  const bezel = new THREE.Mesh(bezelGeo, bezelMat);
  bezel.position.y = 0.003;
  group.add(bezel);

  // Bright razor-thin primary emitter halo ring.
  const ringGeo = new THREE.RingGeometry(innerRadius - 0.002, innerRadius + 0.006, 64);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(primaryColor),
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const glowRing = new THREE.Mesh(ringGeo, ringMat);
  glowRing.position.y = 0.004;
  group.add(glowRing);

  // Rotating precision calibration tick arcs.
  const arcGroup = new THREE.Group();
  arcGroup.position.y = 0.0048;
  const arcMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(primaryColor),
    transparent: true,
    opacity: 0.58,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  for (let i = 0; i < 4; i++) {
    const startAngle = i * (Math.PI / 2) + 0.14;
    const arcGeo = new THREE.RingGeometry(outerRadius + 0.006, outerRadius + 0.011, 20, 1, startAngle, Math.PI / 2 - 0.28);
    arcGeo.rotateX(-Math.PI / 2);
    arcGroup.add(new THREE.Mesh(arcGeo, arcMat));
  }
  group.add(arcGroup);

  // Rising outer dashed pulse ring.
  const pulseGeo = new THREE.RingGeometry(innerRadius + 0.012, innerRadius + 0.017, 64);
  pulseGeo.rotateX(-Math.PI / 2);
  const pulseMat = new THREE.MeshBasicMaterial({
    color: '#bae6fd',
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const pulseRing = new THREE.Mesh(pulseGeo, pulseMat);
  pulseRing.position.y = 0.005;
  group.add(pulseRing);

  // Volumetric upward light cone emerging from the desk portal aperture.
  const coneHeight = 0.29;
  const coneGeo = new THREE.CylinderGeometry(outerRadius * 1.18, innerRadius * 0.96, coneHeight, 40, 1, true);
  coneGeo.translate(0, coneHeight / 2, 0);
  const coneMat = createLightConeMaterial(primaryColor);
  const lightCone = new THREE.Mesh(coneGeo, coneMat);
  lightCone.position.y = 0.002;
  group.add(lightCone);

  // Reveal choreography state.
  let revealElapsed = 0;
  const REVEAL_DURATION = 1.8;
  let revealActive = true;
  let dimTarget = 1.0;
  let dimCurrent = 1.0;

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function clamp01(t) {
    return Math.max(0, Math.min(1, t));
  }

  function replayReveal() {
    revealElapsed = 0;
    revealActive = true;
  }

  function completeRevealInstant() {
    revealElapsed = REVEAL_DURATION;
    revealActive = false;
  }

  function setPrimaryColor(hex) {
    const c = new THREE.Color(hex);
    bezelMat.emissive.copy(c);
    ringMat.color.copy(c);
    arcMat.color.copy(c);
    coneMat.uniforms.uColor.value.copy(c);
  }

  function setDimmed(isDimmed) {
    dimTarget = isDimmed ? 0.28 : 1.0;
  }

  function update(dt, elapsedTime) {
    dimCurrent += (dimTarget - dimCurrent) * Math.min(1, dt * 6);

    if (revealActive) {
      revealElapsed += dt;
      if (revealElapsed >= REVEAL_DURATION) {
        revealElapsed = REVEAL_DURATION;
        revealActive = false;
      }
    }

    const t = revealElapsed;
    const ringProgress = easeOutCubic(clamp01(t / 0.36));
    const coneProgress = easeOutCubic(clamp01((t - 0.4) / 0.3));
    const modelProgress = easeOutCubic(clamp01((t - 0.7) / 0.6));
    const cardProgress = easeOutCubic(clamp01((t - 1.3) / 0.5));

    // Scale portal ring open gracefully.
    const ringScale = 0.35 + ringProgress * 0.65;
    bezel.scale.setScalar(ringScale);
    glowRing.scale.setScalar(ringScale);
    recessDisc.scale.setScalar(ringScale);
    arcGroup.scale.setScalar(0.55 + ringProgress * 0.45);
    arcGroup.rotation.y = elapsedTime * 0.22;

    ringMat.opacity = (0.72 + Math.sin(elapsedTime * 3.0) * 0.14) * ringProgress * dimCurrent;
    arcMat.opacity = 0.56 * ringProgress * dimCurrent;
    bezelMat.emissiveIntensity = (0.35 + Math.sin(elapsedTime * 2.4) * 0.12) * ringProgress * dimCurrent;
    floorGlowMat.opacity = 0.78 * ringProgress * dimCurrent;
    recessMat.opacity = 0.8 * ringProgress * dimCurrent;
    contactMat.opacity = 0.55 * modelProgress * dimCurrent;

    // Gentle expanding pulse wave right after ignition.
    const pulseWave = (elapsedTime * 0.45) % 1;
    pulseRing.position.y = 0.004 + pulseWave * 0.075;
    pulseRing.scale.setScalar(0.95 + pulseWave * 0.16);
    pulseMat.opacity = (1 - pulseWave) * 0.38 * coneProgress * dimCurrent;

    // Volumetric cone surges brightly during reveal, then settles into a calm ambient sheen.
    coneMat.uniforms.uTime.value = elapsedTime;
    const conePeak = t < 0.75 ? coneProgress * 0.34 : 0.34 - 0.18 * clamp01((t - 0.75) / 0.65);
    coneMat.uniforms.uOpacity.value = Math.max(0.11 * ringProgress, conePeak) * dimCurrent;

    return {
      ringProgress,
      coneProgress,
      modelProgress,
      cardProgress,
      dimFactor: dimCurrent,
      isRevealing: revealActive
    };
  }

  function setWorldClipY(y) {
    coneMat.uniforms.uClipY.value = y;
  }

  return {
    group,
    replayReveal,
    completeRevealInstant,
    setPrimaryColor,
    setDimmed,
    setWorldClipY,
    update
  };
}
