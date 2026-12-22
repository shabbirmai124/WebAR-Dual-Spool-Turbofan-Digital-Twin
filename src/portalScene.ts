import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CONFIG, type CardId, type VisualMode } from './config.ts';
import {
  APERTURE_FRAG,
  APERTURE_VERT,
  BEAM_FRAG,
  BEAM_VERT,
  COMBUSTOR_FRAG,
  COMBUSTOR_VERT,
  EXHAUST_PLUME_FRAG,
  EXHAUST_PLUME_VERT,
  HOLO_SHELL_FRAG,
  HOLO_SHELL_VERT,
  MACH_DIAMOND_FRAG,
  MACH_DIAMOND_VERT,
  createProceduralTextureSet,
  type ProceduralTextureSet,
} from './texturesAndShaders.ts';

export type VisualLayerMode = 'holo' | 'hybrid' | 'thermal';

// Pre-allocated scratch math helpers (zero per-frame heap allocations)
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _invQ = new THREE.Quaternion();
const _tmpQ = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _vec3 = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _box3 = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();

/**
 * Shared S-sweep centerline curve matching iconic wide-chord GEnx / GE90 composite fan blades.
 * Returns { sweepZ, sweepX, chord, pitchRad } for normalized span t in [0..1].
 */
function sampleWideChordBlade(
  t: number,
  chordRoot: number,
  chordTip: number,
  twistDir: number,
  sweepScale = 1.0,
): { sweepZ: number; sweepX: number; chord: number; pitchRad: number } {
  // Dramatic double-curved S-sweep in rotation plane (Z): forward root -> aft belly -> forward swept tip
  const sweepZ =
    (Math.sin(t * Math.PI * 1.95) * -0.0115 + Math.pow(t, 2.2) * 0.0085 - Math.sin(t * Math.PI) * 0.003) *
    sweepScale;
  // Subtle axial bow (X) matching real wide-chord bowed fan blades
  const sweepX = (Math.sin(t * Math.PI * 1.35) * 0.0055 - t * 0.002) * sweepScale;
  // Wide-chord belly peaking around 70% span before graceful tip taper
  const chordEnv = 1.0 + Math.sin(t * Math.PI) * 0.42 - Math.pow(t, 3.0) * 0.14;
  const chord = THREE.MathUtils.lerp(chordRoot, chordTip, t) * chordEnv;
  // True aerodynamic twist: steep 56° pitch at root smoothly opening to 18° at tip
  const pitchRad = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(56, 18, t)) * twistDir;
  return { sweepZ, sweepX, chord, pitchRad };
}

/**
 * Generates a high-detail 3D lofted wide-chord S-swept composite turbofan blade
 * with genuine cambered airfoil cross-section, rounded leading edge, and crisp trailing edge.
 * Oriented radially along +Y so instancing around the X axis builds a real GE90/GEnx fan.
 */
