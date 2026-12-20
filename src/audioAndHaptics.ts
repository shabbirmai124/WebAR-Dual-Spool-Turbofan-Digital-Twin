/** Procedural Web Audio synthesizer unlocked strictly inside user gesture (iOS Safari compliant). */
export class AudioAndHaptics {
  private ctx: AudioContext | null = null;
  private muted: boolean;

  constructor() {
    let saved = false;
    try {
      saved = localStorage.getItem('portal_muted') === '1';
    } catch {
      saved = false;
    }
    this.muted = saved;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem('portal_muted', this.muted ? '1' : '0');
    } catch {
      // Storage unavailable
    }
    return this.muted;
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
    } catch {
      // Web Audio unsupported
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
    gain.gain.linearRampToValueAtTime(0.055, t + 0.16);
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
    gain.gain.linearRampToValueAtTime(0.038, t + 0.01);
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
    gain.gain.linearRampToValueAtTime(0.042, t + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.38);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
