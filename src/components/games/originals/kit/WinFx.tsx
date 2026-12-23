import { useEffect, useMemo, useState } from 'react';

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

const CSS = `
.hd-wfx{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:30;border-radius:inherit}
.hd-wfx-flash{position:absolute;inset:0;background:radial-gradient(circle at 50% 55%,rgba(255,214,102,.55),rgba(255,160,40,.18) 40%,transparent 70%);animation:hd-wfx-flash .95s ease-out both}
.hd-wfx-ring{position:absolute;left:50%;top:55%;width:40px;height:40px;margin:-20px 0 0 -20px;border-radius:9999px;border:2px solid rgba(255,214,102,.9);animation:hd-wfx-ring 1.1s ease-out both}
.hd-wfx-ring.b{animation-delay:.18s;border-color:rgba(255,255,255,.7)}
.hd-wfx-p{position:absolute;left:50%;top:55%;width:var(--s);height:var(--s);margin:calc(var(--s) / -2) 0 0 calc(var(--s) / -2);border-radius:var(--r);background:linear-gradient(135deg,#fff3b0,#ffb300 60%,#c77700);box-shadow:0 0 8px rgba(255,190,40,.8);opacity:0;animation:hd-wfx-fly var(--t) cubic-bezier(.15,.7,.3,1) var(--d) both}
@keyframes hd-wfx-flash{0%{opacity:0}18%{opacity:1}100%{opacity:0}}
@keyframes hd-wfx-ring{0%{transform:scale(.4);opacity:.95}100%{transform:scale(var(--rs,9));opacity:0}}
@keyframes hd-wfx-fly{0%{transform:translate(0,0) rotate(0) scale(.4);opacity:1}70%{opacity:1}100%{transform:translate(var(--dx),var(--dy)) rotate(var(--rot)) scale(1);opacity:0}}
`;

/** Gold flash, rings and coins that burst out when a round is won. The size of the burst follows the multiplier. */
export function WinFx({ show, trigger, multiplier }: { show: boolean; trigger: unknown; multiplier: number }) {
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (!show || prefersReducedMotion()) return;
    setRun((n) => n + 1);
    const t = window.setTimeout(() => setRun(0), 2300);
    return () => window.clearTimeout(t);
  }, [show, trigger]);

  const count = multiplier >= 100 ? 38 : multiplier >= 10 ? 26 : multiplier >= 2 ? 16 : 8;
  const spread = multiplier >= 100 ? 340 : multiplier >= 10 ? 270 : 200;
  const particles = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const ang = (Math.PI * 2 * i) / count + Math.random() * 0.5;
        const dist = spread * (0.45 + Math.random() * 0.65);
        return {
          dx: Math.cos(ang) * dist,
          dy: Math.sin(ang) * dist - 40,
          rot: Math.round((Math.random() - 0.5) * 720),
          s: 5 + Math.round(Math.random() * 7),
          r: Math.random() > 0.5 ? '9999px' : '2px',
          d: Math.round(Math.random() * 160),
          t: 900 + Math.round(Math.random() * 700),
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run, count, spread]
  );

  if (!run) return null;
  return (
    <div className="hd-wfx" aria-hidden="true">
      <style>{CSS}</style>
      <div className="hd-wfx-flash" />
      <div className="hd-wfx-ring" style={{ ['--rs' as string]: multiplier >= 10 ? 16 : 10 }} />
      {multiplier >= 5 && <div className="hd-wfx-ring b" style={{ ['--rs' as string]: 12 }} />}
      {particles.map((p, i) => (
        <span
          key={i}
          className="hd-wfx-p"
          style={{
            ['--dx' as string]: `${p.dx}px`,
            ['--dy' as string]: `${p.dy}px`,
            ['--rot' as string]: `${p.rot}deg`,
            ['--s' as string]: `${p.s}px`,
            ['--r' as string]: p.r,
            ['--d' as string]: `${p.d}ms`,
            ['--t' as string]: `${p.t}ms`,
          }}
        />
      ))}
    </div>
  );
}
