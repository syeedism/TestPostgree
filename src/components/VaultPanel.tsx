import { useCallback, useEffect, useState } from 'react';
import { Loader2, Vault as VaultIcon } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ClientUser } from '../types';

interface Position {
  id: string;
  amountUsd: number;
  unlockAt: number | null;
  createdAt: number;
  closedAt: number | null;
}
interface VaultData {
  open: Position[];
  closed: Position[];
  totalUsd: number;
  minUsd: number;
  minLockMinutes?: number;
  maxLockMinutes?: number;
}

/** Quick picks in minutes: 10 min to 24 h. */
const QUICK_MINUTES = [10, 30, 60, 180, 360, 720, 1440];
const lockLabel = (mins: number) => {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h && m) return `${h} h ${m} min`;
  return h ? `${h} h` : `${m} min`;
};
const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function remaining(ms: number): string {
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${Math.max(1, m)}m`;
}

/** Vault: store Main Wallet funds flexibly or locked for a chosen number of days. */
export function VaultPanel({ mainBalance, onUserUpdate }: { mainBalance: number; onUserUpdate: (u: ClientUser) => void }) {
  const [data, setData] = useState<VaultData | null>(null);
  const [mode, setMode] = useState<'flex' | 'lock'>('flex');
  const [amount, setAmount] = useState('');
  const [hours, setHours] = useState('1');
  const [minutes, setMinutes] = useState('0');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [, setTick] = useState(0);

  const load = useCallback(async () => {
    try {
      setData(await apiRequest<VaultData>('/api/vault'));
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not load the Vault.' });
    }
  }, []);
  useEffect(() => {
    void load();
    const t = window.setInterval(() => setTick((n) => n + 1), 30_000);
    return () => window.clearInterval(t);
  }, [load]);

  const deposit = async () => {
    const n = Number(amount);
    const lockMins = Math.floor(Number(hours || 0)) * 60 + Math.floor(Number(minutes || 0));
    const minLock = data?.minLockMinutes ?? 10;
    const maxLock = data?.maxLockMinutes ?? 1440;
    setMsg(null);
    if (!(n >= (data?.minUsd ?? 1))) return setMsg({ ok: false, text: `Enter at least ${usd(data?.minUsd ?? 1)}.` });
    if (n > mainBalance + 1e-9) return setMsg({ ok: false, text: 'Not enough in your Main wallet.' });
    if (mode === 'lock' && !(lockMins >= minLock && lockMins <= maxLock)) {
      return setMsg({ ok: false, text: `Choose a lock time between ${lockLabel(minLock)} and ${lockLabel(maxLock)}.` });
    }
    const ask =
      mode === 'lock'
        ? `Lock ${usd(n)} for ${lockLabel(lockMins)}? You cannot take it back before then.`
        : `Move ${usd(n)} to the Vault? You can take it back any time.`;
    if (!window.confirm(ask)) return;
    setBusy('dep');
    try {
      const res = await apiRequest<{ user: ClientUser }>('/api/vault/deposit', {
        method: 'POST',
        body: JSON.stringify({ amount: n, lockMinutes: mode === 'lock' ? lockMins : null }),
      });
      onUserUpdate(res.user);
      setAmount('');
      setMsg({ ok: true, text: 'Moved to your Vault.' });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not move the funds.' });
    } finally {
      setBusy(null);
    }
  };

  const withdraw = async (p: Position) => {
    setMsg(null);
    setBusy(p.id);
    try {
      const res = await apiRequest<{ user: ClientUser }>(`/api/vault/${encodeURIComponent(p.id)}/withdraw`, { method: 'POST', body: JSON.stringify({}) });
      onUserUpdate(res.user);
      setMsg({ ok: true, text: `${usd(p.amountUsd)} is back in your Main wallet.` });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not take the funds back.' });
    } finally {
      setBusy(null);
    }
  };

  const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 dark:border-white/[0.12] dark:bg-night-900 dark:text-white';
  const chip = (on: boolean) =>
    `cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold ${on ? 'bg-[var(--wallet-accent)] text-white' : 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200'}`;

  return (
    <section id="wallet-vault" className="mt-4 space-y-3 rounded-2xl border border-[var(--wallet-border)] bg-white/60 p-4 dark:bg-white/[0.03]">
      <div className="flex items-center gap-2">
        <VaultIcon className="h-5 w-5 text-[var(--wallet-accent)]" />
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">Vault</h3>
        <span className="ml-auto font-mono text-xs text-slate-600 dark:text-slate-300">In vault {usd(data?.totalUsd ?? 0)}</span>
      </div>
      <p className="text-[11px] text-slate-600 dark:text-slate-400">
        Store Main Wallet funds. Flexible: take them back any time. Locked: choose 10 minutes to 24 hours; it cannot be taken back until the time is up.
      </p>

      <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-white/[0.06]">
        {(['flex', 'lock'] as const).map((m) => (
          <button key={m} type="button" onClick={() => setMode(m)} className={`cursor-pointer rounded-lg py-2 text-xs font-bold ${mode === m ? 'bg-white text-slate-900 shadow-sm dark:bg-white/15 dark:text-white' : 'text-slate-500'}`}>
            {m === 'flex' ? 'Flexible' : 'Locked'}
          </button>
        ))}
      </div>
      <input type="number" min={0} step="any" placeholder="Amount (USDT)" value={amount} onChange={(e) => setAmount(e.target.value)} className={field} />
      <div className="flex gap-1.5">
        {[25, 50, 100].map((pc) => (
          <button key={pc} type="button" onClick={() => setAmount(String(Math.floor(mainBalance * pc) / 100))} className={chip(false)}>
            {pc}%
          </button>
        ))}
      </div>
      {mode === 'lock' && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Hours
              <input type="number" inputMode="numeric" min={0} max={24} step={1} value={hours} onChange={(e) => setHours(e.target.value)} className={`${field} mt-1`} />
            </label>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Minutes
              <input type="number" inputMode="numeric" min={0} max={59} step={1} value={minutes} onChange={(e) => setMinutes(e.target.value)} className={`${field} mt-1`} />
            </label>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_MINUTES.map((q) => {
              const on = Math.floor(Number(hours || 0)) * 60 + Math.floor(Number(minutes || 0)) === q;
              return (
                <button key={q} type="button" onClick={() => { setHours(String(Math.floor(q / 60))); setMinutes(String(q % 60)); }} className={chip(on)}>
                  {lockLabel(q)}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-500">Lock time: 10 min to 24 h.</p>
        </>
      )}
      <button
        type="button"
        disabled={busy === 'dep'}
        onClick={() => void deposit()}
        className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--wallet-accent)] py-2.5 text-sm font-bold text-white disabled:opacity-50"
      >
        {busy === 'dep' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {mode === 'lock' ? 'Lock in Vault' : 'Move to Vault'}
      </button>
      {msg && <p className={`text-xs ${msg.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>{msg.text}</p>}

      <div className="space-y-2">
        {(data?.open ?? []).length === 0 && <p className="text-xs text-slate-500">Nothing in the Vault yet.</p>}
        {(data?.open ?? []).map((p) => {
          const left = p.unlockAt ? p.unlockAt - Date.now() : 0;
          const locked = left > 0;
          return (
            <div key={p.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-night-900">
              <div className="min-w-0 flex-1">
                <div className="font-mono text-base font-bold text-slate-900 dark:text-white">{usd(p.amountUsd)}</div>
                <div className="text-[11px] text-slate-500">
                  {p.unlockAt ? (locked ? `Locked · ${remaining(left)} left` : 'Unlocked') : 'Flexible'} · stored {new Date(p.createdAt).toLocaleDateString()}
                </div>
              </div>
              <button
                type="button"
                disabled={locked || busy === p.id}
                onClick={() => void withdraw(p)}
                className="shrink-0 cursor-pointer rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-40 dark:bg-white dark:text-slate-900"
              >
                {busy === p.id ? '…' : locked ? 'Locked' : 'Take back'}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
