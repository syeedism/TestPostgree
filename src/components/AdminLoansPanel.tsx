import { useCallback, useEffect, useState } from 'react';
import { HandCoins, Loader2 } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface AdminLoan {
  id: string;
  userId: string;
  username: string;
  amountUsd: number;
  owedUsd: number;
  reason: string;
  status: 'pending' | 'active' | 'repaid' | 'rejected' | 'cancelled' | 'forgiven';
  requestedAt: number;
  decidedAt: number | null;
  decidedBy: string | null;
  adminNote: string;
  closedAt: number | null;
}

const STATUS: Record<AdminLoan['status'], [string, string]> = {
  pending: ['Waiting', 'text-amber-600 dark:text-amber-400'],
  active: ['Unpaid', 'text-rose-600 dark:text-rose-400'],
  repaid: ['Repaid', 'text-emerald-600 dark:text-emerald-400'],
  rejected: ['Rejected', 'text-slate-500'],
  cancelled: ['Cancelled', 'text-slate-500'],
  forgiven: ['Forgiven', 'text-slate-500'],
};

const card = 'bg-white dark:bg-night-900 border border-slate-200 dark:border-slate-800/80 rounded-xl';
const btn = 'rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-50';

/** Admin > Loans: approve or reject DEGEN loan requests and see what each player owes. */
export function AdminLoansPanel() {
  const [data, setData] = useState<{ loans: AdminLoan[]; owedTotalUsd: number; pending: number } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [filter, setFilter] = useState<'open' | 'all'>('open');

  const load = useCallback(async () => {
    try {
      setData(await apiRequest('/api/admin/loans'));
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not load loans.' });
    }
  }, []);
  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 20_000);
    return () => window.clearInterval(t);
  }, [load]);

  const decide = async (l: AdminLoan, action: 'approve' | 'reject' | 'forgive') => {
    const question =
      action === 'approve'
        ? `Approve ${l.username}'s loan and pay $${l.amountUsd.toFixed(2)} to their Main Wallet now?`
        : action === 'reject'
          ? `Reject ${l.username}'s $${l.amountUsd.toFixed(2)} loan request?`
          : `Close ${l.username}'s loan and forgive the $${l.owedUsd.toFixed(2)} still owed?`;
    if (!window.confirm(question)) return;
    const note = action === 'approve' ? '' : window.prompt('Note (optional). For a rejection the player sees it.') ?? '';
    setBusyId(l.id);
    setMsg(null);
    try {
      await apiRequest(`/api/admin/loans/${l.id}/${action}`, { method: 'POST', body: JSON.stringify({ note }) });
      setMsg({
        ok: true,
        text:
          action === 'approve'
            ? `Paid $${l.amountUsd.toFixed(2)} to ${l.username}.`
            : action === 'reject'
              ? `Rejected ${l.username}'s request.`
              : `Closed ${l.username}'s loan.`,
      });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not update the loan.' });
    } finally {
      setBusyId(null);
      void load();
    }
  };

  const loans = data?.loans ?? [];
  const pending = loans.filter((l) => l.status === 'pending');
  const active = loans.filter((l) => l.status === 'active');
  const shown = loans;

  return (
    <div className="space-y-4" data-testid="admin-loans">
      <div className={`${card} p-5 space-y-4`}>
        <div className="flex items-center gap-2">
          <HandCoins className="w-4 h-4 text-amber-500" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">DEGEN loans</h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Players with the DEGEN badge can ask for $10 to $500, no interest, one loan at a time. Approving pays the Main Wallet at once. Deposits repay it automatically. Until it is repaid, players can withdraw or tip only what is above what they owe. Give the badge from a player's card.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-night-950 py-2">
            <div className="text-[10px] uppercase tracking-wide text-slate-500">Waiting</div>
            <div className="font-mono text-lg font-bold text-amber-600 dark:text-amber-400">{data?.pending ?? '…'}</div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-night-950 py-2">
            <div className="text-[10px] uppercase tracking-wide text-slate-500">Unpaid loans</div>
            <div className="font-mono text-lg font-bold text-slate-900 dark:text-white">{data ? active.length : '…'}</div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-night-950 py-2">
            <div className="text-[10px] uppercase tracking-wide text-slate-500">Owed in total</div>
            <div className="font-mono text-lg font-bold text-rose-600 dark:text-rose-400">{data ? `$${data.owedTotalUsd.toFixed(2)}` : '…'}</div>
          </div>
        </div>
        {msg && (
          <div
            role="status"
            className={`text-xs rounded-lg px-3.5 py-2 border ${
              msg.ok ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
            }`}
          >
            {msg.text}
          </div>
        )}
      </div>

      <div className={`${card} overflow-hidden`}>
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800/80 text-sm font-semibold text-slate-900 dark:text-white">Requests waiting ({pending.length})</div>
        {data === null ? (
          <div className="px-5 py-6 text-xs text-slate-500 flex items-center gap-2"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading...</div>
        ) : pending.length === 0 ? (
          <div className="px-5 py-6 text-xs text-slate-500">No requests waiting.</div>
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800/70">
            {pending.map((l) => (
              <li key={l.id} className="px-5 py-3 flex flex-wrap items-center gap-3 text-xs" data-testid="admin-loan-pending">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {l.username} <span className="ml-1 font-mono text-amber-600 dark:text-amber-400">${l.amountUsd.toFixed(2)}</span>
                  </div>
                  <div className="text-slate-500">
                    Asked {new Date(l.requestedAt).toLocaleString()}
                    {l.reason ? ` · “${l.reason}”` : ''}
                  </div>
                </div>
                <button type="button" disabled={busyId !== null} onClick={() => void decide(l, 'approve')} className={`${btn} bg-emerald-600 text-white`} data-testid="admin-loan-approve">
                  {busyId === l.id ? 'Working...' : 'Approve and pay'}
                </button>
                <button type="button" disabled={busyId !== null} onClick={() => void decide(l, 'reject')} className={`${btn} border border-rose-500/50 text-rose-600 dark:text-rose-400`} data-testid="admin-loan-reject">
                  Reject
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={`${card} overflow-hidden`}>
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800/80 text-sm font-semibold text-slate-900 dark:text-white">Who owes what ({active.length})</div>
        {active.length === 0 ? (
          <div className="px-5 py-6 text-xs text-slate-500">Nobody owes anything right now.</div>
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800/70">
            {active.map((l) => (
              <li key={l.id} className="px-5 py-3 flex flex-wrap items-center gap-3 text-xs" data-testid="admin-loan-active">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-slate-900 dark:text-white">{l.username}</div>
                  <div className="text-slate-500">
                    Borrowed ${l.amountUsd.toFixed(2)} on {l.decidedAt ? new Date(l.decidedAt).toLocaleDateString() : '…'} · repaid ${(l.amountUsd - l.owedUsd).toFixed(2)}
                  </div>
                </div>
                <div className="font-mono text-sm font-bold text-rose-600 dark:text-rose-400">${l.owedUsd.toFixed(2)} owed</div>
                <button type="button" disabled={busyId !== null} onClick={() => void decide(l, 'forgive')} className={`${btn} border border-slate-400/50 text-slate-600 dark:text-slate-300`}>
                  Close and forgive
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={`${card} overflow-hidden`}>
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between">
          <span className="text-sm font-semibold text-slate-900 dark:text-white">All loans</span>
          <button type="button" onClick={() => setFilter(filter === 'open' ? 'all' : 'open')} className="text-xs font-semibold text-amber-700 dark:text-amber-400 cursor-pointer">
            {filter === 'open' ? 'Show history' : 'Hide history'}
          </button>
        </div>
        {filter === 'all' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-2 font-semibold">Player</th>
                  <th className="py-2 pr-3 font-semibold">Amount</th>
                  <th className="py-2 pr-3 font-semibold">Owed</th>
                  <th className="py-2 pr-3 font-semibold">Asked</th>
                  <th className="py-2 pr-5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                {shown.map((l) => (
                  <tr key={l.id}>
                    <td className="px-5 py-1.5 font-semibold text-slate-900 dark:text-white">{l.username}</td>
                    <td className="py-1.5 pr-3 font-mono">${l.amountUsd.toFixed(2)}</td>
                    <td className="py-1.5 pr-3 font-mono">${l.owedUsd.toFixed(2)}</td>
                    <td className="py-1.5 pr-3 text-slate-500">{new Date(l.requestedAt).toLocaleDateString()}</td>
                    <td className={`py-1.5 pr-5 ${STATUS[l.status][1]}`}>{STATUS[l.status][0]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
