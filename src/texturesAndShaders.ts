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

  drCtx.fillStyle = '#c4c4c4';
  drCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y++) {
    const rv = 172 + Math.floor((rand() - 0.5) * 28);
    drCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    drCtx.fillRect(0, y, 512, 1);
  }
  const rPool = drCtx.createRadialGradient(256, 256, 24, 256, 256, 155);
  rPool.addColorStop(0.0, 'rgba(110, 110, 110, 0.52)');
  rPool.addColorStop(1.0, 'rgba(196, 196, 196, 0)');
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
    // Travelling holographic LiDAR sweep plane racing front-to-back along engine axis
    float sweepPos = mix(-0.16, 0.18, fract(uTime * uDrift * 0.28));
    float sweep = exp(-pow((x - sweepPos) * 38.0, 2.0)) * 0.60;

    // --- Standard Hologram Mode ---
    vec3 holoCol = mix(uColorCore, uColorEdge, fresnel) + vec3(0.45, 0.96, 1.0) * sweep * 0.72;
    float holoAlpha = mix(0.055, 0.78, fresnel) * scan * microScan * uOpacity + sweep * 0.22 * uOpacity;

    // --- Real-Time FLIR / CFD Thermographic Physics Mode ---
    // Physically meaningful axial temperature T(x):
    // rises across LP/HP compressor -> peaks in combustor (x ~ 0.042) -> cools slightly through HPT/LPT expansion
    float compHeat = smoothstep(-0.13, 0.025, x) * (0.48 + uThrottle * 0.24);
    float combPeak = exp(-pow((x - 0.042) / 0.040, 2.0)) * (0.48 + uHeat * 0.44);
    float exhTail = smoothstep(0.02, 0.075, x) * (0.34 + uHeat * 0.30) * (1.0 - smoothstep(0.10, 0.20, x) * 0.32);
    float radialCore = exp(-rad * 16.0) * 0.14;
    float tempNorm = clamp(compHeat * 0.62 + combPeak + exhTail * 0.52 + radialCore, 0.0, 1.0);

    vec3 flirCol = thermalRamp(tempNorm);
    // Crisp FLIR isothermal contour bands marking every ~10% temperature step
    float isoBand = smoothstep(0.93, 0.985, abs(sin(tempNorm * 31.4159))) * 0.22;
    flirCol += vec3(0.95, 0.98, 1.0) * isoBand * 0.65;
    // Lower additive opacity slightly so overlapping turbine shells retain saturated FLIR color instead of clipping white
    float flirAlpha = mix(0.07, 0.52, fresnel * 0.72 + 0.28 * tempNorm) * (0.88 + isoBand * 0.35) * uOpacity;

    vec3 col = mix(holoCol, flirCol, uThermalMode);
    float alpha = mix(holoAlpha, flirAlpha, uThermalMode);

    if (uGlitch > 0.001) {
      alpha += uGlitch * 0.16 * abs(sin(vWorldPos.y * 240.0 + uTime * 40.0));
    }
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.72));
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

    // Smooth continuous feathered aerodynamic plume (zero hollow O-ring slices!)
    float axialEnv = smoothstep(0.0, 0.06, t) * pow(1.0 - t, 1.55);
    float noiseMod = 0.72 + turb * 0.20 + shimmer * 0.14;
    float coreBeam = pow(coreAlign, 2.6) * (1.0 - smoothstep(0.05, 0.65, t));

    // Authentic jet kerosene/afterburner thermal gradient: white-gold core -> amber shear -> deep heat tail
    vec3 whiteCore = vec3(1.00, 0.96, 0.85);
    vec3 jetOrange = vec3(1.00, 0.44, 0.07);
    vec3 deepHeat = vec3(0.42, 0.12, 0.03);

    vec3 baseCol = mix(jetOrange, deepHeat, smoothstep(0.16, 0.86, t));
    baseCol = mix(baseCol, whiteCore, coreBeam * (0.48 + uHeat * 0.48));

    float strength = (0.10 + uThrottle * 0.48 + uHeat * 0.24) * smoothstep(0.05, 0.35, uThrottle);
    float alpha = (axialEnv * coreAlign * noiseMod + coreBeam * 0.18) * strength;
    gl_FragColor = vec4(baseCol, clamp(alpha, 0.0, 0.78));
  }
`;

/** Soft solid volumetric Mach shock-diamond bicone nodes centered on the supersonic exhaust axis */
export const MACH_DIAMOND_VERT = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  void main() {
    vLocalPos = position;
    vNormalView = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const MACH_DIAMOND_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uDrift;
  uniform float uThrottle;
  uniform float uHeat;
  uniform float uFade;
  varying vec3 vLocalPos;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  void main() {
    // Center-heavy Gaussian fade so nodes read as glowing plasma diamonds, never hard solid cones or hollow rings!
    float ndv = abs(dot(normalize(vNormalView), normalize(vViewPos)));
    float softCore = pow(clamp(ndv, 0.0, 1.0), 2.1);
    float flicker = 0.90 + 0.10 * sin(uTime * uDrift * 22.0 + vLocalPos.x * 95.0);
    vec3 shockBlue = vec3(0.45, 0.85, 1.00);
    vec3 whiteCore = vec3(1.00, 0.97, 0.86);
    vec3 amberEdge = vec3(1.00, 0.56, 0.14);
    vec3 col = mix(amberEdge, mix(shockBlue, whiteCore, softCore * 0.85), clamp(uThrottle * 0.9, 0.0, 1.0));
    float vis = smoothstep(0.42, 0.88, uThrottle) * (0.28 + uHeat * 0.55) * uFade;
    gl_FragColor = vec4(col, clamp(softCore * vis * flicker, 0.0, 0.72));
  }
`;

