import { useCallback, useEffect, useState } from 'react';
import { Copy, Gift, XCircle } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ClientUser } from '../types';

interface MyCode {
  id: string;
  code: string;
  amountUsdt: number;
  maxUses: number;
  claimed: number;
  note?: string;
  status: 'active' | 'paused' | 'expired' | 'fully_claimed' | 'refunded';
  expiresAt: number | null;
  createdAt: number;
  wagerMultiplier: number;
  claims: { username: string; claimedAt: number }[];
}

interface Limits {
  enabled: boolean;
  maxTotalUsd: number;
  maxUses: number;
  dailyCapUsd: number;
  wagerMultiplier: number;
  expiryHours: number;
}

const STATUS_LABEL: Record<MyCode['status'], string> = {
  active: 'Active',
  paused: 'Paused',
  expired: 'Expired',
  fully_claimed: 'All claimed',
  refunded: 'Refunded',
};

interface Props {
  onUserUpdate: (user: ClientUser) => void;
  refreshTick?: number;
}

export function UserCashCodesCard({ onUserUpdate, refreshTick = 0 }: Props) {
  const [limits, setLimits] = useState<Limits | null>(null);
  const [codes, setCodes] = useState<MyCode[]>([]);
  const [amount, setAmount] = useState('1');
  const [uses, setUses] = useState('5');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<{ limits: Limits; codes: MyCode[] }>('/api/cash-codes/mine');
      setLimits(res.limits);
      setCodes(res.codes);
    } catch {
      // keep previous state
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshTick]);

  const total = Math.round((Number(amount) || 0) * (Math.trunc(Number(uses)) || 0) * 100) / 100;

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await apiRequest<{ code: MyCode; user: ClientUser }>('/api/cash-codes/create', {
        method: 'POST',
        body: JSON.stringify({ amountUsdt: Number(amount), uses: Number(uses), note }),
      });
      onUserUpdate(res.user);
      setNote('');
      setMsg({ ok: true, text: `Created ${res.code.code}. $${total.toFixed(2)} was locked from your Main Wallet. Share the code!` });
      void load();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not create code.' });
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (c: MyCode) => {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await apiRequest<{ refunded: number; user: ClientUser }>(
        `/api/cash-codes/mine/${encodeURIComponent(c.id)}/cancel`,
        { method: 'POST', body: JSON.stringify({}) }
      );
      onUserUpdate(res.user);
      setMsg({ ok: true, text: `Cancelled ${c.code}. $${res.refunded.toFixed(2)} returned to your Main Wallet.` });
      void load();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not cancel code.' });
    } finally {
      setBusy(false);
    }
  };

  const copy = (code: string) => {
    void navigator.clipboard?.writeText(code).then(
      () => setMsg({ ok: true, text: `Copied ${code}` }),
      () => undefined
    );
  };

  if (!limits || !limits.enabled) return null;

  const input =
    'w-full bg-slate-50 dark:bg-night-950 border border-slate-300 dark:border-white/[0.12] rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-yellow-400';

  return (
    <div className="wallet-themed-surface border rounded-xl p-4 sm:p-5 space-y-4">
      <div className="space-y-1">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <Gift className="w-4 h-4 text-yellow-500" />
          <span>Create a Cash Code</span>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Send USDT to friends with a code. The full amount is locked from your Main Wallet and unclaimed funds are
          returned if the code is cancelled or expires ({limits.expiryHours}h).{' '}
          {limits.wagerMultiplier > 0
            ? `Claims land in the claimer's Bonus Wallet with ${limits.wagerMultiplier}x wager.`
            : 'Claims go straight to the claimer’s Main Wallet.'}{' '}
          Limit: ${limits.maxTotalUsd.toFixed(2)} per code, ${limits.dailyCapUsd.toFixed(2)} per 24h, up to {limits.maxUses} claims.
        </p>
      </div>

      <form onSubmit={create} className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_2fr_auto] gap-2.5 items-end">
        <label className="text-[11px] text-slate-600 dark:text-slate-400">
          Amount per claim (USDT)
          <input type="number" min="0.1" step="0.1" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${input} mt-1`} />
        </label>
        <label className="text-[11px] text-slate-600 dark:text-slate-400">
          Number of claims
          <input type="number" min="1" max={limits.maxUses} step="1" value={uses} onChange={(e) => setUses(e.target.value)} className={`${input} mt-1`} />
        </label>
        <label className="col-span-2 sm:col-span-1 text-[11px] text-slate-600 dark:text-slate-400">
          Note (optional)
          <input type="text" maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} className={`${input} mt-1`} />
        </label>
        <button
          type="submit"
          disabled={busy || total <= 0}
          className="col-span-2 sm:col-span-1 px-4 py-2.5 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-bold text-xs whitespace-nowrap cursor-pointer disabled:opacity-50"
        >
          Lock ${total.toFixed(2)} &amp; Create
        </button>
      </form>

      {msg && (
        <div className={`text-xs font-mono ${msg.ok ? 'text-blue-600 dark:text-blue-400' : 'text-red-600 dark:text-red-400'}`}>
          {msg.text}
        </div>
      )}

      {codes.length > 0 && (
        <div className="divide-y divide-slate-200 dark:divide-white/[0.06] border border-slate-200 dark:border-white/[0.09] rounded-lg overflow-hidden">
          {codes.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-slate-900 dark:text-white">{c.code}</span>
                  <button type="button" onClick={() => copy(c.code)} aria-label="Copy code" className="text-slate-500 hover:text-yellow-500 cursor-pointer">
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full border border-slate-300 dark:border-white/15 text-slate-600 dark:text-slate-300">
                    {STATUS_LABEL[c.status]}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                  ${c.amountUsdt.toFixed(2)} x {c.maxUses} · claimed {c.claimed}/{c.maxUses}
                  {c.claims.length > 0 ? ` (${c.claims.slice(0, 3).map((x) => x.username).join(', ')}${c.claims.length > 3 ? '…' : ''})` : ''}
                </div>
              </div>
              {(c.status === 'active' || c.status === 'paused' || c.status === 'expired' || c.status === 'fully_claimed') && c.status !== 'fully_claimed' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void cancel(c)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-400/50 text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer disabled:opacity-50"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Cancel &amp; refund
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
