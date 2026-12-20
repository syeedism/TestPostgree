class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private getCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playTone(freq: number, duration: number, type: OscillatorType = 'sine', volume = 0.08, delay = 0) {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  click() {
    this.playTone(520, 0.055, 'triangle', 0.05);
  }

  safeTile(step = 0) {
    const base = 440 * Math.pow(1.06, Math.min(step, 14));
    this.playTone(base, 0.11, 'sine', 0.08);
  }

  win() {
    this.playTone(523.25, 0.14, 'triangle', 0.08, 0);
    this.playTone(659.25, 0.14, 'triangle', 0.08, 0.07);
    this.playTone(783.99, 0.22, 'sine', 0.09, 0.14);
  }

  bust() {
    this.playTone(190, 0.18, 'sawtooth', 0.07, 0);
    this.playTone(130, 0.25, 'sawtooth', 0.07, 0.08);
  }

  card() {
    this.playTone(680, 0.045, 'sine', 0.04);
  }

  rain() {
    this.playTone(587.33, 0.12, 'sine', 0.07, 0);
    this.playTone(880, 0.16, 'sine', 0.07, 0.08);
    this.playTone(1174.66, 0.22, 'sine', 0.07, 0.16);
  }

  diceRattle() {
    this.playTone(320, 0.045, 'triangle', 0.05, 0);
    this.playTone(460, 0.045, 'triangle', 0.045, 0.055);
    this.playTone(390, 0.055, 'triangle', 0.05, 0.11);
    this.playTone(580, 0.065, 'sine', 0.055, 0.165);
  }

  pawnHop(step = 0) {
    const freq = 460 * Math.pow(1.05, Math.min(step, 6));
    this.playTone(freq, 0.065, 'sine', 0.055, 0);
  }

  pawnCapture() {
    this.playTone(260, 0.12, 'sawtooth', 0.06, 0);
    this.playTone(440, 0.14, 'triangle', 0.065, 0.06);
    this.playTone(620, 0.16, 'sine', 0.07, 0.12);
  }

  pawnHome() {
    this.playTone(523.25, 0.12, 'triangle', 0.07, 0);
    this.playTone(659.25, 0.14, 'triangle', 0.07, 0.07);
    this.playTone(783.99, 0.16, 'triangle', 0.075, 0.14);
    this.playTone(1046.5, 0.24, 'sine', 0.08, 0.21);
  }

  /** Crash: rocket ignition. */
  launch() {
    this.playTone(90, 0.5, 'sawtooth', 0.05, 0);
    this.playTone(140, 0.45, 'triangle', 0.05, 0.05);
  }

  /** Crash: climbing tick, pitch rises with the multiplier. */
  climbTick(mult = 1) {
    const f = 380 + Math.min(900, Math.log(Math.max(1, mult)) * 420);
    this.playTone(f, 0.05, 'square', 0.025);
  }

  /** Crash: explosion. */
  explode() {
    this.playTone(110, 0.45, 'sawtooth', 0.09, 0);
    this.playTone(70, 0.6, 'square', 0.07, 0.03);
    this.playTone(48, 0.7, 'sawtooth', 0.06, 0.08);
  }

  /** Cash-out / coin shower. */
  cashOut() {
    [0, 0.06, 0.12, 0.18, 0.25].forEach((d, i) => this.playTone(880 + i * 220, 0.12, 'triangle', 0.06, d));
  }

  /** Plinko: ball hits a peg; pitch drifts with the row for a melodic cascade. */
  pegTick(row = 0) {
    const f = 620 + (row % 8) * 38 + Math.random() * 30;
    this.playTone(f, 0.035, 'triangle', 0.035);
  }

  /** Plinko: ball lands in a pocket; bigger multiplier = bigger sound. */
  plinkoLand(mult = 1) {
    if (mult >= 10) {
      [0, 0.07, 0.14, 0.21].forEach((d, i) => this.playTone(660 + i * 220, 0.18, 'triangle', 0.075, d));
      this.playTone(80, 0.4, 'sine', 0.09, 0);
    } else if (mult >= 1) {
      this.playTone(523.25, 0.1, 'triangle', 0.06, 0);
      this.playTone(783.99, 0.16, 'sine', 0.06, 0.07);
    } else {
      this.playTone(200, 0.14, 'sine', 0.06, 0);
    }
  }

  /** Car horn + impact (Chicken road). */
  honk() {
    this.playTone(233, 0.22, 'sawtooth', 0.06, 0);
    this.playTone(294, 0.22, 'sawtooth', 0.05, 0);
    this.playTone(90, 0.3, 'square', 0.08, 0.2);
  }

  /** Pump: one air pump, pitch rises with pressure. */
  pumpTick(n = 1, max = 10) {
    const f = 180 + (n / Math.max(1, max)) * 520;
    this.playTone(f, 0.09, 'sawtooth', 0.04, 0);
    this.playTone(f * 1.5, 0.05, 'triangle', 0.03, 0.07);
  }

  /** Balloon pop. */
  pop() {
    this.playTone(900, 0.04, 'square', 0.09, 0);
    this.playTone(140, 0.25, 'sawtooth', 0.08, 0.02);
  }
}

export const soundFX = new SoundEngine();
