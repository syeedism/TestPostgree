/**
 * Self-service limits: rules only, no storage, so they can be tested on their own.
 *
 * - Deposit limit and loss limit: a USD amount per day, week or month (rolling 24 hours, 7 days or 30 days).
 *   Setting or lowering a limit counts at once. Raising or removing one waits 24 hours, so a player
 *   can't undo a limit in the heat of the moment.
 * - Take a break: 24 hours, 7 days or 30 days. Self-exclusion: 6 months, 1 year or permanent.
 *   Neither can be ended early by the player. During either, the player can sign in and withdraw,
 *   but can't bet or deposit.
 * - Loss = stake minus payout, summed over the window (wins count against losses).
 */

export type LimitPeriod = 'day' | 'week' | 'month';
export const PERIOD_MS: Record<LimitPeriod, number> = {
  day: 24 * 3600_000,
  week: 7 * 24 * 3600_000,
  month: 30 * 24 * 3600_000,
};
export const PERIOD_LABEL: Record<LimitPeriod, string> = { day: 'day', week: 'week', month: 'month' };

/** Raising or removing a limit waits this long. */
export const RAISE_DELAY_MS = 24 * 3600_000;

export type BreakChoice = '24h' | '7d' | '30d';
export type ExclusionChoice = '6m' | '1y' | 'permanent';
export const BREAK_MS: Record<BreakChoice, number> = {
  '24h': 24 * 3600_000,
  '7d': 7 * 24 * 3600_000,
  '30d': 30 * 24 * 3600_000,
};
export const EXCLUSION_MS: Record<ExclusionChoice, number | null> = {
  '6m': 182 * 24 * 3600_000,
  '1y': 365 * 24 * 3600_000,
  permanent: null,
};

export const LIMIT_MIN_USD = 1;
export const LIMIT_MAX_USD = 1_000_000;

export interface MoneyLimit {
  amountUsd: number;
  period: LimitPeriod;
}

/** A limit change that waits RAISE_DELAY_MS. `next: null` removes the limit. */
export interface PendingLimit {
  next: MoneyLimit | null;
  appliesAt: number;
}

export interface PlayerLimits {
  userId: string;
  deposit: MoneyLimit | null;
  depositPending: PendingLimit | null;
  loss: MoneyLimit | null;
  lossPending: PendingLimit | null;
  /** End of a break, in ms. */
  breakUntil: number | null;
  /** End of a self-exclusion, in ms; Infinity for permanent. */
  excludedUntil: number | null;
  updatedAt: number;
}

export function emptyLimits(userId: string, now = Date.now()): PlayerLimits {
  return { userId, deposit: null, depositPending: null, loss: null, lossPending: null, breakUntil: null, excludedUntil: null, updatedAt: now };
}

export function parsePeriod(v: unknown): LimitPeriod | null {
  return v === 'day' || v === 'week' || v === 'month' ? v : null;
}

/** Reads `{ amountUsd, period }` or null (remove). Throws a player-facing message on bad input. */
export function parseMoneyLimit(v: unknown): MoneyLimit | null {
  if (v === null) return null;
  if (!v || typeof v !== 'object') throw new Error('Choose an amount and a period.');
  const o = v as Record<string, unknown>;
  const period = parsePeriod(o['period']);
  const amount = Number(o['amountUsd']);
  if (!period) throw new Error('Choose day, week or month.');
  if (!Number.isFinite(amount) || amount < LIMIT_MIN_USD || amount > LIMIT_MAX_USD) {
    throw new Error(`Enter an amount from $${LIMIT_MIN_USD} to $${LIMIT_MAX_USD.toLocaleString('en-US')}.`);
  }
  return { amountUsd: Math.round(amount * 100) / 100, period };
}

/**
 * True when `next` never lets more through than `current` in any rolling window: the same or a smaller
 * amount over the same or a longer period. Removing a limit is never stricter.
 */
