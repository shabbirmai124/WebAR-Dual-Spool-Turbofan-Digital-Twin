import * as THREE from 'three';

export interface ProceduralTextureSet {
  titaniumAlbedo: THREE.CanvasTexture;
  titaniumRoughness: THREE.CanvasTexture;
  titaniumBump: THREE.CanvasTexture;
  deskAlbedo: THREE.CanvasTexture;
  deskRoughness: THREE.CanvasTexture;
  aoHalo: THREE.CanvasTexture;
  lightSpill: THREE.CanvasTexture;
  deskGrid: THREE.CanvasTexture;
  moteSprite: THREE.CanvasTexture;
  smokePuff: THREE.CanvasTexture;
  labBackdrop: THREE.CanvasTexture;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

export function createProceduralTextureSet(maxAniso: number): ProceduralTextureSet {
  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // 1. Dark anodized brushed gunmetal titanium PBR maps (pedestal bevel & hybrid mode)
  const [tAlbC, taCtx] = makeCanvas(512, 512);
  const [tRghC, trCtx] = makeCanvas(512, 512);
  const [tBmpC, tbCtx] = makeCanvas(512, 512);
  taCtx.fillStyle = '#243040';
  taCtx.fillRect(0, 0, 512, 512);
  trCtx.fillStyle = '#5c5c5c';
  trCtx.fillRect(0, 0, 512, 512);
  tbCtx.fillStyle = '#808080';
  tbCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y++) {
    const base = 34 + Math.floor((rand() - 0.5) * 14);
    taCtx.fillStyle = `rgb(${base}, ${base + 10}, ${base + 22})`;
    taCtx.fillRect(0, y, 512, 1);
    const rv = 76 + Math.floor(rand() * 44);
    trCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    trCtx.fillRect(0, y, 512, 1);
    const bv = 128 + Math.floor((rand() - 0.5) * 34);
    tbCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    tbCtx.fillRect(0, y, 512, 1);
  }
  const titaniumAlbedo = new THREE.CanvasTexture(tAlbC);
  titaniumAlbedo.colorSpace = THREE.SRGBColorSpace;
  titaniumAlbedo.wrapS = titaniumAlbedo.wrapT = THREE.RepeatWrapping;
  titaniumAlbedo.anisotropy = maxAniso;

  const titaniumRoughness = new THREE.CanvasTexture(tRghC);
  titaniumRoughness.wrapS = titaniumRoughness.wrapT = THREE.RepeatWrapping;
  titaniumRoughness.anisotropy = maxAniso;

  const titaniumBump = new THREE.CanvasTexture(tBmpC);
  titaniumBump.wrapS = titaniumBump.wrapT = THREE.RepeatWrapping;
  titaniumBump.anisotropy = maxAniso;

  // 2. Deep obsidian-black matte architectural desk with subtle grain & smooth dark radial fade
  const [dAlbC, daCtx] = makeCanvas(1024, 1024);
  const [dRghC, drCtx] = makeCanvas(512, 512);
  daCtx.fillStyle = '#05080d';
  daCtx.fillRect(0, 0, 1024, 1024);
  for (let y = 0; y < 1024; y += 2) {
    const shade = 6 + Math.floor(Math.sin(y * 0.025) * 1.5 + (rand() - 0.5) * 2.5);
    daCtx.fillStyle = `rgb(${Math.max(3, shade)}, ${Math.max(5, shade + 3)}, ${Math.max(9, shade + 7)})`;
    daCtx.fillRect(0, y, 1024, 2);
  }
  const dPool = daCtx.createRadialGradient(512, 512, 42, 512, 512, 390);
  dPool.addColorStop(0.0, 'rgba(18, 36, 52, 0.36)');
  dPool.addColorStop(0.35, 'rgba(9, 17, 26, 0.24)');
  dPool.addColorStop(0.72, 'rgba(4, 7, 12, 0.72)');
  dPool.addColorStop(1.0, 'rgba(2, 4, 8, 1.0)');
  daCtx.fillStyle = dPool;
  daCtx.fillRect(0, 0, 1024, 1024);

