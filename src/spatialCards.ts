import * as THREE from 'three';
import {
  CONFIG,
  type CardDefinition,
  type CardId,
  type TelemetryReading,
} from './config.ts';

// Pre-allocated scratch helpers (zero per-frame heap allocations)
const _worldAnchor = new THREE.Vector3();
const _projVec = new THREE.Vector3();

interface CardElementRefs {
  def: CardDefinition;
  index: number;
  el: HTMLElement;
  valueEl: HTMLElement;
  vizEl: HTMLElement;
  footerEl: HTMLElement;
  polyline: SVGPolylineElement;
  outerDot: SVGCircleElement;
  innerDot: SVGCircleElement;
  history: number[];
  lastRenderedSig: string;
}

export interface SpatialCardsOptions {
  hudContainer: HTMLElement;
  svgLayer: SVGSVGElement;
  heroPivot: THREE.Object3D;
  turbineAssembly: THREE.Object3D;
  anchors?: Record<CardId, THREE.Object3D>;
  prefersReducedMotion: boolean;
  onCardSelect: (id: CardId) => void;
  onCardHover?: (id: CardId | null) => void;
  onTelemetryUpdate: (reading: TelemetryReading) => void;
}

const HISTORY_LEN = 24;

function statusSymbol(tone: CardDefinition['statusTone']): string {
  switch (tone) {
    case 'optimal':
      return '✦';
    case 'stable':
    case 'active':
      return '◆';
    case 'warning':
      return '▲';
    default:
      return '✓';
  }
}

function formatReadout(def: CardDefinition, value: number): string {
  const numStr = value.toLocaleString('en-US', {
    minimumFractionDigits: def.decimals,
    maximumFractionDigits: def.decimals,
  });
  return `${def.valuePrefix || ''}${numStr}${def.valueSuffix || ''}`;
}

export class SpatialCards {
  private readonly hudContainer: HTMLElement;
  private readonly svgLayer: SVGSVGElement;
  private readonly heroPivot: THREE.Object3D;
  private readonly turbineAssembly: THREE.Object3D;
  private readonly anchors?: Record<CardId, THREE.Object3D>;
  private readonly onCardSelect: (id: CardId) => void;
  private readonly onCardHover?: (id: CardId | null) => void;
  private readonly onTelemetryUpdate: (reading: TelemetryReading) => void;
  private readonly refs: CardElementRefs[] = [];

  private selectedId: CardId | null = null;
  private visible = true;
  private simTick = 0;
  private telemetryTimer: number | null = null;
  private reading: TelemetryReading;
  private disposed = false;

  // User-controlled parameter overrides
  private overrideRpm: number | null = null;
  private overrideThermal: number | null = null;
  private overrideMaintDays: number | null = null;

