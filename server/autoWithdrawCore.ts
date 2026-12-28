/**
 * Rules for automatic withdrawals on BNB Smart Chain (USDT, USDC and native BNB). Pure, so they can be unit-tested.
 * The hard limits come from the server's environment on purpose: nothing in the admin panel, the
 * assistant or the connector can raise them.
 */
import { BSC_USDC_CONTRACT, BSC_USDT_CONTRACT } from './hdWalletCore.ts';
import type { TransactionRecord } from './types.ts';

export const AUTO_REVIEWER = 'auto-withdraw';

export interface AutoConfig {
  privateKey: string;
  maxUsd: number;
  userDailyUsd: number;
  totalDailyUsd: number;
  minAccountDays: number;
  /** A request waits this long first, so the player can still cancel it. */
  delayMs: number;
}

export function readAutoConfig(env: Record<string, string | undefined>): AutoConfig {
  const num = (raw: string | undefined, fallback: number) => {
    const n = Number(raw);
    return raw && Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  const key = (env.AUTO_WD_PRIVATE_KEY || '').trim();
  return {
    privateKey: /^(0x)?[0-9a-fA-F]{64}$/.test(key) ? (key.startsWith('0x') ? key : `0x${key}`) : '',
    maxUsd: num(env.AUTO_WD_MAX_USD, 10),
    userDailyUsd: num(env.AUTO_WD_USER_DAILY_USD, 20),
    totalDailyUsd: num(env.AUTO_WD_TOTAL_DAILY_USD, 100),
    minAccountDays: num(env.AUTO_WD_MIN_ACCOUNT_DAYS, 3),
    delayMs: 2 * 60_000,
  };
}

export interface Candidate {
  tx: TransactionRecord;
  user: { suspended: boolean; hasDeposited: boolean; createdAt: number } | undefined;
  /** Every withdrawal we know of, used for daily limits and shared payout addresses. */
  history: TransactionRecord[];
  /** Lower-case deposit addresses of all players. */
  depositAddresses: Set<string>;
  enabledSince: number;
  now: number;
  /** One of the player's badges has "withdrawals wait for admin review" turned on (Admin > Badges). */
  badgeReview?: boolean;
}

export type AutoCoin = 'USDT' | 'USDC' | 'BNB';

/** Network tags of the BEP20 withdrawals the worker can pay (see txNetworkTagFor). */
export const AUTO_NETWORKS: Record<string, AutoCoin> = { BEP20: 'USDT', 'USDC·BEP20': 'USDC', 'BNB·BEP20': 'BNB' };

/**
 * The BNB amount quoted to the player when they asked, read back from the request's own text
 * ("… 0.012345 BNB (≈ 7.50 USDT @ $607.5300)"). Null when it is missing or does not add up.
 */
export function quotedBnb(details: string, usdAmount: number): { bnb: string; priceUsd: number } | null {
  const m = /([0-9]+(?:\.[0-9]{1,18})?) BNB \(≈ ([0-9]+(?:\.[0-9]+)?) USDT @ \$([0-9]+(?:\.[0-9]+)?)\)/.exec(details || '');
  if (!m) return null;
  const bnb = Number(m[1]);
  const usd = Number(m[2]);
  const price = Number(m[3]);
  if (!(bnb > 0) || !(price > 0) || !(usd > 0)) return null;
  // The quote must match the amount taken from the balance, and its own price, within a cent or 1%.
  if (Math.abs(usd - usdAmount) > 0.01) return null;
  if (Math.abs(bnb * price - usd) > Math.max(0.01, usd * 0.01)) return null;
  return { bnb: m[1], priceUsd: price };
}

/** Why this request must be paid by hand, or null when it may be paid automatically. */
export function manualReason(c: Candidate, cfg: AutoConfig): string | null {
  const { tx, user, now } = c;
  if (tx.type !== 'withdrawal' || tx.status !== 'pending' || tx.processingAt) return 'not waiting';
  if (tx.createdAt < c.enabledSince) return 'requested before auto withdrawal was turned on';
  if (now - tx.createdAt < cfg.delayMs) return 'too new';
  const coin = AUTO_NETWORKS[tx.network || ''];
  if (!coin) return 'not BEP20';
  const to = (tx.address || '').toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(to) || /^0x0{40}$/.test(to) || to === BSC_USDT_CONTRACT.toLowerCase() || to === BSC_USDC_CONTRACT.toLowerCase()) {
    return 'bad address';
  }
  if (coin === 'BNB' && !quotedBnb(tx.details, Math.abs(tx.amount))) return 'BNB amount could not be read from the request';
  if (c.depositAddresses.has(to)) return 'address is a deposit address on this site';
  if (!user || user.suspended) return 'account is suspended or missing';
  if (c.badgeReview) return 'a badge sends this player to admin review';
  if (!user.hasDeposited) return 'account never deposited';
  if (now - user.createdAt < cfg.minAccountDays * 86_400_000) return 'account is too new';
  const amount = Math.abs(tx.amount);
  if (!(amount > 0) || amount > cfg.maxUsd) return 'above the per-request limit';
  if (c.history.some((t) => t.userId !== tx.userId && (t.address || '').toLowerCase() === to)) {
    return 'another account used this address';
  }
  const day = c.history.filter((t) => t.reviewedBy === AUTO_REVIEWER && (t.processingAt ?? 0) > now - 86_400_000);
  const sum = (rows: TransactionRecord[]) => rows.reduce((s, t) => s + Math.abs(t.amount), 0);
  if (sum(day.filter((t) => t.userId === tx.userId)) + amount > cfg.userDailyUsd + 1e-9) return 'player daily limit';
  if (sum(day) + amount > cfg.totalDailyUsd + 1e-9) return 'site daily limit';
  return null;
}
