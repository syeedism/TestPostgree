let ctx: AudioContext | null = null;
let muted = false;

function getCtx(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  if (!ctx) {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    ctx = new AudioCtx();
  }
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

export function setAudioMuted(next: boolean) {
  muted = next;
}

export function isAudioMuted(): boolean {
  return muted;
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', gainVal = 0.08, delay = 0) {
  const c = getCtx();
  if (!c) return;
  const now = c.currentTime + delay;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  osc.connect(gain);
  gain.connect(c.destination);
  osc.start(now);
  osc.stop(now + dur + 0.02);
}

export const oxAudio = {
  click() {
    tone(520, 0.05, 'triangle', 0.045);
  },
  bet() {
    tone(360, 0.07, 'triangle', 0.06);
    tone(540, 0.09, 'sine', 0.05, 0.04);
  },
  win(multiplier = 2) {
    const boost = Math.min(200, Math.log10(Math.max(1, multiplier)) * 90);
    tone(523 + boost, 0.14, 'triangle', 0.07, 0);
    tone(659 + boost, 0.16, 'triangle', 0.07, 0.06);
    tone(784 + boost, 0.24, 'sine', 0.08, 0.12);
  },
  loss() {
    tone(220, 0.16, 'sawtooth', 0.045, 0);
    tone(155, 0.24, 'triangle', 0.05, 0.08);
  },
  gem(step = 1) {
    const pitch = 520 + Math.min(step, 12) * 58;
    tone(pitch, 0.14, 'sine', 0.07);
    tone(pitch * 1.5, 0.18, 'triangle', 0.04, 0.03);
  },
  boom() {
    tone(120, 0.28, 'sawtooth', 0.09, 0);
    tone(68, 0.36, 'square', 0.06, 0.04);
  },
  peg(row = 0) {
    const freq = 660 + (row % 6) * 45 + Math.random() * 40;
    tone(freq, 0.045, 'sine', 0.03);
  },
  card() {
    tone(420 + Math.random() * 80, 0.045, 'triangle', 0.04);
  },
  tick() {
    tone(880, 0.03, 'square', 0.025);
  },
};
