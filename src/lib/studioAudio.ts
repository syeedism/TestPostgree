import { audioCore, m2f } from './audioCore';

const MAJ_PENT = [0, 2, 4, 7, 9];
const pent = (i: number, base = 72) => base + MAJ_PENT[i % 5] + 12 * Math.floor(i / 5);

/** Sound effects for the HourDrop Studio cabinets (slots, Golden Keno, Snakes & Ladders). */
class SlotAudioEngine {
  isMuted() {
    return audioCore.muted;
  }

  setMuted(muted: boolean) {
    audioCore.setMuted(muted);
  }

  playClick() {
    audioCore.noise({ dur: 0.03, vol: 0.08, filter: 'highpass', f: 4000 });
    audioCore.tone({ f: 1400, f2: 700, dur: 0.05, type: 'triangle', vol: 0.1 });
  }

  playSpinStart() {
    audioCore.noise({ dur: 0.35, vol: 0.14, filter: 'bandpass', f: 300, f2: 2800, q: 0.9, attack: 0.03 });
    audioCore.tone({ f: 110, f2: 420, dur: 0.3, type: 'sawtooth', vol: 0.07, lp: 900, lp2: 2200 });
    audioCore.thump(150, 55, 0.2, 0, 0.12);
  }

  playReelStop(colIndex: number) {
    const p = 120 + colIndex * 14;
    audioCore.thump(p * 1.6, 48, 0.32, 0, 0.14);
    audioCore.noise({ dur: 0.04, vol: 0.09, filter: 'highpass', f: 2500 });
    audioCore.tone({ f: p * 4, f2: p * 2, dur: 0.07, type: 'triangle', vol: 0.05 });
  }

  playScatterHit(count: number) {
    const n = 72 + Math.min(count, 6) * 2;
    [0, 4, 7].forEach((o, i) => audioCore.bell(m2f(n + o), 0.13, i * 0.04, 1.2, 0.55));
    audioCore.thump(120, 45, 0.25, 0, 0.2);
  }

  playWinSmall() {
    [72, 76, 79, 84].forEach((n, i) => audioCore.bell(m2f(n), 0.11, i * 0.07, 0.9, 0.5));
    for (let i = 0; i < 4; i++) audioCore.bell(2400 + Math.random() * 1600, 0.04, 0.25 + i * 0.05, 0.3, 0.35, { ratio: 2.76 });
  }

