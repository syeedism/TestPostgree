import React from 'react';
import { VAULT_JACKPOTS } from '../../../../games/studio/patterns';
import { SlotDefinition, VaultOrb, VaultRespinState } from '../../../../games/studio/types';
import { SlotSymbolArt } from '../SlotSymbolArt';

interface HoldAndWinBoardProps {
  slot: SlotDefinition;
  bet: number;
  baseSymbols: string[];
  orbs: (VaultOrb | null)[];
  holdState: VaultRespinState | null;
  spinningCells: boolean;
  banner: string | null;
}

function orbPalette(kind: VaultOrb['kind']) {
  switch (kind) {
    case 'mini':
      return { bg: 'radial-gradient(circle at 30% 30%, #7dd3fc, #0284c7)', border: '#bae6fd', text: '#052236' };
    case 'minor':
      return { bg: 'radial-gradient(circle at 30% 30%, #d9f99d, #65a30d)', border: '#ecfccb', text: '#162804' };
    case 'major':
      return { bg: 'radial-gradient(circle at 30% 30%, #f5d0fe, #c026d3)', border: '#fae8ff', text: '#2e0638' };
    case 'grand':
      return { bg: 'radial-gradient(circle at 30% 30%, #fef08a, #d97706)', border: '#fef9c3', text: '#261402' };
    case 'collector':
      return { bg: 'radial-gradient(circle at 30% 30%, #fda4af, #be123c)', border: '#ffe4e6', text: '#2e040f' };
    default:
      return { bg: 'radial-gradient(circle at 30% 30%, #fef08a, #ca8a04)', border: '#fef08a', text: '#211502' };
  }
}

