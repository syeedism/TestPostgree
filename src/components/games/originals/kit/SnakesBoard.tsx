import { useEffect, useRef, useState } from 'react';
import { soundFX } from '../../../../lib/sound';
import { gTimeout, gInterval } from '../../../../lib/gameSpeed';

export interface SnakeRoll {
  d1: number;
  d2: number;
  tile: number;
  hit: boolean;
}

interface Props {
  rolls: SnakeRoll[];
  /** Tiles 0..hazards-1 hold snakes (server rule). */
  hazards: number;
  maxRolls: number;
  live: boolean;
  busy: boolean;
  lost: boolean;
  onRoll: () => void;
}

const ROLL_ANIM_MS = 750;
const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

const CSS = `
.sn-board{position:relative;display:grid;grid-template-columns:repeat(4,1fr);gap:8px;max-width:360px;margin:0 auto;padding:12px;border-radius:20px;background:linear-gradient(160deg,#1c2a14,#0e1709);border:1px solid rgba(229,169,60,.3);box-shadow:inset 0 0 36px rgba(0,0,0,.7),0 10px 30px rgba(0,0,0,.4)}
.sn-board.sn-bite{animation:sn-shake .5s both}
.sn-tile{position:relative;aspect-ratio:1;border-radius:14px;display:flex;align-items:center;justify-content:center;font:800 11px ui-monospace,monospace;color:rgba(244,240,232,.45);
 background:linear-gradient(180deg,#3d3a22,#26240f);border:1px solid rgba(248,217,139,.22);box-shadow:0 3px 0 #0a0d05,inset 0 1px 0 rgba(255,240,180,.2)}
.sn-tile.sn-snake{background:linear-gradient(180deg,#5a1f17,#2a0c08);border-color:rgba(255,120,100,.5)}
.sn-tile.sn-safe{background:radial-gradient(circle,#1b5a3a,#0b2418 80%);border-color:#4be39a;box-shadow:0 0 14px rgba(52,211,153,.5),0 3px 0 #0a0d05;color:#9dffcf}
.sn-tile.sn-hit{background:radial-gradient(circle,#8a2a12,#2a0a05 80%);border-color:#ff8a5a;box-shadow:0 0 22px rgba(255,100,40,.85);animation:sn-pop .4s cubic-bezier(.2,.9,.3,1.4)}
.sn-token{position:absolute;width:24%;aspect-ratio:1;z-index:5;pointer-events:none;transition:left .38s cubic-bezier(.3,.8,.25,1),top .38s cubic-bezier(.3,.8,.25,1)}
.sn-token>div{width:46%;height:46%;margin:27%;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fffbe8,#f4c24d 45%,#a86a10);border:2px solid #fff3c2;box-shadow:0 4px 8px rgba(0,0,0,.6),0 0 14px rgba(244,194,77,.8)}
.sn-token.sn-hop>div{animation:sn-hop .38s ease-out}
.sn-dice{display:flex;justify-content:center;gap:14px;margin:0 0 12px;min-height:58px}
.sn-die{width:54px;height:54px;border-radius:12px;background:linear-gradient(145deg,#fff5da,#e2b95e 55%,#a9741c);border:1px solid rgba(255,240,190,.8);box-shadow:0 4px 8px rgba(0,0,0,.5),inset 0 0 8px rgba(120,70,0,.4);display:grid;grid-template:repeat(3,1fr)/repeat(3,1fr);padding:8px;gap:1px}
.sn-die.sn-rolling{animation:sn-tumble .25s linear infinite}
.sn-pip{border-radius:50%;background:radial-gradient(circle at 35% 35%,#5a3a10,#1a0f03);transform:scale(.75)}
.sn-btn{display:block;margin:14px auto 0;padding:12px 36px;border-radius:14px;font:900 13px ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase;cursor:pointer;border:1px solid rgba(248,217,139,.5);color:#1a1206;background:linear-gradient(180deg,#fff0b8,#e5a93c 55%,#a8701a);box-shadow:0 4px 0 #5a3a08,0 6px 12px rgba(0,0,0,.5),inset 0 1px 0 #fff}
.sn-btn:disabled{opacity:.5;cursor:default}
.sn-btn:not(:disabled):active{transform:translateY(3px);box-shadow:0 1px 0 #5a3a08}
@keyframes sn-hop{0%{transform:translateY(0)}45%{transform:translateY(-22px) scale(1.1)}100%{transform:translateY(0)}}
@keyframes sn-pop{0%{transform:scale(.7)}60%{transform:scale(1.2)}100%{transform:scale(1)}}
@keyframes sn-tumble{0%{transform:rotate(0) scale(1)}50%{transform:rotate(180deg) scale(1.08)}100%{transform:rotate(360deg) scale(1)}}
@keyframes sn-shake{10%,90%{transform:translate(-2px,0)}30%,70%{transform:translate(-7px,2px)}50%{transform:translate(7px,-2px)}}
@media (prefers-reduced-motion:reduce){.sn-board.sn-bite,.sn-die.sn-rolling,.sn-token.sn-hop>div,.sn-tile.sn-hit{animation:none!important}.sn-token{transition:none!important}}
`;

