import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createHologramMaterial } from '../shaders/hologramMaterial.js';

/**
 * Procedural low-poly, crisp-silhouette WebAR hologram assets.
 * Both models stay comfortably under 15,000 triangles (well below the 50K WebAR ceiling)
 * and are authored in exact real-world meters (1 unit = 1 meter).
 */

function createTurbineCowlingGeometry() {
  const pts = [
    new THREE.Vector2(0.056, 0.105),
    new THREE.Vector2(0.062, 0.098),
    new THREE.Vector2(0.067, 0.072),
    new THREE.Vector2(0.069, 0.02),
    new THREE.Vector2(0.064, -0.045),
    new THREE.Vector2(0.052, -0.088),
    new THREE.Vector2(0.046, -0.092),
    new THREE.Vector2(0.049, -0.04),
    new THREE.Vector2(0.054, 0.03),
    new THREE.Vector2(0.053, 0.092),
    new THREE.Vector2(0.056, 0.105)
  ];
  const geo = new THREE.LatheGeometry(pts, 40);
  geo.rotateX(Math.PI / 2);
  return geo;
}

function createHotspotBeacon(colorHex, cardId) {
  const group = new THREE.Group();
  group.userData.cardId = cardId;

  const coreGeo = new THREE.SphereGeometry(0.0075, 16, 12);
  const coreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(colorHex),
    transparent: true,
    opacity: 0.95
  });
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.userData.cardId = cardId;
  group.add(core);

  const ringGeo = new THREE.RingGeometry(0.011, 0.0145, 24);
  const ringMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(colorHex),
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.userData.cardId = cardId;
  group.add(ring);

  // Larger invisible tap target so fingers easily hit hotspots on mobile screens.
  const hitGeo = new THREE.SphereGeometry(0.028, 12, 10);
  const hitMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false
  });
  const hitTarget = new THREE.Mesh(hitGeo, hitMat);
  hitTarget.userData.cardId = cardId;
  group.add(hitTarget);

  group.userData.ring = ring;
  group.userData.coreMat = coreMat;
  group.userData.ringMat = ringMat;
  group.userData.baseColor = new THREE.Color(colorHex);
  return group;
}

function mergeDirectMeshes(group, material) {
  const meshes = group.children.filter(child => child.isMesh && child.material === material);
  if (meshes.length < 2) return;
  const parts = meshes.map(mesh => {
    mesh.updateMatrix();
    return mesh.geometry.clone().applyMatrix4(mesh.matrix);
  });
  const merged = mergeGeometries(parts);
  parts.forEach(part => part.dispose());
  if (!merged) return;
  const originals = new Set(meshes.map(mesh => mesh.geometry));
  meshes.forEach(mesh => group.remove(mesh));
  originals.forEach(geometry => geometry.dispose());
  group.add(new THREE.Mesh(merged, material));
}

