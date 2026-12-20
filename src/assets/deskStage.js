import * as THREE from 'three';

/**
 * Generates a realistic matte walnut desk texture procedurally so the studio preview
 * stays lightweight with zero external image downloads.
 */
function createWoodDeskTexture() {
  const width = 1024;
  const height = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Rich matte dark walnut base.
  const baseGrad = ctx.createLinearGradient(0, 0, width, height);
  baseGrad.addColorStop(0, '#3a2b20');
  baseGrad.addColorStop(0.5, '#2f2218');
  baseGrad.addColorStop(1, '#3d2c20');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle plank divisions.
  const plankCount = 6;
  const plankH = height / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const y0 = p * plankH;
    const shade = (p % 2 === 0 ? 1 : -1) * 6;
    ctx.fillStyle = `rgba(${100 + shade}, ${72 + shade}, ${50 + shade}, 0.14)`;
    ctx.fillRect(0, y0, width, plankH);

    // Fine wood grain lines.
    for (let i = 0; i < 65; i++) {
      const gy = y0 + Math.random() * plankH;
      const alpha = 0.03 + Math.random() * 0.06;
      ctx.strokeStyle = Math.random() > 0.35 ? `rgba(18, 12, 8, ${alpha})` : `rgba(140, 104, 72, ${alpha * 0.7})`;
      ctx.lineWidth = 0.8 + Math.random() * 1.8;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      const wave = (Math.random() - 0.5) * 6;
      const freq = 0.004 + Math.random() * 0.006;
      for (let x = 32; x <= width; x += 32) {
        ctx.lineTo(x, gy + Math.sin(x * freq + p * 2.1 + i) * wave);
      }
      ctx.stroke();
    }

    // Plank seam line.
    ctx.fillStyle = 'rgba(10, 7, 5, 0.38)';
    ctx.fillRect(0, y0, width, 2);
  }

  // Subtle matte roughness grain.
  for (let i = 0; i < 1600; i++) {
    const nx = Math.random() * width;
    const ny = Math.random() * height;
    ctx.fillStyle = `rgba(255,245,230,${Math.random() * 0.025})`;
    ctx.fillRect(nx, ny, 2, 1);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  return texture;
}

/**
 * Generates a subtle desk mat surface with a 28 cm technical portal alignment grid.
 */
function createDeskMatTexture() {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Deep slate felt desk mat.
  ctx.fillStyle = '#151922';
  ctx.fillRect(0, 0, size, size);

  // Subtle woven noise.
  for (let i = 0; i < 3500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    ctx.fillStyle = `rgba(148,163,184,${Math.random() * 0.035})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Outer stitched border.
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
  ctx.lineWidth = 4;
  ctx.strokeRect(22, 22, size - 44, size - 44);

  // Fine engineering grid.
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
  ctx.lineWidth = 1;
  const step = 64;
  for (let p = step; p < size; p += step) {
    ctx.beginPath();
    ctx.moveTo(p, 24);
    ctx.lineTo(p, size - 24);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(24, p);
    ctx.lineTo(size - 24, p);
    ctx.stroke();
  }

  // Center calibration crosshairs & 28cm scale ring label.
  const cx = size / 2;
  const cy = size / 2;
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 290, 0, Math.PI * 2);
  ctx.stroke();

  ctx.setLineDash([8, 10]);
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.16)';
  ctx.beginPath();
  ctx.arc(cx, cy, 330, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
  ctx.font = '600 18px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PORTAL TARGET ZONE · Ø 28 CM', cx, size - 48);
  ctx.fillText('REAL-WORLD SCALE 1:1', cx, 58);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the studio desk stage shown in non-AR preview mode.
 * Hidden seamlessly when live WebXR camera passthrough starts.
 */
export function createDeskStage() {
  const group = new THREE.Group();
  group.name = 'studio-desk-stage';

  const woodTex = createWoodDeskTexture();
  const deskGeo = new THREE.BoxGeometry(2.6, 0.045, 1.5);
  const deskMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    roughness: 0.78,
    metalness: 0.04
  });
  const desk = new THREE.Mesh(deskGeo, deskMat);
  desk.position.set(0, -0.0235, 0);
  desk.receiveShadow = true;
  group.add(desk);

  // Subtle technical desk mat flush with y = 0.0005.
  const matTex = createDeskMatTexture();
  const matGeo = new THREE.BoxGeometry(0.68, 0.002, 0.52);
  const matMaterial = new THREE.MeshStandardMaterial({
    map: matTex,
    roughness: 0.92,
    metalness: 0.05
  });
  const deskMatMesh = new THREE.Mesh(matGeo, matMaterial);
  deskMatMesh.position.set(0, -0.0002, 0);
  deskMatMesh.receiveShadow = true;
  group.add(deskMatMesh);

  // Studio subtle floor halo underneath desk silhouette for grounded depth.
  const backdropGeo = new THREE.SphereGeometry(6.5, 32, 24);
  const backdropMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color('#090d16') },
      uMidColor: { value: new THREE.Color('#10192b') },
      uBottomColor: { value: new THREE.Color('#070a12') }
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocal;
      void main() {
        vLocal = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uBottomColor;
      varying vec3 vLocal;
      void main() {
        float h = vLocal.y;
        vec3 col = h > 0.0 ? mix(uMidColor, uTopColor, smoothstep(0.0, 0.7, h))
                           : mix(uMidColor, uBottomColor, smoothstep(0.0, -0.6, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  const backdrop = new THREE.Mesh(backdropGeo, backdropMat);
  group.add(backdrop);

  return group;
}