  drCtx.fillStyle = '#e0e0e0';
  drCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y++) {
    const rv = 212 + Math.floor((rand() - 0.5) * 20);
    drCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    drCtx.fillRect(0, y, 512, 1);
  }
  const rPool = drCtx.createRadialGradient(256, 256, 24, 256, 256, 155);
  rPool.addColorStop(0.0, 'rgba(175, 175, 175, 0.32)');
  rPool.addColorStop(1.0, 'rgba(224, 224, 224, 0)');
  drCtx.fillStyle = rPool;
  drCtx.fillRect(0, 0, 512, 512);

  const deskAlbedo = new THREE.CanvasTexture(dAlbC);
  deskAlbedo.colorSpace = THREE.SRGBColorSpace;
  deskAlbedo.anisotropy = maxAniso;

  const deskRoughness = new THREE.CanvasTexture(dRghC);
  deskRoughness.anisotropy = maxAniso;

  // 3. Soft dark radial AO contact halo directly beneath pedestal flange
  const [aoC, aoCtx] = makeCanvas(256, 256);
  const aoGrad = aoCtx.createRadialGradient(128, 128, 46, 128, 128, 126);
  aoGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.96)');
  aoGrad.addColorStop(0.54, 'rgba(0, 0, 0, 0.72)');
  aoGrad.addColorStop(0.84, 'rgba(0, 0, 0, 0.24)');
  aoGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  aoCtx.fillStyle = aoGrad;
  aoCtx.fillRect(0, 0, 256, 256);
  const aoHalo = new THREE.CanvasTexture(aoC);
  aoHalo.colorSpace = THREE.SRGBColorSpace;

  // 4. Restrained deep-cyan radial desk glow spill around pedestal
  const [spC, spCtx] = makeCanvas(512, 512);
  const spGrad = spCtx.createRadialGradient(256, 256, 48, 256, 256, 250);
  spGrad.addColorStop(0.0, 'rgba(0, 210, 248, 0.34)');
  spGrad.addColorStop(0.28, 'rgba(0, 178, 232, 0.16)');
  spGrad.addColorStop(0.62, 'rgba(0, 95, 155, 0.05)');
  spGrad.addColorStop(1.0, 'rgba(0, 60, 110, 0)');
  spCtx.fillStyle = spGrad;
  spCtx.fillRect(0, 0, 512, 512);
  const lightSpill = new THREE.CanvasTexture(spC);
  lightSpill.colorSpace = THREE.SRGBColorSpace;

  // 5. Crisp thin cyan architectural drafting grid + calibrated crosshairs fading smoothly out
  const [grC, grCtx] = makeCanvas(1024, 1024);
  grCtx.clearRect(0, 0, 1024, 1024);
  grCtx.strokeStyle = 'rgba(0, 212, 245, 0.13)';
  grCtx.lineWidth = 1.1;
  for (let i = 0; i <= 1024; i += 40) {
    grCtx.beginPath();
    grCtx.moveTo(i, 0);
    grCtx.lineTo(i, 1024);
    grCtx.stroke();
    grCtx.beginPath();
    grCtx.moveTo(0, i);
    grCtx.lineTo(1024, i);
    grCtx.stroke();
  }
  // Major axis hairlines
  grCtx.strokeStyle = 'rgba(0, 229, 255, 0.22)';
  grCtx.lineWidth = 1.3;
  grCtx.beginPath();
  grCtx.moveTo(512, 80);
  grCtx.lineTo(512, 944);
  grCtx.moveTo(80, 512);
  grCtx.lineTo(944, 512);
  grCtx.stroke();
  // Fine radial measurement ticks & subtle dashed outer orbit
  grCtx.strokeStyle = 'rgba(0, 229, 255, 0.30)';
  grCtx.lineWidth = 1.4;
  grCtx.beginPath();
  grCtx.arc(512, 512, 210, 0, Math.PI * 2);
  grCtx.stroke();
  grCtx.setLineDash([10, 14]);
  grCtx.strokeStyle = 'rgba(0, 229, 255, 0.18)';
  grCtx.beginPath();
  grCtx.arc(512, 512, 315, 0, Math.PI * 2);
  grCtx.stroke();
  grCtx.setLineDash([]);
  // Subtle micro-crosses at grid intersections around pedestal
  grCtx.strokeStyle = 'rgba(110, 245, 255, 0.35)';
  grCtx.lineWidth = 1.0;
  for (let gx = 232; gx <= 792; gx += 160) {
    for (let gy = 232; gy <= 792; gy += 160) {
      grCtx.beginPath();
      grCtx.moveTo(gx - 5, gy);
      grCtx.lineTo(gx + 5, gy);
      grCtx.moveTo(gx, gy - 5);
      grCtx.lineTo(gx, gy + 5);
      grCtx.stroke();
    }
  }
  grCtx.globalCompositeOperation = 'destination-in';
  const gMask = grCtx.createRadialGradient(512, 512, 100, 512, 512, 488);
  gMask.addColorStop(0.0, 'rgba(255,255,255,1)');
  gMask.addColorStop(0.5, 'rgba(255,255,255,0.64)');
  gMask.addColorStop(1.0, 'rgba(255,255,255,0)');
  grCtx.fillStyle = gMask;
  grCtx.fillRect(0, 0, 1024, 1024);
  grCtx.globalCompositeOperation = 'source-over';
  const deskGrid = new THREE.CanvasTexture(grC);
  deskGrid.colorSpace = THREE.SRGBColorSpace;
  deskGrid.anisotropy = maxAniso;

  // 6. Soft radial dust mote sprite
  const [mC, mCtx] = makeCanvas(64, 64);
  const mGrad = mCtx.createRadialGradient(32, 32, 0.5, 32, 32, 28);
  mGrad.addColorStop(0.0, 'rgba(220, 252, 255, 1)');
  mGrad.addColorStop(0.32, 'rgba(0, 229, 255, 0.72)');
  mGrad.addColorStop(1.0, 'rgba(0, 229, 255, 0)');
  mCtx.fillStyle = mGrad;
  mCtx.fillRect(0, 0, 64, 64);
  const moteSprite = new THREE.CanvasTexture(mC);
  moteSprite.colorSpace = THREE.SRGBColorSpace;

  // 6B. Soft multi-lobed organic exhaust smoke / heat-haze puff sprite
  const [smC, smCtx] = makeCanvas(128, 128);
  smCtx.clearRect(0, 0, 128, 128);
  const lobes: Array<[number, number, number, number]> = [
    [64, 64, 58, 0.50],
    [48, 56, 38, 0.34],
    [78, 68, 40, 0.32],
    [60, 78, 34, 0.28],
    [72, 48, 32, 0.26],
  ];
  for (const [lx, ly, lr, la] of lobes) {
    const sg = smCtx.createRadialGradient(lx, ly, 2, lx, ly, lr);
    sg.addColorStop(0.0, `rgba(215, 224, 236, ${la})`);
    sg.addColorStop(0.45, `rgba(148, 163, 184, ${(la * 0.48).toFixed(2)})`);
    sg.addColorStop(1.0, 'rgba(90, 104, 122, 0)');
    smCtx.fillStyle = sg;
    smCtx.beginPath();
    smCtx.arc(lx, ly, lr, 0, Math.PI * 2);
    smCtx.fill();
  }
  const smokePuff = new THREE.CanvasTexture(smC);
  smokePuff.colorSpace = THREE.SRGBColorSpace;

  // 7. Rich dark blurred aerospace lab environment backdrop (matching reference depth & bokeh!)
  const [lbC, lbCtx] = makeCanvas(1600, 800);
  const bgGrad = lbCtx.createLinearGradient(0, 0, 0, 800);
  bgGrad.addColorStop(0.0, '#070e17');
  bgGrad.addColorStop(0.38, '#0c1622');
  bgGrad.addColorStop(0.68, '#0b1927');
  bgGrad.addColorStop(1.0, '#04070d');
  lbCtx.fillStyle = bgGrad;
  lbCtx.fillRect(0, 0, 1600, 800);

  // Use offscreen canvas + soft blur for believable depth-of-field lab bokeh
  const [roomC, rCtx] = makeCanvas(1600, 800);
  // Subtle architectural glass wall mullions & vertical rack bays
  rCtx.fillStyle = 'rgba(18, 28, 42, 0.55)';
  for (let x = 0; x < 1600; x += 220) {
    rCtx.fillRect(x, 0, 10, 800);
  }
  // Ambient overhead lab bay glow strip
  const topGlow = rCtx.createLinearGradient(0, 40, 0, 220);
  topGlow.addColorStop(0, 'rgba(30, 58, 86, 0.25)');
  topGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  rCtx.fillStyle = topGlow;
  rCtx.fillRect(0, 0, 1600, 220);

  // Left workstation dual dark monitors + cool ambient backlight
  rCtx.fillStyle = '#09111b';
  rCtx.fillRect(105, 295, 260, 165);
  rCtx.fillRect(390, 310, 195, 148);
  rCtx.strokeStyle = 'rgba(42, 74, 106, 0.48)';
  rCtx.lineWidth = 4;
  rCtx.strokeRect(105, 295, 260, 165);
  rCtx.strokeRect(390, 310, 195, 148);
  // Soft monitor screen reflection wash
  const mGlow = rCtx.createRadialGradient(240, 375, 10, 240, 375, 160);
  mGlow.addColorStop(0, 'rgba(0, 145, 195, 0.14)');
  mGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  rCtx.fillStyle = mGlow;
  rCtx.fillRect(70, 260, 540, 260);
  // Monitor stands
  rCtx.fillStyle = '#060c14';
  rCtx.fillRect(222, 460, 28, 56);
  rCtx.fillRect(475, 458, 26, 56);

  // Right server rack tower & control bays
  rCtx.fillStyle = '#070e18';
  rCtx.fillRect(920, 130, 165, 390);
  rCtx.fillRect(1105, 175, 135, 345);
  rCtx.fillRect(1285, 240, 190, 270);
  // Server rack vertical LED strips (emerald / amber / cyan soft out-of-focus dots)
  for (let i = 0; i < 36; i++) {
    const colIdx = i % 4;
    const rowIdx = Math.floor(i / 4);
    const rx = 946 + colIdx * 34;
    const ry = 158 + rowIdx * 28;
    const color =
      (i + rowIdx) % 6 === 0
        ? 'rgba(255, 185, 48, 0.72)'
        : (i + rowIdx) % 3 === 0
          ? 'rgba(65, 232, 162, 0.72)'
          : 'rgba(0, 224, 255, 0.58)';
    const g = rCtx.createRadialGradient(rx, ry, 1, rx, ry, 11);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    rCtx.fillStyle = g;
    rCtx.beginPath();
    rCtx.arc(rx, ry, 11, 0, Math.PI * 2);
    rCtx.fill();
  }
  for (let i = 0; i < 16; i++) {
    const rx = 1126 + (i % 3) * 32;
    const ry = 205 + Math.floor(i / 3) * 36;
    const g = rCtx.createRadialGradient(rx, ry, 1, rx, ry, 9);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(0, 215, 255, 0.48)' : 'rgba(52, 211, 153, 0.46)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    rCtx.fillStyle = g;
    rCtx.beginPath();
    rCtx.arc(rx, ry, 9, 0, Math.PI * 2);
    rCtx.fill();
  }
  // Right dark lab chair silhouette
  rCtx.fillStyle = 'rgba(4, 8, 14, 0.85)';
  rCtx.beginPath();
  rCtx.roundRect(1235, 360, 128, 195, 28);
  rCtx.fill();

  lbCtx.save();
  if ('filter' in lbCtx) {
    lbCtx.filter = 'blur(8px)';
  }
  lbCtx.drawImage(roomC, 0, 0);
  lbCtx.restore();

  // Deep radial cyan ambient scatter glow strictly behind the turbine centerpiece
  const centerHaze = lbCtx.createRadialGradient(800, 405, 18, 800, 405, 420);
  centerHaze.addColorStop(0.0, 'rgba(0, 185, 232, 0.20)');
  centerHaze.addColorStop(0.38, 'rgba(0, 102, 156, 0.08)');
  centerHaze.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  lbCtx.fillStyle = centerHaze;
  lbCtx.fillRect(0, 0, 1600, 800);

  // Dark edge vignette so HUD cards have supreme legibility
  const vig = lbCtx.createRadialGradient(800, 400, 260, 800, 400, 920);
  vig.addColorStop(0.0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1.0, 'rgba(2, 5, 10, 0.68)');
  lbCtx.fillStyle = vig;
  lbCtx.fillRect(0, 0, 1600, 800);

  const labBackdrop = new THREE.CanvasTexture(lbC);
  labBackdrop.colorSpace = THREE.SRGBColorSpace;

  return {
    titaniumAlbedo,
    titaniumRoughness,
    titaniumBump,
    deskAlbedo,
    deskRoughness,
    aoHalo,
    lightSpill,
    deskGrid,
    moteSprite,
    smokePuff,
    labBackdrop,
  };
}

