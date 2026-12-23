import { audioCore, m2f } from './audioCore';

const PENT = [0, 2, 4, 7, 9];
const pent = (i: number, base = 72) => base + PENT[i % 5] + 12 * Math.floor(i / 5);

/** HourDrop sound effects: layered synth voices (FM bells, filtered noise, sub thumps) with reverb. */
class SoundEngine {
  get muted() {
    return audioCore.muted;
  }
  set muted(v: boolean) {
    audioCore.setMuted(v);
  }

  click() {
    audioCore.noise({ dur: 0.025, vol: 0.07, filter: 'highpass', f: 4000 });
    audioCore.tone({ f: 1500, f2: 800, dur: 0.045, type: 'triangle', vol: 0.09 });
  }

  safeTile(step = 0) {
    const f = m2f(pent(Math.min(step, 12), 74));
    audioCore.bell(f, 0.13, 0, 0.7, 0.45);
    audioCore.bell(f * 2, 0.04, 0.02, 0.4, 0.4);
  }

  win() {
    [72, 76, 79, 84].forEach((n, i) => audioCore.bell(m2f(n), 0.12, i * 0.075, 1.1, 0.5));
    audioCore.tone({ f: m2f(48), dur: 0.5, type: 'sine', vol: 0.12, wet: 0.2 });
  }

  /** Win jingle that grows with the multiplier: small win, big win (sparkle run), huge win (fanfare + sweep). */
  winTier(mult = 1) {
    this.win();
    if (mult < 2) return;
    const n = mult >= 100 ? 9 : mult >= 10 ? 7 : 5;
    for (let i = 0; i < n; i++) audioCore.bell(m2f(pent(i, 76)), 0.07, 0.3 + i * 0.06, 0.8, 0.5);
    if (mult < 10) return;
    audioCore.noise({ dur: 0.9, vol: 0.06, filter: 'bandpass', f: 600, f2: 6500, q: 0.8, delay: 0.2, wet: 0.3 });
    audioCore.thump(110, 40, 0.32, 0.3, 0.3);
    if (mult < 100) return;
    [60, 64, 67, 72].forEach((note) => audioCore.tone({ f: m2f(note), dur: 1.4, type: 'triangle', vol: 0.06, delay: 0.5, wet: 0.5, lp: 3000 }));
    audioCore.thump(90, 32, 0.4, 0.55, 0.4);
  }

  bust() {
    audioCore.tone({ f: 220, f2: 55, dur: 0.5, type: 'sawtooth', vol: 0.14, lp: 1800, lp2: 150 });
    audioCore.thump(120, 38, 0.4, 0.02, 0.4);
    audioCore.noise({ dur: 0.35, vol: 0.12, filter: 'lowpass', f: 1500, f2: 150 });
  }

  card() {
    audioCore.noise({ dur: 0.07, vol: 0.11, filter: 'bandpass', f: 2600, f2: 1400, q: 1.2 });
    audioCore.tone({ f: 330, f2: 220, dur: 0.05, type: 'triangle', vol: 0.05, delay: 0.015 });
  }

  rain() {
    [79, 83, 86, 91].forEach((n, i) => audioCore.bell(m2f(n), 0.09, i * 0.07, 1.2, 0.65));
  }

  diceRattle() {
    for (let i = 0; i < 7; i++) {
      const d = i * 0.055 + Math.random() * 0.012;
      audioCore.noise({ dur: 0.05, vol: 0.1, filter: 'bandpass', f: 1400 + Math.random() * 2200, q: 2, delay: d });
      audioCore.tone({ f: 180 + Math.random() * 120, f2: 90, dur: 0.06, type: 'triangle', vol: 0.07, delay: d });
    }
  }

  pawnHop(step = 0) {
    const f = 380 * Math.pow(1.06, Math.min(step, 8));
    audioCore.tone({ f, f2: f * 0.8, dur: 0.1, type: 'sine', vol: 0.12, attack: 0.003 });
    audioCore.noise({ dur: 0.03, vol: 0.06, filter: 'highpass', f: 3000 });
  }

  pawnCapture() {
    audioCore.thump(180, 45, 0.4, 0, 0.3);
    audioCore.tone({ f: 120, f2: 520, dur: 0.18, type: 'sawtooth', vol: 0.1, lp: 2000 });
    audioCore.bell(m2f(81), 0.1, 0.1, 0.9, 0.5);
    audioCore.noise({ dur: 0.18, vol: 0.1, filter: 'bandpass', f: 1800, q: 0.7 });
  }

  pawnHome() {
    [72, 76, 79, 84, 88].forEach((n, i) => audioCore.bell(m2f(n), 0.12, i * 0.07, 1.3, 0.55));
    audioCore.thump(110, 45, 0.25, 0, 0.3);
  }

