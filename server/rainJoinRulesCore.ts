/**
 * Extra join rules for each rain (Balance, Wager, Admin), all set by the admin: a minimum number of chat
 * messages, a minimum deposit and a minimum wager, each counted over a period the admin picks.
 * These sit on top of each rain's own settings (balance, wager odds and so on). A value of 0 turns that rule off.
 * Pure helpers only, so they can be tested without a database.
 */

export type RainKind = 'balance' | 'wager' | 'admin';
export const RAIN_KINDS: RainKind[] = ['balance', 'wager', 'admin'];

export interface RainJoinRule {
  /** Chat messages a player must have sent in the last `chatHours` hours. 0 = off. */
  minChatMessages: number;
  chatHours: number;
  /** Approved deposits in USD in the last `depositDays` days (0 days = all time). 0 USD = off. */
  minDepositUsd: number;
  depositDays: number;
  /** Wagered in USD from real wallets (any odds) in the last `wagerDays` days (up to 30). 0 USD = off. */
  minWagerUsd: number;
  wagerDays: number;
}

export const RAIN_JOIN_RULE_DEFAULT: RainJoinRule = {
  minChatMessages: 0,
  chatHours: 24,
  minDepositUsd: 0,
  depositDays: 7,
  minWagerUsd: 0,
  wagerDays: 7,
};

/** Longest chat window the admin can pick (30 days). Chat activity older than this is not kept. */
export const MAX_CHAT_HOURS = 720;
/** Longest wager window (30 days): bet history behind the wager count keeps about a month. */
export const MAX_WAGER_DAYS = 30;

const clamp = (n: unknown, lo: number, hi: number, fallback: number) => {
  const v = Number(n);
  return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback;
};

export function sanitizeRainJoinRule(raw: unknown): RainJoinRule {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = RAIN_JOIN_RULE_DEFAULT;
  return {
    minChatMessages: Math.round(clamp(r.minChatMessages, 0, 10_000, d.minChatMessages)),
    chatHours: Math.round(clamp(r.chatHours, 1, MAX_CHAT_HOURS, d.chatHours)),
    minDepositUsd: Number(clamp(r.minDepositUsd, 0, 1_000_000, d.minDepositUsd).toFixed(2)),
    depositDays: Math.round(clamp(r.depositDays, 0, 365, d.depositDays)),
    minWagerUsd: Number(clamp(r.minWagerUsd, 0, 100_000_000, d.minWagerUsd).toFixed(2)),
    wagerDays: Math.round(clamp(r.wagerDays, 1, MAX_WAGER_DAYS, d.wagerDays)),
  };
}

export const isRainKind = (v: unknown): v is RainKind => v === 'balance' || v === 'wager' || v === 'admin';

export function ruleIsActive(rule: RainJoinRule): boolean {
  return rule.minChatMessages > 0 || rule.minDepositUsd > 0 || rule.minWagerUsd > 0;
}

export interface RainNeed {
  key: 'chat' | 'deposit' | 'wager';
  /** Plain words, e.g. "Send 10 chat messages in the last 24 hours". */
  label: string;
  need: number;
  have: number;
  ok: boolean;
}

export interface RainJoinProgress {
  kind: RainKind;
  active: boolean;
  ok: boolean;
  needs: RainNeed[];
}

const hoursLabel = (h: number) => (h % 24 === 0 ? `${h / 24} day${h === 24 ? '' : 's'}` : `${h} hour${h === 1 ? '' : 's'}`);
const daysLabel = (d: number) => `${d} day${d === 1 ? '' : 's'}`;
const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** What this player still needs. `have` holds the player's own counts for each window. */
export function evaluateRainJoin(
  kind: RainKind,
  rule: RainJoinRule,
  have: { chatMessages: number; depositedUsd: number; wageredUsd: number },
  bypass = false
): RainJoinProgress {
  const needs: RainNeed[] = [];
  if (rule.minChatMessages > 0) {
    needs.push({
      key: 'chat',
      label: `Send ${rule.minChatMessages} chat message${rule.minChatMessages === 1 ? '' : 's'} in the last ${hoursLabel(rule.chatHours)}`,
      need: rule.minChatMessages,
      have: have.chatMessages,
      ok: have.chatMessages >= rule.minChatMessages,
    });
  }
  if (rule.minDepositUsd > 0) {
    needs.push({
      key: 'deposit',
      label: `Deposit ${usd(rule.minDepositUsd)}${rule.depositDays > 0 ? ` in the last ${daysLabel(rule.depositDays)}` : ' in total'}`,
      need: rule.minDepositUsd,
      have: Number(have.depositedUsd.toFixed(2)),
      ok: have.depositedUsd + 1e-9 >= rule.minDepositUsd,
    });
  }
  if (rule.minWagerUsd > 0) {
    needs.push({
      key: 'wager',
      label: `Wager ${usd(rule.minWagerUsd)} in the last ${daysLabel(rule.wagerDays)}`,
      need: rule.minWagerUsd,
      have: Number(have.wageredUsd.toFixed(2)),
      ok: have.wageredUsd + 1e-9 >= rule.minWagerUsd,
    });
  }
  const ok = bypass || needs.every((n) => n.ok);
  return { kind, active: needs.length > 0, ok, needs };
}

/** The first unmet rule as one sentence, or null when the player may join. */
export function rainJoinBlockerText(p: RainJoinProgress): string | null {
  if (p.ok) return null;
  const miss = p.needs.find((n) => !n.ok);
  if (!miss) return null;
  const haveText = miss.key === 'chat' ? `${miss.have}` : usd(miss.have);
  return `To join this rain: ${miss.label} (you have ${haveText}).`;
}

/** Hour bucket for chat activity counting. */
export const hourBucket = (ms: number) => Math.floor(ms / 3_600_000);

/** Messages in the last `hours` hours from hourly buckets. The current partial hour counts in full. */
export function countInWindow(buckets: Map<number, number> | undefined, hours: number, now: number): number {
  if (!buckets) return 0;
  const from = hourBucket(now) - Math.max(1, hours) + 1;
  let sum = 0;
  for (const [h, c] of buckets) if (h >= from) sum += c;
  return sum;
}
