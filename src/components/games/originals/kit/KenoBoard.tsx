import { useEffect, useRef, useState } from 'react';
import { soundFX } from '../../../../lib/sound';
import { gInterval } from '../../../../lib/gameSpeed';

export const KENO_STEP_MS = 120;
/** Time the draw animation takes, so the parent can hold the balance update until it ends. */
export function kenoDurationMs(drawnCount: number): number {
  const reduced = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return reduced ? 0 : drawnCount * KENO_STEP_MS + 600;
}

const CSS = `
.kn-board{display:grid;grid-template-columns:repeat(10,1fr);gap:6px;max-width:520px;margin:0 auto;padding:12px;border-radius:20px;background:linear-gradient(160deg,#2a1f12,#120d08);border:1px solid rgba(229,169,60,.28);box-shadow:inset 0 0 30px rgba(0,0,0,.7),0 10px 30px rgba(0,0,0,.4)}
.kn-cell{position:relative;aspect-ratio:1;border-radius:50%;border:1px solid rgba(248,217,139,.3);padding:0;cursor:pointer;font:800 clamp(10px,2.4vw,14px)/1 ui-monospace,monospace;color:#d9c79a;
 background:radial-gradient(circle at 35% 28%,#5a4326,#2b1f11 60%,#17100a);box-shadow:0 3px 0 #0c0805,0 4px 8px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,236,180,.3);transition:transform .12s,box-shadow .12s,filter .15s}
.kn-cell:not(:disabled):hover{transform:translateY(-2px);filter:brightness(1.2)}
.kn-cell:disabled{cursor:default}
.kn-pick{color:#1a1206;background:radial-gradient(circle at 35% 28%,#fff3c2,#f0b93c 55%,#9a6410);border-color:#fff0b8;box-shadow:0 0 14px rgba(240,185,60,.7),0 3px 0 #5a3a08,inset 0 1px 0 #fff}
.kn-drawn{animation:kn-drop .45s cubic-bezier(.2,.9,.3,1.3) both;color:#ffe9c0;background:radial-gradient(circle at 35% 28%,#c8651c,#7a3a0c 60%,#3a1a06);border-color:#ffb86b;box-shadow:0 0 12px rgba(255,150,60,.55),inset 0 1px 0 rgba(255,220,170,.6)}
.kn-hit{animation:kn-hit .6s cubic-bezier(.2,.9,.3,1.4) both;color:#04281a;background:radial-gradient(circle at 35% 28%,#eafff4,#4be39a 55%,#0b6b3d);border-color:#c6ffe3;box-shadow:0 0 22px rgba(52,211,153,.9),inset 0 1px 0 #fff;z-index:2}
.kn-miss{color:#ff9b8c;border-color:rgba(255,120,100,.6);box-shadow:0 0 10px rgba(255,90,70,.35),0 3px 0 #0c0805}
.kn-spark{position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px;border-radius:50%;background:#c6ffe3;box-shadow:0 0 6px #4be39a;animation:kn-spark .6s ease-out both;pointer-events:none}
.kn-hud{display:flex;justify-content:space-between;max-width:520px;margin:0 auto 8px;font:700 11px/1 ui-monospace,monospace;color:#c9b88f;letter-spacing:.06em;text-transform:uppercase}
.kn-hud b{color:#F8D98B}
@keyframes kn-drop{0%{transform:translateY(-26px) scale(.5);opacity:0}60%{transform:translateY(3px) scale(1.1);opacity:1}100%{transform:none;opacity:1}}
@keyframes kn-hit{0%{transform:scale(.6)}50%{transform:scale(1.35)}100%{transform:scale(1)}}
@keyframes kn-spark{from{transform:translate(0,0);opacity:1}to{transform:translate(var(--dx),var(--dy));opacity:0}}
@media (prefers-reduced-motion:reduce){.kn-drawn,.kn-hit,.kn-spark{animation:none!important}}
`;

const SPARKS = Array.from({ length: 6 }, (_, i) => {
  const a = (i / 6) * Math.PI * 2;
  return { dx: Math.round(Math.cos(a) * 22), dy: Math.round(Math.sin(a) * 22) };
});

interface Props {
  picks: number[];
  limit: number;
  /** Numbers drawn by the server (null while picking). */
  drawn: number[] | null;
  /** True while the draw should play out ball by ball. */
  animate: boolean;
  /** Changes every round to restart the draw. */
  roundKey: number;
  disabled: boolean;
  onToggle: (n: number) => void;
}

/** Premium Keno board: pick numbers, then watch the balls drop one by one. Visual only. */
export function KenoBoard({ picks, limit, drawn, animate, roundKey, disabled, onToggle }: Props) {
  const total = drawn?.length ?? 0;
  const [count, setCount] = useState(animate ? 0 : total);
  const keyRef = useRef(-1);

  useEffect(() => {
    if (!drawn) {
      setCount(0);
      return;
    }
    if (!animate || KENO_STEP_MS * total === 0 || kenoDurationMs(total) === 0) {
      setCount(total);
      return;
    }
    if (keyRef.current === roundKey) return;
    keyRef.current = roundKey;
    setCount(0);
    let n = 0;
    let hits = 0;
    const id = gInterval(() => {
      const num = drawn[n];
      n += 1;
      if (picks.includes(num)) {
        hits += 1;
        soundFX.safeTile(hits);
      } else soundFX.card();
      setCount(n);
      if (n >= drawn.length) window.clearInterval(id);
    }, KENO_STEP_MS);
    return () => window.clearInterval(id);
  }, [roundKey, drawn, animate]); // eslint-disable-line react-hooks/exhaustive-deps

  const shownDrawn = new Set((drawn ?? []).slice(0, count));
  const hits = picks.filter((p) => shownDrawn.has(p)).length;
  const picking = !drawn;

  return (
    <div>
      <style>{CSS}</style>
      <div className="kn-hud">
        <span>
          Picks <b>{picks.length}</b> / {limit}
        </span>
        <span>
          {picking ? 'Choose your numbers' : (
            <>
              Hits <b>{hits}</b> · Drawn <b>{shownDrawn.size}</b>/{total}
            </>
          )}
        </span>
      </div>
      <div className="kn-board" aria-label="Keno board">
        {Array.from({ length: 40 }, (_, i) => i + 1).map((n) => {
          const isPick = picks.includes(n);
          const isDrawn = shownDrawn.has(n);
          let cls = 'kn-cell';
          if (isDrawn && isPick) cls += ' kn-hit';
          else if (isDrawn) cls += ' kn-drawn';
          else if (isPick && drawn) cls += ' kn-pick kn-miss';
          else if (isPick) cls += ' kn-pick';
          return (
            <button key={n} type="button" className={cls} disabled={disabled} aria-pressed={isPick} onClick={() => onToggle(n)}>
              {n}
              {isDrawn && isPick && SPARKS.map((s, k) => <span key={k} className="kn-spark" style={{ ['--dx' as never]: `${s.dx}px`, ['--dy' as never]: `${s.dy}px` }} />)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
