import { useEffect, useState } from 'react';
import type { RainConfig, RainRound } from '../types';

interface RainClock {
  /** ms left until the current drop pays out (or the next one starts) */
  remainingMs: number;
  /** 0 = the hour just started, 1 = the sand has run out */
  elapsed: number;
  /** players can join right now */
  joinOpen: boolean;
}

/** Same timing rules the chat's rain card uses, so both always show the same clock. */
export function useRainClock(rainConfig: RainConfig, currentRainRound: RainRound | null, nextRainAt: number): RainClock {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const isLive = Boolean(currentRainRound && currentRainRound.status === 'LIVE' && now < currentRainRound.endsAt);
  const remainingMs = isLive ? Math.max(0, currentRainRound!.endsAt - now) : Math.max(0, nextRainAt - now);
  const totalMs =
    isLive && currentRainRound!.endsAt > currentRainRound!.startedAt
      ? currentRainRound!.endsAt - currentRainRound!.startedAt
      : Math.max(1, (rainConfig.dropIntervalMinutes || 60) * 60_000);
  const joinMinutes = Math.max(1, currentRainRound?.joinWindowMinutes ?? rainConfig.claimWindowMinutes ?? 5);
  return {
    remainingMs,
    elapsed: Math.min(1, Math.max(0, 1 - remainingMs / totalMs)),
    joinOpen: isLive && remainingMs <= joinMinutes * 60_000,
  };
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/**
 * The HourDrop hourglass. The top bulb empties and the bottom bulb fills as the hour runs out,
 * so the picture itself is the countdown to the next rain.
 */
export function RainHourglass({ elapsed, className = '' }: { elapsed: number; className?: string }) {
  // Top sand: a triangle that shrinks toward the neck. Bottom sand: a mound that grows from the floor.
  const top = 1 - elapsed;
  const topY = 26 + (1 - top) * 66; // surface of the upper sand, 26 (full) .. 92 (empty)
  const topHalf = (92 - topY) * 0.62; // half-width of that surface at height topY
  const botY = 178 - elapsed * 58; // peak of the lower mound, 178 (empty) .. 120 (full)
  return (
    <svg viewBox="0 0 120 200" className={`hd-glass-svg ${className}`} role="img" aria-label="Hourglass showing time to the next rain">
      <defs>
        <linearGradient id="hdSand" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FCDA93" />
          <stop offset="1" stopColor="#E5A13A" />
        </linearGradient>
        <linearGradient id="hdGlass" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#7FD8E6" stopOpacity="0.16" />
          <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.05" />
          <stop offset="1" stopColor="#7FD8E6" stopOpacity="0.12" />
        </linearGradient>
        <clipPath id="hdBulbs">
          <path d="M18 20 C18 62 54 82 57 100 C54 118 18 138 18 180 L102 180 C102 138 66 118 63 100 C66 82 102 62 102 20 Z" />
        </clipPath>
      </defs>
      {/* frame */}
      <rect x="8" y="8" width="104" height="12" rx="4" fill="#263157" />
      <rect x="8" y="180" width="104" height="12" rx="4" fill="#263157" />
      <rect x="8" y="8" width="104" height="3" rx="1.5" fill="#F2B850" opacity="0.7" />
      <rect x="8" y="189" width="104" height="3" rx="1.5" fill="#F2B850" opacity="0.7" />
      {/* glass */}
      <path
        d="M18 20 C18 62 54 82 57 100 C54 118 18 138 18 180 L102 180 C102 138 66 118 63 100 C66 82 102 62 102 20 Z"
        fill="url(#hdGlass)"
        stroke="#8F98BE"
        strokeOpacity="0.45"
        strokeWidth="1.5"
      />
      <g clipPath="url(#hdBulbs)">
        {top > 0.001 && (
          <path d={`M${60 - topHalf} ${topY} L${60 + topHalf} ${topY} L60 96 Z`} fill="url(#hdSand)" />
        )}
        {elapsed > 0.001 && (
          <path d={`M14 180 L14 ${Math.min(180, botY + 22)} Q60 ${botY - 8} 106 ${Math.min(180, botY + 22)} L106 180 Z`} fill="url(#hdSand)" />
        )}
        {top > 0.001 && (
          <line className="sand-fall" x1="60" y1="96" x2="60" y2={botY} stroke="#F8C870" strokeWidth="2" strokeLinecap="round" />
        )}
      </g>
      {/* highlight */}
      <path d="M28 30 C30 56 44 70 50 82" stroke="#ffffff" strokeOpacity="0.22" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** Lobby banner: the hourglass and the time left until the next rain. */
export function RainCard({
  rainConfig,
  currentRainRound,
  nextRainAt,
  onOpen,
}: {
  rainConfig: RainConfig;
  currentRainRound: RainRound | null;
  nextRainAt: number;
  onOpen: () => void;
}) {
  const clock = useRainClock(rainConfig, currentRainRound, nextRainAt);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="hd-banner hd-banner-rain group flex h-full w-full items-center gap-4 p-4 text-left sm:gap-5 sm:p-6"
    >
      <RainHourglass elapsed={clock.elapsed} className="h-20 w-auto shrink-0 sm:h-32 lg:h-40" />
      <span className="min-w-0">
        <span className="block text-sm text-mist-400">{clock.joinOpen ? 'Rain is open to join' : 'Next rain in'}</span>
        <span className="hd-countdown block text-4xl leading-none text-white sm:text-5xl">{formatClock(clock.remainingMs)}</span>
        <span className="mt-2 block text-[13px] leading-snug text-mist-200">
          {rainConfig.rewardPercent ? `${rainConfig.rewardPercent}% of balances, shared every hour` : 'Shared every hour'}
        </span>
        <span className="mt-2 inline-block text-[13px] sm:mt-3 font-semibold text-amber-300 group-hover:text-amber-200">
          {clock.joinOpen ? 'Join the rain' : 'How rain works'}
        </span>
      </span>
    </button>
  );
}
