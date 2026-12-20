import * as THREE from 'three';

/**
 * Restrained Fresnel + scanline hologram shader with world-space portal clip plane.
 * Keeps lower geometry cleanly hidden beneath the desk aperture during emergence
 * and adapts gently to WebXR light estimation.
 */
export function createHologramMaterial({
  color = '#22d3ee',
  rimColor = '#a5f3fc',
  opacity = 0.72,
  fresnelPower = 2.4,
  scanlineDensity = 120.0,
  scanlineStrength = 0.24,
  side = THREE.FrontSide,
  doubleSided = false
} = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(color) },
      uRimColor: { value: new THREE.Color(rimColor) },
      uLightTint: { value: new THREE.Color('#ffffff') },
      uLightIntensity: { value: 1.0 },
      uOpacity: { value: opacity },
      uReveal: { value: 1.0 },
      uRevealMaxY: { value: 0.42 },
      uClipY: { value: 0.0 },
      uDimFactor: { value: 1.0 },
      uFresnelPower: { value: fresnelPower },
      uScanlineDensity: { value: scanlineDensity },
      uScanlineStrength: { value: scanlineStrength },
      uPulseBoost: { value: 0.0 }
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPosition.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform vec3 uRimColor;
      uniform vec3 uLightTint;
      uniform float uLightIntensity;
      uniform float uOpacity;
      uniform float uReveal;
      uniform float uRevealMaxY;
      uniform float uClipY;
      uniform float uDimFactor;
      uniform float uFresnelPower;
      uniform float uScanlineDensity;
      uniform float uScanlineStrength;
      uniform float uPulseBoost;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        // Hard portal aperture mask at desk surface (y = uClipY).
        if (vWorldPos.y < uClipY) discard;

        // Bottom-to-top holographic materialization sweep.
        float revealY = mix(uClipY - 0.02, uRevealMaxY, uReveal);
        if (vWorldPos.y > revealY + 0.025) discard;

        float revealEdge = 1.0 - smoothstep(revealY - 0.018, revealY + 0.012, vWorldPos.y);
        float leadingBand = smoothstep(revealY - 0.028, revealY - 0.002, vWorldPos.y)
                          * (1.0 - smoothstep(revealY - 0.002, revealY + 0.02, vWorldPos.y));

        // Glowing cut band right where the hologram exits the desk portal rim.
        float portalSlice = exp(-max(0.0, vWorldPos.y - uClipY) * 85.0) * 0.85;

        vec3 n = normalize(vWorldNormal);
        if (!gl_FrontFacing) n = -n;
        float ndotv = clamp(abs(dot(n, normalize(vViewDir))), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, uFresnelPower);

        // Subtle animated horizontal scanlines + slow sweeping telemetry band.
        float scan = 0.5 + 0.5 * sin(vWorldPos.y * uScanlineDensity - uTime * 3.2);
        float scanMod = mix(1.0 - uScanlineStrength, 1.0, scan);

        float sweep = exp(-pow(fract((vWorldPos.y - uTime * 0.12) * 2.2) - 0.5, 2.0) * 48.0) * 0.35;

        // Blend base hologram tint with light estimation subtly so daylight desks stay crisp.
        vec3 adaptedLight = mix(vec3(1.0), clamp(uLightTint, 0.72, 1.3), 0.38);
        float intensityBoost = clamp(0.82 + uLightIntensity * 0.22, 0.78, 1.25);

        vec3 baseCol = uColor * adaptedLight * (0.45 + fresnel * 1.15 + uPulseBoost * 0.35);
        vec3 rimCol = uRimColor * (fresnel * 1.25 + leadingBand * 2.1 + portalSlice * 1.3 + sweep);
        vec3 finalColor = (baseCol + rimCol) * scanMod * intensityBoost;

        float alpha = (uOpacity * (0.28 + fresnel * 0.72) + leadingBand * 0.65 + portalSlice * 0.35)
                    * revealEdge * uDimFactor;
        alpha = clamp(alpha, 0.0, 0.94);

        gl_FragColor = vec4(finalColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: doubleSided ? THREE.DoubleSide : side
  });
}

/**
 * Volumetric portal light cone shader emerging from the desk emitter ring.
 */
export function createLightConeMaterial(color = '#22d3ee') {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: 0.0 },
      uClipY: { value: 0.0 }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uClipY;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying vec3 vViewDir;

      void main() {
        if (vWorldPos.y < uClipY) discard;

        // Vertical falloff: strongest near emitter ring, fades softly upward.
        float heightFade = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.65);
        // Edge softness so cone never looks like a hard geometric shell.
        float edgeFade = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.85);
        // Vertical rising energy streaks.
        float streak = 0.65 + 0.35 * sin(vUv.x * 37.699 + uTime * 0.6) * sin(vUv.y * 16.0 - uTime * 4.5);

        float alpha = heightFade * edgeFade * streak * uOpacity;
        gl_FragColor = vec4(uColor * (0.9 + heightFade * 0.4), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });
}

/**
 * Soft grounding radial glow/shadow texture drawn once onto a canvas.
 */
export function createRadialGlowTexture(innerRgba = 'rgba(34,211,238,0.65)', midRgba = 'rgba(14,165,233,0.18)') {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, innerRgba);
  grad.addColorStop(0.45, midRgba);
  grad.addColorStop(0.75, 'rgba(0,0,0,0.06)');
  grad.addColorStop(1.0, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
