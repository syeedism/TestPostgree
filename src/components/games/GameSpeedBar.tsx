import { useRef } from 'react';
import { Rocket, Zap } from 'lucide-react';
import { SPEEDS, setGameSpeed, useGameSpeed } from '../../lib/gameSpeed';

/** Game speed, from Slow to Lightning. Click or drag along the bar. */
export function GameSpeedBar() {
  const level = useGameSpeed();
  const bar = useRef<HTMLDivElement | null>(null);
  const pick = (clientX: number) => {
    const r = bar.current?.getBoundingClientRect();
    if (!r || r.width <= 0) return;
    setGameSpeed(Math.floor(Math.max(0, Math.min(0.999, (clientX - r.left) / r.width)) * SPEEDS.length));
  };
  const hot = level >= 3;
  return (
    <div className="flex items-center gap-3 rounded-xl border border-stone-200 bg-white px-3 py-2 dark:border-amber-500/[0.14] dark:bg-[#1A1815]">
      <span className="w-14 shrink-0 text-[11px] font-mono uppercase tracking-wider text-stone-500 dark:text-stone-400">Speed</span>
      <div
        ref={bar}
        role="slider"
        aria-label="Game speed"
        aria-valuemin={0}
        aria-valuemax={SPEEDS.length - 1}
        aria-valuenow={level}
        aria-valuetext={SPEEDS[level].label}
        tabIndex={0}
        onPointerDown={(e) => {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          pick(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.buttons) pick(e.clientX);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') setGameSpeed(level + 1);
          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') setGameSpeed(level - 1);
        }}
        className="flex h-6 flex-1 cursor-pointer touch-none gap-1.5"
      >
        {SPEEDS.map((s, i) => (
          <div
            key={s.label}
            className={`flex-1 rounded-md transition-colors ${
              i <= level
                ? level >= 4
                  ? 'bg-amber-500'
                  : level >= 3
                    ? 'bg-amber-400'
                    : 'bg-emerald-500'
                : 'bg-stone-300 dark:bg-stone-700'
            }`}
          />
        ))}
      </div>
      <span className={`flex w-24 shrink-0 items-center justify-end gap-1 text-xs font-bold ${hot ? 'text-amber-500' : 'text-stone-700 dark:text-stone-200'}`}>
        {level >= 4 ? <Zap className="h-3.5 w-3.5" /> : level >= 3 ? <Rocket className="h-3.5 w-3.5" /> : null}
        {SPEEDS[level].label}
      </span>
    </div>
  );
}
