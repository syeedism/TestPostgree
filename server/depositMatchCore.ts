/** Deposit match promo ("200% bonus on your first deposit"). Pure rules, no I/O. */

export interface DepositMatchSettings {
  depositMatchEnabled?: boolean;
  depositMatchPercent?: number;
  depositMatchMinUsd?: number;
  depositMatchMaxBonusUsd?: number;
  depositMatchWagerMult?: number;
}

export interface DepositMatchResult {
  bonusUsd: number;
  wagerUsd: number;
  wagerMult: number;
  percent: number;
}

const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

/** Returns the bonus for a deposit, or null when the promo does not apply. */
export function computeDepositMatch(
  s: DepositMatchSettings | undefined,
  depositUsd: number,
  alreadyClaimed: boolean
): DepositMatchResult | null {
  if (!s?.depositMatchEnabled || alreadyClaimed) return null;
  const percent = Math.max(0, Number(s.depositMatchPercent) || 0);
  const minUsd = Math.max(0, Number(s.depositMatchMinUsd) || 0);
  const cap = Math.max(0, Number(s.depositMatchMaxBonusUsd) || 0);
  const wagerMult = Math.max(0, Number(s.depositMatchWagerMult) || 0);
  if (!Number.isFinite(depositUsd) || depositUsd <= 0 || percent <= 0 || cap <= 0) return null;
  if (depositUsd + 1e-9 < minUsd) return null;
  const bonusUsd = round4(Math.min((depositUsd * percent) / 100, cap));
  if (bonusUsd <= 0) return null;
  return { bonusUsd, wagerUsd: round4(bonusUsd * wagerMult), wagerMult, percent };
}

export interface DepositMatchProposal {
  enabled: boolean;
  percent?: number;
  minUsd?: number;
  maxBonusUsd?: number;
  wagerMult?: number;
}

export const DEPOSIT_MATCH_LIMITS = { maxPercent: 500, maxMinUsd: 100_000, maxBonusUsd: 100_000, maxWager: 100 };

export function validateDepositMatch(
  p: DepositMatchProposal,
  current: DepositMatchSettings
): { ok: true; value: Required<DepositMatchProposal> } | { ok: false; error: string } {
  const num = (v: unknown, fallback: number) => (v === undefined || v === null ? fallback : Number(v));
  const percent = num(p.percent, Number(current.depositMatchPercent) || 0);
  const minUsd = num(p.minUsd, Number(current.depositMatchMinUsd) || 0);
  const maxBonusUsd = num(p.maxBonusUsd, Number(current.depositMatchMaxBonusUsd) || 0);
  const wagerMult = num(p.wagerMult, Number(current.depositMatchWagerMult) || 0);
  if (![percent, minUsd, maxBonusUsd, wagerMult].every(Number.isFinite)) return { ok: false, error: 'All numbers must be valid.' };
  if (p.enabled) {
    if (percent <= 0 || percent > DEPOSIT_MATCH_LIMITS.maxPercent) return { ok: false, error: `Match percent must be between 1 and ${DEPOSIT_MATCH_LIMITS.maxPercent}.` };
    if (maxBonusUsd <= 0 || maxBonusUsd > DEPOSIT_MATCH_LIMITS.maxBonusUsd) return { ok: false, error: 'A maximum bonus per deposit is required (it protects the house).' };
  }
  if (minUsd < 0 || minUsd > DEPOSIT_MATCH_LIMITS.maxMinUsd) return { ok: false, error: 'Minimum deposit is out of range.' };
  if (wagerMult < 0 || wagerMult > DEPOSIT_MATCH_LIMITS.maxWager) return { ok: false, error: `Wager multiplier must be between 0 and ${DEPOSIT_MATCH_LIMITS.maxWager}.` };
  return { ok: true, value: { enabled: Boolean(p.enabled), percent, minUsd, maxBonusUsd, wagerMult } };
}
