import { openPlayer } from '../lib/social';
import { useEffect, useMemo, useState } from 'react';
import { Crown, Radio, Sparkles, User } from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  formatBetUsd,
  formatMultiplier,
  gameDisplayName,
  HIGH_ROLLER_MIN_BET_USD,
  isHighRollerBet,
  isLuckyWinBet,
  LUCKY_WIN_MIN_MULTIPLIER,
  shortBetId,
} from '../lib/betDisplay';
import type { BetRecord, ClientUser } from '../types';
import { PlayerAvatar } from './PlayerAvatar';
import { ShareBetButton } from './ShareBetButton';
import { openBetLookup } from './BetLookup';

type TabId = 'live' | 'mine' | 'high' | 'lucky';

const TABS: { id: TabId; label: string; icon: typeof Radio }[] = [
  { id: 'live', label: 'Live Bets', icon: Radio },
  { id: 'mine', label: 'My Bets', icon: User },
  { id: 'high', label: 'High Roller', icon: Crown },
  { id: 'lucky', label: 'Lucky Win', icon: Sparkles },
];

const PAGE = 10;
const MAX_ROWS = 30;
const REFRESH_MS = 30_000;

function mergeById(...lists: BetRecord[][]): BetRecord[] {
  const map = new Map<string, BetRecord>();
  for (const list of lists) for (const b of list) map.set(b.id, b);
  return [...map.values()].sort((a, b) => b.createdAt - a.createdAt);
}

const timeOf = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

interface LiveBetsTableProps {
  /** Live bets from the realtime feed (newest first). */
  bets: BetRecord[];
  user: ClientUser | null;
  onRequireAuth: () => void;
}

