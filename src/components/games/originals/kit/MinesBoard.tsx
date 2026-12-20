import { useEffect, useRef } from 'react';
import { soundFX } from '../../../../lib/sound';
import { CasinoBombSvg, FacetedGemSvg } from './PlayingCardView';

export interface MinesBoardProps {
  revealed: number[];
  /** Mine positions — only known once the round is over. */
  mines?: number[];
  live: boolean;
  busy: boolean;
  /** Tile the player pressed most recently (used to find the exploding mine). */
  lastClick: number | null;
  /** Round ended on a mine. */
  lost: boolean;
  /** Round ended with a cash-out. */
  cashed: boolean;
  minesCount: number;
  onPick: (tile: number) => void;
}

const CSS = `
.mn-board{--mn-gold:#E5A93C;position:relative;display:grid;grid-template-columns:repeat(5,1fr);gap:8px;max-width:360px;margin:0 auto;padding:12px;border-radius:20px;background:linear-gradient(160deg,#2a1f12,#120d08);border:1px solid rgba(229,169,60,.28);box-shadow:inset 0 0 30px rgba(0,0,0,.7),0 10px 30px rgba(0,0,0,.4)}
.mn-board.mn-boom{animation:mn-shake .55s cubic-bezier(.36,.07,.19,.97) both}
.mn-tile{position:relative;aspect-ratio:1;border-radius:12px;border:1px solid rgba(248,217,139,.35);cursor:pointer;padding:0;display:flex;align-items:center;justify-content:center;overflow:visible;
 background:linear-gradient(180deg,#4a3820 0%,#2c2013 48%,#1c140b 100%);box-shadow:0 4px 0 #0c0805,0 6px 10px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,236,180,.35);transition:transform .12s,box-shadow .12s,filter .2s}
.mn-tile::after{content:"";position:absolute;inset:3px 3px 55% 3px;border-radius:9px 9px 40% 40%;background:linear-gradient(180deg,rgba(255,240,200,.22),rgba(255,240,200,0));pointer-events:none}
.mn-tile:not(:disabled):hover{transform:translateY(-3px);box-shadow:0 7px 0 #0c0805,0 10px 18px rgba(229,169,60,.25),inset 0 1px 0 rgba(255,236,180,.5);filter:brightness(1.15)}
.mn-tile:not(:disabled):active{transform:translateY(2px);box-shadow:0 1px 0 #0c0805,0 2px 4px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,236,180,.3)}
.mn-tile:disabled{cursor:default}
.mn-tile.mn-wait{animation:mn-pulse .5s ease-in-out infinite;transform:translateY(2px);box-shadow:0 1px 0 #0c0805}
.mn-tile.mn-safe,.mn-tile.mn-mine,.mn-tile.mn-ghost{animation:mn-flip .38s cubic-bezier(.2,.8,.3,1.2) both;transform:none}
.mn-tile.mn-safe{background:radial-gradient(circle at 50% 40%,#16452f,#0b2418 75%);border-color:#4be39a;box-shadow:0 0 18px rgba(52,211,153,.45),inset 0 0 14px rgba(52,211,153,.35)}
.mn-tile.mn-safe::after,.mn-tile.mn-mine::after,.mn-tile.mn-ghost::after{display:none}
.mn-tile.mn-mine{background:radial-gradient(circle at 50% 45%,#6b1c15,#2a0a07 78%);border-color:#ff7a68;box-shadow:0 0 24px rgba(255,90,70,.65),inset 0 0 16px rgba(255,90,70,.45)}
.mn-tile.mn-hit{animation:mn-flip .38s cubic-bezier(.2,.8,.3,1.2) both,mn-hit .5s ease-out both;z-index:2}
.mn-tile.mn-ghost{opacity:.5;filter:saturate(.7);box-shadow:none;background:#16100a;border-color:rgba(255,255,255,.1)}
.mn-tile.mn-ghost.mn-mine{background:#2a0a07;border-color:rgba(255,120,100,.35)}
.mn-tile.mn-dim{opacity:.45;filter:saturate(.6)}
.mn-ico{width:62%;height:62%;animation:mn-pop .45s cubic-bezier(.2,.9,.3,1.4) both;filter:drop-shadow(0 0 6px rgba(120,255,190,.6))}
.mn-mine .mn-ico{filter:drop-shadow(0 0 8px rgba(255,100,80,.9))}
.mn-spark{position:absolute;left:50%;top:50%;width:5px;height:5px;margin:-2.5px;border-radius:50%;background:#bff6d9;box-shadow:0 0 6px #4be39a;pointer-events:none;animation:mn-spark .6s ease-out both}
.mn-boom-ring{position:absolute;left:50%;top:50%;width:20px;height:20px;margin:-10px;border-radius:50%;border:3px solid #ffb089;pointer-events:none;animation:mn-ring .7s ease-out both}
.mn-hud{display:flex;justify-content:space-between;align-items:center;max-width:360px;margin:0 auto 8px;font:700 11px/1 ui-monospace,monospace;color:#c9b88f;letter-spacing:.06em;text-transform:uppercase}
.mn-hud b{color:#F8D98B}
@keyframes mn-flip{0%{transform:perspective(300px) rotateX(90deg) scale(.85)}100%{transform:perspective(300px) rotateX(0) scale(1)}}
@keyframes mn-pop{0%{transform:scale(.2) rotate(-25deg)}100%{transform:scale(1) rotate(0)}}
@keyframes mn-pulse{50%{filter:brightness(1.5)}}
@keyframes mn-hit{0%{transform:scale(1)}30%{transform:scale(1.35)}100%{transform:scale(1)}}
@keyframes mn-ring{from{transform:scale(1);opacity:1}to{transform:scale(9);opacity:0}}
@keyframes mn-spark{from{transform:translate(0,0) scale(1);opacity:1}to{transform:translate(var(--dx),var(--dy)) scale(.2);opacity:0}}
@keyframes mn-shake{10%,90%{transform:translate(-2px,1px)}20%,80%{transform:translate(4px,-2px)}30%,50%,70%{transform:translate(-7px,3px)}40%,60%{transform:translate(7px,-3px)}}
@media (prefers-reduced-motion:reduce){.mn-tile,.mn-ico,.mn-board,.mn-spark,.mn-boom-ring{animation:none!important;transition:none!important}}
`;

