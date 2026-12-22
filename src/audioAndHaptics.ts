/**
 * Procedural Web Audio synthesizer for UI chimes + real-time dual-spool turbofan
 * engine acoustics (100% Web Audio API, zero external audio files).
 * Unlocked strictly inside a user gesture (iOS Safari compliant).
 */
export class AudioAndHaptics {
  private ctx: AudioContext | null = null;
  private muted: boolean;
  private volume = 0.6;
  private rpmNorm = 0.718;
  private thermalNorm = 0.485;
  private anomaly = false;
  private paused = false;

  // Real-time jet turbine synthesis graph
  private engineStarted = false;
  private engineMasterGain: GainNode | null = null;
  private rumbleGain: GainNode | null = null;
  private rumbleFilter: BiquadFilterNode | null = null;
  private airGain: GainNode | null = null;
  private airFilter: BiquadFilterNode | null = null;
  private n1Osc: OscillatorNode | null = null;
  private n1Osc2: OscillatorNode | null = null;
  private n1Gain: GainNode | null = null;
  private n2Osc: OscillatorNode | null = null;
  private n2Gain: GainNode | null = null;
  private n2Filter: BiquadFilterNode | null = null;
  private surgeLfo: OscillatorNode | null = null;
  private surgeDepth: GainNode | null = null;
  private activeSources: AudioScheduledSourceNode[] = [];

  constructor() {
    let saved = false;
    try {
      saved = localStorage.getItem('portal_muted') === '1';
      const savedVol = Number(localStorage.getItem('portal_volume'));
      if (Number.isFinite(savedVol) && savedVol >= 0 && savedVol <= 1) {
        this.volume = savedVol;
      }
    } catch {
      saved = false;
    }
    this.muted = saved;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public getVolume(): number {
    return this.volume;
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    try {
      localStorage.setItem('portal_volume', this.volume.toFixed(2));
    } catch {
      // Storage unavailable
    }
    this.applyEngineParams();
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem('portal_muted', this.muted ? '1' : '0');
    } catch {
      // Storage unavailable
    }
    if (!this.muted) {
      this.unlock();
    }
    this.applyEngineParams();
    return this.muted;
  }

  public setEngineParams(rpmNorm: number, thermalNorm: number, anomaly = false): void {
    this.rpmNorm = Math.max(0, Math.min(1, rpmNorm));
    this.thermalNorm = Math.max(0, Math.min(1, thermalNorm));
    this.anomaly = anomaly;
    this.applyEngineParams();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.applyEngineParams();
  }

