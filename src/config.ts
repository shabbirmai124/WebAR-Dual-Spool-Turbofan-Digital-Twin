import type { CardDefinition, VisualMode } from './types.ts';

export type {
  VisualMode,
  CardStatusTone,
  CardId,
  CardVizType,
  CardSubMetric,
  CardDefinition,
  TelemetryReading,
} from './types.ts';

export const CONFIG = {
  /** Display name shown across the HUD and metadata. */
  projectName: 'Desk Hologram Portal',

  /**
   * Optional custom GLB model URL (supports Draco + KTX2 compression).
   * Leave empty ('') to use the high-detail procedural holographic cutaway jet turbine.
   * Example: './models/my-product.glb'
   */
  customModelUrl: '',

  /**
   * Optional USDZ model URL for native Apple AR Quick Look launcher on iOS Safari.
   * Leave empty ('') to hide the Quick Look link until a model is supplied.
   * Example: './models/my-product.usdz'
   */
  usdzModelUrl: '',

  /**
   * Optional live telemetry JSON endpoint (polled at 1 Hz maximum).
   * Leave empty ('') to use the built-in realistic physics simulation feed.
   * Can also be set via VITE_TELEMETRY_URL in your .env file.
   */
  telemetryEndpoint: (import.meta.env?.VITE_TELEMETRY_URL as string | undefined) || '',

  /** Local path to bundled Draco & Basis/KTX2 decoders (zero external CDN calls). */
  decoderBase: './decoders/',

  /** Default visual mode on launch: 'hybrid' (machined carbon/titanium metal + holo) or 'holo' (translucent cyan/amber cutaway). */
  defaultVisualMode: 'hybrid' as VisualMode,

  /** Real-world meter scale dimensions. */
  scale: {
    emitterOuterDiameter: 0.28,
    emitterInnerDiameter: 0.20,
    heroHeight: 0.28,
    customModelTargetHeight: 0.26,
    minPinchScale: 0.6,
    maxPinchScale: 1.6,
    cameraNear: 0.05,
    cameraFar: 25,
  },

  /** Palette tokens shared across 3D shaders, SVG leaders, and CSS. */
  colors: {
    cyanHex: '#00E5FF',
    cyanInt: 0x00e5ff,
    amberHex: '#FF6B00',
    amberInt: 0xff6b00,
    goldHex: '#FFB020',
    goldInt: 0xffb020,
    emeraldHex: '#34D399',
    emeraldInt: 0x34d399,
    titaniumInt: 0x2a3648,
    obsidianGlass: 'rgba(8, 15, 26, 0.78)',
  },

  /** Choreographed reveal timings (seconds). */
  reveal: {
    ringEnd: 0.4,
    beamEnd: 0.7,
    heroEnd: 1.3,
    cardsStart: 1.3,
    cardStagger: 0.12,
    totalDuration: 1.8,
  },

  /** Telemetry polling / update interval (strictly <= 1 Hz). */
  telemetryIntervalMs: 1000,

  /** Helpful desk-scan tip delay in ms when WebXR hasn't locked a surface. */
  scanHintDelayMs: 6000,

  /** Performance ceilings enforced across rendering setup. */
  performance: {
    maxPixelRatio: 1.75,
    targetTriangles: 95000,
    targetDrawCalls: 45,
  },

  /** 4 crisp 2D glassmorphism HUD cards anchored to exact local coordinates on the turbine assembly. */
  cards: [
    {
      id: 'velocity',
      eyebrow: 'ROTOR STAGE 1',
      title: 'Core Velocity',
      unit: 'RPM',
      initialValue: 14106,
      decimals: 0,
      statusLabel: 'Nominal',
      statusTone: 'nominal',
      accentHex: '#00E5FF',
      borderHex: 'rgba(0, 229, 255, 0.58)',
      slot: 'top-left',
      vizType: 'tach-spark',
      // Front upper fan blade intake edge (LEFT side of engine)
      anchorOffset: [-0.095, 0.048, 0.048],
      subMetrics: [
        { label: 'N1:', key: 'n1', initial: '96.4%' },
        { label: 'VIB:', key: 'vibration', initial: '0.12 mm/s' },
        { label: 'BEARING T:', key: 'bearingTemp', initial: '72°C' },
      ],
      description:
        'High-bypass dual-spool fan assembly featuring 22 wide-chord S-swept carbon-composite blades with machined titanium leading-edge erosion sheaths, interlocking dovetail roots, spiral-marked spinner, and 22 retention clip tabs.',
      specs: [
        { label: 'Fan Blades', value: '22 S-Swept Composite' },
        { label: 'Leading Edge', value: 'Ti-6Al-4V Sheath' },
        { label: 'Booster / OGVs', value: '3-Stage LP / 40 OGVs' },
        { label: 'Redline Ceiling', value: '16,500 RPM' },
      ],
      range: [11000, 16500],
    },
    {
      id: 'thermal',
      eyebrow: 'COMBUSTION CHAMBER',
      title: 'Thermal Output',
      unit: '°C',
      initialValue: 644,
      decimals: 0,
      statusLabel: 'Stable',
      statusTone: 'stable',
      accentHex: '#FFB020',
      borderHex: 'rgba(255, 138, 32, 0.62)',
      slot: 'top-right',
      vizType: 'thermal-chamber',
      // Upper glowing amber combustion loop (RIGHT-CENTER of engine)
      anchorOffset: [0.042, 0.036, 0.032],
      subMetrics: [
        { label: 'TIT:', key: 'tit', initial: '1350 K' },
        { label: 'FUEL FLOW:', key: 'fuelFlow', initial: '1.84 kg/s' },
        { label: 'PRESS:', key: 'pressure', initial: '3.1 MPa' },
        { label: 'NOx:', key: 'nox', initial: 'LOW' },
      ],
      description:
        '12-burner annular combustor core fed by individual radial fuel-injector stems and exterior manifold ring, paired with ceramic-matrix flame arches and two exposed epicyclic bearing cages.',
      specs: [
        { label: 'Burner Geometry', value: '12-Nozzle Annular' },
        { label: 'Liner Material', value: 'SiC Ceramic Matrix' },
        { label: 'Chamber Pressure', value: '3.1 MPa Nominal' },
        { label: 'Thermal Margin', value: '+140 °C Buffer' },
      ],
      range: [520, 780],
    },
    {
      id: 'efficiency',
      eyebrow: 'THERMODYNAMICS',
      title: 'Energy Efficiency',
      unit: '%',
      initialValue: 94.6,
      decimals: 1,
      statusLabel: 'Optimal',
      statusTone: 'optimal',
      accentHex: '#34D399',
      borderHex: 'rgba(52, 211, 153, 0.56)',
      slot: 'bottom-left',
      vizType: 'area-spark',
      // Lower intake shroud / compressor inlet (LEFT-LOWER side of engine)
      anchorOffset: [-0.088, -0.042, 0.052],
      subMetrics: [
        { label: 'PR:', key: 'pressureRatio', initial: '32.4:1' },
        { label: 'MASS FLOW:', key: 'massFlow', initial: '482 kg/s' },
        { label: 'ENTROPY:', key: 'entropy', initial: 'NOM' },
      ],
      description:
        'Real-time Brayton cycle efficiency across a 6-stage counter-rotating HP axial compressor (308 rotor blades + 282 stators) with stepped drum spacers and labyrinth seals.',
      specs: [
        { label: 'HP Compressor', value: '6-Stage (36→68 Blades)' },
        { label: 'Bypass Ratio', value: '9.8 : 1 High' },
        { label: 'Turbine Stages', value: '2-Stage HP + 2-Stage LP' },
        { label: 'Target Band', value: '92.0 – 96.5%' },
      ],
      range: [88, 99],
    },
    {
      id: 'maintenance',
      eyebrow: 'DIAGNOSTICS',
      title: 'Maintenance Cycle',
      unit: '',
      valuePrefix: 'In ',
      valueSuffix: 'd',
      initialValue: 14,
      decimals: 0,
      statusLabel: 'Active',
      statusTone: 'active',
      accentHex: '#FFB020',
      borderHex: 'rgba(255, 138, 32, 0.58)',
      slot: 'bottom-right',
      vizType: 'diag-bars',
      // Rear turbine exhaust housing (RIGHT-LOWER side of engine)
      anchorOffset: [0.095, -0.022, 0.028],
      subMetrics: [
        { label: 'LUBE SYS', key: 'lubeHealth', initial: '94%' },
        { label: 'BLADE WEAR', key: 'bladeHealth', initial: '89%' },
        { label: 'VIBRATION', key: 'vibHealth', initial: '97%' },
        { label: 'ELECTRICAL', key: 'elecHealth', initial: '92%' },
      ],
      description:
        'Predictive inspection window calculated continuously from rotor vibration harmonics, lubricant health, and thermal cycle count.',
      specs: [
        { label: 'Next Service', value: 'Borescope Stage 1–3' },
        { label: 'Cycle Interval', value: '45 Operating Days' },
        { label: 'Hours Logged', value: '1,248 h / 1,800 h' },
        { label: 'Alert Status', value: 'Zero Active Faults' },
      ],
      range: [0, 45],
    },
  ] as const satisfies readonly CardDefinition[],
};
