import React from 'react';

interface TransformerGoldenBallProps {
  /** Current dramatic stage: charging armor plates -> morphing reveal -> locked result */
  phase: 'charging' | 'reveal' | 'hit' | 'miss';
  ballNumber: number;
  multiplier: number;
  payout: number;
}

/**
 * Mechanical Transformer-style Golden Ball sequence echoing HourDrop Studio's
 * armored hexagon crest: splitting steel/crimson/orange armor plates, spinning
 * dual gyro rings, lightning arc rays, and molten-gold core reveal.
 */
export const TransformerGoldenBall: React.FC<TransformerGoldenBallProps> = ({
  phase,
  ballNumber,
  multiplier,
  payout,
}) => {
  const isHit = phase === 'hit';
  const isMiss = phase === 'miss';
  const accent = isMiss ? '#ef4444' : '#f2b824';
  const glow = isMiss ? 'rgba(239,68,68,0.55)' : 'rgba(242,184,36,0.72)';

  return (
    <div
      className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center overflow-hidden rounded-2xl"
      data-testid="transformer-golden-overlay"
      aria-live="polite"
    >
      {/* Dimmed energy backdrop */}
      <div
        className="absolute inset-0 transition-opacity duration-300"
        style={{
          background: isMiss
            ? 'radial-gradient(circle at center, rgba(127,29,29,0.55) 0%, rgba(10,8,12,0.78) 72%)'
            : 'radial-gradient(circle at center, rgba(180,120,10,0.45) 0%, rgba(8,10,16,0.78) 72%)',
        }}
      />

      {/* Vertical energy beam strike */}
      <div
        className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-24 anim-tf-beam"
        style={{
          background: `linear-gradient(180deg, transparent 0%, ${accent}cc 45%, #38bdf8cc 60%, transparent 100%)`,
        }}
      />

      {/* Expanding shockwave rings */}
      <div
        className="absolute w-32 h-32 rounded-full border-4 anim-tf-ring"
        style={{ borderColor: accent }}
      />
      <div
        className="absolute w-24 h-24 rounded-full border-2 border-[#38bdf8] anim-tf-ring"
        style={{ animationDelay: '0.14s' }}
      />

      {/* Mechanical Transformer Core Assembly */}
      <div className="relative flex flex-col items-center justify-center">
        <div className="relative w-44 h-44 sm:w-52 sm:h-52 flex items-center justify-center">
          {/* Spinning Outer Gyro Rings */}
          <svg
            viewBox="0 0 200 200"
            className="absolute inset-0 w-full h-full hd-logo-spin-slow"
            aria-hidden="true"
          >
            <circle
              cx="100"
              cy="100"
              r="90"
              fill="none"
              stroke={isMiss ? '#f87171' : '#38bdf8'}
              strokeWidth="3"
              strokeDasharray="24 12 8 12"
              opacity="0.85"
            />
            {/* Lightning arc bolts */}
            <path d="M100 8 L106 24 L96 28 L104 42" fill="none" stroke="#fef08a" strokeWidth="2.5" opacity="0.9" />
            <path d="M100 192 L94 176 L104 172 L96 158" fill="none" stroke="#fef08a" strokeWidth="2.5" opacity="0.9" />
            <path d="M8 100 L24 94 L28 104 L42 96" fill="none" stroke="#38bdf8" strokeWidth="2.5" opacity="0.9" />
            <path d="M192 100 L176 106 L172 96 L158 104" fill="none" stroke="#38bdf8" strokeWidth="2.5" opacity="0.9" />
          </svg>

          <svg
            viewBox="0 0 200 200"
            className="absolute inset-3 w-[calc(100%-24px)] h-[calc(100%-24px)] hd-logo-spin-rev"
            aria-hidden="true"
          >
            <polygon
              points="100,14 176,57 176,143 100,186 24,143 24,57"
              fill="none"
              stroke={accent}
              strokeWidth="3.5"
              strokeDasharray="18 10"
              opacity="0.9"
            />
          </svg>

          {/* 4 Splitting Armored Plates (Crimson Left, Orange Right, Gold Top/Bottom) */}
          <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
            <svg viewBox="0 0 200 200" className="w-full h-full overflow-visible">
              {/* Left Crimson Armor Wing */}
              <path
                d="M100 100 L38 56 L22 100 L38 144 Z"
                fill="#b91c1c"
                stroke="#fca5a5"
                strokeWidth="2"
                className="anim-tf-left"
              />
              {/* Right Orange Armor Wing */}
              <path
                d="M100 100 L162 56 L178 100 L162 144 Z"
                fill="#c2410c"
                stroke="#fdba74"
                strokeWidth="2"
                className="anim-tf-right"
              />
              {/* Top Gold Shield */}
              <path
                d="M52 54 L100 20 L148 54 L126 76 L74 76 Z"
                fill="#d97706"
                stroke="#fef08a"
                strokeWidth="2"
                className="anim-tf-top"
              />
              {/* Bottom Gold Shield */}
              <path
                d="M52 146 L100 180 L148 146 L126 124 L74 124 Z"
                fill="#b45309"
                stroke="#fef08a"
                strokeWidth="2"
                className="anim-tf-bottom"
              />
            </svg>
          </div>

          {/* Morphing Molten-Gold Ball Core */}
          <div
            className="relative z-10 w-24 h-24 sm:w-28 sm:h-28 rounded-full flex flex-col items-center justify-center border-4 anim-tf-morph"
            style={{
              background: isMiss
                ? 'radial-gradient(circle at 35% 30%, #fca5a5 0%, #b91c1c 48%, #450a0a 100%)'
                : 'radial-gradient(circle at 35% 30%, #fef9c3 0%, #f59e0b 45%, #78350f 100%)',
              borderColor: isMiss ? '#fecaca' : '#fef08a',
              boxShadow: `0 0 42px 8px ${glow}, inset 0 0 18px rgba(255,255,255,0.45)`,
            }}
          >
            <span className="text-[9px] font-bold tracking-[0.2em] uppercase text-black/80 leading-none">
              {phase === 'charging' ? 'CORE' : 'GOLDEN'}
            </span>
            <span className="font-display text-5xl sm:text-6xl font-extrabold text-[#140e06] leading-none tabular-nums">
              {phase === 'charging' ? '?' : ballNumber}
            </span>
          </div>
        </div>

        {/* Dramatic Status Callout */}
        {(isHit || isMiss) && (
          <div
            className="mt-2 px-5 py-1.5 rounded-xl border-2 text-center anim-big-win shadow-2xl"
            style={{
              backgroundColor: isMiss ? 'rgba(69,10,10,0.95)' : 'rgba(26,18,4,0.95)',
              borderColor: accent,
            }}
          >
            {isHit ? (
              <div className="space-y-0.5">
                <div className="font-display text-2xl sm:text-3xl font-extrabold tracking-wide text-[#fef08a] leading-none">
                  GOLDEN HIT! ×{multiplier}
                </div>
                <div className="font-mono text-sm font-bold text-[#38bdf8] tabular-nums">
                  +${payout.toFixed(2)}
                </div>
              </div>
            ) : (
              <div className="space-y-0.5">
                <div className="font-display text-xl sm:text-2xl font-extrabold tracking-wide text-[#fca5a5] leading-none">
                  GOLDEN #{ballNumber} MISSED
                </div>
                <div className="text-[11px] font-semibold text-slate-300">
                  Not chosen — no payout paid
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
