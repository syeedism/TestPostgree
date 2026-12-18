// Shared auto bet rules used by every auto-capable game (pure functions, no DOM).

export type AutoBetAdjustMode = 'reset' | 'increase';

export interface AutoBetRules {
  /** What happens to the next bet after a win. */
  onWinMode: AutoBetAdjustMode;
  /** Percent added to the current bet after a win (only used in 'increase' mode). */
  onWinPct: number;
  /** What happens to the next bet after a loss. */
  onLossMode: AutoBetAdjustMode;
  onLossPct: number;
  /** Stop once session profit reaches this amount (0 = off). */
  stopOnWin: number;
  /** Stop once session loss reaches this amount (0 = off). */
  stopOnLoss: number;
}

export const DEFAULT_AUTO_BET_RULES: AutoBetRules = {
  onWinMode: 'reset',
  onWinPct: 0,
  onLossMode: 'reset',
  onLossPct: 0,
  stopOnWin: 0,
  stopOnLoss: 0,
};

function safeNumber(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function sanitizeAutoBetRules(input: Partial<AutoBetRules> | null | undefined): AutoBetRules {
  const raw = input ?? {};
  return {
    onWinMode: raw.onWinMode === 'increase' ? 'increase' : 'reset',
    onWinPct: Math.min(1000, Math.max(0, safeNumber(raw.onWinPct))),
    onLossMode: raw.onLossMode === 'increase' ? 'increase' : 'reset',
    onLossPct: Math.min(1000, Math.max(0, safeNumber(raw.onLossPct))),
    stopOnWin: Math.max(0, safeNumber(raw.stopOnWin)),
    stopOnLoss: Math.max(0, safeNumber(raw.stopOnLoss)),
  };
}

/**
 * Next bet amount after a round.
 * - Reset: back to the base bet.
 * - Increase by N%: current bet x (1 + N/100). 0% keeps the bet unchanged.
 */
export function nextAutoBetAmount(
  baseBet: number,
  currentBet: number,
  won: boolean,
  rules: AutoBetRules
): number {
  const base = Math.max(0.0001, safeNumber(baseBet) || 0.0001);
  const mode = won ? rules.onWinMode : rules.onLossMode;
  const pct = Math.max(0, safeNumber(won ? rules.onWinPct : rules.onLossPct));
  const next = mode === 'reset' ? base : Math.max(0.0001, safeNumber(currentBet)) * (1 + pct / 100);
  return Math.max(0.0001, Math.round(next * 10000) / 10000);
}

/** Returns a human readable reason when the session profit crosses a stop limit. */
export function autoBetStopReason(rules: AutoBetRules, sessionProfit: number): string | null {
  if (rules.stopOnWin > 0 && sessionProfit >= rules.stopOnWin) {
    return `Stop on win reached (+$${sessionProfit.toFixed(2)})`;
  }
  if (rules.stopOnLoss > 0 && sessionProfit <= -rules.stopOnLoss) {
    return `Stop on loss reached (-$${Math.abs(sessionProfit).toFixed(2)})`;
  }
  return null;
}