function buildTurbineModel(assetMeta) {
  const root = new THREE.Group();
  root.name = 'asset-turbine';

  const shaderMats = [];
  const registerMat = (opts) => {
    const m = createHologramMaterial(opts);
    shaderMats.push(m);
    return m;
  };

  const shellMat = registerMat({
    color: '#0ea5e9',
    rimColor: '#bae6fd',
    opacity: 0.56,
    fresnelPower: 2.2,
    scanlineDensity: 135,
    doubleSided: true
  });
  const coreMat = registerMat({
    color: '#22d3ee',
    rimColor: '#ffffff',
    opacity: 0.78,
    fresnelPower: 1.9,
    scanlineDensity: 165,
    scanlineStrength: 0.18
  });
  const hotMat = registerMat({
    color: '#f59e0b',
    rimColor: '#fde68a',
    opacity: 0.74,
    fresnelPower: 1.7,
    scanlineDensity: 120,
    scanlineStrength: 0.2
  });
  const wireMat = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    wireframe: true,
    transparent: true,
    opacity: 0.11,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });

  // 1. Outer aerodynamic intake cowling + subtle technical wireframe overlay.
  const cowlingGeo = createTurbineCowlingGeometry();
  const cowling = new THREE.Mesh(cowlingGeo, shellMat);
  root.add(cowling);

  const cowlingWire = new THREE.Mesh(cowlingGeo, wireMat);
  cowlingWire.scale.setScalar(1.006);
  root.add(cowlingWire);

  // Structural circumferential ribs giving crisp hologram engineering readability.
  for (const z of [-0.072, -0.025, 0.028, 0.088]) {
    const r = z > 0 ? 0.068 : z > -0.04 ? 0.066 : 0.056;
    const ribGeo = new THREE.TorusGeometry(r, 0.0022, 8, 40);
    const rib = new THREE.Mesh(ribGeo, coreMat);
    rib.position.z = z;
    root.add(rib);
  }

  // 2. Spinning 18-blade turbofan rotor assembly.
  const fanGroup = new THREE.Group();
  fanGroup.name = 'turbine-fan';
  fanGroup.position.z = 0.078;

  const hubGeo = new THREE.ConeGeometry(0.017, 0.042, 24);
  hubGeo.rotateX(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, coreMat);
  hub.position.z = 0.012;
  fanGroup.add(hub);

  const bladeGeo = new THREE.BoxGeometry(0.0038, 0.044, 0.013);
  const bladeCount = 18;
  for (let i = 0; i < bladeCount; i++) {
    const angle = (i / bladeCount) * Math.PI * 2;
    const blade = new THREE.Mesh(bladeGeo, coreMat);
    blade.position.set(Math.cos(angle) * 0.032, Math.sin(angle) * 0.032, 0);
    blade.rotation.z = angle - Math.PI / 2;
    blade.rotation.y = 0.56; // Real fan blade pitch angle!
    fanGroup.add(blade);
  }
  root.add(fanGroup);

  // 3. Internal axial compressor stages (counter-rotating shimmer).
  const compGroup = new THREE.Group();
  compGroup.position.z = 0.015;
  for (let s = 0; s < 3; s++) {
    const stageZ = (1 - s) * 0.022;
    const discGeo = new THREE.CylinderGeometry(0.034 - s * 0.003, 0.036 - s * 0.003, 0.007, 24);
    discGeo.rotateX(Math.PI / 2);
    const disc = new THREE.Mesh(discGeo, coreMat);
    disc.position.z = stageZ;
    compGroup.add(disc);
  }
  root.add(compGroup);

  // 4. Combustor glowing thermal core.
  const combustorGeo = new THREE.CylinderGeometry(0.028, 0.024, 0.056, 24);
  combustorGeo.rotateX(Math.PI / 2);
  const combustor = new THREE.Mesh(combustorGeo, hotMat);
  combustor.position.z = -0.048;
  root.add(combustor);

  // Center titanium shaft spanning the full core.
  const shaftGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.19, 16);
  shaftGeo.rotateX(Math.PI / 2);
  const shaft = new THREE.Mesh(shaftGeo, coreMat);
  shaft.position.z = -0.005;
  root.add(shaft);

  // 5. Exhaust nozzle with serrated chevron petals.
  const exhaustGroup = new THREE.Group();
  exhaustGroup.position.z = -0.106;
  const coneGeo = new THREE.ConeGeometry(0.024, 0.048, 24);
  coneGeo.rotateX(-Math.PI / 2);
  exhaustGroup.add(new THREE.Mesh(coneGeo, hotMat));

  const petalCount = 12;
  const petalGeo = new THREE.BoxGeometry(0.014, 0.0025, 0.026);
  for (let i = 0; i < petalCount; i++) {
    const a = (i / petalCount) * Math.PI * 2;
    const petal = new THREE.Mesh(petalGeo, hotMat);
    petal.position.set(Math.cos(a) * 0.036, Math.sin(a) * 0.036, 0.012);
    petal.rotation.z = a - Math.PI / 2;
    petal.rotation.x = 0.22;
    exhaustGroup.add(petal);
  }
  root.add(exhaustGroup);
  mergeDirectMeshes(fanGroup, coreMat);
  mergeDirectMeshes(compGroup, coreMat);
  mergeDirectMeshes(exhaustGroup, hotMat);

  // Holographic exhaust thrust rings trailing softly rearward.
  const thrustRings = [];
  for (let i = 0; i < 3; i++) {
    const trGeo = new THREE.TorusGeometry(0.022 + i * 0.006, 0.0014, 6, 32);
    const trMat = new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      transparent: true,
      opacity: 0.45 - i * 0.12,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const tr = new THREE.Mesh(trGeo, trMat);
    tr.position.z = -0.135 - i * 0.024;
    tr.userData.baseZ = tr.position.z;
    tr.userData.phase = i * 0.7;
    thrustRings.push(tr);
    root.add(tr);
  }

  // 6. Top structural mounting pylon & bottom stabilization skids.
  const pylonGeo = new THREE.BoxGeometry(0.014, 0.032, 0.088);
  const pylon = new THREE.Mesh(pylonGeo, coreMat);
  pylon.position.set(0, 0.068, 0.006);
  root.add(pylon);

  const railGeo = new THREE.BoxGeometry(0.008, 0.006, 0.115);
  for (const x of [-0.044, 0.044]) {
    const rail = new THREE.Mesh(railGeo, coreMat);
    rail.position.set(x, -0.058, 0.005);
    root.add(rail);
  }
  mergeDirectMeshes(root, coreMat);

  // 7. Interactive hotspot beacons aligned with telemetry card anchors.
  const hotspots = assetMeta.cards.map((card) => {
    const color = card.status === 'warning' ? '#f59e0b' : '#22d3ee';
    const beacon = createHotspotBeacon(color, card.id);
    beacon.position.set(...card.hotspotLocal);
    root.add(beacon);
    return beacon;
  });

  function updateAsset(dt, elapsed, rawValues, activeCardId) {
    // Fan spin speed scales smoothly with live RPM telemetry!
    const rpmNorm = rawValues?.rpm ? rawValues.rpm / 12500 : 1.0;
    fanGroup.rotation.z -= dt * (6.2 * rpmNorm);
    compGroup.rotation.z += dt * (2.6 * rpmNorm);

    // Subtle combustor thermal pulse linked to exhaust temperature.
    const tempNorm = rawValues?.temp ? (rawValues.temp - 620) / 140 : 0.5;
    hotMat.uniforms.uPulseBoost.value = Math.max(0, Math.min(1, tempNorm)) + Math.sin(elapsed * 5.2) * 0.16;

    // Gentle hover breathing motion.
    root.position.y = assetMeta.hoverHeightMeters + Math.sin(elapsed * 1.45) * 0.005;

    for (const tr of thrustRings) {
      const wave = (elapsed * 1.5 + tr.userData.phase) % 1.0;
      tr.position.z = -0.115 - wave * 0.068;
      tr.scale.setScalar(0.85 + wave * 0.48);
      tr.material.opacity = (1 - wave) * 0.42;
    }

    for (const b of hotspots) {
      const isSelected = b.userData.cardId === activeCardId;
      const pulse = 1.0 + Math.sin(elapsed * (isSelected ? 7.0 : 3.2)) * (isSelected ? 0.25 : 0.12);
      b.userData.ring.scale.setScalar(isSelected ? pulse * 1.38 : pulse);
      b.userData.ringMat.opacity = isSelected ? 0.95 : 0.65;
    }
  }

  return { root, shaderMats, wireMats: [wireMat], hotspots, updateAsset };
}