// =====================================================================
// CRYSTAL-CLEAR HOLOGRAM SHADERS (SAPPHIRE-CYAN + FIERY AMBER)
// =====================================================================

export const HOLO_SHELL_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uGlitch;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vec3 pos = position;
    if (uGlitch > 0.001) {
      pos.x += sin(position.y * 120.0 + uTime * 48.0) * uGlitch * 0.004;
    }
    vec4 wp = modelMatrix * vec4(pos, 1.0);
    #ifdef USE_INSTANCING
      wp = modelMatrix * instanceMatrix * vec4(pos, 1.0);
    #endif
    vWorldPos = wp.xyz;
    vec3 n = normal;
    #ifdef USE_INSTANCING
      n = mat3(instanceMatrix) * n;
    #endif
    vWorldNormal = normalize(mat3(modelMatrix) * n);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

/** Sharp razor-edge Fresnel hologram glass shader + real-time axial FLIR/CFD thermal physics ramp! */
export const HOLO_SHELL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uDrift;
  uniform float uOpacity;
  uniform float uFresnelPow;
  uniform float uGlitch;
  uniform float uThermalMode;
  uniform float uHeat;
  uniform float uThrottle;
  uniform vec3 uTurbineOrigin;
  uniform vec3 uTurbineAxis;
  uniform float uTurbineScale;
  uniform vec3 uColorEdge;
  uniform vec3 uColorCore;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  // Physically inspired FLIR Ironbow / CFD thermographic colormap (t in 0..1)
  vec3 thermalRamp(float t) {
    vec3 c0 = vec3(0.06, 0.14, 0.58); // 288 K ambient intake blue
    vec3 c1 = vec3(0.00, 0.62, 0.92); // compression cyan
    vec3 c2 = vec3(0.12, 0.88, 0.58); // mid-stage adiabatic green
    vec3 c3 = vec3(1.00, 0.86, 0.14); // hot compressor yellow
    vec3 c4 = vec3(1.00, 0.34, 0.04); // turbine orange-red
    vec3 c5 = vec3(1.00, 0.97, 0.82); // peak combustor incandescent white-gold
    if (t < 0.22) return mix(c0, c1, t / 0.22);
    if (t < 0.44) return mix(c1, c2, (t - 0.22) / 0.22);
    if (t < 0.66) return mix(c2, c3, (t - 0.44) / 0.22);
    if (t < 0.84) return mix(c3, c4, (t - 0.66) / 0.18);
    return mix(c4, c5, (t - 0.84) / 0.16);
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndv = abs(dot(N, V));
    float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), uFresnelPow);

    // Exact axial coordinate along engine centerline (works identically for instanced blades, yaw, zoom & exploded view!)
    vec3 rel = (vWorldPos - uTurbineOrigin) / max(0.001, uTurbineScale);
    float x = dot(rel, normalize(uTurbineAxis));
    float rad = length(rel - uTurbineAxis * x);

    float scan = 0.89 + 0.11 * sin(vWorldPos.y * 170.0 - uTime * uDrift * 2.8);
    float microScan = 0.94 + 0.06 * sin(vWorldPos.y * 620.0 - uTime * uDrift * 2.0);
    // Travelling holographic LiDAR sweep plane racing front-to-back along engine axis (speeds up with RPM!)
    float sweepPos = mix(-0.16, 0.18, fract(uTime * uDrift * (0.20 + uThrottle * 0.24)));
    float sweep = exp(-pow((x - sweepPos) * 38.0, 2.0)) * 0.56;

    // --- Standard Hologram Mode (live-coupled to RPM & Combustor Heat!) ---
    float holoCombGlow = exp(-pow((x - 0.043) / 0.026, 2.0)) * (0.18 + uHeat * 0.48) * exp(-rad * 12.0);
    vec3 holoCol = mix(uColorCore, uColorEdge, fresnel) + vec3(0.42, 0.94, 1.0) * sweep * 0.65;
    holoCol = mix(holoCol, vec3(1.0, 0.62, 0.18), clamp(holoCombGlow * 0.52, 0.0, 0.45));
    float holoAlpha = mix(0.048, 0.72, fresnel) * scan * microScan * uOpacity + sweep * 0.18 * uOpacity;

    // --- Real-Time FLIR / CFD Thermographic Physics Mode ---
    // Physically meaningful axial temperature T(x):
    // rises across LP/HP compressor -> peaks in combustor (x ~ 0.042) -> cools slightly through HPT/LPT expansion
    float compHeat = smoothstep(-0.125, 0.025, x) * (0.58 + uThrottle * 0.22);
    float combPeak = exp(-pow((x - 0.042) / 0.036, 2.0)) * (0.36 + uHeat * 0.42);
    float exhTail = smoothstep(0.02, 0.07, x) * (0.24 + uHeat * 0.28) * (1.0 - smoothstep(0.09, 0.18, x) * 0.35);
    float radialCore = exp(-rad * 14.0) * 0.16;
    float tempNorm = clamp(compHeat * 0.65 + combPeak + exhTail * 0.45 + radialCore, 0.0, 1.0);

    vec3 flirCol = thermalRamp(tempNorm);
    // Crisp FLIR isothermal contour bands marking every ~10% temperature step
    float isoBand = smoothstep(0.92, 0.98, abs(sin(tempNorm * 31.4159))) * 0.28;
    flirCol += vec3(0.95, 0.98, 1.0) * isoBand;
    // Cool crisp silhouette highlights so internal rotors stay legible through the heat field
    float flirAlpha = mix(0.14, 0.86, fresnel * 0.75 + 0.25 * tempNorm) * (0.85 + isoBand * 0.5) * uOpacity;

    vec3 col = mix(holoCol, flirCol, uThermalMode);
    float alpha = mix(holoAlpha, flirAlpha, uThermalMode);

    if (uGlitch > 0.001) {
      alpha += uGlitch * 0.16 * abs(sin(vWorldPos.y * 240.0 + uTime * 40.0));
    }
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.72));
  }
