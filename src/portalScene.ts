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
  HOLO_SHELL_FRAG,
  HOLO_SHELL_VERT,
  createProceduralTextureSet,
  type ProceduralTextureSet,
} from './texturesAndShaders.ts';

export type VisualLayerMode = 'holo' | 'hybrid' | 'thermal';

// Pre-allocated scratch math helpers (zero per-frame heap allocations)
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _vec3 = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _box3 = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();

/**
 * Generates a realistic curved, tapered, twisted turbofan airfoil blade geometry
 * oriented radially along +Y so instancing around the X axis creates real sweeping fans.
 * Root pitch ~55° twists smoothly to ~22° at blade tip.
 */
function createTwistedAirfoilBlade(
  innerR: number,
  outerR: number,
  chordRoot: number,
  chordTip: number,
  twistDir: number,
  sweepX: number,
  thickness = 0.0022,
): THREE.BufferGeometry {
  const segsR = 5;
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, 0);
  shape.quadraticCurveTo(-0.12, thickness * 1.15, 0.5, 0);
  shape.quadraticCurveTo(-0.12, -thickness * 0.45, -0.5, 0);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: outerR - innerR,
    steps: segsR,
    bevelEnabled: false,
    curveSegments: 4,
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
    // Authentic aerodynamic twist: 55° root -> 22° tip
    const pitchRad = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(55, 22, t)) * twistDir;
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
  private readonly rimLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly combustorLight: THREE.PointLight;
  private readonly apertureMat: THREE.ShaderMaterial;
  private readonly beamMat: THREE.ShaderMaterial;
  private readonly holoShellMat: THREE.ShaderMaterial;
  private readonly holoCoreMat: THREE.ShaderMaterial;
  private readonly holoBladeMat: THREE.ShaderMaterial;
  private readonly holoWireMat: THREE.LineBasicMaterial;
  private readonly holoAccentWireMat: THREE.LineBasicMaterial;
  private readonly combustorMat: THREE.ShaderMaterial;
  private readonly anomalyCanMat: THREE.MeshBasicMaterial;
  private readonly thermalIntakeMat: THREE.MeshBasicMaterial;
  private readonly thermalCompMat: THREE.MeshBasicMaterial;
  private readonly thermalExhaustMat: THREE.MeshBasicMaterial;
  private readonly hybridMetalMat: THREE.MeshPhysicalMaterial;
  private readonly lightSpillMat: THREE.MeshBasicMaterial;
  private readonly amberSpillMat: THREE.MeshBasicMaterial;
  private readonly moteMat: THREE.MeshBasicMaterial;
  private readonly shockRingMat: THREE.MeshBasicMaterial;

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
  private readonly subsystemGroups: Record<CardId, THREE.Group>;

  // Spinning rotor meshes
  private readonly fanStage1: THREE.InstancedMesh;
  private readonly compRotors: THREE.InstancedMesh[] = [];
  private readonly turbineStages: THREE.InstancedMesh[] = [];
  private readonly shockRings: THREE.Mesh[] = [];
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

    // Studio key, rim & dynamic combustor bounce lights
    this.hemiLight = new THREE.HemisphereLight(0x4ca8d8, 0x050911, 0.28);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xcceaff, 0.96);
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

    this.rimLight = new THREE.DirectionalLight(0x00d9ff, 0.85);
    this.rimLight.position.set(-0.55, 0.34, -0.32);
    this.scene.add(this.rimLight);

    this.combustorLight = new THREE.PointLight(0xff6b00, 0.22, 0.42, 2);
    this.combustorLight.position.set(0.052, 0.155, 0.02);
    this.scene.add(this.combustorLight);

    // Core shaders: crisp non-clipping sapphire-cyan glass (ZERO white glare!)
    this.holoShellMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDrift: { value: this.prefersReducedMotion ? 0 : 1 },
        uOpacity: { value: 0.48 },
        uFresnelPow: { value: 2.5 },
        uGlitch: { value: 0 },
        uColorEdge: { value: new THREE.Color(0x00d9f5) },
        uColorCore: { value: new THREE.Color(0x022136) },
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
        uFresnelPow: { value: 1.95 },
        uGlitch: { value: 0 },
        uColorEdge: { value: new THREE.Color(0x3ad8f5) },
        uColorCore: { value: new THREE.Color(0x053a54) },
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
        uOpacity: { value: 0.44 },
        uFresnelPow: { value: 1.8 },
        uGlitch: { value: 0 },
        uColorEdge: { value: new THREE.Color(0x63e4fa) },
        uColorCore: { value: new THREE.Color(0x094866) },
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
      opacity: 0.16,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.holoAccentWireMat = new THREE.LineBasicMaterial({
      color: 0x6ce8ff,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.combustorMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDrift: { value: this.prefersReducedMotion ? 0 : 1 },
        uIntensity: { value: 0.85 },
        uHeat: { value: this.thermalNorm },
      },
      vertexShader: COMBUSTOR_VERT,
      fragmentShader: COMBUSTOR_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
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

    this.hybridMetalMat = new THREE.MeshPhysicalMaterial({
      color: 0x5c7088,
      map: this.textures.titaniumAlbedo,
      roughnessMap: this.textures.titaniumRoughness,
      bumpMap: this.textures.titaniumBump,
      bumpScale: 0.0009,
      metalness: 0.88,
      roughness: 0.28,
      clearcoat: 0.45,
      transparent: true,
      opacity: 0.0,
      depthWrite: true,
      envMapIntensity: 0.52,
    });

    this.shockRingMat = new THREE.MeshBasicMaterial({
      color: 0xffaa33,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.track(undefined, this.holoShellMat);
    this.track(undefined, this.holoCoreMat);
    this.track(undefined, this.holoBladeMat);
    this.track(undefined, this.holoWireMat);
    this.track(undefined, this.holoAccentWireMat);
    this.track(undefined, this.combustorMat);
    this.track(undefined, this.anomalyCanMat);
    this.track(undefined, this.thermalIntakeMat);
    this.track(undefined, this.thermalCompMat);
    this.track(undefined, this.thermalExhaustMat);
    this.track(undefined, this.hybridMetalMat);
    this.track(undefined, this.shockRingMat);

    // Root placed on desk
    this.portalRoot = new THREE.Group();
    this.portalRoot.name = 'portalRoot';
    this.scene.add(this.portalRoot);

    this.studioGroup = this.buildStudioDesk();
    this.scene.add(this.studioGroup);

    this.reticleGroup = this.buildReticle();
    this.reticleGroup.visible = false;
    this.scene.add(this.reticleGroup);

    // Grounding layers: Shadow catcher + dark AO contact shadow + cyan spill + warm amber bounce spill
    const shadowGeo = new THREE.PlaneGeometry(1.1, 1.1);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.ShadowMaterial({ opacity: 0.54 });
    const shadowCatcher = new THREE.Mesh(shadowGeo, shadowMat);
    shadowCatcher.position.y = 0.0005;
    shadowCatcher.receiveShadow = true;
    shadowCatcher.renderOrder = 1;
    this.portalRoot.add(shadowCatcher);
    this.track(shadowGeo, shadowMat);

    const aoGeo = new THREE.PlaneGeometry(0.42, 0.42);
    aoGeo.rotateX(-Math.PI / 2);
    const aoMat = new THREE.MeshBasicMaterial({
      map: this.textures.aoHalo,
      transparent: true,
      depthWrite: false,
      opacity: 0.96,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const aoMesh = new THREE.Mesh(aoGeo, aoMat);
    aoMesh.position.y = 0.0008;
    aoMesh.renderOrder = 1;
    this.portalRoot.add(aoMesh);
    this.track(aoGeo, aoMat);

    const spillGeo = new THREE.PlaneGeometry(0.66, 0.66);
    spillGeo.rotateX(-Math.PI / 2);
    this.lightSpillMat = new THREE.MeshBasicMaterial({
      map: this.textures.lightSpill,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.85,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const spillMesh = new THREE.Mesh(spillGeo, this.lightSpillMat);
    spillMesh.position.y = 0.0011;
    spillMesh.renderOrder = 1;
    this.portalRoot.add(spillMesh);
    this.track(spillGeo, this.lightSpillMat);

    // Subtle warm amber bounce reflection directly beneath combustion_chamber
    const amberGeo = new THREE.PlaneGeometry(0.28, 0.28);
    amberGeo.rotateX(-Math.PI / 2);
    this.amberSpillMat = new THREE.MeshBasicMaterial({
      map: this.textures.lightSpill,
      color: 0xff6b00,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.24,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const amberSpill = new THREE.Mesh(amberGeo, this.amberSpillMat);
    amberSpill.position.set(0.052, 0.0014, 0.0);
    amberSpill.renderOrder = 1;
    this.portalRoot.add(amberSpill);
    this.track(amberGeo, this.amberSpillMat);

    // Occlusion cloak (renderOrder 0)
    const cloakGeo = new THREE.CylinderGeometry(0.118, 0.148, 0.36, 36, 1, true);
    cloakGeo.translate(0, -0.181, 0);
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

    // Ultra-restrained selective bloom (Studio mode only; NEVER washes out turbine or blades!)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.18, 0.28, 0.88);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }

    if (CONFIG.customModelUrl) {
      void this.loadCustomModel(CONFIG.customModelUrl);
    }

    this.applyVisualBlend(this.currentHybridBlend);
    this.setRevealedInstant();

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
    deskGeo.translate(0, -0.0002, 0);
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
    desk.renderOrder = -1;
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

    // Fine fading cyan perspective measurement grid
    const gridGeo = new THREE.PlaneGeometry(1.22, 1.22);
    gridGeo.rotateX(-Math.PI / 2);
    const gridMat = new THREE.MeshBasicMaterial({
      map: this.textures.deskGrid,
      transparent: true,
      depthWrite: false,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const grid = new THREE.Mesh(gridGeo, gridMat);
    grid.position.y = 0.0022;
    grid.renderOrder = 1;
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

    const profile: THREE.Vector2[] = [
      new THREE.Vector2(innerR, -0.015),
      new THREE.Vector2(innerR, 0.002),
      new THREE.Vector2(innerR + 0.008, 0.009),
      new THREE.Vector2(outerR - 0.015, 0.009),
      new THREE.Vector2(outerR - 0.006, 0.0052),
      new THREE.Vector2(outerR, 0.0005),
      new THREE.Vector2(outerR, -0.002),
    ];
    const baseGeo = new THREE.LatheGeometry(profile, 72);
    baseGeo.computeVertexNormals();
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x141923,
      map: this.textures.titaniumAlbedo,
      roughnessMap: this.textures.titaniumRoughness,
      bumpMap: this.textures.titaniumBump,
      bumpScale: 0.0007,
      metalness: 0.85,
      roughness: 0.35,
      envMapIntensity: 0.45,
    });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.name = 'pedestalMetal';
    base.castShadow = true;
    base.receiveShadow = true;
    base.renderOrder = 1;
    this.portalRoot.add(base);
    this.track(baseGeo, baseMat);

    const wellFloorGeo = new THREE.CircleGeometry(innerR + 0.004, 64);
    wellFloorGeo.rotateX(-Math.PI / 2);
    const wellFloorMat = new THREE.MeshStandardMaterial({
      color: 0x050911,
      roughness: 0.86,
      metalness: 0.22,
      envMapIntensity: 0.08,
    });
    const wellFloor = new THREE.Mesh(wellFloorGeo, wellFloorMat);
    wellFloor.position.y = 0.0024;
    wellFloor.renderOrder = 1;
    this.portalRoot.add(wellFloor);
    this.track(wellFloorGeo, wellFloorMat);

    // 3 recessed concentric emissive #00e5ff rings
    for (const [rr, tube, y] of [
      [innerR * 0.46, 0.0012, 0.0036],
      [innerR * 0.78, 0.0012, 0.0042],
      [outerR - 0.016, 0.0013, 0.0092],
    ]) {
      const rGeo = new THREE.TorusGeometry(rr, tube, 8, 72);
      rGeo.rotateX(Math.PI / 2);
      const rMat = new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.96,
      });
      const ring = new THREE.Mesh(rGeo, rMat);
      ring.position.y = y;
      ring.renderOrder = 1;
      this.portalRoot.add(ring);
      this.track(rGeo, rMat);
    }

    const apGeo = new THREE.CircleGeometry(innerR + 0.017, 64);
    apGeo.rotateX(-Math.PI / 2);
    const apMesh = new THREE.Mesh(apGeo, this.apertureMat);
    apMesh.position.y = 0.0038;
    apMesh.renderOrder = 1;
    this.portalRoot.add(apMesh);
    this.track(apGeo, this.apertureMat);

    // 16 instanced hex fasteners along outer chamfered rim
    const boltGeo = new THREE.CylinderGeometry(0.0032, 0.0038, 0.0024, 6);
    const boltMat = new THREE.MeshStandardMaterial({
      color: 0x0d1420,
      metalness: 0.88,
      roughness: 0.34,
      envMapIntensity: 0.36,
    });
    const bolts = new THREE.InstancedMesh(boltGeo, boltMat, 16);
    bolts.renderOrder = 1;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      _vec3.set(Math.cos(a) * (outerR - 0.009), 0.008, Math.sin(a) * (outerR - 0.009));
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

  /** Builds the complete named cutaway high-bypass turbofan hierarchy & 4 Object3D anchors. */
  private buildNamedCutawayTurbine(): {
    assembly: THREE.Group;
    fanStage1: THREE.InstancedMesh;
    anchors: Record<CardId, THREE.Object3D>;
  } {
    const assembly = new THREE.Group();
    assembly.name = 'turbine_root';
    assembly.position.set(0, 0.142, 0);
    // Hero 3/4 view matching reference render: open spinning fan LEFT-front, combustor RIGHT-center!
    assembly.rotation.set(0, 0.56, -0.02);

    this.outerShroudGroup.name = 'outer_shroud';
    this.intakeConeGroup.name = 'intake_cone';
    this.fanStage1Group.name = 'fan_stage_1';
    this.compressorGroup.name = 'compressor_stages';
    this.centralShaftGroup.name = 'central_shaft';
    this.combustorGroup.name = 'combustion_chamber';
    this.exhaustGroup.name = 'exhaust_nozzle';

    assembly.add(
      this.outerShroudGroup,
      this.centralShaftGroup,
      this.intakeConeGroup,
      this.fanStage1Group,
      this.compressorGroup,
      this.combustorGroup,
      this.exhaustGroup,
    );

    const addPart = (
      parent: THREE.Group,
      geo: THREE.BufferGeometry,
      edgeAngle = 22,
      tier: 'shell' | 'core' | 'blade' = 'shell',
      brightWire = false,
    ) => {
      const mat =
        tier === 'blade'
          ? this.holoBladeMat
          : tier === 'core'
            ? this.holoCoreMat
            : this.holoShellMat;
      const m = new THREE.Mesh(geo, mat);
      m.renderOrder = tier === 'core' ? 2 : 3;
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

      const solid = new THREE.Mesh(geo, this.hybridMetalMat);
      solid.renderOrder = 2;
      solid.visible = false;
      solid.castShadow = true;
      solid.receiveShadow = true;
      parent.add(solid);
      this.solidHybridParts.push(solid);
    };

    // --- 1. OUTER_SHROUD (double-walled nacelle + beveled 115° front cutaway window) ---
    const cowlPts: THREE.Vector2[] = [
      new THREE.Vector2(0.068, -0.122),
      new THREE.Vector2(0.077, -0.116),
      new THREE.Vector2(0.083, -0.100),
      new THREE.Vector2(0.084, -0.070),
      new THREE.Vector2(0.077, -0.048),
      new THREE.Vector2(0.060, -0.032),
      new THREE.Vector2(0.053, -0.010),
      new THREE.Vector2(0.056, 0.016),
      new THREE.Vector2(0.064, 0.044),
      new THREE.Vector2(0.063, 0.074),
      new THREE.Vector2(0.050, 0.098),
      new THREE.Vector2(0.036, 0.116),
      new THREE.Vector2(0.028, 0.102),
      new THREE.Vector2(0.044, 0.064),
      new THREE.Vector2(0.047, 0.016),
      new THREE.Vector2(0.051, -0.032),
      new THREE.Vector2(0.068, -0.076),
      new THREE.Vector2(0.068, -0.122),
    ];
    const intakeLipGeo = new THREE.LatheGeometry(cowlPts.slice(0, 4), 56);
    intakeLipGeo.rotateZ(-Math.PI / 2);
    intakeLipGeo.computeVertexNormals();
    addPart(this.outerShroudGroup, intakeLipGeo, 20, 'shell', true);

    // 245° outer wall leaving an intentional 115° front-right cutaway opening
    const cutCowlGeo = new THREE.LatheGeometry(cowlPts, 48, Math.PI * 0.44, Math.PI * 1.36);
    cutCowlGeo.rotateZ(-Math.PI / 2);
    cutCowlGeo.computeVertexNormals();
    addPart(this.outerShroudGroup, cutCowlGeo, 18, 'shell', true);

    const lipGeos: THREE.BufferGeometry[] = [];
    for (const [lx, lr, lt] of [
      [-0.120, 0.072, 0.0028],
      [-0.111, 0.080, 0.0018],
      [-0.082, 0.082, 0.0016],
    ]) {
      const r = new THREE.TorusGeometry(lr, lt, 10, 64);
      r.rotateY(Math.PI / 2);
      r.translate(lx, 0, 0);
      lipGeos.push(r);
    }
    const mergedLip = mergeGeometries(lipGeos, false);
    lipGeos.forEach((g) => g.dispose());
    if (mergedLip) addPart(this.outerShroudGroup, mergedLip, 0, 'core', true);

    // Stiffening ribs, bleed-air conduits & lower accessory gearbox
    const structGeos: THREE.BufferGeometry[] = [];
    for (const [sx, sr] of [
      [-0.074, 0.074],
      [-0.048, 0.062],
      [-0.024, 0.052],
      [0.0, 0.050],
      [0.024, 0.053],
      [0.052, 0.060],
      [0.078, 0.056],
      [0.098, 0.044],
    ]) {
      const stRing = new THREE.TorusGeometry(sr, 0.0017, 8, 44);
      stRing.rotateY(Math.PI / 2);
      stRing.translate(sx, 0, 0);
      structGeos.push(stRing);
    }
    for (const angle of [0.7, 1.5, 2.35, 3.2, 4.05, 4.9]) {
      const sy = Math.sin(angle);
      const sz = Math.cos(angle);
      const rib = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.088, sy * 0.079, sz * 0.079),
        new THREE.Vector3(-0.040, sy * 0.064, sz * 0.064),
        new THREE.Vector3(0.015, sy * 0.055, sz * 0.055),
        new THREE.Vector3(0.066, sy * 0.061, sz * 0.061),
        new THREE.Vector3(0.104, sy * 0.042, sz * 0.042),
      ]);
      structGeos.push(new THREE.TubeGeometry(rib, 20, 0.0014, 5, false));
    }
    const lowerPipe = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.058, -0.068, 0.024),
      new THREE.Vector3(-0.018, -0.082, 0.034),
      new THREE.Vector3(0.042, -0.072, 0.028),
      new THREE.Vector3(0.084, -0.048, 0.016),
    ]);
    structGeos.push(new THREE.TubeGeometry(lowerPipe, 22, 0.0023, 6, false));
    const gbox = new THREE.CylinderGeometry(0.016, 0.018, 0.044, 14);
    gbox.rotateZ(Math.PI / 2);
    gbox.translate(-0.032, -0.068, 0.026);
    structGeos.push(gbox);

    const mergedStruct = mergeGeometries(structGeos, false);
    structGeos.forEach((g) => g.dispose());
    if (mergedStruct) addPart(this.outerShroudGroup, mergedStruct, 24, 'shell', true);

    // --- 2. CENTRAL_SHAFT (concentric dual-spool LP shaft + HP outer drum + bearing collars) ---
    const shaftGeos: THREE.BufferGeometry[] = [];
    const lpShaft = new THREE.CylinderGeometry(0.0085, 0.0075, 0.24, 20);
    lpShaft.rotateZ(Math.PI / 2);
    lpShaft.translate(-0.004, 0, 0);
    shaftGeos.push(lpShaft);
    const hpDrum = new THREE.CylinderGeometry(0.0155, 0.0145, 0.115, 22);
    hpDrum.rotateZ(Math.PI / 2);
    hpDrum.translate(0.015, 0, 0);
    shaftGeos.push(hpDrum);
    for (const [rx, rr] of [
      [-0.082, 0.022],
      [-0.056, 0.019],
      [-0.026, 0.018],
      [0.004, 0.017],
      [0.032, 0.017],
      [0.068, 0.017],
      [0.095, 0.015],
    ]) {
      const collar = new THREE.TorusGeometry(rr, 0.0022, 8, 28);
      collar.rotateY(Math.PI / 2);
      collar.translate(rx, 0, 0);
      shaftGeos.push(collar);
    }
    const mergedShaft = mergeGeometries(shaftGeos, false);
    shaftGeos.forEach((g) => g.dispose());
    if (mergedShaft) addPart(this.centralShaftGroup, mergedShaft, 0, 'core');

    // --- 3. INTAKE_CONE (ogive spinner + spiral speed swirl + 8 flush fasteners) ---
    const spinnerPts: THREE.Vector2[] = [
      new THREE.Vector2(0.001, -0.146),
      new THREE.Vector2(0.011, -0.128),
      new THREE.Vector2(0.021, -0.106),
      new THREE.Vector2(0.027, -0.084),
      new THREE.Vector2(0.026, -0.064),
    ];
    const spinnerGeo = new THREE.LatheGeometry(spinnerPts, 32);
    spinnerGeo.rotateZ(-Math.PI / 2);
    spinnerGeo.computeVertexNormals();
    addPart(this.intakeConeGroup, spinnerGeo, 16, 'blade', true);

    const spiralPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 28; i++) {
      const t = i / 28;
      const x = THREE.MathUtils.lerp(-0.142, -0.072, t);
      const r = 0.002 + Math.pow(t, 0.65) * 0.024;
      const a = t * Math.PI * 3.2;
      spiralPts.push(new THREE.Vector3(x, Math.sin(a) * r, Math.cos(a) * r));
    }
    const spiralCurve = new THREE.CatmullRomCurve3(spiralPts);
    const spiralGeo = new THREE.TubeGeometry(spiralCurve, 32, 0.0014, 5, false);
    const spiralMesh = new THREE.Mesh(spiralGeo, this.holoBladeMat);
    spiralMesh.renderOrder = 4;
    this.intakeConeGroup.add(spiralMesh);
    this.track(spiralGeo);

    // --- 4. FAN_STAGE_1 (28 crisp slim swept twisted airfoil blades!) ---
    const blade1Geo = createTwistedAirfoilBlade(0.022, 0.072, 0.011, 0.014, 1, 0.005, 0.0014);
    const fanCount1 = 28;
    const fanStage1 = new THREE.InstancedMesh(blade1Geo, this.holoBladeMat, fanCount1);
    fanStage1.position.x = -0.096;
    fanStage1.renderOrder = 3;
    for (let i = 0; i < fanCount1; i++) {
      const a = (i / fanCount1) * Math.PI * 2;
      _euler.set(a, 0, 0);
      _quat.setFromEuler(_euler);
      _vec3.set(0, 0, 0);
      _scale.set(1, 1, 1);
      _mat4.compose(_vec3, _quat, _scale);
      fanStage1.setMatrixAt(i, _mat4);
    }
    fanStage1.instanceMatrix.needsUpdate = true;
    fanStage1.computeBoundingSphere();
    this.fanStage1Group.add(fanStage1);
    this.track(blade1Geo);

    // --- 5. COMPRESSOR_STAGES (5 narrowing rotor disks alternating opposite-pitch stators!) ---
    const stageCounts = [28, 32, 36, 40, 44];
    for (let s = 0; s < 5; s++) {
      const outerR = 0.056 - s * 0.0042;
      const sx = -0.062 + s * 0.017;

      // Spinning rotor disk
      const rBladeGeo = createTwistedAirfoilBlade(0.017, outerR, 0.0085, 0.0072, 1, 0, 0.0014);
      const rotor = new THREE.InstancedMesh(rBladeGeo, this.holoCoreMat, stageCounts[s]);
      rotor.position.x = sx;
      rotor.renderOrder = 3;
      for (let i = 0; i < stageCounts[s]; i++) {
        const a = (i / stageCounts[s]) * Math.PI * 2;
        _euler.set(a, 0, 0);
        _quat.setFromEuler(_euler);
        _vec3.set(0, 0, 0);
        _scale.set(1, 1, 1);
        _mat4.compose(_vec3, _quat, _scale);
        rotor.setMatrixAt(i, _mat4);
      }
      rotor.instanceMatrix.needsUpdate = true;
      rotor.computeBoundingSphere();
      this.compressorGroup.add(rotor);
      this.compRotors.push(rotor);
      this.track(rBladeGeo);

      // Opposite-pitch stationary stator ring between rotor stages
      const sBladeGeo = createTwistedAirfoilBlade(0.018, outerR + 0.002, 0.006, 0.0055, -1, 0, 0.0011);
      const stator = new THREE.InstancedMesh(sBladeGeo, this.holoShellMat, Math.max(20, stageCounts[s] - 6));
      stator.position.x = sx + 0.0082;
      stator.renderOrder = 2;
      for (let i = 0; i < Math.max(20, stageCounts[s] - 6); i++) {
        const a = (i / Math.max(20, stageCounts[s] - 6)) * Math.PI * 2;
        _euler.set(a, 0, 0);
        _quat.setFromEuler(_euler);
        _vec3.set(0, 0, 0);
        _scale.set(1, 1, 1);
        _mat4.compose(_vec3, _quat, _scale);
        stator.setMatrixAt(i, _mat4);
      }
      stator.instanceMatrix.needsUpdate = true;
      stator.computeBoundingSphere();
      this.compressorGroup.add(stator);
      this.track(sBladeGeo);
    }

    // --- 6. COMBUSTION_CHAMBER (crisp open fiery amber-orange toroidal arches matching reference!) ---
    const flameGeos: THREE.BufferGeometry[] = [];
    const mainCombRing = new THREE.TorusGeometry(0.032, 0.0065, 14, 44);
    mainCombRing.rotateY(Math.PI / 2);
    mainCombRing.translate(0.046, 0, 0);
    flameGeos.push(mainCombRing);

    const innerBurner = new THREE.TorusGeometry(0.023, 0.0042, 12, 32);
    innerBurner.rotateY(Math.PI / 2);
    innerBurner.translate(0.062, 0, 0);
    flameGeos.push(innerBurner);

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const arch = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.022, Math.sin(a) * 0.027, Math.cos(a) * 0.027),
        new THREE.Vector3(0.043, Math.sin(a) * 0.049, Math.cos(a) * 0.049),
        new THREE.Vector3(0.064, Math.sin(a) * 0.031, Math.cos(a) * 0.031),
      ]);
      const archGeo = new THREE.TubeGeometry(arch, 16, 0.0036, 6, false);
      if (i === 1) {
        this.anomalyCanMesh = new THREE.Mesh(archGeo, this.anomalyCanMat);
        this.anomalyCanMesh.renderOrder = 3;
        this.combustorGroup.add(this.anomalyCanMesh);
        this.track(archGeo);
      } else {
        flameGeos.push(archGeo);
      }
    }
    const mergedFlame = mergeGeometries(flameGeos, false);
    flameGeos.forEach((g) => g.dispose());
    if (mergedFlame) {
      const flameMesh = new THREE.Mesh(mergedFlame, this.combustorMat);
      flameMesh.renderOrder = 2;
      this.combustorGroup.add(flameMesh);
      this.track(mergedFlame);
    }

    // Thin fuel-injector manifold halo around burner ring
    const manifoldGeo = new THREE.TorusGeometry(0.052, 0.0016, 8, 48);
    manifoldGeo.rotateY(Math.PI / 2);
    manifoldGeo.translate(0.028, 0, 0);
    addPart(this.combustorGroup, manifoldGeo, 0, 'core', true);

    // --- 7. EXHAUST_NOZZLE (2 turbine stages + convergent chevron nozzle + tailcone, NO fake floating orange rings!) ---
    for (let s = 0; s < 2; s++) {
      const bGeo = createTwistedAirfoilBlade(0.015, 0.041 + s * 0.003, 0.008, 0.0075, -1, 0, 0.0012);
      const st = new THREE.InstancedMesh(bGeo, this.holoCoreMat, 24);
      st.position.x = 0.072 + s * 0.014;
      st.renderOrder = 3;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        _euler.set(a, 0, 0);
        _quat.setFromEuler(_euler);
        _vec3.set(0, 0, 0);
        _scale.set(1, 1, 1);
        _mat4.compose(_vec3, _quat, _scale);
        st.setMatrixAt(i, _mat4);
      }
      st.instanceMatrix.needsUpdate = true;
      st.computeBoundingSphere();
      this.exhaustGroup.add(st);
      this.turbineStages.push(st);
      this.track(bGeo);
    }

    const exhGeos: THREE.BufferGeometry[] = [];
    const nozzleShell = new THREE.CylinderGeometry(0.039, 0.025, 0.038, 24, 1, true);
    nozzleShell.rotateZ(-Math.PI / 2);
    nozzleShell.translate(0.114, 0, 0);
    exhGeos.push(nozzleShell);

    const spikeGeo = new THREE.ConeGeometry(0.022, 0.07, 24);
    spikeGeo.rotateZ(-Math.PI / 2);
    spikeGeo.translate(0.136, 0, 0);
    exhGeos.push(spikeGeo);

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const petal = new THREE.ConeGeometry(0.0055, 0.016, 3);
      petal.rotateZ(-Math.PI / 2);
      petal.translate(0.133, Math.sin(a) * 0.026, Math.cos(a) * 0.026);
      exhGeos.push(petal);
    }
    const mergedExh = mergeGeometries(exhGeos, false);
    exhGeos.forEach((g) => g.dispose());
    if (mergedExh) addPart(this.exhaustGroup, mergedExh, 20, 'core', true);

    // Subtle hidden-by-default shock rings only appear under Peak Thrust/Max Load (> 15,800 RPM)
    for (let i = 0; i < 3; i++) {
      const srGeo = new THREE.TorusGeometry(0.015 - i * 0.003, 0.0008, 8, 24);
      srGeo.rotateY(Math.PI / 2);
      const srMesh = new THREE.Mesh(srGeo, this.shockRingMat);
      srMesh.position.x = 0.168 + i * 0.026;
      srMesh.visible = false;
      srMesh.renderOrder = 3;
      this.exhaustGroup.add(srMesh);
      this.shockRings.push(srMesh);
      this.track(srGeo);
    }

    // --- 8. EXACT NAMED THREE.Object3D ANCHOR NODES (attached to moving sub-assemblies!) ---
    const anchorRotor = new THREE.Object3D();
    anchorRotor.name = 'anchor_rotor';
    anchorRotor.position.set(-0.095, 0.052, 0.052);
    this.fanStage1Group.add(anchorRotor);

    const anchorThermo = new THREE.Object3D();
    anchorThermo.name = 'anchor_thermo';
    anchorThermo.position.set(-0.068, -0.044, 0.05);
    this.compressorGroup.add(anchorThermo);

    const anchorCombustor = new THREE.Object3D();
    anchorCombustor.name = 'anchor_combustor';
    anchorCombustor.position.set(0.044, 0.036, 0.034);
    this.combustorGroup.add(anchorCombustor);

    const anchorDiag = new THREE.Object3D();
    anchorDiag.name = 'anchor_diag';
    anchorDiag.position.set(0.105, -0.024, 0.028);
    this.exhaustGroup.add(anchorDiag);

    return {
      assembly,
      fanStage1,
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
      this.bloomPass.strength = 0.18 * this.beamIntensity;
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
      this.targetHybridBlend = 0.92;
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

  public setHybridBlendTarget(val: number): void {
    this.targetHybridBlend = THREE.MathUtils.clamp(val, 0, 1);
    this.visualMode = val >= 0.5 ? 'hybrid' : 'holo';
    this.visualLayer = val >= 0.5 ? 'hybrid' : 'holo';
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

    // Thermal imaging shifts shell tint from cool blue -> hot amber-red
    if (isThermal) {
      this.holoShellMat.uniforms.uColorEdge.value.setHex(0x38bdf8);
      this.holoCoreMat.uniforms.uColorEdge.value.setHex(0x00ffaa);
      this.holoBladeMat.uniforms.uColorEdge.value.setHex(0x0077ff);
    } else {
      this.holoShellMat.uniforms.uColorEdge.value.setHex(0x00d9f5);
      this.holoCoreMat.uniforms.uColorEdge.value.setHex(0x3ad8f5);
      this.holoBladeMat.uniforms.uColorEdge.value.setHex(0x63e4fa);
    }

    this.holoShellMat.uniforms.uOpacity.value =
      THREE.MathUtils.lerp(0.48, 0.18, hybridAmount) * dim;
    this.holoShellMat.uniforms.uGlitch.value = this.glitchPulse;
    this.holoCoreMat.uniforms.uOpacity.value =
      THREE.MathUtils.lerp(0.42, 0.22, hybridAmount) * dim * rpmGlow;
    this.holoCoreMat.uniforms.uGlitch.value = this.glitchPulse;
    this.holoBladeMat.uniforms.uOpacity.value =
      THREE.MathUtils.lerp(0.44, 0.24, hybridAmount) * dim * rpmGlow;
    this.holoBladeMat.uniforms.uGlitch.value = this.glitchPulse;
    this.holoWireMat.opacity = THREE.MathUtils.lerp(0.16, 0.08, hybridAmount) * dim;
    this.holoAccentWireMat.opacity = THREE.MathUtils.lerp(0.34, 0.18, hybridAmount) * dim;
    this.combustorMat.uniforms.uIntensity.value =
      THREE.MathUtils.lerp(isThermal ? 1.05 : 0.85, 0.72, hybridAmount) * dim * heatBoost;
    this.combustorMat.uniforms.uHeat.value = this.thermalAnomaly ? 1.0 : this.thermalNorm;
    this.combustorLight.intensity = (0.12 + this.thermalNorm * 0.28) * dim;
    this.amberSpillMat.opacity = (0.12 + this.thermalNorm * 0.22) * dim * this.beamIntensity;

    const showSolid = hybridAmount > 0.04;
    this.hybridMetalMat.opacity = hybridAmount * 0.88 * dim;
    for (const s of this.solidHybridParts) {
      s.visible = showSolid;
    }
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

    // Dual-spool rotation + damped micro-vibration + thermal anomaly flash + shock pulses
    if (!paused && !this.prefersReducedMotion) {
      const speed = 0.25 + this.rpmNorm * 1.95;
      const tremor = (this.thermalAnomaly ? 0.0022 : 0.0005 + this.rpmNorm * 0.0008);
      this.turbineAssembly.position.y =
        0.142 +
        Math.sin(this.elapsedClock * 1.4) * 0.0028 +
        Math.sin(this.elapsedClock * 34.0) * tremor;

      this.intakeConeGroup.rotation.x += safeDt * 3.8 * speed;
      this.fanStage1.rotation.x += safeDt * 3.8 * speed;
      // HP compressor spool spins slightly faster on coaxial shaft
      this.compRotors.forEach((st, i) => {
        st.rotation.x += safeDt * 5.8 * speed * (i % 2 === 0 ? 1 : -1);
      });
      this.turbineStages.forEach((st, i) => {
        st.rotation.x += safeDt * 6.8 * speed * (i % 2 === 0 ? -1 : 1);
      });

      // Shock-diamond exhaust pressure rings appear only near Max Thrust (> 15,800 RPM)
      const showShock = this.rpmNorm > 0.9;
      this.shockRings.forEach((sr, i) => {
        sr.visible = showShock;
        if (showShock) {
          const pulse = (this.elapsedClock * (1.8 + this.rpmNorm * 2.5) + i * 0.33) % 1;
          sr.position.x = 0.165 + pulse * 0.088;
          sr.scale.setScalar(1.0 - pulse * 0.45 + this.rpmNorm * 0.18);
        }
      });
      this.shockRingMat.opacity = showShock
        ? (0.08 + (this.rpmNorm - 0.9) * 2.6) * this.trackingDimFactor
        : 0;

      if (this.anomalyCanMesh) {
        this.anomalyCanMat.opacity = this.thermalAnomaly
          ? 0.42 + 0.48 * Math.abs(Math.sin(this.elapsedClock * 12.0))
          : 0;
      }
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
    this.combustorMat.uniforms.uTime.value = this.elapsedClock;
    this.combustorMat.uniforms.uDrift.value = motion;

    // Update 280 rising instanced bokeh dust particles facing camera
    if (!paused && !this.prefersReducedMotion) {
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
