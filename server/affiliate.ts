/**
 * Affiliate / referral program. Admin decides every payout rule in the admin panel:
 *  - % of the referred player's wagers (Main + Rain wallets; Bonus wallet play never counts)
 *  - % of the referred player's deposits (every deposit, or the first one only)
 *  - a flat bonus when the referred player makes a qualifying first deposit
 *  - a per-referral earnings cap and a minimum claim
 * Earnings accrue to the affiliate's pending balance and are claimed by the affiliate
 * (to Main Wallet, or to Bonus Wallet with a wager multiplier).
 */
import crypto from 'node:crypto';
import { upsertTransactionDb, upsertUserDb } from '../src/db/repository.ts';
import { notifyUserWalletUpdated } from './rainEngine.ts';
import { addWalletWagerRequirement, recordTransaction, roundCrypto, saveNow, store } from './store.ts';
import type { AffiliateState, UserRecord } from './types.ts';
import { hasMaintenancePass } from './maintenancePass.ts';

export interface AffiliateSettings {
  enabled: boolean;
  wagerPct: number;
  depositPct: number;
  depositFirstOnly: boolean;
  firstDepositBonusUsd: number;
  minDepositUsd: number;
  /** Max total an affiliate can earn from ONE referred player (0 = no cap). */
  maxPerReferralUsd: number;
  /** 0 = paid to Main Wallet, no wager; >0 = paid to Bonus Wallet with this wager multiplier. */
  wagerMultiplier: number;
  minClaimUsd: number;
}

export function getAffiliateSettings(): AffiliateSettings {
  const s = store.rainConfig.siteSettings;
  return {
    enabled: Boolean(s?.affiliateEnabled),
    wagerPct: Math.max(0, s?.affiliateWagerPct ?? 0.1),
    depositPct: Math.max(0, s?.affiliateDepositPct ?? 0),
    depositFirstOnly: s?.affiliateDepositFirstOnly !== false,
    firstDepositBonusUsd: Math.max(0, s?.affiliateFirstDepositBonusUsd ?? 0),
    minDepositUsd: Math.max(0, s?.affiliateMinDepositUsd ?? 10),
    maxPerReferralUsd: Math.max(0, s?.affiliateMaxPerReferralUsd ?? 0),
    wagerMultiplier: Math.max(0, s?.affiliateWagerMultiplier ?? 0),
    minClaimUsd: Math.max(0, s?.affiliateMinClaimUsd ?? 1),
  };
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function blank(): AffiliateState {
  return {
    pendingUsd: 0,
    totalEarnedUsd: 0,
    claimedUsd: 0,
    referralCount: 0,
    earnedForReferrerUsd: 0,
  };
}

function codeFromSeed(seed: string): string {
  const h = crypto.createHash('sha256').update(`aff:${seed}`).digest();
  let out = '';
  for (let i = 0; i < 8; i++) out += CODE_ALPHABET[h[i] % CODE_ALPHABET.length];
  return out;
}

const codeIndex = new Map<string, string>();

function indexCode(code: string, userId: string): void {
  codeIndex.set(code.toUpperCase(), userId);
}

/** Give the user a stable, unique referral code (idempotent). */
export function ensureAffiliateCode(user: UserRecord): string {
  const aff = (user.affiliate ??= blank());
  if (aff.code) {
    indexCode(aff.code, user.id);
    return aff.code;
  }
  let salt = 0;
  let code = codeFromSeed(user.id);
  while (true) {
    const owner = findUserIdByCode(code);
    if (!owner || owner === user.id) break;
    salt += 1;
    code = codeFromSeed(`${user.id}:${salt}`);
  }
  aff.code = code;
  indexCode(code, user.id);
  return code;
}

export function findUserIdByCode(raw: string): string | undefined {
  const code = (raw || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4,16}$/.test(code)) return undefined;
  const hit = codeIndex.get(code);
  if (hit && store.users[hit]?.affiliate?.code === code) return hit;
  for (const u of Object.values(store.users)) {
    if (u.affiliate?.code) indexCode(u.affiliate.code, u.id);
  }
  const again = codeIndex.get(code);
  return again && store.users[again] ? again : undefined;
}

