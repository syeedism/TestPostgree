import { useEffect, useRef, useState } from 'react';
import { soundFX } from '../../../../lib/sound';
import { DARTS_RINGS } from '../../../../utils/extendedGameEngines';
import { gTimeout } from '../../../../lib/gameSpeed';

export interface DartRound {
  key: number;
  radius: number;
  angleDeg: number;
  ring: number;
  rings: { maxR: number; multiplier: number }[];
  multiplier: number;
}

const FLIGHT_MS = 700;
const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export function dartsDurationMs(): number {
  return reduced() ? 0 : FLIGHT_MS + 650;
}

const CSS = `
.dt-wrap{position:relative;width:min(100%,320px);aspect-ratio:1;margin:0 auto}
.dt-board{width:100%;height:100%;display:block;filter:drop-shadow(0 12px 18px rgba(0,0,0,.6))}
.dt-dart{position:absolute;width:56px;height:56px;margin:-28px 0 0 -28px;z-index:4;pointer-events:none}
.dt-dart.dt-fly{animation:dt-fly ${FLIGHT_MS}ms cubic-bezier(.25,.7,.3,1) both}
.dt-dart.dt-stuck{animation:dt-wobble .6s ease-out both}
.dt-ring-flash{position:absolute;border-radius:50%;border:3px solid #F8D98B;pointer-events:none;animation:dt-flash .6s ease-out both}
.dt-spark{position:absolute;width:5px;height:5px;border-radius:50%;background:#ffe08a;box-shadow:0 0 8px #f4c24d;animation:dt-spark .7s ease-out both;pointer-events:none}
@keyframes dt-fly{0%{transform:translate(0,190%) scale(3.2) rotate(-16deg);opacity:0}15%{opacity:1}100%{transform:translate(0,0) scale(1) rotate(0)}}
@keyframes dt-wobble{0%{transform:rotate(0)}20%{transform:rotate(-9deg)}45%{transform:rotate(6deg)}70%{transform:rotate(-3deg)}100%{transform:rotate(0)}}
@keyframes dt-flash{from{transform:scale(.4);opacity:1}to{transform:scale(1.6);opacity:0}}
@keyframes dt-spark{from{transform:translate(0,0);opacity:1}to{transform:translate(var(--dx),var(--dy));opacity:0}}
@media (prefers-reduced-motion:reduce){.dt-dart.dt-fly,.dt-dart.dt-stuck,.dt-ring-flash,.dt-spark{animation:none!important}}
`;

const COLORS = ['#c0392b', '#1d1712', '#d9a63a', '#1d1712', '#c0392b', '#d9a63a', '#1d1712'];
const SPARKS = Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2;
  return { dx: Math.round(Math.cos(a) * 38), dy: Math.round(Math.sin(a) * 38) };
});

function Dart() {
  return (
    <svg viewBox="0 0 56 56" width="56" height="56" aria-hidden="true">
      <g transform="translate(28 28)">
        <path d="M-1.5 0l0 -18 1.5 -4 1.5 4 0 18z" fill="#d8d2c4" stroke="#7a7466" strokeWidth=".6" />
        <path d="M0 -20l-9 -10 5 0 4 6 4 -6 5 0z" fill="#e5483a" stroke="#7a1d14" strokeWidth=".6" transform="translate(0 28) rotate(180) translate(0 -2)" />
        <rect x="-3" y="-34" width="6" height="14" rx="2" fill="#1d1712" stroke="#d9a63a" strokeWidth=".8" transform="translate(0 32)" />
        <circle r="2.2" fill="#fff" opacity=".9" />
      </g>
    </svg>
  );
}

/** Premium Darts: a ringed board, the dart flies in from the viewer, thuds and wobbles where the server says. Visual only. */
export function DartBoard({ round, difficulty }: { round: DartRound | null; difficulty: string }) {
  const [phase, setPhase] = useState<'idle' | 'fly' | 'stuck'>('idle');
  const lastKey = useRef(-1);

  useEffect(() => {
    if (!round) {
      setPhase('idle');
      return;
    }
    if (lastKey.current === round.key) return;
    lastKey.current = round.key;
    if (reduced()) {
      setPhase('stuck');
      return;
    }
    setPhase('fly');
    soundFX.launch();
    const id = gTimeout(() => {
      setPhase('stuck');
      soundFX.pegTick(9);
      soundFX.plinkoLand(round.multiplier);
    }, FLIGHT_MS);
    return () => window.clearTimeout(id);
  }, [round?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const idleRings = ((DARTS_RINGS as unknown as Record<string, { maxR: number }[]>)[difficulty] ?? DARTS_RINGS.medium) as { maxR: number }[];
  const rings: { maxR: number; multiplier?: number }[] = round?.rings ?? idleRings;
  const hit = round && phase === 'stuck' ? round.ring : -1;
  const a = round ? (round.angleDeg * Math.PI) / 180 : 0;
  const px = round ? 50 + Math.cos(a) * round.radius * 50 * 0.92 : 50;
  const py = round ? 50 + Math.sin(a) * round.radius * 50 * 0.92 : 50;

  return (
    <div className="space-y-2">
      <style>{CSS}</style>
      <div className="dt-wrap">
        <svg viewBox="-110 -110 220 220" className="dt-board" role="img" aria-label="Dart board">
          <circle r="108" fill="#2b1d0d" stroke="#d9a63a" strokeWidth="2" />
          {[...rings].map((ring, i) => ({ ring, i })).reverse().map(({ ring, i }) => (
            <circle
              key={i}
              r={ring.maxR * 100}
              fill={COLORS[i % COLORS.length]}
              stroke={hit === i ? '#fff7d0' : 'rgba(255,240,190,.45)'}
              strokeWidth={hit === i ? 3 : 1.2}
              opacity={hit >= 0 && hit !== i ? 0.55 : 1}
            />
          ))}
          {rings.map((ring, i) => {
            if (ring.multiplier == null) return null;
            const inner = i === 0 ? 0 : rings[i - 1].maxR * 100;
            const mid = (inner + ring.maxR * 100) / 2;
            return (
              <text key={i} x={0} y={-mid} textAnchor="middle" dominantBaseline="middle" fontSize={i === 0 ? 9 : 8} fontWeight="800" fontFamily="ui-monospace,monospace" fill={COLORS[i % COLORS.length] === '#d9a63a' ? '#1a1206' : '#fff6dc'}>
                {ring.multiplier}x
              </text>
            );
          })}
          <circle r="3" fill="#fff" opacity=".6" />
        </svg>
        {round && phase !== 'idle' && (
          <div className={`dt-dart ${phase === 'fly' ? 'dt-fly' : 'dt-stuck'}`} style={{ left: `${px}%`, top: `${py}%` }}>
            <Dart />
          </div>
        )}
        {round && phase === 'stuck' && (
          <>
            <div className="dt-ring-flash" style={{ left: `calc(${px}% - 26px)`, top: `calc(${py}% - 26px)`, width: 52, height: 52 }} />
            {round.multiplier >= 1 && SPARKS.map((s, i) => <span key={i} className="dt-spark" style={{ left: `${px}%`, top: `${py}%`, ['--dx' as never]: `${s.dx}px`, ['--dy' as never]: `${s.dy}px` }} />)}
          </>
        )}
      </div>
      <div className="text-center text-[11px] font-black tracking-[.18em] uppercase text-[#c9b88f]">
        {!round ? 'Throw to hit a ring' : phase === 'fly' ? 'Throwing…' : round.ring === 0 ? `Bullseye! ${round.multiplier}x` : `Ring ${round.ring + 1} · ${round.multiplier}x`}
      </div>
    </div>
  );
}
