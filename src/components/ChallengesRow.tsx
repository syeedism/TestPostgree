import { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatBetUsd, gameDisplayName } from '../lib/betDisplay';
import type { GameType } from '../types';

/** What GET /api/challenges returns for one challenge. */
export interface PublicChallenge {
  id: string;
  game: string;
  targetMultiplier: number;
  minBetUsd: number;
  prizeUsd: number;
  wagerMult: number;
  maxWinners: number;
  spotsLeft: number;
  startsAt: number;
  endsAt: number | null;
  status: 'active' | 'ended' | 'cancelled';
  winners: { username: string; betId: string; multiplier: number; betUsd: number; prizeUsd: number; at: number }[];
}

function timeLeft(endsAt: number, now: number): string {
  const ms = Math.max(0, endsAt - now);
  const h = Math.floor(ms / 3600_000);
  const d = Math.floor(h / 24);
  if (d >= 1) return `${d}d ${h % 24}h left`;
  const m = Math.floor((ms % 3600_000) / 60_000);
  return h >= 1 ? `${h}h ${m}m left` : `${m}m left`;
}

const mult = (x: number) => `${x >= 100 ? x.toFixed(0) : x.toFixed(2)}x`;

/** Lobby row: open challenges first, then ones won in the last week. Hidden when there are none. */
export function ChallengesRow({ onLaunchGame, initial }: { onLaunchGame: (g: GameType) => void; initial?: PublicChallenge[] }) {
  const [list, setList] = useState<PublicChallenge[]>(initial ?? []);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (initial) return;
    let stop = false;
    const load = () =>
      apiRequest<{ challenges: PublicChallenge[] }>('/api/challenges')
        .then((r) => !stop && setList(r.challenges))
        .catch(() => undefined);
    void load();
    const t = window.setInterval(() => {
      void load();
      setNow(Date.now());
    }, 30_000);
    return () => {
      stop = true;
      window.clearInterval(t);
    };
  }, [initial]);

  if (list.length === 0) return null;
  const sorted = [...list].sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active'));

  return (
    <section className="space-y-3" data-testid="challenges-row">
      <div className="flex items-center gap-2">
        <Trophy className="w-4 h-4 text-amber-500" />
        <h2 className="font-display text-base font-bold text-stone-900 dark:text-white">Challenges</h2>
        <span className="text-xs text-stone-500 dark:text-stone-400">Be first to hit the target and win the prize</span>
      </div>
      <div className="flex gap-3 overflow-x-auto pb-1 snap-x">
        {sorted.map((c) => {
          const open = c.status === 'active';
          return (
            <div
              key={c.id}
              className={`snap-start shrink-0 w-64 rounded-xl border p-3 space-y-2 ${
                open ? 'border-amber-500/40 bg-white dark:bg-night-900' : 'border-stone-200 dark:border-white/10 bg-stone-50 dark:bg-night-950 opacity-80'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-stone-900 dark:text-white truncate">{gameDisplayName(c.game)}</span>
                <span className="font-mono text-sm font-bold text-amber-600 dark:text-amber-400">{mult(c.targetMultiplier)}</span>
              </div>
              <p className="text-xs text-stone-700 dark:text-stone-300">
                {c.maxWinners === 1 ? 'First player' : `First ${c.maxWinners} players`} to hit {mult(c.targetMultiplier)} with a bet of{' '}
                {formatBetUsd(c.minBetUsd)} or more {c.maxWinners === 1 ? 'wins' : 'each win'}{' '}
                <b className="text-emerald-600 dark:text-emerald-400">{formatBetUsd(c.prizeUsd)}</b>
                {c.wagerMult > 0 ? ` (bonus, ${c.wagerMult}x wager)` : ''}.
              </p>
              <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400">
                <span>
                  {open ? `${c.spotsLeft} of ${c.maxWinners} prize${c.maxWinners === 1 ? '' : 's'} left` : c.status === 'cancelled' ? 'Cancelled' : 'Ended'}
                </span>
                {open && c.endsAt && <span>{timeLeft(c.endsAt, now)}</span>}
              </div>
              {c.winners.length > 0 && (
                <ul className="text-[11px] space-y-0.5">
                  {c.winners.slice(0, 3).map((w) => (
                    <li key={w.betId} className="flex justify-between gap-2 text-stone-600 dark:text-stone-300">
                      <span className="truncate flex items-center gap-1"><Trophy className="w-3 h-3 text-amber-500 shrink-0" />{w.username}</span>
                      <span className="font-mono">{mult(w.multiplier)}</span>
                    </li>
                  ))}
                  {c.winners.length > 3 && <li className="text-stone-500">and {c.winners.length - 3} more</li>}
                </ul>
              )}
              {open && (
                <button
                  type="button"
                  onClick={() => onLaunchGame(c.game as GameType)}
                  className="w-full rounded-lg bg-yellow-400 hover:bg-yellow-300 text-slate-950 text-xs font-bold py-1.5 cursor-pointer"
                >
                  Play {gameDisplayName(c.game)}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
