import { useEffect, useRef, useState } from 'react';
import { soundFX } from '../../../../lib/sound';
import { gTimeout, gInterval } from '../../../../lib/gameSpeed';

export interface BlitzRound {
  key: number;
  winChance: number;
  results: boolean[];
  won: boolean;
}

const STEP = 240;
const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export function blitzDurationMs(rounds: number): number {
  return reduced() ? 0 : rounds * STEP + 900;
}

const CSS = `
.bz-wrap{position:relative;padding:18px 14px 14px;border-radius:20px;background:radial-gradient(120% 100% at 50% 0%,#201628,#0b0810 75%);border:1px solid rgba(179,107,255,.3);box-shadow:inset 0 0 36px rgba(0,0,0,.75)}
.bz-wrap.bz-lose{animation:bz-shake .45s both}
.bz-chain{display:flex;flex-wrap:wrap;gap:10px 8px;justify-content:center}
.bz-node{position:relative;width:44px;height:50px;clip-path:polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%);display:flex;align-items:center;justify-content:center;font:900 12px ui-monospace,monospace;color:rgba(244,240,232,.4);background:linear-gradient(180deg,#34283f,#1a1322);transition:background .15s}
.bz-node.win{color:#04281a;background:linear-gradient(180deg,#b6ffe0,#34d399 55%,#0b6b3d);animation:bz-pop .35s cubic-bezier(.2,.9,.3,1.5)}
.bz-node.lose{color:#fff;background:linear-gradient(180deg,#ff9b8c,#e55b4d 55%,#6e1d15);animation:bz-pop .35s cubic-bezier(.2,.9,.3,1.5)}
.bz-node.live{background:linear-gradient(180deg,#e9d6ff,#b36bff 55%,#4a1a8a);animation:bz-pulse .24s infinite}
.bz-ring{position:absolute;inset:-6px;border:2px solid #fff;clip-path:polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%);animation:bz-ring .5s ease-out both}
.bz-streak{position:absolute;top:8px;right:14px;font:900 11px ui-monospace,monospace;letter-spacing:.12em;color:#d9b8ff}
@keyframes bz-pop{0%{transform:scale(.6)}100%{transform:scale(1)}}
@keyframes bz-pulse{50%{filter:brightness(1.5)}}
@keyframes bz-ring{from{transform:scale(.8);opacity:1}to{transform:scale(1.7);opacity:0}}
@keyframes bz-shake{10%,90%{transform:translate(-2px,0)}30%,70%{transform:translate(-6px,2px)}50%{transform:translate(6px,-2px)}}
@media (prefers-reduced-motion:reduce){.bz-wrap.bz-lose,.bz-node,.bz-ring{animation:none!important}}
`;

/** Premium Blitz: a rapid-fire chain of rounds lights up one after another — clear every node to win. Visual only. */
export function BlitzStage({ round, rounds, winChance }: { round: BlitzRound | null; rounds: number; winChance: number }) {
  const [count, setCount] = useState(0);
  const lastKey = useRef(-1);

  useEffect(() => {
    if (!round) {
      setCount(0);
      return;
    }
    if (lastKey.current === round.key) return;
    lastKey.current = round.key;
    const n = round.results.length;
    if (reduced()) {
      setCount(n);
      return;
    }
    setCount(0);
    let i = 0;
    let streak = 0;
    const id = gInterval(() => {
      const ok = round.results[i];
      i += 1;
      streak = ok ? streak + 1 : 0;
      if (ok) soundFX.safeTile(streak);
      else soundFX.bust();
      setCount(i);
      if (i >= n) {
        window.clearInterval(id);
        gTimeout(() => (round.won ? soundFX.cashOut() : undefined), 200);
      }
    }, STEP);
    return () => window.clearInterval(id);
  }, [round?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const n = round ? round.results.length : rounds;
  const done = Boolean(round) && count >= n;
  const wins = round ? round.results.slice(0, count).filter(Boolean).length : 0;
  return (
    <div className={`bz-wrap ${done && !round!.won ? 'bz-lose' : ''}`} role="img" aria-label="Blitz chain">
      <style>{CSS}</style>
      {round && <div className="bz-streak">{wins}/{n} CLEARED</div>}
      <div className="bz-chain" style={{ paddingTop: 10 }}>
        {Array.from({ length: n }, (_, i) => {
          const r = round?.results[i];
          const shown = round && i < count;
          const live = round && !done && i === count;
          return (
            <div key={i} className={`bz-node ${shown ? (r ? 'win' : 'lose') : live ? 'live' : ''}`}>
              {shown ? (r ? '⚡' : '✕') : i + 1}
              {shown && i === count - 1 && <span className="bz-ring" />}
            </div>
          );
        })}
      </div>
      <div className="text-center mt-4 text-[11px] font-black tracking-[.18em] uppercase text-[#d9b8ff]">
        {!round ? `${n} rounds · win each at ${winChance}%` : !done ? 'Blitz!' : round.won ? 'Chain cleared — you win' : 'Chain broken'}
      </div>
    </div>
  );
}
