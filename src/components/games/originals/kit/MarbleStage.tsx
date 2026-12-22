import { useEffect, useRef } from 'react';
import { soundFX } from '../../../../lib/sound';
import { gRaf, gNow } from '../../../../lib/gameSpeed';

export interface MarbleRound {
  key: number;
  marble: string;
  order: string[];
  winner: string;
  won: boolean;
}

const NAMES = ['amber', 'crimson', 'orange', 'obsidian', 'ivory'];
const COLORS: Record<string, [string, string, string]> = {
  amber: ['#fff3c2', '#f4b41a', '#8a5a10'],
  crimson: ['#ffc2bd', '#e53935', '#6e1511'],
  orange: ['#ffd2a8', '#f26419', '#7a3008'],
  obsidian: ['#9a8cc0', '#2d2a3a', '#0a0910'],
  ivory: ['#ffffff', '#e6dfcb', '#8d8570'],
};
const COUNTDOWN = 1000;
const WIN_T = 3700;
const GAP_T = 170;
const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const finishAt = (rank: number) => COUNTDOWN + WIN_T + rank * GAP_T;
export function marbleDurationMs(): number {
  return reduced() ? 0 : finishAt(4) + 900;
}

const H = 270;
const LANE_H = 42;
const TOP = 20;
const LEFT = 20;

