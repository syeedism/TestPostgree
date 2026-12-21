import React from 'react';
import { DRUM_MULTIPLIERS } from '../../../../games/studio/patterns';
import { DrumWinLine, SlotDefinition } from '../../../../games/studio/types';
import { SlotSymbolArt } from '../SlotSymbolArt';

interface ArcadeDrumBoardProps {
  slot: SlotDefinition;
  grid: string[][]; // 3x3
  drumMultiplier: number;
  drumSpinning: boolean;
  spinningCols: boolean[];
  winLines: DrumWinLine[];
  nudged: boolean;
}

export const ArcadeDrumBoard: React.FC<ArcadeDrumBoardProps> = ({
  slot,
  grid,
  drumMultiplier,
  drumSpinning,
  spinningCols,
  winLines,
  nudged,
}) => {
  const winCoordSet = new Set<string>();
  winLines.forEach((l) => l.coords.forEach(([c, r]) => winCoordSet.add(`${c},${r}`)));

  const multIdx = Math.max(0, DRUM_MULTIPLIERS.indexOf(drumMultiplier));
  const prevMult = DRUM_MULTIPLIERS[(multIdx - 1 + DRUM_MULTIPLIERS.length) % DRUM_MULTIPLIERS.length];
  const nextMult = DRUM_MULTIPLIERS[(multIdx + 1) % DRUM_MULTIPLIERS.length];

  return (
    <div
      className="w-full max-w-[560px] flex items-stretch gap-3 sm:gap-4 relative"
      data-testid="board-drum"
    >
      {/* Left: Chunky Retro 3×3 Stepper Reels */}
      <div
        className="flex-1 min-w-0 rounded-2xl border-[3px] border-[#a21caf] bg-[#130a1e] p-2.5 sm:p-3 relative overflow-hidden shadow-2xl"
        style={{ boxShadow: `0 24px 65px -15px rgba(0,0,0,0.9), 0 0 42px -12px ${slot.theme.glowRgba}` }}
      >
        {/* Neon Win-Line Beams */}
        {winLines.length > 0 && (
          <svg viewBox="0 0 300 300" className="pointer-events-none absolute inset-3 z-20" preserveAspectRatio="none">
            {winLines.map((wl) => {
              const p0 = wl.coords[0];
              const p2 = wl.coords[2];
              return (
                <line
                  key={wl.lineIndex}
                  x1={p0[0] * 100 + 50}
                  y1={p0[1] * 100 + 50}
                  x2={p2[0] * 100 + 50}
                  y2={p2[1] * 100 + 50}
                  stroke="#fef08a"
                  strokeWidth="9"
                  strokeLinecap="round"
                  opacity="0.78"
                />
              );
            })}
          </svg>
        )}

        <div
          className="grid grid-cols-3 gap-2 sm:gap-2.5 relative z-10"
          data-testid="slot-grid"
          data-slot-id={slot.id}
          data-cols="3"
          data-rows="3"
        >
          {[0, 1, 2].map((c) => (
            <div key={c} className="flex flex-col gap-2 sm:gap-2.5">
              {[0, 1, 2].map((r) => {
                const symId = grid[c]?.[r] ?? 'nc_10';
                const isWin = winCoordSet.has(`${c},${r}`);
                const isColSpin = spinningCols[c];
                return (
                  <div
                    key={r}
                    className={`aspect-square rounded-xl border-2 flex items-center justify-center p-2.5 sm:p-3 transition-all ${
                      isWin
                        ? 'border-[#fef08a] bg-[#4a044e] anim-win-glow z-10'
                        : 'border-white/10 bg-[#1c0f2b]'
                    }`}
                  >
                    <div
                      className={`w-full h-full ${
                        isColSpin ? 'opacity-35 blur-[2px] anim-spin-blur' : 'anim-drum-clunk'
                      }`}
                    >
                      <SlotSymbolArt symbolId={symId} />
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Right: Tall 4th Vertical Multiplier Wheel Drum */}
      <div
        className="w-[104px] sm:w-[132px] shrink-0 rounded-2xl border-[3px] border-[#2dd4bf] bg-[#0a1d1c] p-2 flex flex-col items-center justify-between relative overflow-hidden shadow-2xl"
        style={{ boxShadow: '0 0 36px -8px rgba(45,212,191,0.45)' }}
      >
        <div className="font-display text-xs font-extrabold tracking-widest text-[#2dd4bf]">
          MULT DRUM
        </div>

        <div className="flex-1 w-full flex flex-col items-center justify-center gap-3 relative my-2">
          {/* Upper Drum Preview */}
          <div className={`font-display text-2xl sm:text-3xl font-extrabold text-slate-500/70 tabular-nums ${drumSpinning ? 'blur-[2px] anim-spin-blur' : ''}`}>
            ×{drumSpinning ? 25 : prevMult}
          </div>

          {/* Locked Active Multiplier Window */}
          <div
            data-testid="drum-multiplier"
            className={`w-full py-4 rounded-xl border-2 flex flex-col items-center justify-center relative ${
              drumSpinning
                ? 'border-[#2dd4bf] bg-[#113130] opacity-75'
                : drumMultiplier >= 10
                  ? 'border-[#fef08a] bg-[#a21caf] anim-big-win'
                  : 'border-[#e879f9] bg-[#4a044e]'
            }`}
          >
            <div className="font-display text-4xl sm:text-5xl font-extrabold text-[#fef08a] leading-none tabular-nums">
              {drumSpinning ? '×?' : `×${drumMultiplier}`}
            </div>
            {nudged && !drumSpinning && (
              <div className="text-[9px] font-bold tracking-widest text-[#2dd4bf] mt-1">
                NUDGED!
              </div>
            )}
          </div>

          {/* Lower Drum Preview */}
          <div className={`font-display text-2xl sm:text-3xl font-extrabold text-slate-500/70 tabular-nums ${drumSpinning ? 'blur-[2px] anim-spin-blur' : ''}`}>
            ×{drumSpinning ? 50 : nextMult}
          </div>
        </div>

        <div className="font-display text-[10px] font-extrabold tracking-widest text-[#e879f9]">
          MAX ×100
        </div>
      </div>
    </div>
  );
};
