import { useEffect, useRef, useState } from 'react';
import { soundFX } from '../../../../lib/sound';
import { gTimeout, gInterval } from '../../../../lib/gameSpeed';

export interface PumpRound {
  key: number;
  won: boolean;
  target: number;
  popAt: number;
  max: number;
}

const STEP_MS = 300;
const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Pumps the player actually watches: up to the target if safe, otherwise until it bursts. */
const pumpsShown = (r: { won: boolean; target: number; popAt: number }) => (r.won ? r.target : Math.min(r.target, r.popAt));

export function pumpDurationMs(r: { won: boolean; target: number; popAt: number }): number {
  return reduced() ? 0 : pumpsShown(r) * STEP_MS + 900;
}

const CSS = `
.pm-stage{position:relative;height:260px;border-radius:20px;overflow:hidden;background:radial-gradient(120% 90% at 50% 100%,#3a210e,#0f0b07 70%);border:1px solid rgba(229,169,60,.28);box-shadow:inset 0 0 40px rgba(0,0,0,.7);display:flex;align-items:flex-end;justify-content:center}
.pm-stage.pm-boom{animation:pm-shake .5s both}
.pm-balloon{transform-origin:50% 100%;transition:transform .22s cubic-bezier(.3,1.6,.5,1),filter .3s}
.pm-balloon.pm-bob{animation:pm-bob 1.6s ease-in-out infinite}
.pm-rod{transform-origin:50% 100%;animation:pm-press .3s ease-out}
.pm-piece{position:absolute;left:50%;width:10px;height:14px;border-radius:3px;animation:pm-piece 1s ease-out both;pointer-events:none}
.pm-flash{position:absolute;inset:0;background:#fff;animation:pm-flash .35s ease-out both;pointer-events:none}
.pm-seg{height:8px;flex:1;border-radius:3px;background:#1a1410;box-shadow:inset 0 1px 2px #000}
.pm-seg.on{background:linear-gradient(180deg,#ffd27a,#e5a93c)}
.pm-seg.hot{background:linear-gradient(180deg,#ff9b7a,#e5483a)}
.pm-seg.tgt{outline:2px solid #6ff0b4;outline-offset:1px}
@keyframes pm-shake{10%,90%{transform:translate(-2px,1px)}30%,70%{transform:translate(-7px,2px)}50%{transform:translate(7px,-2px)}}
@keyframes pm-bob{50%{transform:translateY(-8px)}}
@keyframes pm-press{0%{transform:scaleY(1)}40%{transform:scaleY(.55)}100%{transform:scaleY(1)}}
@keyframes pm-piece{from{transform:translate(0,0) rotate(0);opacity:1}to{transform:translate(var(--dx),var(--dy)) rotate(520deg);opacity:0}}
@keyframes pm-flash{from{opacity:.7}to{opacity:0}}
@media (prefers-reduced-motion:reduce){.pm-stage.pm-boom,.pm-balloon.pm-bob,.pm-rod,.pm-piece,.pm-flash{animation:none!important}.pm-balloon{transition:none!important}}
`;

const PIECES = Array.from({ length: 22 }, (_, i) => {
  const a = (i / 22) * Math.PI * 2;
  const r = 70 + (i % 5) * 22;
  return { dx: Math.round(Math.cos(a) * r), dy: Math.round(Math.sin(a) * r - 40), c: ['#f4c24d', '#e5483a', '#ff9b7a', '#fff0b8'][i % 4] };
});

