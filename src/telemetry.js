/**
 * Asset definitions & throttled 1 Hz simulated telemetry engine.
 * Physical scale is authored in real meters (1 unit = 1 meter).
 */

import { CONFIG } from './portalConfig.ts';

export const ASSET_CATALOG = {
  turbine: {
    id: 'turbine',
    name: 'MK-IV Aero Turbine',
    subtitle: 'Turbofan Telemetry Twin · 28 cm footprint',
    footprintMeters: 0.28,
    hoverHeightMeters: 0.115,
    primaryColor: '#22d3ee',
    secondaryColor: '#38bdf8',
    accentColor: '#f59e0b',
    description: 'Futuristic turbine core with velocity, thermal output, efficiency, and maintenance telemetry.',
    cards: [
      {
        id: 'rpm',
        title: 'CORE VELOCITY',
        unit: 'RPM',
        status: 'nominal',
        statusLabel: 'NOMINAL',
        statusGlyph: '●',
        hotspotLocal: [0.0, 0.015, 0.115],
        cardOffset: [-0.185, 0.195, 0.06],
        min: 11200,
        max: 14800,
        decimals: 0,
        detail: 'Primary N1 fan rotor operating inside optimal aerodynamic band. Blade tip clearance stable at 0.42 mm.',
        metricKey: 'rpm'
      },
      {
        id: 'temp',
        title: 'THERMAL OUTPUT',
        unit: '°C',
        status: 'nominal',
        statusLabel: 'STABLE',
        statusGlyph: '▲',
        hotspotLocal: [0.0, 0.01, -0.11],
        cardOffset: [0.19, 0.185, -0.04],
        min: 610,
        max: 760,
        decimals: 0,
        detail: 'EGT thermocouple ring reading nominal thermal spread (±4 °C across 6 radial probes).',
        metricKey: 'temp'
      },
      {
        id: 'efficiency',
        title: 'ENERGY EFFICIENCY',
        unit: '%',
        status: 'nominal',
        statusLabel: 'OPTIMAL',
        statusGlyph: '●',
        hotspotLocal: [-0.05, 0.035, -0.025],
        cardOffset: [-0.20, 0.09, -0.10],
        min: 88,
        max: 100,
        decimals: 1,
        detail: 'Conversion efficiency across the core operating cycle.',
        metricKey: 'efficiency'
      },
      {
        id: 'maint',
        title: 'MAINTENANCE CYCLE',
        unit: 'DAYS',
        status: 'nominal',
        statusLabel: 'ACTIVE',
        statusGlyph: '●',
        hotspotLocal: [0.055, 0.048, -0.015],
        cardOffset: [0.205, 0.125, 0.105],
        min: 0,
        max: 30,
        decimals: 0,
        detail: 'Next scheduled core service is due in the displayed number of days.',
        metricKey: 'maint'
      }
    ]
  },
  battery: {
    id: 'battery',
    name: 'SS-400 Battery Core',
    subtitle: 'Solid-State Pack Twin · 28 cm footprint',
    footprintMeters: 0.28,
    hoverHeightMeters: 0.105,
    primaryColor: '#34d399',
    secondaryColor: '#22d3ee',
    accentColor: '#fbbf24',
    description: 'Modular solid-state energy array featuring discharge power, thermal plate temperature, and cell balance alerts.',
    cards: [
      {
        id: 'power',
        title: 'OUTPUT LOAD',
        unit: 'kW',
        status: 'nominal',
        statusLabel: 'OPTIMAL',
        statusGlyph: '●',
        hotspotLocal: [-0.08, 0.035, 0.05],
        cardOffset: [-0.19, 0.185, 0.055],
        min: 84,
        max: 142,
        decimals: 1,
        detail: 'Six stacked modules delivering balanced 800 V DC bus output with 97.4% inverter conversion efficiency.',
        metricKey: 'power'
      },
      {
        id: 'thermal',
        title: 'CORE TEMP',
        unit: '°C',
        status: 'nominal',
        statusLabel: 'COOLED',
        statusGlyph: '▲',
        hotspotLocal: [0.0, 0.02, -0.075],
        cardOffset: [0.19, 0.18, -0.05],
        min: 28,
        max: 42,
        decimals: 1,
        detail: 'Dielectric cold-plate loop maintaining uniform cell gradient under 1.8 °C across all six bays.',
        metricKey: 'thermal'
      },
      {
        id: 'health',
        title: 'CELL DELTA',
        unit: 'mV',
        status: 'warning',
        statusLabel: 'REBALANCE',
        statusGlyph: '◆',
        hotspotLocal: [0.075, 0.055, 0.025],
        cardOffset: [0.205, 0.12, 0.105],
        min: 8,
        max: 24,
        decimals: 0,
        detail: 'Module 4 drifting slightly below pack median voltage. Passive balancing queued for next idle charge cycle.',
        metricKey: 'health'
      }
    ]
  }
};

