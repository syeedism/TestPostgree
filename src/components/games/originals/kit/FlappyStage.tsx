import { useEffect, useRef } from 'react';
import { soundFX } from '../../../../lib/sound';
import { gRaf, gNow } from '../../../../lib/gameSpeed';

export interface FlappyRound {
  key: number;
  gates: number;
  cleared: number;
  mode: string;
}

const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const T0 = 800;
const gapMs = (mode: string) => (mode === 'turbo' ? 600 : 900);

interface Plan {
  gap: number;
  crashAt: number | null; // ms
  end: number;
  tFinish: number;
}
function plan(r: { gates: number; cleared: number; mode: string }): Plan {
  const gap = gapMs(r.mode);
  const crashed = r.cleared < r.gates;
  const crashAt = crashed ? T0 + r.cleared * gap - 70 : null;
  const tFinish = T0 + r.gates * gap;
  return { gap, crashAt, tFinish, end: crashed ? (crashAt as number) + 1000 : tFinish + 900 };
}
export function flappyDurationMs(r: { gates: number; cleared: number; mode: string }): number {
  return reduced() ? 0 : plan(r).end + 100;
}

const H = 240;
const GAP_H = 92;
const BIRD_X = 90;
const gapCenter = (key: number, k: number) => {
  const x = Math.sin(key * 12.9898 + k * 78.233) * 43758.5453;
  return 80 + (x - Math.floor(x)) * (H - 80 - 80 - 24);
};

