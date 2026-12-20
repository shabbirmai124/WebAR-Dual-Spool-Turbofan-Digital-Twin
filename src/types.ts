export type VisualMode = 'holo' | 'hybrid';

export type DeliveryTier = 'webxr' | 'live-camera' | 'studio';

export type CardStatusTone = 'nominal' | 'stable' | 'optimal' | 'active' | 'warning';

export type CardId = 'velocity' | 'thermal' | 'efficiency' | 'maintenance';

export type CardVizType = 'tach-spark' | 'thermal-chamber' | 'area-spark' | 'diag-bars';

export type AppUXState =
  | 'landing'
  | 'in-app-guard'
  | 'primer'
  | 'scanning'
  | 'materializing'
  | 'exploring'
  | 'relocating'
  | 'tracking-lost'
  | 'interrupted';

export interface CardSubMetric {
  label: string;
  key: string;
  initial: string;
}

export interface CardDefinition {
  id: CardId;
  eyebrow: string;
  title: string;
  unit: string;
  initialValue: number;
  decimals: number;
  valuePrefix?: string;
  valueSuffix?: string;
  statusLabel: string;
  statusTone: CardStatusTone;
  accentHex: string;
  borderHex: string;
  slot: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
  vizType: CardVizType;
  /** Local anchor point in meters on the hero turbine assembly (relative to heroPivot). */
  anchorOffset: readonly [number, number, number];
  subMetrics: readonly CardSubMetric[];
  description: string;
  specs: readonly { label: string; value: string }[];
  range: readonly [number, number];
}

export interface TelemetryReading {
  velocity: number;
  thermal: number;
  efficiency: number;
  maintenance: number;
  n1: number;
  vibration: number;
  bearingTemp: number;
  tit: number;
  pressure: number;
  fuelFlow: number;
  nox: string;
  pressureRatio: number;
  massFlow: number;
  lubeHealth: number;
  bladeHealth: number;
  vibHealth: number;
  elecHealth: number;
  timestamp: number;
  source: 'simulated' | 'live';
}

export interface CapabilityReport {
  tier: DeliveryTier;
  isIOS: boolean;
  isAndroid: boolean;
  isMobile: boolean;
  isSafari: boolean;
  isInAppBrowser: boolean;
  inAppName: string | null;
  webXRSupported: boolean;
  cameraSupported: boolean;
  prefersReducedMotion: boolean;
  isSoftwareGl: boolean;
  isSecureContext: boolean;
}

export interface PortalAnalyticsEvent {
  name: string;
  timestamp: number;
  detail?: Record<string, unknown>;
}
