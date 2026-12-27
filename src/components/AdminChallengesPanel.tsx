import { useCallback, useEffect, useMemo, useState } from 'react';
import { Trophy } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { gameDisplayName } from '../lib/betDisplay';
import { HOURGINALS_GAMES } from '../data/hourginals';
import { getStudioGameList } from './HomeGameGrids';

interface AdminChallenge {
  id: string;
  game: string;
  targetMultiplier: number;
  minBetUsd: number;
  prizeUsd: number;
  wagerMult: number;
  maxWinners: number;
  startsAt: number;
  endsAt: number | null;
  status: 'active' | 'ended' | 'cancelled';
  createdBy: string;
  winners: { username: string; betId: string; multiplier: number; prizeUsd: number; at: number }[];
}

const card = 'bg-white dark:bg-night-900 border border-slate-200 dark:border-slate-800/80 rounded-xl';
const input = 'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-night-950 px-2 py-1.5 text-sm text-slate-900 dark:text-white';

/** Admin > Challenges: create "first to hit Nx on a game wins $X" challenges and see who won. */
export function AdminChallengesPanel() {
  const [list, setList] = useState<AdminChallenge[] | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const games = useMemo(() => {
    const seen = new Set<string>();
    const out: { id: string; name: string }[] = [];
    for (const g of HOURGINALS_GAMES) if (g.appGame && !seen.has(g.appGame)) { seen.add(g.appGame); out.push({ id: g.appGame, name: g.name }); }
    for (const g of getStudioGameList()) if (!seen.has(g.game) && g.game !== 'ludo') { seen.add(g.game); out.push({ id: g.game, name: g.name }); }
    return out;
  }, []);
  const [form, setForm] = useState({ game: games[0]?.id ?? '', targetMultiplier: '100', minBetUsd: '0.20', prizeUsd: '10', maxWinners: '1', wagerMult: '0', durationHours: '24' });

  const load = useCallback(async () => {
    try {
      setList((await apiRequest<{ challenges: AdminChallenge[] }>('/api/admin/challenges')).challenges);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not load challenges.' });
    }
  }, []);
  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 20_000);
    return () => window.clearInterval(t);
  }, [load]);

  const create = async () => {
    const total = Number(form.prizeUsd) * Number(form.maxWinners);
    if (!window.confirm(`Start this challenge? Up to $${total.toFixed(2)} in prizes will be paid automatically to the winners.`)) return;
    setBusy(true);
    setMsg(null);
    try {
      await apiRequest('/api/admin/challenges', { method: 'POST', body: JSON.stringify(form) });
      setMsg({ ok: true, text: 'Challenge started. Players see it in the lobby now.' });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not create it.' });
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (c: AdminChallenge) => {
    if (!window.confirm(`Cancel the ${gameDisplayName(c.game)} ${c.targetMultiplier}x challenge? Prizes already paid stay paid.`)) return;
    try {
      await apiRequest(`/api/admin/challenges/${c.id}/cancel`, { method: 'POST' });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not cancel it.' });
    }
  };

  const field = (key: keyof typeof form, label: string, extra: Record<string, string> = {}) => (
    <label className="block text-xs text-slate-600 dark:text-slate-400">
      {label}
      <input id={`challenge-${key}`} className={input} type="number" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...extra} />
    </label>
  );

  return (
    <div className="space-y-4" data-testid="admin-challenges">
      <div className={`${card} p-4 space-y-3`}>
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Trophy className="w-4 h-4 text-amber-500" /> New challenge
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <label className="block text-xs text-slate-600 dark:text-slate-400 col-span-2">
            Game
            <select id="challenge-game" className={input} value={form.game} onChange={(e) => setForm({ ...form, game: e.target.value })}>
              {games.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </label>
          {field('targetMultiplier', 'Target multiplier (x)', { step: '0.01', min: '1.01' })}
          {field('minBetUsd', 'Minimum bet ($)', { step: '0.01', min: '0.01' })}
          {field('prizeUsd', 'Prize each ($)', { step: '0.01', min: '0.01' })}
          {field('maxWinners', 'Number of prizes', { step: '1', min: '1', max: '100' })}
          {field('wagerMult', 'Wager on prize (0 = Main Wallet)', { step: '1', min: '0' })}
          {field('durationHours', 'Length in hours (empty = no end)', { step: '1', min: '1' })}
        </div>
        <p className="text-xs text-slate-500">Only main-wallet bets count, each player can win once, and admin accounts can't win. Prizes are paid the moment a bet qualifies.</p>
        <button type="button" disabled={busy || !form.game} onClick={() => void create()} className="rounded-lg px-3 py-1.5 text-xs font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 disabled:opacity-50 cursor-pointer">
          Start challenge
        </button>
        {msg && <p className={`text-xs ${msg.ok ? 'text-emerald-600' : 'text-rose-600'}`}>{msg.text}</p>}
      </div>

      <div className={`${card} divide-y divide-slate-200 dark:divide-slate-800`}>
        {!list ? (
          <p className="p-4 text-xs text-slate-500">Loading…</p>
        ) : list.length === 0 ? (
          <p className="p-4 text-xs text-slate-500">No challenges yet.</p>
        ) : (
          list.map((c) => (
            <div key={c.id} className="p-3 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-white">
                  {gameDisplayName(c.game)} · {c.targetMultiplier}x · ${c.minBetUsd}+ · ${c.prizeUsd} × {c.maxWinners}
                </span>
                <span className={c.status === 'active' ? 'text-emerald-600' : 'text-slate-500'}>
                  {c.status === 'active' ? `Open, ${c.maxWinners - c.winners.length} left` : c.status === 'ended' ? 'Ended' : 'Cancelled'}
                </span>
              </div>
              <div className="text-slate-500">
                Started {new Date(c.startsAt).toLocaleString()}
                {c.endsAt ? `, ends ${new Date(c.endsAt).toLocaleString()}` : ', no end time'}
              </div>
              {c.winners.map((w) => (
                <div key={w.betId} className="text-slate-700 dark:text-slate-300">
                  {w.username} hit {w.multiplier}x (bet {w.betId}) and got ${w.prizeUsd.toFixed(2)}
                </div>
              ))}
              {c.status === 'active' && (
                <button type="button" onClick={() => void cancel(c)} className="text-rose-600 hover:underline cursor-pointer">
                  Cancel challenge
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
