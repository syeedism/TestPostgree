import { useCallback, useEffect, useState } from 'react';
import { HandCoins, Loader2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ClientUser } from '../types';

interface PlayerLoan {
  id: string;
  amountUsd: number;
  owedUsd: number;
  reason: string;
  status: 'pending' | 'active' | 'repaid' | 'rejected' | 'cancelled' | 'forgiven';
  requestedAt: number;
  decidedAt: number | null;
  adminNote: string;
  closedAt: number | null;
}

interface LoanState {
  eligible: boolean;
  limits: { minUsd: number; maxUsd: number; reasonChars: number };
  owedUsd: number;
  open: PlayerLoan | null;
  history: PlayerLoan[];
}

const STATUS_TEXT: Record<PlayerLoan['status'], string> = {
  pending: 'Waiting for approval',
  active: 'Unpaid',
  repaid: 'Repaid',
  rejected: 'Declined',
  cancelled: 'Cancelled',
  forgiven: 'Closed by admin',
};

const panel = 'rounded-xl border border-stone-200 bg-white p-5 dark:border-[var(--hd-line)] dark:bg-night-900';
const input =
  'w-full rounded-lg border border-stone-300 bg-stone-50 px-3 py-2 text-sm text-stone-900 focus:border-amber-500 focus:outline-none dark:border-[var(--hd-line)] dark:bg-night-950 dark:text-white';