  /** Must be called inside a user-initiated click/tap handler on iOS Safari. */
  public unlock(): void {
    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) {
        this.ctx = new AC();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      if (!this.engineStarted) {
        this.initEngineGraph();
      }
      this.applyEngineParams();
    } catch {
      // Web Audio unsupported
    }
  }

  private createNoiseBuffer(ctx: AudioContext, type: 'pink' | 'brown'): AudioBuffer {
    const length = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    if (type === 'brown') {
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.024 * white) / 1.024;
        data[i] = lastOut * 3.1;
      }
    } else {
      // Paul Kellet pink noise approximation (smooth aerodynamic jet rush)
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.085;
        b6 = white * 0.115926;
      }
    }
    return buffer;
  }

  private initEngineGraph(): void {
    const ctx = this.ctx;
    if (!ctx || this.engineStarted) return;
    this.engineStarted = true;

    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.engineMasterGain = master;

    // 1. Deep combustor low-frequency roar (brown noise through dynamic lowpass)
    const brownSrc = ctx.createBufferSource();
    brownSrc.buffer = this.createNoiseBuffer(ctx, 'brown');
    brownSrc.loop = true;

    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.value = 180;
    rumbleFilter.Q.value = 0.85;

    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0.24;

    brownSrc.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(master);
    brownSrc.start();
    this.rumbleFilter = rumbleFilter;
    this.rumbleGain = rumbleGain;
    this.activeSources.push(brownSrc);

    // 2. High-bypass fan & exhaust shear-layer air rush (pink noise through bandpass)
    const pinkSrc = ctx.createBufferSource();
    pinkSrc.buffer = this.createNoiseBuffer(ctx, 'pink');
    pinkSrc.loop = true;

    const airFilter = ctx.createBiquadFilter();
    airFilter.type = 'bandpass';
    airFilter.frequency.value = 720;
    airFilter.Q.value = 0.62;

    const airGain = ctx.createGain();
    airGain.gain.value = 0.14;

    pinkSrc.connect(airFilter);
    airFilter.connect(airGain);
    airGain.connect(master);
    pinkSrc.start();
    this.airFilter = airFilter;
    this.airGain = airGain;
    this.activeSources.push(pinkSrc);

    // 3. N1 Low-pressure fan spool harmonic hum (dual detuned sine/triangle)
    const n1Osc = ctx.createOscillator();
    n1Osc.type = 'triangle';
    n1Osc.frequency.value = 112;

    const n1Osc2 = ctx.createOscillator();
    n1Osc2.type = 'sine';
    n1Osc2.frequency.value = 224;

    const n1Filter = ctx.createBiquadFilter();
    n1Filter.type = 'lowpass';
    n1Filter.frequency.value = 340;

    const n1Gain = ctx.createGain();
    n1Gain.gain.value = 0.045;

    n1Osc.connect(n1Filter);
    n1Osc2.connect(n1Filter);
    n1Filter.connect(n1Gain);
    n1Gain.connect(master);
    n1Osc.start();
    n1Osc2.start();
    this.n1Osc = n1Osc;
    this.n1Osc2 = n1Osc2;
    this.n1Gain = n1Gain;
    this.activeSources.push(n1Osc, n1Osc2);

    // 4. N2 High-pressure compressor / turbine spool whine (subtle aerospace turbine whistle)
    const n2Osc = ctx.createOscillator();
    n2Osc.type = 'sawtooth';
    n2Osc.frequency.value = 1480;

    const n2Filter = ctx.createBiquadFilter();
    n2Filter.type = 'bandpass';
    n2Filter.frequency.value = 1480;
    n2Filter.Q.value = 4.2;

    const n2Gain = ctx.createGain();
    n2Gain.gain.value = 0.022;

    n2Osc.connect(n2Filter);
    n2Filter.connect(n2Gain);
    n2Gain.connect(master);
    n2Osc.start();
    this.n2Osc = n2Osc;
    this.n2Filter = n2Filter;
    this.n2Gain = n2Gain;
    this.activeSources.push(n2Osc);

    // 5. Subtle anomaly compressor-surge LFO modulating combustor roar
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 4.2;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 0;
    lfo.connect(lfoDepth);
    lfoDepth.connect(rumbleGain.gain);
    lfo.start();
    this.surgeLfo = lfo;
    this.surgeDepth = lfoDepth;
    this.activeSources.push(lfo);
  }

  private applyEngineParams(): void {
    const ctx = this.ctx;
    if (!ctx || !this.engineStarted || !this.engineMasterGain) return;
    const now = ctx.currentTime;
    const tc = 0.14;

    const targetMaster = this.muted || this.paused ? 0 : this.volume * 0.28;
    this.engineMasterGain.gain.setTargetAtTime(targetMaster, now, tc);

    const r = this.rpmNorm;
    const h = this.thermalNorm;

    // Combustor rumble grows louder & brighter as throttle + heat climb
    if (this.rumbleFilter && this.rumbleGain) {
      this.rumbleFilter.frequency.setTargetAtTime(110 + r * 200 + h * 110, now, tc);
      this.rumbleGain.gain.setTargetAtTime(0.18 + r * 0.28 + h * 0.16, now, tc);
    }

    // Air rush sweeps upward with bypass mass flow
    if (this.airFilter && this.airGain) {
      this.airFilter.frequency.setTargetAtTime(420 + r * 1150, now, tc);
      this.airGain.gain.setTargetAtTime(0.08 + r * 0.28, now, tc);
    }

    // N1 fan hum tracks LP rotor RPM
    if (this.n1Osc && this.n1Osc2 && this.n1Gain) {
      const f1 = 68 + r * 92;
      this.n1Osc.frequency.setTargetAtTime(f1, now, tc);
      this.n1Osc2.frequency.setTargetAtTime(f1 * 2.01, now, tc);
      this.n1Gain.gain.setTargetAtTime(0.03 + r * 0.065, now, tc);
    }

    // N2 turbine whine rises smoothly without becoming shrill
    if (this.n2Osc && this.n2Filter && this.n2Gain) {
      const f2 = 820 + r * 1450;
      this.n2Osc.frequency.setTargetAtTime(f2, now, tc);
      this.n2Filter.frequency.setTargetAtTime(f2 * 1.02, now, tc);
      this.n2Gain.gain.setTargetAtTime(0.008 + r * 0.032, now, tc);
    }

    // Subtle acoustic stall/surge pulse during Anomaly preset
    if (this.surgeDepth && this.surgeLfo) {
      this.surgeLfo.frequency.setTargetAtTime(this.anomaly ? 4.8 : 0.8, now, tc);
      this.surgeDepth.gain.setTargetAtTime(this.anomaly ? 0.14 : 0.008, now, tc);
    }
  }

  public haptic(ms = 15): void {
    try {
      navigator.vibrate?.(ms);
    } catch {
      // Vibration API unsupported
    }
  }

  public playPortalOpen(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(108, t);
    osc.frequency.exponentialRampToValueAtTime(216, t + 0.55);
    osc2.frequency.setValueAtTime(216, t);
    osc2.frequency.exponentialRampToValueAtTime(324, t + 0.65);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.055 * this.volume, t + 0.16);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.05);

    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc2.start(t);
    osc.stop(t + 1.1);
    osc2.stop(t + 1.1);
  }

  public playCardClick(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.exponentialRampToValueAtTime(1220, t + 0.065);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.038 * this.volume, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.095);
  }

  public playRelocateSweep(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(360, t);
    osc.frequency.exponentialRampToValueAtTime(108, t + 0.34);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.042 * this.volume, t + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.38);
  }

  public dispose(): void {
    this.activeSources.forEach((src) => {
      try {
        src.stop();
      } catch {
        // Already stopped
      }
    });
    this.activeSources = [];
    this.engineStarted = false;
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