/** Premium Flappy: an auto-piloted gold bird threads golden pipes and either clears every gate or crashes where the server says. Visual only. */
export function FlappyStage({ round, idleGates }: { round: FlappyRound | null; idleGates: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const roundRef = useRef<{ r: FlappyRound; p: Plan; t0: number } | null>(null);
  const stateRef = useRef({ passed: 0, crashed: false, finished: false, parts: [] as { x: number; y: number; vx: number; vy: number; life: number; c: string }[], shake: 0 });
  const lastKey = useRef(-1);
  const idleRef = useRef(idleGates);
  idleRef.current = idleGates;

  if (round && lastKey.current !== round.key) {
    lastKey.current = round.key;
    roundRef.current = { r: round, p: plan(round), t0: gNow() };
    stateRef.current = { passed: 0, crashed: false, finished: false, parts: [], shake: 0 };
    soundFX.launch();
  }
  if (!round) roundRef.current = null;

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !wrap || !ctx) return;
    let w = 300;
    let raf = 0;
    let last = gNow();
    let visible = true;
    const fit = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = Math.max(260, Math.round(rect.width));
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

    const pipe = (x: number, cy: number) => {
      const pw = 46;
      const top = cy - GAP_H / 2;
      const bot = cy + GAP_H / 2;
      const g = ctx.createLinearGradient(x, 0, x + pw, 0);
      g.addColorStop(0, '#6a4408');
      g.addColorStop(0.35, '#f0c35a');
      g.addColorStop(1, '#6a4408');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, pw, top - 14);
      ctx.fillRect(x, bot + 14, pw, H - bot - 14 - 22);
      ctx.fillRect(x - 5, top - 14, pw + 10, 14);
      ctx.fillRect(x - 5, bot, pw + 10, 14);
      ctx.strokeStyle = 'rgba(255,240,190,.5)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x - 5, top - 14, pw + 10, 14);
      ctx.strokeRect(x - 5, bot, pw + 10, 14);
    };

    const bird = (x: number, y: number, rot: number, flap: number, dead: boolean) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.shadowColor = 'rgba(248,217,139,.8)';
      ctx.shadowBlur = 14;
      const g = ctx.createRadialGradient(-4, -5, 2, 0, 0, 16);
      g.addColorStop(0, '#fff3c2');
      g.addColorStop(0.6, '#f0b93c');
      g.addColorStop(1, '#9a6410');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, 16, 13, 0, 0, 6.3);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#e5483a';
      ctx.beginPath();
      ctx.moveTo(14, -2);
      ctx.lineTo(25, 2);
      ctx.lineTo(14, 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#b8801f';
      ctx.beginPath();
      ctx.ellipse(-4, 2 + flap * 5, 9, 5 + Math.abs(flap) * 3, -0.3 - flap * 0.5, 0, 6.3);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(7, -5, 4.2, 0, 6.3);
      ctx.fill();
      ctx.fillStyle = '#111';
      if (dead) {
        ctx.fillRect(5, -7, 5, 1.6);
        ctx.fillRect(7, -9, 1.6, 5);
      } else {
        ctx.beginPath();
        ctx.arc(8, -5, 1.8, 0, 6.3);
        ctx.fill();
      }
      ctx.restore();
    };

    const frame = (now: number) => {
      raf = gRaf(frame);
      if (!visible || document.hidden) {
        last = now;
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const S = stateRef.current;
      const R = roundRef.current;
      const key = R?.r.key ?? 1;
      const rm = reduced();
      let t = R ? now - R.t0 : 0;
      if (R && rm) t = R.p.end;
      const speed = R ? 180 / R.p.gap : 0.2;
      const tw = R ? Math.min(t, R.p.crashAt ?? t) : now * 0.3;
      const gateX = (k: number) => BIRD_X + (T0 + k * (R?.p.gap ?? 900) - tw) * speed;

      ctx.save();
      if (S.shake > 0.3) ctx.translate(Math.sin(now * 0.09) * S.shake, Math.cos(now * 0.11) * S.shake * 0.6);
      S.shake = Math.max(0, S.shake - dt * 22);

      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#120c07');
      bg.addColorStop(0.7, '#2b1a0c');
      bg.addColorStop(1, '#4a2c10');
      ctx.fillStyle = bg;
      ctx.fillRect(-10, -10, w + 20, H + 20);
      // parallax stars
      ctx.fillStyle = 'rgba(255,240,200,.55)';
      for (let i = 0; i < 40; i++) {
        const sx = ((i * 97.3 - tw * 0.04 * (1 + (i % 3))) % w + w) % w;
        ctx.fillRect(sx, (i * 53) % (H - 40), 1.4, 1.4);
      }
      // far hills
      ctx.fillStyle = '#1d1209';
      ctx.beginPath();
      ctx.moveTo(0, H - 22);
      for (let x = 0; x <= w; x += 20) ctx.lineTo(x, H - 40 - Math.sin((x + tw * 0.05) * 0.03) * 14);
      ctx.lineTo(w, H - 22);
      ctx.closePath();
      ctx.fill();

      const gates = R ? R.r.gates : idleRef.current;
      const p = R?.p;
      if (R) {
        for (let k = 0; k < gates; k++) {
          const gx = gateX(k);
          if (gx < -70 || gx > w + 70) continue;
          pipe(gx - 23, gapCenter(key, k));
          if (!(S.passed > k)) {
            ctx.fillStyle = '#ffe08a';
            ctx.shadowColor = '#f4c24d';
            ctx.shadowBlur = 10;
            ctx.beginPath();
            ctx.arc(gx, gapCenter(key, k), 6, 0, 6.3);
            ctx.fill();
            ctx.shadowBlur = 0;
          }
        }
        // finish line
        const fx = gateX(gates);
        if (fx > -30 && fx < w + 30) {
          for (let y = 0; y < H - 22; y += 12) {
            ctx.fillStyle = (y / 12) % 2 ? '#EEF0FA' : '#111';
            ctx.fillRect(fx - 6, y, 12, 12);
          }
        }
      }
      // ground
      const gg = ctx.createLinearGradient(0, H - 22, 0, H);
      gg.addColorStop(0, '#6a4408');
      gg.addColorStop(1, '#2a1a08');
      ctx.fillStyle = gg;
      ctx.fillRect(0, H - 22, w, 22);
      ctx.fillStyle = '#f0c35a';
      ctx.fillRect(0, H - 22, w, 3);

      // bird
      let by = H / 2 + Math.sin(now * 0.005) * 8;
      let rot = 0;
      let flap = Math.sin(now * 0.02);
      let dead = false;
      if (R && p) {
        const nextK = Math.max(0, Math.min(gates - 1, Math.floor((tw - T0 + p.gap * 0.5) / p.gap)));
        const kf = (tw - T0) / p.gap;
        const crashing = p.crashAt !== null;
        const target = (k: number) => {
          if (k < 0) return H / 2;
          if (k >= gates) return gapCenter(key, gates - 1);
          if (crashing && k === R.r.cleared) return gapCenter(key, k) - GAP_H / 2 - 20; // flies into the top pipe
          return gapCenter(key, k);
        };
        const k0 = Math.floor(kf);
        const f = Math.min(1, Math.max(0, kf - k0));
        const e = 0.5 - Math.cos(f * Math.PI) / 2;
        by = target(k0) + (target(k0 + 1) - target(k0)) * e + Math.sin(tw * 0.012) * 7;
        flap = Math.sin(tw * 0.022);
        rot = Math.atan2((target(k0 + 1) - target(k0)) * 0.6, 120);
        void nextK;

        // events
        const passedNow = Math.min(gates, Math.max(0, Math.floor((tw - T0) / p.gap) + 1));
        const maxPass = p.crashAt !== null ? R.r.cleared : gates;
        for (let k = S.passed; k < Math.min(passedNow, maxPass); k++) {
          S.passed = k + 1;
          soundFX.safeTile(k + 1);
          for (let i = 0; i < 6; i++) S.parts.push({ x: BIRD_X + 10, y: by, vx: 60 + Math.random() * 90, vy: (Math.random() - 0.5) * 140, life: 0.6, c: '#ffe08a' });
        }
        if (p.crashAt !== null && t >= p.crashAt) {
          const ct = (t - p.crashAt) / 1000;
          if (!S.crashed) {
            S.crashed = true;
            S.shake = 10;
            soundFX.honk();
            for (let i = 0; i < 22; i++) {
              const a = Math.random() * 6.3;
              S.parts.push({ x: BIRD_X, y: by, vx: Math.cos(a) * (60 + Math.random() * 160), vy: Math.sin(a) * (60 + Math.random() * 160) - 40, life: 0.9, c: i % 2 ? '#fff6e0' : '#f0b93c' });
            }
          }
          const crashY = target(R.r.cleared) + Math.sin(p.crashAt * 0.012) * 7;
          by = Math.min(H - 34, crashY + (-90 * ct + 520 * ct * ct));
          rot = 1.2 + ct * 6;
          dead = true;
        }
        if (p.crashAt === null && t >= p.tFinish && !S.finished) {
          S.finished = true;
          soundFX.cashOut();
          for (let i = 0; i < 30; i++) S.parts.push({ x: w * 0.6 + Math.random() * 60, y: 20, vx: (Math.random() - 0.5) * 120, vy: 40 + Math.random() * 120, life: 1.2, c: ['#ffd96a', '#4be39a', '#ff7a5a', '#fff'][i % 4] });
        }
      }
      bird(BIRD_X, by, rot, flap, dead);

      // particles
      for (const q of S.parts) {
        q.life -= dt;
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        q.vy += 380 * dt;
        ctx.globalAlpha = Math.max(0, Math.min(1, q.life * 1.6));
        ctx.fillStyle = q.c;
        ctx.fillRect(q.x, q.y, 4, 4);
      }
      S.parts = S.parts.filter((q) => q.life > 0);
      ctx.globalAlpha = 1;

      // HUD
      ctx.font = "800 12px ui-monospace,monospace";
      ctx.fillStyle = '#F8D98B';
      ctx.textAlign = 'left';
      ctx.fillText(R ? `GATES ${Math.min(S.passed, gates)}/${gates}` : `${gates} GATES TO CLEAR`, 12, 20);
      if (R && S.crashed) {
        ctx.textAlign = 'center';
        ctx.font = "900 26px ui-monospace,monospace";
        ctx.fillStyle = '#ff7c6c';
        ctx.fillText('CRASHED', w / 2, 70);
      } else if (R && S.finished) {
        ctx.textAlign = 'center';
        ctx.font = "900 26px ui-monospace,monospace";
        ctx.fillStyle = '#6ff0b4';
        ctx.fillText('ALL GATES CLEARED', w / 2, 70);
      }
      ctx.restore();
    };
    raf = gRaf(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      io?.disconnect();
    };
  }, []);

  return (
    <div ref={wrapRef} className="relative w-full overflow-hidden rounded-2xl border border-amber-500/25 shadow-[inset_0_0_40px_rgba(0,0,0,.6),0_8px_30px_rgba(0,0,0,.35)]" style={{ height: H }} role="img" aria-label="Flappy flight">
      <canvas ref={canvasRef} className="block" />
    </div>
  );
}