`;

/** Opaque hardware depth-buffered FLIR / CFD thermography vertex shader (zero additive washout!) */
export const THERMAL_SOLID_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uGlitch;
  uniform float uPartAxialOffset;
  uniform vec3 uTurbineOrigin;
  uniform vec3 uTurbineAxis;
  uniform vec3 uTurbineUp;
  uniform vec3 uTurbineRight;
  uniform float uTurbineScale;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vEngineLocal;

  void main() {
    vec3 pos = position;
    if (uGlitch > 0.001) {
      pos.x += sin(position.y * 120.0 + uTime * 48.0) * uGlitch * 0.003;
    }
    vec4 wp = modelMatrix * vec4(pos, 1.0);
    #ifdef USE_INSTANCING
      wp = modelMatrix * instanceMatrix * vec4(pos, 1.0);
    #endif
    vWorldPos = wp.xyz;

    // Project back into unexploded engine-local coordinates so Exploded View keeps exact component temperatures!
    vec3 rel = (wp.xyz - uTurbineOrigin) / max(0.001, uTurbineScale);
    float ex = dot(rel, uTurbineAxis) - uPartAxialOffset;
    float ey = dot(rel, uTurbineUp);
    float ez = dot(rel, uTurbineRight);
    vEngineLocal = vec3(ex, ey, ez);

    vec3 n = normal;
    #ifdef USE_INSTANCING
      n = mat3(instanceMatrix) * n;
    #endif
    vWorldNormal = normalize(mat3(modelMatrix) * n);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

/** High-precision opaque scientific FLIR / FEA Brayton-cycle thermography shader with anti-aliased contours */
export const THERMAL_SOLID_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uDrift;
  uniform float uHeat;
  uniform float uThrottle;
  uniform float uAnomaly;
  uniform float uIsCasing;
  uniform float uIsBlade;
  uniform float uDim;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vEngineLocal;

  // Calibrated high-contrast scientific FLIR Ironbow / Turbo ramp (rich reds & oranges, NEVER pale washed-out cream)
  vec3 flirScientificRamp(float t) {
    vec3 c0 = vec3(0.05, 0.04, 0.28); // ~15 C   cold ambient deep indigo
    vec3 c1 = vec3(0.07, 0.25, 0.80); // ~60 C   intake cobalt blue
    vec3 c2 = vec3(0.00, 0.60, 0.86); // ~170 C  LP booster cerulean cyan
    vec3 c3 = vec3(0.06, 0.72, 0.40); // ~330 C  mid HP compressor emerald
    vec3 c4 = vec3(0.92, 0.72, 0.04); // ~560 C  late HP compressor gold-yellow
    vec3 c5 = vec3(0.94, 0.26, 0.02); // ~880 C  HP/LP turbine fiery vermilion orange-red
    vec3 c6 = vec3(0.76, 0.08, 0.04); // ~1120 C hot liner crimson-red / deep orange
    vec3 c7 = vec3(1.00, 0.56, 0.06); // ~1380 C burner core blazing amber-orange
    vec3 c8 = vec3(1.00, 0.92, 0.64); // ~1650 C tightly localized peak flame / fault core
    if (t < 0.14) return mix(c0, c1, t / 0.14);
    if (t < 0.28) return mix(c1, c2, (t - 0.14) / 0.14);
    if (t < 0.44) return mix(c2, c3, (t - 0.28) / 0.16);
    if (t < 0.58) return mix(c3, c4, (t - 0.44) / 0.14);
    if (t < 0.71) return mix(c4, c5, (t - 0.58) / 0.13);
    if (t < 0.82) return mix(c5, c6, (t - 0.71) / 0.11);
    if (t < 0.92) return mix(c6, c7, (t - 0.82) / 0.10);
    return mix(c7, c8, (t - 0.92) / 0.08);
  }

  float computeBraytonTemp(vec3 p) {
    float x = p.x;
    float r = length(p.yz);
    float theta = atan(p.z, p.y); // matches right-handed rotateX(a) phase

    // 1. Ambient intake & spinner stagnation warming (stays deep indigo/cobalt)
    float intakeBase = 0.04 + uThrottle * 0.045;
    float spinnerHub = smoothstep(0.034, 0.008, r) * (1.0 - smoothstep(-0.08, -0.02, x)) * 0.06;

    // 2. LP Booster & Bypass OGV channel vs 6-stage HP Axial Compressor (strong live RPM swing!)
    float lpBoost = smoothstep(-0.072, -0.032, x) * (0.08 + uThrottle * 0.12);
    float hpComp = smoothstep(-0.034, 0.022, x) * (0.18 + uThrottle * 0.22);
    float stageSteps = sin((x + 0.034) * 520.0) * 0.028 *
      smoothstep(-0.042, -0.026, x) * (1.0 - smoothstep(0.015, 0.028, x));

    // 3. 12-Burner Annular Combustor peak tightly localized inside swirl-cup zone (strong live Heat swing!)
    float burnerLobes = 0.5 + 0.5 * cos(theta * 12.0 + 0.18);
    float combWindow = exp(-pow((x - 0.043) / 0.019, 2.0));
    float combCore = combWindow * (0.16 + uHeat * 0.36) * (0.78 + burnerLobes * 0.26);

    // Radial core-to-bypass thermal gradient (hot inner core, cool bypass outer duct)
    float radialCore = exp(-pow(max(0.0, r - 0.024) / 0.028, 1.55));
    float bypassCoolMask = smoothstep(0.045, 0.073, r) * (1.0 - smoothstep(0.022, 0.088, x));

    // 4. HP/LP Turbine expansion cooling & distinct cooler chevron petals
    float turbineZone = smoothstep(0.052, 0.072, x) * (1.0 - smoothstep(0.105, 0.148, x) * 0.52);
    float exhCooling = smoothstep(0.092, 0.158, x) * smoothstep(0.018, 0.048, r) * 0.28;
    float nozzleTail = smoothstep(0.108, 0.162, x) * (1.0 - smoothstep(0.014, 0.034, r)) * 0.10;

    float temp = intakeBase + spinnerHub + (lpBoost + hpComp + stageSteps) * (0.42 + 0.58 * radialCore);
    temp += combCore * (0.38 + 0.62 * exp(-pow(max(0.0, r - 0.033) / 0.022, 2.0)));
    temp += turbineZone * (0.08 + uHeat * 0.10) * (0.50 + 0.50 * radialCore) + nozzleTail;
    temp -= exhCooling;
    temp *= (1.0 - bypassCoolMask * 0.62);

    // Cap non-combustor exhaust & chevron temperatures so only peak burner lobes reach white-gold
    float nonCombCap = mix(0.76, 1.0, exp(-pow((x - 0.043) / 0.024, 2.0)));
    temp = min(temp, nonCombCap + uAnomaly * 0.25);

    // 5. Outer acoustic nacelle shroud, top pylon & lower finned accessory gearbox thermal barrier
    if (uIsCasing > 0.5) {
      float combustorSoak = exp(-pow((x - 0.046) / 0.032, 2.0)) * 0.36 * (0.7 + uHeat * 0.4);
      float exhaustSoak = smoothstep(0.068, 0.108, x) * 0.38;
      float casingWall = smoothstep(0.047, 0.070, r);
      float gearboxCool = smoothstep(-0.058, -0.072, p.y) * 0.58;
      float pylonCool = smoothstep(0.072, 0.084, p.y) * 0.66;
      float externalFactor = mix(1.0, 0.22 + combustorSoak + exhaustSoak, casingWall);
      temp = temp * externalFactor * (1.0 - gearboxCool * 0.55) * (1.0 - pylonCool * 0.5);
    }

    // 6. Subtle blade-tip aerodynamic friction warmth on rotor edges
    if (uIsBlade > 0.5) {
      temp += smoothstep(0.046, 0.072, r) * (0.035 + uThrottle * 0.035) * (1.0 - smoothstep(-0.01, 0.05, x) * 0.65);
    }

    // 7. Localized pulsing white-hot Anomaly fault around Burner Can #1 (matches red anomaly marker)
    if (uAnomaly > 0.01) {
      vec3 faultPos = vec3(0.042, 0.039 * cos(0.42), 0.039 * sin(0.42));
      float dFault = length(p - faultPos);
      float pulse = 0.78 + 0.22 * sin(uTime * uDrift * 14.0);
      temp += exp(-dFault * 36.0) * 0.55 * uAnomaly * pulse;
    }

    return clamp(temp, 0.02, 1.0);
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(cameraPosition - vWorldPos);

    float temp = computeBraytonTemp(vEngineLocal);
    vec3 thermalCol = flirScientificRamp(temp);

    // Dual-light engineering Lambert shading keeping every blade, bolt & rib razor-sharp
    vec3 L1 = normalize(vec3(0.35, 0.72, 0.58));
    vec3 L2 = normalize(vec3(-0.58, 0.30, 0.65));
    float diff1 = max(dot(N, L1), 0.0);
    float diff2 = max(dot(N, L2), 0.0);
    float ndv = abs(dot(N, V));
    float rim = pow(1.0 - clamp(ndv, 0.0, 1.0), 3.0);

    // Subtle specular glint (never bleaches hot orange/red regions into pale cream!)
    vec3 H = normalize(L1 + V);
    float spec = pow(max(dot(N, H), 0.0), 32.0) * 0.09 * (1.0 - smoothstep(0.55, 0.9, temp) * 0.65);

    float shade = 0.44 + diff1 * 0.44 + diff2 * 0.24;
    vec3 col = thermalCol * shade + vec3(0.95, 0.97, 1.0) * spec;

    // Crisp extension-free FLIR isothermal contour lines (dark contrast lines in hot zones so zero white washout!)
    float isoCoord = temp * 10.0;
    float dIso = abs(fract(isoCoord - 0.5) - 0.5);
    float isoLine = (1.0 - smoothstep(0.0, 0.048, dIso)) * 0.34;
    vec3 contourCol = mix(thermalCol * 1.35 + vec3(0.10, 0.14, 0.22), vec3(0.06, 0.04, 0.08), smoothstep(0.45, 0.75, temp));
    col = mix(col, contourCol, isoLine);

    // Temperature-tinted edge rim highlight (boosts silhouette separation without white halo)
    col += thermalCol * 0.38 * rim;

    // Apply soft dimming when tracking is lost
    col *= uDim;

    gl_FragColor = vec4(col, 1.0);
  }
`;