export function isStricter(current: MoneyLimit | null, next: MoneyLimit | null): boolean {
  if (next === null) return current === null;
  if (current === null) return true;
  return next.amountUsd <= current.amountUsd && PERIOD_MS[next.period] >= PERIOD_MS[current.period];
}

/** Applies pending changes whose time has come. Returns true when something changed. */
export function applyDuePending(l: PlayerLimits, now = Date.now()): boolean {
  let changed = false;
  if (l.depositPending && l.depositPending.appliesAt <= now) {
    l.deposit = l.depositPending.next;
    l.depositPending = null;
    changed = true;
  }
  if (l.lossPending && l.lossPending.appliesAt <= now) {
    l.loss = l.lossPending.next;
    l.lossPending = null;
    changed = true;
  }
  if (l.breakUntil !== null && l.breakUntil <= now) {
    l.breakUntil = null;
    changed = true;
  }
  if (l.excludedUntil !== null && l.excludedUntil <= now) {
    l.excludedUntil = null;
    changed = true;
  }
  if (changed) l.updatedAt = now;
  return changed;
}

/** Sets or changes one limit: stricter counts at once, looser waits RAISE_DELAY_MS. */
export function changeLimit(l: PlayerLimits, which: 'deposit' | 'loss', next: MoneyLimit | null, now = Date.now()): 'now' | 'later' | 'same' {
  const current = l[which];
  const pendingKey = which === 'deposit' ? 'depositPending' : 'lossPending';
  if (sameLimit(current, next)) {
    l[pendingKey] = null;
    l.updatedAt = now;
    return 'same';
  }
  if (isStricter(current, next)) {
    l[which] = next;
    l[pendingKey] = null;
    l.updatedAt = now;
    return 'now';
  }
  l[pendingKey] = { next, appliesAt: now + RAISE_DELAY_MS };
  l.updatedAt = now;
  return 'later';
}

function sameLimit(a: MoneyLimit | null, b: MoneyLimit | null): boolean {
  if (a === null || b === null) return a === b;
  return a.amountUsd === b.amountUsd && a.period === b.period;
}

/** Starts a break or self-exclusion. A shorter one never shortens one already running. */
export function startPause(l: PlayerLimits, kind: 'break' | 'exclusion', choice: string, now = Date.now()): number {
  if (kind === 'break') {
    const ms = BREAK_MS[choice as BreakChoice];
    if (!ms) throw new Error('Choose 24 hours, 7 days or 30 days.');
    const until = now + ms;
    l.breakUntil = Math.max(l.breakUntil ?? 0, until);
    l.updatedAt = now;
    return l.breakUntil;
  }
  if (!(choice in EXCLUSION_MS)) throw new Error('Choose 6 months, 1 year or permanent.');
  const ms = EXCLUSION_MS[choice as ExclusionChoice];
  const until = ms === null ? Number.POSITIVE_INFINITY : now + ms;
  l.excludedUntil = Math.max(l.excludedUntil ?? 0, until);
  l.updatedAt = now;
  return l.excludedUntil;
}

/** Hour buckets of amounts (loss or deposits): hour index -> USD. */
export type HourBuckets = Map<number, number>;
export const hourOf = (ms: number) => Math.floor(ms / 3600_000);

export function addToBuckets(b: HourBuckets, atMs: number, usd: number): void {
  if (!Number.isFinite(usd) || usd === 0) return;
  const h = hourOf(atMs);
  b.set(h, (b.get(h) || 0) + usd);
}

/** Sum over the rolling window that ends now. Drops buckets older than a month. */
export function windowSum(b: HourBuckets | undefined, period: LimitPeriod, now = Date.now()): number {
  if (!b) return 0;
  const from = hourOf(now - PERIOD_MS[period]);
  const oldest = hourOf(now - PERIOD_MS.month) - 1;
  let sum = 0;
  for (const [h, v] of b) {
    if (h < oldest) b.delete(h);
    else if (h > from) sum += v;
  }
  return Math.round(sum * 100) / 100;
}

