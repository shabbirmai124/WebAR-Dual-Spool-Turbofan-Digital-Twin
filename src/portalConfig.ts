// Paths are relative to the app directory. Leave blank for procedural defaults.
export const CONFIG = {
  projectName: 'Desk Hologram Portal',
  customModelUrl: '',
  customUsdzUrl: '',
  hologramCustomModel: true,
  telemetryUrl: import.meta.env?.VITE_TELEMETRY_URL || '',
  decoderBase: 'decoders/'
};
