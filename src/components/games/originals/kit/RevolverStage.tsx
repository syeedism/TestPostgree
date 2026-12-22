import { useEffect, useRef, useState } from 'react';
import { soundFX } from '../../../../lib/sound';
import { gTimeout, gRaf, gNow } from '../../../../lib/gameSpeed';

export interface RevolverRound {
  key: number;
  bullets: number;
  chamber: number;
  survived: boolean;
}

const SPIN_MS = 2600;
const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export function revolverDurationMs(): number {
  return reduced() ? 0 : SPIN_MS + 900;
}

const CSS = `
.rv-stage{position:relative;height:300px;border-radius:20px;overflow:hidden;background:radial-gradient(120% 100% at 50% 0%,#2a1c10,#0b0805 75%);border:1px solid rgba(229,169,60,.28);box-shadow:inset 0 0 40px rgba(0,0,0,.8);display:flex;align-items:center;justify-content:center}
.rv-stage.rv-bang{animation:rv-shake .5s both}
.rv-flash{position:absolute;left:50%;top:6%;width:140px;height:140px;margin-left:-70px;border-radius:50%;background:radial-gradient(circle,#fff 0%,#ffd27a 30%,rgba(255,120,30,.6) 55%,transparent 72%);animation:rv-flash .45s ease-out both;pointer-events:none;z-index:6}
.rv-red{position:absolute;inset:0;background:radial-gradient(circle,transparent 30%,rgba(190,20,10,.55));animation:rv-red 1.1s ease-out both;pointer-events:none;z-index:5}
.rv-hammer{position:absolute;left:50%;top:8px;width:26px;height:30px;margin-left:-13px;z-index:7;transform-origin:50% 100%;transition:transform .07s}
@keyframes rv-flash{0%{transform:scale(.3);opacity:1}100%{transform:scale(1.8);opacity:0}}
@keyframes rv-red{0%{opacity:0}20%{opacity:1}100%{opacity:.5}}
@keyframes rv-shake{10%,90%{transform:translate(-3px,1px)}30%,70%{transform:translate(-9px,3px)}50%{transform:translate(9px,-3px)}}
@media (prefers-reduced-motion:reduce){.rv-stage.rv-bang,.rv-flash,.rv-red{animation:none!important}}
`;

/** Premium Russian Roulette: a steel revolver cylinder spins, clicks and stops on the server's chamber. Visual only. */
export function RevolverStage({ round, bullets }: { round: RevolverRound | null; bullets: number }) {
  const cylRef = useRef<HTMLDivElement>(null);
  const hammerRef = useRef<HTMLDivElement>(null);
  const rot = useRef(0);
  const lastKey = useRef(-1);
  const [phase, setPhase] = useState<'idle' | 'spin' | 'done'>('idle');

  useEffect(() => {
    const el = cylRef.current;
    if (!el) return;
    if (!round) {
      setPhase('idle');
      return;
    }
    if (lastKey.current === round.key) return;
    lastKey.current = round.key;
    const base = Math.ceil(rot.current / 360) * 360;
    const to = base + 360 * 5 - round.chamber * 60;
    if (reduced()) {
      rot.current = to;
      el.style.transform = `rotate(${to}deg)`;
      setPhase('done');
      return;
    }
    setPhase('spin');
    const from = rot.current;
    const t0 = gNow();
    let lastSeg = -1;
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / SPIN_MS);
      const e = 1 - Math.pow(1 - p, 3);
      const r = from + (to - from) * e;
      rot.current = r;
      el.style.transform = `rotate(${r}deg)`;
      const seg = Math.floor(r / 60);
      if (seg !== lastSeg) {
        if (lastSeg !== -1) soundFX.pegTick(seg);
        lastSeg = seg;
      }
      if (p < 1) raf = gRaf(step);
      else {
        rot.current = to;
        const h = hammerRef.current;
        if (h) {
          h.style.transform = 'rotate(-28deg)';
          gTimeout(() => {
            if (h) h.style.transform = 'rotate(0)';
          }, 110);
        }
        gTimeout(() => {
          setPhase('done');
          if (round.survived) soundFX.cashOut();
          else soundFX.explode();
        }, 130);
      }
    };
    raf = gRaf(step);
    return () => cancelAnimationFrame(raf);
  }, [round?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const b = round?.bullets ?? bullets;
  const bang = phase === 'done' && round && !round.survived;
  const R = 100;
  const pt = (i: number, r: number) => {
    const a = ((i * 60 - 90) * Math.PI) / 180;
    return [R + Math.cos(a) * r, R + Math.sin(a) * r];
  };

  return (
    <div className={`rv-stage ${bang ? 'rv-bang' : ''}`} role="img" aria-label="Revolver cylinder">
      <style>{CSS}</style>
      {bang && (
        <>
          <div className="rv-flash" />
          <div className="rv-red" />
        </>
      )}
      <div ref={hammerRef} className="rv-hammer" aria-hidden="true">
        <svg viewBox="0 0 26 30" width="26" height="30">
          <path d="M13 29L2 6a12 12 0 0122 0z" fill="#F8D98B" stroke="#8a5a10" strokeWidth="2" />
        </svg>
      </div>
      <div ref={cylRef} style={{ width: 230, height: 230, transform: `rotate(${rot.current}deg)`, willChange: 'transform' }}>
        <svg viewBox="0 0 200 200" width="100%" height="100%" aria-hidden="true">
          <defs>
            <radialGradient id="rv-steel" cx="40%" cy="30%" r="80%">
              <stop offset="0" stopColor="#9aa0a6" />
              <stop offset=".5" stopColor="#4a4e53" />
              <stop offset="1" stopColor="#17191b" />
            </radialGradient>
            <radialGradient id="rv-brass" cx="35%" cy="30%" r="80%">
              <stop offset="0" stopColor="#fff3c2" />
              <stop offset=".5" stopColor="#d9a63a" />
              <stop offset="1" stopColor="#6a4408" />
            </radialGradient>
          </defs>
          <circle cx="100" cy="100" r="96" fill="url(#rv-steel)" stroke="#d9a63a" strokeWidth="3" />
          <circle cx="100" cy="100" r="22" fill="#111" stroke="#d9a63a" strokeWidth="2" />
          {Array.from({ length: 6 }, (_, i) => {
            const [x, y] = pt(i, 62);
            const loaded = i < b;
            return (
              <g key={i}>
                <circle cx={x} cy={y} r="19" fill="#07080a" stroke="#6b7076" strokeWidth="2" />
                {loaded && <circle cx={x} cy={y} r="13" fill="url(#rv-brass)" stroke="#6a4408" strokeWidth="1.2" />}
                {loaded && <circle cx={x} cy={y} r="5" fill="#a86a10" />}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="absolute inset-x-0 bottom-3 text-center text-[11px] font-black tracking-[.2em] uppercase" style={{ color: bang ? '#ff7c6c' : '#c9b88f' }}>
        {!round ? `${b} of 6 chambers loaded` : phase === 'spin' ? 'Spinning…' : round.survived ? 'Click — you survived' : 'BANG'}
      </div>
    </div>
  );
}
