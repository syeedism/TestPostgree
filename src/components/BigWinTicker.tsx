import { openPlayer } from '../lib/social';
import { useEffect, useMemo, useState } from 'react';
import { Trophy } from 'lucide-react';
import { formatBetUsd, formatMultiplier, gameDisplayName, isBigWin } from '../lib/betDisplay';
import type { BetRecord } from '../types';

const MAX_WINS = 15;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** Roughly 300px per item, so 12 items cover very wide screens. */
const MIN_ITEMS_PER_HALF = 12;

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
      <span onClick={(e) => { e.stopPropagation(); openPlayer(bet.userId); }} className="font-semibold text-stone-900 dark:text-white cursor-pointer hover:underline">{bet.username}</span>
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

  // Each half of the loop must be wider than the screen, otherwise the track scrolls past an empty gap.
  // With few wins, repeat the list until a half holds enough items.
  const half = useMemo(() => {
    if (wins.length === 0) return [];
    const reps = Math.max(1, Math.ceil(MIN_ITEMS_PER_HALF / wins.length));
    return Array.from({ length: reps }, () => wins).flat();
  }, [wins]);
  const durationSec = Math.max(24, half.length * 6);

  if (wins.length === 0) return null;

  return (
    <div
      className="bigwin-marquee relative overflow-hidden border-t border-amber-500/20 bg-gradient-to-r from-amber-500/[0.08] via-transparent to-amber-500/[0.08] h-7 flex items-center"
      role="marquee"
      aria-label="Big wins"
    >
      <span className="absolute left-0 top-0 bottom-0 z-10 inline-flex items-center gap-1 pl-3 pr-3 bg-white dark:bg-night-925 text-[10px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-300 shadow-[8px_0_8px_-4px_rgba(0,0,0,0.12)]">
        Big Wins
      </span>
      <div className="bigwin-marquee-track pl-24" style={{ ['--bigwin-duration' as string]: `${durationSec}s` }}>
        {/* Two identical halves make the -50% loop seamless. */}
        <div className="flex items-center shrink-0">
          {half.map((w, i) => (
            <WinItem key={`a-${i}-${w.id}`} bet={w} />
          ))}
        </div>
        <div className="flex items-center shrink-0" aria-hidden="true">
          {half.map((w, i) => (
            <WinItem key={`b-${i}-${w.id}`} bet={w} />
          ))}
        </div>
      </div>
    </div>
  );
}