export function createTelemetryStore(initialAssetId = 'turbine') {
  let assetId = initialAssetId;
  let tick = 0;
  let timerId = null;
  const feedUrl = CONFIG.telemetryUrl;
  let feedTimer = null;
  let feedController = null;
  let lastSync = null;
  let feedState = feedUrl ? 'snapshot' : 'demo';
  const listeners = new Set();

  const history = {
    rpm: [14080, 14120, 14180, 14160, 14210, 14200],
    temp: [635, 637, 638, 639, 641, 640],
    efficiency: [93.8, 94.0, 94.1, 94.2],
    maint: [14, 14, 14, 14],
    power: [112.4, 115.2, 118.0, 116.5, 119.3, 121.1, 118.8, 120.4, 122.0, 121.4],
    thermal: [33.2, 33.4, 33.7, 33.8, 34.0, 34.2, 34.1, 34.4, 34.3, 34.5],
    health: [14, 15, 15, 16, 17, 17, 18, 17, 18, 18]
  };

  const values = {
    rpm: 14200,
    temp: 640,
    efficiency: 94.2,
    maint: 14,
    power: 121.4,
    thermal: 34.5,
    health: 18
  };

  function sampleMetrics() {
    tick += 1;
    // Smooth sinusoidal drift + small bounded variation so numbers look realistic and calm.
    const nextRpm = Math.round(14200 + Math.sin(tick * 0.45) * 350 + Math.cos(tick * 1.1) * 80);
    const nextTemp = Math.round(640 + Math.sin(tick * 0.35) * 12 + Math.cos(tick * 0.9) * 3);
    const nextMaint = 14;

    const nextPower = Number((118 + Math.sin(tick * 0.4) * 14 + Math.cos(tick * 0.95) * 4.2).toFixed(1));
    const nextThermal = Number((34.2 + Math.sin(tick * 0.3) * 2.1 + Math.cos(tick * 0.8) * 0.6).toFixed(1));
    const nextHealth = Math.round(16 + Math.sin(tick * 0.5) * 4 + Math.cos(tick * 1.3) * 1.2);

    const updates = {
      rpm: nextRpm,
      temp: nextTemp,
      maint: nextMaint,
      efficiency: Number((94.2 + Math.sin(tick * 0.25) * 0.6).toFixed(1)),
      power: nextPower,
      thermal: nextThermal,
      health: nextHealth
    };

    applyUpdates(updates);
  }

  function applyUpdates(updates) {
    const changed = {};
    for (const [k, v] of Object.entries(updates)) {
      if (!(k in values) || !Number.isFinite(v)) continue;
      if (values[k] !== v) {
        values[k] = v;
        changed[k] = true;
      }
      history[k].push(v);
      if (history[k].length > 10) history[k].shift();
    }

    // Update dynamic warning states cleanly with text + glyph (never color-only).
    const snapshot = getSnapshot();
    for (const fn of listeners) {
      fn(snapshot, changed);
    }
  }

  async function pollFeed() {
    if (!feedUrl || feedController) return;
    const controller = new AbortController();
    feedController = controller;
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(feedUrl, { signal: controller.signal });
      if (!response.ok) throw new Error('Feed unavailable');
      const payload = await response.json();
      const updates = payload.values || payload;
      if (!Object.keys(values).some(key => Number.isFinite(updates[key]))) throw new Error('No metrics');
      if (controller.signal.aborted) return;
      lastSync = Date.now();
      feedState = 'live';
      applyUpdates(updates);
    } catch {
      feedState = lastSync ? 'stale' : 'snapshot';
      const snapshot = getSnapshot();
      for (const fn of listeners) fn(snapshot, {});
    } finally {
      window.clearTimeout(timeout);
      if (feedController === controller) feedController = null;
    }
  }

  function formatValue(card, raw) {
    if (card.decimals === 0) return Math.round(raw).toLocaleString();
    return Number(raw).toFixed(card.decimals);
  }

  function getSnapshot() {
    const asset = ASSET_CATALOG[assetId];
    return {
      assetId,
      asset,
      timestamp: Date.now(),
      feed: { state: feedState, lastSync },
      cards: asset.cards.map((card) => {
        const raw = values[card.metricKey];
        const ratio = Math.max(0, Math.min(1, (raw - card.min) / (card.max - card.min)));
        let status = card.status;
        let statusLabel = card.statusLabel;
        let statusGlyph = card.statusGlyph;

        if (card.metricKey === 'temp') {
          if (raw > 655) {
            status = 'warning';
            statusLabel = 'ELEVATED';
            statusGlyph = '◆';
          } else {
            status = 'nominal';
            statusLabel = 'STABLE';
            statusGlyph = '▲';
          }
        }
        if (card.metricKey === 'maint') {
          status = raw <= 2 ? 'alert' : 'nominal';
          statusLabel = raw <= 2 ? 'SERVICE DUE' : 'ACTIVE';
          statusGlyph = raw <= 2 ? '!' : '●';
        }
        if (card.metricKey === 'health') {
          status = raw >= 19 ? 'warning' : 'nominal';
          statusLabel = raw >= 19 ? 'REBALANCE' : 'BALANCED';
          statusGlyph = raw >= 19 ? '◆' : '●';
        }

        return {
          ...card,
          raw,
          displayValue: formatValue(card, raw),
          ratio,
          history: [...history[card.metricKey]],
          status,
          statusLabel,
          statusGlyph
        };
      }),
      rawValues: { ...values }
    };
  }

  function setAsset(nextAssetId) {
    if (!ASSET_CATALOG[nextAssetId] || nextAssetId === assetId) return;
    assetId = nextAssetId;
    const snapshot = getSnapshot();
    for (const fn of listeners) fn(snapshot, { all: true });
  }

  function subscribe(fn) {
    listeners.add(fn);
    fn(getSnapshot(), { all: true });
    return () => listeners.delete(fn);
  }

  function start() {
    if (feedUrl) {
      if (feedTimer !== null) return;
      pollFeed();
      feedTimer = window.setInterval(pollFeed, 5000);
      return;
    }
    if (timerId !== null) return;
    // Calm 1 Hz update cadence prevents redundant 60fps canvas texture uploads on mobile.
    timerId = window.setInterval(sampleMetrics, 1000);
  }

  function stop() {
    if (feedTimer !== null) {
      window.clearInterval(feedTimer);
      feedTimer = null;
    }
    if (feedController) feedController.abort();
    if (timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
    }
  }

  return {
    getSnapshot,
    setAsset,
    subscribe,
    start,
    stop
  };
}

