import { useEffect, useRef, useState } from 'react';
import { soundFX } from '../../../../lib/sound';
import { gTimeout } from '../../../../lib/gameSpeed';

export interface LinesRound {
  key: number;
  chance: number;
  rolls: { roll: number; hit: boolean }[];
  won: boolean;
}

const LANE_MS = 720;
const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export function linesDurationMs(lanes: number): number {
  return reduced() ? 0 : lanes * LANE_MS + 700;
}

const CSS = `
.ln-wrap{display:flex;flex-direction:column;gap:10px;padding:16px 14px;border-radius:20px;background:radial-gradient(120% 100% at 50% 0%,#2b1d0d,#0f0b07 75%);border:1px solid rgba(229,169,60,.28);box-shadow:inset 0 0 36px rgba(0,0,0,.75)}
.ln-wrap.ln-lose{animation:ln-shake .45s both}
.ln-row{display:grid;grid-template-columns:22px 1fr 58px;gap:10px;align-items:center}
.ln-n{font:800 11px ui-monospace,monospace;color:rgba(244,240,232,.45);text-align:center}
.ln-track{position:relative;height:16px;border-radius:999px;background:#150f0a;box-shadow:inset 0 2px 5px #000,0 0 0 1px rgba(229,169,60,.22)}
.ln-zone{position:absolute;left:0;top:0;bottom:0;border-radius:999px 0 0 999px;background:linear-gradient(180deg,#5ff0a8,#12a35f);box-shadow:0 0 12px rgba(52,211,153,.4)}
.ln-orb{position:absolute;top:50%;width:24px;height:24px;margin:-12px 0 0 -12px;border-radius:50%;z-index:2;background:radial-gradient(circle at 35% 30%,#fffbe8,#f4c24d 45%,#a86a10);border:2px solid #fff3c2;box-shadow:0 4px 8px rgba(0,0,0,.6),0 0 16px rgba(244,194,77,.8);transition:left .62s cubic-bezier(.2,.9,.25,1.12)}
.ln-orb.hit{background:radial-gradient(circle at 35% 30%,#eafff4,#4be39a 45%,#0b6b3d);border-color:#c6ffe3;box-shadow:0 4px 8px rgba(0,0,0,.6),0 0 20px rgba(52,211,153,.95)}
.ln-orb.miss{background:radial-gradient(circle at 35% 30%,#ffe9e5,#ff7a68 45%,#7a1a10);border-color:#ffc2b8;box-shadow:0 4px 8px rgba(0,0,0,.6),0 0 20px rgba(255,90,70,.95)}
.ln-val{font:800 12px ui-monospace,monospace;text-align:right;color:#c9b88f}
.ln-val.hit{color:#6ff0b4}.ln-val.miss{color:#ff9b8c}
@keyframes ln-shake{10%,90%{transform:translate(-2px,0)}30%,70%{transform:translate(-5px,2px)}50%{transform:translate(5px,-2px)}}
@media (prefers-reduced-motion:reduce){.ln-wrap.ln-lose{animation:none!important}.ln-orb{transition:none!important}}
`;

/** Premium Lines: every line rolls in turn — land inside the green zone on all of them to win. Visual only. */
export function LinesStage({ round, lanes, chance }: { round: LinesRound | null; lanes: number; chance: number }) {
  const [settled, setSettled] = useState(0); // lanes fully revealed
  const [moving, setMoving] = useState(-1); // lane currently sweeping
  const lastKey = useRef(-1);

  useEffect(() => {
    if (!round) {
      setSettled(0);
      setMoving(-1);
      return;
    }
    if (lastKey.current === round.key) return;
    lastKey.current = round.key;
    const n = round.rolls.length;
    if (reduced()) {
      setSettled(n);
      setMoving(-1);
      return;
    }
    setSettled(0);
    const timers: number[] = [];
    for (let i = 0; i < n; i++) {
      timers.push(
        gTimeout(() => {
          setMoving(i);
          soundFX.diceRattle();
        }, 150 + i * LANE_MS)
      );
      timers.push(
        gTimeout(() => {
          setSettled(i + 1);
          setMoving(-1);
          if (round.rolls[i].hit) soundFX.safeTile(i + 1);
          else soundFX.bust();
        }, 150 + i * LANE_MS + 640)
      );
    }
    timers.push(gTimeout(() => (round.won ? soundFX.cashOut() : undefined), 150 + n * LANE_MS + 100));
    return () => timers.forEach(window.clearTimeout);
  }, [round?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const c = round?.chance ?? chance;
  const n = round ? round.rolls.length : lanes;
  const done = round && settled >= round.rolls.length;
  return (
    <div className={`ln-wrap ${done && !round!.won ? 'ln-lose' : ''}`} role="img" aria-label="Lines">
      <style>{CSS}</style>
      {Array.from({ length: n }, (_, i) => {
        const r = round?.rolls[i];
        const show = r && (i < settled || i === moving);
        const state = r && i < settled ? (r.hit ? 'hit' : 'miss') : '';
        return (
          <div className="ln-row" key={i}>
            <span className="ln-n">{i + 1}</span>
            <div className="ln-track">
              <div className="ln-zone" style={{ width: `${c}%` }} />
              <div className={`ln-orb ${state}`} style={{ left: show ? `${Math.min(100, Math.max(0, r!.roll))}%` : '0%', opacity: show || !round ? 1 : 0.35 }} />
            </div>
            <span className={`ln-val ${state}`}>{r && i < settled ? r.roll.toFixed(2) : '—'}</span>
          </div>
        );
      })}
      <div className="text-center text-[11px] font-black tracking-[.18em] uppercase text-[#c9b88f]">
        {!round ? `Land under ${c}% on all ${n} line${n === 1 ? '' : 's'}` : !done ? 'Rolling lines…' : round.won ? 'Every line hit — you win' : 'A line missed'}
      </div>
    </div>
  );
}