function fmtUsd(n: number): string {
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function untilText(ms: number): string {
  if (!Number.isFinite(ms)) return 'permanently';
  return `until ${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/** Why this player can't place a bet of `betUsd` right now, or null. */
export function playBlockReason(l: PlayerLimits | undefined, lossBuckets: HourBuckets | undefined, betUsd: number, now = Date.now()): string | null {
  if (!l) return null;
  applyDuePending(l, now);
  if (l.excludedUntil !== null && l.excludedUntil > now) {
    return `You chose to self-exclude ${untilText(l.excludedUntil)}. You can still sign in and withdraw.`;
  }
  if (l.breakUntil !== null && l.breakUntil > now) {
    return `You're on a break ${untilText(l.breakUntil)}. You can still sign in and withdraw.`;
  }
  if (l.loss) {
    const lost = windowSum(lossBuckets, l.loss.period, now);
    const left = Math.round((l.loss.amountUsd - lost) * 100) / 100;
    if (left <= 0) {
      return `You've reached your loss limit of ${fmtUsd(l.loss.amountUsd)} per ${PERIOD_LABEL[l.loss.period]}. It frees up as older bets leave the ${PERIOD_LABEL[l.loss.period]}.`;
    }
    if (Number.isFinite(betUsd) && betUsd > left) {
      return `This bet is more than the ${fmtUsd(left)} left in your loss limit for this ${PERIOD_LABEL[l.loss.period]}.`;
    }
  }
  return null;
}

/** Why this player can't deposit `usd` (0 = any) right now, or null. */
export function depositBlockReason(l: PlayerLimits | undefined, depositBuckets: HourBuckets | undefined, usd: number, now = Date.now()): string | null {
  if (!l) return null;
  applyDuePending(l, now);
  if (l.excludedUntil !== null && l.excludedUntil > now) {
    return `You chose to self-exclude ${untilText(l.excludedUntil)}, so deposits are off.`;
  }
  if (l.breakUntil !== null && l.breakUntil > now) {
    return `You're on a break ${untilText(l.breakUntil)}, so deposits are off.`;
  }
  if (l.deposit) {
    const done = windowSum(depositBuckets, l.deposit.period, now);
    const left = Math.round((l.deposit.amountUsd - done) * 100) / 100;
    if (left <= 0) {
      return `You've reached your deposit limit of ${fmtUsd(l.deposit.amountUsd)} per ${PERIOD_LABEL[l.deposit.period]}.`;
    }
    if (Number.isFinite(usd) && usd > left) {
      return `This deposit is more than the ${fmtUsd(left)} left in your deposit limit for this ${PERIOD_LABEL[l.deposit.period]}.`;
    }
  }
  return null;
}

/** What the player sees in Security. `Infinity` goes over JSON as null with a `permanent` flag. */
export function limitsForClient(l: PlayerLimits, lossBuckets: HourBuckets | undefined, depositBuckets: HourBuckets | undefined, now = Date.now()) {
  applyDuePending(l, now);
  return {
    deposit: l.deposit,
    depositPending: l.depositPending,
    depositUsedUsd: l.deposit ? windowSum(depositBuckets, l.deposit.period, now) : null,
    loss: l.loss,
    lossPending: l.lossPending,
    lossUsedUsd: l.loss ? windowSum(lossBuckets, l.loss.period, now) : null,
    breakUntil: l.breakUntil,
    excludedUntil: l.excludedUntil !== null && Number.isFinite(l.excludedUntil) ? l.excludedUntil : null,
    excludedPermanently: l.excludedUntil === Number.POSITIVE_INFINITY,
  };
}

/** Infinity can't go into a bigint column; store permanent as this. */
export const PERMANENT_MS = 8_640_000_000_000_000;
export const toStoredMs = (v: number | null) => (v === null ? null : Number.isFinite(v) ? Math.round(v) : PERMANENT_MS);
export const fromStoredMs = (v: unknown) => (v === null || v === undefined ? null : Number(v) >= PERMANENT_MS ? Number.POSITIVE_INFINITY : Number(v));
