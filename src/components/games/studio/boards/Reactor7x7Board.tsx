import React from 'react';
import { ReactorCell, ReactorModifierEvent, SlotDefinition } from '../../../../games/studio/types';
import { REACTOR_REQ } from '../../../../games/studio/patterns';
import { SlotSymbolArt } from '../SlotSymbolArt';

interface Reactor7x7BoardProps {
  slot: SlotDefinition;
  grid: ReactorCell[][];
  charge: number;
  isSpinning: boolean;
  winKeys: Set<string>;
  activeModifier: ReactorModifierEvent | null;
}

const STAGES = [
  { req: REACTOR_REQ[3], label: 'MEGA 2×2', color: '#facc15' },
  { req: REACTOR_REQ[2], label: 'WILDS', color: '#a3e635' },
  { req: REACTOR_REQ[1], label: 'CROSS', color: '#38bdf8' },
  { req: REACTOR_REQ[0], label: 'NOVA', color: '#fb923c' },
];

export const Reactor7x7Board: React.FC<Reactor7x7BoardProps> = ({
  slot,
  grid,
  charge,
  isSpinning,
  winKeys,
  activeModifier,
}) => {
  const fillPct = Math.min(100, (charge / REACTOR_REQ[3]) * 100);

  return (
    <div
      className="w-full max-w-[560px] flex items-stretch gap-2.5 sm:gap-3 relative"
      data-testid="board-reactor"
    >
      {/* Giant 7×7 Mega-Cluster Grid */}
      <div
        className="flex-1 min-w-0 rounded-2xl border-2 border-[#c2410c] bg-[#140c08] p-1.5 sm:p-2 relative overflow-hidden shadow-2xl"
        style={{ boxShadow: `0 24px 65px -15px rgba(0,0,0,0.9), 0 0 40px -12px ${slot.theme.glowRgba}` }}
      >
        <div
          className="grid grid-cols-7 gap-0.5 sm:gap-1 relative z-10"
          data-testid="slot-grid"
          data-slot-id={slot.id}
          data-cols="7"
          data-rows="7"
        >
          {Array.from({ length: 7 }, (_, r) =>
            Array.from({ length: 7 }, (_, c) => {
              const cell = grid[c]?.[r];
              const key = `${c},${r}`;
              const isWin = winKeys.has(key);
              const isModHit = activeModifier?.affectedKeys.includes(key);
              return (
                <div
                  key={key}
                  className={`aspect-square rounded-md flex items-center justify-center p-0.5 transition-all ${
                    isModHit
                      ? 'bg-[#a3e635]/40 ring-2 ring-[#fef08a] z-10'
                      : isWin
                        ? 'bg-[#fb923c]/35 ring-2 ring-[#fb923c] anim-win-glow z-10'
                        : (c + r) % 2 === 0
                          ? 'bg-[#1d120c]'
                          : 'bg-[#24160f]'
                  }`}
                >
                  {cell && (
                    <div
                      key={cell.id}
                      className={`w-full h-full ${
                        isSpinning ? 'opacity-35 blur-[1.2px] anim-spin-blur' : 'anim-reel-drop'
                      }`}
                    >
                      <SlotSymbolArt symbolId={cell.symbolId} />
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Modifier VFX Overlay: Nova Shockwave / Cross Zap Beams */}
        {activeModifier?.stage === 1 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-20">
            <div className="w-36 h-36 rounded-full border-4 border-[#fb923c] anim-nova-ring" />
          </div>
        )}
        {activeModifier?.stage === 2 && (
          <div className="pointer-events-none absolute inset-0 z-20">
            <div className="absolute top-1/2 -translate-y-1/2 left-0 right-0 h-5 bg-[#38bdf8]/65" />
            <div className="absolute left-1/2 -translate-x-1/2 top-0 bottom-0 w-5 bg-[#38bdf8]/65" />
          </div>
        )}
        {activeModifier && (
          <div className="pointer-events-none absolute bottom-2.5 inset-x-0 flex justify-center z-30">
            <div className="px-4 py-1 rounded-lg bg-[#160b06]/95 border border-[#a3e635] font-display text-lg font-extrabold text-[#fef08a] anim-big-win">
              {activeModifier.name.toUpperCase()}!
            </div>
          </div>
        )}
      </div>

      {/* Live 4-Stage Vertical Reactor Energy Pipe */}
      <div className="w-14 sm:w-[72px] shrink-0 rounded-2xl border-2 border-[#a3e635]/60 bg-[#0d120c] p-2 flex flex-col justify-between items-center shadow-xl">
        <div className="font-mono text-xs font-bold text-[#d9f99d] tabular-nums">
          {charge}/{REACTOR_REQ[3]}
        </div>

        <div className="relative flex-1 w-full my-2 rounded-xl bg-black/60 border border-white/10 overflow-hidden flex flex-col justify-between py-2">
          {/* Rising glowing plasma fluid */}
          <div
            className="absolute bottom-0 left-0 right-0 transition-all duration-500 ease-out"
            style={{
              height: `${fillPct}%`,
              background: 'linear-gradient(180deg, #facc15 0%, #a3e635 42%, #fb923c 100%)',
              opacity: 0.9,
            }}
          />
          {STAGES.map((st) => {
            const reached = charge >= st.req;
            return (
              <div
                key={st.req}
                className={`relative z-10 text-center font-display text-[10px] font-extrabold leading-tight px-0.5 ${
                  reached ? 'text-[#0a0f08]' : 'text-slate-400'
                }`}
              >
                {st.label}
              </div>
            );
          })}
        </div>

        <div className="font-display text-[10px] font-extrabold tracking-widest text-[#fb923c]">
          CORE
        </div>
      </div>
    </div>
  );
};
