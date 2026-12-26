/**
 * Crash — drawing + timeline engine (no React, no network).
 *
 * The server settles the round instantly (crash point vs. the player's auto-cashout). This engine only
 * *shows* that result: a rocket climbs along an exponential curve; if the round is a win it banks at the
 * auto-cashout line (then a ghost run shows where it would have crashed), otherwise it explodes at the
 * crash point. Payouts are never computed here.
 */

export interface CrashRound {
  won: boolean;
  cashout: number;
  crashPoint: number;
  /** Multiplier the rocket climbs to (cashout when won, crash point when lost). */
  target: number;
  climbMs: number;
  holdMs: number;
  tailMs: number;
  totalMs: number;
  /** Highest multiplier shown on the ghost run after a cash-out. */
  ghostTo: number;
}

export type CrashPhase = 'idle' | 'climb' | 'cash' | 'ghost' | 'boom' | 'done';

export interface CrashState {
  phase: CrashPhase;
  /** Multiplier of the live rocket (frozen at the cash-out once banked). */
  m: number;
  /** Multiplier of the ghost head (only after a cash-out). */
  ghostM: number;
  /** 0..1 progress inside the current phase. */
  q: number;
}

export type CrashEvent = 'tick' | 'cash' | 'crash';

/** Same pacing curve the other multiplier games use, so balance updates stay in step with the animation. */
export function crashClimbMs(target: number): number {
  return Math.round(Math.min(2200, 650 + Math.log10(Math.max(1.01, target)) * 700));
}