const SPARKS = Array.from({ length: 7 }, (_, i) => {
  const a = (i / 7) * Math.PI * 2;
  return { dx: Math.round(Math.cos(a) * 34), dy: Math.round(Math.sin(a) * 34) };
});

/** Premium Mines board. Presentation only — all rules and payouts live on the server. */
export function MinesBoard({ revealed, mines, live, busy, lastClick, lost, cashed, minesCount, onPick }: MinesBoardProps) {
  const prevCount = useRef(revealed.length);
  const sawEnd = useRef(false);

  // Safe-tile sound: pitch climbs with each gem.
  useEffect(() => {
    if (revealed.length > prevCount.current && !lost) soundFX.safeTile(revealed.length);
    prevCount.current = revealed.length;
  }, [revealed.length, lost]);

  // Explosion sound once per lost round.
  useEffect(() => {
    if (lost && !sawEnd.current) {
      sawEnd.current = true;
      soundFX.explode();
    }
    if (!lost) sawEnd.current = false;
  }, [lost]);

  const over = Boolean(mines);
  const hit = lost ? (mines?.find((m) => revealed.includes(m)) ?? lastClick) : null;
  const hx = hit != null ? hit % 5 : 0;
  const hy = hit != null ? Math.floor(hit / 5) : 0;
  const gems = revealed.filter((t) => !mines?.includes(t)).length;

  return (
    <div>
      <style>{CSS}</style>
      <div className="mn-hud">
        <span>
          Gems <b>{gems}</b> / {25 - minesCount}
        </span>
        <span>
          Mines <b>{minesCount}</b>
        </span>
      </div>
      <div className={`mn-board ${lost ? 'mn-boom' : ''}`}>
        {Array.from({ length: 25 }, (_, i) => {
          const isMine = Boolean(mines?.includes(i));
          const isRevealed = revealed.includes(i);
          const isHit = hit === i;
          const waiting = busy && lastClick === i && !isRevealed;
          let cls = 'mn-tile';
          if (isRevealed && !isMine) cls += ' mn-safe';
          else if (isHit || (isRevealed && isMine)) cls += ' mn-mine mn-hit';
          else if (over && isMine) cls += ' mn-mine mn-ghost';
          else if (over) cls += ' mn-dim';
          if (waiting) cls += ' mn-wait';
          // Remaining mines flip outward from the one that blew up (or all at once after a cash-out).
          const delay = over && !isRevealed ? (lost ? 0.25 + (Math.abs((i % 5) - hx) + Math.abs(Math.floor(i / 5) - hy)) * 0.07 : 0.1) : 0;
          return (
            <button
              key={i}
              type="button"
              className={cls}
              style={delay ? { animationDelay: `${delay}s` } : undefined}
              disabled={!live || busy || isRevealed}
              aria-label={`Tile ${i + 1}`}
              onClick={() => onPick(i)}
            >
              {isRevealed && !isMine && (
                <>
                  <FacetedGemSvg className="mn-ico" />
                  {SPARKS.map((s, k) => (
                    <span key={k} className="mn-spark" style={{ ['--dx' as never]: `${s.dx}px`, ['--dy' as never]: `${s.dy}px` }} />
                  ))}
                </>
              )}
              {isMine && (over || isRevealed) && (
                <>
                  <CasinoBombSvg className="mn-ico" />
                  {isHit && <span className="mn-boom-ring" />}
                </>
              )}
            </button>
          );
        })}
      </div>
      {cashed && <div className="text-center text-[11px] font-bold tracking-widest text-amber-400 mt-2">CASHED OUT — BOARD REVEALED</div>}
    </div>
  );
}
