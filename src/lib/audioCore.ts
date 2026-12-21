/**
 * Shared Web Audio core for HourDrop: one AudioContext, a mastering chain
 * (compressor + convolution reverb) and small synth helpers used by the
 * sound effects (sound.ts / studioAudio.ts) and the music engine (gameMusic.ts).
 * Everything is synthesised in the browser, so there are no audio files to download.
 */

export type Bus = 'sfx' | 'music';

export interface ToneOpts {
  f: number;
  f2?: number;
  dur: number;
  type?: OscillatorType;
  vol?: number;
  delay?: number;
  /** absolute AudioContext time; overrides delay */
  when?: number;
  attack?: number;
  detune?: number;
  /** reverb send 0..1 */
  wet?: number;
  /** low-pass cutoff (Hz) with optional sweep target lp2 */
  lp?: number;
  lp2?: number;
  bus?: Bus;
  /** connect here instead of a bus (used by the music engine for fades) */
  dest?: AudioNode;
}

export interface NoiseOpts {
  dur: number;
  vol?: number;
  delay?: number;
  when?: number;
  attack?: number;
  filter?: BiquadFilterType;
  f?: number;
  f2?: number;
  q?: number;
  wet?: number;
  bus?: Bus;
  dest?: AudioNode;
}

export const m2f = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

class AudioCore {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private reverbIn!: GainNode;
  private noiseBuf: AudioBuffer | null = null;
  private _muted = false;
  private listeners = new Set<(m: boolean) => void>();

  get muted() {
    return this._muted;
  }

  setMuted(m: boolean) {
    if (m === this._muted) return;
    this._muted = m;
    if (this.ctx) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(m ? 0 : 1, t, 0.04);
    }
    this.listeners.forEach((l) => l(m));
  }

  onMuteChange(fn: (m: boolean) => void) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  /** Returns the context (creating the graph on first use). Never null while the browser supports audio. */
  context(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      const ctx = new Ctor();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this._muted ? 0 : 1;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 5;
      comp.attack.value = 0.004;
      comp.release.value = 0.2;
      this.master.connect(comp);
      comp.connect(ctx.destination);

      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = 0.95;
      this.sfxBus.connect(this.master);
      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = 0.55;
      this.musicBus.connect(this.master);

      // Convolution reverb from a generated decaying-noise impulse.
      const len = Math.floor(ctx.sampleRate * 1.7);
      const ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < len; i++) {
          const t = i / len;
          d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.6) * (1 - Math.exp(-t * 90));
        }
      }
      const conv = ctx.createConvolver();
      conv.buffer = ir;
      this.reverbIn = ctx.createGain();
      this.reverbIn.gain.value = 1;
      const wetOut = ctx.createGain();
      wetOut.gain.value = 0.55;
      this.reverbIn.connect(conv);
      conv.connect(wetOut);
      wetOut.connect(this.master);
    }
    return this.ctx;
  }

  /** Context for sound effects: null when muted. Also resumes a suspended context. */
  live(): AudioContext | null {
    if (this._muted) return null;
    const ctx = this.context();
    if (ctx && ctx.state === 'suspended') void ctx.resume().catch(() => {});
    return ctx;
  }

  musicDest(): AudioNode | null {
    return this.context() ? this.musicBus : null;
  }

  private target(o: { bus?: Bus; dest?: AudioNode }): AudioNode {
    return o.dest ?? (o.bus === 'music' ? this.musicBus : this.sfxBus);
  }

  private noiseBuffer(ctx: AudioContext) {
    if (!this.noiseBuf) {
      const len = ctx.sampleRate * 2;
      const b = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = b;
    }
    return this.noiseBuf;
  }

  tone(o: ToneOpts) {
    const ctx = o.dest ? this.context() : this.live();
    if (!ctx) return;
    const t0 = o.when ?? ctx.currentTime + (o.delay ?? 0);
    const vol = o.vol ?? 0.15;
    const atk = o.attack ?? 0.008;
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(Math.max(20, o.f), t0);
    if (o.f2 && o.f2 !== o.f) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t0 + o.dur);
    if (o.detune) osc.detune.value = o.detune;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    let node: AudioNode = osc;
    if (o.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = 0.8;
      f.frequency.setValueAtTime(o.lp, t0);
      if (o.lp2) f.frequency.exponentialRampToValueAtTime(Math.max(40, o.lp2), t0 + o.dur);
      osc.connect(f);
      node = f;
    }
    node.connect(g);
    const dest = this.target(o);
    g.connect(dest);
    if (o.wet) {
      const s = ctx.createGain();
      s.gain.value = o.wet;
      g.connect(s);
      s.connect(this.reverbIn);
    }
    osc.start(t0);
    osc.stop(t0 + o.dur + 0.05);
  }

  noise(o: NoiseOpts) {
    const ctx = o.dest ? this.context() : this.live();
    if (!ctx) return;
    const t0 = o.when ?? ctx.currentTime + (o.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx);
    src.loop = true;
    const filt = ctx.createBiquadFilter();
    filt.type = o.filter ?? 'bandpass';
    filt.Q.value = o.q ?? 0.9;
    const f = o.f ?? 2000;
    filt.frequency.setValueAtTime(f, t0);
    if (o.f2 && o.f2 !== f) filt.frequency.exponentialRampToValueAtTime(Math.max(30, o.f2), t0 + o.dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(o.vol ?? 0.15, t0 + (o.attack ?? 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.target(o));
    if (o.wet) {
      const s = ctx.createGain();
      s.gain.value = o.wet;
      g.connect(s);
      s.connect(this.reverbIn);
    }
    src.start(t0, Math.random() * 1.5);
    src.stop(t0 + o.dur + 0.05);
  }

  /** FM bell / glass / coin voice. */
  bell(f: number, vol = 0.12, delay = 0, dur = 0.9, wet = 0.5, opts: { when?: number; dest?: AudioNode; bus?: Bus; ratio?: number } = {}) {
    const ctx = opts.dest ? this.context() : this.live();
    if (!ctx) return;
    const t0 = opts.when ?? ctx.currentTime + delay;
    const ratio = opts.ratio ?? 3.51;
    const car = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modG = ctx.createGain();
    const g = ctx.createGain();
    car.type = 'sine';
    mod.type = 'sine';
    car.frequency.value = f;
    mod.frequency.value = f * ratio;
    modG.gain.setValueAtTime(f * 1.6, t0);
    modG.gain.exponentialRampToValueAtTime(f * 0.05, t0 + dur * 0.7);
    mod.connect(modG);
    modG.connect(car.frequency);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    car.connect(g);
    g.connect(this.target(opts));
    if (wet) {
      const s = ctx.createGain();
      s.gain.value = wet;
      g.connect(s);
      s.connect(this.reverbIn);
    }
    car.start(t0);
    mod.start(t0);
    car.stop(t0 + dur + 0.05);
    mod.stop(t0 + dur + 0.05);
  }

  /** Low impact / kick. */
  thump(f = 130, f2 = 40, vol = 0.3, delay = 0, dur = 0.22, opts: { when?: number; dest?: AudioNode } = {}) {
    this.tone({ f, f2, dur, type: 'sine', vol, delay, when: opts.when, dest: opts.dest, attack: 0.002 });
  }

  now() {
    return this.context()?.currentTime ?? 0;
  }
}

export const audioCore = new AudioCore();
