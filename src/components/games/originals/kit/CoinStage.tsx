import { useEffect, useRef, useState } from 'react';
import { soundFX } from '../../../../lib/sound';
import { gTimeout } from '../../../../lib/gameSpeed';

export interface CoinRound {
  key: number;
  landed: 'heads' | 'tails';
  side: 'heads' | 'tails';
  won: boolean;
}

const TOSS_MS = 1600;
const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export function coinDurationMs(): number {
  return reduced() ? 0 : TOSS_MS + 450;
}

const CSS = `
.cf-stage{position:relative;height:240px;border-radius:20px;overflow:hidden;background:radial-gradient(120% 100% at 50% 0%,#2b1d0d,#0f0b07 70%);border:1px solid rgba(229,169,60,.28);box-shadow:inset 0 0 40px rgba(0,0,0,.75);perspective:700px}
.cf-floor{position:absolute;left:0;right:0;bottom:0;height:62px;background:linear-gradient(180deg,transparent,rgba(229,169,60,.12))}
.cf-shadow{position:absolute;left:50%;bottom:34px;width:90px;height:16px;margin-left:-45px;border-radius:50%;background:rgba(0,0,0,.65);filter:blur(5px)}
.cf-shadow.cf-go{animation:cf-shadow ${TOSS_MS}ms ease-out both}
.cf-arc{position:absolute;left:50%;bottom:54px;width:96px;height:96px;margin-left:-48px}
.cf-arc.cf-go{animation:cf-arc ${TOSS_MS}ms cubic-bezier(.25,.1,.3,1) both}
.cf-arc.cf-idle{animation:cf-bob 2.2s ease-in-out infinite}
.cf-coin{position:absolute;inset:0;transform-style:preserve-3d;transform:rotateX(var(--rest,0deg))}
.cf-coin.cf-go{animation:cf-spin ${TOSS_MS}ms cubic-bezier(.2,.6,.3,1) both}
.cf-face{position:absolute;inset:0;border-radius:50%;backface-visibility:hidden;display:flex;align-items:center;justify-content:center;
 background:radial-gradient(circle at 32% 28%,#fff6cf,#f0b93c 45%,#9a6410);border:5px solid #f8d98b;box-shadow:inset 0 0 0 4px #b27816,inset 0 6px 12px rgba(255,255,255,.4),0 0 22px rgba(240,185,60,.55)}
.cf-face.cf-back{transform:rotateX(180deg);background:radial-gradient(circle at 32% 28%,#EEF0FA,#c9c2b0 45%,#7c7462);border-color:#e8e2d2;box-shadow:inset 0 0 0 4px #8d8573,inset 0 6px 12px rgba(255,255,255,.4),0 0 22px rgba(220,214,196,.45)}
.cf-burst{position:absolute;left:50%;bottom:100px;width:7px;height:7px;border-radius:50%;background:#ffe08a;box-shadow:0 0 10px #f4c24d;animation:cf-burst 1s ease-out both;pointer-events:none}
@keyframes cf-arc{0%{transform:translateY(0) scale(1)}45%{transform:translateY(-150px) scale(1.25)}100%{transform:translateY(0) scale(1)}}
@keyframes cf-shadow{0%{transform:scale(1);opacity:.7}45%{transform:scale(.45);opacity:.3}100%{transform:scale(1);opacity:.7}}
@keyframes cf-spin{from{transform:rotateX(0)}to{transform:rotateX(var(--end))}}
@keyframes cf-bob{50%{transform:translateY(-10px)}}
@keyframes cf-burst{from{transform:translate(0,0);opacity:1}to{transform:translate(var(--dx),var(--dy));opacity:0}}
@media (prefers-reduced-motion:reduce){.cf-arc,.cf-coin,.cf-shadow,.cf-burst{animation:none!important}}
`;

const BURST = Array.from({ length: 14 }, (_, i) => {
  const a = (i / 14) * Math.PI * 2;
  const r = 60 + (i % 3) * 25;
  return { dx: Math.round(Math.cos(a) * r), dy: Math.round(Math.sin(a) * r * 0.8 - 20) };
});

function Heads() {
  return (
    <svg width="54" height="54" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z" fill="#8a5a10" stroke="#fff3c2" strokeWidth=".8" />
    </svg>
  );
}
function Tails() {
  return (
    <svg width="54" height="54" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2l9 10-9 10L3 12z" fill="#5d574a" stroke="#fff" strokeWidth=".8" />
      <path d="M12 7l4 5-4 5-4-5z" fill="#c9c2b0" />
    </svg>
  );
}

/** Premium Flip: a gold/silver coin is tossed, spins in 3D and lands on the server's side. Visual only. */
export function CoinStage({ round, side }: { round: CoinRound | null; side: 'heads' | 'tails' }) {
  const [phase, setPhase] = useState<'idle' | 'toss' | 'done'>('idle');
  const lastKey = useRef(-1);

  useEffect(() => {
    if (!round) {
      setPhase('idle');
      return;
    }
    if (lastKey.current === round.key) return;
    lastKey.current = round.key;
    if (reduced()) {
      setPhase('done');
      return;
    }
    setPhase('toss');
    soundFX.diceRattle();
    const ticks = [350, 650, 900, 1100, 1270, 1400].map((ms, i) => gTimeout(() => soundFX.pegTick(i + 3), ms));
    const end = gTimeout(() => {
      setPhase('done');
      if (round.won) soundFX.cashOut();
      else soundFX.bust();
    }, TOSS_MS);
    return () => {
      ticks.forEach(window.clearTimeout);
      window.clearTimeout(end);
    };
  }, [round?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  // rotateX of 0 shows heads (gold), 180 shows tails (silver).
  const showing = round ? round.landed : side;
  const restDeg = showing === 'heads' ? 0 : 180;
  const turns = 5;
  const end = turns * 360 + restDeg;
  const go = phase === 'toss';

  return (
    <div className="cf-stage" role="img" aria-label="Coin flip">
      <style>{CSS}</style>
      <div className="cf-floor" />
      <div className={`cf-shadow ${go ? 'cf-go' : ''}`} />
      <div key={round?.key ?? 'idle'} className={`cf-arc ${go ? 'cf-go' : phase === 'idle' ? 'cf-idle' : ''}`}>
        <div className={`cf-coin ${go ? 'cf-go' : ''}`} style={{ ['--end' as never]: `${end}deg`, ['--rest' as never]: `${restDeg}deg` }}>
          <div className="cf-face">
            <Heads />
          </div>
          <div className="cf-face cf-back">
            <Tails />
          </div>
        </div>
      </div>
      {phase === 'done' && round?.won && BURST.map((b, i) => <span key={i} className="cf-burst" style={{ ['--dx' as never]: `${b.dx}px`, ['--dy' as never]: `${b.dy}px` }} />)}
      <div className="absolute inset-x-0 top-3 text-center text-[11px] font-black tracking-[.2em] uppercase text-[#c9b88f]">
        {!round ? `Your call: ${side}` : phase === 'toss' ? 'Flipping…' : round.won ? `${round.landed} — you win` : `${round.landed} — you called ${round.side}`}
      </div>
    </div>
  );
}
