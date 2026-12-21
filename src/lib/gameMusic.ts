/**
 * Generative background music for HourDrop games. Each game gets its own theme
 * (tempo, key, chord loop, drums, bass, pad, arpeggio and a seeded melody hook),
 * all synthesised live with Web Audio, so nothing is downloaded.
 */
import { audioCore, m2f } from './audioCore';

type Quality = 'min' | 'maj' | 'sus' | 'dom';
type Inst = 'pluck' | 'bell' | 'square' | 'saw';

interface Theme {
  bpm: number;
  swing?: number;
  /** MIDI note of the tonic (bass register) */
  root: number;
  prog: { r: number; q: Quality }[];
  drums: { kick: string; snare: string; hat: string; open?: string; clap?: string; hatVol?: number };
  bass: { pat: string; wave: OscillatorType; lp: number; vol: number };
  pad: { wave: OscillatorType; vol: number; lp: number };
  arp: { every: number; inst: Inst; oct: number; vol: number; pat: number[] } | null;
  lead: { inst: Inst; oct: number; vol: number; density: number; seed: number; minor: boolean } | null;
  /** overall level 0..1 */
  level?: number;
}

const CHORD: Record<Quality, number[]> = {
  min: [0, 3, 7, 12],
  maj: [0, 4, 7, 12],
  sus: [0, 5, 7, 12],
  dom: [0, 4, 7, 10],
};
const PENT_MINOR = [0, 3, 5, 7, 10];
const PENT_MAJOR = [0, 2, 4, 7, 9];