/** Betting history table with tabs: Live Bets, My Bets, High Roller (bet >= $50), Lucky Win (win >= 50x). */
export function LiveBetsTable({ bets, user, onRequireAuth }: LiveBetsTableProps) {
  const [tab, setTab] = useState<TabId>('live');
  const [fetched, setFetched] = useState<Record<'mine' | 'high' | 'lucky', BetRecord[]>>({
    mine: [],
    high: [],
    lucky: [],
  });
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const userId = user?.id ?? null;

  // Load (and refresh) the active tab from the server. Live updates still flow in through `bets`.
  useEffect(() => {
    if (tab === 'live') return;
    if (tab === 'mine' && !userId) return;
    let cancelled = false;
    const path = tab === 'mine' ? '/api/bets/mine' : `/api/bets/feed?type=${tab === 'high' ? 'high_roller' : 'lucky'}`;
    const load = async (first: boolean) => {
      if (first) setLoading(true);
      try {
        const res = await apiRequest<{ bets: BetRecord[] }>(path);
        if (!cancelled) setFetched((f) => ({ ...f, [tab]: Array.isArray(res.bets) ? res.bets : [] }));
      } catch {
        /* keep what we have */
      } finally {
        if (!cancelled && first) setLoading(false);
      }
    };
    void load(true);
    const t = window.setInterval(() => void load(false), REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, [tab, userId]);

  useEffect(() => setExpanded(false), [tab]);

  const rows = useMemo(() => {
    switch (tab) {
      case 'mine':
        return mergeById(fetched.mine, userId ? bets.filter((b) => b.userId === userId) : []);
      case 'high':
        return mergeById(fetched.high, bets.filter(isHighRollerBet));
      case 'lucky':
        return mergeById(fetched.lucky, bets.filter(isLuckyWinBet));
      default:
        return bets;
    }
  }, [tab, fetched, bets, userId]);

  const visible = rows.slice(0, expanded ? MAX_ROWS : PAGE);

  const emptyText =
    tab === 'mine'
      ? 'You have not placed any bets yet.'
      : tab === 'high'
        ? `No bets of ${formatBetUsd(HIGH_ROLLER_MIN_BET_USD)} or more yet.`
        : tab === 'lucky'
          ? `No wins of ${LUCKY_WIN_MIN_MULTIPLIER}x or more yet.`
          : 'Waiting for the next bet...';

  return (
    <section
      aria-label="Betting history"
      className="rounded-2xl border border-stone-200 dark:border-[var(--hd-line)] bg-white dark:bg-night-900 overflow-hidden"
    >
      <div className="flex flex-wrap items-center gap-1.5 px-3 sm:px-4 pt-3 pb-2 border-b border-stone-200 dark:border-[var(--hd-line)]">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            aria-pressed={tab === id}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              tab === id
                ? 'bg-amber-500 text-stone-950'
                : 'bg-stone-100 dark:bg-white/[0.06] text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-white/10'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
        {tab === 'live' && (
          <span className="ml-auto relative flex h-2 w-2" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-70 animate-ping" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
          </span>
        )}
      </div>

      {tab === 'mine' && !user ? (
        <div className="px-4 py-8 text-center space-y-3">
          <p className="text-sm text-stone-600 dark:text-stone-300">Sign in to see your bets.</p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-stone-950 cursor-pointer"
          >
            Sign in
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-xs">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-stone-500 dark:text-stone-400">
                <th className="px-3 sm:px-4 py-2 font-semibold">Game</th>
                <th className="px-2 py-2 font-semibold">Player</th>
                <th className="px-2 py-2 font-semibold">Bet ID</th>
                <th className="px-2 py-2 font-semibold">Time</th>
                <th className="px-2 py-2 font-semibold text-right">Bet</th>
                <th className="px-2 py-2 font-semibold text-right">Multiplier</th>
                <th className="px-2 py-2 font-semibold text-right">Payout</th>
                <th className="px-3 sm:px-4 py-2 font-semibold text-right">Share</th>
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-stone-500 dark:text-stone-400">
                    {loading ? 'Loading...' : emptyText}
                  </td>
                </tr>
              ) : (
                visible.map((b) => {
                  const own = Boolean(userId) && b.userId === userId;
                  return (
                    <tr
                      key={b.id}
                      className="border-t border-stone-100 dark:border-white/[0.05] hover:bg-stone-50 dark:hover:bg-white/[0.03]"
                    >
                      <td className="px-3 sm:px-4 py-2 font-medium text-stone-900 dark:text-white whitespace-nowrap">
                        {gameDisplayName(b.game)}
                      </td>
                      <td className="px-2 py-2">
                        <span onClick={(e) => { e.stopPropagation(); openPlayer(b.userId); }} className="inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer hover:underline">
                          <PlayerAvatar username={b.username} avatarUrl={b.avatarUrl} size="xs" />
                          <span className="max-w-[110px] truncate text-stone-800 dark:text-stone-100">{b.username}</span>
                        </span>
                      </td>
                      <td className="px-2 py-2 font-mono text-stone-500 dark:text-stone-400" title={b.id}>
                        <button type="button" onClick={(e) => { e.stopPropagation(); openBetLookup(b.id); }} className="hover:underline hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer" aria-label={`Look up bet ${shortBetId(b.id)}`}>
                          {shortBetId(b.id)}
                        </button>
                      </td>
                      <td className="px-2 py-2 font-mono tabular-nums text-stone-500 dark:text-stone-400 whitespace-nowrap">
                        {timeOf(b.createdAt)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-stone-800 dark:text-stone-100">
                        {formatBetUsd(b.betUsd)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums font-semibold text-stone-800 dark:text-stone-100">
                        {formatMultiplier(b.multiplier)}
                      </td>
                      <td
                        className={`px-2 py-2 text-right font-mono tabular-nums font-bold ${
                          b.won ? 'text-emerald-600 dark:text-emerald-400' : 'text-stone-500 dark:text-stone-400'
                        }`}
                      >
                        {b.won ? `+${formatBetUsd(b.payoutUsd)}` : formatBetUsd(0)}
                      </td>
                      <td className="px-3 sm:px-4 py-2 text-right">
                        {own ? (
                          <ShareBetButton betId={b.id} />
                        ) : (
                          <span className="text-stone-300 dark:text-stone-600" title="You can only share your own bets">
                            –
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {rows.length > PAGE && (
        <div className="px-4 py-2 border-t border-stone-100 dark:border-white/[0.05] text-center">
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="text-xs font-semibold text-amber-600 dark:text-amber-400 cursor-pointer"
          >
            {expanded ? 'Show less' : 'Show more'}
          </button>
        </div>
      )}
    </section>
  );
}
