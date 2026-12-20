import { useEffect, useRef } from 'react';
import { soundFX } from '../../../../lib/sound';

interface Props {
  rows: number;
  cols: number;
  picks: number[];
  /** Trap columns per row, known when the round ends. */
  traps?: number[][];
  live: boolean;
  busy: boolean;
  lastCol: number | null;
  lost: boolean;
  cashed: boolean;
  onPick: (col: number) => void;
}

const CSS = `
.tw-board{display:flex;flex-direction:column;gap:6px;max-width:380px;margin:0 auto;padding:14px 12px;border-radius:20px;background:linear-gradient(180deg,#1b0f0a,#2a1810 60%,#3a1f0e);border:1px solid rgba(229,169,60,.28);box-shadow:inset 0 0 40px rgba(0,0,0,.7),0 10px 30px rgba(0,0,0,.4);position:relative;overflow:hidden}
.tw-board::before{content:"";position:absolute;left:0;right:0;bottom:0;height:35%;background:radial-gradient(80% 100% at 50% 100%,rgba(255,120,30,.28),transparent);pointer-events:none}
.tw-board.tw-boom{animation:tw-shake .55s both}
.tw-row{display:grid;gap:6px;align-items:center;grid-template-columns:22px 1fr;position:relative}
.tw-n{font:700 10px ui-monospace,monospace;color:rgba(244,240,232,.4);text-align:center}
.tw-cols{display:grid;gap:6px}
.tw-tile{position:relative;height:34px;border-radius:9px;border:1px solid rgba(248,217,139,.2);padding:0;cursor:default;display:flex;align-items:center;justify-content:center;
 background:linear-gradient(180deg,#4a3826,#2b1f14);box-shadow:0 3px 0 #0c0805,inset 0 1px 0 rgba(255,236,180,.2);transition:transform .12s,filter .15s,box-shadow .15s;color:#8a7552;font:700 10px ui-monospace,monospace}
.tw-row.tw-active .tw-tile{cursor:pointer;border-color:rgba(248,217,139,.75);background:linear-gradient(180deg,#7a5a2c,#4a3517);box-shadow:0 3px 0 #0c0805,0 0 14px rgba(229,169,60,.45),inset 0 1px 0 rgba(255,236,180,.5);animation:tw-glow 1.4s ease-in-out infinite}
.tw-row.tw-active .tw-tile:not(:disabled):hover{transform:translateY(-2px);filter:brightness(1.25)}
.tw-row.tw-active .tw-tile:not(:disabled):active{transform:translateY(2px);box-shadow:0 1px 0 #0c0805}
.tw-tile:disabled{cursor:default}
.tw-tile.tw-wait{animation:tw-pulse .45s infinite}
.tw-tile.tw-ok{animation:tw-flip .38s cubic-bezier(.2,.8,.3,1.2) both;background:radial-gradient(circle at 50% 40%,#1b5a3a,#0b2418 80%);border-color:#4be39a;box-shadow:0 0 16px rgba(52,211,153,.5),inset 0 0 10px rgba(52,211,153,.35);color:#7dffc0}
.tw-tile.tw-trap{animation:tw-flip .38s cubic-bezier(.2,.8,.3,1.2) both;background:radial-gradient(circle at 50% 50%,#8a2a12,#2a0a05 80%);border-color:#ff8a5a;box-shadow:0 0 20px rgba(255,110,40,.7),inset 0 0 12px rgba(255,100,40,.5);color:#ffb089}
.tw-tile.tw-ghost{opacity:.55;box-shadow:none}
.tw-ico{width:18px;height:18px;animation:tw-pop .4s cubic-bezier(.2,.9,.3,1.4) both}
@keyframes tw-glow{50%{box-shadow:0 3px 0 #0c0805,0 0 22px rgba(229,169,60,.8),inset 0 1px 0 rgba(255,236,180,.6)}}
@keyframes tw-flip{0%{transform:perspective(250px) rotateX(90deg)}100%{transform:perspective(250px) rotateX(0)}}
@keyframes tw-pop{0%{transform:scale(.2)}100%{transform:scale(1)}}
@keyframes tw-pulse{50%{filter:brightness(1.6)}}
@keyframes tw-shake{10%,90%{transform:translate(-2px,1px)}30%,70%{transform:translate(-6px,2px)}50%{transform:translate(6px,-2px)}}
@media (prefers-reduced-motion:reduce){.tw-board,.tw-tile,.tw-row.tw-active .tw-tile,.tw-ico{animation:none!important}}
`;

const Gem = () => (
  <svg className="tw-ico" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2l8 7-8 13L4 9z" fill="#6ff0b4" stroke="#eafff4" strokeWidth="1" />
    <path d="M4 9h16M12 2v20" stroke="#fff" strokeOpacity=".55" fill="none" />
  </svg>
);
const Flame = () => (
  <svg className="tw-ico" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2c1 4 6 6 6 12a6 6 0 01-12 0c0-3 2-4 3-7 1 1 2 2 3 1-1-2-1-4 0-6z" fill="#ff8a3c" stroke="#ffd29a" strokeWidth="1" />
    <path d="M12 12c1 2 3 3 3 5a3 3 0 01-6 0c0-2 2-3 3-5z" fill="#ffe08a" />
  </svg>
);

/** Premium Dragon Tower: climb row by row, the active row glows, traps ignite when you fall. Visual only. */
export function TowerBoard({ rows, cols, picks, traps, live, busy, lastCol, lost, cashed, onPick }: Props) {
  const prev = useRef(picks.length);
  const boomed = useRef(false);
  useEffect(() => {
    if (picks.length > prev.current && !lost) soundFX.safeTile(picks.length);
    prev.current = picks.length;
  }, [picks.length, lost]);
  useEffect(() => {
    if (lost && !boomed.current) {
      boomed.current = true;
      soundFX.explode();
    }
    if (!lost) boomed.current = false;
  }, [lost]);

  const over = Boolean(traps);
  return (
    <div>
      <style>{CSS}</style>
      <div className={`tw-board ${lost ? 'tw-boom' : ''}`}>
        {Array.from({ length: rows }, (_, k) => rows - 1 - k).map((row) => {
          const active = live && row === picks.length;
          return (
            <div key={row} className={`tw-row ${active ? 'tw-active' : ''}`}>
              <span className="tw-n">{row + 1}</span>
              <div className="tw-cols" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
                {Array.from({ length: cols }, (_, c) => {
                  const isPick = picks[row] === c;
                  const isTrap = Boolean(traps?.[row]?.includes(c));
                  let cls = 'tw-tile';
                  if (isPick && isTrap) cls += ' tw-trap';
                  else if (isPick) cls += ' tw-ok';
                  else if (over && isTrap) cls += ' tw-trap tw-ghost';
                  if (active && busy && lastCol === c) cls += ' tw-wait';
                  return (
                    <button key={c} type="button" className={cls} disabled={!active || busy} aria-label={`Row ${row + 1} column ${c + 1}`} onClick={() => onPick(c)}>
                      {isPick && !isTrap && <Gem />}
                      {isTrap && (over || isPick) && <Flame />}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {cashed && <div className="text-center text-[11px] font-bold tracking-widest text-amber-400 mt-2">CASHED OUT — TRAPS REVEALED</div>}
    </div>
  );
}
