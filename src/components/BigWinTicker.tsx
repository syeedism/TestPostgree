import { useEffect, useMemo, useState } from 'react';
import { Trophy } from 'lucide-react';
import { formatBetUsd, formatMultiplier, gameDisplayName, isBigWin } from '../lib/betDisplay';
import type { BetRecord } from '../types';

const MAX_WINS = 15;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** Keeps big wins even after they scroll out of the (short) recent-bets feed. */
function useBigWins(bets: BetRecord[]): BetRecord[] {
  const [wins, setWins] = useState<BetRecord[]>([]);

  useEffect(() => {
    const incoming = bets.filter(isBigWin);
    if (incoming.length === 0) return;
    setWins((prev) => {
      const known = new Set(prev.map((w) => w.id));
      const fresh = incoming.filter((w) => !known.has(w.id));
      if (fresh.length === 0) return prev;
      const cutoff = Date.now() - MAX_AGE_MS;
      return [...fresh, ...prev]
        .filter((w) => w.createdAt >= cutoff)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, MAX_WINS);
    });
  }, [bets]);

  return wins;
}

function WinItem({ bet }: { bet: BetRecord }) {
  return (
    <span className="inline-flex items-center gap-1.5 px-5 whitespace-nowrap text-[11px]">
      <Trophy className="w-3 h-3 text-amber-500 dark:text-amber-400 shrink-0" />
      <span className="font-semibold text-stone-900 dark:text-white">{bet.username}</span>
      <span className="text-stone-600 dark:text-stone-300">won</span>
      <span className="font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
        {formatBetUsd(bet.payoutUsd)}
      </span>
      <span className="text-stone-600 dark:text-stone-300">on {gameDisplayName(bet.game)}</span>
      <span className="font-mono font-semibold tabular-nums text-amber-600 dark:text-amber-300">
        {formatMultiplier(bet.multiplier)}
      </span>
    </span>
  );
}

/** Slides recent big wins across the top of the site like a news ticker. Renders nothing until one happens. */
export function BigWinTicker({ bets }: { bets: BetRecord[] }) {
  const wins = useBigWins(bets);
  const durationSec = useMemo(() => Math.max(20, wins.length * 7), [wins.length]);

  if (wins.length === 0) return null;

  return (
    <div
      className="bigwin-marquee relative overflow-hidden border-t border-amber-500/20 bg-gradient-to-r from-amber-500/[0.08] via-transparent to-amber-500/[0.08] h-7 flex items-center"
      role="marquee"
      aria-label="Big wins"
    >
      <span className="absolute left-0 top-0 bottom-0 z-10 inline-flex items-center gap-1 pl-3 pr-3 bg-white dark:bg-[#161518] text-[10px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-300 shadow-[8px_0_8px_-4px_rgba(0,0,0,0.12)]">
        Big Wins
      </span>
      <div className="bigwin-marquee-track pl-24" style={{ ['--bigwin-duration' as string]: `${durationSec}s` }}>
        {/* The list is rendered twice so the loop is seamless. */}
        <div className="flex items-center">
          {wins.map((w) => (
            <WinItem key={`a-${w.id}`} bet={w} />
          ))}
        </div>
        <div className="flex items-center" aria-hidden="true">
          {wins.map((w) => (
            <WinItem key={`b-${w.id}`} bet={w} />
          ))}
        </div>
      </div>
    </div>
  );
}