function createWideChordSweptBlade(
  innerR: number,
  outerR: number,
  chordRoot: number,
  chordTip: number,
  twistDir: number,
  sweepScale = 1.0,
  maxThick = 0.0026,
): THREE.BufferGeometry {
  const radSegs = 16;
  const profileSegs = 12; // closed airfoil loop
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let ir = 0; ir <= radSegs; ir++) {
    const t = ir / radSegs;
    const r = THREE.MathUtils.lerp(innerR, outerR, t);
    const { sweepZ, sweepX, chord, pitchRad } = sampleWideChordBlade(
      t,
      chordRoot,
      chordTip,
      twistDir,
      sweepScale,
    );
    const c = Math.cos(pitchRad);
    const s = Math.sin(pitchRad);
    // Blade tapers thinner toward supersonic tip
    const thick = maxThick * THREE.MathUtils.lerp(1.25, 0.42, t);
    // Camber deepest at root/mid-span
    const camber = chord * THREE.MathUtils.lerp(0.11, 0.045, t);

    for (let ip = 0; ip <= profileSegs; ip++) {
      // Trace smoothly from trailing edge (1) -> upper suction surface -> leading edge (0) -> lower pressure surface -> trailing edge (1)
      const angle = (ip / profileSegs) * Math.PI * 2;
      const u = 0.5 - 0.5 * Math.cos(angle); // 0 at leading edge, 1 at trailing edge
      const upper = Math.sin(angle) >= 0 ? 1 : -1;
      // NACA-inspired thickness distribution
      const yt =
        thick *
        (1.45 * Math.sqrt(Math.max(0.0001, u)) - 0.62 * u - 0.83 * u * u) *
        upper;
      const yc = Math.sin(u * Math.PI) * camber;

      const localChord = (u - 0.46) * chord;
      const localNormal = yc + yt;

      const x = localChord * s + localNormal * c + sweepX;
      const z = localChord * c - localNormal * s + sweepZ;
      positions.push(x, r, z);
      uvs.push(u, t);
    }
  }

  const stride = profileSegs + 1;
  for (let ir = 0; ir < radSegs; ir++) {
    for (let ip = 0; ip < profileSegs; ip++) {
      const a = ir * stride + ip;
      const b = (ir + 1) * stride + ip;
      const c = (ir + 1) * stride + (ip + 1);
      const d = ir * stride + (ip + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates the distinct curved machined titanium leading-edge erosion sheath
 * mathematically locked to the front 17% of every wide-chord S-swept fan blade.
 */
function createLeadingEdgeSheath(
  innerR: number,
  outerR: number,
  chordRoot: number,
  chordTip: number,
  twistDir: number,
  sweepScale = 1.0,
  maxThick = 0.0029,
): THREE.BufferGeometry {
  const radSegs = 16;
  const arcSegs = 8; // wraps around nose u = 0.17 -> 0.0 -> 0.17
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let ir = 0; ir <= radSegs; ir++) {
    const t = ir / radSegs;
    const r = THREE.MathUtils.lerp(innerR, outerR, t);
    const { sweepZ, sweepX, chord, pitchRad } = sampleWideChordBlade(
      t,
      chordRoot,
      chordTip,
      twistDir,
      sweepScale,
    );
    const c = Math.cos(pitchRad);
    const s = Math.sin(pitchRad);
    const thick = maxThick * THREE.MathUtils.lerp(1.3, 0.52, t);
    const camber = chord * THREE.MathUtils.lerp(0.11, 0.045, t);
    const sheathSpan = THREE.MathUtils.lerp(0.17, 0.15, t);

    for (let ip = 0; ip <= arcSegs; ip++) {
      // Sweep cleanly from upper edge (+1) around leading edge nose (0) to lower edge (-1)
      const f = (ip / arcSegs) * 2 - 1; // -1..1
      const u = f * f * sheathSpan;
      const upper = f >= 0 ? 1 : -1;
      const yt =
        thick *
          (1.52 * Math.sqrt(Math.max(0.0002, u)) - 0.58 * u - 0.78 * u * u) *
          upper +
        (Math.abs(f) < 0.01 ? 0 : upper * 0.00048);
      const yc = Math.sin(u * Math.PI) * camber;
      const leadShift = -0.00068; // proud metallic sheath lip wrapping front edge with zero z-fight

      const localChord = (u - 0.46) * chord + leadShift;
      const localNormal = yc + yt;
      const x = localChord * s + localNormal * c + sweepX;
      const z = localChord * c - localNormal * s + sweepZ;
      positions.push(x, r, z);
      uvs.push(Math.abs(f), t);
    }
  }

  const stride = arcSegs + 1;
  for (let ir = 0; ir < radSegs; ir++) {
    for (let ip = 0; ip < arcSegs; ip++) {
      const a = ir * stride + ip;
      const b = (ir + 1) * stride + ip;
      const c = (ir + 1) * stride + (ip + 1);
      const d = ir * stride + (ip + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates an interlocking machined root platform / dovetail base fairing per fan blade
 * matching the contoured hub flowpath seen between the roots in the real engine photo.
 */
function createBladeRootPlatform(hubR: number): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(0.022, 0.0026, 0.0086);
  geo.translate(0, hubR, 0);
  return geo;
}

/**
 * Generates a realistic cambered, tapered, twisted axial compressor / turbine / OGV airfoil blade
 * oriented radially along +Y so instancing around the X axis creates dense aerospace blade disks.
 */
function createTwistedAirfoilBlade(
  innerR: number,
  outerR: number,
  chordRoot: number,
  chordTip: number,
  twistDir: number,
  sweepX: number,
  thickness = 0.0018,
  camberRatio = 0.14,
): THREE.BufferGeometry {
  const segsR = 6;
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, 0);
  shape.quadraticCurveTo(-0.14, thickness * (1.25 + camberRatio * 3.5), 0.5, 0);
  shape.quadraticCurveTo(-0.1, -thickness * (0.42 - camberRatio * 1.1), -0.5, 0);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: outerR - innerR,
    steps: segsR,
    bevelEnabled: false,
    curveSegments: 5,
  });

  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const span = Math.max(0.0001, outerR - innerR);
  for (let i = 0; i < pos.count; i++) {
    const cx = pos.getX(i);
    const cy = pos.getY(i);
    const cz = pos.getZ(i);
    const t = THREE.MathUtils.clamp(cz / span, 0, 1);
    const r = innerR + cz;
    const chord = THREE.MathUtils.lerp(chordRoot, chordTip, t);
    // Authentic aerodynamic twist: 52° root -> 24° tip
    const pitchRad = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(52, 24, t)) * twistDir;
    const c = Math.cos(pitchRad);
    const s = Math.sin(pitchRad);

    const localChord = cx * chord;
    const x = localChord * s + cy * c + Math.sin(t * Math.PI) * sweepX;
    const z = localChord * c - cy * s;
    pos.setXYZ(i, x, r, z);
  }
  geo.computeVertexNormals();
  return geo;
}

export interface PortalSceneStats {
  triangles: number;
  drawCalls: number;
  pixelRatio: number;
}

export interface PortalSceneOptions {
  container: HTMLElement;
  isSoftwareGl: boolean;
  prefersReducedMotion: boolean;
  initialMode: VisualMode;
}

export class PortalScene {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly portalRoot: THREE.Group;
  public readonly heroPivot: THREE.Group;
  public readonly turbineAssembly: THREE.Group; // named 'turbine_root'
  public readonly anchors: Record<CardId, THREE.Object3D>;
  public readonly studioGroup: THREE.Group;
  public readonly reticleGroup: THREE.Group;
  public readonly isSoftwareGl: boolean;

  private readonly container: HTMLElement;
  private readonly textures: ProceduralTextureSet;
  private readonly pmremGenerator: THREE.PMREMGenerator;
  private readonly envRenderTarget: THREE.WebGLRenderTarget;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly intakeFillLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly combustorLight: THREE.PointLight;
  private readonly apertureMat: THREE.ShaderMaterial;
  private readonly beamMat: THREE.ShaderMaterial;
  private readonly holoShellMat: THREE.ShaderMaterial;
  private readonly holoCoreMat: THREE.ShaderMaterial;
  private readonly holoBladeMat: THREE.ShaderMaterial;
  private readonly holoSheathMat: THREE.ShaderMaterial;
  private readonly holoWireMat: THREE.LineBasicMaterial;
  private readonly holoAccentWireMat: THREE.LineBasicMaterial;
  private readonly combustorMat: THREE.ShaderMaterial;
  private readonly anomalyCanMat: THREE.MeshBasicMaterial;
  private readonly thermalIntakeMat: THREE.MeshBasicMaterial;
  private readonly thermalCompMat: THREE.MeshBasicMaterial;
  private readonly thermalExhaustMat: THREE.MeshBasicMaterial;
  private readonly hybridMetalMat: THREE.MeshPhysicalMaterial;
  private readonly hybridCarbonBladeMat: THREE.MeshPhysicalMaterial;
  private readonly hybridTitaniumEdgeMat: THREE.MeshPhysicalMaterial;
  private readonly hybridSpinnerMat: THREE.MeshPhysicalMaterial;
  private readonly hybridSwirlMat: THREE.MeshStandardMaterial;
  private readonly hybridRetainerMat: THREE.MeshStandardMaterial;
  private readonly hybridSteelMat: THREE.MeshStandardMaterial;
  private readonly hybridCopperMat: THREE.MeshStandardMaterial;
  private readonly fanBlurMat: THREE.MeshBasicMaterial;
  private readonly lightSpillMat: THREE.MeshBasicMaterial;
  private readonly moteMat: THREE.MeshBasicMaterial;
  private readonly exhaustPlumeMat: THREE.ShaderMaterial;
  private readonly exhaustInnerPlumeMat: THREE.ShaderMaterial;
  private readonly machDiamondMats: THREE.ShaderMaterial[] = [];
  private readonly exhaustSmokeMat: THREE.MeshBasicMaterial;
  private solidMaterialsOpaque = false;

  // Post-processing (selective bloom strictly for Desktop Studio mode — never breaks AR alpha!)
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private studioModeActive = true;

  // Named sub-assemblies for Exploded View + Interactive Card Focus
  private readonly heroGroup: THREE.Group;
  private readonly intakeConeGroup = new THREE.Group();
  private readonly fanStage1Group = new THREE.Group();
  private readonly compressorGroup = new THREE.Group();
  private readonly combustorGroup = new THREE.Group();
  private readonly exhaustGroup = new THREE.Group();
  private readonly outerShroudGroup = new THREE.Group();
  private readonly centralShaftGroup = new THREE.Group();
  private readonly solidHybridParts: THREE.Mesh[] = [];
  private readonly solidCarbonParts: Array<THREE.Mesh | THREE.InstancedMesh> = [];
  private readonly solidTitaniumParts: Array<THREE.Mesh | THREE.InstancedMesh> = [];
  private readonly solidSpinnerParts: Array<THREE.Mesh | THREE.InstancedMesh> = [];
  private readonly solidSwirlParts: Array<THREE.Mesh | THREE.InstancedMesh> = [];
  private readonly solidRetainerParts: Array<THREE.Mesh | THREE.InstancedMesh> = [];
  private readonly solidSteelParts: Array<THREE.Mesh | THREE.InstancedMesh> = [];
  private readonly solidCopperParts: Array<THREE.Mesh | THREE.InstancedMesh> = [];
  private readonly holoFadeInstanced: Array<THREE.Object3D> = [];
  private readonly subsystemGroups: Record<CardId, THREE.Group>;

  // Spinning rotor meshes (dual-spool coaxial!)
  private readonly fanStage1: THREE.Group;
  private readonly boosterRotors: THREE.Object3D[] = [];
  private readonly compRotors: THREE.Object3D[] = [];
  private readonly hpTurbineStages: THREE.Object3D[] = [];
  private readonly lpTurbineStages: THREE.Object3D[] = [];
  private readonly bearingCages: THREE.Object3D[] = [];
  private exhaustSmokeMesh: THREE.InstancedMesh | null = null;
  private readonly exhaustSmokeCount = 110;
  private readonly exhaustSmokeSeeds = new Float32Array(110 * 4);
  private fanBlurRing: THREE.Mesh | null = null;
  private anomalyCanMesh: THREE.Mesh | null = null;

  // Volumetric particles & aerodynamic streamlines
  private readonly dustInstanced: THREE.InstancedMesh;
  private readonly dustSeeds: Float32Array;
  private readonly dustCount = 280;
  private readonly streamlinesGroup: THREE.Group;
  private readonly streamSeeds: Float32Array;
  private readonly streamMesh: THREE.InstancedMesh;
  private readonly streamCount = 120;
  private customModelRoot: THREE.Group | null = null;

  // State & live parameter controls
  private visualMode: VisualMode;
  private visualLayer: VisualLayerMode = 'holo';
  private prefersReducedMotion: boolean;
  private targetHybridBlend = 0;
  private currentHybridBlend = 0;
  private glitchPulse = 0;
  private revealTime = 0;
  private revealState: 'idle' | 'revealing' | 'revealed' | 'retracting' = 'idle';
  private trackingDimFactor = 1.0;
  private targetDimFactor = 1.0;
  private userScale = 1.0;
  private targetScale = 1.0;
  private userYaw = 0.0;
  private targetYaw = 0.0;
  private elapsedClock = 0;
  private disposed = false;

  private rpmNorm = 0.718; // maps directly to 14,106 RPM nominal
  private thermalNorm = 0.485; // maps directly to 644 °C nominal
  private beamIntensity = 1.0;
  private explodedTarget = 0.0;
  private explodedCurrent = 0.0;
  private autoSpin = false;
  private thermalAnomaly = false;
  private streamlinesVisible = false;

  private onRevealComplete?: () => void;
  private onRetractComplete?: () => void;

  private dracoLoader: DRACOLoader | null = null;
  private ktx2Loader: KTX2Loader | null = null;
  private trackedGeometries: THREE.BufferGeometry[] = [];
  private trackedMaterials: THREE.Material[] = [];

  constructor(options: PortalSceneOptions) {
    this.container = options.container;
    this.isSoftwareGl = options.isSoftwareGl;
    this.prefersReducedMotion = options.prefersReducedMotion;
    this.visualMode = options.initialMode;
    this.visualLayer = options.initialMode === 'hybrid' ? 'hybrid' : 'holo';
    this.targetHybridBlend = options.initialMode === 'hybrid' ? 1 : 0;
    this.currentHybridBlend = this.targetHybridBlend;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: true,
      premultipliedAlpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    const dpr = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, CONFIG.performance.maxPixelRatio);
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('aria-label', 'Interactive 3D hologram portal canvas');
    this.container.appendChild(this.renderer.domElement);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // Real-world meter scale scene & 38° FOV camera (~55mm cinema product lens)
    this.scene = new THREE.Scene();
    this.scene.background = null;
    this.camera = new THREE.PerspectiveCamera(
      36,
      w / h,
      CONFIG.scale.cameraNear,
      CONFIG.scale.cameraFar,
    );
    this.camera.position.set(0.0, 0.23, 0.79);

    // Zero-CDN dark studio IBL reflections via RoomEnvironment
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = this.pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    roomEnv.dispose();

    this.textures = createProceduralTextureSet(maxAniso);

    // Studio key, cool front-left intake fill, rim & tightly scoped combustor core bounce lights
    this.hemiLight = new THREE.HemisphereLight(0x52b8e8, 0x050911, 0.34);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xd4eeff, 1.05);
    this.keyLight.position.set(0.28, 0.68, 0.42);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.width = 1024;
    this.keyLight.shadow.mapSize.height = 1024;
    this.keyLight.shadow.camera.near = 0.1;
    this.keyLight.shadow.camera.far = 2.0;
    const d = 0.36;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.012;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    // Cool aerospace front-left fill light so the 22 wide-chord carbon fan blades & titanium sheaths pop razor-sharp
    this.intakeFillLight = new THREE.DirectionalLight(0xd8efff, 1.15);
    this.intakeFillLight.position.set(-0.48, 0.24, 0.65);
    this.scene.add(this.intakeFillLight);

    this.rimLight = new THREE.DirectionalLight(0x00d9ff, 0.92);
    this.rimLight.position.set(-0.55, 0.34, -0.32);
    this.scene.add(this.rimLight);

    // Tightly scoped internal combustor point light (parented inside combustorGroup later so it never leaks to fan!)
    this.combustorLight = new THREE.PointLight(0xff7718, 0.14, 0.11, 2.8);
    this.combustorLight.position.set(0.044, 0, 0);

    // Core shaders: crisp non-clipping sapphire-cyan glass + real-time FLIR thermal physics colormap!
    this.holoShellMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDrift: { value: this.prefersReducedMotion ? 0 : 1 },
        uOpacity: { value: 0.48 },
        uFresnelPow: { value: 2.35 },
        uGlitch: { value: 0 },
        uThermalMode: { value: 0 },
        uHeat: { value: this.thermalNorm },
        uThrottle: { value: this.rpmNorm },
        uTurbineOrigin: { value: new THREE.Vector3(0, 0.157, 0) },
        uTurbineAxis: { value: new THREE.Vector3(1, 0, 0) },
        uTurbineScale: { value: 1.0 },
        uColorEdge: { value: new THREE.Color(0x00e5ff) },
        uColorCore: { value: new THREE.Color(0x021b30) },
      },
      vertexShader: HOLO_SHELL_VERT,
      fragmentShader: HOLO_SHELL_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.holoCoreMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDrift: { value: this.prefersReducedMotion ? 0 : 1 },
        uOpacity: { value: 0.42 },
        uFresnelPow: { value: 1.9 },
        uGlitch: { value: 0 },
        uThermalMode: { value: 0 },
        uHeat: { value: this.thermalNorm },
        uThrottle: { value: this.rpmNorm },
        uTurbineOrigin: { value: new THREE.Vector3(0, 0.157, 0) },
        uTurbineAxis: { value: new THREE.Vector3(1, 0, 0) },
        uTurbineScale: { value: 1.0 },
        uColorEdge: { value: new THREE.Color(0x3ad8f5) },
        uColorCore: { value: new THREE.Color(0x042f48) },
      },
      vertexShader: HOLO_SHELL_VERT,
      fragmentShader: HOLO_SHELL_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.holoBladeMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDrift: { value: this.prefersReducedMotion ? 0 : 1 },
        uOpacity: { value: 0.36 },
        uFresnelPow: { value: 1.85 },
        uGlitch: { value: 0 },
        uThermalMode: { value: 0 },
        uHeat: { value: this.thermalNorm },
        uThrottle: { value: this.rpmNorm },
        uTurbineOrigin: { value: new THREE.Vector3(0, 0.157, 0) },
        uTurbineAxis: { value: new THREE.Vector3(1, 0, 0) },
        uTurbineScale: { value: 1.0 },
        uColorEdge: { value: new THREE.Color(0x28d4f5) },
        uColorCore: { value: new THREE.Color(0x042438) },
      },
      vertexShader: HOLO_SHELL_VERT,
      fragmentShader: HOLO_SHELL_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    // Dedicated bright luminous shader for the S-curve titanium leading-edge sheaths
    this.holoSheathMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDrift: { value: this.prefersReducedMotion ? 0 : 1 },
        uOpacity: { value: 0.62 },
        uFresnelPow: { value: 1.45 },
        uGlitch: { value: 0 },
        uThermalMode: { value: 0 },
        uHeat: { value: this.thermalNorm },
        uThrottle: { value: this.rpmNorm },
        uTurbineOrigin: { value: new THREE.Vector3(0, 0.157, 0) },
        uTurbineAxis: { value: new THREE.Vector3(1, 0, 0) },
        uTurbineScale: { value: 1.0 },
        uColorEdge: { value: new THREE.Color(0xa6f7ff) },
        uColorCore: { value: new THREE.Color(0x249ec4) },
      },
      vertexShader: HOLO_SHELL_VERT,
      fragmentShader: HOLO_SHELL_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.holoWireMat = new THREE.LineBasicMaterial({
      color: 0x0ec6e8,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.holoAccentWireMat = new THREE.LineBasicMaterial({
      color: 0x6ce8ff,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.combustorMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDrift: { value: this.prefersReducedMotion ? 0 : 1 },
        uIntensity: { value: 0.92 },
        uHeat: { value: this.thermalNorm },
      },
      vertexShader: COMBUSTOR_VERT,
      fragmentShader: COMBUSTOR_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.anomalyCanMat = new THREE.MeshBasicMaterial({
      color: 0xff2200,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    // Thermal-imaging false-color overlay tints
    this.thermalIntakeMat = new THREE.MeshBasicMaterial({
      color: 0x0066ff,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.thermalCompMat = new THREE.MeshBasicMaterial({
      color: 0x00d9cc,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.thermalExhaustMat = new THREE.MeshBasicMaterial({
      color: 0xff4500,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const initOpaque = options.initialMode === 'hybrid';
    this.solidMaterialsOpaque = initOpaque;

    this.hybridMetalMat = new THREE.MeshPhysicalMaterial({
      color: 0x6b7f96,
      map: this.textures.titaniumAlbedo,
      roughnessMap: this.textures.titaniumRoughness,
      bumpMap: this.textures.titaniumBump,
      bumpScale: 0.0009,
      metalness: 0.88,
      roughness: 0.28,
      clearcoat: 0.45,
      transparent: !initOpaque,
      opacity: initOpaque ? 1.0 : 0.0,
      depthWrite: initOpaque,
      side: THREE.DoubleSide,
      envMapIntensity: 0.92,
    });

    // Photorealistic woven carbon-composite fan blade material catching silky satin studio reflections
    this.hybridCarbonBladeMat = new THREE.MeshPhysicalMaterial({
      color: 0x263445,
      roughnessMap: this.textures.titaniumRoughness,
      bumpMap: this.textures.titaniumBump,
      bumpScale: 0.00055,
      metalness: 0.36,
      roughness: 0.34,
      clearcoat: 0.62,
      clearcoatRoughness: 0.22,
      transparent: !initOpaque,
      opacity: initOpaque ? 1.0 : 0.0,
      depthWrite: initOpaque,
      envMapIntensity: 1.05,
    });

    // Gleaming brushed titanium leading-edge erosion sheath wrapping every wide-chord S-blade
    this.hybridTitaniumEdgeMat = new THREE.MeshPhysicalMaterial({
      color: 0xd0dce8,
      roughnessMap: this.textures.titaniumRoughness,
      metalness: 0.95,
      roughness: 0.19,
      clearcoat: 0.4,
      transparent: !initOpaque,
      opacity: initOpaque ? 1.0 : 0.0,
      depthWrite: initOpaque,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      envMapIntensity: 1.05,
    });

    // Glossy anodized obsidian spinner dome + crisp white safety swirl + aerospace inspection tabs
    this.hybridSpinnerMat = new THREE.MeshPhysicalMaterial({
      color: 0x101620,
      roughnessMap: this.textures.titaniumRoughness,
      bumpMap: this.textures.titaniumBump,
      bumpScale: 0.0006,
      metalness: 0.42,
      roughness: 0.28,
      clearcoat: 0.72,
      transparent: !initOpaque,
      opacity: initOpaque ? 1.0 : 0.0,
      depthWrite: initOpaque,
      envMapIntensity: 0.82,
    });

    this.hybridSwirlMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      metalness: 0.08,
      roughness: 0.45,
      transparent: !initOpaque,
      opacity: initOpaque ? 1.0 : 0.0,
      depthWrite: initOpaque,
    });

    this.hybridRetainerMat = new THREE.MeshStandardMaterial({
      color: 0xc98b98,
      metalness: 0.55,
      roughness: 0.36,
      transparent: !initOpaque,
      opacity: initOpaque ? 1.0 : 0.0,
      depthWrite: initOpaque,
    });

    this.hybridSteelMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.96,
      roughness: 0.16,
      transparent: !initOpaque,
      opacity: initOpaque ? 1.0 : 0.0,
      depthWrite: initOpaque,
      envMapIntensity: 1.0,
    });

    // Warm satin inconel / bronze-copper alloy for combustor TBC liners, igniter leads & sensor bosses
    this.hybridCopperMat = new THREE.MeshStandardMaterial({
      color: 0xc48b52,
      metalness: 0.86,
      roughness: 0.30,
      transparent: !initOpaque,
      opacity: initOpaque ? 1.0 : 0.0,
      depthWrite: initOpaque,
      envMapIntensity: 0.9,
    });

    this.fanBlurMat = new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0.04,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    // Volumetric real jet exhaust plume shader materials (Mach shock diamonds + heat shear turbulence)
    this.exhaustPlumeMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDrift: { value: this.prefersReducedMotion ? 0 : 1 },
        uThrottle: { value: this.rpmNorm },
        uHeat: { value: this.thermalNorm },
      },
      vertexShader: EXHAUST_PLUME_VERT,
      fragmentShader: EXHAUST_PLUME_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.exhaustInnerPlumeMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDrift: { value: this.prefersReducedMotion ? 0 : 1 },
        uThrottle: { value: this.rpmNorm },
        uHeat: { value: Math.min(1, this.thermalNorm + 0.2) },
      },
      vertexShader: EXHAUST_PLUME_VERT,
      fragmentShader: EXHAUST_PLUME_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.exhaustSmokeMat = new THREE.MeshBasicMaterial({
      map: this.textures.smokePuff,
      color: 0x9fb0c4,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.track(undefined, this.holoShellMat);
    this.track(undefined, this.holoCoreMat);
    this.track(undefined, this.holoBladeMat);
    this.track(undefined, this.holoSheathMat);
    this.track(undefined, this.holoWireMat);
    this.track(undefined, this.holoAccentWireMat);
    this.track(undefined, this.combustorMat);
    this.track(undefined, this.anomalyCanMat);
    this.track(undefined, this.thermalIntakeMat);
    this.track(undefined, this.thermalCompMat);
    this.track(undefined, this.thermalExhaustMat);
    this.track(undefined, this.hybridMetalMat);
    this.track(undefined, this.hybridCarbonBladeMat);
    this.track(undefined, this.hybridTitaniumEdgeMat);
    this.track(undefined, this.hybridSpinnerMat);
    this.track(undefined, this.hybridSwirlMat);
    this.track(undefined, this.hybridRetainerMat);
    this.track(undefined, this.hybridSteelMat);
    this.track(undefined, this.hybridCopperMat);
    this.track(undefined, this.fanBlurMat);
    this.track(undefined, this.exhaustPlumeMat);
    this.track(undefined, this.exhaustInnerPlumeMat);
    this.track(undefined, this.exhaustSmokeMat);

    // Root placed on desk
    this.portalRoot = new THREE.Group();
    this.portalRoot.name = 'portalRoot';
    this.scene.add(this.portalRoot);

    this.studioGroup = this.buildStudioDesk();
    this.scene.add(this.studioGroup);

    this.reticleGroup = this.buildReticle();
    this.reticleGroup.visible = false;
    this.scene.add(this.reticleGroup);

    // Grounding layers strictly ordered below pedestal (renderOrder -2) so pedestal rim & emitter well stay crisp with zero z-fighting!
    const shadowGeo = new THREE.PlaneGeometry(1.1, 1.1);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.ShadowMaterial({ opacity: 0.54 });
    const shadowCatcher = new THREE.Mesh(shadowGeo, shadowMat);
    shadowCatcher.position.y = 0.0002;
    shadowCatcher.receiveShadow = true;
    shadowCatcher.renderOrder = -2;
    this.portalRoot.add(shadowCatcher);
    this.track(shadowGeo, shadowMat);

    const aoGeo = new THREE.PlaneGeometry(0.42, 0.42);
    aoGeo.rotateX(-Math.PI / 2);
    const aoMat = new THREE.MeshBasicMaterial({
      map: this.textures.aoHalo,
      transparent: true,
      depthWrite: false,
      opacity: 0.96,
    });
    const aoMesh = new THREE.Mesh(aoGeo, aoMat);
    aoMesh.position.y = 0.0006;
    aoMesh.renderOrder = -2;
    this.portalRoot.add(aoMesh);
    this.track(aoGeo, aoMat);

    const spillGeo = new THREE.PlaneGeometry(0.68, 0.68);
    spillGeo.rotateX(-Math.PI / 2);
    this.lightSpillMat = new THREE.MeshBasicMaterial({
      map: this.textures.lightSpill,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.85,
    });
    const spillMesh = new THREE.Mesh(spillGeo, this.lightSpillMat);
    spillMesh.position.y = 0.0010;
    spillMesh.renderOrder = -2;
    this.portalRoot.add(spillMesh);
    this.track(spillGeo, this.lightSpillMat);

    // Occlusion cloak strictly below desk plane (top at y = -0.005)
    const cloakGeo = new THREE.CylinderGeometry(0.118, 0.148, 0.36, 36, 1, true);
    cloakGeo.translate(0, -0.185, 0);
    const cloakMat = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: true,
      side: THREE.DoubleSide,
    });
    const cloak = new THREE.Mesh(cloakGeo, cloakMat);
    cloak.renderOrder = 0;
    this.portalRoot.add(cloak);
    this.track(cloakGeo, cloakMat);

    // Physically solid dark brushed-metal pedestal (#141923) with 3 recessed concentric cyan rings
    this.apertureMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uGlow: { value: 1.0 },
        uDrift: { value: this.prefersReducedMotion ? 0 : 1 },
        uCyan: { value: new THREE.Color(CONFIG.colors.cyanInt) },
      },
      vertexShader: APERTURE_VERT,
      fragmentShader: APERTURE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.buildProjectorPedestal();

    // Volumetric projection light cone + 280 rising instanced bokeh dust motes
    this.beamMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uStrength: { value: 0.92 },
        uDrift: { value: this.prefersReducedMotion ? 0 : 1 },
        uColor: { value: new THREE.Color(0x00d8f8) },
      },
      vertexShader: BEAM_VERT,
      fragmentShader: BEAM_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const beamGeo = new THREE.CylinderGeometry(0.175, 0.088, 0.255, 44, 1, true);
    beamGeo.translate(0, 0.132, 0);
    const beamMesh = new THREE.Mesh(beamGeo, this.beamMat);
    beamMesh.name = 'volumetric_beam';
    beamMesh.renderOrder = 2;
    this.portalRoot.add(beamMesh);
    this.track(beamGeo, this.beamMat);

    const { mesh: dustInstanced, seeds: dustSeeds, mat: moteMat } = this.buildInstancedDust();
    this.dustInstanced = dustInstanced;
    this.dustSeeds = dustSeeds;
    this.moteMat = moteMat;
    this.portalRoot.add(this.dustInstanced);

    // Turbine hierarchy (named 'turbine_root')
    this.heroPivot = new THREE.Group();
    this.heroPivot.name = 'heroPivot';
    this.portalRoot.add(this.heroPivot);

    this.heroGroup = new THREE.Group();
    this.heroGroup.name = 'heroGroup';
    this.heroPivot.add(this.heroGroup);

    const { assembly, fanStage1, anchors } = this.buildNamedCutawayTurbine();
    this.turbineAssembly = assembly;
    this.fanStage1 = fanStage1;
    this.anchors = anchors;
    this.heroGroup.add(this.turbineAssembly);

    this.subsystemGroups = {
      velocity: this.fanStage1Group,
      thermal: this.combustorGroup,
      efficiency: this.compressorGroup,
      maintenance: this.exhaustGroup,
    };

    // Animated internal aerodynamic airflow streamlines (hidden by default for crisp reference look!)
    const { group: streamlinesGroup, mesh: streamMesh, seeds: streamSeeds } =
      this.buildAirflowStreamlines();
    this.streamlinesGroup = streamlinesGroup;
    this.streamlinesGroup.visible = this.streamlinesVisible;
    this.streamMesh = streamMesh;
    this.streamSeeds = streamSeeds;
    this.turbineAssembly.add(this.streamlinesGroup);

    // Ultra-restrained selective bloom (Studio mode only; NEVER fogs metallic specular highlights!)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      const initBloom = this.visualMode === 'hybrid' ? 0.065 : 0.15;
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), initBloom, 0.18, 0.95);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }

    if (CONFIG.customModelUrl) {
      void this.loadCustomModel(CONFIG.customModelUrl);
    }

    this.applyVisualBlend(this.currentHybridBlend);
    this.setRevealedInstant();
    // Populate instanced smoke & dust matrices immediately so paused/reduced-motion never stacks instances at (0,0,0)
    this.updateSmokeMatrices();
    this.updateDustMatrices();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private track(geo?: THREE.BufferGeometry, mat?: THREE.Material): void {
    if (geo) this.trackedGeometries.push(geo);
    if (mat) this.trackedMaterials.push(mat);
  }

  private buildStudioDesk(): THREE.Group {
    const group = new THREE.Group();

    // Deep obsidian matte tabletop fading seamlessly into dark lab backdrop (NO harsh gray line!)
    const deskGeo = new THREE.CircleGeometry(1.75, 72);
    deskGeo.rotateX(-Math.PI / 2);
    deskGeo.translate(0, -0.0004, 0);
    const deskMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.deskAlbedo,
      roughnessMap: this.textures.deskRoughness,
      roughness: 0.44,
      metalness: 0.12,
      envMapIntensity: 0.05,
    });
    const desk = new THREE.Mesh(deskGeo, deskMat);
    desk.receiveShadow = true;
    desk.renderOrder = -2;
    group.add(desk);
    this.track(deskGeo, deskMat);

    // Subtle matte braided power cable trailing behind pedestal left
    const cableCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.132, 0.0035, -0.04),
      new THREE.Vector3(-0.22, 0.003, -0.09),
      new THREE.Vector3(-0.34, 0.003, -0.15),
      new THREE.Vector3(-0.56, 0.003, -0.18),
    ]);
    const cableGeo = new THREE.TubeGeometry(cableCurve, 28, 0.0028, 8, false);
    const cableMat = new THREE.MeshStandardMaterial({
      color: 0x0b0f16,
      roughness: 0.68,
      metalness: 0.12,
      envMapIntensity: 0.12,
    });
    const cable = new THREE.Mesh(cableGeo, cableMat);
    cable.renderOrder = 1;
    group.add(cable);
    this.track(cableGeo, cableMat);

    // Fine fading cyan perspective measurement grid strictly beneath pedestal rim (zero z-fight!)
    const gridGeo = new THREE.PlaneGeometry(1.22, 1.22);
    gridGeo.rotateX(-Math.PI / 2);
    const gridMat = new THREE.MeshBasicMaterial({
      map: this.textures.deskGrid,
      transparent: true,
      depthWrite: false,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
    });
    const grid = new THREE.Mesh(gridGeo, gridMat);
    grid.position.y = 0.0014;
    grid.renderOrder = -2;
    group.add(grid);
    this.track(gridGeo, gridMat);

    // Blurred dark aerospace control-room backdrop plane
    const backGeo = new THREE.PlaneGeometry(4.6, 2.3);
    const backMat = new THREE.MeshBasicMaterial({
      map: this.textures.labBackdrop,
      depthWrite: false,
      fog: false,
    });
    const backPlane = new THREE.Mesh(backGeo, backMat);
    backPlane.position.set(0, 0.42, -1.68);
    backPlane.renderOrder = -3;
    group.add(backPlane);
    this.track(backGeo, backMat);

    const domeGeo = new THREE.SphereGeometry(4.8, 32, 20);
    const domeMat = new THREE.MeshBasicMaterial({
      color: 0x04080f,
      side: THREE.BackSide,
      depthWrite: false,
    });
    const dome = new THREE.Mesh(domeGeo, domeMat);
    dome.renderOrder = -4;
    group.add(dome);
    this.track(domeGeo, domeMat);

    this.scene.fog = new THREE.FogExp2(0x03060b, 0.72);

    return group;
  }

  private buildReticle(): THREE.Group {
    const group = new THREE.Group();
    const outerGeo = new THREE.RingGeometry(0.125, 0.14, 48);
    outerGeo.rotateX(-Math.PI / 2);
    const outerMat = new THREE.MeshBasicMaterial({
      color: CONFIG.colors.cyanInt,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    group.add(new THREE.Mesh(outerGeo, outerMat));
    this.track(outerGeo, outerMat);
    const innerGeo = new THREE.RingGeometry(0.032, 0.038, 32);
    innerGeo.rotateX(-Math.PI / 2);
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    group.add(new THREE.Mesh(innerGeo, innerMat));
    this.track(innerGeo, innerMat);
    group.position.y = 0.004;
    return group;
  }

  private buildProjectorPedestal(): void {
    const outerR = CONFIG.scale.emitterOuterDiameter * 0.54;
    const innerR = CONFIG.scale.emitterInnerDiameter * 0.54;

    // Solid closed-profile outward-facing CCW lathe: base floor -> outer skirt -> beveled chamfer -> flat deck -> stepped emitter well
    const profile: THREE.Vector2[] = [
      new THREE.Vector2(innerR, 0.0018),
      new THREE.Vector2(outerR, 0.0018),
      new THREE.Vector2(outerR, 0.0036),
      new THREE.Vector2(outerR - 0.006, 0.0092),
      new THREE.Vector2(outerR - 0.013, 0.0116),
      new THREE.Vector2(innerR + 0.008, 0.0116),
      new THREE.Vector2(innerR + 0.002, 0.0074),
      new THREE.Vector2(innerR, 0.0032),
    ];
    const baseGeo = new THREE.LatheGeometry(profile, 72);
    baseGeo.computeVertexNormals();
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x222c3c,
      map: this.textures.titaniumAlbedo,
      roughnessMap: this.textures.titaniumRoughness,
      bumpMap: this.textures.titaniumBump,
      bumpScale: 0.0007,
      metalness: 0.88,
      roughness: 0.28,
      envMapIntensity: 0.92,
      side: THREE.DoubleSide,
    });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.name = 'pedestalMetal';
    base.castShadow = true;
    base.receiveShadow = true;
    base.renderOrder = 1;
    this.portalRoot.add(base);
    this.track(baseGeo, baseMat);

    // Recessed dark optical glass emitter lens floor strictly below aperture shader (3.0mm Z-separation kills ALL grazing z-fight!)
    const wellFloorGeo = new THREE.CircleGeometry(innerR + 0.0015, 64);
    wellFloorGeo.rotateX(-Math.PI / 2);
    const wellFloorMat = new THREE.MeshStandardMaterial({
      color: 0x030812,
      roughness: 0.26,
      metalness: 0.4,
      envMapIntensity: 0.16,
      side: THREE.DoubleSide,
    });
    const wellFloor = new THREE.Mesh(wellFloorGeo, wellFloorMat);
    wellFloor.position.y = 0.0032;
    wellFloor.receiveShadow = false;
    wellFloor.renderOrder = 1;
    this.portalRoot.add(wellFloor);
    this.track(wellFloorGeo, wellFloorMat);

    // Optical aperture shader strictly fitted INSIDE the recessed well at y=0.0062 with polygonOffset + renderOrder 2!
    const apGeo = new THREE.CircleGeometry(innerR - 0.0012, 64);
    apGeo.rotateX(-Math.PI / 2);
    this.apertureMat.polygonOffset = true;
    this.apertureMat.polygonOffsetFactor = -2;
    this.apertureMat.polygonOffsetUnits = -2;
    const apMesh = new THREE.Mesh(apGeo, this.apertureMat);
    apMesh.position.y = 0.0062;
    apMesh.renderOrder = 2;
    this.portalRoot.add(apMesh);
    this.track(apGeo, this.apertureMat);

    // 3 stepped concentric emissive #00e5ff rings cleanly seated above aperture plane & top chamfer
    for (const [rr, tube, y] of [
      [innerR * 0.46, 0.0012, 0.0068],
      [innerR * 0.78, 0.0012, 0.0074],
      [innerR + 0.0085, 0.0013, 0.0119],
    ]) {
      const rGeo = new THREE.TorusGeometry(rr, tube, 8, 72);
      rGeo.rotateX(Math.PI / 2);
      const rMat = new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(rGeo, rMat);
      ring.position.y = y;
      ring.renderOrder = 2;
      this.portalRoot.add(ring);
      this.track(rGeo, rMat);
    }

    // 16 instanced flush hex fasteners seated cleanly ON the solid top bezel deck (y = 0.0118)
    const boltGeo = new THREE.CylinderGeometry(0.0031, 0.0035, 0.0022, 6);
    const boltMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      metalness: 0.92,
      roughness: 0.24,
      envMapIntensity: 0.85,
    });
    const bolts = new THREE.InstancedMesh(boltGeo, boltMat, 16);
    bolts.renderOrder = 1;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      _vec3.set(Math.cos(a) * (outerR - 0.022), 0.0118, Math.sin(a) * (outerR - 0.022));
      _euler.set(0, -a, 0);
      _quat.setFromEuler(_euler);
      _scale.set(1, 1, 1);
      _mat4.compose(_vec3, _quat, _scale);
      bolts.setMatrixAt(i, _mat4);
    }
    bolts.instanceMatrix.needsUpdate = true;
    bolts.computeBoundingSphere();
    this.portalRoot.add(bolts);
    this.track(boltGeo, boltMat);

    // 24 radial calibrated index pins around the inner machined bezel lip
    const idxPinGeo = new THREE.BoxGeometry(0.0052, 0.0012, 0.0012);
    const idxPinMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.9,
      roughness: 0.26,
      envMapIntensity: 0.8,
    });
    const idxPins = new THREE.InstancedMesh(idxPinGeo, idxPinMat, 24);
    idxPins.renderOrder = 1;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      _vec3.set(Math.cos(a) * (innerR + 0.0145), 0.0117, Math.sin(a) * (innerR + 0.0145));
      _euler.set(0, -a, 0);
      _quat.setFromEuler(_euler);
      _scale.set(1, 1, 1);
      _mat4.compose(_vec3, _quat, _scale);
      idxPins.setMatrixAt(i, _mat4);
    }
    idxPins.instanceMatrix.needsUpdate = true;
    idxPins.computeBoundingSphere();
    this.portalRoot.add(idxPins);
    this.track(idxPinGeo, idxPinMat);

    // 36 instanced radial machined cooling fins gripping the outer beveled pedestal skirt
    const finGeo = new THREE.BoxGeometry(0.009, 0.0052, 0.0022);
    const finMat = new THREE.MeshStandardMaterial({
      color: 0x2a3648,
      metalness: 0.88,
      roughness: 0.28,
      envMapIntensity: 0.72,
    });
    const fins = new THREE.InstancedMesh(finGeo, finMat, 36);
    fins.renderOrder = 1;
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      _vec3.set(Math.cos(a) * (outerR - 0.0055), 0.0052, Math.sin(a) * (outerR - 0.0055));
      _euler.set(0, -a, 0);
      _quat.setFromEuler(_euler);
      _scale.set(1, 1, 1);
      _mat4.compose(_vec3, _quat, _scale);
      fins.setMatrixAt(i, _mat4);
    }
    fins.instanceMatrix.needsUpdate = true;
    fins.computeBoundingSphere();
    this.portalRoot.add(fins);
    this.track(finGeo, finMat);

    // 4 front-perimeter micro cyan status LEDs seated flush on top bevel
    const ledGeo = new THREE.SphereGeometry(0.0014, 8, 8);
    const ledMat = new THREE.MeshBasicMaterial({ color: 0x38f2ff });
    const leds = new THREE.InstancedMesh(ledGeo, ledMat, 4);
    leds.renderOrder = 2;
    for (let i = 0; i < 4; i++) {
      const a = Math.PI * 0.36 + i * 0.28;
      _vec3.set(Math.cos(a) * (outerR - 0.015), 0.0119, Math.sin(a) * (outerR - 0.015));
      _euler.set(0, 0, 0);
      _quat.setFromEuler(_euler);
      _scale.set(1, 0.55, 1);
      _mat4.compose(_vec3, _quat, _scale);
      leds.setMatrixAt(i, _mat4);
    }
    leds.instanceMatrix.needsUpdate = true;
    leds.computeBoundingSphere();
    this.portalRoot.add(leds);
    this.track(ledGeo, ledMat);
  }

  /** 280 delicate fine dust motes floating tightly inside the volumetric beam cone. */
  private buildInstancedDust(): {
    mesh: THREE.InstancedMesh;
    seeds: Float32Array;
    mat: THREE.MeshBasicMaterial;
  } {
    const geo = new THREE.PlaneGeometry(0.0018, 0.0018);
    const mat = new THREE.MeshBasicMaterial({
      map: this.textures.moteSprite,
      color: 0x62e8ff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, this.dustCount);
    mesh.name = 'beam_dust_particles';
    mesh.renderOrder = 3;
    mesh.frustumCulled = false;

    const seeds = new Float32Array(this.dustCount * 4);
    let s = 9001;
    const rnd = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    for (let i = 0; i < this.dustCount; i++) {
      seeds[i * 4] = 0.015 + rnd() * 0.115; // tightly hugs beam cone!
      seeds[i * 4 + 1] = rnd() * Math.PI * 2;
      seeds[i * 4 + 2] = rnd();
      seeds[i * 4 + 3] = 0.42 + rnd() * 0.75; // tiny fine specks, zero polka dots!
    }
    this.track(geo, mat);
    return { mesh, seeds, mat };
  }

  /** 120 ultra-fine aerodynamic airflow streamlines (hidden by default; toggle in Controls!). */
  private buildAirflowStreamlines(): {
    group: THREE.Group;
    mesh: THREE.InstancedMesh;
    seeds: Float32Array;
  } {
    const group = new THREE.Group();
    group.name = 'airflow_streamlines';
    const geo = new THREE.BoxGeometry(0.022, 0.00038, 0.00038);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, this.streamCount);
    mesh.renderOrder = 4;
    mesh.frustumCulled = false;
    group.add(mesh);
    this.track(geo, mat);

    const seeds = new Float32Array(this.streamCount * 3);
    let s = 31337;
    const rnd = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    for (let i = 0; i < this.streamCount; i++) {
      seeds[i * 3] = rnd(); // progress phase along engine
      seeds[i * 3 + 1] = rnd() * Math.PI * 2; // azimuth
      seeds[i * 3 + 2] = 0.25 + rnd() * 0.72; // normalized radius
    }
    return { group, mesh, seeds };
  }

  /**
   * Builds the complete named cutaway high-bypass dual-spool turbofan hierarchy & 4 Object3D anchors.
   * Features 1,100+ individual twisted airfoil blades/vanes across Fan, OGVs, 3-stage LP Booster,
   * 6-stage HP Compressor, 2-stage HP Turbine, 2-stage LP Turbine, plus wide-chord S-swept
   * GEnx/GE90 fan blades with separate machined titanium leading-edge erosion sheaths.
   */
  private buildNamedCutawayTurbine(): {
    assembly: THREE.Group;
    fanStage1: THREE.Group;
    anchors: Record<CardId, THREE.Object3D>;
  } {
    const assembly = new THREE.Group();
    assembly.name = 'turbine_root';
    assembly.position.set(0, 0.142, 0);
    // Hero 3/4 view angled to reveal the full 22-blade wide-chord fan mouth, compressor, combustor & rear plume
    assembly.rotation.set(0, 0.62, -0.02);

    this.outerShroudGroup.name = 'outer_shroud';
    this.intakeConeGroup.name = 'intake_cone';
    this.fanStage1Group.name = 'fan_stage_1';
    this.compressorGroup.name = 'compressor_stages';
    this.centralShaftGroup.name = 'central_shaft';
    this.combustorGroup.name = 'combustion_chamber';
    this.exhaustGroup.name = 'exhaust_nozzle';

    // Parent combustor bounce light inside combustorGroup so it travels cleanly in Exploded View & never leaks forward
    this.combustorGroup.add(this.combustorLight);

    assembly.add(
      this.outerShroudGroup,
      this.centralShaftGroup,
      this.intakeConeGroup,
      this.fanStage1Group,
      this.compressorGroup,
      this.combustorGroup,
      this.exhaustGroup,
    );

    const populateRadial = (mesh: THREE.InstancedMesh, count: number, offsetAngle = 0) => {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + offsetAngle;
        _euler.set(a, 0, 0);
        _quat.setFromEuler(_euler);
        _vec3.set(0, 0, 0);
        _scale.set(1, 1, 1);
        _mat4.compose(_vec3, _quat, _scale);
        mesh.setMatrixAt(i, _mat4);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    };

    const addPart = (
      parent: THREE.Group,
      geo: THREE.BufferGeometry,
      edgeAngle = 22,
      tier: 'shell' | 'core' | 'blade' | 'sheath' = 'shell',
      brightWire = false,
      solidList: Array<THREE.Mesh | THREE.InstancedMesh> = this.solidHybridParts,
      solidMat: THREE.Material = this.hybridMetalMat,
    ) => {
      const mat =
        tier === 'sheath'
          ? this.holoSheathMat
          : tier === 'blade'
            ? this.holoBladeMat
            : tier === 'core'
              ? this.holoCoreMat
              : this.holoShellMat;
      const m = new THREE.Mesh(geo, mat);
      m.renderOrder = tier === 'core' ? 2 : tier === 'sheath' ? 4 : 3;
      parent.add(m);
      this.track(geo);

      if (edgeAngle > 0) {
        const edgesGeo = new THREE.EdgesGeometry(geo, edgeAngle);
        const line = new THREE.LineSegments(
          edgesGeo,
          brightWire ? this.holoAccentWireMat : this.holoWireMat,
        );
        line.renderOrder = 3;
        parent.add(line);
        this.track(edgesGeo);
      }

      const solid = new THREE.Mesh(geo, solidMat);
      solid.renderOrder = 2;
      solid.visible = false;
      solid.castShadow = true;
      solid.receiveShadow = true;
      parent.add(solid);
      solidList.push(solid);
    };

    const addInstancedBladeRow = (
      parent: THREE.Object3D,
      geo: THREE.BufferGeometry,
      count: number,
      xPos: number,
      holoMat: THREE.ShaderMaterial,
      solidMat: THREE.Material,
      solidBucket: Array<THREE.Mesh | THREE.InstancedMesh>,
      renderOrder = 3,
      offsetAngle = 0,
    ): THREE.Group => {
      const row = new THREE.Group();
      row.position.x = xPos;

      const holo = new THREE.InstancedMesh(geo, holoMat, count);
      holo.renderOrder = renderOrder;
      populateRadial(holo, count, offsetAngle);
      row.add(holo);
      this.holoFadeInstanced.push(holo);

      const metal = new THREE.InstancedMesh(geo, solidMat, count);
      metal.renderOrder = 2;
      metal.visible = false;
      metal.castShadow = true;
      metal.receiveShadow = true;
      populateRadial(metal, count, offsetAngle);
      row.add(metal);
      solidBucket.push(metal);

      parent.add(row);
      this.track(geo);
      return row;
    };

    // --- 1. OUTER_SHROUD (double-walled acoustic nacelle with generous radial clearance over EVERY blade stage!) ---
    const cowlPts: THREE.Vector2[] = [
      new THREE.Vector2(0.0745, -0.124),
      new THREE.Vector2(0.0805, -0.118),
      new THREE.Vector2(0.0855, -0.102),
      new THREE.Vector2(0.0865, -0.070),
      new THREE.Vector2(0.0790, -0.048),
      new THREE.Vector2(0.0650, -0.032),
      new THREE.Vector2(0.0595, -0.010),
      new THREE.Vector2(0.0615, 0.016),
      new THREE.Vector2(0.0650, 0.044),
      new THREE.Vector2(0.0620, 0.074),
      new THREE.Vector2(0.0565, 0.096),
      new THREE.Vector2(0.0440, 0.108),
      new THREE.Vector2(0.0412, 0.100),
      new THREE.Vector2(0.0505, 0.088),
      new THREE.Vector2(0.0540, 0.064),
      new THREE.Vector2(0.0565, 0.040),
      new THREE.Vector2(0.0550, 0.016),
      new THREE.Vector2(0.0535, -0.010),
      new THREE.Vector2(0.0565, -0.034),
      new THREE.Vector2(0.0645, -0.050),
      new THREE.Vector2(0.0755, -0.072),
      new THREE.Vector2(0.0755, -0.108),
      new THREE.Vector2(0.0745, -0.124),
    ];
    // Sculpted thin front acoustic intake nose lip ring ONLY (x = -0.124..-0.112) so ALL 22 wide-chord fan blades stay fully visible!
    const lipRingPts: THREE.Vector2[] = [
      new THREE.Vector2(0.0745, -0.124),
      new THREE.Vector2(0.0805, -0.119),
      new THREE.Vector2(0.0850, -0.112),
      new THREE.Vector2(0.0760, -0.112),
      new THREE.Vector2(0.0745, -0.124),
    ];
    const intakeLipGeo = new THREE.LatheGeometry(lipRingPts, 64);
    intakeLipGeo.rotateZ(-Math.PI / 2);
    intakeLipGeo.computeVertexNormals();
    addPart(this.outerShroudGroup, intakeLipGeo, 20, 'shell', true);

    // Camera-facing panoramic 151° cutaway (phi open -83°..+68° straight toward hero viewer at phi=-7°!)
    const cutPhiStart = Math.PI * 0.38;
    const cutPhiLen = Math.PI * 1.16;
    const cutCowlGeo = new THREE.LatheGeometry(cowlPts, 60, cutPhiStart, cutPhiLen);
    cutCowlGeo.rotateZ(-Math.PI / 2);
    cutCowlGeo.computeVertexNormals();
    addPart(this.outerShroudGroup, cutCowlGeo, 18, 'shell', true);

    // Acoustic rub-strip & front flange rings
    const lipGeos: THREE.BufferGeometry[] = [];
    for (const [lx, lr, lt] of [
      [-0.122, 0.0725, 0.0029],
      [-0.114, 0.080, 0.0018],
      [-0.099, 0.0735, 0.0011], // fan blade-tip abradable rub-strip ring
      [-0.088, 0.0735, 0.0011],
      [-0.078, 0.0825, 0.0019],
    ]) {
      const r = new THREE.TorusGeometry(lr, lt, 10, 64);
      r.rotateY(Math.PI / 2);
      r.translate(lx, 0, 0);
      lipGeos.push(r);
    }
    const mergedLip = mergeGeometries(lipGeos, false);
    lipGeos.forEach((g) => g.dispose());
    if (mergedLip) addPart(this.outerShroudGroup, mergedLip, 0, 'core', true);

    // 36 instanced axial intake flange bolts circling the front fan case (matches real hangar photo!)
    const flangeBoltGeo = new THREE.CylinderGeometry(0.0014, 0.0014, 0.0032, 6);
    flangeBoltGeo.rotateZ(Math.PI / 2);
    flangeBoltGeo.translate(-0.1235, 0.0755, 0);
    addInstancedBladeRow(
      this.outerShroudGroup,
      flangeBoltGeo,
      36,
      0,
      this.holoSheathMat,
      this.hybridSteelMat,
      this.solidSteelParts,
      3,
    );

    // Stiffening ribs, bleed-air manifolds, VIGV actuator pushrods, top pylon mount & accessory gearbox
    const structGeos: THREE.BufferGeometry[] = [];
    for (const [sx, sr] of [
      [-0.072, 0.074],
      [-0.052, 0.064],
      [-0.036, 0.056],
      [-0.020, 0.052],
      [-0.004, 0.050],
      [0.012, 0.051],
      [0.028, 0.054],
      [0.052, 0.060],
      [0.078, 0.056],
      [0.098, 0.044],
    ]) {
      const stRing = new THREE.TorusGeometry(sr, 0.0016, 8, 48);
      stRing.rotateY(Math.PI / 2);
      stRing.translate(sx, 0, 0);
      structGeos.push(stRing);
    }
    for (const angle of [0.7, 1.5, 2.35, 3.2, 4.05, 4.9]) {
      const sy = Math.sin(angle);
      const sz = Math.cos(angle);
      const rib = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.088, sy * 0.081, sz * 0.081),
        new THREE.Vector3(-0.040, sy * 0.066, sz * 0.066),
        new THREE.Vector3(0.015, sy * 0.061, sz * 0.061),
        new THREE.Vector3(0.066, sy * 0.062, sz * 0.062),
        new THREE.Vector3(0.098, sy * 0.052, sz * 0.052),
      ]);
      structGeos.push(new THREE.TubeGeometry(rib, 20, 0.0014, 5, false));
    }
    // Precision machined cutaway trim edge rails + axial flange bolts framing top & lower-front slice seams
    for (const phiEdge of [cutPhiStart, cutPhiStart + cutPhiLen]) {
      const ey = -Math.sin(phiEdge);
      const ez = Math.cos(phiEdge);
      const edgeCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.112, ey * 0.0805, ez * 0.0805),
        new THREE.Vector3(-0.070, ey * 0.081, ez * 0.081),
        new THREE.Vector3(-0.032, ey * 0.061, ez * 0.061),
        new THREE.Vector3(0.016, ey * 0.058, ez * 0.058),
        new THREE.Vector3(0.064, ey * 0.059, ez * 0.059),
        new THREE.Vector3(0.096, ey * 0.053, ez * 0.053),
        new THREE.Vector3(0.106, ey * 0.043, ez * 0.043),
      ]);
      structGeos.push(new THREE.TubeGeometry(edgeCurve, 32, 0.0020, 6, false));
      // Axial flange bolt array running along each cutaway split-line
      for (let bi = 0; bi <= 10; bi++) {
        const pt = edgeCurve.getPoint(bi / 10);
        const fBolt = new THREE.CylinderGeometry(0.0011, 0.0011, 0.0046, 6);
        fBolt.translate(pt.x, pt.y, pt.z);
        structGeos.push(fBolt);
      }
    }
    // 3 stepped circumferential casing flanges with instanced hex bolt rings (compressor, diffuser, turbine)
    for (const [fx, fr, fbCount] of [
      [0.014, 0.0618, 28],
      [0.065, 0.0636, 30],
      [0.095, 0.0568, 26],
    ]) {
      const flRing = new THREE.TorusGeometry(fr, 0.0022, 8, 56);
      flRing.rotateY(Math.PI / 2);
      flRing.translate(fx, 0, 0);
      structGeos.push(flRing);
      const flBoltGeo = new THREE.CylinderGeometry(0.0010, 0.0010, 0.0032, 6);
      flBoltGeo.rotateZ(Math.PI / 2);
      flBoltGeo.translate(fx, fr + 0.0012, 0);
      addInstancedBladeRow(
        this.outerShroudGroup,
        flBoltGeo,
        fbCount,
        0,
        this.holoSheathMat,
        this.hybridSteelMat,
        this.solidSteelParts,
        3,
      );
    }
    // Variable Stator Vane (VSV) actuator rings on HP compressor stages 1-3 + external hydraulic actuator cylinder
    for (const [vx, vr] of [
      [-0.046, 0.0672],
      [-0.034, 0.0628],
      [-0.022, 0.0604],
    ]) {
      const vRing = new THREE.TorusGeometry(vr, 0.0012, 6, 48, cutPhiLen);
      vRing.rotateY(Math.PI / 2);
      vRing.rotateX(-cutPhiStart);
      vRing.translate(vx, 0, 0);
      structGeos.push(vRing);
    }
    const vsvAct = new THREE.CylinderGeometry(0.0036, 0.0036, 0.034, 10);
    vsvAct.rotateZ(Math.PI / 2);
    vsvAct.translate(-0.034, 0.062, -0.032);
    structGeos.push(vsvAct);
    const vsvRod = new THREE.CylinderGeometry(0.0014, 0.0014, 0.048, 8);
    vsvRod.rotateZ(Math.PI / 2);
    vsvRod.translate(-0.030, 0.062, -0.032);
    structGeos.push(vsvRod);

    // 4 Borescope inspection port bosses + 2 forged lifting lugs along upper casing
    for (const [bx, br, ba] of [
      [-0.056, 0.072, 2.2],
      [-0.012, 0.061, 2.4],
      [0.036, 0.065, 2.1],
      [0.078, 0.061, 2.3],
    ]) {
      const boss = new THREE.CylinderGeometry(0.0028, 0.0032, 0.008, 6);
      boss.translate(0, br, 0);
      boss.rotateX(ba);
      boss.translate(bx, 0, 0);
      structGeos.push(boss);
    }
    for (const lx of [-0.066, 0.056]) {
      const lug = new THREE.BoxGeometry(0.012, 0.008, 0.0035);
      lug.translate(lx, lx < 0 ? 0.089 : 0.067, 0.014);
      structGeos.push(lug);
    }

    // Precision CNC-machined top pylon mount with chamfered flange deck, gusset ribs & twin bolt pads
    const topMount = new THREE.BoxGeometry(0.044, 0.0075, 0.022);
    topMount.translate(-0.084, 0.0875, 0);
    structGeos.push(topMount);
    const topDeck = new THREE.BoxGeometry(0.054, 0.0032, 0.030);
    topDeck.translate(-0.084, 0.083, 0);
    structGeos.push(topDeck);
    for (const gx of [-0.098, -0.084, -0.070]) {
      const gus = new THREE.BoxGeometry(0.0035, 0.010, 0.026);
      gus.translate(gx, 0.087, 0);
      structGeos.push(gus);
    }
    const pylonBoltGeo = new THREE.CylinderGeometry(0.0016, 0.0016, 0.003, 6);
    for (const bx of [-0.104, -0.064]) {
      for (const bz of [-0.011, 0.011]) {
        const pb = pylonBoltGeo.clone();
        pb.translate(bx, 0.085, bz);
        structGeos.push(pb);
      }
    }
    pylonBoltGeo.dispose();

    const vigvRail = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.062, 0.058, -0.030),
      new THREE.Vector3(-0.028, 0.054, -0.028),
      new THREE.Vector3(0.008, 0.052, -0.026),
    ]);
    structGeos.push(new THREE.TubeGeometry(vigvRail, 16, 0.0018, 6, false));

    // Twin stainless bleed-air / fuel ducts with machined V-band clamps
    const lowerPipe = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.058, -0.068, 0.024),
      new THREE.Vector3(-0.018, -0.082, 0.034),
      new THREE.Vector3(0.042, -0.072, 0.028),
      new THREE.Vector3(0.084, -0.048, 0.016),
    ]);
    structGeos.push(new THREE.TubeGeometry(lowerPipe, 22, 0.0023, 6, false));
    const auxPipe = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.068, -0.060, -0.034),
      new THREE.Vector3(-0.014, -0.068, -0.042),
      new THREE.Vector3(0.048, -0.062, -0.036),
    ]);
    structGeos.push(new THREE.TubeGeometry(auxPipe, 18, 0.0017, 6, false));

    // Precision finned lower accessory gearbox (AGB) + radial tower shaft + FMU + oil filter + starter-generator
    const gbBody = new THREE.BoxGeometry(0.048, 0.018, 0.024);
    gbBody.translate(-0.032, -0.071, 0.022);
    structGeos.push(gbBody);
    const towerShaft = new THREE.CylinderGeometry(0.0052, 0.0062, 0.024, 10);
    towerShaft.translate(-0.032, -0.055, 0.012);
    towerShaft.rotateX(0.32);
    structGeos.push(towerShaft);
    const gbCapF = new THREE.CylinderGeometry(0.009, 0.009, 0.006, 12);
    gbCapF.rotateZ(Math.PI / 2);
    gbCapF.translate(-0.058, -0.071, 0.022);
    structGeos.push(gbCapF);
    const gbCapR = new THREE.CylinderGeometry(0.008, 0.008, 0.006, 12);
    gbCapR.rotateZ(Math.PI / 2);
    gbCapR.translate(-0.006, -0.071, 0.022);
    structGeos.push(gbCapR);
    // 5 longitudinal machined cooling fins + 2 structural shroud mounting brackets
    for (let f = -2; f <= 2; f++) {
      const fin = new THREE.BoxGeometry(0.042, 0.0032, 0.0018);
      fin.translate(-0.032, -0.0812, 0.022 + f * 0.0044);
      structGeos.push(fin);
    }
    for (const bx of [-0.048, -0.016]) {
      const brk = new THREE.BoxGeometry(0.005, 0.012, 0.016);
      brk.translate(bx, -0.061, 0.019);
      structGeos.push(brk);
    }
    // Side accessory pump / starter-generator drum bolted to gearbox + oil filter canister
    const pump = new THREE.CylinderGeometry(0.0068, 0.0068, 0.022, 12);
    pump.rotateX(Math.PI / 2);
    pump.translate(-0.040, -0.071, 0.038);
    structGeos.push(pump);
    const oilFilter = new THREE.CylinderGeometry(0.0048, 0.0048, 0.014, 12);
    oilFilter.translate(-0.016, -0.074, 0.036);
    structGeos.push(oilFilter);
    const fmuBox = new THREE.BoxGeometry(0.016, 0.010, 0.010);
    fmuBox.translate(-0.048, -0.064, 0.034);
    structGeos.push(fmuBox);

    const mergedStruct = mergeGeometries(structGeos, false);
    structGeos.forEach((g) => g.dispose());
    if (mergedStruct) addPart(this.outerShroudGroup, mergedStruct, 24, 'shell', true);

    // --- 2. CENTRAL_SHAFT (concentric dual-spool LP shaft + ribbed HP drum + 2 roller bearing cages) ---
    const shaftGeos: THREE.BufferGeometry[] = [];
    const lpShaft = new THREE.CylinderGeometry(0.0082, 0.0072, 0.255, 22);
    lpShaft.rotateZ(Math.PI / 2);
    lpShaft.translate(-0.002, 0, 0);
    shaftGeos.push(lpShaft);
    const hpDrum = new THREE.CylinderGeometry(0.0158, 0.0146, 0.118, 26);
    hpDrum.rotateZ(Math.PI / 2);
    hpDrum.translate(0.015, 0, 0);
    shaftGeos.push(hpDrum);
    // Labyrinth seal knife-edge collars & disk webs
    for (const [rx, rr] of [
      [-0.088, 0.023],
      [-0.070, 0.021],
      [-0.054, 0.019],
      [-0.038, 0.0185],
      [-0.022, 0.018],
      [-0.006, 0.0175],
      [0.010, 0.0175],
      [0.026, 0.0175],
      [0.066, 0.017],
      [0.092, 0.016],
      [0.112, 0.0145],
    ]) {
      const collar = new THREE.TorusGeometry(rr, 0.0019, 8, 28);
      collar.rotateY(Math.PI / 2);
      collar.translate(rx, 0, 0);
      shaftGeos.push(collar);
    }
    const mergedShaft = mergeGeometries(shaftGeos, false);
    shaftGeos.forEach((g) => g.dispose());
    if (mergedShaft) addPart(this.centralShaftGroup, mergedShaft, 0, 'core');

    // 2 Exposed rotating roller bearing cages with 16 instanced steel balls visible in cutaway!
    const ballGeo = new THREE.SphereGeometry(0.0023, 8, 8);
    ballGeo.translate(0, 0.0128, 0);
    for (const bx of [-0.076, 0.068]) {
      const cage = addInstancedBladeRow(
        this.centralShaftGroup,
        ballGeo.clone(),
        16,
        bx,
        this.holoSheathMat,
        this.hybridSteelMat,
        this.solidSteelParts,
        4,
      );
      this.bearingCages.push(cage);
    }
    ballGeo.dispose();

    // --- 3. INTAKE_CONE (ogive spinner + double-width painted spiral swirl + 22 retainer clip tabs!) ---
    const spinnerPts: THREE.Vector2[] = [
      new THREE.Vector2(0.0008, -0.148),
      new THREE.Vector2(0.0085, -0.136),
      new THREE.Vector2(0.0165, -0.120),
      new THREE.Vector2(0.0225, -0.104),
      new THREE.Vector2(0.0255, -0.096),
      new THREE.Vector2(0.0265, -0.088),
      new THREE.Vector2(0.0245, -0.078),
    ];
    const spinnerGeo = new THREE.LatheGeometry(spinnerPts, 40);
    spinnerGeo.rotateZ(-Math.PI / 2);
    spinnerGeo.computeVertexNormals();
    addPart(
      this.intakeConeGroup,
      spinnerGeo,
      18,
      'blade',
      true,
      this.solidSpinnerParts,
      this.hybridSpinnerMat,
    );

    // Bold painted spiral rotation-safety swirl sampled EXACTLY along spinnerPts surface (zero gap, zero floating!)
    const sampleSpinnerR = (x: number): number => {
      for (let k = 0; k < spinnerPts.length - 1; k++) {
        const x0 = spinnerPts[k].y;
        const r0 = spinnerPts[k].x;
        const x1 = spinnerPts[k + 1].y;
        const r1 = spinnerPts[k + 1].x;
        if (x >= x0 && x <= x1) {
          const f = (x - x0) / Math.max(0.0001, x1 - x0);
          return THREE.MathUtils.lerp(r0, r1, f);
        }
      }
      return spinnerPts[0].x;
    };
    const spiralPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 48; i++) {
      const t = i / 48;
      const x = THREE.MathUtils.lerp(-0.145, -0.100, t);
      const r = sampleSpinnerR(x) + 0.00045;
      const a = t * Math.PI * 3.1;
      spiralPts.push(new THREE.Vector3(x, Math.sin(a) * r, Math.cos(a) * r));
    }
    const spiralCurve = new THREE.CatmullRomCurve3(spiralPts);
    const spiralGeo = new THREE.TubeGeometry(spiralCurve, 48, 0.00145, 6, false);
    const spiralHolo = new THREE.Mesh(spiralGeo, this.holoSheathMat);
    spiralHolo.renderOrder = 4;
    this.intakeConeGroup.add(spiralHolo);
    this.holoFadeInstanced.push(spiralHolo);
    const spiralSolid = new THREE.Mesh(spiralGeo, this.hybridSwirlMat);
    spiralSolid.renderOrder = 3;
    spiralSolid.visible = false;
    this.intakeConeGroup.add(spiralSolid);
    this.solidSwirlParts.push(spiralSolid);
    this.track(spiralGeo);

    // Machined titanium nose tip cap collar
    const tipCapGeo = new THREE.ConeGeometry(0.0036, 0.006, 16);
    tipCapGeo.rotateZ(Math.PI / 2);
    tipCapGeo.translate(-0.1465, 0, 0);
    addPart(this.intakeConeGroup, tipCapGeo, 0, 'sheath', false, this.solidSteelParts, this.hybridSteelMat);

    // 22 radial spinner base retainer clip tabs matching the inspection flange in the real photo!
    const clipGeo = new THREE.BoxGeometry(0.0056, 0.0036, 0.0036);
    clipGeo.translate(-0.098, 0.0252, 0);
    addInstancedBladeRow(
      this.intakeConeGroup,
      clipGeo,
      22,
      0,
      this.holoSheathMat,
      this.hybridRetainerMat,
      this.solidRetainerParts,
      4,
    );

    // 8 recessed flush hex bolts around the spinner base flange collar
    const spinnerBoltGeo = new THREE.CylinderGeometry(0.0014, 0.0014, 0.0024, 6);
    spinnerBoltGeo.rotateZ(Math.PI / 2);
    spinnerBoltGeo.translate(-0.1015, 0.0248, 0);
    addInstancedBladeRow(
      this.intakeConeGroup,
      spinnerBoltGeo,
      8,
      0,
      this.holoSheathMat,
      this.hybridSteelMat,
      this.solidSteelParts,
      4,
    );

    // --- 4. FAN_STAGE_1 (22 WIDE-CHORD S-SWEPT GEnx/GE90 BLADES + 22 TITANIUM LEADING-EDGE SHEATHS!) ---
    const fanCount = 22;
    const fanGroup = new THREE.Group();
    fanGroup.name = 'fan_rotor_disk';
    fanGroup.position.x = -0.098;
    this.fanStage1Group.add(fanGroup);

    // Machined fan hub disk behind spinner collar + 22 blade-root retention pins
    const hubGeo = new THREE.CylinderGeometry(0.025, 0.027, 0.022, 32);
    hubGeo.rotateZ(Math.PI / 2);
    addPart(fanGroup, hubGeo, 22, 'core', true);

    const pinGeo = new THREE.CylinderGeometry(0.0011, 0.0011, 0.004, 6);
    pinGeo.translate(0, 0.026, 0);
    addInstancedBladeRow(
      fanGroup,
      pinGeo,
      fanCount,
      0.007,
      this.holoSheathMat,
      this.hybridSteelMat,
      this.solidSteelParts,
      4,
    );

    // 22 wide-chord S-swept composite blades
    const wideBladeGeo = createWideChordSweptBlade(0.0245, 0.0722, 0.0155, 0.0215, 1, 1.0, 0.0024);
    addInstancedBladeRow(
      fanGroup,
      wideBladeGeo,
      fanCount,
      0,
      this.holoBladeMat,
      this.hybridCarbonBladeMat,
      this.solidCarbonParts,
      3,
    );

    // 22 separate bright machined titanium leading-edge erosion sheaths wrapping every S-curve!
    const sheathGeo = createLeadingEdgeSheath(0.0245, 0.0723, 0.0155, 0.0215, 1, 1.0, 0.00265);
    addInstancedBladeRow(
      fanGroup,
      sheathGeo,
      fanCount,
      0,
      this.holoSheathMat,
      this.hybridTitaniumEdgeMat,
      this.solidTitaniumParts,
      4,
    );

    // 22 interlocking blade root dovetail platforms ringing the hub
    const rootPlatGeo = createBladeRootPlatform(0.0242);
    addInstancedBladeRow(
      fanGroup,
      rootPlatGeo,
      fanCount,
      0,
      this.holoCoreMat,
      this.hybridMetalMat,
      this.solidHybridParts,
      3,
      Math.PI / fanCount,
    );

    // Subtle high-RPM optical tip motion-blur ring hugging inside containment case
    const blurGeo = new THREE.RingGeometry(0.064, 0.0725, 48);
    blurGeo.rotateY(Math.PI / 2);
    this.fanBlurRing = new THREE.Mesh(blurGeo, this.fanBlurMat);
    this.fanBlurRing.renderOrder = 2;
    fanGroup.add(this.fanBlurRing);
    this.track(blurGeo);

    // --- 4B. CORE FLOW SPLITTER, 40 BYPASS OGVs & 3-STAGE LP BOOSTER (zero hollow void behind fan!) ---
    // Orientation fixed: bottom radius (0.0445) faces front (-X) matching splitterLipGeo at x=-0.0845!
    const splitterGeo = new THREE.CylinderGeometry(0.0485, 0.0445, 0.024, 48, 1, true);
    splitterGeo.rotateZ(-Math.PI / 2);
    splitterGeo.translate(-0.073, 0, 0);
    addPart(this.fanStage1Group, splitterGeo, 18, 'core', true);

    const splitterLipGeo = new THREE.TorusGeometry(0.0445, 0.0014, 8, 48);
    splitterLipGeo.rotateY(Math.PI / 2);
    splitterLipGeo.translate(-0.0845, 0, 0);
    addPart(this.fanStage1Group, splitterLipGeo, 0, 'sheath', true);

    // 40 Wide Cambered Bypass Outlet Guide Vanes (OGVs) clearly visible right through the fan blades!
    const ogvGeo = createTwistedAirfoilBlade(0.045, 0.073, 0.0115, 0.011, -1, -0.003, 0.0014, 0.16);
    addInstancedBladeRow(
      this.fanStage1Group,
      ogvGeo,
      40,
      -0.071,
      this.holoShellMat,
      this.hybridMetalMat,
      this.solidHybridParts,
      2,
    );

    // 3-Stage LP Booster Compressor spinning inside splitter lip on LP spool (32 -> 36 -> 42 blades)
    const boosterCounts = [32, 36, 42];
    for (let b = 0; b < 3; b++) {
      const bx = -0.079 + b * 0.0078;
      const bOut = 0.0432 - b * 0.0022;
      const brGeo = createTwistedAirfoilBlade(0.021, bOut, 0.0068, 0.0058, 1, 0, 0.0011, 0.16);
      const bRow = addInstancedBladeRow(
        this.compressorGroup,
        brGeo,
        boosterCounts[b],
        bx,
        this.holoCoreMat,
        this.hybridTitaniumEdgeMat,
        this.solidTitaniumParts,
        3,
      );
      this.boosterRotors.push(bRow);

      const bsGeo = createTwistedAirfoilBlade(0.0215, bOut + 0.001, 0.0052, 0.0046, -1, 0, 0.0009, 0.14);
      addInstancedBladeRow(
        this.compressorGroup,
        bsGeo,
        boosterCounts[b] - 4,
        bx + 0.0039,
        this.holoShellMat,
        this.hybridMetalMat,
        this.solidHybridParts,
        2,
      );
    }

    // --- 5. COMPRESSOR_STAGES (6 ultra-dense HP rotor stages + drum spacers + 6 opposite-pitch stators!) ---
    const stageCounts = [36, 42, 48, 54, 60, 68];
    const drumGeos: THREE.BufferGeometry[] = [];
    for (let s = 0; s < 6; s++) {
      const outerR = 0.049 - s * 0.0031;
      const sx = -0.052 + s * 0.0118;

      // Stepped inter-stage rotor drum spacer (zero gap between blade roots and shaft)
      const drumR = 0.0172 + s * 0.0005;
      const spacer = new THREE.CylinderGeometry(drumR, drumR + 0.0004, 0.0108, 28);
      spacer.rotateZ(Math.PI / 2);
      spacer.translate(sx + 0.003, 0, 0);
      drumGeos.push(spacer);

      // Spinning HP rotor disk (36 -> 68 blades!)
      const rBladeGeo = createTwistedAirfoilBlade(
        drumR - 0.0006,
        outerR,
        0.0068 - s * 0.0004,
        0.0056 - s * 0.0003,
        1,
        0,
        0.0011,
        0.16,
      );
      const rotorRow = addInstancedBladeRow(
        this.compressorGroup,
        rBladeGeo,
        stageCounts[s],
        sx,
        this.holoCoreMat,
        this.hybridTitaniumEdgeMat,
        this.solidTitaniumParts,
        3,
      );
      this.compRotors.push(rotorRow);

      // Opposite-pitch stationary stator ring between rotor stages
      const sBladeGeo = createTwistedAirfoilBlade(
        drumR + 0.0004,
        outerR + 0.0018,
        0.0052 - s * 0.0003,
        0.0046 - s * 0.0002,
        -1,
        0,
        0.0009,
        0.15,
      );
      addInstancedBladeRow(
        this.compressorGroup,
        sBladeGeo,
        stageCounts[s] - 6,
        sx + 0.0058,
        this.holoShellMat,
        this.hybridMetalMat,
        this.solidHybridParts,
        2,
      );

      // Thin outer stator casing shroud ring
      const shRing = new THREE.TorusGeometry(outerR + 0.0022, 0.0009, 6, 40);
      shRing.rotateY(Math.PI / 2);
      shRing.translate(sx + 0.0058, 0, 0);
      drumGeos.push(shRing);
    }
    const mergedDrums = mergeGeometries(drumGeos, false);
    drumGeos.forEach((g) => g.dispose());
    if (mergedDrums) addPart(this.compressorGroup, mergedDrums, 22, 'core');

    // --- 6. COMBUSTION_CHAMBER (Ultra-detailed SiC annular liner + TBC heat shields + 18 twin-orifice swirl-cup injectors + pre-diffuser + 3 cooling rows + 2 igniters + 4 EGT probes + volumetric flames!) ---
    // 6A. Machined double-walled annular outer/inner liner barrels (matches camera-facing cutaway!)
    const linerOuterProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.0445, 0.018),
      new THREE.Vector2(0.0488, 0.026),
      new THREE.Vector2(0.0498, 0.044),
      new THREE.Vector2(0.0455, 0.056),
      new THREE.Vector2(0.0398, 0.0635),
    ];
    const outerLinerGeo = new THREE.LatheGeometry(linerOuterProfile, 56, cutPhiStart, cutPhiLen);
    outerLinerGeo.rotateZ(-Math.PI / 2);
    outerLinerGeo.computeVertexNormals();
    addPart(this.combustorGroup, outerLinerGeo, 20, 'core', true);

    const linerInnerProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.0245, 0.018),
      new THREE.Vector2(0.0218, 0.030),
      new THREE.Vector2(0.0212, 0.046),
      new THREE.Vector2(0.0205, 0.0635),
    ];
    const innerLinerGeo = new THREE.LatheGeometry(linerInnerProfile, 52);
    innerLinerGeo.rotateZ(-Math.PI / 2);
    innerLinerGeo.computeVertexNormals();
    addPart(this.combustorGroup, innerLinerGeo, 20, 'core', true);

    // 6A-2. Forward pre-diffuser heat-shield bulkhead dome & 3 stepped Inconel TBC heat-shield bands
    const bulkheadGeo = new THREE.RingGeometry(0.0245, 0.0452, 48, 1);
    bulkheadGeo.rotateY(Math.PI / 2);
    bulkheadGeo.translate(0.0185, 0, 0);
    addPart(this.combustorGroup, bulkheadGeo, 18, 'core', true, this.solidCopperParts, this.hybridCopperMat);

    const tbcGeos: THREE.BufferGeometry[] = [];
    for (const [tx, tr, tw] of [
      [0.0285, 0.0472, 0.0042],
      [0.0395, 0.0482, 0.0042],
      [0.0505, 0.0462, 0.0040],
    ]) {
      const band = new THREE.CylinderGeometry(tr, tr, tw, 44, 1, true, cutPhiStart, cutPhiLen);
      band.rotateZ(-Math.PI / 2);
      band.translate(tx, 0, 0);
      tbcGeos.push(band);
    }
    const mergedTbc = mergeGeometries(tbcGeos, false);
    tbcGeos.forEach((g) => g.dispose());
    if (mergedTbc) {
      addPart(this.combustorGroup, mergedTbc, 0, 'core', false, this.solidCopperParts, this.hybridCopperMat);
    }

    // 3 staggered rows of flush dilution / primary / effusion air cooling port grommets along the solid outer liner arc
    // Note: LatheGeometry(... cutPhiStart=2.08, cutPhiLen=2π-2.02).rotateZ(-π/2) leaves solid metal in a ∈ [3.65, 7.91] (gap in [1.63, 3.65]).
    const portRingProto = new THREE.TorusGeometry(0.0017, 0.00048, 6, 12);
    portRingProto.rotateX(Math.PI / 2); // lie flush tangent to cylindrical liner wall
    const outerPortGeos: THREE.BufferGeometry[] = [];
    for (const [px, pr, phaseOff] of [
      [0.029, 0.0488, 0],
      [0.039, 0.0498, Math.PI / 36],
      [0.050, 0.0470, 0],
    ]) {
      for (let i = 0; i < 36; i++) {
        const a = ((i / 36) * Math.PI * 2 + phaseOff) % (Math.PI * 2);
        // Skip the camera-facing cutaway opening so no grommets float in mid-air
        if (a > 1.56 && a < 3.72) continue;
        const p = portRingProto.clone();
        p.translate(0, pr, 0);
        p.rotateX(a);
        p.translate(px, 0, 0);
        outerPortGeos.push(p);
      }
    }
    portRingProto.dispose();
    const mergedOuterPorts = mergeGeometries(outerPortGeos, false);
    outerPortGeos.forEach((g) => g.dispose());
    if (mergedOuterPorts) {
      addPart(this.combustorGroup, mergedOuterPorts, 22, 'core', true, this.solidSteelParts, this.hybridSteelMat);
    }

    // 2 staggered rows of 24 inner liner film-cooling louver port rings (inner liner is full 360°)
    const innerPortGeo = new THREE.TorusGeometry(0.0013, 0.00038, 6, 10);
    innerPortGeo.rotateX(Math.PI / 2);
    innerPortGeo.translate(0, 0.0218, 0);
    for (const [px, off] of [
      [0.033, 0],
      [0.047, Math.PI / 24],
    ]) {
      addInstancedBladeRow(
        this.combustorGroup,
        innerPortGeo.clone(),
        24,
        px,
        this.holoSheathMat,
        this.hybridCopperMat,
        this.solidCopperParts,
        3,
        off,
      );
    }
    innerPortGeo.dispose();

    // 6B. Dual-rail stainless fuel manifolds + 18 precision twin-orifice swirl-cup injectors + hex union nuts + 2 igniters + 4 EGT probes
    const nozzleGeos: THREE.BufferGeometry[] = [];
    // Primary & secondary pilot fuel manifold rings
    const manifoldPrimary = new THREE.TorusGeometry(0.0532, 0.0016, 8, 56);
    manifoldPrimary.rotateY(Math.PI / 2);
    manifoldPrimary.translate(0.0210, 0, 0);
    nozzleGeos.push(manifoldPrimary);

    const manifoldPilot = new THREE.TorusGeometry(0.0518, 0.0011, 8, 56);
    manifoldPilot.rotateY(Math.PI / 2);
    manifoldPilot.translate(0.0245, 0, 0);
    nozzleGeos.push(manifoldPilot);

    const domeFlange = new THREE.TorusGeometry(0.0355, 0.0024, 8, 52);
    domeFlange.rotateY(Math.PI / 2);
    domeFlange.translate(0.0222, 0, 0);
    nozzleGeos.push(domeFlange);

    const innerDomeRing = new THREE.TorusGeometry(0.0246, 0.0016, 8, 48);
    innerDomeRing.rotateY(Math.PI / 2);
    innerDomeRing.translate(0.0195, 0, 0);
    nozzleGeos.push(innerDomeRing);

    // 2 twin-spark ceramic igniter plugs seated firmly on the solid outer liner near cutaway rims + braided high-tension leads
    const copperDetailGeos: THREE.BufferGeometry[] = [];
    for (const ia of [3.85, 1.15]) {
      const ign = new THREE.CylinderGeometry(0.0019, 0.0023, 0.015, 8);
      ign.translate(0, 0.0515, 0);
      ign.rotateX(ia);
      ign.translate(0.033, 0, 0);
      nozzleGeos.push(ign);

      const hexNut = new THREE.CylinderGeometry(0.0032, 0.0032, 0.0032, 6);
      hexNut.translate(0, 0.057, 0);
      hexNut.rotateX(ia);
      hexNut.translate(0.033, 0, 0);
      copperDetailGeos.push(hexNut);

      const sy = Math.cos(ia);
      const sz = Math.sin(ia);
      const leadCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.033, sy * 0.059, sz * 0.059),
        new THREE.Vector3(0.025, sy * 0.060, sz * 0.060),
        new THREE.Vector3(0.015, sy * 0.063, sz * 0.063),
      ]);
      copperDetailGeos.push(new THREE.TubeGeometry(leadCurve, 12, 0.0011, 6, false));
    }

    // 4 radial EGT thermocouple & chamber pressure sensor probe bosses seated on the solid outer liner arc
    for (const pa of [4.25, 4.95, 5.75, 0.85]) {
      const probe = new THREE.CylinderGeometry(0.0013, 0.0017, 0.014, 8);
      probe.translate(0, 0.050, 0);
      probe.rotateX(pa);
      probe.translate(0.056, 0, 0);
      copperDetailGeos.push(probe);
      const collar = new THREE.CylinderGeometry(0.0026, 0.0026, 0.0028, 6);
      collar.translate(0, 0.056, 0);
      collar.rotateX(pa);
      collar.translate(0.056, 0, 0);
      nozzleGeos.push(collar);
    }

    // Double-layered feathered volumetric swirl-flame plumes across 18 twin-orifice burners
    const burnerCount = 18;
    const flameGeos: THREE.BufferGeometry[] = [];
    for (let i = 0; i < burnerCount; i++) {
      // Right-handed rotateX(a) maps (0, r, 0) -> (0, cos(a)*r, sin(a)*r)
      const a = (i / burnerCount) * Math.PI * 2;
      // Radial fuel injector stem connecting primary manifold (r=0.0532) cleanly into swirl-cup dome (r=0.0345)
      const stem = new THREE.CylinderGeometry(0.0011, 0.0014, 0.019, 6);
      stem.translate(0, 0.0435, 0);
      stem.rotateX(a);
      stem.translate(0.0210, 0, 0);
      nozzleGeos.push(stem);

      // Machined hex union nut at outer manifold junction
      const nut = new THREE.CylinderGeometry(0.0022, 0.0022, 0.0024, 6);
      nut.translate(0, 0.0522, 0);
      nut.rotateX(a);
      nut.translate(0.0210, 0, 0);
      nozzleGeos.push(nut);

      // Sculpted flared swirl-cup diffuser cone pointing aft (+X) into the combustion liner
      const cup = new THREE.CylinderGeometry(0.0044, 0.0020, 0.0085, 10, 1, false);
      cup.rotateZ(-Math.PI / 2);
      cup.translate(0.0260, 0.0345, 0);
      cup.rotateX(a);
      nozzleGeos.push(cup);

      // Copper-alloy pilot nozzle tip inside swirl cup
      const pilotTip = new THREE.CylinderGeometry(0.0016, 0.0012, 0.0042, 8);
      pilotTip.rotateZ(-Math.PI / 2);
      pilotTip.translate(0.0235, 0.0345, 0);
      pilotTip.rotateX(a);
      copperDetailGeos.push(pilotTip);

      // Outer turbulent volumetric flame envelope firing cleanly from swirl cup into HP Turbine NGVs
      const outerJet = new THREE.ConeGeometry(0.0074, 0.036, 12, 1, true);
      outerJet.rotateZ(Math.PI / 2); // tip at -X (swirl cup), flare aft (+X)
      outerJet.translate(0.046, 0.0345, 0);
      outerJet.rotateX(a);

      // Tight incandescent inner stoichiometric jet core nested cleanly inside
      const innerJet = new THREE.ConeGeometry(0.0038, 0.026, 10, 1, true);
      innerJet.rotateZ(Math.PI / 2);
      innerJet.translate(0.041, 0.0345, 0);
      innerJet.rotateX(a);

      flameGeos.push(outerJet, innerJet);
      if (i === 1) {
        const anomalyGeo = outerJet.clone();
        anomalyGeo.scale(1.06, 1.06, 1.06);
        this.anomalyCanMesh = new THREE.Mesh(anomalyGeo, this.anomalyCanMat);
        this.anomalyCanMesh.renderOrder = 4;
        this.combustorGroup.add(this.anomalyCanMesh);
        this.track(anomalyGeo);
      }
    }

    const mergedCopper = mergeGeometries(copperDetailGeos, false);
    copperDetailGeos.forEach((g) => g.dispose());
    if (mergedCopper) {
      addPart(this.combustorGroup, mergedCopper, 20, 'core', true, this.solidCopperParts, this.hybridCopperMat);
    }

    const mergedNozzles = mergeGeometries(nozzleGeos, false);
    nozzleGeos.forEach((g) => g.dispose());
    if (mergedNozzles) addPart(this.combustorGroup, mergedNozzles, 24, 'core', true, this.solidSteelParts, this.hybridSteelMat);

    const mergedFlame = mergeGeometries(flameGeos, false);
    flameGeos.forEach((g) => g.dispose());
    if (mergedFlame) {
      const flameMesh = new THREE.Mesh(mergedFlame, this.combustorMat);
      flameMesh.renderOrder = 3;
      this.combustorGroup.add(flameMesh);
      this.track(mergedFlame);
    }

    // --- 7. EXHAUST_NOZZLE (2 HP + 2 LP shrouded turbine stages + 3 NGVs + 16-petal chevron nozzle!) ---
    const hpCounts = [38, 44];
    for (let s = 0; s < 2; s++) {
      const hx = 0.068 + s * 0.0105;
      const ngvGeo = createTwistedAirfoilBlade(0.0155, 0.038 + s * 0.002, 0.0055, 0.005, 1, 0, 0.001, 0.18);
      addInstancedBladeRow(
        this.exhaustGroup,
        ngvGeo,
        36 + s * 4,
        hx - 0.0045,
        this.holoShellMat,
        this.hybridMetalMat,
        this.solidHybridParts,
        2,
      );
      const hpGeo = createTwistedAirfoilBlade(0.015, 0.039 + s * 0.0025, 0.0064, 0.0058, -1, 0, 0.0011, 0.18);
      const hpRow = addInstancedBladeRow(
        this.exhaustGroup,
        hpGeo,
        hpCounts[s],
        hx,
        this.holoCoreMat,
        this.hybridTitaniumEdgeMat,
        this.solidTitaniumParts,
        3,
      );
      this.hpTurbineStages.push(hpRow);
    }

    const lpCounts = [48, 54];
    for (let s = 0; s < 2; s++) {
      const lx = 0.090 + s * 0.0115;
      const lpNgvGeo = createTwistedAirfoilBlade(0.016, 0.0365 + s * 0.0008, 0.0058, 0.0054, -1, 0, 0.001, 0.15);
      addInstancedBladeRow(
        this.exhaustGroup,
        lpNgvGeo,
        44,
        lx - 0.005,
        this.holoShellMat,
        this.hybridMetalMat,
        this.solidHybridParts,
        2,
      );
      const lpGeo = createTwistedAirfoilBlade(0.0155, 0.0368 + s * 0.0006, 0.0065, 0.006, 1, 0, 0.0011, 0.16);
      const lpRow = addInstancedBladeRow(
        this.exhaustGroup,
        lpGeo,
        lpCounts[s],
        lx,
        this.holoBladeMat,
        this.hybridMetalMat,
        this.solidHybridParts,
        3,
      );
      this.lpTurbineStages.push(lpRow);
    }

    // --- 7B. PRECISION DOUBLE-WALLED CONVERGENT EXHAUST NOZZLE, 12 RADIAL AIRFOIL STRUTS, 16 SCALLOPED CHEVRONS & RIBBED TAILCONE ---
    const exhGeos: THREE.BufferGeometry[] = [];
    // Closed double-walled LatheGeometry convergent nozzle — reversed CCW profile so outer wall faces OUTWARD & inner wall faces INWARD!
    const nozzleProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.0395, 0.095),
      new THREE.Vector2(0.0415, 0.095),
      new THREE.Vector2(0.0405, 0.101),
      new THREE.Vector2(0.0335, 0.118),
      new THREE.Vector2(0.0272, 0.134),
      new THREE.Vector2(0.0252, 0.134),
      new THREE.Vector2(0.0315, 0.118),
      new THREE.Vector2(0.0385, 0.101),
      new THREE.Vector2(0.0395, 0.095),
    ];
    const nozzleLathe = new THREE.LatheGeometry(nozzleProfile, 56);
    nozzleLathe.rotateZ(-Math.PI / 2);
    nozzleLathe.computeVertexNormals();
    exhGeos.push(nozzleLathe);

    // Machined rear exhaust mounting flange collar + inner mixer ring
    const rearFlange = new THREE.TorusGeometry(0.0408, 0.0022, 8, 56);
    rearFlange.rotateY(Math.PI / 2);
    rearFlange.translate(0.096, 0, 0);
    exhGeos.push(rearFlange);

    const mixerRing = new THREE.TorusGeometry(0.0264, 0.0014, 8, 48);
    mixerRing.rotateY(Math.PI / 2);
    mixerRing.translate(0.134, 0, 0);
    exhGeos.push(mixerRing);

    // Ribbed supersonic inner tailcone (closed smooth lathe with zero center seam bleed)
    const tailconeProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.0175, 0.094),
      new THREE.Vector2(0.0218, 0.104),
      new THREE.Vector2(0.0212, 0.114),
      new THREE.Vector2(0.0182, 0.128),
      new THREE.Vector2(0.0132, 0.146),
      new THREE.Vector2(0.0072, 0.162),
      new THREE.Vector2(0.0005, 0.175),
    ];
    const spikeGeo = new THREE.LatheGeometry(tailconeProfile, 40);
    spikeGeo.rotateZ(-Math.PI / 2);
    spikeGeo.computeVertexNormals();
    exhGeos.push(spikeGeo);

    // 3 chamfered stiffening rings ringing the supersonic tailcone
    for (const [rx, rr] of [
      [0.112, 0.0216],
      [0.128, 0.0184],
      [0.146, 0.0134],
    ]) {
      const tr = new THREE.TorusGeometry(rr, 0.0008, 6, 36);
      tr.rotateY(Math.PI / 2);
      tr.translate(rx, 0, 0);
      exhGeos.push(tr);
    }

    // 12 precision radial exhaust frame struts radiating STRAIGHT outward from hub (r=0.017) to nozzle frame (r=0.036)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const strut = new THREE.BoxGeometry(0.012, 0.0195, 0.0018);
      strut.translate(0, 0.0268, 0);
      strut.rotateX(a);
      strut.translate(0.108, 0, 0);
      exhGeos.push(strut);
    }

    const mergedExh = mergeGeometries(exhGeos, false);
    exhGeos.forEach((g) => g.dispose());
    if (mergedExh) addPart(this.exhaustGroup, mergedExh, 22, 'core', true);

    // 16 sculpted overlapping beveled chevron nozzle petals (InstancedMesh avoids mixing non-indexed ExtrudeGeometry into mergeGeometries)
    const petalShape = new THREE.Shape();
    petalShape.moveTo(-0.0052, 0);
    petalShape.lineTo(0.0052, 0);
    petalShape.lineTo(0.0008, 0.0158);
    petalShape.lineTo(-0.0008, 0.0158);
    petalShape.closePath();
    const petalGeo = new THREE.ExtrudeGeometry(petalShape, {
      depth: 0.0012,
      bevelEnabled: true,
      bevelThickness: 0.0003,
      bevelSize: 0.00025,
      bevelSegments: 1,
    });
    petalGeo.translate(0, 0, -0.0006);
    // width -> Z (tangential), length -> +X (aft), thickness -> Y (radial), inward convergent slope (-0.19 rad)
    petalGeo.rotateY(Math.PI / 2);
    petalGeo.rotateZ(-Math.PI / 2 - 0.19);
    petalGeo.translate(0.1325, 0.0265, 0);
    addInstancedBladeRow(
      this.exhaustGroup,
      petalGeo,
      16,
      0,
      this.holoSheathMat,
      this.hybridTitaniumEdgeMat,
      this.solidTitaniumParts,
      3,
    );

    // 16 chevron actuator micro-fairings ringing the exhaust mixer lip
    const chevActGeo = new THREE.BoxGeometry(0.007, 0.0022, 0.0024);
    chevActGeo.translate(0.129, 0.0282, 0);
    addInstancedBladeRow(
      this.exhaustGroup,
      chevActGeo,
      16,
      0,
      this.holoSheathMat,
      this.hybridSteelMat,
      this.solidSteelParts,
      3,
    );

    // 24 instanced rear exhaust flange bolts circling x=0.096
    const rearBoltGeo = new THREE.CylinderGeometry(0.0011, 0.0011, 0.0028, 6);
    rearBoltGeo.rotateZ(Math.PI / 2);
    rearBoltGeo.translate(0.096, 0.0414, 0);
    addInstancedBladeRow(
      this.exhaustGroup,
      rearBoltGeo,
      24,
      0,
      this.holoSheathMat,
      this.hybridSteelMat,
      this.solidSteelParts,
      3,
    );

    // --- 7C. REAL VOLUMETRIC EXHAUST HEAT PLUME, SOLID MACH SHOCK DIAMONDS & 110 BILLOWING SMOKE PUFFS ---
    // Outer feathered jet heat plume anchored flush inside the 16 scalloped chevrons (x = 0.133 -> 0.36)
    const outerPlumeGeo = new THREE.CylinderGeometry(0.0245, 0.0085, 0.225, 36, 20, true);
    // Flip UV.y so 0 is at nozzle lip (front -X) and 1 is at aft tip (+X)
    outerPlumeGeo.rotateZ(Math.PI / 2);
    outerPlumeGeo.translate(0.245, 0, 0);
    const outerPlume = new THREE.Mesh(outerPlumeGeo, this.exhaustPlumeMat);
    outerPlume.name = 'exhaust_heat_plume';
    outerPlume.renderOrder = 3;
    this.exhaustGroup.add(outerPlume);
    this.track(outerPlumeGeo);

    // Tight bright incandescent core exhaust jet hugging the tailcone apex
    const innerPlumeGeo = new THREE.CylinderGeometry(0.0155, 0.0032, 0.145, 28, 16, true);
    innerPlumeGeo.rotateZ(Math.PI / 2);
    innerPlumeGeo.translate(0.205, 0, 0);
    const innerPlume = new THREE.Mesh(innerPlumeGeo, this.exhaustInnerPlumeMat);
    innerPlume.name = 'exhaust_mach_core';
    innerPlume.renderOrder = 3;
    this.exhaustGroup.add(innerPlume);
    this.track(innerPlumeGeo);

    // 4 solid volumetric Mach shock-diamond bicone nodes centered on the exhaust axis (ZERO floating hollow O-rings!)
    const nodeSpecs: Array<[number, number, number, number]> = [
      [0.168, 0.0092, 0.026, 1.0],
      [0.202, 0.0074, 0.023, 0.78],
      [0.233, 0.0056, 0.020, 0.56],
      [0.260, 0.0040, 0.016, 0.34],
    ];
    for (const [nx, nr, nl, nfade] of nodeSpecs) {
      // Bicone diamond profile rotated along +X exhaust centerline
      const dGeo = new THREE.OctahedronGeometry(1, 2);
      dGeo.scale(nl * 0.5, nr, nr);
      dGeo.translate(nx, 0, 0);
      const dMat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uDrift: { value: this.prefersReducedMotion ? 0 : 1 },
          uThrottle: { value: this.rpmNorm },
          uHeat: { value: this.thermalNorm },
          uFade: { value: nfade },
        },
        vertexShader: MACH_DIAMOND_VERT,
        fragmentShader: MACH_DIAMOND_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const dMesh = new THREE.Mesh(dGeo, dMat);
      dMesh.renderOrder = 4;
      this.exhaustGroup.add(dMesh);
      this.machDiamondMats.push(dMat);
      this.track(dGeo, dMat);
    }

    // 110 instanced soft billowing exhaust smoke & heat-haze puffs streaming aft
    const smokeGeo = new THREE.PlaneGeometry(0.036, 0.036);
    const smokeMesh = new THREE.InstancedMesh(smokeGeo, this.exhaustSmokeMat, this.exhaustSmokeCount);
    smokeMesh.name = 'exhaust_smoke_plume';
    smokeMesh.renderOrder = 2;
    smokeMesh.frustumCulled = false;
    let ss = 7771;
    const srnd = () => {
      ss = (ss * 16807) % 2147483647;
      return (ss - 1) / 2147483646;
    };
    for (let i = 0; i < this.exhaustSmokeCount; i++) {
      this.exhaustSmokeSeeds[i * 4] = srnd(); // phase 0..1
      this.exhaustSmokeSeeds[i * 4 + 1] = srnd() * Math.PI * 2; // swirl angle
      this.exhaustSmokeSeeds[i * 4 + 2] = 0.004 + srnd() * 0.018; // initial radial offset
      this.exhaustSmokeSeeds[i * 4 + 3] = 0.55 + srnd() * 0.95; // puff scale multiplier
    }
    this.exhaustGroup.add(smokeMesh);
    this.exhaustSmokeMesh = smokeMesh;
    this.track(smokeGeo);

    // --- 8. EXACT NAMED THREE.Object3D ANCHOR NODES (attached directly to visible cutaway subsystems!) ---
    const anchorRotor = new THREE.Object3D();
    anchorRotor.name = 'anchor_rotor';
    anchorRotor.position.set(-0.098, 0.044, 0.054);
    this.fanStage1Group.add(anchorRotor);

    const anchorThermo = new THREE.Object3D();
    anchorThermo.name = 'anchor_thermo';
    anchorThermo.position.set(-0.052, -0.044, 0.048);
    this.compressorGroup.add(anchorThermo);

    const anchorCombustor = new THREE.Object3D();
    anchorCombustor.name = 'anchor_combustor';
    anchorCombustor.position.set(0.042, 0.016, 0.040);
    this.combustorGroup.add(anchorCombustor);

    const anchorDiag = new THREE.Object3D();
    anchorDiag.name = 'anchor_diag';
    anchorDiag.position.set(0.106, -0.022, 0.040);
    this.exhaustGroup.add(anchorDiag);

    return {
      assembly,
      fanStage1: fanGroup,
      anchors: {
        velocity: anchorRotor,
        efficiency: anchorThermo,
        thermal: anchorCombustor,
        maintenance: anchorDiag,
      },
    };
  }

  private async loadCustomModel(url: string): Promise<void> {
    try {
      const loader = new GLTFLoader();
      this.dracoLoader = new DRACOLoader();
      this.dracoLoader.setDecoderPath(CONFIG.decoderBase);
      loader.setDRACOLoader(this.dracoLoader);

      this.ktx2Loader = new KTX2Loader();
      this.ktx2Loader.setTranscoderPath(CONFIG.decoderBase);
      this.ktx2Loader.detectSupport(this.renderer);
      loader.setKTX2Loader(this.ktx2Loader);

      const gltf = await loader.loadAsync(url);
      if (this.disposed) {
        this.disposeObject3D(gltf.scene);
        return;
      }
      const root = gltf.scene;
      _box3.setFromObject(root);
      _box3.getSize(_size);
      _box3.getCenter(_center);
      const maxDim = Math.max(_size.x, _size.y, _size.z, 0.0001);
      const normScale = CONFIG.scale.customModelTargetHeight / maxDim;
      root.scale.setScalar(normScale);
      root.position.set(
        -_center.x * normScale,
        -_box3.min.y * normScale + 0.02,
        -_center.z * normScale,
      );

      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          const isHot = /combust|burn|flame|core|chamber|hot|plasma/i.test(mesh.name);
          mesh.material = isHot ? this.combustorMat : this.holoShellMat;
          mesh.renderOrder = isHot ? 2 : 3;
        }
      });

      this.customModelRoot = root;
      this.turbineAssembly.visible = false;
      this.heroGroup.add(root);
    } catch {
      this.turbineAssembly.visible = true;
    }
  }

  // ================================================================
  // LIVE USER-CONTROLLABLE SIMULATION PARAMETERS
  // ================================================================
  public setRpmNormalized(norm: number): void {
    this.rpmNorm = THREE.MathUtils.clamp(norm, 0, 1);
  }

  public setThermalNormalized(norm: number): void {
    this.thermalNorm = THREE.MathUtils.clamp(norm, 0, 1);
  }

  public setBeamIntensity(val: number): void {
    this.beamIntensity = THREE.MathUtils.clamp(val, 0, 1.5);
    if (this.bloomPass) {
      const hybridScale = THREE.MathUtils.lerp(0.15, 0.065, this.currentHybridBlend);
      this.bloomPass.strength = hybridScale * this.beamIntensity * this.trackingDimFactor;
    }
  }

  public setExplodedFactor(val: number): void {
    this.explodedTarget = THREE.MathUtils.clamp(val, 0, 1);
  }

  public setStreamlinesVisible(vis: boolean): void {
    this.streamlinesVisible = vis;
    this.streamlinesGroup.visible = vis;
  }

  public setThermalAnomaly(active: boolean): void {
    this.thermalAnomaly = active;
  }

  public setVisualLayer(layer: VisualLayerMode): void {
    this.visualLayer = layer;
    if (layer === 'holo') {
      this.visualMode = 'holo';
      this.targetHybridBlend = 0;
    } else if (layer === 'hybrid') {
      this.visualMode = 'hybrid';
      this.targetHybridBlend = 1.0;
    } else {
      this.visualMode = 'holo';
      this.targetHybridBlend = 0;
    }
    this.triggerGlitchPulse();
  }

  public getVisualLayer(): VisualLayerMode {
    return this.visualLayer;
  }

  /** Highlights the subsystem corresponding to a hovered/focused telemetry card. */
  public setHighlightedSubsystem(id: CardId | null): void {
    (Object.keys(this.subsystemGroups) as CardId[]).forEach((key) => {
      const targetScale = id === key ? 1.035 : 1.0;
      this.subsystemGroups[key].scale.setScalar(targetScale);
    });
  }

  public setManualYawDeg(deg: number): void {
    this.targetYaw = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(deg, -180, 180));
  }

  public getManualYawDeg(): number {
    return Math.round(THREE.MathUtils.radToDeg(this.targetYaw));
  }

  public setAutoSpin(enabled: boolean): void {
    this.autoSpin = enabled;
  }

  public setHybridBlendTarget(val: number, updateLayer = true): void {
    const clamped = THREE.MathUtils.clamp(val, 0, 1);
    this.targetHybridBlend = clamped;
    this.visualMode = clamped >= 0.5 ? 'hybrid' : 'holo';
    if (updateLayer) {
      // Explicit blend slider drag always resolves to hybrid or holo (non-blend sliders pass updateLayer=false to keep thermal!)
      this.visualLayer = clamped >= 0.5 ? 'hybrid' : 'holo';
    }
  }

  public getHybridBlendTarget(): number {
    return this.targetHybridBlend;
  }

  public setStudioMode(visible: boolean): void {
    this.studioModeActive = visible;
    this.studioGroup.visible = visible;
    this.scene.fog = visible ? new THREE.FogExp2(0x03060b, 0.72) : null;
    this.scene.background = null;
  }

  public setVisualMode(mode: VisualMode): void {
    this.setVisualLayer(mode === 'hybrid' ? 'hybrid' : 'holo');
  }

  public getVisualMode(): VisualMode {
    return this.visualMode;
  }

  public triggerGlitchPulse(): void {
    if (!this.prefersReducedMotion) this.glitchPulse = 1.0;
  }

  public setTargetScale(scale: number): void {
    this.targetScale = THREE.MathUtils.clamp(
      scale,
      CONFIG.scale.minPinchScale,
      CONFIG.scale.maxPinchScale,
    );
  }

  public getTargetScale(): number {
    return this.targetScale;
  }

  public addYawDelta(deltaRad: number): void {
    this.targetYaw += deltaRad;
  }

  public resetTransform(): void {
    this.targetScale = 1.0;
    this.targetYaw = 0.0;
    this.explodedTarget = 0.0;
    this.thermalAnomaly = false;
    this.autoSpin = false;
  }

  public setTrackingDimmed(dimmed: boolean): void {
    this.targetDimFactor = dimmed ? 0.45 : 1.0;
  }

  public adaptLighting(color: THREE.Color, intensity: number, dir?: THREE.Vector3): void {
    this.keyLight.color.lerp(color, 0.15);
    this.keyLight.intensity = THREE.MathUtils.lerp(this.keyLight.intensity, intensity, 0.15);
    if (dir && dir.lengthSq() > 0.001) {
      _vec3.copy(dir).normalize().multiplyScalar(0.75);
      _vec3.y = Math.max(0.32, _vec3.y);
      this.keyLight.position.lerp(_vec3, 0.15);
    }
  }

  public setRevealedInstant(): void {
    this.revealState = 'revealed';
    this.revealTime = CONFIG.reveal.totalDuration;
    this.heroGroup.position.y = 0.015;
    this.beamMat.uniforms.uStrength.value = 0.92 * this.beamIntensity;
    this.apertureMat.uniforms.uGlow.value = 1.0 * Math.max(0.25, this.beamIntensity);
    this.lightSpillMat.opacity = 0.85 * this.beamIntensity;
  }

  public startReveal(onComplete?: () => void): void {
    this.onRevealComplete = onComplete;
    this.revealState = 'revealing';
    this.revealTime = 0;
    this.heroGroup.position.y = -0.32;
    this.beamMat.uniforms.uStrength.value = 0;
    this.apertureMat.uniforms.uGlow.value = 0;
    this.lightSpillMat.opacity = 0;
    this.triggerGlitchPulse();
  }

  public startRetract(onComplete?: () => void): void {
    this.onRetractComplete = onComplete;
    this.revealState = 'retracting';
    this.revealTime = CONFIG.reveal.totalDuration;
    this.triggerGlitchPulse();
  }

  public getCardRevealProgress(cardIndex: number): number {
    if (this.revealState === 'revealed') return 1;
    if (this.revealState === 'idle') return 0;
    const start = CONFIG.reveal.cardsStart + cardIndex * CONFIG.reveal.cardStagger;
    const localT = (this.revealTime - start) / 0.36;
    if (localT <= 0) return 0;
    if (localT >= 1) return 1;
    return 1 - Math.pow(1 - localT, 3);
  }

  private applyVisualBlend(hybridAmount: number): void {
    const dim = this.trackingDimFactor;
    const rpmGlow = 0.82 + this.rpmNorm * 0.26;
    const heatBoost = 0.76 + this.thermalNorm * 0.5;
    const isThermal = this.visualLayer === 'thermal';

    // Drive real-time axial FLIR / CFD thermal colormap & LiDAR hologram sweep uniforms
    const thermalFlag = isThermal ? 1.0 : 0.0;
    const heatVal = this.thermalAnomaly ? 1.0 : this.thermalNorm;
    for (const mat of [this.holoShellMat, this.holoCoreMat, this.holoBladeMat, this.holoSheathMat]) {
      mat.uniforms.uThermalMode.value = thermalFlag;
      mat.uniforms.uHeat.value = heatVal;
      mat.uniforms.uThrottle.value = this.rpmNorm;
    }

    if (isThermal) {
      this.holoWireMat.color.setHex(0xff9b38);
      this.holoAccentWireMat.color.setHex(0xffe082);
    } else {
      this.holoWireMat.color.setHex(0x0ec6e8);
      this.holoAccentWireMat.color.setHex(0x6ce8ff);
    }

    this.holoShellMat.uniforms.uOpacity.value =
      THREE.MathUtils.lerp(isThermal ? 0.56 : 0.44, 0.14, hybridAmount) * dim;
    this.holoShellMat.uniforms.uGlitch.value = this.glitchPulse;
    this.holoCoreMat.uniforms.uOpacity.value =
      THREE.MathUtils.lerp(isThermal ? 0.54 : 0.38, 0.16, hybridAmount) * dim * rpmGlow;
    this.holoCoreMat.uniforms.uGlitch.value = this.glitchPulse;
    this.holoBladeMat.uniforms.uOpacity.value =
      THREE.MathUtils.lerp(isThermal ? 0.50 : 0.36, 0.14, hybridAmount) * dim * rpmGlow;
    this.holoBladeMat.uniforms.uGlitch.value = this.glitchPulse;
    this.holoSheathMat.uniforms.uOpacity.value =
      THREE.MathUtils.lerp(isThermal ? 0.68 : 0.64, 0.2, hybridAmount) * dim * rpmGlow;
    this.holoSheathMat.uniforms.uGlitch.value = this.glitchPulse;
    this.holoWireMat.opacity = THREE.MathUtils.lerp(isThermal ? 0.12 : 0.16, 0.06, hybridAmount) * dim;
    this.holoAccentWireMat.opacity = THREE.MathUtils.lerp(isThermal ? 0.26 : 0.34, 0.14, hybridAmount) * dim;
    this.combustorMat.uniforms.uIntensity.value =
      THREE.MathUtils.lerp(isThermal ? 1.15 : 0.96, 0.88, hybridAmount) * dim * heatBoost;
    this.combustorMat.uniforms.uHeat.value = this.thermalAnomaly ? 1.0 : this.thermalNorm;
    this.combustorLight.intensity = (0.10 + this.thermalNorm * 0.18) * dim;
    this.exhaustPlumeMat.uniforms.uThrottle.value = this.rpmNorm;
    this.exhaustPlumeMat.uniforms.uHeat.value = this.thermalNorm;
    this.exhaustInnerPlumeMat.uniforms.uThrottle.value = this.rpmNorm;
    this.exhaustInnerPlumeMat.uniforms.uHeat.value = Math.min(1, this.thermalNorm + 0.18);
    for (const dm of this.machDiamondMats) {
      dm.uniforms.uThrottle.value = this.rpmNorm;
      dm.uniforms.uHeat.value = this.thermalAnomaly ? 1.0 : this.thermalNorm;
    }
    this.exhaustSmokeMat.opacity = (0.04 + this.rpmNorm * 0.11 + this.thermalNorm * 0.05) * dim;
    if (this.bloomPass) {
      this.bloomPass.strength =
        THREE.MathUtils.lerp(0.15, 0.065, hybridAmount) * this.beamIntensity * dim;
    }

    // Fade hologram blades smoothly out in full Hybrid Metal mode so carbon + titanium shine cleanly
    const showSolid = hybridAmount > 0.02;
    const hideHolo = hybridAmount > 0.97;
    for (const h of this.holoFadeInstanced) h.visible = !hideHolo;

    // Switch solid PBR materials to TRUE opaque hardware depth-buffering in full Metal mode,
    // and disable depthWrite during translucent crossfade (prevents holes/flicker at 10%–90% Metal!)
    const useOpaque =
      dim >= 0.98 && (this.solidMaterialsOpaque ? hybridAmount >= 0.93 : hybridAmount >= 0.97);
    if (useOpaque !== this.solidMaterialsOpaque) {
      this.solidMaterialsOpaque = useOpaque;
      const solidMats = [
        this.hybridMetalMat,
        this.hybridCarbonBladeMat,
        this.hybridTitaniumEdgeMat,
        this.hybridSpinnerMat,
        this.hybridSwirlMat,
        this.hybridRetainerMat,
        this.hybridSteelMat,
        this.hybridCopperMat,
      ];
      for (const sm of solidMats) {
        sm.transparent = !useOpaque;
        sm.depthWrite = useOpaque;
        sm.needsUpdate = true;
      }
    }

    if (useOpaque) {
      this.hybridMetalMat.opacity = 1.0;
      this.hybridCarbonBladeMat.opacity = 1.0;
      this.hybridTitaniumEdgeMat.opacity = 1.0;
      this.hybridSpinnerMat.opacity = 1.0;
      this.hybridSwirlMat.opacity = 1.0;
      this.hybridRetainerMat.opacity = 1.0;
      this.hybridSteelMat.opacity = 1.0;
      this.hybridCopperMat.opacity = 1.0;
    } else {
      const solidAlpha = THREE.MathUtils.clamp(hybridAmount * 1.05, 0, 0.96) * dim;
      this.hybridMetalMat.opacity = solidAlpha * 0.72;
      this.hybridCarbonBladeMat.opacity = solidAlpha * 0.94;
      this.hybridTitaniumEdgeMat.opacity = solidAlpha * 0.95;
      this.hybridSpinnerMat.opacity = solidAlpha * 0.94;
      this.hybridSwirlMat.opacity = solidAlpha * 0.94;
      this.hybridRetainerMat.opacity = solidAlpha * 0.9;
      this.hybridSteelMat.opacity = solidAlpha * 0.95;
      this.hybridCopperMat.opacity = solidAlpha * 0.92;
    }

    for (const s of this.solidHybridParts) s.visible = showSolid;
    for (const s of this.solidCarbonParts) s.visible = showSolid;
    for (const s of this.solidTitaniumParts) s.visible = showSolid;
    for (const s of this.solidSpinnerParts) s.visible = showSolid;
    for (const s of this.solidSwirlParts) s.visible = showSolid;
    for (const s of this.solidRetainerParts) s.visible = showSolid;
    for (const s of this.solidSteelParts) s.visible = showSolid;
    for (const s of this.solidCopperParts) s.visible = showSolid;
  }

  private updateSmokeMatrices(): void {
    if (!this.exhaustSmokeMesh) return;
    this.exhaustGroup.getWorldQuaternion(_tmpQ);
    _invQ.copy(_tmpQ).invert().multiply(this.camera.quaternion);
    const smokeSpeed = 0.42 + this.rpmNorm * 0.88;
    for (let i = 0; i < this.exhaustSmokeCount; i++) {
      const ph = (this.elapsedClock * smokeSpeed + this.exhaustSmokeSeeds[i * 4]) % 1;
      const a = this.exhaustSmokeSeeds[i * 4 + 1] + ph * 1.4;
      const baseR = this.exhaustSmokeSeeds[i * 4 + 2];
      const scSeed = this.exhaustSmokeSeeds[i * 4 + 3];
      const x = THREE.MathUtils.lerp(0.148, 0.44, ph);
      const spread = baseR * (0.65 + ph * 2.15);
      const buoyY = ph * ph * 0.022;
      _vec3.set(x, Math.sin(a) * spread + buoyY, Math.cos(a) * spread);
      const puffScale = scSeed * (0.35 + ph * 1.85) * (0.75 + this.rpmNorm * 0.45);
      const lifeEnv = Math.sin(ph * Math.PI);
      _scale.setScalar(puffScale * (0.35 + lifeEnv * 0.65));
      _mat4.compose(_vec3, _invQ, _scale);
      this.exhaustSmokeMesh.setMatrixAt(i, _mat4);
    }
    this.exhaustSmokeMesh.instanceMatrix.needsUpdate = true;
  }

  private updateDustMatrices(): void {
    const driftRate = 0.025 + this.rpmNorm * 0.045;
    _quat.copy(this.camera.quaternion);
    for (let i = 0; i < this.dustCount; i++) {
      const r = this.dustSeeds[i * 4];
      const a0 = this.dustSeeds[i * 4 + 1];
      const ph = this.dustSeeds[i * 4 + 2];
      const sc = this.dustSeeds[i * 4 + 3];
      const y = ((this.elapsedClock * driftRate + ph) % 1) * 0.25 + 0.012;
      const a = a0 + this.elapsedClock * 0.2;
      _vec3.set(Math.cos(a) * r, y, Math.sin(a) * r);
      _scale.setScalar(sc);
      _mat4.compose(_vec3, _quat, _scale);
      this.dustInstanced.setMatrixAt(i, _mat4);
    }
    this.dustInstanced.instanceMatrix.needsUpdate = true;
  }

  public update(dt: number, paused = false): void {
    const safeDt = Math.min(dt, 0.05);
    if (!paused) this.elapsedClock += safeDt;
    const motion = this.prefersReducedMotion ? 0 : 1;

    if (this.revealState === 'revealing') {
      this.revealTime += safeDt;
      const t = this.revealTime;
      const ringT = THREE.MathUtils.clamp(t / CONFIG.reveal.ringEnd, 0, 1);
      this.apertureMat.uniforms.uGlow.value = ringT * Math.max(0.25, this.beamIntensity);
      this.lightSpillMat.opacity = ringT * 0.85 * this.beamIntensity;
      const beamT = THREE.MathUtils.clamp(
        (t - CONFIG.reveal.ringEnd) / (CONFIG.reveal.beamEnd - CONFIG.reveal.ringEnd),
        0,
        1,
      );
      this.beamMat.uniforms.uStrength.value = beamT * 0.92 * this.beamIntensity;
      const heroT = THREE.MathUtils.clamp(
        (t - CONFIG.reveal.beamEnd) / (CONFIG.reveal.heroEnd - CONFIG.reveal.beamEnd),
        0,
        1,
      );
      this.heroGroup.position.y = THREE.MathUtils.lerp(-0.32, 0.015, 1 - Math.pow(1 - heroT, 3));
      if (t >= CONFIG.reveal.totalDuration) {
        this.revealState = 'revealed';
        this.onRevealComplete?.();
        this.onRevealComplete = undefined;
      }
    } else if (this.revealState === 'retracting') {
      this.revealTime -= safeDt * 2.2;
      const t = Math.max(0, this.revealTime);
      const heroT = THREE.MathUtils.clamp(
        (t - CONFIG.reveal.beamEnd) / (CONFIG.reveal.heroEnd - CONFIG.reveal.beamEnd),
        0,
        1,
      );
      this.heroGroup.position.y = THREE.MathUtils.lerp(-0.32, 0.015, heroT * heroT);
      this.beamMat.uniforms.uStrength.value =
        THREE.MathUtils.clamp(t / 0.7, 0, 1) * 0.92 * this.beamIntensity;
      this.apertureMat.uniforms.uGlow.value =
        THREE.MathUtils.clamp(t / 0.4, 0, 1) * Math.max(0.25, this.beamIntensity);
      this.lightSpillMat.opacity = THREE.MathUtils.clamp(t / 0.4, 0, 1) * 0.85 * this.beamIntensity;
      if (t <= 0) {
        this.revealState = 'idle';
        this.onRetractComplete?.();
        this.onRetractComplete = undefined;
      }
    } else if (this.revealState === 'revealed') {
      this.beamMat.uniforms.uStrength.value = 0.92 * this.beamIntensity * this.trackingDimFactor;
      this.apertureMat.uniforms.uGlow.value =
        Math.max(0.2, this.beamIntensity) * this.trackingDimFactor;
      this.lightSpillMat.opacity = 0.85 * this.beamIntensity * this.trackingDimFactor;
      this.moteMat.opacity = 0.42 * Math.min(1.2, this.beamIntensity) * this.trackingDimFactor;
    }

    // Smoothly interpolate visual blend, tracking dim, scale, yaw & exploded view
    this.currentHybridBlend = THREE.MathUtils.damp(
      this.currentHybridBlend,
      this.targetHybridBlend,
      8,
      safeDt,
    );
    this.trackingDimFactor = THREE.MathUtils.damp(
      this.trackingDimFactor,
      this.targetDimFactor,
      6,
      safeDt,
    );
    this.explodedCurrent = THREE.MathUtils.damp(
      this.explodedCurrent,
      this.explodedTarget,
      7,
      safeDt,
    );
    this.glitchPulse = Math.max(0, this.glitchPulse - safeDt * 3.8);
    this.applyVisualBlend(this.currentHybridBlend);

    // Apply Exploded View axis separations cleanly along longitudinal X axis
    const ex = this.explodedCurrent;
    this.intakeConeGroup.position.x = -0.095 * ex;
    this.fanStage1Group.position.x = -0.052 * ex;
    this.compressorGroup.position.x = -0.012 * ex;
    this.combustorGroup.position.x = 0.042 * ex;
    this.exhaustGroup.position.x = 0.092 * ex;

    if (this.autoSpin && !paused && !this.prefersReducedMotion) {
      this.targetYaw += safeDt * 0.34;
    }

    this.userScale = THREE.MathUtils.damp(this.userScale, this.targetScale, 10, safeDt);
    this.userYaw = THREE.MathUtils.damp(this.userYaw, this.targetYaw, 10, safeDt);
    this.portalRoot.scale.setScalar(this.userScale);
    this.heroPivot.rotation.y = this.userYaw;

    // Physically coupled dual-spool coaxial rotation (N1 LP spool vs N2 faster HP spool + 0.5x bearing cages!)
    if (!paused && !this.prefersReducedMotion) {
      const speed = 0.25 + this.rpmNorm * 1.95;
      const lpOmega = safeDt * 3.4 * speed;
      const hpOmega = lpOmega * -1.48; // HP spool spins counter-rotating & faster!
      const tremor = this.thermalAnomaly ? 0.0022 : 0.0005 + this.rpmNorm * 0.0008;
      this.turbineAssembly.position.y =
        0.142 +
        Math.sin(this.elapsedClock * 1.4) * 0.0028 +
        Math.sin(this.elapsedClock * 34.0) * tremor;

      // LP Spool: spinner cone + 22 wide-chord fan blades + 3-stage LP booster + 2-stage LP turbine
      this.intakeConeGroup.rotation.x += lpOmega;
      this.fanStage1.rotation.x += lpOmega;
      this.boosterRotors.forEach((st) => {
        st.rotation.x += lpOmega;
      });
      this.lpTurbineStages.forEach((st) => {
        st.rotation.x += lpOmega;
      });

      // HP Spool: 6-stage HP compressor + 2-stage HP turbine spinning faster & counter-rotating
      this.compRotors.forEach((st) => {
        st.rotation.x += hpOmega;
      });
      this.hpTurbineStages.forEach((st) => {
        st.rotation.x += hpOmega;
      });

      // Bearing cages orbit at ~0.46x shaft angular velocity (true epicyclic ball kinematics!)
      this.bearingCages.forEach((cage, i) => {
        cage.rotation.x += (i === 0 ? lpOmega : hpOmega) * 0.46;
      });

      // Subtle optical blade-tip motion-blur ring scales smoothly with RPM
      if (this.fanBlurRing) {
        this.fanBlurMat.opacity =
          (0.015 + this.rpmNorm * 0.065) *
          (1 - this.currentHybridBlend * 0.72) *
          this.trackingDimFactor;
      }

      if (this.anomalyCanMesh) {
        this.anomalyCanMat.opacity = this.thermalAnomaly
          ? 0.42 + 0.48 * Math.abs(Math.sin(this.elapsedClock * 12.0))
          : 0;
      }

      // Billowing soft exhaust smoke & heat-haze puffs streaming aft behind chevrons
      this.updateSmokeMatrices();
    }

    // Sync world-space turbine centerline uniforms so FLIR thermal colormap & LiDAR sweep track yaw, zoom & hover accurately
    this.turbineAssembly.getWorldPosition(_vec3);
    this.turbineAssembly.getWorldQuaternion(_tmpQ);
    for (const mat of [this.holoShellMat, this.holoCoreMat, this.holoBladeMat, this.holoSheathMat]) {
      mat.uniforms.uTurbineOrigin.value.copy(_vec3);
      mat.uniforms.uTurbineAxis.value.set(1, 0, 0).applyQuaternion(_tmpQ).normalize();
      mat.uniforms.uTurbineScale.value = this.portalRoot.scale.x;
    }

    this.apertureMat.uniforms.uTime.value = this.elapsedClock;
    this.apertureMat.uniforms.uDrift.value = motion;
    this.beamMat.uniforms.uTime.value = this.elapsedClock;
    this.beamMat.uniforms.uDrift.value = motion;
    this.holoShellMat.uniforms.uTime.value = this.elapsedClock;
    this.holoShellMat.uniforms.uDrift.value = motion;
    this.holoCoreMat.uniforms.uTime.value = this.elapsedClock;
    this.holoCoreMat.uniforms.uDrift.value = motion;
    this.holoBladeMat.uniforms.uTime.value = this.elapsedClock;
    this.holoBladeMat.uniforms.uDrift.value = motion;
    this.holoSheathMat.uniforms.uTime.value = this.elapsedClock;
    this.holoSheathMat.uniforms.uDrift.value = motion;
    this.combustorMat.uniforms.uTime.value = this.elapsedClock;
    this.combustorMat.uniforms.uDrift.value = motion;
    this.exhaustPlumeMat.uniforms.uTime.value = this.elapsedClock;
    this.exhaustPlumeMat.uniforms.uDrift.value = motion;
    this.exhaustInnerPlumeMat.uniforms.uTime.value = this.elapsedClock;
    this.exhaustInnerPlumeMat.uniforms.uDrift.value = motion;
    for (const dm of this.machDiamondMats) {
      dm.uniforms.uTime.value = this.elapsedClock;
      dm.uniforms.uDrift.value = motion;
    }

    // Update 280 rising instanced bokeh dust particles facing camera
    if (!paused && !this.prefersReducedMotion) {
      this.updateDustMatrices();

      // Update 120 animated aerodynamic airflow streamlines accelerating through exhaust!
      if (this.streamlinesVisible) {
        const flowSpeed = 0.35 + this.rpmNorm * 0.95;
        for (let i = 0; i < this.streamCount; i++) {
          const ph = (this.elapsedClock * flowSpeed + this.streamSeeds[i * 3]) % 1;
          const a = this.streamSeeds[i * 3 + 1] + ph * (ph < 0.7 ? 2.4 : 0.4);
          const rn = this.streamSeeds[i * 3 + 2];
          // Compress sharply through compressor & accelerate out nozzle
          const x = THREE.MathUtils.lerp(-0.185, 0.235, ph);
          const envelope = ph < 0.3 ? 0.068 : ph < 0.65 ? 0.042 : 0.026;
          const r = rn * envelope;
          _vec3.set(x, Math.sin(a) * r, Math.cos(a) * r);
          _euler.set(0, 0, Math.sin(a) * 0.08 * (1 - ph));
          _quat.setFromEuler(_euler);
          _scale.set(0.6 + ph * 1.4, 1, 1);
          _mat4.compose(_vec3, _quat, _scale);
          this.streamMesh.setMatrixAt(i, _mat4);
        }
        this.streamMesh.instanceMatrix.needsUpdate = true;
      }
    }

    if (this.reticleGroup.visible && !this.prefersReducedMotion) {
      const s = 1 + Math.sin(this.elapsedClock * 3.5) * 0.035;
      this.reticleGroup.scale.set(s, 1, s);
    }
  }

  public resize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
  }

  public render(): void {
    if (this.studioModeActive && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public getStats(): PortalSceneStats {
    return {
      triangles: this.renderer.info.render.triangles,
      drawCalls: this.renderer.info.render.calls,
      pixelRatio: this.renderer.getPixelRatio(),
    };
  }

  private disposeObject3D(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.dracoLoader?.dispose();
    this.ktx2Loader?.dispose();
    this.composer?.dispose();
    if (this.customModelRoot) this.disposeObject3D(this.customModelRoot);
    this.trackedGeometries.forEach((g) => g.dispose());
    this.trackedMaterials.forEach((m) => m.dispose());
    Object.values(this.textures).forEach((t) => t.dispose());
    this.envRenderTarget.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