/** Saturated glowing amber-orange internal combustion flame loops — reacts to Thermal slider! */
export const COMBUSTOR_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const COMBUSTOR_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uDrift;
  uniform float uIntensity;
  uniform float uHeat;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      p = p * 2.07 + vec2(13.1, 7.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndv = abs(dot(N, V));
    // Soft feathered silhouette so flames dissolve organically with ZERO hard tube edges
    float edgeSoft = pow(clamp(ndv, 0.0, 1.0), 1.65);

    // vUv.y along flame cone: 1.0 at swirl-cup tip (root) -> 0.0 at downstream turbine exit
    float axial = clamp(1.0 - vUv.y, 0.0, 1.0);
    float speed = 2.6 + uHeat * 4.4;

    // Multi-octave advected value noise flowing downstream from swirl cup to NGVs
    vec2 flowUv = vec2(vUv.x * 6.0, axial * 4.2 - uTime * uDrift * speed);
    float n1 = fbm(flowUv);
    float n2 = fbm(flowUv * 1.9 + vec2(n1 * 1.4, -uTime * uDrift * speed * 0.65));
    float turb = clamp(n1 * 0.58 + n2 * 0.42, 0.0, 1.0);

    // Realistic kerosene-air jet combustion envelope: fast ramp at swirl cup, silky fade into NGVs
    float env = smoothstep(0.0, 0.16, axial) * (1.0 - smoothstep(0.55, 1.0, axial));
    float flicker = 0.90 + 0.10 * sin(uTime * uDrift * 13.0 + vUv.x * 12.5);

    // Authentic stoichiometric blackbody color ramp:
    // blue-white fuel-air ignition root -> incandescent white-gold core -> molten orange-amber body -> deep soot-crimson tail
    vec3 ignBlue = vec3(0.42, 0.72, 1.00);
    vec3 whiteCore = vec3(1.00, 0.95, 0.78);
    vec3 amber = vec3(1.00, 0.56, 0.10);
    vec3 moltenOrange = vec3(0.95, 0.28, 0.02);
    vec3 deepEmber = vec3(0.45, 0.07, 0.01);

    vec3 col = mix(deepEmber, moltenOrange, smoothstep(0.12, 0.68, turb + uHeat * 0.18));
    col = mix(col, amber, smoothstep(0.35, 0.85, edgeSoft * 0.75 + turb * 0.45) * (0.55 + uHeat * 0.45));
    col = mix(col, whiteCore, smoothstep(0.02, 0.34, 1.0 - axial) * edgeSoft * (0.45 + 0.5 * uHeat));
    // Crisp subtle blue-violet primary zone flash right at swirl-cup atomizer exit
    float primaryZone = smoothstep(0.24, 0.0, axial) * smoothstep(0.0, 0.06, axial);
    col = mix(col, ignBlue, primaryZone * 0.48);

    float alpha = env * edgeSoft * (0.42 + turb * 0.78) * flicker * uIntensity * 0.82;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.82));
  }
