import { useEffect, useRef, useState } from 'react';
import { soundFX } from '../../../../lib/sound';
import { gTimeout, gInterval } from '../../../../lib/gameSpeed';

export interface SliceRound {
  key: number;
  results: boolean[];
  won: boolean;
}

const STEP = 420;
const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export function sliceDurationMs(cuts: number): number {
  return reduced() ? 0 : cuts * STEP + 900;
}

const CSS = `
.sl2-wrap{position:relative;padding:20px 14px 14px;border-radius:20px;background:radial-gradient(120% 100% at 50% 0%,#2b1d0d,#0b0805 75%);border:1px solid rgba(229,169,60,.28);box-shadow:inset 0 0 36px rgba(0,0,0,.75);overflow:hidden}
.sl2-wrap.sl2-lose{animation:sl2-shake .45s both}
.sl2-row{display:flex;flex-wrap:wrap;gap:14px 12px;justify-content:center}
.sl2-slot{position:relative;width:56px;height:56px}
.sl2-fruit{position:absolute;inset:6px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff3c2,#f0b93c 55%,#9a6410);border:2px solid #fff0b8;box-shadow:0 0 14px rgba(240,185,60,.6)}
.sl2-fruit.sl2-live{animation:sl2-toss .42s ease-out both}
.sl2-half{position:absolute;top:6px;width:22px;height:44px;background:radial-gradient(circle at 100% 30%,#fff3c2,#f0b93c 55%,#9a6410);border:2px solid #fff0b8}
.sl2-half.l{left:6px;border-radius:22px 0 0 22px;border-right:0;animation:sl2-l .5s ease-out both}
.sl2-half.r{right:6px;border-radius:0 22px 22px 0;border-left:0;animation:sl2-r .5s ease-out both}
.sl2-slash{position:absolute;left:-10px;right:-10px;top:50%;height:3px;background:linear-gradient(90deg,transparent,#fff,transparent);box-shadow:0 0 10px #fff;transform:rotate(-35deg);animation:sl2-slash .22s ease-out both;z-index:3}
.sl2-bomb{position:absolute;inset:6px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#555,#111);border:2px solid #ff8a5a;box-shadow:0 0 18px rgba(255,90,40,.9);animation:sl2-boom .45s cubic-bezier(.2,.9,.3,1.5) both;display:flex;align-items:center;justify-content:center;color:#ff7c6c;font:900 20px ui-monospace,monospace}
.sl2-juice{position:absolute;left:50%;top:50%;width:5px;height:5px;border-radius:50%;background:#ffd96a;animation:sl2-j .55s ease-out both;pointer-events:none}
.sl2-pending{position:absolute;inset:10px;border-radius:50%;border:2px dashed rgba(248,217,139,.35)}
@keyframes sl2-toss{0%{transform:translateY(24px) scale(.8)}100%{transform:none}}
@keyframes sl2-l{to{transform:translate(-14px,22px) rotate(-30deg);opacity:.15}}
@keyframes sl2-r{to{transform:translate(14px,22px) rotate(30deg);opacity:.15}}
@keyframes sl2-slash{from{transform:rotate(-35deg) scaleX(0);opacity:1}to{transform:rotate(-35deg) scaleX(1);opacity:0}}
@keyframes sl2-boom{0%{transform:scale(.7)}100%{transform:scale(1.15)}}
@keyframes sl2-j{from{transform:translate(0,0);opacity:1}to{transform:translate(var(--dx),var(--dy));opacity:0}}
@keyframes sl2-shake{10%,90%{transform:translate(-2px,0)}30%,70%{transform:translate(-6px,2px)}50%{transform:translate(6px,-2px)}}
@media (prefers-reduced-motion:reduce){.sl2-wrap.sl2-lose,.sl2-half,.sl2-slash,.sl2-bomb,.sl2-juice,.sl2-fruit.sl2-live{animation:none!important}}
`;

const JUICE = Array.from({ length: 6 }, (_, i) => {
  const a = (i / 6) * Math.PI * 2;
  return { dx: Math.round(Math.cos(a) * 26), dy: Math.round(Math.sin(a) * 26 + 6) };
});

/** Premium Slice: a blade cuts each target in turn — slice them all clean to win, any bomb ends it. Visual only. */
export function SliceStage({ round, cuts, difficulty }: { round: SliceRound | null; cuts: number; difficulty: string }) {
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
      if (ok) {
        soundFX.pegTick(10 + streak);
        soundFX.safeTile(streak);
      } else soundFX.explode();
      setCount(i);
      if (i >= n) {
        window.clearInterval(id);
        gTimeout(() => (round.won ? soundFX.cashOut() : undefined), 250);
      }
    }, STEP);
    return () => window.clearInterval(id);
  }, [round?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const n = round ? round.results.length : cuts;
  const done = Boolean(round) && count >= n;
  return (
    <div className={`sl2-wrap ${done && !round!.won ? 'sl2-lose' : ''}`} role="img" aria-label="Slice targets">
      <style>{CSS}</style>
      <div className="sl2-row">
        {Array.from({ length: n }, (_, i) => {
          const r = round?.results[i];
          const cut = round && i < count;
          return (
            <div key={i} className="sl2-slot">
              {!cut && (round && i === count ? <div className="sl2-fruit sl2-live" /> : <div className="sl2-fruit" style={{ opacity: round ? 0.5 : 1 }} />)}
              {cut && r && (
                <>
                  <span className="sl2-slash" />
                  <span className="sl2-half l" />
                  <span className="sl2-half r" />
                  {JUICE.map((j, k) => (
                    <span key={k} className="sl2-juice" style={{ ['--dx' as never]: `${j.dx}px`, ['--dy' as never]: `${j.dy}px` }} />
                  ))}
                </>
              )}
              {cut && !r && <div className="sl2-bomb">✕</div>}
              {!round && <span className="sl2-pending" />}
            </div>
          );
        })}
      </div>
      <div className="text-center mt-4 text-[11px] font-black tracking-[.18em] uppercase text-[#c9b88f]">
        {!round ? `${n} cuts · ${difficulty}` : !done ? 'Slicing…' : round.won ? 'All clean cuts — you win' : 'A bomb got you'}
      </div>
    </div>
  );
}
