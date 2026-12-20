import React from 'react';
import type { PlayingCard } from '../../../../utils/extendedGameEngines';

export interface ExtendedGameCommonProps {
  gameId: string;
  gameName: string;
  betAmount: number;
  houseEdge: number;
  demoBalance: number;
  serverSeed: string;
  clientSeed: string;
  isDisabled: boolean;
  soundOn: boolean;
  nextNonce: () => number;
  validateBet: (amt: number) => boolean;
  setFormError: (err: string | null) => void;
  triggerPulse: (kind: 'win' | 'loss') => void;
  onSettle: (entry: {
    gameId: string;
    gameName: string;
    betAmount: number;
    multiplier: number;
    payout: number;
    won: boolean;
    serverSeed: string;
    clientSeed: string;
    nonce: number;
  }) => void;
}

export interface ExtendedGameRenderHandles {
  stage: React.ReactNode;
  primaryButton: React.ReactNode;
  controls: React.ReactNode;
  potentialWin: number;
}

const SUIT_META: Record<PlayingCard['suit'], { symbol: string; red: boolean }> = {
  S: { symbol: '♠', red: false },
  H: { symbol: '♥', red: true },
  D: { symbol: '♦', red: true },
  C: { symbol: '♣', red: false },
};

const RANK_TEXT = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export function PlayingCardView({
  card,
  hidden = false,
  size = 'md',
  className = '',
  delayMs = 0,
  winner = false,
}: {
  card?: PlayingCard;
  hidden?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  delayMs?: number;
  winner?: boolean;
}) {
  const dims =
    size === 'sm'
      ? 'w-12 h-[72px] rounded-lg text-xs'
      : size === 'lg'
      ? 'w-24 h-36 sm:w-28 sm:h-40 rounded-xl text-xl'
      : 'w-16 h-24 sm:w-[76px] sm:h-[112px] rounded-xl text-sm';

  if (hidden || !card) {
    return (
      <div
        className={`${dims} border flex items-center justify-center shrink-0 select-none relative overflow-hidden shadow-lg ${className}`}
        style={{
          background: 'linear-gradient(145deg, #2D1C14 0%, #4A1E15 48%, #181310 100%)',
          borderColor: 'rgba(244, 180, 26, 0.48)',
          boxShadow: '0 8px 18px rgba(0,0,0,0.48), inset 0 1px 0 rgba(255,230,170,0.2)',
          animationDelay: `${delayMs}ms`,
        }}
        aria-label="Hidden card"
      >
        <div
          className="absolute inset-1.5 rounded-lg border flex items-center justify-center"
          style={{
            borderColor: 'rgba(244, 180, 26, 0.3)',
            backgroundImage:
              'repeating-linear-gradient(45deg, rgba(244,180,26,0.06) 0px, rgba(244,180,26,0.06) 3px, transparent 3px, transparent 9px)',
          }}
        >
          <span
            className="font-display font-bold tracking-wider px-1.5 py-0.5 rounded bg-[#181310]/85 border text-[10px]"
            style={{ borderColor: 'rgba(244,180,26,0.35)', color: 'var(--hd-amber)' }}
          >
            HD
          </span>
        </div>
      </div>
    );
  }

  const meta = SUIT_META[card.suit];
  const rankStr = RANK_TEXT[card.rank - 1] ?? String(card.rank);
  const ink = meta.red ? '#C81E1E' : '#161412';

  return (
    <div
      className={`${dims} border flex flex-col justify-between p-1.5 sm:p-2 shrink-0 select-none relative overflow-hidden hd-card-flip-3d ${className}`}
      style={{
        background: 'linear-gradient(160deg, #FFFFFF 0%, #F7F2E7 68%, #EAE1CF 100%)',
        borderColor: winner
          ? 'var(--hd-amber)'
          : meta.red
          ? 'rgba(200, 30, 30, 0.35)'
          : 'rgba(22, 20, 18, 0.22)',
        color: ink,
        boxShadow: winner
          ? '0 0 22px rgba(244, 180, 26, 0.55), 0 8px 18px rgba(0, 0, 0, 0.45)'
          : '0 8px 18px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255,255,255,0.9)',
        animationDelay: `${delayMs}ms`,
      }}
      aria-label={`${rankStr} of ${card.suit}`}
    >
      <div className="flex flex-col items-start leading-none font-bold font-mono">
        <span>{rankStr}</span>
        <span className="text-[0.82em] -mt-0.5">{meta.symbol}</span>
      </div>
      <div
        className="text-center font-bold leading-none drop-shadow-sm"
        style={{
          fontSize: size === 'lg' ? '2.85rem' : size === 'sm' ? '1.25rem' : '1.9rem',
        }}
      >
        {meta.symbol}
      </div>
      <div className="flex flex-col items-start leading-none font-bold font-mono rotate-180">
        <span>{rankStr}</span>
        <span className="text-[0.82em] -mt-0.5">{meta.symbol}</span>
      </div>
    </div>
  );
}

