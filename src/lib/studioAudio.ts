class SlotAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  setMuted(muted: boolean) {
    this.muted = muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playClick() {
    this.playTone(520, 320, 0.06, 'triangle', 0.08);
  }

  playSpinStart() {
    this.playTone(180, 390, 0.14, 'sawtooth', 0.06);
    this.playTone(260, 120, 0.1, 'triangle', 0.05, 0.05);
  }

  playReelStop(colIndex: number) {
    const pitch = 115 + colIndex * 18;
    this.playTone(pitch * 1.4, pitch * 0.6, 0.08, 'triangle', 0.12);
    this.playTone(pitch * 0.8, 55, 0.05, 'sine', 0.1);
  }

  playScatterHit(count: number) {
    const base = 440 + Math.min(count, 4) * 110;
    this.playTone(base, base * 1.25, 0.22, 'triangle', 0.12);
    this.playTone(base * 1.5, base * 1.5, 0.18, 'sine', 0.08, 0.06);
  }

  playWinSmall() {
    this.playTone(523.25, 523.25, 0.12, 'triangle', 0.1, 0);
    this.playTone(659.25, 659.25, 0.12, 'triangle', 0.1, 0.07);
    this.playTone(783.99, 783.99, 0.18, 'triangle', 0.11, 0.14);
  }

  playBigWin() {
    const notes = [392, 493.88, 587.33, 783.99, 987.77];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 1.02, 0.28, 'sawtooth', 0.07, idx * 0.07);
      this.playTone(n * 0.5, n * 0.5, 0.3, 'triangle', 0.08, idx * 0.07);
    });
  }

  playDuelExpand() {
    this.playTone(90, 520, 0.24, 'sawtooth', 0.11);
    this.playTone(720, 180, 0.18, 'square', 0.07, 0.14);
  }

  playClawSwallow() {
    this.playTone(640, 190, 0.2, 'sawtooth', 0.1);
    this.playTone(220, 880, 0.18, 'triangle', 0.09, 0.12);
  }

  playCascadePop(step: number) {
    const base = 340 + Math.min(step, 8) * 65;
    this.playTone(base, base * 1.45, 0.12, 'sine', 0.11);
  }

  playCoinFlip(index: number) {
    const base = 760 + (index % 8) * 75;
    this.playTone(base, base * 1.2, 0.09, 'sine', 0.09);
  }

  playBonusTrigger() {
    const fanfare = [329.63, 415.3, 493.88, 659.25, 830.61, 987.77];
    fanfare.forEach((f, i) => {
      this.playTone(f, f, 0.26, 'triangle', 0.12, i * 0.065);
    });
  }

  playKenoBall(step: number, isHit: boolean) {
    if (isHit) {
      const base = 540 + Math.min(step, 9) * 55;
      this.playTone(base, base * 1.35, 0.14, 'triangle', 0.12);
      this.playTone(base * 1.5, base * 1.5, 0.16, 'sine', 0.08, 0.03);
    } else {
      const pitch = 210 + (step % 6) * 14;
      this.playTone(pitch, pitch * 0.72, 0.055, 'sine', 0.06);
    }
  }

  playTransformerCharge() {
    // Classic mechanical servo whirr + power-up sweep
    this.playTone(95, 420, 0.34, 'sawtooth', 0.08);
    this.playTone(180, 90, 0.14, 'square', 0.06, 0.12);
    this.playTone(120, 680, 0.28, 'sawtooth', 0.08, 0.26);
    this.playTone(880, 440, 0.12, 'triangle', 0.08, 0.42);
  }

  playTransformerHit() {
    // Heavy metallic lock + molten gold chord burst
    this.playTone(140, 55, 0.22, 'square', 0.11);
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((f, i) => {
      this.playTone(f, f * 1.01, 0.36, 'triangle', 0.11, i * 0.045);
    });
  }

  playGoldenMiss() {
    // Mechanical vault lock-down buzz
    this.playTone(220, 120, 0.22, 'sawtooth', 0.08);
    this.playTone(155, 78, 0.28, 'triangle', 0.1, 0.09);
  }

  playDiceRoll() {
    for (let i = 0; i < 4; i++) {
      this.playTone(280 + i * 70, 160, 0.045, 'triangle', 0.08, i * 0.055);
    }
  }

  playLadderClimb() {
    const notes = [392, 493.88, 587.33, 783.99, 987.77];
    notes.forEach((n, i) => {
      this.playTone(n, n * 1.12, 0.14, 'triangle', 0.11, i * 0.06);
    });
  }

  playSnakeBite() {
    this.playTone(540, 110, 0.28, 'sawtooth', 0.1);
    this.playTone(240, 72, 0.3, 'square', 0.07, 0.08);
  }

  playCaptureClash() {
    this.playTone(160, 52, 0.24, 'square', 0.12);
    this.playTone(620, 210, 0.18, 'sawtooth', 0.1, 0.04);
    this.playTone(880, 1174, 0.16, 'triangle', 0.09, 0.14);
  }
}

export const slotAudio = new SlotAudioEngine();
