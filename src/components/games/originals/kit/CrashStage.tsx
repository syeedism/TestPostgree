import { useEffect, useRef } from 'react';
import { soundFX } from '../../../../lib/sound';
import { createCrashScene, planCrashRound, renderCrash, resetCrashScene, type CrashRound, type CrashScene } from './crashEngine';

export interface CrashStageRound {
  /** Changes every round; restarts the animation. */
  key: number;
  won: boolean;
  cashout: number;
  crashPoint: number;
}

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Total animation time for a round (the parent waits this long before settling the balance). */
export function crashDurationMs(r: { won: boolean; cashout: number; crashPoint: number }): number {
  return planCrashRound({ ...r, reducedMotion: reducedMotion() }).totalMs + 150;
}

/**
 * Premium Crash stage (canvas). Purely visual — the server already decided the round.
 * With no round it idles: a rocket on the pad and the auto-cashout line.
 */
export function CrashStage({ round, cashout }: { round: CrashStageRound | null; cashout: number }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<CrashScene>(createCrashScene());
  const planRef = useRef<CrashRound | null>(null);
  const startRef = useRef(0);
  const keyRef = useRef<number | null>(null);
  const cashoutRef = useRef(cashout);
  cashoutRef.current = cashout;
  const wasPhase = useRef('idle');

  if (round && keyRef.current !== round.key) {
    keyRef.current = round.key;
    planRef.current = planCrashRound({ won: round.won, cashout: round.cashout, crashPoint: round.crashPoint, reducedMotion: reducedMotion() });
    startRef.current = typeof performance !== 'undefined' ? performance.now() : 0;
    resetCrashScene(sceneRef.current);
    wasPhase.current = 'idle';
    soundFX.launch();
  }
  if (!round) {
    planRef.current = null;
    keyRef.current = null;
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let last = performance.now();
    let w = 0;
    let h = 0;
    let visible = true;

    const fit = () => {
      const r = wrap.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = Math.max(240, Math.round(r.width));
      h = Math.max(200, Math.round(r.height));
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    ro?.observe(wrap);
    const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(([e]) => (visible = e.isIntersecting)) : null;
    io?.observe(wrap);

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!visible || document.hidden) {
        last = now;
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const plan = planRef.current;
      const out = renderCrash(ctx, sceneRef.current, w, h, { round: plan, t: plan ? now - startRef.current : 0, cashout: cashoutRef.current, dt });
      for (const ev of out.events) {
        if (ev === 'tick') soundFX.climbTick(out.state.m);
        else if (ev === 'cash') soundFX.cashOut();
        else if (ev === 'crash') soundFX.explode();
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      io?.disconnect();
    };
  }, []);

  return (
    <div
      ref={wrapRef}
      className="relative w-full overflow-hidden rounded-2xl border border-amber-500/25 shadow-[inset_0_0_40px_rgba(0,0,0,0.6),0_8px_30px_rgba(0,0,0,0.35)]"
      style={{ height: 'clamp(240px, 46vw, 340px)' }}
      role="img"
      aria-label="Crash rocket stage"
    >
      <canvas ref={canvasRef} className="block" />
    </div>
  );
}
