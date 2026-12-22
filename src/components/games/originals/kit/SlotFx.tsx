import { useEffect, useRef, useState, type ReactNode } from 'react';
import { gRaf, gNow } from '../../../../lib/gameSpeed';

/** Collapsible paytable: closed by default, remembers nothing, animates open/closed. Use for every game's paytable. */
export function PaytablePanel({ title = 'Paytable', children, defaultOpen = false }: { title?: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-2xl border border-amber-500/25 bg-[#1d0910] text-[#f3e3c2]">
      <style>{`.pt-body{display:grid;grid-template-rows:0fr;transition:grid-template-rows .35s ease}.pt-body[data-open="1"]{grid-template-rows:1fr}.pt-body>div{overflow:hidden}.pt-chev{transition:transform .3s}`}</style>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left"
      >
        <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300">{title}</span>
        <span className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-amber-200/70">
          {open ? 'Hide' : 'Show'}
          <svg className="pt-chev h-3.5 w-3.5" style={{ transform: open ? 'rotate(180deg)' : undefined }} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M5 8l5 5 5-5" />
          </svg>
        </span>
      </button>
      <div className="pt-body" data-open={open ? 1 : 0}>
        <div>
          <div className="px-3 pb-3">{children}</div>
        </div>
      </div>
    </div>
  );
}

/** Eases a number toward `value` (used for win counters). Jumps straight to the value when motion is reduced. */
export function useCountUp(value: number, ms = 600): number {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const reduce = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce || ms <= 0 || value === from.current) {
      from.current = value;
      setShown(value);
      return;
    }
    const start = gNow();
    const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      const e = 1 - Math.pow(1 - p, 3);
      const v = a + (value - a) * e;
      from.current = v;
      setShown(v);
      if (p < 1) raf = gRaf(tick);
    };
    raf = gRaf(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}

const PARTICLES = Array.from({ length: 22 }, (_, i) => {
  const a = (i / 22) * Math.PI * 2 + (i % 3) * 0.2;
  const d = 90 + ((i * 37) % 70);
  return { dx: Math.cos(a) * d, dy: Math.sin(a) * d, s: 5 + ((i * 7) % 7), delay: (i % 5) * 30, hue: i % 3 };
});

/** Gold coin/spark burst from the centre of the nearest positioned parent. Re-fires whenever `fireKey` changes. */
export function FxBurst({ fireKey }: { fireKey: number | string | null }) {
  if (fireKey === null || fireKey === 0) return null;
  return (
    <div key={fireKey} className="fx-burst" aria-hidden="true">
      <style>{`.fx-burst{position:absolute;left:50%;top:50%;width:0;height:0;pointer-events:none;z-index:6}.fx-burst i{position:absolute;border-radius:50%;animation:fx-fly 1.1s cubic-bezier(.15,.7,.3,1) forwards;opacity:0}@keyframes fx-fly{0%{opacity:1;transform:translate(0,0) scale(.4)}70%{opacity:1}100%{opacity:0;transform:translate(var(--dx),var(--dy)) scale(1)}}@media (prefers-reduced-motion: reduce){.fx-burst{display:none}}`}</style>
      {PARTICLES.map((p, i) => (
        <i
          key={i}
          style={{
            width: p.s,
            height: p.s,
            background: p.hue === 0 ? '#ffd45a' : p.hue === 1 ? '#fff4c4' : '#e0405a',
            boxShadow: '0 0 8px rgba(255,214,102,.9)',
            animationDelay: `${p.delay}ms`,
            ['--dx' as string]: `${p.dx}px`,
            ['--dy' as string]: `${p.dy}px`,
          }}
        />
      ))}
    </div>
  );
}

/** Extra motion shared by both slots: idle float, title shimmer, board shake. Inject once per stage. */
export const SLOT_FX_CSS = `
@keyframes fx-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-3%)}}
@keyframes fx-shimmer{0%{background-position:-200% 0}100%{background-position:200% 0}}
@keyframes fx-shake{0%,100%{transform:none}15%{transform:translate(-4px,2px)}30%{transform:translate(4px,-3px)}45%{transform:translate(-3px,-2px)}60%{transform:translate(3px,3px)}75%{transform:translate(-2px,1px)}}
@keyframes fx-breathe{0%,100%{box-shadow:0 18px 50px -18px rgba(214,40,60,.45)}50%{box-shadow:0 18px 64px -10px rgba(246,196,69,.55)}}
.fx-title{background:linear-gradient(100deg,#f6d77a 30%,#fff7d0 50%,#f6d77a 70%);background-size:200% 100%;-webkit-background-clip:text;background-clip:text;color:transparent!important;animation:fx-shimmer 3.2s linear infinite}
.fx-shake{animation:fx-shake .5s ease-in-out}
.fx-breathe{animation:fx-breathe 3.4s ease-in-out infinite}
@media (prefers-reduced-motion: reduce){.fx-title,.fx-shake,.fx-breathe{animation:none!important}}
`;