/** Called once when a brand-new account is created. Ignores invalid, self or unknown codes. */
export function attachReferral(newUser: UserRecord, rawCode: unknown): boolean {
  if (typeof rawCode !== 'string') return false;
  const referrerId = findUserIdByCode(rawCode);
  if (!referrerId || referrerId === newUser.id) return false;
  const referrer = store.users[referrerId];
  if (!referrer || referrer.suspended) return false;
  const aff = (newUser.affiliate ??= blank());
  if (aff.referredBy) return false;
  aff.referredBy = referrerId;
  aff.referredAt = Date.now();
  const rAff = (referrer.affiliate ??= blank());
  rAff.referralCount += 1;
  void upsertUserDb(referrer).catch((e) => console.error('[affiliate] save referrer failed:', e));
  return true;
}

function credit(referred: UserRecord, amount: number): number {
  const cfg = getAffiliateSettings();
  const aff = referred.affiliate;
  const referrer = aff?.referredBy ? store.users[aff.referredBy] : undefined;
  if (!cfg.enabled || !aff || !referrer || referrer.suspended || amount <= 0) return 0;
  let pay = amount;
  if (cfg.maxPerReferralUsd > 0) {
    pay = Math.min(pay, Math.max(0, cfg.maxPerReferralUsd - aff.earnedForReferrerUsd));
  }
  pay = Number(pay.toFixed(6));
  if (pay <= 0) return 0;
  aff.earnedForReferrerUsd = Number((aff.earnedForReferrerUsd + pay).toFixed(6));
  const rAff = (referrer.affiliate ??= blank());
  rAff.pendingUsd = Number((rAff.pendingUsd + pay).toFixed(6));
  rAff.totalEarnedUsd = Number((rAff.totalEarnedUsd + pay).toFixed(6));
  return pay;
}

/** Wager commission for the referrer. Bonus wallet play never counts. */
export function accrueAffiliateWager(user: UserRecord, wagerUsd: number, walletType: string): void {
  if (walletType !== 'main' && walletType !== 'rain') return;
  const cfg = getAffiliateSettings();
  if (!cfg.enabled || cfg.wagerPct <= 0 || !user.affiliate?.referredBy) return;
  if (!Number.isFinite(wagerUsd) || wagerUsd <= 0) return;
  credit(user, (wagerUsd * cfg.wagerPct) / 100);
}

/** Deposit commission + first-deposit bonus. Call once per credited deposit. */
export function accrueAffiliateDeposit(user: UserRecord, depositUsd: number): void {
  const cfg = getAffiliateSettings();
  const aff = user.affiliate;
  if (!cfg.enabled || !aff?.referredBy || !(depositUsd > 0)) return;
  const first = !aff.firstDepositPaid;
  if (depositUsd + 1e-9 < cfg.minDepositUsd) return;
  let earn = 0;
  if (cfg.depositPct > 0 && (!cfg.depositFirstOnly || first)) earn += (depositUsd * cfg.depositPct) / 100;
  if (first && cfg.firstDepositBonusUsd > 0) earn += cfg.firstDepositBonusUsd;
  aff.firstDepositPaid = true;
  if (earn > 0) credit(user, earn);
  const referrer = store.users[aff.referredBy];
  if (referrer) void upsertUserDb(referrer).catch((e) => console.error('[affiliate] save failed:', e));
}

export function getAffiliateStatus(user: UserRecord) {
  const cfg = getAffiliateSettings();
  const code = ensureAffiliateCode(user);
  const aff = user.affiliate ?? blank();
  const refs = Object.values(store.users).filter((u) => u.affiliate?.referredBy === user.id);
  return {
    enabled: cfg.enabled,
    code,
    pendingUsd: aff.pendingUsd,
    totalEarnedUsd: aff.totalEarnedUsd,
    claimedUsd: aff.claimedUsd,
    referralCount: refs.length,
    referrals: refs
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 50)
      .map((u) => ({
        username: u.username,
        joinedAt: u.affiliate?.referredAt ?? u.createdAt,
        deposited: Boolean(u.affiliate?.firstDepositPaid),
        earnedUsd: u.affiliate?.earnedForReferrerUsd ?? 0,
      })),
    rules: {
      wagerPct: cfg.wagerPct,
      depositPct: cfg.depositPct,
      depositFirstOnly: cfg.depositFirstOnly,
      firstDepositBonusUsd: cfg.firstDepositBonusUsd,
      minDepositUsd: cfg.minDepositUsd,
      maxPerReferralUsd: cfg.maxPerReferralUsd,
      wagerMultiplier: cfg.wagerMultiplier,
      minClaimUsd: cfg.minClaimUsd,
    },
  };
}

