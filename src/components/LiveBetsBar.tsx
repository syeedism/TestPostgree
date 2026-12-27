import { openPlayer } from '../lib/social';
import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { formatBetUsd, formatMultiplier, gameDisplayName, shortBetId } from '../lib/betDisplay';
import type { BetRecord, ClientUser } from '../types';
import { PlayerAvatar } from './PlayerAvatar';
import { ShareBetButton } from './ShareBetButton';
import { openBetLookup } from './BetLookup';

interface LiveBetsBarProps {
  bets: BetRecord[];
  user: ClientUser | null;
}

const VISIBLE_BETS = 14;

/** Live betting history strip shown at the bottom of every page. New bets appear on the left. */
export function LiveBetsBar({ bets, user }: LiveBetsBarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const shown = bets.slice(0, VISIBLE_BETS);

  return (
    <section
      aria-label="Live bets"
      className="shrink-0 w-full border-t border-stone-200 dark:border-[var(--hd-line)] bg-white/95 dark:bg-night-925/95 pb-[calc(env(safe-area-inset-bottom)+5.5rem)] lg:pb-0"
    >
      <div className="flex items-center gap-2 px-3 sm:px-5 py-1.5">
        <span className="inline-flex items-center gap-1.5 shrink-0 text-[10px] font-bold uppercase tracking-wider text-stone-700 dark:text-stone-200">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-70 animate-ping" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
          </span>
          Live Bets
        </span>

        {!collapsed && (
          <div className="flex-1 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {shown.length === 0 ? (
              <span className="text-[11px] text-stone-500 dark:text-stone-400">Waiting for the next bet...</span>
            ) : (
              <ul className="flex items-stretch gap-2 w-max">
                {shown.map((b, i) => {
                  const own = Boolean(user) && b.userId === user!.id;
                  return (
                    <li
                      key={b.id}
                      onClick={() => openPlayer(b.userId)}
                      className={`cursor-pointer flex items-center gap-2 rounded-lg border px-2 py-1 text-[11px] whitespace-nowrap ${
                        i === 0 ? 'animate-fade-up' : ''
                      } ${
                        b.won
                          ? 'border-emerald-500/30 bg-emerald-500/[0.06]'
                          : 'border-stone-200 dark:border-white/10 bg-stone-50 dark:bg-white/[0.03]'
                      }`}
                    >
                      <PlayerAvatar username={b.username} avatarUrl={b.avatarUrl} size="xs" />
                      <span className="font-semibold text-stone-900 dark:text-white max-w-[96px] truncate">
                        {b.username}
                      </span>
                      <span className="text-stone-600 dark:text-stone-300">{gameDisplayName(b.game)}</span>
                      <button type="button" onClick={(e) => { e.stopPropagation(); openBetLookup(b.id); }} className="font-mono text-stone-500 dark:text-stone-400 hover:underline hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer" title={b.id} aria-label={`Look up bet ${shortBetId(b.id)}`}>
                        {shortBetId(b.id)}
                      </button>
                      <span className="font-mono tabular-nums font-semibold text-stone-800 dark:text-stone-100">
                        {formatMultiplier(b.multiplier)}
                      </span>
                      <span
                        className={`font-mono tabular-nums font-bold ${
                          b.won ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {b.won ? `+${formatBetUsd(b.payoutUsd)}` : `-${formatBetUsd(b.betUsd)}`}
                      </span>
                      {own && <ShareBetButton betId={b.id} />}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? 'Show live bets' : 'Hide live bets'}
          title={collapsed ? 'Show live bets' : 'Hide live bets'}
          className="ml-auto shrink-0 p-1 rounded-md text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white cursor-pointer"
        >
          {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>
    </section>
  );
}