const DIE_PIPS: Record<number, Array<[number, number]>> = {
  1: [[24, 24]],
  2: [[14, 14], [34, 34]],
  3: [[14, 14], [24, 24], [34, 34]],
  4: [[14, 14], [34, 14], [14, 34], [34, 34]],
  5: [[14, 14], [34, 14], [24, 24], [14, 34], [34, 34]],
  6: [[14, 13], [34, 13], [14, 24], [34, 24], [14, 35], [34, 35]],
};

export function DieFaceSvg({
  value,
  rolling = false,
  danger = false,
  size = 'md',
}: {
  value: number;
  rolling?: boolean;
  danger?: boolean;
  size?: 'md' | 'lg';
}) {
  const pips = DIE_PIPS[Math.max(1, Math.min(6, value))] ?? DIE_PIPS[1];
  const dim = size === 'lg' ? 'w-16 h-16' : 'w-14 h-14';
  const uid = danger ? 'd' : 's';
  return (
    <svg
      viewBox="0 0 48 48"
      className={`${dim} drop-shadow-lg ${rolling ? 'hd-dice-tumble' : 'hd-pop-in'}`}
      fill="none"
      aria-label={`Die showing ${value}`}
    >
      <defs>
        <linearGradient id={`hd-die-bg-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={danger ? '#3D1515' : '#2C2418'} />
          <stop offset="100%" stopColor={danger ? '#180B0B' : '#14120F'} />
        </linearGradient>
      </defs>
      <rect
        x="2.5"
        y="2.5"
        width="43"
        height="43"
        rx="10"
        fill={`url(#hd-die-bg-${uid})`}
        stroke={danger ? '#EF4444' : '#F4B41A'}
        strokeWidth="2.4"
      />
      <rect x="6" y="5" width="36" height="6" rx="3" fill="rgba(255,255,255,0.08)" />
      {pips.map(([cx, cy], i) => (
        <circle
          key={i}
          cx={cx}
          cy={cy}
          r="3.6"
          fill={danger ? '#FF6B6B' : '#FFD452'}
        />
      ))}
    </svg>
  );
}

/* ==================== CUSTOM CASINO SVG ASSETS ==================== */

export function FacetedGemSvg({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={`${className} drop-shadow-[0_0_10px_rgba(244,180,26,0.55)]`} aria-hidden="true">
      <defs>
        <linearGradient id="hd-gem-top" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFF0A8" />
          <stop offset="50%" stopColor="#F4B41A" />
          <stop offset="100%" stopColor="#C86D00" />
        </linearGradient>
        <linearGradient id="hd-gem-side" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFD15C" />
          <stop offset="100%" stopColor="#9C4100" />
        </linearGradient>
      </defs>
      <polygon points="13,7 35,7 44,19 24,42 4,19" fill="url(#hd-gem-side)" stroke="#FFF2B8" strokeWidth="1.2" />
      <polygon points="13,7 35,7 32,19 16,19" fill="url(#hd-gem-top)" />
      <polygon points="4,19 16,19 24,42" fill="#B85300" opacity="0.65" />
      <polygon points="44,19 32,19 24,42" fill="#FFCE4E" opacity="0.5" />
      <polygon points="16,19 32,19 24,42" fill="#F4B41A" opacity="0.82" />
      <circle cx="17" cy="12" r="2.2" fill="#FFFFFF" opacity="0.85" />
    </svg>
  );
}

export function CasinoBombSvg({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={`${className} drop-shadow-[0_0_12px_rgba(229,57,53,0.65)]`} aria-hidden="true">
      <defs>
        <radialGradient id="hd-bomb-body" cx="35%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#5C4444" />
          <stop offset="60%" stopColor="#1D1616" />
          <stop offset="100%" stopColor="#090707" />
        </radialGradient>
      </defs>
      <path d="M29 12 C32 6, 38 6, 40 10" stroke="#F4B41A" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <circle cx="40" cy="10" r="4" fill="#FF5252" />
      <circle cx="40" cy="10" r="2" fill="#FFF0A8" />
      <rect x="21" y="10" width="8" height="6" rx="1.5" fill="#3B2F2F" stroke="#F87171" strokeWidth="0.9" />
      <circle cx="24" cy="29" r="14" fill="url(#hd-bomb-body)" stroke="#EF4444" strokeWidth="1.6" />
      <ellipse cx="19" cy="23" rx="4" ry="2.6" fill="rgba(255,255,255,0.22)" transform="rotate(-24 19 23)" />
    </svg>
  );
}

export function ChickenSpriteSvg({ className = 'w-9 h-9', hit = false }: { className?: string; hit?: boolean }) {
  return (
    <svg viewBox="0 0 56 56" className={`${className} drop-shadow-md`} aria-hidden="true">
      {hit ? (
        <g>
          <path d="M28 6 L33 20 L48 16 L36 28 L46 42 L31 36 L26 50 L22 36 L8 42 L18 28 L6 16 L21 20 Z" fill="#EF4444" />
          <circle cx="28" cy="28" r="9" fill="#FFD15C" />
        </g>
      ) : (
        <g>
          {/* Feet */}
          <path d="M22 44 L22 50 M19 50 L25 50 M34 44 L34 50 M31 50 L37 50" stroke="#F26419" strokeWidth="2.8" strokeLinecap="round" />
          {/* Tail */}
          <ellipse cx="14" cy="30" rx="6" ry="4" fill="#E5DEC9" />
          {/* Body */}
          <ellipse cx="28" cy="33" rx="14" ry="12" fill="#FFF9EE" stroke="#E0C89F" strokeWidth="1.6" />
          {/* Comb */}
          <path d="M24 13 C24 8, 28 8, 29 12 C31 7, 35 8, 34 14 C37 11, 39 14, 36 17" fill="#E53935" />
          {/* Head */}
          <circle cx="31" cy="21" r="9" fill="#FFF9EE" stroke="#E0C89F" strokeWidth="1.4" />
          {/* Wing */}
          <path d="M20 31 C24 27, 31 30, 30 37 C25 39, 19 37, 20 31 Z" fill="#F4B41A" />
          {/* Beak */}
          <polygon points="38,20 46,23 38,26" fill="#F26419" />
          {/* Eye */}
          <circle cx="34" cy="19.5" r="2" fill="#181512" />
          <circle cx="34.6" cy="19" r="0.65" fill="#FFFFFF" />
        </g>
      )}
    </svg>
  );
}

export function HandGestureSvg({
  choice,
  className = 'w-12 h-12',
}: {
  choice: 'rock' | 'paper' | 'scissors';
  className?: string;
}) {
  if (choice === 'rock') {
    return (
      <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
        <rect x="14" y="20" width="36" height="30" rx="12" fill="currentColor" opacity="0.2" stroke="currentColor" strokeWidth="2.8" />
        <path d="M21 20 v10 M30 18 v12 M39 20 v10 M14 34 h22 a5 5 0 0 1 0 10 h-14" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (choice === 'paper') {
    return (
      <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
        <path d="M18 32 V16 a3 3 0 0 1 6 0 V28 M24 28 V11 a3 3 0 0 1 6 0 V28 M30 28 V13 a3 3 0 0 1 6 0 V28 M36 28 V18 a3 3 0 0 1 6 0 V38 c0 10-7 16-16 16 c-9 0-16-6-16-16 V28 a3 3 0 0 1 6 0" fill="currentColor" opacity="0.16" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
      <path d="M25 34 L17 12 a3 3 0 0 1 6 -2 L31 31 M34 31 L43 10 a3 3 0 0 1 6 2 L40 35" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <rect x="20" y="31" width="24" height="22" rx="10" fill="currentColor" opacity="0.18" stroke="currentColor" strokeWidth="2.8" />
    </svg>
  );
}

export function MoleSpriteSvg({ className = 'w-11 h-11' }: { className?: string }) {
  return (
    <svg viewBox="0 0 60 60" className={className} aria-hidden="true">
      <path d="M12 52 C12 24, 18 12, 30 12 C42 12, 48 24, 48 52 Z" fill="#8C5630" stroke="#F4B41A" strokeWidth="1.8" />
      {/* Crown */}
      <polygon points="19,16 22,6 30,12 38,6 41,16" fill="#F4B41A" stroke="#FFF0A8" strokeWidth="1" />
      {/* Face */}
      <ellipse cx="30" cy="36" rx="11" ry="8" fill="#E8C79F" />
      <circle cx="24" cy="27" r="2.6" fill="#181512" />
      <circle cx="36" cy="27" r="2.6" fill="#181512" />
      <circle cx="24.8" cy="26.2" r="0.9" fill="#FFFFFF" />
      <circle cx="36.8" cy="26.2" r="0.9" fill="#FFFFFF" />
      <ellipse cx="30" cy="33" rx="4.2" ry="3" fill="#D32F2F" />
      <rect x="27" y="38" width="6" height="4" rx="1" fill="#FFFFFF" />
    </svg>
  );
}

export function BurstRingOverlay({ kind, triggerKey }: { kind: 'win' | 'loss' | null; triggerKey: number }) {
  if (!kind) return null;
  const color = kind === 'win' ? 'rgba(244, 180, 26, 0.7)' : 'rgba(239, 68, 68, 0.7)';
  return (
    <span
      key={`${kind}-${triggerKey}`}
      className="pointer-events-none absolute inset-0 flex items-center justify-center z-20"
      aria-hidden="true"
    >
      <span
        className="w-32 h-32 rounded-full border-4 hd-burst-ring"
        style={{ borderColor: color }}
      />
    </span>
  );
}

export function WinLossCallout({
  text,
  kind,
  triggerKey,
}: {
  text: string | null;
  kind: 'win' | 'loss' | 'push';
  triggerKey: number;
}) {
  if (!text) return null;
  const bg =
    kind === 'win'
      ? 'rgba(244, 180, 26, 0.96)'
      : kind === 'loss'
      ? 'rgba(211, 47, 47, 0.96)'
      : 'rgba(61, 54, 44, 0.95)';
  const fg = kind === 'win' ? '#0E0D0B' : '#FFFFFF';
  return (
    <div
      key={`${triggerKey}-${text}`}
      className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-30 px-4 py-1.5 rounded-full font-mono text-xs font-bold shadow-xl hd-float-callout whitespace-nowrap"
      style={{ backgroundColor: bg, color: fg }}
    >
      {text}
    </div>
  );
}