export function planCrashRound(i: { won: boolean; cashout: number; crashPoint: number; reducedMotion?: boolean }): CrashRound {
  const cashout = Math.max(1.01, i.cashout || 1.01);
  const crashPoint = Math.max(1, i.crashPoint || 1);
  const target = i.won ? cashout : crashPoint;
  const rm = Boolean(i.reducedMotion);
  const climbMs = rm ? 0 : crashClimbMs(target);
  const holdMs = rm ? 0 : i.won ? 650 : 0;
  const tailMs = rm ? 0 : i.won ? 800 : 1000;
  return {
    won: i.won,
    cashout,
    crashPoint,
    target,
    climbMs,
    holdMs,
    tailMs,
    totalMs: climbMs + holdMs + tailMs,
    ghostTo: i.won ? Math.max(cashout, Math.min(crashPoint, cashout * 6)) : target,
  };
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOut = (q: number) => 1 - Math.pow(1 - clamp01(q), 3);

export function crashStateAt(r: CrashRound, t: number): CrashState {
  const climbQ = r.climbMs > 0 ? clamp01(t / r.climbMs) : 1;
  const ghostM = (q: number) => r.cashout * Math.pow(r.ghostTo / r.cashout, easeOut(q));
  if (t < r.climbMs) return { phase: 'climb', m: Math.pow(r.target, climbQ), ghostM: r.cashout, q: climbQ };
  const afterClimb = t - r.climbMs;
  if (r.won && afterClimb < r.holdMs) return { phase: 'cash', m: r.cashout, ghostM: r.cashout, q: clamp01(afterClimb / r.holdMs) };
  const afterHold = afterClimb - (r.won ? r.holdMs : 0);
  if (afterHold < r.tailMs) {
    const q = clamp01(afterHold / r.tailMs);
    return r.won
      ? { phase: 'ghost', m: r.cashout, ghostM: ghostM(q), q }
      : { phase: 'boom', m: r.crashPoint, ghostM: r.crashPoint, q };
  }
  return { phase: 'done', m: r.won ? r.cashout : r.crashPoint, ghostM: r.won ? r.ghostTo : r.crashPoint, q: 1 };
}

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------

interface Star {
  x: number;
  y: number;
  r: number;
  tw: number;
}
interface Particle {
  kind: 'flame' | 'spark' | 'coin' | 'debris' | 'smoke';
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  rot: number;
  vr: number;
  hue: number;
}
interface Ring {
  x: number;
  y: number;
  age: number;
  color: string;
}

export interface CrashScene {
  stars: Star[];
  particles: Particle[];
  rings: Ring[];
  firedCash: boolean;
  firedBoom: boolean;
  nextTickAt: number;
  shake: number;
  flash: number;
  flashColor: string;
  seed: number;
  clock: number;
}

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createCrashScene(seed = 7): CrashScene {
  const r = rng(seed);
  return {
    stars: Array.from({ length: 90 }, () => ({ x: r(), y: r(), r: 0.4 + r() * 1.5, tw: r() * 6.28 })),
    particles: [],
    rings: [],
    firedCash: false,
    firedBoom: false,
    nextTickAt: 1.05,
    shake: 0,
    flash: 0,
    flashColor: '#fff',
    seed,
    clock: 0,
  };
}

/** Call when a new round starts (clears one-shot flags and effects). */
export function resetCrashScene(s: CrashScene) {
  s.particles = [];
  s.rings = [];
  s.firedCash = false;
  s.firedBoom = false;
  s.nextTickAt = 1.05;
  s.shake = 0;
  s.flash = 0;
}

const GOLD = '#E5A93C';
const GOLD_LIGHT = '#F8D98B';
const RED = '#E55B4D';

const GRID_STEPS = [1.2, 1.5, 2, 3, 4, 5, 7, 10, 15, 20, 30, 50, 70, 100, 150, 200, 300, 500, 700, 1000, 2000, 5000, 10000, 100000, 1000000];

function gridTicks(yMax: number): number[] {
  const all = GRID_STEPS.filter((v) => v < yMax * 0.96);
  if (all.length <= 5) return all;
  const out: number[] = [];
  for (let i = 0; i < 5; i++) out.push(all[Math.round((i / 4) * (all.length - 1))]);
  return [...new Set(out)];
}

function fmt(m: number): string {
  if (m >= 1000) return `${Math.round(m).toLocaleString('en-US')}x`;
  if (m >= 100) return `${m.toFixed(1)}x`;
  return `${m.toFixed(2)}x`;
}

export interface RenderInput {
  round: CrashRound | null;
  /** ms since the round started (ignored when round is null). */
  t: number;
  /** Player's auto-cashout (used for the idle line). */
  cashout: number;
  /** seconds since the previous frame (0 for a static frame). */
  dt: number;
}

export interface RenderOutput {
  state: CrashState;
  events: CrashEvent[];
}

interface Rect {
  l: number;
  t: number;
  r: number;
  b: number;
}

export function renderCrash(
  ctx: CanvasRenderingContext2D,
  scene: CrashScene,
  w: number,
  h: number,
  input: RenderInput
): RenderOutput {
  const { round, t, dt } = input;
  scene.clock += dt;
  const events: CrashEvent[] = [];
  const state: CrashState = round
    ? crashStateAt(round, t)
    : { phase: 'idle', m: 1, ghostM: 1, q: 0 };

  const plot: Rect = { l: 46, t: 20, r: w - 16, b: h - 26 };
  const pw = plot.r - plot.l;
  const ph = plot.b - plot.t;

  // --- camera ---------------------------------------------------------------
  const yTop = (() => {
    if (!round) return Math.max(2, input.cashout * 1.3);
    if (state.phase === 'climb' || state.phase === 'cash') return Math.max(2, state.m * 1.28);
    if (state.phase === 'ghost') {
      const from = Math.max(2, round.cashout * 1.28);
      const to = Math.max(2, round.ghostTo * 1.28);
      return from + (to - from) * easeOut(state.q);
    }
    if (state.phase === 'boom') return Math.max(2, round.crashPoint * 1.28);
    return Math.max(2, (round.won ? round.ghostTo : round.crashPoint) * 1.28);
  })();
  const yOf = (m: number) => plot.b - ((m - 1) / (yTop - 1)) * ph;

  const headT = round ? Math.min(t, round.climbMs) : 0;
  const xWin = Math.max(headT * 1.14, 1500);
  const xOf = (tt: number) => plot.l + (tt / xWin) * pw;
  const finalWin = round && round.climbMs === 0 ? 1 : 0;

  // --- events ---------------------------------------------------------------
  if (round && state.phase === 'climb' && state.m >= scene.nextTickAt) {
    events.push('tick');
    while (scene.nextTickAt <= state.m) scene.nextTickAt *= 1.09;
  }

  // --- shake / flash decay ---------------------------------------------------
  scene.shake = Math.max(0, scene.shake - dt * 28);
  scene.flash = Math.max(0, scene.flash - dt * 2.6);

  ctx.save();
  ctx.clearRect(0, 0, w, h);
  if (scene.shake > 0.2) {
    ctx.translate((Math.sin(scene.clock * 91) * scene.shake) | 0, (Math.cos(scene.clock * 77) * scene.shake) | 0);
  }

  // --- background -----------------------------------------------------------
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0a0806');
  bg.addColorStop(0.65, '#16100a');
  bg.addColorStop(1, '#241709');
  ctx.fillStyle = bg;
  ctx.fillRect(-20, -20, w + 40, h + 40);

  // stars (parallax: drift downward as the rocket gains altitude)
  const scroll = Math.log(Math.max(1, state.phase === 'ghost' ? state.ghostM : state.m)) * 0.16;
  for (const s of scene.stars) {
    const y = (((s.y + scroll * s.r * 0.5) % 1) + 1) % 1;
    const tw = 0.45 + 0.55 * Math.sin(scene.clock * 1.6 + s.tw);
    ctx.globalAlpha = 0.18 + 0.5 * tw * (s.r / 1.9);
    ctx.fillStyle = '#fff6dd';
    ctx.beginPath();
    ctx.arc(s.x * w, y * h, s.r, 0, 6.2832);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // horizon glow
  const glow = ctx.createRadialGradient(w * 0.5, h, 10, w * 0.5, h, h * 0.9);
  glow.addColorStop(0, 'rgba(229,169,60,0.16)');
  glow.addColorStop(1, 'rgba(229,169,60,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // --- grid + axis ----------------------------------------------------------
  ctx.font = "600 10px 'Outfit', system-ui, sans-serif";
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const v of [1, ...gridTicks(yTop)]) {
    const y = yOf(v);
    ctx.strokeStyle = v === 1 ? 'rgba(229,169,60,0.35)' : 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plot.l, y + 0.5);
    ctx.lineTo(plot.r, y + 0.5);
    ctx.stroke();
    ctx.fillStyle = 'rgba(244,240,232,0.45)';
    ctx.fillText(`${v}x`, plot.l - 8, y);
  }

  // --- curves ---------------------------------------------------------------
  const sample = (target: number, climbMs: number, upTo: number) => {
    const pts: [number, number][] = [];
    const n = 90;
    for (let i = 0; i <= n; i++) {
      const tt = (i / n) * upTo;
      const m = climbMs > 0 ? Math.pow(target, clamp01(tt / climbMs)) : target;
      pts.push([xOf(tt), yOf(m)]);
    }
    return pts;
  };

  let head: { x: number; y: number; ang: number } | null = null;
  const crashedLost = round && !round.won && (state.phase === 'boom' || state.phase === 'done');
  const curveColor = crashedLost ? RED : GOLD;

  if (round) {
    const upTo = round.climbMs > 0 ? headT : 0;
    const pts = round.climbMs > 0 ? sample(round.target, round.climbMs, Math.max(upTo, 1)) : [[xOf(0), yOf(1)], [xOf(xWin * 0.9), yOf(round.target)]] as [number, number][];

    // area under the curve
    const last = pts[pts.length - 1];
    const area = ctx.createLinearGradient(0, last[1], 0, plot.b);
    area.addColorStop(0, crashedLost ? 'rgba(229,91,77,0.30)' : 'rgba(229,169,60,0.30)');
    area.addColorStop(1, 'rgba(229,169,60,0)');
    ctx.beginPath();
    ctx.moveTo(pts[0][0], plot.b);
    for (const p of pts) ctx.lineTo(p[0], p[1]);
    ctx.lineTo(last[0], plot.b);
    ctx.closePath();
    ctx.fillStyle = area;
    ctx.fill();

    // ghost run after a cash-out (dashed, dim)
    if (round.won && (state.phase === 'ghost' || state.phase === 'done') && round.ghostTo > round.cashout + 0.001) {
      const gq = state.phase === 'done' ? 1 : easeOut(state.q);
      const gx0 = last[0];
      const gy0 = last[1];
      const gx1 = Math.min(plot.r - 6, gx0 + (plot.r - gx0) * 0.55 * gq);
      const gm = state.phase === 'done' ? round.ghostTo : state.ghostM;
      const gy1 = yOf(gm);
      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = 'rgba(244,240,232,0.38)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(gx0, gy0);
      ctx.quadraticCurveTo(gx0 + (gx1 - gx0) * 0.55, gy0, gx1, gy1);
      ctx.stroke();
      ctx.restore();
      if (state.phase === 'done' || state.q > 0.9) {
        ctx.fillStyle = 'rgba(244,240,232,0.7)';
        ctx.font = "700 10px 'Outfit', system-ui, sans-serif";
        ctx.textAlign = 'right';
        ctx.fillText(`crashed at ${fmt(round.crashPoint)}`, gx1 - 6, Math.max(plot.t + 8, gy1 - 10));
        drawBurst(ctx, gx1, gy1, 7, 'rgba(244,240,232,0.7)');
      }
    }

    // main line with glow
    ctx.save();
    ctx.shadowColor = curveColor;
    ctx.shadowBlur = 16;
    const lg = ctx.createLinearGradient(pts[0][0], 0, last[0], 0);
    lg.addColorStop(0, crashedLost ? '#7a2a22' : '#7a4a10');
    lg.addColorStop(1, crashedLost ? '#ff8a7a' : GOLD_LIGHT);
    ctx.strokeStyle = lg;
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
    ctx.stroke();
    ctx.restore();

    const prev = pts[Math.max(0, pts.length - 4)];
    head = { x: last[0], y: last[1], ang: Math.atan2(last[1] - prev[1], Math.max(0.001, last[0] - prev[0])) };
  }

  // --- auto-cashout line ----------------------------------------------------
  {
    const cm = round ? round.cashout : input.cashout;
    const cy = yOf(cm);
    const lbl = `AUTO CASHOUT ${fmt(cm)}`;
    const banked = round?.won && (state.phase === 'cash' || state.phase === 'ghost' || state.phase === 'done');
    ctx.save();
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = banked ? GOLD_LIGHT : 'rgba(229,169,60,0.7)';
    ctx.lineWidth = banked ? 2 : 1.4;
    const yy = Math.max(plot.t, cy);
    ctx.beginPath();
    ctx.moveTo(plot.l, yy);
    ctx.lineTo(plot.r, yy);
    ctx.stroke();
    ctx.restore();
    ctx.font = "800 10px 'Outfit', system-ui, sans-serif";
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    const tw = ctx.measureText(lbl).width + 14;
    ctx.fillStyle = banked ? 'rgba(229,169,60,0.95)' : 'rgba(229,169,60,0.16)';
    roundRect(ctx, plot.l + 6, yy - 18, tw, 16, 8);
    ctx.fill();
    ctx.fillStyle = banked ? '#1a1206' : GOLD_LIGHT;
    ctx.fillText(cy < plot.t ? `▲ ${lbl}` : lbl, plot.l + 13, yy - 5);
  }

  // --- one-shot effects -----------------------------------------------------
  const rand = rng(scene.seed + Math.floor(scene.clock * 1000));
  if (round && head) {
    if (round.won && !scene.firedCash && (state.phase === 'cash' || state.phase === 'ghost' || state.phase === 'done')) {
      scene.firedCash = true;
      events.push('cash');
      scene.flash = 0.55;
      scene.flashColor = GOLD_LIGHT;
      scene.rings.push({ x: head.x, y: head.y, age: 0, color: GOLD_LIGHT });
      scene.rings.push({ x: head.x, y: head.y, age: -0.12, color: GOLD });
      for (let i = 0; i < 34; i++) {
        const a = -Math.PI / 2 + (rand() - 0.5) * 2.6;
        const sp = 90 + rand() * 230;
        scene.particles.push({ kind: 'coin', x: head.x, y: head.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: 1.1 + rand() * 0.7, size: 4 + rand() * 4, rot: rand() * 6, vr: (rand() - 0.5) * 12, hue: 0 });
      }
    }
    if (!round.won && !scene.firedBoom && (state.phase === 'boom' || state.phase === 'done')) {
      scene.firedBoom = true;
      events.push('crash');
      scene.shake = 11;
      scene.flash = 0.9;
      scene.flashColor = '#ffb089';
      scene.rings.push({ x: head.x, y: head.y, age: 0, color: '#ffb089' });
      for (let i = 0; i < 70; i++) {
        const a = rand() * 6.2832;
        const sp = 70 + rand() * 340;
        scene.particles.push({ kind: 'spark', x: head.x, y: head.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: 0.5 + rand() * 0.8, size: 1.5 + rand() * 3, rot: 0, vr: 0, hue: 10 + rand() * 40 });
      }
      for (let i = 0; i < 10; i++) {
        const a = rand() * 6.2832;
        const sp = 60 + rand() * 160;
        scene.particles.push({ kind: 'debris', x: head.x, y: head.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, life: 0, max: 1.2 + rand() * 0.6, size: 3 + rand() * 4, rot: rand() * 6, vr: (rand() - 0.5) * 14, hue: 0 });
      }
      for (let i = 0; i < 14; i++) {
        scene.particles.push({ kind: 'smoke', x: head.x + (rand() - 0.5) * 12, y: head.y + (rand() - 0.5) * 12, vx: (rand() - 0.5) * 40, vy: -20 - rand() * 40, life: 0, max: 1 + rand() * 0.8, size: 10 + rand() * 14, rot: 0, vr: 0, hue: 0 });
      }
    }
    // exhaust trail while flying
    if (dt > 0 && state.phase === 'climb') {
      for (let i = 0; i < 2; i++) {
        const back = 14 + rand() * 4;
        scene.particles.push({
          kind: 'flame',
          x: head.x - Math.cos(head.ang) * back + (rand() - 0.5) * 4,
          y: head.y - Math.sin(head.ang) * back + (rand() - 0.5) * 4,
          vx: -Math.cos(head.ang) * (40 + rand() * 50) + (rand() - 0.5) * 20,
          vy: -Math.sin(head.ang) * (40 + rand() * 50) + (rand() - 0.5) * 20 + 14,
          life: 0,
          max: 0.35 + rand() * 0.3,
          size: 3 + rand() * 3,
          rot: 0,
          vr: 0,
          hue: 20 + rand() * 25,
        });
      }
    }
  }

  // --- rocket ---------------------------------------------------------------
  const rocketGone = round && !round.won && (state.phase === 'boom' || state.phase === 'done');
  const rocketAt = (() => {
    if (!round) {
      const bob = Math.sin(scene.clock * 2.2) * 2.5;
      return { x: plot.l + 30, y: plot.b - 22 + bob, ang: -Math.PI / 2.6, flying: false };
    }
    if (!head || rocketGone) return null;
    return { x: head.x, y: head.y, ang: state.phase === 'climb' ? head.ang : head.ang, flying: state.phase === 'climb' };
  })();
  if (rocketAt) drawRocket(ctx, rocketAt.x, rocketAt.y, rocketAt.ang, Math.max(0.85, Math.min(1.35, Math.min(w, h * 1.7) / 520)), rocketAt.flying || !round, scene.clock);

  // --- particles ------------------------------------------------------------
  stepParticles(scene, dt);
  drawParticles(ctx, scene);
  for (const rg of scene.rings) {
    rg.age += dt;
    if (rg.age < 0) continue;
    const q = rg.age / 0.7;
    if (q > 1) continue;
    ctx.globalAlpha = (1 - q) * 0.9;
    ctx.strokeStyle = rg.color;
    ctx.lineWidth = 3 * (1 - q) + 1;
    ctx.beginPath();
    ctx.arc(rg.x, rg.y, 8 + q * 90, 0, 6.2832);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  scene.rings = scene.rings.filter((r) => r.age < 0.7);

  // --- big multiplier readout ----------------------------------------------
  {
    const cx = plot.l + pw / 2;
    const cy = plot.t + ph * 0.42;
    const shown = !round ? null : state.m;
    const cashed = round?.won && (state.phase === 'cash' || state.phase === 'ghost' || state.phase === 'done');
    const boomed = crashedLost;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const size = Math.max(40, Math.min(92, w * 0.15));
    ctx.save();
    ctx.shadowColor = boomed ? 'rgba(229,91,77,0.7)' : cashed ? 'rgba(248,217,139,0.8)' : 'rgba(229,169,60,0.35)';
    ctx.shadowBlur = boomed || cashed ? 26 : 14;
    ctx.fillStyle = boomed ? '#ff7c6c' : cashed ? GOLD_LIGHT : '#EEF0FA';
    ctx.font = `900 ${size}px 'Outfit', system-ui, sans-serif`;
    const popScale = state.phase === 'cash' ? 1 + (1 - state.q) * 0.12 : state.phase === 'boom' ? 1 + (1 - state.q) * 0.08 : 1;
    ctx.translate(cx, cy);
    ctx.scale(popScale, popScale);
    ctx.fillText(shown === null ? 'READY' : fmt(shown), 0, 0);
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.font = "800 12px 'Outfit', system-ui, sans-serif";
    const sub = boomed ? 'CRASHED' : cashed ? 'CASHED OUT' : round ? 'LIFT-OFF' : 'SET YOUR AUTO CASHOUT AND LAUNCH';
    ctx.fillStyle = boomed ? RED : cashed ? GOLD : 'rgba(244,240,232,0.55)';
    ctx.fillText(sub, cx, cy + size * 0.62);
  }

  // --- flash ----------------------------------------------------------------
  if (scene.flash > 0.01) {
    ctx.globalAlpha = Math.min(0.55, scene.flash);
    ctx.fillStyle = scene.flashColor;
    ctx.fillRect(-20, -20, w + 40, h + 40);
    ctx.globalAlpha = 1;
  }

  // vignette
  const vg = ctx.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, h * 0.95);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = vg;
  ctx.fillRect(-20, -20, w + 40, h + 40);
  ctx.restore();
  void finalWin;

  return { state, events };
}

// ---------------------------------------------------------------------------
// Drawing helpers
// ---------------------------------------------------------------------------

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawBurst(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * 6.2832;
    const rr = i % 2 === 0 ? r : r * 0.45;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawRocket(ctx: CanvasRenderingContext2D, x: number, y: number, ang: number, scale: number, thrust: boolean, clock: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.scale(scale, scale);

  if (thrust) {
    const flick = 0.75 + 0.25 * Math.sin(clock * 48) + 0.12 * Math.sin(clock * 91);
    const len = 22 * flick + 12;
    const fg = ctx.createLinearGradient(-14, 0, -14 - len, 0);
    fg.addColorStop(0, 'rgba(255,240,190,0.95)');
    fg.addColorStop(0.35, 'rgba(255,160,60,0.9)');
    fg.addColorStop(1, 'rgba(229,91,77,0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(-13, -5);
    ctx.quadraticCurveTo(-13 - len * 0.7, -4, -13 - len, 0);
    ctx.quadraticCurveTo(-13 - len * 0.7, 4, -13, 5);
    ctx.closePath();
    ctx.fill();
  }

  // fins
  ctx.fillStyle = '#b8801f';
  ctx.beginPath();
  ctx.moveTo(-14, -6);
  ctx.lineTo(-6, -6);
  ctx.lineTo(-17, -15);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-14, 6);
  ctx.lineTo(-6, 6);
  ctx.lineTo(-17, 15);
  ctx.closePath();
  ctx.fill();

  // body
  const bodyG = ctx.createLinearGradient(0, -8, 0, 8);
  bodyG.addColorStop(0, '#fff3d4');
  bodyG.addColorStop(0.45, '#e9c872');
  bodyG.addColorStop(1, '#8a6420');
  ctx.fillStyle = bodyG;
  roundRect(ctx, -15, -7.5, 30, 15, 7);
  ctx.fill();

  // nose
  ctx.fillStyle = RED;
  ctx.beginPath();
  ctx.moveTo(13, -7);
  ctx.quadraticCurveTo(25, -3, 28, 0);
  ctx.quadraticCurveTo(25, 3, 13, 7);
  ctx.closePath();
  ctx.fill();

  // window
  ctx.fillStyle = '#17304f';
  ctx.beginPath();
  ctx.arc(3, 0, 3.8, 0, 6.2832);
  ctx.fill();
  ctx.fillStyle = 'rgba(160,215,255,0.9)';
  ctx.beginPath();
  ctx.arc(2.2, -1, 1.5, 0, 6.2832);
  ctx.fill();
  ctx.restore();
}

function stepParticles(scene: CrashScene, dt: number) {
  if (dt <= 0) return;
  for (const p of scene.particles) {
    p.life += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === 'coin' || p.kind === 'debris') p.vy += 520 * dt;
    if (p.kind === 'spark') {
      p.vx *= 1 - 1.8 * dt;
      p.vy = p.vy * (1 - 1.8 * dt) + 120 * dt;
    }
    if (p.kind === 'smoke') p.size += 16 * dt;
    p.rot += p.vr * dt;
  }
  scene.particles = scene.particles.filter((p) => p.life < p.max);
  if (scene.particles.length > 320) scene.particles.splice(0, scene.particles.length - 320);
}

function drawParticles(ctx: CanvasRenderingContext2D, scene: CrashScene) {
  for (const p of scene.particles) {
    const q = p.life / p.max;
    if (p.kind === 'flame') {
      ctx.globalAlpha = (1 - q) * 0.8;
      ctx.fillStyle = `hsl(${p.hue + 15 * q},100%,${60 - 25 * q}%)`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1 - q * 0.6), 0, 6.2832);
      ctx.fill();
    } else if (p.kind === 'spark') {
      ctx.globalAlpha = 1 - q;
      ctx.fillStyle = `hsl(${p.hue},100%,${62 - 20 * q}%)`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1 - q * 0.5), 0, 6.2832);
      ctx.fill();
    } else if (p.kind === 'smoke') {
      ctx.globalAlpha = (1 - q) * 0.28;
      ctx.fillStyle = '#8a7d6c';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, 6.2832);
      ctx.fill();
    } else if (p.kind === 'debris') {
      ctx.save();
      ctx.globalAlpha = 1 - q * q;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = q < 0.5 ? '#E9C872' : '#7a5a1c';
      ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
      ctx.restore();
    } else if (p.kind === 'coin') {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (1 - q) * 1.6);
      ctx.translate(p.x, p.y);
      const squash = Math.abs(Math.cos(p.rot));
      ctx.scale(Math.max(0.15, squash), 1);
      const cg = ctx.createRadialGradient(-1, -1, 1, 0, 0, p.size);
      cg.addColorStop(0, '#fff2bd');
      cg.addColorStop(0.6, '#E5A93C');
      cg.addColorStop(1, '#8a5a10');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(0, 0, p.size, 0, 6.2832);
      ctx.fill();
      ctx.strokeStyle = 'rgba(90,55,5,0.7)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, p.size * 0.62, 0, 6.2832);
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1;
}