`;

/** Restrained feathery volumetric beam rising from the dark metal pedestal pad */
export const BEAM_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  void main() {
    vUv = uv;
    vNormalView = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const BEAM_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uStrength;
  uniform float uDrift;
  uniform vec3 uColor;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  void main() {
    float edgeFade = pow(abs(dot(normalize(vNormalView), normalize(vViewPos))), 1.7);
    float vFade = pow(1.0 - vUv.y, 1.55) * smoothstep(0.0, 0.07, vUv.y);
    float rays = 0.68 + 0.32 * sin(vUv.x * 62.8318 + uTime * uDrift * 0.28);
    float alpha = edgeFade * vFade * rays * uStrength * 0.25;
    gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.34));
  }
`;

/** Razor-sharp concentric glowing cyan LED rings with deep dark metallic gaps */
export const APERTURE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const APERTURE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uGlow;
  uniform float uDrift;
  uniform vec3 uCyan;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;

    float ang = atan(p.y, p.x);
    float centerDot = exp(-r * r * 30.0) * 1.25;
    float r1 = smoothstep(0.017, 0.0, abs(r - 0.26));
    float r2 = smoothstep(0.013, 0.0, abs(r - 0.44));
    float r3 = smoothstep(0.016, 0.0, abs(r - 0.66));
    float r4 = smoothstep(0.022, 0.0, abs(r - 0.88));

    float spin = uTime * uDrift * 0.35;
    float segA = step(0.24, sin(ang * 12.0 + spin)) * smoothstep(0.042, 0.0, abs(r - 0.56));
    float segB = step(0.42, sin(ang * 24.0 - spin * 1.35)) * smoothstep(0.026, 0.0, abs(r - 0.77));
    float ticks = smoothstep(0.955, 1.0, abs(sin(ang * 18.0))) * step(0.30, r) * step(r, 0.85) * 0.36;

    float intensity = (centerDot + r1 * 0.9 + r2 * 0.68 + r3 * 0.92 + r4 * 1.05 + segA * 0.54 + segB * 0.42 + ticks) * uGlow;
    vec3 col = mix(uCyan, vec3(0.80, 0.99, 1.0), clamp(centerDot * 0.65, 0.0, 1.0));
    gl_FragColor = vec4(col, clamp(intensity * 0.88, 0.0, 0.96));
  }
