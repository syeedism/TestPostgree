import { useEffect, useRef, useState } from 'react';
import { soundFX } from '../../../../lib/sound';
import { gTimeout } from '../../../../lib/gameSpeed';

const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export function huntDurationMs(cells: number): number {
  return reduced() ? 0 : 650 + cells * 32 + 500;
}

interface Props {
  dim: number;
  pick: number;
  wall: number[] | null;
  animate: boolean;
  roundKey: number;
  disabled: boolean;
  onPick: (i: number) => void;
}

const CSS = `
.ch-wall{display:grid;gap:6px;max-width:400px;margin:0 auto;padding:12px;border-radius:20px;background:linear-gradient(160deg,#2a1f12,#120d08);border:1px solid rgba(229,169,60,.28);box-shadow:inset 0 0 30px rgba(0,0,0,.7),0 10px 30px rgba(0,0,0,.4)}
.ch-cell{position:relative;aspect-ratio:1;border-radius:10px;border:1px solid rgba(248,217,139,.25);padding:0;cursor:pointer;font:900 clamp(9px,2.4vw,13px)/1 ui-monospace,monospace;
 background:linear-gradient(180deg,#4a3820,#2c2013 55%,#1c140b);color:rgba(244,240,232,.4);box-shadow:0 3px 0 #0c0805,inset 0 1px 0 rgba(255,236,180,.25);transition:transform .12s,filter .15s}
.ch-cell:not(:disabled):hover{transform:translateY(-2px);filter:brightness(1.2)}
.ch-cell:disabled{cursor:default}
.ch-cell.ch-sel{border-color:#fff0b8;box-shadow:0 0 18px rgba(240,185,60,.9),0 3px 0 #5a3a08;color:#1a1206;background:linear-gradient(180deg,#fff0b8,#e5a93c 60%,#a8701a)}
.ch-cell.ch-rev{animation:ch-flip .4s cubic-bezier(.2,.8,.3,1.2) both;cursor:default}
.ch-lo{background:linear-gradient(180deg,#2c2620,#15110d);color:#8a7d6a}
.ch-mid{background:linear-gradient(180deg,#14543a,#0b2a1d);color:#7dffc0;border-color:rgba(75,227,154,.5)}
.ch-hi{background:linear-gradient(180deg,#f0b93c,#a8701a);color:#1a1206;border-color:#fff0b8}
.ch-top{background:linear-gradient(180deg,#ff7a5a,#a3211a);color:#fff;border-color:#ffd2c4;box-shadow:0 0 14px rgba(255,100,70,.6)}
.ch-cell.ch-winner{z-index:2;animation:ch-flip .4s cubic-bezier(.2,.8,.3,1.2) both,ch-win .9s ease-in-out .4s infinite;border-color:#fff;box-shadow:0 0 26px rgba(248,217,139,1)}
.ch-cell.ch-dimmed{filter:saturate(.5) brightness(.8)}
@keyframes ch-flip{0%{transform:perspective(300px) rotateY(90deg) scale(.8)}100%{transform:perspective(300px) rotateY(0) scale(1)}}
@keyframes ch-win{50%{transform:scale(1.12)}}
@media (prefers-reduced-motion:reduce){.ch-cell.ch-rev,.ch-cell.ch-winner{animation:none!important}}
`;

const tone = (m: number) => (m >= 10 ? 'ch-top' : m >= 2 ? 'ch-hi' : m >= 1 ? 'ch-mid' : 'ch-lo');
const fmt = (m: number) => (m >= 100 ? `${Math.round(m)}x` : `${m}x`);

/** Premium Cash Hunt: pick a cell, then your cell flips first and the wall ripples open. Visual only. */
export function HuntWall({ dim, pick, wall, animate, roundKey, disabled, onPick }: Props) {
  const total = wall?.length ?? 0;
  const [count, setCount] = useState(wall && !animate ? total : 0);
  const keyRef = useRef(-1);

  // Reveal order: picked cell first, then the rest by distance from it (a ripple).
  const order = wall
    ? [pick, ...Array.from({ length: total }, (_, i) => i).filter((i) => i !== pick).sort((a, b) => {
        const d = (i: number) => Math.hypot((i % dim) - (pick % dim), Math.floor(i / dim) - Math.floor(pick / dim));
        return d(a) - d(b);
      })]
    : [];

  useEffect(() => {
    if (!wall) {
      setCount(0);
      return;
    }
    if (!animate || reduced()) {
      setCount(total);
      return;
    }
    if (keyRef.current === roundKey) return;
    keyRef.current = roundKey;
    setCount(0);
    let n = 0;
    let timer = gTimeout(function first() {
      n = 1;
      setCount(1);
      soundFX.plinkoLand(wall[pick]);
      timer = gTimeout(function wave() {
        n += 1;
        setCount(n);
        if (n % 3 === 0) soundFX.pegTick(n);
        if (n < total) timer = gTimeout(wave, 32);
      }, 650);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [roundKey, wall, animate]); // eslint-disable-line react-hooks/exhaustive-deps

  const revealed = new Set(order.slice(0, count));
  return (
    <div>
      <style>{CSS}</style>
      <div className="ch-wall" style={{ gridTemplateColumns: `repeat(${dim}, minmax(0,1fr))` }} aria-label="Cash wall">
        {Array.from({ length: dim * dim }, (_, i) => {
          const isRev = revealed.has(i) && wall;
          const m = wall ? wall[i] : 0;
          let cls = 'ch-cell';
          if (isRev) cls += ` ch-rev ${tone(m)} ${i === pick ? 'ch-winner' : ''} ${i !== pick ? 'ch-dimmed' : ''}`;
          else if (i === pick) cls += ' ch-sel';
          return (
            <button key={i} type="button" className={cls} disabled={disabled} aria-pressed={i === pick} aria-label={`Cell ${i + 1}`} onClick={() => onPick(i)}>
              {isRev ? fmt(m) : i === pick ? '★' : i + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}