function buildBatteryModel(assetMeta) {
  const root = new THREE.Group();
  root.name = 'asset-battery';

  const shaderMats = [];
  const registerMat = (opts) => {
    const m = createHologramMaterial(opts);
    shaderMats.push(m);
    return m;
  };

  const chassisMat = registerMat({
    color: '#10b981',
    rimColor: '#a7f3d0',
    opacity: 0.52,
    fresnelPower: 2.3,
    scanlineDensity: 130,
    doubleSided: true
  });
  const cellMat = registerMat({
    color: '#34d399',
    rimColor: '#ecfdf5',
    opacity: 0.72,
    fresnelPower: 1.8,
    scanlineDensity: 160
  });
  const busMat = registerMat({
    color: '#22d3ee',
    rimColor: '#cffafe',
    opacity: 0.8,
    fresnelPower: 1.6,
    scanlineDensity: 145
  });
  const warnMat = registerMat({
    color: '#fbbf24',
    rimColor: '#fef3c7',
    opacity: 0.76,
    fresnelPower: 1.65,
    scanlineDensity: 120
  });
  const wireMat = new THREE.MeshBasicMaterial({
    color: '#34d399',
    wireframe: true,
    transparent: true,
    opacity: 0.12,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });

  // Outer protective modular tray frame.
  const baseTray = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.012, 0.145), chassisMat);
  baseTray.position.y = -0.022;
  root.add(baseTray);

  const wireBox = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.072, 0.15), wireMat);
  wireBox.position.y = 0.012;
  root.add(wireBox);

  // 6 individual solid-state cell modules (module 4 subtly pulses amber for balance alert).
  const cellGeo = new THREE.BoxGeometry(0.052, 0.048, 0.058);
  const cellMeshes = [];
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      const idx = row * 3 + col;
      const isAlertCell = idx === 3;
      const cell = new THREE.Mesh(cellGeo, isAlertCell ? warnMat : cellMat);
      cell.position.set(-0.058 + col * 0.058, 0.008, -0.034 + row * 0.068);
      root.add(cell);
      cellMeshes.push(cell);

      // Top energy cap rail.
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.006, 0.048), isAlertCell ? warnMat : busMat);
      cap.position.set(cell.position.x, 0.036, cell.position.z);
      root.add(cap);
    }
  }

  // Side cooling fin arrays.
  const finGeo = new THREE.BoxGeometry(0.004, 0.052, 0.14);
  for (let i = 0; i < 3; i++) {
    const finL = new THREE.Mesh(finGeo, chassisMat);
    finL.position.set(-0.098 - i * 0.006, 0.008, 0);
    root.add(finL);
    const finR = new THREE.Mesh(finGeo, chassisMat);
    finR.position.set(0.098 + i * 0.006, 0.008, 0);
    root.add(finR);
  }

  // Overhead high-voltage busbar bridge.
  const barGeo = new THREE.BoxGeometry(0.16, 0.006, 0.012);
  const barFront = new THREE.Mesh(barGeo, busMat);
  barFront.position.set(0, 0.044, 0.034);
  root.add(barFront);
  const barBack = new THREE.Mesh(barGeo, busMat);
  barBack.position.set(0, 0.044, -0.034);
  root.add(barBack);

  // Subtle floating energy loop rings above the pack.
  const energyRing = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.0018, 8, 48), busMat);
  energyRing.rotation.x = Math.PI / 2;
  energyRing.position.y = 0.056;
  root.add(energyRing);

  const hotspots = assetMeta.cards.map((card) => {
    const color = card.status === 'warning' ? '#fbbf24' : '#34d399';
    const beacon = createHotspotBeacon(color, card.id);
    beacon.position.set(...card.hotspotLocal);
    root.add(beacon);
    return beacon;
  });

  function updateAsset(dt, elapsed, rawValues, activeCardId) {
    root.position.y = assetMeta.hoverHeightMeters + Math.sin(elapsed * 1.35) * 0.0045;
    energyRing.rotation.z += dt * 0.55;
    const loadRatio = rawValues?.power ? rawValues.power / 130 : 0.85;
    busMat.uniforms.uPulseBoost.value = loadRatio * 0.5 + Math.sin(elapsed * 3.8) * 0.14;
    warnMat.uniforms.uPulseBoost.value = 0.35 + Math.abs(Math.sin(elapsed * 4.5)) * 0.55;

    for (const b of hotspots) {
      const isSelected = b.userData.cardId === activeCardId;
      const pulse = 1.0 + Math.sin(elapsed * (isSelected ? 7.0 : 3.2)) * (isSelected ? 0.25 : 0.12);
      b.userData.ring.scale.setScalar(isSelected ? pulse * 1.38 : pulse);
      b.userData.ringMat.opacity = isSelected ? 0.95 : 0.65;
    }
  }

  return { root, shaderMats, wireMats: [wireMat], hotspots, updateAsset };
}