/** The Loan tab on the home screen. Only DEGEN badge holders see it. */
export function LoanPanel({ user }: { user: ClientUser }) {
  const [state, setState] = useState<LoanState | null>(null);
  const [amount, setAmount] = useState('100');
  const [reason, setReason] = useState('');
  const [repayAmount, setRepayAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setState(await apiRequest<LoanState>('/api/loans/me'));
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not load your loan.' });
    }
  }, []);
  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 30_000);
    return () => window.clearInterval(t);
  }, [load, user.balances?.USDT]);

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, text: ok });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Something went wrong.' });
    } finally {
      setBusy(false);
      void load();
    }
  };

  const amountNum = Number(amount);
  const limits = state?.limits ?? { minUsd: 10, maxUsd: 500, reasonChars: 200 };
  const amountOk = Number.isFinite(amountNum) && amountNum >= limits.minUsd && amountNum <= limits.maxUsd;
  const open = state?.open ?? null;
  const main = user.balances?.USDT ?? 0;

  return (
    <div className="space-y-4" data-testid="loan-panel">
      <div className={`${panel} space-y-3`}>
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <HandCoins className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-stone-900 dark:text-white">
              DEGEN loan <span className="ml-1 rounded border border-amber-500/50 bg-amber-500/15 px-1.5 py-px align-middle text-[10px] font-bold text-amber-700 dark:text-amber-300">DEGEN</span>
            </h2>
            <p className="mt-0.5 text-sm text-stone-600 dark:text-mist-300">
              Borrow ${limits.minUsd} to ${limits.maxUsd} from HourDrop with no interest. The admin approves each request.
            </p>
          </div>
        </div>
        <ul className="grid gap-1.5 text-xs text-stone-600 dark:text-mist-300 sm:grid-cols-2">
          <li>• Approved money goes to your Main Wallet.</li>
          <li>• One loan at a time.</li>
          <li>• Your next deposits repay it automatically.</li>
          <li>• Until it is repaid, you can withdraw or tip only what is above what you owe.</li>
        </ul>
      </div>

      {msg && (
        <div
          role="status"
          className={`rounded-lg border px-3.5 py-2 text-sm ${
            msg.ok ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
          }`}
        >
          {msg.text}
        </div>
      )}

      {state === null ? (
        <div className={`${panel} flex items-center gap-2 text-sm text-stone-500`}>
          <Loader2 className="h-4 w-4 animate-spin" /> Loading...
        </div>
      ) : !state.eligible ? (
        <div className={`${panel} space-y-3 text-center`} data-testid="loan-need-badge">
          <div className="text-base font-bold text-stone-900 dark:text-white">You need the DEGEN badge</div>
          <p className="text-sm text-stone-600 dark:text-mist-300">Only players with the DEGEN badge can take a loan. Contact admin to get it.</p>
          <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('hourdrop:contact-admin'))} className="hd-cta h-10 px-5 text-sm" data-testid="loan-contact-admin">
            Contact admin
          </button>
        </div>
      ) : open?.status === 'active' ? (
        <div className={`${panel} space-y-4`} data-testid="loan-active">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">Borrowed</div>
              <div className="font-mono text-xl font-bold tabular-nums text-stone-900 dark:text-white">${open.amountUsd.toFixed(2)}</div>
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">Left to repay</div>
              <div className="font-mono text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400">${open.owedUsd.toFixed(2)}</div>
            </div>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-stone-200 dark:bg-night-800">
            <div className="h-full bg-emerald-500" style={{ width: `${Math.round(((open.amountUsd - open.owedUsd) / open.amountUsd) * 100)}%` }} />
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <label className="flex-1">
              <span className="mb-1 block text-xs font-semibold text-stone-700 dark:text-mist-200">Repay from Main Wallet (you have ${main.toFixed(2)})</span>
              <input type="number" min={0.01} step="0.01" value={repayAmount} onChange={(e) => setRepayAmount(e.target.value)} placeholder={open.owedUsd.toFixed(2)} className={input} data-testid="loan-repay-amount" />
            </label>
            <button
              type="button"
              disabled={busy || main <= 0}
              onClick={() =>
                void act(
                  () => apiRequest('/api/loans/repay', { method: 'POST', body: JSON.stringify({ amountUsd: Number(repayAmount || open.owedUsd) }) }),
                  'Repayment received.'
                )
              }
              className="hd-cta h-10 px-5 text-sm disabled:opacity-50"
              data-testid="loan-repay"
            >
              Repay
            </button>
          </div>
        </div>
      ) : open?.status === 'pending' ? (
        <div className={`${panel} space-y-3`} data-testid="loan-pending">
          <div className="text-sm text-stone-700 dark:text-mist-200">
            Your request for <b className="font-mono">${open.amountUsd.toFixed(2)}</b> is waiting for the admin to approve it.
          </div>
          {open.reason && <div className="text-xs text-stone-500">Reason: {open.reason}</div>}
          <button
            type="button"
            disabled={busy}
            onClick={() => void act(() => apiRequest(`/api/loans/${open.id}/cancel`, { method: 'POST' }), 'Request cancelled.')}
            className="hd-ghost h-9 px-4 text-sm"
          >
            Cancel request
          </button>
        </div>
      ) : (
        <div className={`${panel} space-y-3`} data-testid="loan-form">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-stone-700 dark:text-mist-200">
              Amount (${limits.minUsd} to ${limits.maxUsd})
            </span>
            <input type="number" min={limits.minUsd} max={limits.maxUsd} step="1" value={amount} onChange={(e) => setAmount(e.target.value)} className={input} data-testid="loan-amount" />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {[50, 100, 250, 500].map((v) => (
              <button key={v} type="button" onClick={() => setAmount(String(v))} className="hd-ghost h-8 px-3 text-xs">
                ${v}
              </button>
            ))}
          </div>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-stone-700 dark:text-mist-200">What it's for (optional)</span>
            <input maxLength={limits.reasonChars} value={reason} onChange={(e) => setReason(e.target.value)} className={input} data-testid="loan-reason" />
          </label>
          <button
            type="button"
            disabled={busy || !amountOk}
            onClick={() =>
              void act(
                () => apiRequest('/api/loans/request', { method: 'POST', body: JSON.stringify({ amountUsd: amountNum, reason }) }),
                'Request sent. You will get a notification when the admin decides.'
              )
            }
            className="hd-cta h-11 w-full text-sm disabled:opacity-50 sm:w-auto sm:px-6"
            data-testid="loan-apply"
          >
            Apply for ${amountOk ? amountNum.toFixed(2) : '...'}
          </button>
        </div>
      )}

      {state && state.history.filter((l) => l.status !== 'pending' && l.status !== 'active').length > 0 && (
        <div className={`${panel} space-y-2`}>
          <div className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">Earlier loans</div>
          <ul className="divide-y divide-stone-200 text-sm dark:divide-[var(--hd-line)]">
            {state.history
              .filter((l) => l.status !== 'pending' && l.status !== 'active')
              .map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-3 py-1.5">
                  <span className="font-mono tabular-nums">${l.amountUsd.toFixed(2)}</span>
                  <span className="text-xs text-stone-500">{new Date(l.requestedAt).toLocaleDateString()}</span>
                  <span className={`text-xs ${l.status === 'repaid' ? 'text-emerald-600 dark:text-emerald-400' : 'text-stone-500'}`}>
                    {STATUS_TEXT[l.status]}
                    {l.status === 'rejected' && l.adminNote ? `: ${l.adminNote}` : ''}
                  </span>
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  );
}