export const HoldAndWinBoard: React.FC<HoldAndWinBoardProps> = ({
  slot,
  bet,
  baseSymbols,
  orbs,
  holdState,
  spinningCells,
  banner,
}) => {
  const activeOrbs = holdState ? holdState.grid : orbs;
  const collectorIdx = holdState?.collectorIndex ?? null;

  // Collector sweep beam coordinates (flat 5x3)
  const beamLines: { x1: number; y1: number; x2: number; y2: number; key: string }[] = [];
  if (collectorIdx !== null) {
    const cx = (collectorIdx % 5) * 20 + 10;
    const cy = Math.floor(collectorIdx / 5) * 33.33 + 16.66;
    activeOrbs.forEach((o, i) => {
      if (o && i !== collectorIdx) {
        beamLines.push({
          x1: (i % 5) * 20 + 10,
          y1: Math.floor(i / 5) * 33.33 + 16.66,
          x2: cx,
          y2: cy,
          key: `b_${i}`,
        });
      }
    });
  }

  return (
    <div className="w-full max-w-[650px] flex flex-col gap-3 relative" data-testid="board-holdnwin">
      {/* 4-Tier Fixed Jackpot Marquee Bar */}
      <div className="grid grid-cols-4 gap-2">
        {VAULT_JACKPOTS.map((jp) => (
          <div
            key={jp.id}
            className={`rounded-xl border-2 px-2 py-2 text-center bg-[#091812] ${
              jp.id === 'grand' ? 'anim-marquee-blink' : ''
            }`}
            style={{
              borderColor: jp.color,
              boxShadow: `inset 0 0 18px ${jp.color}22`,
            }}
          >
            <div className="font-display text-xs sm:text-sm font-extrabold tracking-wider" style={{ color: jp.color }}>
              {jp.label}
            </div>
            <div className="font-mono text-sm sm:text-base font-bold text-white tabular-nums leading-tight">
              ${(bet * jp.mult).toLocaleString(undefined, { maximumFractionDigits: 0 })}
            </div>
          </div>
        ))}
      </div>

      {/* Hold & Win 3-Respin Lock Gauge when Active */}
      {holdState && (
        <div className="flex items-center justify-between px-4 py-2 rounded-xl border border-[#f2b824]/70 bg-[#14221a]">
          <div className="flex items-center gap-2">
            <span className="font-display text-sm font-extrabold tracking-wider text-[#f2b824]">
              RESPINS
            </span>
            <div className="flex items-center gap-1.5">
              {[1, 2, 3].map((pip) => (
                <span
                  key={pip}
                  className={`h-4 w-4 rounded-full border-2 transition-all ${
                    pip <= holdState.spinsLeft
                      ? 'bg-[#10b981] border-[#d1fae5] scale-110'
                      : 'bg-black/40 border-white/15'
                  }`}
                />
              ))}
            </div>
          </div>
          <div className="font-mono text-sm sm:text-base font-bold text-[#fef08a] tabular-nums">
            LOCKED: ${holdState.totalLockedValue.toFixed(2)}
          </div>
        </div>
      )}

      {/* Metallic 5×3 Vault Window */}
      <div
        className="rounded-2xl border-[3px] border-[#b48723] bg-[#07120e] p-2.5 sm:p-3 relative overflow-hidden shadow-2xl"
        style={{ boxShadow: `0 24px 65px -15px rgba(0,0,0,0.9), 0 0 42px -12px ${slot.theme.glowRgba}` }}
      >
        {/* Sweeping emerald vault laser scanline VFX */}
        <div
          className="pointer-events-none absolute inset-x-0 h-16 bg-gradient-to-b from-transparent via-[#10b981]/20 to-transparent anim-laser-scan z-10"
          aria-hidden="true"
        />

        {/* Collector Beam SVG Overlay */}
        {beamLines.length > 0 && (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 w-full h-full z-20">
            {beamLines.map((ln) => (
              <line
                key={ln.key}
                x1={ln.x1}
                y1={ln.y1}
                x2={ln.x2}
                y2={ln.y2}
                stroke="#fb7185"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            ))}
          </svg>
        )}

        <div
          className="grid grid-cols-5 gap-2 relative z-10"
          data-testid="slot-grid"
          data-slot-id={slot.id}
          data-cols="5"
          data-rows="3"
        >
          {Array.from({ length: 15 }, (_, idx) => {
            const orb = activeOrbs[idx];
            const symId = baseSymbols[idx] ?? 'gv_10';
            const isEmptySpinning = spinningCells && !orb;

            return (
              <div
                key={idx}
                className={`aspect-[1.08/1] rounded-xl border flex items-center justify-center p-1.5 relative transition-all ${
                  orb
                    ? 'border-[#f2b824] bg-[#1a2216] shadow-inner'
                    : 'border-white/10 bg-[#0d1f18]'
                }`}
              >
                {orb ? (
                  <div
                    key={orb.id}
                    className={`w-[92%] h-[92%] rounded-full border-[3px] flex flex-col items-center justify-center shadow-lg ${
                      orb.isNew ? 'anim-orb-slam' : ''
                    }`}
                    style={{
                      background: orbPalette(orb.kind).bg,
                      borderColor: orbPalette(orb.kind).border,
                      color: orbPalette(orb.kind).text,
                    }}
                  >
                    <span className="font-display text-lg sm:text-2xl font-extrabold leading-none">
                      {orb.label}
                    </span>
                    {orb.kind !== 'cash' && orb.kind !== 'collector' && (
                      <span className="font-mono text-[9px] font-bold leading-tight mt-0.5">
                        {orb.betMult}×
                      </span>
                    )}
                  </div>
                ) : holdState ? (
                  <div
                    className={`w-full h-full rounded-lg border border-dashed border-white/10 flex items-center justify-center ${
                      isEmptySpinning ? 'bg-[#10b981]/20 animate-pulse' : 'bg-black/25'
                    }`}
                  >
                    <div className="w-3 h-3 rounded-full bg-white/12" />
                  </div>
                ) : (
                  <div className={`w-full h-full p-1 ${isEmptySpinning ? 'opacity-35 blur-[1.5px] anim-spin-blur' : 'anim-reel-drop'}`}>
                    <SlotSymbolArt symbolId={symId} />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {banner && (
          <div className="pointer-events-none absolute inset-x-0 bottom-2.5 flex justify-center z-30">
            <div className="px-4 py-1 rounded-lg bg-[#081711]/95 border border-[#10b981] font-display text-lg font-extrabold text-[#fef08a] anim-big-win">
              {banner}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