function Die({ n, rolling }: { n: number; rolling: boolean }) {
  return (
    <div className={`sn-die ${rolling ? 'sn-rolling' : ''}`} aria-label={`Die ${n}`}>
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className={PIPS[n].includes(i) ? 'sn-pip' : ''} />
      ))}
    </div>
  );
}

const Snake = () => (
  <svg viewBox="0 0 32 32" width="60%" height="60%" aria-hidden="true">
    <path d="M6 24c0-8 8-4 10-10s-6-8-2-11c4-1 8 2 7 7-1 5-8 5-7 11 1 4 8 2 9-3" fill="none" stroke="#6ff04a" strokeWidth="4" strokeLinecap="round" />
    <circle cx="14.5" cy="5.5" r="1.1" fill="#fff" />
  </svg>
);

/** Premium Snakes: roll two dice, hop a token across a 12-tile board with snake tiles. Visual only. */
export function SnakesBoard({ rolls, hazards, maxRolls, live, busy, lost, onRoll }: Props) {
  const [shown, setShown] = useState(rolls.length);
  const [rolling, setRolling] = useState(false);
  const [faces, setFaces] = useState<[number, number]>([1, 1]);
  const seen = useRef(rolls.length);

  useEffect(() => {
    if (rolls.length < seen.current) {
      setShown(rolls.length);
      seen.current = rolls.length;
      return;
    }
    if (rolls.length === seen.current) return;
    const latest = rolls[rolls.length - 1];
    seen.current = rolls.length;
    if (reduced()) {
      setShown(rolls.length);
      setFaces([latest.d1, latest.d2]);
      return;
    }
    setRolling(true);
    soundFX.diceRattle();
    const flick = gInterval(() => setFaces([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]), 90);
    const id = gTimeout(() => {
      window.clearInterval(flick);
      setRolling(false);
      setFaces([latest.d1, latest.d2]);
      setShown(rolls.length);
      if (latest.hit) soundFX.honk();
      else soundFX.pawnHop(rolls.length);
    }, ROLL_ANIM_MS);
    return () => {
      window.clearInterval(flick);
      window.clearTimeout(id);
    };
  }, [rolls.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const visible = rolls.slice(0, shown);
  const last = visible[visible.length - 1];
  const hitTile = lost && last?.hit && shown === rolls.length ? last.tile : -1;
  const safeSet = new Set(visible.filter((r) => !r.hit).map((r) => r.tile));
  // Snake-path layout: row 0 left→right, row 1 right→left, row 2 left→right.
  const pos = (tile: number) => {
    const row = Math.floor(tile / 4);
    const c = row % 2 === 0 ? tile % 4 : 3 - (tile % 4);
    return { row, c };
  };
  const tokenTile = last ? last.tile : -1;
  const tp = tokenTile >= 0 ? pos(tokenTile) : null;
  const pad = 12;
  const gap = 8;

  return (
    <div>
      <style>{CSS}</style>
      <div className="sn-dice">
        <Die n={faces[0]} rolling={rolling} />
        <Die n={faces[1]} rolling={rolling} />
      </div>
      <div className={`sn-board ${hitTile >= 0 ? 'sn-bite' : ''}`}>
        {Array.from({ length: 12 }, (_, i) => i).map((tile) => {
          const { row, c } = pos(tile);
          const snake = tile < hazards;
          let cls = 'sn-tile';
          if (hitTile === tile) cls += ' sn-hit';
          else if (snake) cls += ' sn-snake';
          else if (safeSet.has(tile)) cls += ' sn-safe';
          return (
            <div key={tile} className={cls} style={{ gridRow: row + 1, gridColumn: c + 1 }}>
              {snake ? <Snake /> : tile + 1}
            </div>
          );
        })}
        {tp && (
          <div
            key={shown}
            className="sn-token sn-hop"
            style={{
              left: `calc(${pad}px + ${tp.c} * ((100% - ${pad * 2}px - ${gap * 3}px) / 4 + ${gap}px) + ((100% - ${pad * 2}px - ${gap * 3}px) / 4) * 0)`,
              top: `calc(${pad}px + ${tp.row} * ((100% - ${pad * 2}px - ${gap * 2}px) / 3 + ${gap}px))`,
              width: 'calc((100% - 24px - 24px) / 4)',
            }}
          >
            <div />
          </div>
        )}
      </div>
      {live && (
        <button type="button" className="sn-btn" disabled={busy || rolling} onClick={onRoll}>
          Roll the dice
        </button>
      )}
      <div className="text-center text-[11px] font-mono text-[#c9b88f] mt-2">
        {hazards} snake tile{hazards === 1 ? '' : 's'} of 12 · {shown}/{maxRolls} rolls
      </div>
    </div>
  );
}
