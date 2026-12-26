import { CalendarClock, ChevronRight, Layers, Lock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import type { PokerMttSummary } from '../types';
import { formatPokerCountdown } from './games/poker/PokerStartTime';

const usd = (n: number) => `$${(Math.round(n * 100) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

/** Asks the poker lobby to open a multi-table tournament (works whether or not poker is already open). */
export function openTournament(code: string) {
  try { sessionStorage.setItem('hd-open-mtt', code); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent('hourdrop:open-mtt', { detail: code }));
}

interface Props {
  /** How many to show (3 on the home page). */
  limit?: number;
  /** Called with the tournament code when a row is tapped. The parent opens poker, then the tournament. */
  onOpen: (code: string) => void;
  /** Called by the "All tournaments" button. */
  onSeeAll?: () => void;
  /** Light text for the dark gold profile card. */
  onDark?: boolean;
  title?: string;
}

/** Minimal list of the next tournaments open for registration: name, start, buy-in, prize. */
export function UpcomingTournaments({ limit = 3, onOpen, onSeeAll, onDark = false, title = 'Upcoming tournaments' }: Props) {
  const [list, setList] = useState<PokerMttSummary[] | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const d = await apiRequest<{ tournaments: PokerMttSummary[] }>('/api/poker/mtt');
        if (alive) setList(d.tournaments ?? []);
      } catch { if (alive) setList((p) => p ?? []); }
    };
    void load();
    const poll = window.setInterval(() => void load(), 30000);
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => { alive = false; window.clearInterval(poll); window.clearInterval(tick); };
  }, []);

  const upcoming = (list ?? [])
    .filter((m) => m.status === 'registering')
    .sort((a, b) => (a.startsAt ? Date.parse(a.startsAt) : Infinity) - (b.startsAt ? Date.parse(b.startsAt) : Infinity))
    .slice(0, limit);

  const head = onDark ? 'text-white' : 'text-stone-900 dark:text-white';
  const sub = onDark ? 'text-mist-400' : 'text-stone-500 dark:text-slate-400';
  const row = onDark
    ? 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10'
    : 'bg-stone-50 dark:bg-night-950 hover:bg-stone-100 dark:hover:bg-slate-900 border-stone-200 dark:border-slate-800';

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className={`text-sm font-bold flex items-center gap-1.5 ${head}`}>
          <Layers className="w-4 h-4 text-amber-500" />{title}
        </h3>
        {onSeeAll && (
          <button type="button" onClick={onSeeAll} className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${onDark ? 'text-amber-300' : 'text-amber-600 dark:text-amber-300'} hover:bg-amber-500/10 cursor-pointer`}>
            See all
          </button>
        )}
      </div>
      {list === null ? (
        <p className={`text-xs ${sub}`}>Loading…</p>
      ) : upcoming.length === 0 ? (
        <p className={`text-xs ${sub}`}>No tournaments open for registration right now.</p>
      ) : (
        <ul className="space-y-2">
          {upcoming.map((m) => {
            const at = m.startsAt ? Date.parse(m.startsAt) : NaN;
            const pool = Math.max(m.prizePool, m.guaranteedPrize);
            return (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => onOpen(m.shareCode)}
                  className={`w-full min-h-[56px] flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${row}`}
                >
                  <div className="min-w-0 flex-1">
                    <div className={`flex items-center gap-1.5 text-sm font-semibold truncate ${head}`}>
                      <span className="truncate">{m.name}</span>
                      {m.isPasscodeProtected && <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                    </div>
                    <div className={`flex flex-wrap items-center gap-x-2.5 text-[11px] ${sub}`}>
                      <span className={`inline-flex items-center gap-1 font-medium ${onDark ? 'text-amber-300' : 'text-amber-600 dark:text-amber-300'}`}>
                        <CalendarClock className="w-3 h-3" />
                        {Number.isFinite(at) ? (at - now > 0 ? `in ${formatPokerCountdown(at - now)}` : 'starting…') : 'Starts when full'}
                      </span>
                      <span>{m.buyIn > 0 ? `Buy-in ${usd(m.buyIn)}` : 'Free'}</span>
                      <span>Prize {usd(pool)}</span>
                      <span>{m.registeredCount}/{m.maxPlayers}</span>
                    </div>
                  </div>
                  <span className="shrink-0 inline-flex items-center gap-0.5 px-3 py-2 text-xs font-bold rounded-lg bg-amber-500 text-slate-950">
                    Join <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