export function createPortalAsset(assetId, assetMeta) {
  if (assetId === 'battery') {
    return buildBatteryModel(assetMeta);
  }
  return buildTurbineModel(assetMeta);
}

/**
 * Clean PBR clone for Apple USDZ AR Quick Look export (Quick Look does not execute GLSL shaders).
 */
export function buildExportableAsset(assetId) {
  const group = new THREE.Group();
  const cyanMat = new THREE.MeshStandardMaterial({
    color: assetId === 'battery' ? '#10b981' : '#0ea5e9',
    emissive: assetId === 'battery' ? '#047857' : '#0369a1',
    emissiveIntensity: 0.45,
    metalness: 0.65,
    roughness: 0.28,
    transparent: true,
    opacity: 0.88
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    emissive: '#b45309',
    emissiveIntensity: 0.5,
    metalness: 0.7,
    roughness: 0.3
  });
  const darkRingMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    metalness: 0.85,
    roughness: 0.3
  });

  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.006, 12, 48), darkRingMat);
  baseRing.rotation.x = Math.PI / 2;
  group.add(baseRing);

  if (assetId === 'battery') {
    const tray = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.012, 0.145), darkRingMat);
    tray.position.y = 0.075;
    group.add(tray);
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 3; col++) {
        const cell = new THREE.Mesh(
          new THREE.BoxGeometry(0.052, 0.048, 0.058),
          row === 1 && col === 0 ? accentMat : cyanMat
        );
        cell.position.set(-0.058 + col * 0.058, 0.105, -0.034 + row * 0.068);
        group.add(cell);
      }
    }
  } else {
    const cowling = new THREE.Mesh(createTurbineCowlingGeometry(), cyanMat);
    cowling.position.y = 0.115;
    group.add(cowling);

    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.022, 0.14, 24), accentMat);
    core.rotation.x = Math.PI / 2;
    core.position.set(0, 0.115, -0.015);
    group.add(core);

    const hub = new THREE.Mesh(new THREE.ConeGeometry(0.017, 0.042, 24), darkRingMat);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(0, 0.115, 0.09);
    group.add(hub);
  }

  return group;
}

/**
 * Full GPU memory cleanup for geometries, materials, and textures when switching portals.
 */
export function disposeObjectTree(root) {
  if (!root) return;
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();

  root.traverse((obj) => {
    if (obj.geometry) geometries.add(obj.geometry);
    if (obj.material) {
      const matList = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of matList) {
        materials.add(m);
        for (const val of Object.values(m)) {
          if (val && val.isTexture) textures.add(val);
        }
        if (m.uniforms) {
          for (const u of Object.values(m.uniforms)) {
            if (u && u.value && u.value.isTexture) textures.add(u.value);
          }
        }
      }
    }
  });

  for (const g of geometries) g.dispose();
  for (const t of textures) t.dispose();
  for (const m of materials) m.dispose();
}