/** Premium Marble Race: five glossy marbles race down their lanes with lead changes and a photo finish. Visual only. */
export function MarbleStage({ round, pick }: { round: MarbleRound | null; pick: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const roundRef = useRef<{ r: MarbleRound; t0: number } | null>(null);
  const flags = useRef({ count: -1, finished: new Set<string>(), end: false, flash: 0 });
  const lastKey = useRef(-1);
  const pickRef = useRef(pick);
  pickRef.current = pick;

  if (round && lastKey.current !== round.key) {
    lastKey.current = round.key;
    roundRef.current = { r: round, t0: gNow() };
    flags.current = { count: -1, finished: new Set(), end: false, flash: 0 };
  }
  if (!round) roundRef.current = null;

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !wrap || !ctx) return;
    let w = 320;
    let raf = 0;
    let visible = true;
    const fit = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = Math.max(280, Math.round(rect.width));
      canvas.width = w * dpr;
      canvas.height = H * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    ro?.observe(wrap);
    const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(([e]) => (visible = e.isIntersecting)) : null;
    io?.observe(wrap);

    const marble = (x: number, y: number, name: string, roll: number, r: number) => {
      const [hi, mid, lo] = COLORS[name];
      ctx.save();
      ctx.translate(x, y);
      ctx.shadowColor = 'rgba(0,0,0,.6)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 3;
      const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
      g.addColorStop(0, hi);
      g.addColorStop(0.5, mid);
      g.addColorStop(1, lo);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, 6.3);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.rotate(roll);
      ctx.strokeStyle = 'rgba(255,255,255,.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0.3, 2.2);
      ctx.stroke();
      ctx.rotate(-roll);
      ctx.fillStyle = 'rgba(255,255,255,.8)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.35, -r * 0.4, r * 0.25, r * 0.14, -0.6, 0, 6.3);
      ctx.fill();
      ctx.restore();
    };

    const frame = (now: number) => {
      raf = gRaf(frame);
      if (!visible || document.hidden) return;
      const R = roundRef.current;
      const F = flags.current;
      let t = R ? now - R.t0 : 0;
      if (R && reduced()) t = finishAt(4) + 900;
      const trackL = LEFT + 70;
      const trackR = w - 34;
      const len = trackR - trackL;

      ctx.clearRect(0, 0, w, H);
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#1a110a');
      bg.addColorStop(1, '#0d0906');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, H);

      // lanes
      for (let i = 0; i < 5; i++) {
        const y = TOP + i * (LANE_H + 4);
        const mine = NAMES[i] === (R?.r.marble ?? pickRef.current);
        ctx.fillStyle = i % 2 ? '#241a11' : '#2b1f14';
        ctx.fillRect(LEFT, y, w - LEFT - 14, LANE_H);
        ctx.strokeStyle = mine ? '#F8D98B' : 'rgba(255,255,255,.07)';
        ctx.lineWidth = mine ? 2 : 1;
        ctx.strokeRect(LEFT + 0.5, y + 0.5, w - LEFT - 15, LANE_H - 1);
        // speed bumps
        ctx.fillStyle = 'rgba(255,240,190,.08)';
        for (let b = 1; b < 6; b++) ctx.fillRect(trackL + (b / 6) * len - 2, y + 4, 4, LANE_H - 8);
        ctx.fillStyle = mine ? '#F8D98B' : '#8a7d6a';
        ctx.font = "800 10px ui-monospace,monospace";
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(mine ? `▶ ${NAMES[i].toUpperCase()}` : NAMES[i].toUpperCase(), LEFT + 6, y + LANE_H / 2);
      }
      // finish line
      for (let y = TOP; y < TOP + 5 * (LANE_H + 4); y += 10) {
        ctx.fillStyle = Math.floor((y - TOP) / 10) % 2 ? '#f4f0e8' : '#111';
        ctx.fillRect(trackR + 12, y, 8, 10);
      }

      // countdown lights
      if (R && t < COUNTDOWN) {
        const lit = Math.floor((t / COUNTDOWN) * 4);
        if (lit !== F.count) {
          F.count = lit;
          soundFX.pegTick(lit * 3);
        }
        for (let i = 0; i < 3; i++) {
          ctx.fillStyle = i < lit ? (lit >= 4 ? '#4be39a' : '#ff5a4a') : '#2a1a10';
          ctx.shadowColor = ctx.fillStyle as string;
          ctx.shadowBlur = i < lit ? 12 : 0;
          ctx.beginPath();
          ctx.arc(w / 2 - 24 + i * 24, 12, 6, 0, 6.3);
          ctx.fill();
        }
        ctx.shadowBlur = 0;
      } else if (R && F.count !== 99) {
        F.count = 99;
        soundFX.launch();
      }

      // marbles
      for (let i = 0; i < 5; i++) {
        const name = NAMES[i];
        const rank = R ? R.r.order.indexOf(name) : i;
        const T = R ? finishAt(rank) - COUNTDOWN : 1;
        const s = R ? Math.min(1, Math.max(0, (t - COUNTDOWN) / T)) : 0;
        // lead changes mid-race that vanish at the finish so the final order is exact
        const wob = Math.sin(s * 11 + i * 1.7) * 0.07 * Math.sin(Math.min(1, s) * Math.PI);
        const prog = Math.min(1, Math.max(0, s + wob));
        const y = TOP + i * (LANE_H + 4) + LANE_H / 2;
        const x = trackL + prog * len;
        const bump = R && s > 0 && s < 1 ? Math.abs(Math.sin(s * 40 + i)) * 2.5 : 0;
        marble(x, y - bump, name, prog * 60, 14);

        if (R && s >= 1 && !F.finished.has(name)) {
          F.finished.add(name);
          if (rank === 0) {
            F.flash = 1;
            soundFX.plinkoLand(R.r.won ? 6 : 1);
          } else soundFX.pegTick(8 + rank);
        }
        if (R && s >= 1) {
          ctx.fillStyle = rank === 0 ? '#F8D98B' : '#c9b88f';
          ctx.font = "900 12px ui-monospace,monospace";
          ctx.textAlign = 'right';
          ctx.fillText(rank === 0 ? '1ST' : `${rank + 1}${['', '', 'ND', 'RD', 'TH', 'TH'][rank + 1] ?? 'TH'}`, w - 24, y);
        }
      }

      if (F.flash > 0.01) {
        ctx.fillStyle = `rgba(248,217,139,${F.flash * 0.35})`;
        ctx.fillRect(0, 0, w, H);
        F.flash -= 0.03;
      }
      if (R && t >= finishAt(4) + 200 && !F.end) {
        F.end = true;
        if (R.r.won) soundFX.cashOut();
        else soundFX.bust();
      }
      if (R && t >= finishAt(0) + 100) {
        ctx.textAlign = 'center';
        ctx.font = "900 22px ui-monospace,monospace";
        ctx.fillStyle = R.r.won ? '#6ff0b4' : '#ff9b8c';
        ctx.shadowColor = ctx.fillStyle as string;
        ctx.shadowBlur = 14;
        ctx.fillText(R.r.won ? 'YOUR MARBLE WINS!' : `${R.r.winner.toUpperCase()} WINS`, w / 2, H - 14);
        ctx.shadowBlur = 0;
      } else if (!R) {
        ctx.textAlign = 'center';
        ctx.font = "800 11px ui-monospace,monospace";
        ctx.fillStyle = '#c9b88f';
        ctx.fillText(`YOU BACK ${pickRef.current.toUpperCase()} — LAUNCH THE RACE`, w / 2, H - 12);
      }
    };
    raf = gRaf(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      io?.disconnect();
    };
  }, []);

  return (
    <div ref={wrapRef} className="relative w-full overflow-hidden rounded-2xl border border-amber-500/25 shadow-[inset_0_0_40px_rgba(0,0,0,.6),0_8px_30px_rgba(0,0,0,.35)]" style={{ height: H }} role="img" aria-label="Marble race">
      <canvas ref={canvasRef} className="block" />
    </div>
  );
}
