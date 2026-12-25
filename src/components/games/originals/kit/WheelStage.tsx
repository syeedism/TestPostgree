import { useEffect, useRef } from 'react';
import { soundFX } from '../../../../lib/sound';
import type { WheelSegment } from '../../../../utils/payoutMath';
import { gTimeout, gRaf, gNow } from '../../../../lib/gameSpeed';

export const WHEEL_SPIN_MS = 4200;

interface Props {
  /** Absolute target rotation in degrees (monotonically increasing; the wheel spins to it). */
  angle: number;
  spinning: boolean;
  lastMult: number | null;
  segments: WheelSegment[];
  history: number[];
}

const TONE: Record<WheelSegment['tone'], [string, string]> = {
  crimson: ['#ff6a5c', '#a3211a'],
  orange: ['#ff9a4d', '#b8430a'],
  amber: ['#ffd96a', '#b8801a'],
  neutral: ['#8a7d6a', '#4a4236'],
  loss: ['#2c2620', '#15110d'],
};

const CSS = `
.wh-wrap{position:relative;width:min(100%,340px);aspect-ratio:1;margin:0 auto}
.wh-rotor{position:absolute;inset:0;will-change:transform}
.wh-light{animation:wh-chase .5s steps(2) infinite}
.wh-spin .wh-light:nth-child(odd){animation-delay:.25s}
.wh-idle .wh-light{animation:none;opacity:.7}
.wh-pointer{position:absolute;left:50%;top:-4px;width:28px;height:38px;margin-left:-14px;z-index:5;transform-origin:50% 8px;transition:transform .08s ease-out;filter:drop-shadow(0 3px 4px rgba(0,0,0,.7))}
.wh-glow{animation:wh-glow 1.2s ease-in-out infinite}
@keyframes wh-chase{0%{opacity:1}100%{opacity:.25}}
@keyframes wh-glow{50%{filter:drop-shadow(0 0 22px rgba(248,217,139,.95))}}
@media (prefers-reduced-motion:reduce){.wh-light,.wh-glow{animation:none!important}}
`;

