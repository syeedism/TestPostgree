import { useEffect, useState } from 'react';
import { HeartHandshake } from 'lucide-react';
import { apiRequest } from '../lib/api';

type Period = 'day' | 'week' | 'month';
type MoneyLimit = { amountUsd: number; period: Period };
type Pending = { next: MoneyLimit | null; appliesAt: number } | null;

/** What GET /api/limits returns. */
export interface LimitsView {
  deposit: MoneyLimit | null;
  depositPending: Pending;
  depositUsedUsd: number | null;
  loss: MoneyLimit | null;
  lossPending: Pending;
  lossUsedUsd: number | null;
  breakUntil: number | null;
  excludedUntil: number | null;
  excludedPermanently: boolean;
}

const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (ms: number) => new Date(ms).toLocaleString();
const PERIODS: { id: Period; label: string }[] = [
  { id: 'day', label: 'per day' },
  { id: 'week', label: 'per week' },
  { id: 'month', label: 'per month' },
];
const BREAKS = [
  { id: '24h', label: '24 hours' },
  { id: '7d', label: '7 days' },
  { id: '30d', label: '30 days' },
];
const EXCLUSIONS = [
  { id: '6m', label: '6 months' },
  { id: '1y', label: '1 year' },
  { id: 'permanent', label: 'Permanently' },
];

const inputCls =
  'rounded-lg border border-stone-300 dark:border-[var(--hd-line)] bg-white dark:bg-night-950 px-2 py-1.5 text-sm text-stone-900 dark:text-white';
const btnCls =
  'px-3 py-1.5 rounded-lg bg-stone-200 hover:bg-stone-300 dark:bg-night-850 dark:hover:bg-night-800 border border-stone-300 dark:border-[var(--hd-line)] text-xs font-semibold text-stone-800 dark:text-white disabled:opacity-40 cursor-pointer';

function LimitRow({
  title,
  text,
  which,
  current,
  pending,
  used,
  busy,
  onSave,
}: {
  title: string;
  text: string;
  which: 'deposit' | 'loss';
  current: MoneyLimit | null;
  pending: Pending;
  used: number | null;
  busy: boolean;
  onSave: (which: 'deposit' | 'loss', next: MoneyLimit | null) => void;
}) {
  const [amount, setAmount] = useState(current ? String(current.amountUsd) : '');
  const [period, setPeriod] = useState<Period>(current?.period ?? 'day');
  useEffect(() => {
    setAmount(current ? String(current.amountUsd) : '');
    setPeriod(current?.period ?? 'day');
  }, [current?.amountUsd, current?.period]);
  const label = PERIODS.find((p) => p.id === current?.period)?.label;
  return (
    <div className="space-y-2" data-testid={`limit-${which}`}>
      <div>
        <div className="text-sm font-semibold text-stone-900 dark:text-white">{title}</div>
        <div className="text-xs text-stone-600 dark:text-stone-400">{text}</div>
      </div>
      {current && used !== null && (
        <div className="text-xs text-stone-700 dark:text-stone-300">
          {usd(used)} of {usd(current.amountUsd)} {label} used.
          <div className="mt-1 h-1.5 rounded-full bg-stone-200 dark:bg-white/10 overflow-hidden">
            <div
              className={`h-full ${used >= current.amountUsd ? 'bg-rose-500' : 'bg-amber-400'}`}
              style={{ width: `${Math.max(0, Math.min(100, (used / current.amountUsd) * 100))}%` }}
            />
          </div>
        </div>
      )}
      {pending && (
        <div className="text-xs text-yellow-700 dark:text-yellow-400">
          {pending.next
            ? `Change to ${usd(pending.next.amountUsd)} ${PERIODS.find((p) => p.id === pending.next!.period)?.label} starts ${when(pending.appliesAt)}.`
            : `Removing this limit takes effect ${when(pending.appliesAt)}.`}
        </div>
      )}
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(which, { amountUsd: Number(amount), period });
        }}
      >
        <span className="text-sm text-stone-600 dark:text-stone-400">$</span>
        <input
          id={`limit-${which}-amount`}
          type="number"
          inputMode="decimal"
          min={1}
          step="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Amount"
          aria-label={`${title} amount in USD`}
          className={`${inputCls} w-28`}
        />
        <select id={`limit-${which}-period`} value={period} onChange={(e) => setPeriod(e.target.value as Period)} className={inputCls} aria-label={`${title} period`}>
          {PERIODS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
        <button type="submit" disabled={busy || !(Number(amount) >= 1)} className={btnCls}>
          {current ? 'Change' : 'Set limit'}
        </button>
        {current && (
          <button type="button" disabled={busy} onClick={() => onSave(which, null)} className={btnCls}>
            Remove
          </button>
        )}
      </form>
    </div>
  );
}