export async function claimAffiliate(user: UserRecord): Promise<{ amount: number }> {
  const cfg = getAffiliateSettings();
  if (!cfg.enabled) throw new Error('The affiliate program is currently turned off by Admin.');
  if (user.suspended) throw new Error('Suspended accounts cannot claim affiliate earnings.');
  const site = store.rainConfig.siteSettings;
  if (site?.maintenanceMode && !user.isAdmin && !hasMaintenancePass(user.id)) {
    throw new Error(site.maintenanceMessage || 'Platform maintenance in progress.');
  }
  const aff = (user.affiliate ??= blank());
  const amount = roundCrypto('USDT', aff.pendingUsd);
  if (amount <= 0 || amount + 1e-9 < Math.max(0.01, cfg.minClaimUsd)) {
    throw new Error(`Minimum claim is $${Math.max(0.01, cfg.minClaimUsd).toFixed(2)}.`);
  }
  // Flip state synchronously so a double-click cannot pay twice.
  aff.pendingUsd = 0;
  aff.claimedUsd = Number((aff.claimedUsd + amount).toFixed(6));

  let walletType: 'main' | 'bonus' = 'main';
  if (cfg.wagerMultiplier > 0) {
    walletType = 'bonus';
    user.bonusBalanceUsdt = roundCrypto('USDT', (user.bonusBalanceUsdt || 0) + amount);
    addWalletWagerRequirement(user, 'bonus', amount * cfg.wagerMultiplier);
  } else {
    user.balances.USDT = roundCrypto('USDT', (user.balances.USDT || 0) + amount);
  }
  const tx = recordTransaction(
    user.id,
    'airdrop',
    'USDT',
    amount,
    `Affiliate earnings claimed: +${amount.toFixed(2)} USDT${
      walletType === 'bonus' ? ` -> Bonus Wallet (${cfg.wagerMultiplier}x wager)` : ' -> Main Wallet'
    }`,
    { walletType, status: 'approved' }
  );
  saveNow();
  await Promise.all([upsertUserDb(user), upsertTransactionDb(tx)]);
  notifyUserWalletUpdated(user.id);
  return { amount };
}

const RESERVED_CODES = new Set(['ADMIN', 'SUPPORT', 'HOURDROP', 'HELP', 'STAFF', 'MOD', 'SYSTEM', 'ROOT', 'OFFICIAL']);

/** Let the user pick their own referral code (4-16 letters/digits, unique, 1 change per hour). */
export function setAffiliateCode(user: UserRecord, raw: unknown): string {
  const code = String(raw ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4,16}$/.test(code)) {
    throw new Error('Your code must be 4-16 letters or numbers (no spaces or symbols).');
  }
  if (RESERVED_CODES.has(code)) throw new Error('That code is reserved. Please choose another.');
  const aff = (user.affiliate ??= blank());
  if (aff.code === code) return code;
  const owner = findUserIdByCode(code);
  if (owner && owner !== user.id) throw new Error('That code is already taken. Try another.');
  const now = Date.now();
  if (aff.codeChangedAt && now - aff.codeChangedAt < 3_600_000) {
    throw new Error('You can change your code once per hour.');
  }
  if (aff.code) codeIndex.delete(aff.code.toUpperCase());
  aff.code = code;
  aff.codeChangedAt = now;
  indexCode(code, user.id);
  saveNow();
  void upsertUserDb(user).catch((e) => console.error('[affiliate] save code failed:', e));
  return code;
}