  playBigWin() {
    // brass-style fanfare stabs
    const chords = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [72, 76, 79, 84]];
    chords.forEach((c, ci) => {
      c.forEach((n) =>
        audioCore.tone({ f: m2f(n), dur: ci === 3 ? 1.6 : 0.3, type: 'sawtooth', vol: 0.05, delay: ci * 0.22, attack: 0.02, lp: 2600, lp2: 800, wet: 0.35 })
      );
      audioCore.thump(100, 38, 0.3, ci * 0.22, 0.25);
    });
    audioCore.noise({ dur: 1.4, vol: 0.1, filter: 'highpass', f: 6000, delay: 0.66, attack: 0.15, wet: 0.4 });
    for (let i = 0; i < 16; i++) {
      audioCore.bell(m2f(pent(i % 10, 84)) , 0.06, 0.7 + i * 0.07, 0.5, 0.5, { ratio: 2.76 });
    }
    audioCore.thump(70, 28, 0.5, 0.66, 0.7);
  }

  playDuelExpand() {
    audioCore.tone({ f: 80, f2: 600, dur: 0.3, type: 'sawtooth', vol: 0.1, lp: 800, lp2: 3000 });
    audioCore.noise({ dur: 0.3, vol: 0.12, filter: 'bandpass', f: 400, f2: 3500, attack: 0.05 });
    audioCore.thump(110, 40, 0.4, 0.28, 0.3);
    audioCore.bell(m2f(79), 0.1, 0.3, 0.8, 0.5);
  }

  playClawSwallow() {
    audioCore.tone({ f: 700, f2: 120, dur: 0.3, type: 'sine', vol: 0.14 });
    audioCore.noise({ dur: 0.25, vol: 0.1, filter: 'lowpass', f: 2500, f2: 200 });
    audioCore.tone({ f: 200, f2: 900, dur: 0.2, type: 'triangle', vol: 0.08, delay: 0.2 });
  }

  playCascadePop(step: number) {
    const f = m2f(pent(Math.min(step, 12), 74));
    audioCore.tone({ f: f * 0.7, f2: f * 1.6, dur: 0.1, type: 'sine', vol: 0.12 });
    audioCore.bell(f * 2, 0.06, 0.03, 0.5, 0.45);
    audioCore.noise({ dur: 0.03, vol: 0.05, filter: 'highpass', f: 5000 });
  }

  playCoinFlip(index: number) {
    const f = m2f(pent(index % 8, 84));
    audioCore.bell(f, 0.09, 0, 0.5, 0.45, { ratio: 2.76 });
    audioCore.bell(f * 1.5, 0.06, 0.05, 0.4, 0.4, { ratio: 2.76 });
  }

  playBonusTrigger() {
    audioCore.noise({ dur: 0.7, vol: 0.12, filter: 'bandpass', f: 500, f2: 5000, q: 0.8, attack: 0.3, wet: 0.3 });
    [60, 64, 67, 72, 76, 79, 84].forEach((n, i) => audioCore.bell(m2f(n), 0.12, 0.2 + i * 0.07, 1.4, 0.6));
    [60, 67, 72].forEach((n) => audioCore.tone({ f: m2f(n), dur: 1.2, type: 'sawtooth', vol: 0.05, delay: 0.7, lp: 2200, lp2: 600, wet: 0.4 }));
    audioCore.thump(90, 32, 0.5, 0.68, 0.6);
  }

  playKenoBall(step: number, isHit: boolean) {
    if (isHit) {
      const f = m2f(pent(Math.min(step, 12), 76));
      audioCore.bell(f, 0.13, 0, 1.0, 0.55);
      audioCore.bell(f * 2, 0.05, 0.03, 0.5, 0.4);
      audioCore.thump(140, 60, 0.15, 0, 0.1);
    } else {
      const p = 260 + (step % 6) * 25;
      audioCore.tone({ f: p, f2: p * 0.6, dur: 0.07, type: 'sine', vol: 0.09, attack: 0.003 });
      audioCore.noise({ dur: 0.025, vol: 0.05, filter: 'bandpass', f: 1800, q: 2 });
    }
  }

  playTransformerCharge() {
    audioCore.tone({ f: 90, f2: 700, dur: 0.6, type: 'sawtooth', vol: 0.09, lp: 600, lp2: 4000, wet: 0.2 });
    audioCore.noise({ dur: 0.6, vol: 0.1, filter: 'bandpass', f: 800, f2: 6000, q: 3, attack: 0.1 });
    for (let i = 0; i < 6; i++) audioCore.tone({ f: 1800 + i * 300, f2: 900, dur: 0.05, type: 'square', vol: 0.03, delay: 0.1 + i * 0.08 });
  }

  playTransformerHit() {
    audioCore.thump(140, 35, 0.5, 0, 0.4);
    audioCore.noise({ dur: 0.25, vol: 0.18, filter: 'highpass', f: 3000, f2: 800 });
    [72, 79, 84].forEach((n, i) => audioCore.bell(m2f(n), 0.12, 0.06 + i * 0.05, 1.1, 0.55));
  }

  playGoldenMiss() {
    audioCore.tone({ f: 330, f2: 180, dur: 0.3, type: 'triangle', vol: 0.12, lp: 1600 });
    audioCore.tone({ f: 247, f2: 120, dur: 0.35, type: 'triangle', vol: 0.1, delay: 0.1, lp: 1200 });
  }

  playDiceRoll() {
    for (let i = 0; i < 7; i++) {
      const d = i * 0.055 + Math.random() * 0.012;
      audioCore.noise({ dur: 0.05, vol: 0.11, filter: 'bandpass', f: 1400 + Math.random() * 2200, q: 2, delay: d });
      audioCore.tone({ f: 170 + Math.random() * 120, f2: 85, dur: 0.06, type: 'triangle', vol: 0.08, delay: d });
    }
  }

  playLadderClimb() {
    [0, 1, 2, 3, 4, 5, 6].forEach((i) => {
      const f = m2f(pent(i, 67));
      audioCore.tone({ f, f2: f * 1.01, dur: 0.16, type: 'triangle', vol: 0.11, delay: i * 0.065, lp: 2800, lp2: 700, wet: 0.25 });
      audioCore.noise({ dur: 0.02, vol: 0.03, filter: 'highpass', f: 5000, delay: i * 0.065 });
    });
    audioCore.bell(m2f(96), 0.08, 0.5, 0.8, 0.5);
  }

  playSnakeBite() {
    audioCore.noise({ dur: 0.45, vol: 0.14, filter: 'highpass', f: 6000, f2: 2500, q: 0.6 });
    audioCore.tone({ f: 520, f2: 90, dur: 0.4, type: 'sawtooth', vol: 0.12, lp: 2200, lp2: 250 });
    audioCore.thump(120, 40, 0.3, 0.3, 0.25);
  }

  playCaptureClash() {
    audioCore.thump(170, 42, 0.45, 0, 0.3);
    audioCore.noise({ dur: 0.18, vol: 0.14, filter: 'bandpass', f: 2200, q: 0.8 });
    audioCore.bell(m2f(76), 0.1, 0.05, 0.9, 0.5, { ratio: 2.76 });
    audioCore.bell(m2f(83), 0.08, 0.12, 1.0, 0.5, { ratio: 2.76 });
  }
}

export const slotAudio = new SlotAudioEngine();