`;

/** Realistic volumetric jet exhaust plume with standing Mach shock diamonds & shear-layer heat turbulence */
export const EXHAUST_PLUME_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;
  void main() {
    vUv = uv;
    vLocalPos = position;
    vNormalView = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const EXHAUST_PLUME_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uDrift;
  uniform float uThrottle;
  uniform float uHeat;
  uniform float uThermalMode;
  uniform float uHoloPlume;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;

  void main() {
    // rotateZ(+PI/2) puts vUv.y = 1.0 at front nozzle lip (-X) and 0.0 at aft tip (+X), so flip:
    float t = 1.0 - clamp(vUv.y, 0.0, 1.0);
    float coreAlign = pow(abs(dot(normalize(vNormalView), normalize(vViewPos))), 1.45);

    // High-speed axial flow & shear turbulence
    float flow = uTime * uDrift * (10.0 + uThrottle * 15.0);
    float turb = sin(t * 28.0 - flow + sin(vUv.x * 18.85) * 1.4) * 0.5 + 0.5;
    float shimmer = cos(t * 56.0 - flow * 1.65 + vUv.x * 37.7) * 0.5 + 0.5;

    // Standing Mach shock diamond wave nodes shaped smoothly into crisp supersonic cones
    float axialWave = sin((t * 17.5 - uTime * uDrift * 1.4) * 3.14159 * 0.5);
    float diamondShape = pow(max(0.0, axialWave), 5.0) * pow(coreAlign, 2.2);
    float shockMask = smoothstep(0.02, 0.14, t) * (1.0 - smoothstep(0.30, 0.78, t));
    float diamonds = diamondShape * shockMask * (0.24 + uThrottle * 0.88);

    // Smooth entry right inside chevrons & long feathered aerodynamic dissipation aft
    float axialEnv = smoothstep(0.0, 0.07, t) * pow(1.0 - t, 1.65);
    float noiseMod = 0.74 + turb * 0.18 + shimmer * 0.14;

    // Authentic jet kerosene/afterburner thermal gradient: white-gold -> blue-cyan shock -> amber heat tail
    vec3 whiteCore = vec3(1.00, 0.96, 0.84);
    vec3 shockBlue = vec3(0.42, 0.82, 1.00);
    vec3 jetOrange = vec3(1.00, 0.42, 0.06);
    vec3 deepHeat = vec3(0.40, 0.12, 0.03);

    vec3 baseCol = mix(jetOrange, deepHeat, smoothstep(0.18, 0.88, t));
    baseCol = mix(baseCol, shockBlue, diamonds * 0.62 * smoothstep(0.45, 1.0, uThrottle));
    baseCol = mix(baseCol, whiteCore, (1.0 - smoothstep(0.0, 0.28, t)) * coreAlign * (0.45 + uHeat * 0.50) + diamonds * 0.55);

    // In Hologram mode, keep the exhaust cone crisp electric cyan-amber plasma so it never washes out cyan chevrons!
    vec3 holoPlumeCol = mix(vec3(0.08, 0.78, 1.0), vec3(1.0, 0.52, 0.12), smoothstep(0.02, 0.42, uHeat) * 0.72);
    holoPlumeCol = mix(holoPlumeCol, vec3(0.04, 0.32, 0.62), smoothstep(0.35, 0.95, t));
    holoPlumeCol += vec3(0.62, 0.96, 1.0) * diamonds * 0.55;
    baseCol = mix(baseCol, holoPlumeCol, uHoloPlume);

    // In Thermal FLIR mode, swap to rich translucent infrared crimson-orange wake so tailcone & chevrons NEVER bleach white!
    vec3 irCore = vec3(1.00, 0.46, 0.06);
    vec3 irMid = vec3(0.84, 0.14, 0.04);
    vec3 irTail = vec3(0.28, 0.05, 0.16);
    vec3 irCol = mix(irCore, irMid, smoothstep(0.05, 0.48, t));
    irCol = mix(irCol, irTail, smoothstep(0.42, 0.95, t));
    irCol += vec3(1.0, 0.72, 0.16) * diamonds * 0.45;
    baseCol = mix(baseCol, irCol, uThermalMode);

    float modeScale = mix(1.0, 0.54, uHoloPlume);
    modeScale = mix(modeScale, 0.50, uThermalMode);
    float strength = (0.16 + uThrottle * 0.54 + uHeat * 0.24) * modeScale;
    float alpha = (axialEnv * coreAlign * noiseMod + diamonds * 0.36) * strength;
    float maxAlpha = mix(mix(0.82, 0.44, uHoloPlume), 0.42, uThermalMode);
    gl_FragColor = vec4(baseCol, clamp(alpha, 0.0, maxAlpha));
  }
`;
