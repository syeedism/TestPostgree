import { formatBetUsd, formatMultiplier, gameDisplayName, shortBetId, type SharedBetMeta } from '../lib/betDisplay';
import { openBetLookup } from './BetLookup';

/** Minimal chat card for a shared bet: placed by, bet ID, game, multiplier and result. */
export function SharedBetCard({ bet }: { bet: SharedBetMeta }) {
  return (
    <div
      className={`mt-1 rounded-lg border px-2.5 py-1.5 text-[11px] space-y-0.5 ${
        bet.won
          ? 'border-emerald-500/35 bg-emerald-500/[0.07]'
          : 'border-stone-300 dark:border-white/10 bg-stone-100/60 dark:bg-white/[0.03]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-stone-900 dark:text-white truncate">{gameDisplayName(bet.game)}</span>
        <span
          className={`font-mono font-bold tabular-nums ${
            bet.won ? 'text-emerald-600 dark:text-emerald-400' : 'text-stone-600 dark:text-stone-400'
          }`}
        >
          {formatMultiplier(bet.multiplier)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-2 text-stone-600 dark:text-stone-400">
        <span className="truncate">
          Placed by <span className="font-semibold text-stone-800 dark:text-stone-200">{bet.placedBy}</span>
        </span>
        <button type="button" onClick={() => openBetLookup(bet.betId)} className="font-mono shrink-0 hover:underline hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer" title={bet.betId} aria-label={`Look up bet ${shortBetId(bet.betId)}`}>
          {shortBetId(bet.betId)}
        </button>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-stone-500 dark:text-stone-400">Bet {formatBetUsd(bet.betUsd)}</span>
        <span
          className={`font-mono font-bold tabular-nums ${
            bet.won ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
          }`}
        >
          {bet.won ? `Won ${formatBetUsd(bet.payoutUsd)}` : 'Lost'}
        </span>
      </div>
    </div>
  );
}