  constructor(options: SpatialCardsOptions) {
    this.hudContainer = options.hudContainer;
    this.svgLayer = options.svgLayer;
    this.heroPivot = options.heroPivot;
    this.turbineAssembly = options.turbineAssembly;
    this.anchors = options.anchors;
    this.onCardSelect = options.onCardSelect;
    this.onCardHover = options.onCardHover;
    this.onTelemetryUpdate = options.onTelemetryUpdate;

    this.reading = {
      velocity: 14106,
      thermal: 644,
      efficiency: 94.6,
      maintenance: 14,
      n1: 96.4,
      vibration: 0.12,
      bearingTemp: 72,
      tit: 1350,
      pressure: 3.1,
      fuelFlow: 1.84,
      nox: 'LOW',
      pressureRatio: 32.4,
      massFlow: 482,
      lubeHealth: 94,
      bladeHealth: 89,
      vibHealth: 97,
      elecHealth: 92,
      timestamp: Date.now(),
      source: 'simulated',
    };

    // Build razor-sharp HTML/CSS frosted glass cards + clean SVG leader lines
    const SVG_NS = 'http://www.w3.org/2000/svg';
    CONFIG.cards.forEach((def: CardDefinition, index) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `holo-card holo-card--${def.slot}`;
      el.dataset.cardId = def.id;
      el.dataset.tone = def.statusTone;
      el.dataset.uiInteractive = 'true';
      el.style.setProperty('--card-accent', def.accentHex);
      el.style.setProperty('--card-border', def.borderHex);
      el.setAttribute('aria-label', `${def.title}, inspect details`);

      const unitHtml =
        def.unit && !def.valueSuffix ? `<span class="hc-unit">${def.unit}</span>` : '';

      el.innerHTML = `
        <span class="hc-bracket hc-bracket--tl" aria-hidden="true"></span>
        <span class="hc-bracket hc-bracket--tr" aria-hidden="true"></span>
        <span class="hc-bracket hc-bracket--bl" aria-hidden="true"></span>
        <span class="hc-bracket hc-bracket--br" aria-hidden="true"></span>
        <div class="hc-head">
          <span class="hc-eyebrow">${def.eyebrow}</span>
          <span class="hc-pill" data-tone="${def.statusTone}">
            <span aria-hidden="true">${statusSymbol(def.statusTone)}</span>
            <span>${def.statusLabel}</span>
          </span>
        </div>
        <div class="hc-body">
          <div class="hc-readout">
            <div class="hc-val-row">
              <span class="hc-val"></span>${unitHtml}
            </div>
            <div class="hc-title">${def.title}</div>
          </div>
          <div class="hc-viz"></div>
        </div>
        <div class="hc-extra-wave"></div>
        <div class="hc-footer"></div>
      `;

      // Touch isolation so tapping a card never triggers 3D canvas gestures
      const stop = (e: Event) => e.stopPropagation();
      el.addEventListener('pointerdown', stop);
      el.addEventListener('touchstart', stop, { passive: true });
      el.addEventListener('beforexrselect', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.onCardSelect(def.id);
      });
      el.addEventListener('pointerenter', () => this.onCardHover?.(def.id));
      el.addEventListener('pointerleave', () => this.onCardHover?.(null));

      this.hudContainer.appendChild(el);

      // SVG crisp hairline two-segment elbow leader line + subtle reticle dot
      const polyline = document.createElementNS(SVG_NS, 'polyline');
      polyline.setAttribute('fill', 'none');
      polyline.setAttribute('stroke', def.accentHex);
      polyline.setAttribute('stroke-width', '1.25');
      polyline.setAttribute('stroke-opacity', '0.88');
      polyline.setAttribute('stroke-linejoin', 'round');

      const outerDot = document.createElementNS(SVG_NS, 'circle');
      outerDot.setAttribute('r', '4.2');
      outerDot.setAttribute('fill', 'none');
      outerDot.setAttribute('stroke', def.accentHex);
      outerDot.setAttribute('stroke-width', '1.05');
      outerDot.setAttribute('opacity', '0.78');

      const innerDot = document.createElementNS(SVG_NS, 'circle');
      innerDot.setAttribute('r', '1.9');
      innerDot.setAttribute('fill', '#ffffff');

      this.svgLayer.appendChild(polyline);
      this.svgLayer.appendChild(outerDot);
      this.svgLayer.appendChild(innerDot);

      // Seed smooth waveform history
      const history: number[] = [];
      for (let i = 0; i < HISTORY_LEN; i++) {
        const wave = Math.sin(i * 0.7 + index * 1.8) * 0.012 + Math.cos(i * 1.3) * 0.006;
        history.push(def.initialValue * (1 + wave));
      }

      const ref: CardElementRefs = {
        def,
        index,
        el,
        valueEl: el.querySelector('.hc-val')!,
        vizEl: el.querySelector('.hc-viz')!,
        footerEl: el.querySelector('.hc-footer')!,
        polyline,
        outerDot,
        innerDot,
        history,
        lastRenderedSig: '',
      };
      this.refs.push(ref);
      this.renderCardContent(ref, this.reading, true);
    });

    this.onTelemetryUpdate(this.reading);
    this.startTelemetryLoop();
  }

  private getVal(id: CardId, r: TelemetryReading): number {
    switch (id) {
      case 'velocity':
        return r.velocity;
      case 'thermal':
        return r.thermal;
      case 'efficiency':
        return r.efficiency;
      case 'maintenance':
        return r.maintenance;
    }
  }

  private renderCardContent(ref: CardElementRefs, r: TelemetryReading, force = false): void {
    const val = this.getVal(ref.def.id, r);
    const valText = formatReadout(ref.def, val);
    const sig = `${valText}|${r.n1}|${r.vibration}|${r.bearingTemp}|${r.tit}|${r.fuelFlow}|${r.pressure}|${r.nox}|${r.pressureRatio}|${r.massFlow}|${r.lubeHealth}|${r.bladeHealth}|${r.vibHealth}|${r.elecHealth}|${ref.history[ref.history.length - 1].toFixed(2)}`;
    if (!force && sig === ref.lastRenderedSig) return;
    ref.lastRenderedSig = sig;

    ref.valueEl.textContent = valText;
    const [min, max] = ref.def.range;
    const span = Math.max(0.001, max - min);

    const extraWave = ref.el.querySelector('.hc-extra-wave') as HTMLElement;

    if (ref.def.vizType === 'tach-spark') {
      // Precision calibrated tachometer arc gauge right side (11 radial ticks + subtle redline zone)
      const pct = THREE.MathUtils.clamp((r.velocity - min) / span, 0, 1);
      const angleDeg = -125 + pct * 250;
      const ticks = Array.from({ length: 11 }, (_, i) => {
        const a = ((-125 + i * 25) * Math.PI) / 180;
        const r1 = 23.5;
        const r2 = i % 2 === 0 ? 27.2 : 25.8;
        const x1 = 44 + Math.sin(a) * r1;
        const y1 = 44 - Math.cos(a) * r1;
        const x2 = 44 + Math.sin(a) * r2;
        const y2 = 44 - Math.cos(a) * r2;
        const stroke = i >= 9 ? 'rgba(248,113,113,0.75)' : 'rgba(148,163,184,0.42)';
        return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${stroke}" stroke-width="${i % 2 === 0 ? 1.2 : 0.8}" stroke-linecap="round"/>`;
      }).join('');
      ref.vizEl.innerHTML = `
        <svg viewBox="0 0 88 64" class="hc-tach-svg" aria-hidden="true">
          <defs>
            <linearGradient id="tachGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#00E5FF" />
              <stop offset="68%" stop-color="#34D399" />
              <stop offset="90%" stop-color="#FFB020" />
              <stop offset="100%" stop-color="#F87171" />
            </linearGradient>
          </defs>
          <path d="M 14 52 A 30 30 0 1 1 74 52" fill="none" stroke="rgba(148,163,184,0.18)" stroke-width="4.5" stroke-linecap="round"/>
          <path d="M 65.5 23 A 30 30 0 0 1 74 52" fill="none" stroke="rgba(248,113,113,0.28)" stroke-width="4.5" stroke-linecap="round"/>
          <path d="M 14 52 A 30 30 0 1 1 74 52" fill="none" stroke="url(#tachGrad)" stroke-width="4.5" stroke-linecap="round"
            stroke-dasharray="${(pct * 134).toFixed(1)} 160"/>
          ${ticks}
          <g transform="translate(44,44) rotate(${angleDeg.toFixed(1)})">
            <polygon points="-1.2,3 0,-22 1.2,3" fill="#f8fafc"/>
          </g>
          <circle cx="44" cy="44" r="3.8" fill="#0f172a" stroke="#00E5FF" stroke-width="1.4"/>
          <circle cx="44" cy="44" r="1.4" fill="#00E5FF"/>
        </svg>
      `;

      // Realistic multi-harmonic damped RPM/vibration waveform + subtle cyan fill + live endpoint dot
      const rawPts = ref.history.map((v, i) => {
        const x = (i / (ref.history.length - 1)) * 256;
        const norm = THREE.MathUtils.clamp((v - min) / span, 0.14, 0.88);
        const harmonic =
          Math.sin(i * 0.85 + this.simTick * 0.2) * 2.4 +
          Math.cos(i * 1.9 + this.simTick * 0.1) * 1.15;
        const y = THREE.MathUtils.clamp(27 - norm * 19 + harmonic, 3.5, 29);
        return { x, y };
      });
      const pts = rawPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
      const areaD = `M 0,32 L ${pts.replace(/ /g, ' L ')} L 256,32 Z`;
      const last = rawPts[rawPts.length - 1];
      extraWave.innerHTML = `
        <svg viewBox="0 0 260 32" preserveAspectRatio="none" class="hc-wave-svg" aria-hidden="true">
          <defs>
            <linearGradient id="rpmWaveFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#00E5FF" stop-opacity="0.28"/>
              <stop offset="100%" stop-color="#00E5FF" stop-opacity="0.01"/>
            </linearGradient>
          </defs>
          <line x1="0" y1="8" x2="260" y2="8" stroke="rgba(148,163,184,0.10)" stroke-width="0.7"/>
          <line x1="0" y1="16" x2="260" y2="16" stroke="rgba(0,229,255,0.16)" stroke-dasharray="3 4" stroke-width="0.7"/>
          <line x1="0" y1="24" x2="260" y2="24" stroke="rgba(148,163,184,0.10)" stroke-width="0.7"/>
          <path d="${areaD}" fill="url(#rpmWaveFill)"/>
          <polyline points="${pts}" fill="none" stroke="#00E5FF" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>
          <circle cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="2.6" fill="#e0f2fe" stroke="#00E5FF" stroke-width="1.2"/>
        </svg>
      `;

      ref.footerEl.classList.remove('hc-footer--grid');
      ref.footerEl.innerHTML = `
        <span>N1: <strong>${r.n1.toFixed(1)}%</strong></span>
        <span>VIB: <strong>${r.vibration.toFixed(2)} mm/s</strong></span>
        <span>BEARING T: <strong>${Math.round(r.bearingTemp)}°C</strong></span>
      `;
    } else if (ref.def.vizType === 'thermal-chamber') {
      // Realistic dual-wall annular combustor cross-section schematic synced to live thermal readout
      const heatRatio = THREE.MathUtils.clamp((r.thermal - 450) / 400, 0, 1);
      const hotStop = (32 + heatRatio * 28).toFixed(0);
      ref.vizEl.innerHTML = `
        <div class="hc-thermal-box" aria-hidden="true">
          <svg viewBox="0 0 116 46" class="hc-thermal-svg">
            <defs>
              <linearGradient id="combPlumeGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.72"/>
                <stop offset="22%" stop-color="#f59e0b" stop-opacity="0.92"/>
                <stop offset="${hotStop}%" stop-color="#fff3b0" stop-opacity="${(0.72 + heatRatio * 0.28).toFixed(2)}"/>
                <stop offset="78%" stop-color="#f97316" stop-opacity="0.88"/>
                <stop offset="100%" stop-color="#dc2626" stop-opacity="0.38"/>
              </linearGradient>
              <radialGradient id="combIsoCore" cx="0.46" cy="0.5" r="0.38">
                <stop offset="0%" stop-color="#ffffff" stop-opacity="${(0.50 + heatRatio * 0.42).toFixed(2)}"/>
                <stop offset="52%" stop-color="#fb923c" stop-opacity="0.78"/>
                <stop offset="100%" stop-color="#ea580c" stop-opacity="0"/>
              </radialGradient>
            </defs>
            <!-- Outer & inner ceramic liner walls -->
            <path d="M 16 11 L 32 7 L 78 9 L 106 14" fill="none" stroke="rgba(148,163,184,0.55)" stroke-width="1.4"/>
            <path d="M 16 35 L 32 39 L 78 37 L 106 32" fill="none" stroke="rgba(148,163,184,0.55)" stroke-width="1.4"/>
            <!-- Swirl-cup injector dome -->
            <path d="M 6 18 L 19 18 L 24 14 L 24 32 L 19 28 L 6 28" fill="rgba(51,65,85,0.65)" stroke="rgba(203,213,225,0.52)" stroke-width="1"/>
            <!-- Dilution air cooling ports -->
            <circle cx="44" cy="8.5" r="1.2" fill="#38bdf8" opacity="0.8"/>
            <circle cx="62" cy="8.8" r="1.2" fill="#38bdf8" opacity="0.8"/>
            <circle cx="44" cy="37.5" r="1.2" fill="#38bdf8" opacity="0.8"/>
            <circle cx="62" cy="37.2" r="1.2" fill="#38bdf8" opacity="0.8"/>
            <!-- Turbulent isothermal flame core -->
            <path d="M 24 18 C 38 11, 68 12, 108 18 L 108 28 C 68 34, 38 35, 24 28 Z" fill="url(#combPlumeGrad)"/>
            <ellipse cx="52" cy="23" rx="${(18 + heatRatio * 10).toFixed(1)}" ry="${(7 + heatRatio * 3).toFixed(1)}" fill="url(#combIsoCore)"/>
            <!-- Centerline & exhaust arrow -->
            <line x1="24" y1="23" x2="112" y2="23" stroke="rgba(255,255,255,0.16)" stroke-dasharray="2 3" stroke-width="0.7"/>
            <path d="M 107 20.5 L 112 23 L 107 25.5" fill="none" stroke="rgba(253,186,116,0.75)" stroke-width="1" stroke-linecap="round"/>
          </svg>
        </div>
      `;
      extraWave.innerHTML = '';
      ref.footerEl.classList.add('hc-footer--grid');
      ref.footerEl.innerHTML = `
        <span>TIT: <strong>${Math.round(r.tit)} K</strong></span>
        <span>FUEL FLOW: <strong>${r.fuelFlow.toFixed(2)} kg/s</strong></span>
        <span>PRESS: <strong>${r.pressure.toFixed(1)} MPa</strong></span>
        <span>NOx: <strong>${r.nox}</strong></span>
      `;
    } else if (ref.def.vizType === 'area-spark') {
      // Crisp emerald/cyan filled area chart
      const pts = ref.history.map((v, i) => {
        const x = (i / (ref.history.length - 1)) * 124;
        const y = 52 - THREE.MathUtils.clamp((v - min) / span, 0.12, 0.9) * 44;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      });
      const areaD = `M 0,54 L ${pts.join(' L ')} L 124,54 Z`;
      ref.vizEl.innerHTML = `
        <svg viewBox="0 0 124 54" class="hc-area-svg" aria-hidden="true">
          <defs>
            <linearGradient id="effAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#34D399" stop-opacity="0.48"/>
              <stop offset="100%" stop-color="#00E5FF" stop-opacity="0.02"/>
            </linearGradient>
          </defs>
          <path d="${areaD}" fill="url(#effAreaGrad)"/>
          <polyline points="${pts.join(' ')}" fill="none" stroke="#34D399" stroke-width="2" stroke-linejoin="round"/>
        </svg>
      `;
      extraWave.innerHTML = '';
      ref.footerEl.innerHTML = `
        <span>PR: <strong>${r.pressureRatio.toFixed(1)}:1</strong></span>
        <span>MASS FLOW: <strong>${Math.round(r.massFlow)} kg/s</strong></span>
        <span>ENTROPY: <strong>NOM</strong></span>
      `;
    } else {
      // 4 crisp horizontal gradient diagnostics progress bars
      const bars = [
        { pct: r.lubeHealth, color: '#00E5FF' },
        { pct: r.bladeHealth, color: '#38BDF8' },
        { pct: r.vibHealth, color: '#FFB020' },
        { pct: r.elecHealth, color: '#FF6B00' },
      ];
      ref.vizEl.innerHTML = `
        <div class="hc-bars" aria-hidden="true">
          ${bars
            .map(
              (b) => `
            <div class="hc-bar-track">
              <div class="hc-bar-fill" style="width:${b.pct}%;background:linear-gradient(90deg, ${b.color}66, ${b.color})"></div>
              <span class="hc-bar-knob" style="left:${b.pct}%;background:${b.color}"></span>
            </div>`,
            )
            .join('')}
        </div>
      `;
      extraWave.innerHTML = '';
      ref.footerEl.innerHTML = `
        <span>LUBE SYS</span>
        <span>BLADE WEAR</span>
        <span>VIBRATION</span>
        <span>ELECTRICAL</span>
      `;
    }
  }

  public async fetchTelemetry(): Promise<TelemetryReading> {
    if (CONFIG.telemetryEndpoint) {
      try {
        const res = await fetch(CONFIG.telemetryEndpoint, { cache: 'no-store' });
        if (res.ok) {
          const raw = (await res.json()) as Record<string, unknown>;
          const src = (raw.values as Record<string, unknown>) || raw;
          const num = (k: string, fb: number) =>
            typeof src[k] === 'number' && Number.isFinite(src[k] as number)
              ? (src[k] as number)
              : fb;
          return {
            ...this.reading,
            velocity: num('rpm', num('velocity', this.reading.velocity)),
            thermal: num('temp', num('thermal', this.reading.thermal)),
            efficiency: num('efficiency', this.reading.efficiency),
            maintenance: num('maint', num('maintenance', this.reading.maintenance)),
            timestamp: Date.now(),
            source: 'live',
          };
        }
      } catch {
        // Fallback to realistic simulation feed
      }
    }

    this.simTick += 1;
    const t = this.simTick;
    return this.computeReading(t);
  }

  private computeReading(t: number): TelemetryReading {
    const rawRpm =
      this.overrideRpm !== null
        ? Math.round(this.overrideRpm)
        : Math.round(14106 + Math.sin(t * 0.45) * 95 + Math.cos(t * 0.92) * 35);
    const rpm = THREE.MathUtils.clamp(rawRpm, 8000, 16500);
    const rpmNorm = THREE.MathUtils.clamp((rpm - 8000) / 8500, 0, 1);

    const coupledTemp = 422 + rpmNorm * 310;
    const rawTemp =
      this.overrideThermal !== null
        ? Math.round(this.overrideThermal)
        : Math.round(coupledTemp + Math.sin(t * 0.35 + 1.1) * 4);
    const thermal = THREE.MathUtils.clamp(rawTemp, 450, 850);
    const heatNorm = THREE.MathUtils.clamp((thermal - 450) / 400, 0, 1);

    const maint = this.overrideMaintDays ?? 14;
    const maintRatio = THREE.MathUtils.clamp(maint / 45, 0.08, 1);

    const efficiency = Number(
      THREE.MathUtils.clamp(95.2 - Math.abs(rpmNorm - 0.72) * 5.8 - Math.max(0, heatNorm - 0.5) * 1.4 + Math.sin(t * 0.28) * 0.2, 84.0, 98.4).toFixed(1),
    );
    const n1 = Number(THREE.MathUtils.clamp(62 + rpmNorm * 47.9 + Math.sin(t * 0.4) * 0.25, 52, 104).toFixed(1));
    const vibration = Number((0.05 + rpmNorm * 0.098 + Math.abs(Math.sin(t * 0.6)) * 0.015).toFixed(2));
    const bearingTemp = Math.round(52 + heatNorm * 41 + Math.sin(t * 0.22) * 1.0);
    const tit = Math.round(980 + heatNorm * 760);
    const pressure = Number((1.4 + rpmNorm * 2.36).toFixed(1));
    const fuelFlow = Number((0.68 + rpmNorm * 1.62).toFixed(2));
    const nox = thermal > 740 ? 'ELEV' : thermal > 670 ? 'MOD' : 'LOW';
    const pressureRatio = Number((18 + rpmNorm * 20).toFixed(1));
    const massFlow = Math.round(240 + rpmNorm * 337);

    return {
      velocity: rpm,
      thermal,
      efficiency,
      maintenance: maint,
      n1,
      vibration,
      bearingTemp,
      tit,
      pressure,
      fuelFlow,
      nox,
      pressureRatio,
      massFlow,
      lubeHealth: Math.round(THREE.MathUtils.clamp(55 + maintRatio * 43, 35, 99)),
      bladeHealth: Math.round(THREE.MathUtils.clamp(48 + maintRatio * 46 - rpmNorm * 8, 30, 98)),
      vibHealth: Math.round(THREE.MathUtils.clamp(99 - rpmNorm * 22, 40, 99)),
      elecHealth: Math.round(THREE.MathUtils.clamp(62 + maintRatio * 36, 40, 99)),
      timestamp: Date.now(),
      source: this.overrideRpm !== null || this.overrideThermal !== null ? 'simulated' : 'simulated',
    };
  }

  /** Instantly sync cards & status pills when user drags a parameter slider. */
  public setParameterOverrides(opts: {
    rpm?: number | null;
    thermal?: number | null;
    maintDays?: number | null;
  }): void {
    if ('rpm' in opts) this.overrideRpm = opts.rpm ?? null;
    if ('thermal' in opts) this.overrideThermal = opts.thermal ?? null;
    if ('maintDays' in opts) this.overrideMaintDays = opts.maintDays ?? null;
    const next = this.computeReading(this.simTick);
    this.reading = next;
    for (const ref of this.refs) {
      ref.history.push(this.getVal(ref.def.id, next));
      if (ref.history.length > HISTORY_LEN) ref.history.shift();
      this.renderCardContent(ref, next, true);
      this.syncDynamicStatusPill(ref, next);
    }
    this.onTelemetryUpdate(next);
  }

  private syncDynamicStatusPill(ref: CardElementRefs, r: TelemetryReading): void {
    const pill = ref.el.querySelector('.hc-pill') as HTMLElement | null;
    if (!pill) return;
    let label = ref.def.statusLabel;
    let tone = ref.def.statusTone;
    if (ref.def.id === 'velocity' && r.velocity >= 15600) {
      label = 'High Load';
      tone = 'warning';
    } else if (ref.def.id === 'thermal' && r.thermal >= 740) {
      label = 'Peak Heat';
      tone = 'warning';
    } else if (ref.def.id === 'maintenance' && r.maintenance <= 5) {
      label = 'Service Due';
      tone = 'warning';
    }
    pill.dataset.tone = tone;
    pill.innerHTML = `<span aria-hidden="true">${statusSymbol(tone)}</span><span>${label}</span>`;
  }

  private startTelemetryLoop(): void {
    this.telemetryTimer = window.setInterval(async () => {
      if (this.disposed) return;
      const next = await this.fetchTelemetry();
      if (this.disposed) return;
      this.reading = next;

      for (const ref of this.refs) {
        ref.history.push(this.getVal(ref.def.id, next));
        if (ref.history.length > HISTORY_LEN) ref.history.shift();
        this.renderCardContent(ref, next, false);
        this.syncDynamicStatusPill(ref, next);
      }
      this.onTelemetryUpdate(next);
    }, CONFIG.telemetryIntervalMs);
  }

  public setVisible(v: boolean): void {
    this.visible = v;
    this.hudContainer.hidden = !v;
    this.svgLayer.style.display = v ? 'block' : 'none';
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public selectCard(id: CardId | null): void {
    this.selectedId = id;
    for (const ref of this.refs) {
      const isSelected = id === ref.def.id;
      const isDim = id !== null && !isSelected;
      ref.el.classList.toggle('is-selected', isSelected);
      ref.el.classList.toggle('is-dimmed', isDim);
      ref.polyline.setAttribute('stroke-opacity', isDim ? '0.2' : isSelected ? '1' : '0.82');
      ref.outerDot.setAttribute('opacity', isDim ? '0.2' : '0.88');
      ref.innerDot.setAttribute('opacity', isDim ? '0.25' : '1');
    }
  }

  public getSelectedCard(): CardId | null {
    return this.selectedId;
  }

  public getLatestReading(): TelemetryReading {
    return this.reading;
  }

  /**
   * Projects 3D turbine anchor points directly to 2D SVG elbow leader coordinates every frame.
   * Zero per-frame heap allocations!
   */
  public update(
    _dt: number,
    camera: THREE.Camera,
    getRevealProgress: (index: number) => number,
    _paused = false,
  ): void {
    if (!this.visible) return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    this.svgLayer.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
    this.heroPivot.updateWorldMatrix(true, true);
    this.turbineAssembly.updateWorldMatrix(true, false);

    for (const ref of this.refs) {
      const p = THREE.MathUtils.clamp(getRevealProgress(ref.index), 0, 1);
      ref.el.style.opacity = String(this.selectedId && this.selectedId !== ref.def.id ? p * 0.42 : p);
      ref.el.style.transform = `scale(${(0.92 + p * 0.08).toFixed(3)})`;
      ref.el.style.pointerEvents = p > 0.25 ? 'auto' : 'none';

      if (p < 0.1 || vw < 760) {
        ref.polyline.setAttribute('opacity', '0');
        ref.outerDot.setAttribute('opacity', '0');
        ref.innerDot.setAttribute('opacity', '0');
        continue;
      }

      // Project named Object3D anchor node via getWorldPosition() (fallback to anchorOffset)
      const anchorNode = this.anchors?.[ref.def.id];
      if (anchorNode) {
        anchorNode.getWorldPosition(_worldAnchor);
      } else {
        const [ax, ay, az] = ref.def.anchorOffset;
        _worldAnchor.set(ax, ay, az).applyMatrix4(this.turbineAssembly.matrixWorld);
      }
      _projVec.copy(_worldAnchor).project(camera);

      // Hide leader if anchor is behind camera
      if (_projVec.z > 1) {
        ref.polyline.setAttribute('opacity', '0');
        ref.outerDot.setAttribute('opacity', '0');
        ref.innerDot.setAttribute('opacity', '0');
        continue;
      }

      const tx = (_projVec.x * 0.5 + 0.5) * vw;
      const ty = (-_projVec.y * 0.5 + 0.5) * vh;

      // Start line cleanly from the inner vertical edge of the card
      const rect = ref.el.getBoundingClientRect();
      const isLeft = ref.def.slot === 'top-left' || ref.def.slot === 'bottom-left';
      const sx = isLeft ? rect.right : rect.left;
      const sy = rect.top + rect.height * 0.42;

      // Clean two-segment elbow bend (horizontal stub -> diagonal to engine target)
      const elbowX = isLeft ? sx + Math.max(24, (tx - sx) * 0.38) : sx - Math.max(24, (sx - tx) * 0.38);

      // Smoothly dim & dash target ring if anchor orbits to the far rear side of turbine
      const isRear = _worldAnchor.z < -0.025;
      const depthAlpha = isRear ? p * 0.34 : p;
      ref.polyline.setAttribute('opacity', String(depthAlpha));
      ref.outerDot.setAttribute('opacity', String(depthAlpha));
      ref.outerDot.setAttribute('stroke-dasharray', isRear ? '3 3' : '');
      ref.innerDot.setAttribute('opacity', String(isRear ? depthAlpha : p));
      ref.polyline.setAttribute(
        'points',
        `${sx.toFixed(1)},${sy.toFixed(1)} ${elbowX.toFixed(1)},${sy.toFixed(1)} ${tx.toFixed(1)},${ty.toFixed(1)}`,
      );
      ref.outerDot.setAttribute('cx', tx.toFixed(1));
      ref.outerDot.setAttribute('cy', ty.toFixed(1));
      ref.innerDot.setAttribute('cx', tx.toFixed(1));
      ref.innerDot.setAttribute('cy', ty.toFixed(1));
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.telemetryTimer !== null) {
      window.clearInterval(this.telemetryTimer);
      this.telemetryTimer = null;
    }
    this.hudContainer.innerHTML = '';
    this.svgLayer.innerHTML = '';
  }
}