export function LimitsCard() {
  const [view, setView] = useState<LimitsView | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [pause, setPause] = useState<{ kind: 'break' | 'exclusion'; duration: string } | null>(null);
  const [breakChoice, setBreakChoice] = useState('24h');
  const [exclusionChoice, setExclusionChoice] = useState('6m');

  useEffect(() => {
    apiRequest<{ limits: LimitsView }>('/api/limits').then(
      (r) => setView(r.limits),
      () => setError('Could not load your limits.')
    );
  }, []);

  const saveLimit = async (which: 'deposit' | 'loss', next: MoneyLimit | null) => {
    setBusy(true);
    setError('');
    setNote('');
    try {
      const r = await apiRequest<{ limits: LimitsView; outcome: Record<string, string> }>('/api/limits', {
        method: 'POST',
        body: JSON.stringify({ [which]: next }),
      });
      setView(r.limits);
      setNote(
        r.outcome[which] === 'later'
          ? 'Saved. Raising or removing a limit takes 24 hours to start.'
          : r.outcome[which] === 'same'
            ? 'That limit is already set.'
            : 'Saved. Your new limit counts right away.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  const startPause = async () => {
    if (!pause) return;
    setBusy(true);
    setError('');
    setNote('');
    try {
      const r = await apiRequest<{ limits: LimitsView }>('/api/limits/pause', {
        method: 'POST',
        body: JSON.stringify({ ...pause, confirm: true }),
      });
      setView(r.limits);
      setPause(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start it.');
    } finally {
      setBusy(false);
    }
  };

  const now = Date.now();
  const onBreak = view?.breakUntil && view.breakUntil > now ? view.breakUntil : null;
  const excluded = view?.excludedPermanently || (view?.excludedUntil && view.excludedUntil > now);
  const pauseLabel = pause
    ? (pause.kind === 'break' ? BREAKS : EXCLUSIONS).find((c) => c.id === pause.duration)?.label.toLowerCase()
    : '';

  return (
    <div className="bg-white dark:bg-night-900 border border-stone-200 dark:border-[var(--hd-line)] rounded-xl p-5 space-y-5" data-testid="limits-card">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900 dark:text-white">
          <HeartHandshake className="w-4 h-4" /> Limits and breaks
        </h3>
        <p className="text-xs text-stone-600 dark:text-stone-400 mt-1">
          Set your own limits or take time off. Lowering a limit counts right away; raising or removing one takes 24 hours.
        </p>
      </div>

      {(onBreak || excluded) && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-stone-900 dark:text-amber-100">
          {excluded
            ? view?.excludedPermanently
              ? 'You have self-excluded permanently.'
              : `You have self-excluded until ${when(view!.excludedUntil!)}.`
            : `You're on a break until ${when(onBreak!)}.`}{' '}
          You can still sign in and withdraw, but betting and deposits are off. This can't be ended early.
        </div>
      )}

      {!view ? (
        <p className="text-xs text-stone-500 dark:text-stone-400">{error || 'Loading…'}</p>
      ) : (
        <>
          <div className="grid gap-5 sm:grid-cols-2">
            <LimitRow
              title="Deposit limit"
              text="The most you can deposit in a rolling day, week or month."
              which="deposit"
              current={view.deposit}
              pending={view.depositPending}
              used={view.depositUsedUsd}
              busy={busy}
              onSave={saveLimit}
            />
            <LimitRow
              title="Loss limit"
              text="The most you can lose (bets minus winnings) in a rolling day, week or month."
              which="loss"
              current={view.loss}
              pending={view.lossPending}
              used={view.lossUsedUsd}
              busy={busy}
              onSave={saveLimit}
            />
          </div>

          <div className="grid gap-5 sm:grid-cols-2 pt-4 border-t border-stone-200 dark:border-white/[0.08]">
            <div className="space-y-2">
              <div className="text-sm font-semibold text-stone-900 dark:text-white">Take a break</div>
              <div className="text-xs text-stone-600 dark:text-stone-400">Pause betting and deposits for a while.</div>
              <div className="flex flex-wrap items-center gap-2">
                <select id="limits-break" value={breakChoice} onChange={(e) => setBreakChoice(e.target.value)} className={inputCls} aria-label="Break length">
                  {BREAKS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label}
                    </option>
                  ))}
                </select>
                <button type="button" disabled={busy || Boolean(excluded)} onClick={() => setPause({ kind: 'break', duration: breakChoice })} className={btnCls}>
                  Take a break
                </button>
              </div>
            </div>
            <div className="space-y-2">
              <div className="text-sm font-semibold text-stone-900 dark:text-white">Self-exclusion</div>
              <div className="text-xs text-stone-600 dark:text-stone-400">Close betting and deposits for a long time.</div>
              <div className="flex flex-wrap items-center gap-2">
                <select id="limits-exclusion" value={exclusionChoice} onChange={(e) => setExclusionChoice(e.target.value)} className={inputCls} aria-label="Self-exclusion length">
                  {EXCLUSIONS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label}
                    </option>
                  ))}
                </select>
                <button type="button" disabled={busy || Boolean(view.excludedPermanently)} onClick={() => setPause({ kind: 'exclusion', duration: exclusionChoice })} className={btnCls}>
                  Self-exclude
                </button>
              </div>
            </div>
          </div>

          {pause && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 space-y-2" role="dialog" aria-label="Confirm">
              <p className="text-sm text-stone-900 dark:text-white">
                {pause.kind === 'break'
                  ? `Take a break for ${pauseLabel}?`
                  : pause.duration === 'permanent'
                    ? 'Self-exclude permanently?'
                    : `Self-exclude for ${pauseLabel}?`}{' '}
                You won't be able to bet or deposit, and you can't end it early. You can still sign in and withdraw.
              </p>
              <div className="flex gap-2">
                <button type="button" disabled={busy} onClick={() => void startPause()} className="px-3 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold disabled:opacity-40 cursor-pointer">
                  Yes, start it
                </button>
                <button type="button" disabled={busy} onClick={() => setPause(null)} className={btnCls}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          {note && <p className="text-xs text-emerald-700 dark:text-emerald-400">{note}</p>}
          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
          <p className="text-[11px] text-stone-500 dark:text-stone-400">
            If gambling is affecting you, BeGambleAware, GamCare and Gamblers Anonymous offer free support.
          </p>
        </>
      )}
    </div>
  );
}
