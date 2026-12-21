import React from 'react';
import { MegawaysCell, SlotDefinition } from '../../../../games/studio/types';
import { SlotSymbolArt } from '../SlotSymbolArt';

interface MegawaysBoardProps {
  slot: SlotDefinition;
  heights: number[];
  columns: MegawaysCell[][];
  tracker: MegawaysCell[];
  waysCount: number;
  multiplier: number;
  spinningCols: boolean[];
  winMainKeys: Set<string>;
  winTrackerIndices: Set<number>;
  reactionBanner: string | null;
}

export const MegawaysBoard: React.FC<MegawaysBoardProps> = ({
  slot,
  heights,
  columns,
  tracker,
  waysCount,
  multiplier,
  spinningCols,
  winMainKeys,
  winTrackerIndices,
  reactionBanner,
}) => {
  return (
    <div className="w-full max-w-[680px] flex flex-col gap-2 relative" data-testid="board-megaways">
      {/* Top Megaways HUD Bar: Live Ways Counter + Horizontal Tracker + Reaction Multiplier */}
      <div className="grid grid-cols-12 gap-2 items-center">
        <div className="col-span-3 sm:col-span-2 rounded-xl border border-[#f2b824]/60 bg-[#1e140a] px-2 py-1.5 text-center shadow-lg">
          <div className="text-[9px] font-bold tracking-widest text-[#f2b824]/80">MEGAWAYS</div>
          <div
            data-testid="megaways-count"
            className="font-mono text-sm sm:text-base font-bold text-[#fef08a] tabular-nums leading-tight"
          >
            {waysCount.toLocaleString()}
          </div>
        </div>

        {/* 4-Slot Sliding Horizontal Top Tracker Reel above reels 2..5 */}
        <div className="col-span-6 sm:col-span-8 rounded-xl border-2 border-[#b47b2b] bg-[#160f0a] p-1 overflow-hidden shadow-inner">
          <div className="grid grid-cols-4 gap-1">
            {tracker.map((cell, i) => {
              const isWin = winTrackerIndices.has(i);
              const isSpinning = spinningCols[i + 1];
              return (
                <div
                  key={`${i}_${cell.id}`}
                  className={`h-11 sm:h-12 rounded-lg flex items-center justify-center p-1 border transition-colors ${
                    isWin
                      ? 'border-[#f2b824] bg-[#f2b824]/25 anim-win-glow'
                      : 'border-white/10 bg-[#211610]'
                  } ${isSpinning ? 'opacity-45 blur-[1px]' : 'anim-tracker-slide'}`}
                >
                  <div className="h-full aspect-square">
                    <SlotSymbolArt symbolId={cell.symbolId} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="col-span-3 sm:col-span-2 rounded-xl border border-[#c8372d]/80 bg-[#260e0b] px-2 py-1.5 text-center shadow-lg">
          <div className="text-[9px] font-bold tracking-widest text-[#fca5a5]">MULT</div>
          <div className="font-display text-lg sm:text-xl font-extrabold text-[#f2b824] leading-none tabular-nums">
            ×{multiplier}
          </div>
        </div>
      </div>

      {/* 6 Dynamic Variable-Height Reels */}
      <div
        className="rounded-2xl border-2 border-[#9b6423] bg-[#110c0a] p-1.5 sm:p-2 shadow-2xl relative overflow-hidden"
        style={{ boxShadow: `0 24px 60px -15px rgba(0,0,0,0.9), 0 0 38px -10px ${slot.theme.glowRgba}` }}
      >
        <div
          className="grid grid-cols-6 gap-1 sm:gap-1.5 h-[360px] sm:h-[430px] relative z-10 min-h-0"
          data-testid="slot-grid"
          data-slot-id={slot.id}
          data-cols="6"
          data-rows="dynamic"
        >
          {columns.map((col, c) => {
            const hCount = heights[c] ?? col.length;
            const isColSpinning = spinningCols[c];
            return (
              <div
                key={c}
                className="flex flex-col gap-1 h-full min-h-0 overflow-hidden relative"
              >
                {/* Live row count tag subtly baked at top edge */}
                <div className="absolute top-0.5 right-0.5 z-20 px-1 rounded bg-black/80 text-[9px] font-mono font-bold text-[#f2b824]/95 pointer-events-none leading-tight">
                  {hCount}
                </div>

                {col.map((cell, r) => {
                  const key = `${c},${r}`;
                  const isWin = winMainKeys.has(key);
                  return (
                    <div
                      key={cell.id}
                      className={`flex-1 min-h-0 overflow-hidden rounded-lg border flex items-center justify-center p-0.5 transition-all duration-200 ${
                        isWin
                          ? 'border-[#f2b824] bg-[#f2b824]/22 anim-win-glow z-10'
                          : 'border-white/8 bg-[#1a1310]'
                      } ${isColSpinning ? 'opacity-40 blur-[1.5px] anim-spin-blur' : 'anim-reel-drop'}`}
                      style={{
                        animationDelay: isColSpinning ? '0ms' : `${r * 22}ms`,
                      }}
                    >
                      <div className="w-full h-full max-w-[64px] max-h-[64px] flex items-center justify-center">
                        <SlotSymbolArt symbolId={cell.symbolId} />
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>

        {/* Reaction Flash Banner */}
        {reactionBanner && (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center z-20">
            <div className="px-4 py-1 rounded-lg bg-[#140e08]/95 border border-[#f2b824] font-display text-lg font-extrabold text-[#fef08a] tracking-wide anim-big-win">
              {reactionBanner}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