/** Premium Wheel: a real segmented wheel with labelled multipliers, chasing rim lights and a flicking pointer. Visual only. */
export function WheelStage({ angle, spinning, lastMult, segments, history }: Props) {
  const rotorRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<HTMLDivElement>(null);
  const rot = useRef(0);
  const raf = useRef<number | null>(null);
  const n = segments.length;
  const slice = 360 / n;

  useEffect(() => {
    const el = rotorRef.current;
    if (!el) return;
    const from = rot.current;
    const to = angle;
    if (to === from) return;
    const reduced = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      rot.current = to;
      el.style.transform = `rotate(${to}deg)`;
      return;
    }
    const t0 = gNow();
    let lastSeg = -1;
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / WHEEL_SPIN_MS);
      const e = 1 - Math.pow(1 - p, 4);
      const r = from + (to - from) * e;
      rot.current = r;
      el.style.transform = `rotate(${r}deg)`;
      const under = Math.floor((((-r % 360) + 360) % 360) / slice);
      if (under !== lastSeg) {
        if (lastSeg !== -1) {
          soundFX.pegTick(under);
          const pt = pointerRef.current;
          if (pt) {
            pt.style.transform = 'rotate(-26deg)';
            gTimeout(() => {
              if (pt) pt.style.transform = 'rotate(0deg)';
            }, 60);
          }
        }
        lastSeg = under;
      }
      if (p < 1) raf.current = gRaf(step);
      else {
        rot.current = to;
        soundFX.plinkoLand(lastMult ?? 1);
      }
    };
    raf.current = gRaf(step);
    return () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
    };
  }, [angle]); // eslint-disable-line react-hooks/exhaustive-deps

  const R = 100;
  const polar = (deg: number, r: number) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return [R + Math.cos(a) * r, R + Math.sin(a) * r];
  };
  const labelSize = n >= 30 ? 6.5 : n >= 20 ? 8 : 10.5;
  const win = !spinning && lastMult !== null && lastMult >= 1;
  const loss = !spinning && lastMult === 0;

  return (
    <div className="space-y-3 w-full">
      <style>{CSS}</style>
      <div className={`wh-wrap ${spinning ? 'wh-spin' : 'wh-idle'} ${win ? 'wh-glow' : ''}`}>
        <div ref={pointerRef} className="wh-pointer">
          <svg viewBox="0 0 28 38" width="28" height="38" aria-hidden="true">
            <path d="M14 36L2 10a13 13 0 0124 0z" fill="#F8D98B" stroke="#8a5a10" strokeWidth="2" />
            <circle cx="14" cy="11" r="4" fill="#8a5a10" />
          </svg>
        </div>
        <div ref={rotorRef} className="wh-rotor" style={{ transform: `rotate(${rot.current}deg)` }}>
          <svg viewBox="0 0 200 200" className="w-full h-full" aria-label="Prize wheel">
            <defs>
              <radialGradient id="wh-rim" cx="50%" cy="50%" r="50%">
                <stop offset=".9" stopColor="#8a5a10" />
                <stop offset=".96" stopColor="#f8d98b" />
                <stop offset="1" stopColor="#5a3a08" />
              </radialGradient>
              {(['crimson', 'orange', 'amber', 'neutral', 'loss'] as const).map((t) => (
                <radialGradient key={t} id={`wh-${t}`} cx="50%" cy="50%" r="60%">
                  <stop offset=".25" stopColor={TONE[t][1]} />
                  <stop offset="1" stopColor={TONE[t][0]} />
                </radialGradient>
              ))}
            </defs>
            <circle cx="100" cy="100" r="99" fill="url(#wh-rim)" />
            {segments.map((seg, i) => {
              const a0 = i * slice;
              const a1 = (i + 1) * slice;
              const [x0, y0] = polar(a0, 88);
              const [x1, y1] = polar(a1, 88);
              const mid = a0 + slice / 2;
              const [lx, ly] = polar(mid, 66);
              const dark = seg.tone === 'amber' || seg.tone === 'neutral';
              const label = seg.multiplier === 0 ? '0' : seg.multiplier >= 100 ? `${Math.round(seg.multiplier)}` : `${seg.multiplier}x`;
              return (
                <g key={i}>
                  <path d={`M100 100L${x0} ${y0}A88 88 0 0 1 ${x1} ${y1}Z`} fill={`url(#wh-${seg.tone})`} stroke="#0e0b07" strokeWidth=".8" />
                  <text
                    x={lx}
                    y={ly}
                    transform={`rotate(${mid} ${lx} ${ly})`}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={labelSize}
                    fontWeight="800"
                    fontFamily="ui-monospace,monospace"
                    fill={dark ? '#1a1206' : seg.tone === 'loss' ? '#6a5d4a' : '#fff'}
                  >
                    {label}
                  </text>
                </g>
              );
            })}
            {Array.from({ length: 24 }, (_, i) => {
              const [x, y] = polar((i / 24) * 360, 94);
              return <circle key={i} className="wh-light" cx={x} cy={y} r="2.2" fill="#fff4c4" />;
            })}
            <circle cx="100" cy="100" r="20" fill="#1a1206" stroke="#f8d98b" strokeWidth="2.5" />
            <circle cx="100" cy="100" r="15" fill="url(#wh-amber)" />
          </svg>
        </div>
      </div>

      <div className="text-center min-h-[48px]">
        <div
          key={spinning ? 'spin' : String(lastMult)}
          className={`font-mono text-4xl font-black ${!spinning && lastMult !== null ? 'hd-pop-in' : ''}`}
          style={{ color: spinning ? '#c9b88f' : loss ? '#ff7c6c' : lastMult === null ? '#EEF0FA' : '#F8D98B', textShadow: '0 0 18px currentColor' }}
        >
          {spinning ? 'Spinning…' : lastMult === null ? 'Ready' : `${lastMult}x`}
        </div>
      </div>

      {history.length > 0 && (
        <div className="flex flex-wrap justify-center gap-2 text-xs font-mono">
          {history.map((m, i) => (
            <span
              key={`${i}-${m}`}
              className={`px-2.5 py-1 rounded-md border ${i === 0 ? 'hd-pop-in font-bold' : ''}`}
              style={{
                backgroundColor: m >= 1 ? 'rgba(244,180,26,0.14)' : 'rgba(21,20,18,0.7)',
                borderColor: m >= 1 ? 'rgba(244,180,26,0.45)' : 'rgba(255,255,255,0.1)',
                color: m >= 1 ? '#F8D98B' : '#8a7d6a',
              }}
            >
              {m}x
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
