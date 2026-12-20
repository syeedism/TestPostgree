import { useCallback, useEffect, useState } from 'react';
import { Percent } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ClientUser } from '../types';

interface PeriodStatus {
  pct: number;
  currentWagerUsd: number;
  currentEstimateUsd: number;
  claimableWagerUsd: number;
  claimableUsd: number;
  periodEndsAt: number;
}

interface RakebackStatus {
  enabled: boolean;
  wagerMultiplier: number;
  maxPayoutUsd: number;
  minClaimUsd: number;
  weekly: PeriodStatus;
  monthly: PeriodStatus;
}

function untilLabel(ts: number): string {
  const ms = Math.max(0, ts - Date.now());
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  return d > 0 ? `${d}d ${h}h` : `${h}h`;
}

export function RakebackCard({ onUserUpdate }: { onUserUpdate: (user: ClientUser) => void }) {
  const [status, setStatus] = useState<RakebackStatus | null>(null);
  const [busy, setBusy] = useState<'weekly' | 'monthly' | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setStatus(await apiRequest<RakebackStatus>('/api/rakeback/status'));
    } catch {
      // keep previous state
    }
  }, []);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(id);
  }, [load]);

  if (!status?.enabled) return null;

  const claim = async (period: 'weekly' | 'monthly') => {
    setBusy(period);
    setMsg(null);
    try {
      const res = await apiRequest<{ amount: number; status: RakebackStatus; user: ClientUser }>(
        '/api/rakeback/claim',
        { method: 'POST', body: JSON.stringify({ period }) }
      );
      setStatus(res.status);
      onUserUpdate(res.user);
      setMsg({
        ok: true,
        text: `Claimed $${res.amount.toFixed(2)} ${period} rakeback${status.wagerMultiplier > 0 ? ` (Bonus Wallet, ${status.wagerMultiplier}x wager)` : ''}.`,
      });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Claim failed.' });
    } finally {
      setBusy(null);
    }
  };

  const rows: { key: 'weekly' | 'monthly'; label: string; s: PeriodStatus }[] = [
    { key: 'weekly', label: 'Weekly rakeback', s: status.weekly },
    { key: 'monthly', label: 'Monthly rakeback', s: status.monthly },
  ];

  return (
    <section
      data-testid="rakeback-card"
      className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-amber-500/[0.14] dark:bg-[#1A1815] sm:p-5"
    >
      <div className="mb-3 flex items-center gap-2">
        <Percent className="h-4 w-4 text-amber-500" />
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">Rakeback</h3>
      </div>
      <p className="mb-3 text-[11px] text-slate-600 dark:text-slate-400">
        Earn a % of everything you wager from your Main and Rain wallets. Bonus Wallet play does not count. Each
        period unlocks when it ends.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {rows.map(({ key, label, s }) => (
          <div key={key} className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/[0.08] dark:bg-[#11100E]">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-200">
              <span>{label}</span>
              <span className="font-mono text-amber-600 dark:text-amber-400">{s.pct}%</span>
            </div>
            <div className="mt-2 text-[11px] font-mono text-slate-600 dark:text-slate-400">
              This period: ${s.currentWagerUsd.toFixed(2)} wagered → ~${s.currentEstimateUsd.toFixed(2)}
              <br />
              Unlocks in {untilLabel(s.periodEndsAt)}
            </div>
            <button
              type="button"
              disabled={busy !== null || s.claimableUsd < Math.max(0.01, status.minClaimUsd)}
              onClick={() => void claim(key)}
              className="mt-3 w-full rounded-lg bg-amber-400 px-3 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy === key ? 'Claiming…' : `Claim $${s.claimableUsd.toFixed(2)}`}
            </button>
          </div>
        ))}
      </div>
      {msg && (
        <p className={`mt-3 text-[11px] font-mono ${msg.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
          {msg.text}
        </p>
      )}
    </section>
  );
}
