import { useEffect, useState } from 'react';
import { CloudRain, Gift, Users } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { adminRainShare, loadAdminRain, type AdminRainRound, type AdminRainSettings } from '../lib/adminRain';
import type { ClientUser } from '../types';
import { RainJoinNeeds } from './RainJoinNeeds';
import { refreshRainRules, useRainRuleProgress } from '../lib/rainRules';

const DEFAULTS: AdminRainSettings = { potUsd: 10, durationMinutes: 10, minBalanceUsd: 0, minWagerUsd: 0, lookbackDays: 7, minOdd: 1.2, maxJoiners: 0, title: 'Admin Rain' };

const input = 'w-full rounded-lg border border-slate-300 dark:border-[var(--hd-line)] bg-white dark:bg-night-950 px-2 py-1.5 text-xs text-slate-900 dark:text-white font-mono tabular-nums';
const label = 'block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5';
const primary = 'w-full rounded-lg bg-violet-600 hover:bg-violet-500 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-50';

function countdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

/** Who may join, in plain words. */
export function adminRainRules(r: AdminRainRound['adminRain']): string {
  const parts = [
    r.minBalanceUsd > 0 ? `$${r.minBalanceUsd.toFixed(2)}+ in wallet` : '',
    r.minWagerUsd > 0 ? `$${r.minWagerUsd.toLocaleString()} wagered at ${r.minOdd.toFixed(2)}x+ in ${r.lookbackDays} days` : '',
    r.maxJoiners > 0 ? `first ${r.maxJoiners} players` : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'Everyone signed in';
}

/** The setup form only the admin sees: pot, how long, who qualifies. */
function StartForm() {
  const [f, setF] = useState<AdminRainSettings>(DEFAULTS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const num = (k: keyof AdminRainSettings) => (e: React.ChangeEvent<HTMLInputElement>) => setF((v) => ({ ...v, [k]: e.target.value === '' ? 0 : Number(e.target.value) }));
  const start = async () => {
    const who = adminRainRules(f);
    if (!window.confirm(`Start "${f.title}"?\n$${Number(f.potUsd).toFixed(2)} split equally between everyone who joins in the next ${f.durationMinutes} min.\nWho can join: ${who}.\nPaid to Rain Wallets with 3x wager.`)) return;
    setBusy(true);
    setError('');
    try {
      await apiRequest('/api/admin/rain/admin/start', { method: 'POST', body: JSON.stringify(f) });
      await loadAdminRain();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the rain.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2" data-testid="admin-rain-form">
      <div>
        <label className={label} htmlFor="ar-title">Name shown to players</label>
        <input id="ar-title" maxLength={60} value={f.title} onChange={(e) => setF((v) => ({ ...v, title: e.target.value }))} className={`${input} font-sans`} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className={label} htmlFor="ar-pot">Pot (USD)</label>
          <input id="ar-pot" type="number" min={0.01} step={0.5} value={f.potUsd} onChange={num('potUsd')} className={input} />
        </div>
        <div>
          <label className={label} htmlFor="ar-min">Open for (minutes)</label>
          <input id="ar-min" type="number" min={1} max={1440} value={f.durationMinutes} onChange={num('durationMinutes')} className={input} />
        </div>
        <div>
          <label className={label} htmlFor="ar-bal">Min balance (USD)</label>
          <input id="ar-bal" type="number" min={0} step={1} value={f.minBalanceUsd} onChange={num('minBalanceUsd')} className={input} />
        </div>
        <div>
          <label className={label} htmlFor="ar-max">Max players (0 = any)</label>
          <input id="ar-max" type="number" min={0} value={f.maxJoiners} onChange={num('maxJoiners')} className={input} />
        </div>
        <div>
          <label className={label} htmlFor="ar-wag">Min wager (USD)</label>
          <input id="ar-wag" type="number" min={0} step={10} value={f.minWagerUsd} onChange={num('minWagerUsd')} className={input} />
        </div>
        <div>
          <label className={label} htmlFor="ar-days">Wager counted over (days)</label>
          <input id="ar-days" type="number" min={1} max={365} value={f.lookbackDays} onChange={num('lookbackDays')} className={input} />
        </div>
      </div>
      <p className="text-[10px] text-slate-500 dark:text-slate-400">Who can join: {adminRainRules(f)}. Bots never join. Paid to Rain Wallets with 3x wager.</p>
      {error && <p className="text-[11px] text-red-600 dark:text-red-400">{error}</p>}
      <button type="button" disabled={busy || !(f.potUsd > 0) || !(f.durationMinutes >= 1)} onClick={() => void start()} className={primary}>
        Start ${Number(f.potUsd || 0).toFixed(2)} Admin Rain
      </button>
    </div>
  );
}

/** The detail area of the Admin tile in the rain dock. */
export function AdminRainPanel({ user, round, onRequireAuth }: { user: ClientUser | null; round: AdminRainRound | null; onRequireAuth: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [blocker, setBlocker] = useState<string | null>(null);
  const rainRules = useRainRuleProgress(user?.id);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const joined = Boolean(user && round?.participants?.some((p) => p.userId === user.id));
  const joiners = round?.participants?.length ?? 0;
  const pot = round?.wagerPotUsd ?? 0;

  // Ask the server once per round whether this player qualifies, so the button can say why not.
  useEffect(() => {
    setNote('');
    if (!user || !round || joined) return setBlocker(null);
    apiRequest<{ blocker: string | null }>('/api/rain/admin/eligibility')
      .then((r) => setBlocker(r.blocker))
      .catch(() => setBlocker(null));
  }, [user?.id, round?.roundId, joined]);

  const join = async () => {
    if (!user) return onRequireAuth();
    setBusy(true);
    setNote('');
    try {
      const r = await apiRequest<{ estimatedUsd: number }>('/api/rain/admin/join', { method: 'POST' });
      setNote(`You're in. About $${r.estimatedUsd.toFixed(4)} each if nobody else joins.`);
      await loadAdminRain();
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not join.');
      void refreshRainRules();
    } finally {
      setBusy(false);
    }
  };
  const end = async (cancel: boolean) => {
    if (!window.confirm(cancel ? 'Cancel this Admin Rain? Nobody gets paid.' : `End it now and pay $${adminRainShare(pot, joiners).toFixed(4)} to each of ${joiners} players?`)) return;
    setBusy(true);
    try {
      await apiRequest('/api/admin/rain/admin/end', { method: 'POST', body: JSON.stringify({ cancel }) });
      await loadAdminRain();
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not end it.');
    } finally {
      setBusy(false);
    }
  };

  if (!round || round.status !== 'LIVE') {
    return (
      <div className="space-y-2" data-testid="admin-rain-panel">
        <div className="flex items-center gap-2">
          <Gift className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
          <span className="text-xs font-semibold text-slate-900 dark:text-white">Admin Rain</span>
        </div>
        {user?.isAdmin ? <StartForm /> : <p className="text-[11px] text-slate-500 dark:text-slate-400">No Admin Rain right now. Watch the chat: the admin starts these by hand.</p>}
      </div>
    );
  }

  const left = round.endsAt - now;
  return (
    <div className="space-y-2.5" data-testid="admin-rain-panel">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <CloudRain className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
          <span className="truncate text-xs font-semibold text-slate-900 dark:text-white">{round.adminRain.title}</span>
        </div>
        <span className="shrink-0 text-[11px] font-mono tabular-nums font-medium text-violet-600 dark:text-violet-400">Ends {countdown(left)}</span>
      </div>
      <div className="grid grid-cols-3 gap-2 text-[11px] bg-white dark:bg-night-950 rounded-lg p-2 border border-slate-200 dark:border-[var(--hd-line)]">
        <div>
          <div className="text-slate-500 dark:text-slate-400">Pot</div>
          <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">${pot.toFixed(2)}</div>
        </div>
        <div>
          <div className="text-slate-500 dark:text-slate-400">Each now</div>
          <div className="font-mono tabular-nums font-semibold text-violet-600 dark:text-violet-400">${adminRainShare(pot, Math.max(1, joiners)).toFixed(4)}</div>
        </div>
        <div className="text-right">
          <div className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1"><Users className="w-3 h-3" />Joiners</div>
          <div className="font-mono tabular-nums font-medium text-emerald-600 dark:text-emerald-400">
            {joiners}
            {round.adminRain.maxJoiners > 0 ? `/${round.adminRain.maxJoiners}` : ''}
          </div>
        </div>
      </div>
      {!(rainRules.admin?.active && adminRainRules(round.adminRain) === 'Everyone signed in') && (
        <p className="text-[10.5px] text-slate-500 dark:text-slate-400">Who can join: {adminRainRules(round.adminRain)}</p>
      )}
      {user && !user.isAdmin && !joined && <RainJoinNeeds progress={rainRules.admin} />}
      {joined ? (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 py-2 text-center text-xs font-semibold text-emerald-700 dark:text-emerald-300">You've joined. Paid when the timer ends.</div>
      ) : (
        <button type="button" disabled={busy || Boolean(user && blocker)} onClick={() => void join()} className={primary} data-testid="admin-rain-join">
          {user ? 'Join Admin Rain' : 'Sign in to join'}
        </button>
      )}
      {!joined && user && blocker && !(rainRules.admin?.active && !rainRules.admin.ok) && <p className="text-[11px] text-amber-700 dark:text-amber-300">{blocker}</p>}
      {note && <p className="text-[11px] text-slate-600 dark:text-slate-300">{note}</p>}
      {user?.isAdmin && (
        <div className="flex gap-2 pt-1">
          <button type="button" disabled={busy} onClick={() => void end(false)} className="flex-1 rounded-lg border border-violet-500/50 py-1.5 text-[11px] font-semibold text-violet-700 dark:text-violet-300 cursor-pointer disabled:opacity-50">End now and pay</button>
          <button type="button" disabled={busy} onClick={() => void end(true)} className="flex-1 rounded-lg border border-slate-300 dark:border-[var(--hd-line)] py-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer disabled:opacity-50">Cancel rain</button>
        </div>
      )}
    </div>
  );
}
