import { useEffect, useRef, useState } from 'react';
import { soundFX } from '../../../../lib/sound';
import { gInterval } from '../../../../lib/gameSpeed';

const STEP = 190;
const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export function molesDurationMs(): number {
  return reduced() ? 0 : 9 * STEP + 600;
}

interface Props {
  picks: number[];
  traps: number[] | null;
  animate: boolean;
  roundKey: number;
  disabled: boolean;
  onToggle: (i: number) => void;
}

const CSS = `
.ml-field{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;max-width:340px;margin:0 auto;padding:16px;border-radius:22px;background:linear-gradient(180deg,#2e4a1c,#1c2e10);border:1px solid rgba(229,169,60,.3);box-shadow:inset 0 0 36px rgba(0,0,0,.6),0 10px 30px rgba(0,0,0,.4)}
.ml-field.ml-bonk{animation:ml-shake .45s both}
.ml-hole{position:relative;aspect-ratio:1;border-radius:50%;border:0;padding:0;cursor:pointer;background:radial-gradient(ellipse at 50% 60%,#050301 0 45%,#4a2f17 46% 62%,#6b4524 63%);box-shadow:0 5px 0 #2a1a0b,0 8px 12px rgba(0,0,0,.5);overflow:visible;transition:transform .12s}
.ml-hole:not(:disabled):hover{transform:translateY(-2px) scale(1.03)}
.ml-hole:disabled{cursor:default}
.ml-hole.ml-pick{box-shadow:0 0 0 3px #F8D98B,0 0 22px rgba(248,217,139,.8),0 5px 0 #2a1a0b}
.ml-hole .ml-n{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:800 12px ui-monospace,monospace;color:rgba(255,240,200,.35);pointer-events:none}
.ml-pop{position:absolute;left:12%;right:12%;bottom:34%;top:-16%;display:flex;align-items:flex-end;justify-content:center;animation:ml-up .32s cubic-bezier(.2,1.5,.4,1) both;pointer-events:none}
.ml-coin{position:absolute;inset:22%;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff3c2,#f0b93c 55%,#9a6410);border:2px solid #fff0b8;box-shadow:0 0 18px rgba(240,185,60,.9);animation:ml-up .32s cubic-bezier(.2,1.5,.4,1) both}
.ml-hole.ml-boom{box-shadow:0 0 0 3px #ff7a5a,0 0 26px rgba(255,90,60,.9),0 5px 0 #2a1a0b}
.ml-hud{max-width:340px;margin:0 auto 8px;display:flex;justify-content:space-between;font:700 11px ui-monospace,monospace;color:#c9b88f;letter-spacing:.06em;text-transform:uppercase}
.ml-hud b{color:#F8D98B}
@keyframes ml-up{from{transform:translateY(60%) scale(.4);opacity:0}to{transform:none;opacity:1}}
@keyframes ml-shake{10%,90%{transform:translate(-2px,0)}30%,70%{transform:translate(-6px,2px)}50%{transform:translate(6px,-2px)}}
@media (prefers-reduced-motion:reduce){.ml-pop,.ml-coin,.ml-field.ml-bonk{animation:none!important}}
`;

const Mole = () => (
  <svg viewBox="0 0 60 60" width="100%" height="100%" aria-hidden="true">
    <ellipse cx="30" cy="38" rx="20" ry="18" fill="#7a5230" stroke="#3a2412" strokeWidth="2" />
    <ellipse cx="30" cy="44" rx="12" ry="8" fill="#b9936a" />
    <circle cx="22" cy="32" r="3" fill="#111" />
    <circle cx="38" cy="32" r="3" fill="#111" />
    <circle cx="23" cy="31" r="1" fill="#fff" />
    <circle cx="39" cy="31" r="1" fill="#fff" />
    <ellipse cx="30" cy="40" rx="5" ry="3.5" fill="#e88aa0" />
  </svg>
);

/** Premium Moles: pick holes to dig, then the field is revealed hole by hole. Visual only. */
export function MolesBoard({ picks, traps, animate, roundKey, disabled, onToggle }: Props) {
  const order = [...picks, ...Array.from({ length: 9 }, (_, i) => i).filter((i) => !picks.includes(i))];
  const [count, setCount] = useState(traps && !animate ? 9 : 0);
  const keyRef = useRef(-1);

  useEffect(() => {
    if (!traps) {
      setCount(0);
      return;
    }
    if (!animate || reduced()) {
      setCount(9);
      return;
    }
    if (keyRef.current === roundKey) return;
    keyRef.current = roundKey;
    setCount(0);
    let n = 0;
    const id = gInterval(() => {
      const idx = order[n];
      n += 1;
      if (traps.includes(idx)) (picks.includes(idx) ? soundFX.honk : soundFX.pop).call(soundFX);
      else if (picks.includes(idx)) soundFX.safeTile(n);
      else soundFX.card();
      setCount(n);
      if (n >= 9) window.clearInterval(id);
    }, STEP);
    return () => window.clearInterval(id);
  }, [roundKey, traps, animate]); // eslint-disable-line react-hooks/exhaustive-deps

  const revealed = new Set(order.slice(0, count));
  const bonk = traps && picks.some((p) => traps.includes(p) && revealed.has(p));

  return (
    <div>
      <style>{CSS}</style>
      <div className="ml-hud">
        <span>
          Digging <b>{picks.length}</b> hole{picks.length === 1 ? '' : 's'}
        </span>
        <span>{traps ? 'Revealing…' : 'Tap holes to dig'}</span>
      </div>
      <div className={`ml-field ${bonk ? 'ml-bonk' : ''}`}>
        {Array.from({ length: 9 }, (_, i) => {
          const isPick = picks.includes(i);
          const isRev = revealed.has(i);
          const isTrap = Boolean(traps?.includes(i));
          return (
            <button key={i} type="button" disabled={disabled} aria-pressed={isPick} aria-label={`Hole ${i + 1}`} className={`ml-hole ${isPick && !isRev ? 'ml-pick' : ''} ${isRev && isTrap && isPick ? 'ml-boom' : ''}`} onClick={() => onToggle(i)}>
              {!isRev && <span className="ml-n">{i + 1}</span>}
              {isRev && isTrap && (
                <span className="ml-pop">
                  <Mole />
                </span>
              )}
              {isRev && !isTrap && isPick && <span className="ml-coin" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