  /** Crash: rocket ignition. */
  launch() {
    audioCore.noise({ dur: 0.9, vol: 0.14, filter: 'bandpass', f: 250, f2: 3200, q: 0.8, attack: 0.08 });
    audioCore.tone({ f: 70, f2: 240, dur: 0.8, type: 'sawtooth', vol: 0.1, lp: 900, lp2: 2500 });
    audioCore.thump(110, 40, 0.3, 0, 0.35);
  }

  /** Crash: climbing tick, pitch rises with the multiplier. */
  climbTick(mult = 1) {
    const f = 420 + Math.min(1400, Math.log(Math.max(1, mult)) * 520);
    audioCore.tone({ f, f2: f * 1.04, dur: 0.05, type: 'triangle', vol: 0.06 });
    audioCore.noise({ dur: 0.02, vol: 0.025, filter: 'highpass', f: 6000 });
  }

  /** Crash: explosion. */
  explode() {
    audioCore.noise({ dur: 1.0, vol: 0.28, filter: 'lowpass', f: 4000, f2: 70, q: 0.6, attack: 0.002 });
    audioCore.thump(100, 28, 0.55, 0, 0.7);
    audioCore.tone({ f: 70, f2: 30, dur: 0.8, type: 'sawtooth', vol: 0.12, lp: 600 });
    audioCore.noise({ dur: 0.08, vol: 0.2, filter: 'highpass', f: 5000 });
  }

  /** Cash-out / coin shower. */
  cashOut() {
    audioCore.bell(m2f(88), 0.12, 0, 0.9, 0.5);
    audioCore.bell(m2f(93), 0.12, 0.09, 1.1, 0.5);
    for (let i = 0; i < 7; i++) {
      audioCore.bell(2000 + Math.random() * 1800, 0.05, 0.18 + i * 0.05, 0.35, 0.4, { ratio: 2.76 });
    }
    audioCore.thump(140, 60, 0.12, 0, 0.12);
  }

  /** Plinko: ball hits a peg; pitch drifts with the row for a melodic cascade. */
  pegTick(row = 0) {
    const f = m2f(pent(row % 10, 84)) * (1 + Math.random() * 0.01);
    audioCore.bell(f, 0.06, 0, 0.18, 0.25, { ratio: 2.76 });
    audioCore.tone({ f: 220, f2: 140, dur: 0.03, type: 'triangle', vol: 0.04 });
  }

  /** Plinko: ball lands in a pocket; bigger multiplier = bigger sound. */
  plinkoLand(mult = 1) {
    if (mult >= 10) {
      [72, 76, 79, 84, 88].forEach((n, i) => audioCore.bell(m2f(n), 0.13, i * 0.07, 1.4, 0.6));
      audioCore.thump(100, 35, 0.45, 0, 0.45);
    } else if (mult >= 1) {
      audioCore.bell(m2f(79), 0.12, 0, 0.9, 0.5);
      audioCore.bell(m2f(84), 0.1, 0.08, 1.0, 0.5);
    } else {
      audioCore.tone({ f: 260, f2: 130, dur: 0.22, type: 'triangle', vol: 0.12 });
      audioCore.thump(110, 50, 0.15, 0, 0.15);
    }
  }

  /** Car horn + impact (Chicken road). */
  honk() {
    audioCore.tone({ f: 233, dur: 0.28, type: 'sawtooth', vol: 0.09, lp: 1400 });
    audioCore.tone({ f: 294, dur: 0.28, type: 'sawtooth', vol: 0.08, lp: 1400, detune: 6 });
    audioCore.thump(120, 35, 0.4, 0.25, 0.3);
    audioCore.noise({ dur: 0.2, vol: 0.14, filter: 'lowpass', f: 2500, f2: 200, delay: 0.25 });
  }

  /** Pump: one air pump, pitch rises with pressure. */
  pumpTick(n = 1, max = 10) {
    const k = n / Math.max(1, max);
    audioCore.noise({ dur: 0.16, vol: 0.12, filter: 'bandpass', f: 500 + k * 1800, f2: 900 + k * 2600, q: 1.1 });
    audioCore.tone({ f: 160 + k * 480, f2: 200 + k * 520, dur: 0.12, type: 'triangle', vol: 0.06 });
  }

  /** Balloon pop. */
  pop() {
    audioCore.noise({ dur: 0.06, vol: 0.25, filter: 'highpass', f: 1800 });
    audioCore.tone({ f: 900, f2: 160, dur: 0.22, type: 'triangle', vol: 0.13 });
    audioCore.thump(140, 50, 0.18, 0, 0.14);
  }
}

export const soundFX = new SoundEngine();
