import { useState } from 'react';
import { Layers, Loader2 } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import type { BetRecord, ClientUser, WalletType } from '../../types';

interface BatchSummary {
  requested: number;
  played: number;
  wins: number;
  losses: number;
  pushes: number;
  totalStake: number;
  totalPayout: number;
  profit: number;
  biggestMultiplier: number;
  stoppedReason: 'done' | 'balance' | 'stop_loss' | 'stop_profit' | 'suspended';
  bet: BetRecord;
  user: ClientUser;
}

const PRESETS = [100, 1_000, 5_000, 10_000, 50_000, 100_000];
const label = (n: number) => (n >= 1000 ? `${n / 1000}k` : String(n));
const money = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const STOP_TEXT: Record<BatchSummary['stoppedReason'], string> = {
  done: 'All bets played.',
  balance: 'Stopped: the wallet ran out of balance.',
  stop_loss: 'Stopped at your loss limit.',
  stop_profit: 'Stopped at your profit target.',
  suspended: 'Stopped: account suspended.',
};

interface Props {
  /** "dice" or a single-shot kit id. */
  kitId: string;
  user: ClientUser | null;
  walletType: WalletType;
  betAmount: number;
  /** Returns the game's current settings, exactly as a single bet would send them. */
  getParams: () => Record<string, unknown>;
  onRequireAuth: () => void;
  onUserUpdate: (u: ClientUser) => void;
  onBetCompleted: (b: BetRecord) => void;
  disabled?: boolean;
}

/** Places many bets of the current game at once (100 up to 100,000) and shows the totals. */
export function BatchBetPanel({ kitId, user, walletType, betAmount, getParams, onRequireAuth, onUserUpdate, onBetCompleted, disabled }: Props) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(1_000);
  const [stopLoss, setStopLoss] = useState('');
  const [stopProfit, setStopProfit] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState<BatchSummary | null>(null);

  const run = async () => {
    if (!user) return onRequireAuth();
    setError('');
    setSummary(null);
    setBusy(true);
    try {
      const res = await apiRequest<BatchSummary>(`/api/games/originals/${kitId}/batch`, {
        method: 'POST',
        body: JSON.stringify({
          walletType,
          betAmount,
          params: getParams(),
          count,
          stopLossUsd: Number(stopLoss) || undefined,
          stopProfitUsd: Number(stopProfit) || undefined,
        }),
      });
      onUserUpdate(res.user);
      onBetCompleted(res.bet);
      setSummary(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The batch failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 dark:border-amber-500/[0.14] dark:bg-[#11100E]">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full cursor-pointer items-center justify-between gap-2 text-xs font-bold text-stone-800 dark:text-stone-100"
      >
        <span className="inline-flex items-center gap-1.5"><Layers className="h-4 w-4 text-amber-500" /> Batch bet</span>
        <span className="font-mono text-[10px] text-stone-500">{open ? 'hide' : 'play 100 – 100k bets at once'}</span>
      </button>
      {open && (
        <div className="mt-2.5 space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((n) => (
              <button
                key={n}
                type="button"
                disabled={busy || disabled}
                onClick={() => setCount(n)}
                className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-bold disabled:opacity-50 ${
                  count === n
                    ? 'border-amber-400/60 bg-gradient-to-r from-amber-500 to-orange-500 text-stone-950'
                    : 'border-stone-300 bg-white text-stone-700 dark:border-amber-500/[0.14] dark:bg-[#1A1815] dark:text-stone-200'
                }`}
              >
                {label(n)}
              </button>
            ))}
            <input
              type="number"
              min={2}
              max={100000}
              value={count}
              disabled={busy || disabled}
              onChange={(e) => setCount(Math.max(0, Math.min(100_000, Math.floor(Number(e.target.value) || 0))))}
              className="w-24 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs font-mono dark:border-amber-500/[0.14] dark:bg-[#1A1815] dark:text-white"
              aria-label="Number of bets"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              min={0}
              placeholder="Stop at loss $ (optional)"
              value={stopLoss}
              disabled={busy || disabled}
              onChange={(e) => setStopLoss(e.target.value)}
              className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs dark:border-amber-500/[0.14] dark:bg-[#1A1815] dark:text-white"
            />
            <input
              type="number"
              min={0}
              placeholder="Stop at profit $ (optional)"
              value={stopProfit}
              disabled={busy || disabled}
              onChange={(e) => setStopProfit(e.target.value)}
              className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs dark:border-amber-500/[0.14] dark:bg-[#1A1815] dark:text-white"
            />
          </div>
          <button
            type="button"
            disabled={busy || disabled || count < 2 || !(betAmount > 0)}
            onClick={() => void run()}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 py-2.5 text-xs font-extrabold text-stone-950 disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {busy ? 'Playing…' : `Play ${count.toLocaleString('en-US')} bets · ${money(betAmount)} each`}
          </button>
          <p className="text-[10px] text-stone-500">
            Each bet is a separate provably fair round with the same settings as above. Total staked up to {money(betAmount * count)}.
          </p>
          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
          {summary && (
            <div className="space-y-1.5 rounded-lg border border-stone-200 bg-white p-2.5 text-xs dark:border-amber-500/[0.14] dark:bg-[#1A1815]">
              <div className={`text-sm font-extrabold ${summary.profit >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                {summary.profit >= 0 ? 'Profit' : 'Loss'} {money(summary.profit)}
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 font-mono text-[11px] text-stone-700 dark:text-stone-300">
                <span>Bets played</span><span className="text-right">{summary.played.toLocaleString('en-US')}</span>
                <span>Wins</span><span className="text-right">{summary.wins.toLocaleString('en-US')}</span>
                <span>Losses</span><span className="text-right">{summary.losses.toLocaleString('en-US')}</span>
                <span>Wagered</span><span className="text-right">{money(summary.totalStake)}</span>
                <span>Paid out</span><span className="text-right">{money(summary.totalPayout)}</span>
                <span>Best hit</span><span className="text-right">{summary.biggestMultiplier.toFixed(2)}×</span>
              </div>
              <div className="text-[10px] text-stone-500">{STOP_TEXT[summary.stoppedReason]}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