/** Premium Pump: a hand pump inflates the balloon pump by pump; it bursts or you bank it. Visual only. */
export function PumpStage({ round, idleTarget }: { round: PumpRound | null; idleTarget: number }) {
  const [n, setN] = useState(0);
  const [phase, setPhase] = useState<'idle' | 'pump' | 'pop' | 'safe'>('idle');
  const lastKey = useRef(-1);

  useEffect(() => {
    if (!round) {
      setN(0);
      setPhase('idle');
      return;
    }
    if (lastKey.current === round.key) return;
    lastKey.current = round.key;
    const total = pumpsShown(round);
    const finish = () => {
      if (round.won) {
        setPhase('safe');
        soundFX.cashOut();
      } else {
        setPhase('pop');
        soundFX.pop();
      }
    };
    if (reduced()) {
      setN(total);
      finish();
      return;
    }
    setN(0);
    setPhase('pump');
    let i = 0;
    const id = gInterval(() => {
      i += 1;
      setN(i);
      soundFX.pumpTick(i, round.max);
      if (i >= total) {
        window.clearInterval(id);
        gTimeout(finish, 260);
      }
    }, STEP_MS);
    return () => window.clearInterval(id);
  }, [round?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const max = round?.max ?? Math.max(12, idleTarget + 4);
  const target = round?.target ?? idleTarget;
  const pressure = n / max;
  const scale = 0.55 + pressure * 1.25;
  const hue = Math.round(48 - pressure * 48); // gold -> red
  const popped = phase === 'pop';

  return (
    <div className={`pm-stage ${popped ? 'pm-boom' : ''}`} role="img" aria-label="Pump balloon">
      <style>{CSS}</style>
      <div className="absolute left-4 right-4 top-4 z-10">
        <div className="flex justify-between text-[10px] font-black tracking-widest text-[#c9b88f] mb-1.5">
          <span>PRESSURE {n}/{max}</span>
          <span className="text-[#6ff0b4]">TARGET {target}</span>
        </div>
        <div className="flex gap-[3px]">
          {Array.from({ length: max }, (_, i) => (
            <span key={i} className={`pm-seg ${i < n ? (i / max > 0.6 ? 'hot' : 'on') : ''} ${i + 1 === target ? 'tgt' : ''}`} />
          ))}
        </div>
      </div>

      {!popped && (
        <div className={`pm-balloon ${phase === 'safe' ? 'pm-bob' : ''}`} style={{ transform: `scale(${scale})`, marginBottom: 58, filter: phase === 'safe' ? 'drop-shadow(0 0 22px rgba(52,211,153,.9))' : `drop-shadow(0 0 ${6 + pressure * 18}px hsla(${hue},100%,55%,.7))` }}>
          <svg width="120" height="150" viewBox="0 0 120 150" aria-hidden="true">
            <defs>
              <radialGradient id="pm-g" cx="35%" cy="30%" r="80%">
                <stop offset="0" stopColor={phase === 'safe' ? '#eafff4' : `hsl(${hue},100%,85%)`} />
                <stop offset=".5" stopColor={phase === 'safe' ? '#34d399' : `hsl(${hue},95%,52%)`} />
                <stop offset="1" stopColor={phase === 'safe' ? '#0b6b3d' : `hsl(${hue},90%,28%)`} />
              </radialGradient>
            </defs>
            <path d="M60 4C28 4 8 30 8 62c0 34 28 62 52 76 24-14 52-42 52-76C112 30 92 4 60 4z" fill="url(#pm-g)" />
            <ellipse cx="38" cy="34" rx="12" ry="20" fill="#fff" opacity=".35" transform="rotate(-25 38 34)" />
            <path d="M52 138h16l-4 10H56z" fill={`hsl(${hue},90%,30%)`} />
          </svg>
        </div>
      )}

      {popped && (
        <>
          <div className="pm-flash" />
          {PIECES.map((p, i) => (
            <span key={i} className="pm-piece" style={{ bottom: 120, background: p.c, ['--dx' as never]: `${p.dx}px`, ['--dy' as never]: `${p.dy}px` }} />
          ))}
          <div className="absolute inset-x-0 top-1/2 text-center text-3xl font-black text-[#ff7c6c] drop-shadow">POP!</div>
        </>
      )}

      {/* hand pump */}
      <div className="absolute bottom-0 left-1/2 -translate-x-1/2 flex flex-col items-center">
        <div key={n} className="pm-rod w-3 h-7 rounded-t bg-gradient-to-b from-[#f4f0e8] to-[#9a8a6a]" />
        <div className="w-28 h-8 rounded-t-xl bg-gradient-to-b from-[#6a5030] to-[#2b1f11] border-t border-[#e5a93c]/50" />
      </div>
    </div>
  );
}