const THEMES: Record<string, Theme> = {
  'iron-megaways': {
    bpm: 98, root: 38,
    prog: [{ r: 0, q: 'min' }, { r: 8, q: 'maj' }, { r: 3, q: 'maj' }, { r: 10, q: 'maj' }],
    drums: { kick: 'x...x..x..x.x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.xx', open: '......x.......x.' },
    bass: { pat: '0..0..0.0..0..5.', wave: 'sawtooth', lp: 420, vol: 0.2 },
    pad: { wave: 'sawtooth', vol: 0.035, lp: 650 },
    arp: { every: 2, inst: 'pluck', oct: 24, vol: 0.05, pat: [0, 1, 2, 1] },
    lead: { inst: 'bell', oct: 24, vol: 0.06, density: 0.35, seed: 11, minor: true },
  },
  'solar-hive': {
    bpm: 108, root: 41,
    prog: [{ r: 0, q: 'maj' }, { r: 7, q: 'maj' }, { r: 9, q: 'min' }, { r: 5, q: 'maj' }],
    drums: { kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', clap: '....x.......x...' },
    bass: { pat: '0.0.8.0.0.0.8.5.', wave: 'triangle', lp: 900, vol: 0.24 },
    pad: { wave: 'triangle', vol: 0.05, lp: 1400 },
    arp: { every: 2, inst: 'pluck', oct: 24, vol: 0.06, pat: [0, 1, 2, 3, 2, 1] },
    lead: { inst: 'bell', oct: 24, vol: 0.07, density: 0.5, seed: 23, minor: false },
  },
  'vault-breaker': {
    bpm: 92, root: 36,
    prog: [{ r: 0, q: 'min' }, { r: 8, q: 'maj' }, { r: 5, q: 'min' }, { r: 7, q: 'dom' }],
    drums: { kick: 'x.....x...x.....', snare: '........x.......', hat: 'x.x.x.x.x.x.x.x.', hatVol: 0.6 },
    bass: { pat: '0.......0.....5.', wave: 'sawtooth', lp: 360, vol: 0.2 },
    pad: { wave: 'sawtooth', vol: 0.03, lp: 520 },
    arp: { every: 4, inst: 'bell', oct: 24, vol: 0.05, pat: [0, 2, 1, 3] },
    lead: { inst: 'square', oct: 24, vol: 0.035, density: 0.2, seed: 5, minor: true },
  },
  'forge-reactor': {
    bpm: 118, root: 40,
    prog: [{ r: 0, q: 'min' }, { r: 10, q: 'maj' }, { r: 8, q: 'maj' }, { r: 10, q: 'maj' }],
    drums: { kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', open: '..x...x...x...x.', clap: '....x.......x...' },
    bass: { pat: '0.0.0.0.0.0.0.0.', wave: 'sawtooth', lp: 520, vol: 0.2 },
    pad: { wave: 'sawtooth', vol: 0.04, lp: 900 },
    arp: { every: 1, inst: 'saw', oct: 24, vol: 0.028, pat: [0, 2, 1, 3, 2, 1, 3, 2] },
    lead: { inst: 'saw', oct: 24, vol: 0.05, density: 0.4, seed: 41, minor: true },
  },
  'neon-drum': {
    bpm: 126, root: 45,
    prog: [{ r: 0, q: 'maj' }, { r: 5, q: 'maj' }, { r: 7, q: 'maj' }, { r: 5, q: 'maj' }],
    drums: { kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', clap: '....x.......x...' },
    bass: { pat: '0.0.5.0.0.0.8.5.', wave: 'square', lp: 700, vol: 0.14 },
    pad: { wave: 'triangle', vol: 0.03, lp: 1500 },
    arp: { every: 1, inst: 'square', oct: 24, vol: 0.03, pat: [0, 1, 2, 3, 2, 1, 0, 1] },
    lead: { inst: 'square', oct: 36, vol: 0.04, density: 0.6, seed: 77, minor: false },
  },
  'golden-keno': {
    bpm: 86, swing: 0.2, root: 43,
    prog: [{ r: 0, q: 'maj' }, { r: 9, q: 'min' }, { r: 2, q: 'min' }, { r: 7, q: 'dom' }],
    drums: { kick: 'x.....x.........', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xx', hatVol: 0.45 },
    bass: { pat: '0...5...8...5...', wave: 'triangle', lp: 700, vol: 0.28 },
    pad: { wave: 'triangle', vol: 0.06, lp: 1100 },
    arp: { every: 4, inst: 'bell', oct: 24, vol: 0.05, pat: [0, 1, 2, 3] },
    lead: { inst: 'bell', oct: 24, vol: 0.07, density: 0.4, seed: 9, minor: false },
  },
  'snakes-ladders': {
    bpm: 104, root: 40,
    prog: [{ r: 0, q: 'maj' }, { r: 10, q: 'maj' }, { r: 5, q: 'maj' }, { r: 0, q: 'maj' }],
    drums: { kick: 'x...x...x...x...', snare: '....x.......x.x.', hat: 'x.x.x.x.x.x.x.x.', hatVol: 0.7 },
    bass: { pat: '0..0..5..0..5...', wave: 'triangle', lp: 800, vol: 0.26 },
    pad: { wave: 'triangle', vol: 0.045, lp: 1300 },
    arp: { every: 2, inst: 'pluck', oct: 24, vol: 0.06, pat: [0, 2, 1, 3, 2] },
    lead: { inst: 'pluck', oct: 24, vol: 0.07, density: 0.55, seed: 31, minor: false },
  },
  ludo: {
    bpm: 112, root: 43,
    prog: [{ r: 0, q: 'maj' }, { r: 9, q: 'min' }, { r: 5, q: 'maj' }, { r: 7, q: 'maj' }],
    drums: { kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', clap: '....x.......x...' },
    bass: { pat: '0..0..8..0..5...', wave: 'triangle', lp: 800, vol: 0.26 },
    pad: { wave: 'triangle', vol: 0.05, lp: 1300 },
    arp: { every: 2, inst: 'bell', oct: 24, vol: 0.05, pat: [0, 1, 2, 1] },
    lead: { inst: 'pluck', oct: 24, vol: 0.07, density: 0.5, seed: 62, minor: false },
  },
  poker: {
    bpm: 78, swing: 0.15, root: 38, level: 0.8,
    prog: [{ r: 0, q: 'min' }, { r: 5, q: 'min' }, { r: 10, q: 'maj' }, { r: 3, q: 'maj' }],
    drums: { kick: 'x.......x.......', snare: '....x.......x...', hat: 'x..x..x..x..x..x', hatVol: 0.4 },
    bass: { pat: '0.......5.......', wave: 'sine', lp: 600, vol: 0.3 },
    pad: { wave: 'triangle', vol: 0.06, lp: 900 },
    arp: null,
    lead: { inst: 'bell', oct: 24, vol: 0.06, density: 0.25, seed: 3, minor: true },
  },
  casino: {
    bpm: 100, root: 36,
    prog: [{ r: 0, q: 'min' }, { r: 5, q: 'dom' }, { r: 0, q: 'min' }, { r: 7, q: 'dom' }],
    drums: { kick: 'x..x..x...x.....', snare: '....x..x....x...', hat: '..x...x...x...x.', hatVol: 0.7 },
    bass: { pat: '0..0.5..0.0..8.5', wave: 'sawtooth', lp: 480, vol: 0.2 },
    pad: { wave: 'triangle', vol: 0.045, lp: 1000 },
    arp: { every: 2, inst: 'pluck', oct: 24, vol: 0.05, pat: [0, 2, 1, 3] },
    lead: { inst: 'bell', oct: 24, vol: 0.06, density: 0.4, seed: 17, minor: true },
  },
};

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Two 16-step melody phrases (scale degree index or -1) shared by all bars of a theme. */
function makeMotifs(t: NonNullable<Theme['lead']>) {
  const r = rng(t.seed);
  const mk = () => {
    const out: number[] = [];
    let deg = 2;
    for (let i = 0; i < 16; i++) {
      const strong = i % 4 === 0;
      const on = i % 2 === 0 && (strong ? r() < t.density + 0.4 : r() < t.density);
      if (!on) {
        out.push(-1);
        continue;
      }
      deg = Math.max(0, Math.min(9, deg + Math.round((r() - 0.5) * 4)));
      out.push(deg);
    }
    return out;
  };
  return [mk(), mk()];
}

const at = (pat: string, i: number) => pat[i % pat.length] !== '.' && pat[i % pat.length] !== undefined;

class GameMusic {
  private id: string | null = null;
  private theme: Theme = THEMES.casino;
  private motifs: number[][] = [];
  private timer: number | null = null;
  private sess: GainNode | null = null;
  private step = 0;
  private nextT = 0;
  private ducks = 0;
  private intensity = 0;
  private unlock: (() => void) | null = null;

  get current() {
    return this.id;
  }

  play(id: string) {
    const key = THEMES[id] ? id : 'casino';
    if (this.id === key && this.timer !== null) return;
    this.halt();
    const ctx = audioCore.context();
    const dest = audioCore.musicDest();
    if (!ctx || !dest) return;
    this.id = key;
    this.theme = THEMES[key];
    this.motifs = this.theme.lead ? makeMotifs(this.theme.lead) : [];
    this.step = 0;
    this.nextT = 0;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.linearRampToValueAtTime(this.ducks > 0 ? 0.0001 : (this.theme.level ?? 1), ctx.currentTime + 1.4);
    g.connect(dest);
    this.sess = g;
    this.timer = window.setInterval(() => this.tick(), 40);
    if (ctx.state === 'suspended') {
      const resume = () => {
        void ctx.resume().catch(() => {});
        cleanup();
      };
      const cleanup = () => {
        window.removeEventListener('pointerdown', resume, true);
        window.removeEventListener('keydown', resume, true);
        window.removeEventListener('touchstart', resume, true);
        this.unlock = null;
      };
      window.addEventListener('pointerdown', resume, true);
      window.addEventListener('keydown', resume, true);
      window.addEventListener('touchstart', resume, true);
      this.unlock = cleanup;
    }
  }

  stop() {
    this.halt();
    this.id = null;
  }

  /** Lower the music to silence while an intro video / fanfare plays. */
  duck(on: boolean) {
    this.ducks = Math.max(0, this.ducks + (on ? 1 : -1));
    const ctx = audioCore.context();
    if (!ctx || !this.sess) return;
    const t = ctx.currentTime;
    this.sess.gain.cancelScheduledValues(t);
    this.sess.gain.setTargetAtTime(this.ducks > 0 ? 0.0001 : (this.theme.level ?? 1), t, this.ducks > 0 ? 0.05 : 0.6);
  }

  /** 0 = base groove, 1 = bonus / feature mode (denser, driving). */
  setIntensity(n: number) {
    this.intensity = n;
  }

  private halt() {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    this.unlock?.();
    const ctx = audioCore.context();
    const s = this.sess;
    this.sess = null;
    if (s && ctx) {
      const t = ctx.currentTime;
      s.gain.cancelScheduledValues(t);
      s.gain.setTargetAtTime(0.0001, t, 0.12);
      window.setTimeout(() => {
        try {
          s.disconnect();
        } catch {
          /* already disconnected */
        }
      }, 900);
    }
  }

  private tick() {
    const ctx = audioCore.context();
    const sess = this.sess;
    if (!ctx || !sess) return;
    if (audioCore.muted) {
      this.nextT = 0;
      return;
    }
    if (ctx.state !== 'running') return;
    if (!this.nextT) this.nextT = ctx.currentTime + 0.08;
    const stepDur = 60 / this.theme.bpm / 4;
    while (this.nextT < ctx.currentTime + 0.16) {
      const swing = this.step % 2 === 1 ? (this.theme.swing ?? 0) * stepDur : 0;
      this.schedule(this.step, this.nextT + swing, stepDur, sess);
      this.nextT += stepDur;
      this.step++;
    }
  }

  private schedule(step: number, t: number, stepDur: number, dest: AudioNode) {
    const th = this.theme;
    const i = step % 16;
    const bar = Math.floor(step / 16) % th.prog.length;
    const ch = th.prog[bar];
    const tones = CHORD[ch.q];
    const hot = this.intensity > 0;
    const rootMidi = th.root + ch.r;

    // Drums
    if (at(th.drums.kick, i)) audioCore.thump(155, 42, 0.34, 0, 0.2, { when: t, dest });
    if (hot && i % 8 === 6) audioCore.thump(150, 45, 0.2, 0, 0.14, { when: t, dest });
    if (at(th.drums.snare, i)) {
      audioCore.noise({ dur: 0.16, vol: 0.12, filter: 'bandpass', f: 1900, q: 0.8, when: t, dest, wet: 0.12 });
      audioCore.tone({ f: 210, f2: 150, dur: 0.1, type: 'triangle', vol: 0.1, when: t, dest });
    }
    if (th.drums.clap && at(th.drums.clap, i)) {
      for (let k = 0; k < 3; k++) {
        audioCore.noise({ dur: 0.07, vol: 0.07, filter: 'bandpass', f: 1500, q: 1.2, when: t + k * 0.012, dest, wet: 0.2 });
      }
    }
    if (at(th.drums.hat, i)) {
      audioCore.noise({ dur: 0.04, vol: 0.05 * (th.drums.hatVol ?? 1), filter: 'highpass', f: 8000, q: 0.5, when: t, dest });
    } else if (hot && i % 2 === 1) {
      audioCore.noise({ dur: 0.03, vol: 0.03, filter: 'highpass', f: 9000, q: 0.5, when: t, dest });
    }
    if (th.drums.open && at(th.drums.open, i)) {
      audioCore.noise({ dur: 0.16, vol: 0.04, filter: 'highpass', f: 7000, q: 0.5, when: t, dest });
    }

    // Bass
    const bp = th.bass.pat[i % th.bass.pat.length];
    if (bp !== '.') {
      const off = bp === '5' ? 7 : bp === '8' ? 12 : 0;
      audioCore.tone({
        f: m2f(rootMidi + off), dur: stepDur * 1.9, type: th.bass.wave, vol: th.bass.vol,
        lp: th.bass.lp * 2.2, lp2: th.bass.lp * 0.6, attack: 0.006, when: t, dest,
      });
    }

    // Pad: one soft chord per bar
    if (i === 0) {
      const dur = stepDur * 16;
      for (const n of tones.slice(0, 3)) {
        for (const d of [-8, 8]) {
          audioCore.tone({
            f: m2f(rootMidi + 24 + n), dur, type: th.pad.wave, vol: th.pad.vol, attack: 0.5,
            detune: d, lp: th.pad.lp, when: t, dest, wet: 0.35,
          });
        }
      }
    }

    // Arpeggio
    const a = th.arp;
    if (a) {
      const every = hot ? Math.max(1, Math.floor(a.every / 2)) : a.every;
      if (i % every === 0) {
        const idx = a.pat[Math.floor(step / every) % a.pat.length];
        const n = tones[idx % tones.length] + (idx >= tones.length ? 12 : 0);
        this.voice(a.inst, m2f(rootMidi + a.oct + n), a.vol, t, stepDur * every * 1.2, dest);
      }
    }

    // Lead hook: phrase A A B A across the 4-bar loop
    const l = th.lead;
    if (l && this.motifs.length) {
      const phrase = this.motifs[bar === 2 ? 1 : 0];
      const deg = phrase[i];
      if (deg >= 0) {
        const scale = l.minor ? PENT_MINOR : PENT_MAJOR;
        const n = scale[deg % 5] + 12 * Math.floor(deg / 5);
        this.voice(l.inst, m2f(rootMidi + l.oct + n), l.vol * (hot ? 1.2 : 1), t, stepDur * 2.4, dest);
      }
    }
  }

  private voice(inst: Inst, f: number, vol: number, t: number, dur: number, dest: AudioNode) {
    switch (inst) {
      case 'bell':
        audioCore.bell(f, vol * 1.4, 0, Math.max(0.5, dur * 1.8), 0.45, { when: t, dest });
        break;
      case 'pluck':
        audioCore.tone({ f, dur: Math.max(0.22, dur), type: 'triangle', vol: vol * 1.5, attack: 0.003, lp: 3600, lp2: 500, when: t, dest, wet: 0.2 });
        break;
      case 'square':
        audioCore.tone({ f, dur: Math.min(0.3, dur), type: 'square', vol: vol * 0.8, attack: 0.004, lp: 2600, lp2: 900, when: t, dest, wet: 0.15 });
        break;
      case 'saw':
        audioCore.tone({ f, dur: Math.min(0.3, dur), type: 'sawtooth', vol: vol * 0.8, attack: 0.004, lp: 2800, lp2: 500, when: t, dest, wet: 0.15 });
        break;
    }
  }
}

export const gameMusic = new GameMusic();

/** Music theme for a GameWindow game id (e.g. "originals_iron_megaways"). */
export function musicThemeForGame(game: string): string {
  if (game === 'ludo') return 'ludo';
  if (game === 'poker') return 'poker';
  const kit = game.replace(/^originals_/, '').replace(/_/g, '-');
  return THEMES[kit] ? kit : 'casino';
}
