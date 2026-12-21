import React from 'react';
import { HEX_COORDS, getHexNeighbors } from '../../../../games/studio/patterns';
import { HexCell, SlotDefinition } from '../../../../games/studio/types';
import { SlotSymbolArt } from '../SlotSymbolArt';

interface HexagonalBoardProps {
  slot: SlotDefinition;
  board: HexCell[];
  multiplier: number;
  isSpinning: boolean;
  winIndices: Set<number>;
  reactionBanner: string | null;
}

/** Axial flat-top hex positions scaled into a crisp 500x440 coordinate space */
function hexPixel(q: number, r: number): { x: number; y: number } {
  const size = 47;
  const x = 250 + size * 1.54 * q;
  const y = 225 + size * Math.sqrt(3) * (r + q / 2);
  return { x, y };
}

export const HexagonalBoard: React.FC<HexagonalBoardProps> = ({
  slot,
  board,
  multiplier,
  isSpinning,
  winIndices,
  reactionBanner,
}) => {
  // Compute glowing energy link lines connecting adjacent winning hex cells
  const winLinks: { x1: number; y1: number; x2: number; y2: number; key: string }[] = [];
  const seenPairs = new Set<string>();
  winIndices.forEach((idx) => {
    const a = HEX_COORDS[idx];
    const pa = hexPixel(a.q, a.r);
    for (const n of getHexNeighbors(idx)) {
      if (!winIndices.has(n)) continue;
      const pairKey = idx < n ? `${idx}-${n}` : `${n}-${idx}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);
      const b = HEX_COORDS[n];
      const pb = hexPixel(b.q, b.r);
      winLinks.push({ x1: pa.x, y1: pa.y, x2: pb.x, y2: pb.y, key: pairKey });
    }
  });

  return (
    <div
      className="w-full max-w-[540px] flex flex-col items-center relative"
      data-testid="board-hexagonal"
    >
      {/* Top Hive Core Multiplier Strip */}
      <div className="flex items-center gap-2 mb-2">
        {[1, 2, 4, 8, 16].map((step) => {
          const active = multiplier >= step;
          return (
            <div
              key={step}
              className={`h-7 px-3 hex-clip flex items-center justify-center font-display text-sm font-extrabold transition-all ${
                active
                  ? 'bg-[#38bdf8] text-[#051421] scale-105'
                  : 'bg-[#0e202d] text-slate-500'
              }`}
            >
              ×{step}
            </div>
          );
        })}
      </div>

      {/* True Interlocking 19-Hex Honeycomb Stage */}
      <div
        className="relative w-full aspect-[500/450] flex items-center justify-center"
        data-testid="slot-grid"
        data-slot-id={slot.id}
        data-cols="5"
        data-rows="hex-19"
      >
        {/* Rotating Orbital Plasma Halo behind Honeycomb */}
        <svg viewBox="0 0 500 450" className="absolute inset-0 w-full h-full pointer-events-none">
          <g className="hd-logo-spin-slow" style={{ transformOrigin: '250px 225px' }}>
            <circle cx="250" cy="225" r="204" fill="none" stroke="#38bdf8" strokeWidth="1.5" strokeDasharray="16 12" opacity="0.35" />
          </g>
          <g className="hd-logo-spin-rev" style={{ transformOrigin: '250px 225px' }}>
            <polygon
              points="250,12 436,118 436,332 250,438 64,332 64,118"
              fill="none"
              stroke="#f2b824"
              strokeWidth="2"
              opacity="0.28"
            />
          </g>
          {/* Glowing hex-neighbor winning links */}
          {winLinks.map((ln) => (
            <line
              key={ln.key}
              x1={ln.x1}
              y1={ln.y1}
              x2={ln.x2}
              y2={ln.y2}
              stroke="#fef08a"
              strokeWidth="7"
              strokeLinecap="round"
              opacity="0.85"
            />
          ))}
        </svg>

        {/* Positioned Interlocking Hex Tiles */}
        {HEX_COORDS.map((hex) => {
          const { x, y } = hexPixel(hex.q, hex.r);
          const cell = board[hex.index];
          const isWin = winIndices.has(hex.index);
          const leftPct = (x / 500) * 100;
          const topPct = (y / 450) * 100;

          return (
            <div
              key={hex.index}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-[18.4%] aspect-[1/0.88] flex items-center justify-center"
              style={{ left: `${leftPct}%`, top: `${topPct}%` }}
            >
              {/* Outer Glowing Bevel Border Hex */}
              <div
                className={`w-full h-full hex-clip flex items-center justify-center p-[3px] transition-all ${
                  isWin
                    ? 'bg-[#fef08a] z-20 anim-hex-win'
                    : hex.ring === 0
                      ? 'bg-[#f2b824]/85'
                      : 'bg-[#0284c7]/70'
                }`}
              >
                {/* Inner Dark Hex Cell */}
                <div
                  key={cell?.id ?? hex.index}
                  className={`w-full h-full hex-clip flex items-center justify-center p-2 sm:p-2.5 ${
                    isWin ? 'bg-[#0d3b56]' : 'bg-[#0c1d2b]'
                  } ${isSpinning ? 'opacity-35 scale-90 transition-all duration-200' : 'anim-hex-flip'}`}
                  style={{
                    animationDelay: isSpinning ? '0ms' : `${hex.ring * 65}ms`,
                  }}
                >
                  {cell && <SlotSymbolArt symbolId={cell.symbolId} />}
                </div>
              </div>
            </div>
          );
        })}

        {reactionBanner && (
          <div className="pointer-events-none absolute bottom-2 inset-x-0 flex justify-center z-30">
            <div className="px-4 py-1 rounded-lg bg-[#081622]/95 border border-[#38bdf8] font-display text-lg font-extrabold text-[#fef08a] anim-big-win">
              {reactionBanner}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
