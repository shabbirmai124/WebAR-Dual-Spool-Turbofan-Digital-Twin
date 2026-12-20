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
    const sig = `${valText}|${r.n1}|${r.tit}|${r.lubeHealth}|${ref.history[ref.history.length - 1].toFixed(2)}`;
    if (!force && sig === ref.lastRenderedSig) return;
    ref.lastRenderedSig = sig;

    ref.valueEl.textContent = valText;
    const [min, max] = ref.def.range;
    const span = Math.max(0.001, max - min);

    const extraWave = ref.el.querySelector('.hc-extra-wave') as HTMLElement;

    if (ref.def.vizType === 'tach-spark') {
      // Tachometer arc gauge right side
      const pct = THREE.MathUtils.clamp((r.velocity - min) / span, 0, 1);
      const angleDeg = -125 + pct * 250;
      ref.vizEl.innerHTML = `
        <svg viewBox="0 0 88 64" class="hc-tach-svg" aria-hidden="true">
          <defs>
            <linearGradient id="tachGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#00E5FF" />
              <stop offset="72%" stop-color="#34D399" />
              <stop offset="100%" stop-color="#FFB020" />
            </linearGradient>
          </defs>
          <path d="M 14 52 A 30 30 0 1 1 74 52" fill="none" stroke="rgba(148,163,184,0.22)" stroke-width="5" stroke-linecap="round"/>
          <path d="M 14 52 A 30 30 0 1 1 74 52" fill="none" stroke="url(#tachGrad)" stroke-width="5" stroke-linecap="round"
            stroke-dasharray="${(pct * 134).toFixed(1)} 160"/>
          <g transform="translate(44,44) rotate(${angleDeg.toFixed(1)})">
            <line x1="0" y1="0" x2="0" y2="-24" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>
          </g>
          <circle cx="44" cy="44" r="3.5" fill="#00E5FF"/>
        </svg>
      `;

      // Live jagged cyan waveform sparkline strip underneath
      const pts = ref.history
        .map((v, i) => {
          const x = (i / (ref.history.length - 1)) * 260;
          const y = 26 - THREE.MathUtils.clamp((v - min) / span, 0.08, 0.92) * 20 + Math.sin(i * 2.1) * 5;
          return `${x.toFixed(1)},${THREE.MathUtils.clamp(y, 2, 30).toFixed(1)}`;
        })
        .join(' ');
      extraWave.innerHTML = `
        <svg viewBox="0 0 260 32" preserveAspectRatio="none" class="hc-wave-svg" aria-hidden="true">
          <line x1="0" y1="16" x2="260" y2="16" stroke="rgba(0,229,255,0.16)" stroke-dasharray="3 3"/>
          <polyline points="${pts}" fill="none" stroke="#00E5FF" stroke-width="1.5" stroke-linejoin="round"/>
        </svg>
      `;

      ref.footerEl.innerHTML = `
        <span>N1: <strong>${r.n1.toFixed(1)}%</strong></span>
        <span>VIB: <strong>${r.vibration.toFixed(2)} mm/s</strong></span>
        <span>BEARING T: <strong>${Math.round(r.bearingTemp)}°C</strong></span>
      `;
    } else if (ref.def.vizType === 'thermal-chamber') {
      // Photorealistic cross-section thermal nozzle plume graphic synced to live thermal readout
      const heatRatio = THREE.MathUtils.clamp((r.thermal - 450) / 400, 0, 1);
      const hotStop = (35 + heatRatio * 30).toFixed(0);
      ref.vizEl.innerHTML = `
        <div class="hc-thermal-box" aria-hidden="true">
          <svg viewBox="0 0 116 46" class="hc-thermal-svg">
            <defs>
              <linearGradient id="nozFlame" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stop-color="#0ea5e9" stop-opacity="0.3"/>
                <stop offset="28%" stop-color="#2563eb" stop-opacity="0.45"/>
                <stop offset="${hotStop}%" stop-color="#ff6b00" stop-opacity="0.95"/>
                <stop offset="76%" stop-color="#fde047" stop-opacity="${(0.65 + heatRatio * 0.35).toFixed(2)}"/>
                <stop offset="100%" stop-color="#ef4444" stop-opacity="0.55"/>
              </linearGradient>
              <radialGradient id="nozCore" cx="0.68" cy="0.5" r="0.38">
                <stop offset="0%" stop-color="#ffffff" stop-opacity="${(0.45 + heatRatio * 0.45).toFixed(2)}"/>
                <stop offset="48%" stop-color="#ffb020" stop-opacity="0.88"/>
                <stop offset="100%" stop-color="#ff6b00" stop-opacity="0"/>
              </radialGradient>
            </defs>
            <path d="M 4 10 L 34 10 L 56 16 L 82 14 L 112 18 L 112 28 L 82 32 L 56 30 L 34 36 L 4 36 Z"
              fill="url(#nozFlame)" stroke="rgba(255,176,32,0.55)" stroke-width="0.9"/>
            <ellipse cx="78" cy="23" rx="${(20 + heatRatio * 14).toFixed(1)}" ry="${(10 + heatRatio * 4).toFixed(1)}" fill="url(#nozCore)"/>
            <line x1="20" y1="0" x2="20" y2="46" stroke="rgba(255,255,255,0.08)" stroke-width="0.7"/>
            <line x1="58" y1="0" x2="58" y2="46" stroke="rgba(255,255,255,0.08)" stroke-width="0.7"/>
            <line x1="94" y1="0" x2="94" y2="46" stroke="rgba(255,255,255,0.08)" stroke-width="0.7"/>
            <line x1="0" y1="23" x2="116" y2="23" stroke="rgba(255,255,255,0.12)" stroke-dasharray="3 3" stroke-width="0.7"/>
          </svg>
        </div>
      `;
      extraWave.innerHTML = '';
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
    const baseRpm = this.overrideRpm ?? 14106;
    const rpm = Math.round(baseRpm + Math.sin(t * 0.45) * 95 + Math.cos(t * 0.92) * 35);
    const rpmNorm = THREE.MathUtils.clamp((rpm - 8000) / 8500, 0, 1);

    const coupledTemp = 422 + rpmNorm * 310;
    const baseTemp = this.overrideThermal ?? coupledTemp;
    const thermal = Math.round(baseTemp + Math.sin(t * 0.35 + 1.1) * 4);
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
