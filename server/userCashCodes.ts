import crypto from 'node:crypto';
import { upsertCashCodeDb, upsertTransactionDb, upsertUserDb } from '../src/db/repository.ts';
import { notifyUserWalletUpdated } from './rainEngine.ts';
import { recordTransaction, roundCrypto, saveNow, store } from './store.ts';
import type { CashCodeRecord, UserRecord } from './types.ts';
import { hasMaintenancePass } from './maintenancePass.ts';

const DAY_MS = 86_400_000;

export interface UserCashCodeLimits {
  enabled: boolean;
  maxTotalUsd: number;
  maxUses: number;
  dailyCapUsd: number;
  wagerMultiplier: number;
  expiryHours: number;
}

export function getUserCashCodeLimits(): UserCashCodeLimits {
  const s = store.rainConfig.siteSettings;
  return {
    enabled: Boolean(s?.userCashCodesEnabled),
    maxTotalUsd: Math.max(1, s?.userCashCodeMaxTotalUsd ?? 100),
    maxUses: Math.max(1, Math.round(s?.userCashCodeMaxUses ?? 50)),
    dailyCapUsd: Math.max(1, s?.userCashCodeDailyCapUsd ?? 200),
    wagerMultiplier: Math.max(0, s?.userCashCodeWagerMultiplier ?? 0),
    expiryHours: Math.max(1, Math.round(s?.userCashCodeExpiryHours ?? 72)),
  };
}

export function userCodeEscrow(rec: CashCodeRecord): number {
  return roundCrypto('USDT', rec.amountUsdt * rec.maxUses);
}

export function userCodeUnclaimed(rec: CashCodeRecord): number {
  return roundCrypto('USDT', rec.amountUsdt * Math.max(0, rec.maxUses - rec.claims.length));
}

function generateCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let s = '';
    const bytes = crypto.randomBytes(8);
    for (let i = 0; i < 8; i++) s += alphabet[bytes[i] % alphabet.length];
    const code = `HD-${s}`;
    if (!store.cashCodes.some((c) => c.code.toUpperCase() === code)) return code;
  }
  throw new Error('Could not generate a unique code. Try again.');
}

export async function createUserCashCode(
  user: UserRecord,
  input: { amountUsdt: number; uses: number; note?: string }
): Promise<CashCodeRecord> {
  const limits = getUserCashCodeLimits();
  if (user.suspended) throw new Error('Suspended accounts cannot create cash codes.');
  const settings = store.rainConfig.siteSettings;
  if (settings?.maintenanceMode && !user.isAdmin && !hasMaintenancePass(user.id)) {
    throw new Error(settings.maintenanceMessage || 'Platform maintenance in progress.');
  }
  if (!settings?.cashCodesEnabled && !user.isAdmin) throw new Error('Cash codes are paused by Admin.');
  if (!limits.enabled && !user.isAdmin) throw new Error('Player cash codes are currently disabled by Admin.');

  const amount = Math.round(Number(input.amountUsdt) * 100) / 100;
  const uses = Math.trunc(Number(input.uses));
  if (!Number.isFinite(amount) || amount < 0.1) throw new Error('Minimum amount per claim is $0.10.');
  if (!Number.isFinite(uses) || uses < 1) throw new Error('Uses must be at least 1.');
  if (uses > limits.maxUses) throw new Error(`Maximum ${limits.maxUses} claims per code.`);
  const total = roundCrypto('USDT', amount * uses);
  if (total > limits.maxTotalUsd + 1e-9) {
    throw new Error(`Maximum total per code is $${limits.maxTotalUsd.toFixed(2)} (amount x claims).`);
  }
  const now = Date.now();
  const last24h = store.cashCodes
    .filter((c) => c.createdByUserId === user.id && now - c.createdAt < DAY_MS)
    .reduce((sum, c) => sum + userCodeEscrow(c), 0);
  if (last24h + total > limits.dailyCapUsd + 1e-9) {
    const left = Math.max(0, limits.dailyCapUsd - last24h);
    throw new Error(`Daily cash code limit is $${limits.dailyCapUsd.toFixed(2)}. You can still lock $${left.toFixed(2)} today.`);
  }
  const mine = store.cashCodes.filter((c) => c.createdByUserId === user.id && c.enabled && !c.refundedAt).length;
  if (mine >= 10) throw new Error('You can have at most 10 active codes. Cancel one first.');

  const balance = user.balances.USDT || 0;
  if (balance + 1e-9 < total) throw new Error(`Insufficient Main Wallet balance (need $${total.toFixed(2)}).`);

  const code = generateCode();
  // Debit synchronously (no await between the check and the debit).
  user.balances.USDT = roundCrypto('USDT', Math.max(0, balance - total));
  const rec: CashCodeRecord = {
    id: `cc_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
    code,
    amountUsdt: amount,
    maxUses: uses,
    wagerMultiplier: limits.wagerMultiplier,
    note: (input.note || '').trim().slice(0, 140) || undefined,
    enabled: true,
    expiresAt: now + limits.expiryHours * 3_600_000,
    createdByUserId: user.id,
    createdByUsername: user.username,
    refundedAt: null,
    claims: [],
    createdAt: now,
    updatedAt: now,
  };
  store.cashCodes.unshift(rec);
  const tx = recordTransaction(
    user.id,
    'tip',
    'USDT',
    -total,
    `Created cash code ${code} · ${uses} x $${amount.toFixed(2)} locked from Main Wallet`,
    { walletType: 'main', status: 'approved' }
  );
  saveNow();
  await Promise.all([upsertCashCodeDb(rec), upsertTransactionDb(tx), upsertUserDb(user)]);
  notifyUserWalletUpdated(user.id);
  return rec;
}

/** Return unclaimed escrow of a player code to its creator's Main Wallet (idempotent). */
export async function refundUserCashCode(rec: CashCodeRecord, reason: string): Promise<number> {
  if (!rec.createdByUserId || rec.refundedAt) return 0;
  // Flip state synchronously so concurrent redeem/cancel cannot double-spend.
  rec.refundedAt = Date.now();
  rec.enabled = false;
  rec.updatedAt = rec.refundedAt;
  const amount = userCodeUnclaimed(rec);
  const owner = store.users[rec.createdByUserId];
  let tx = null;
  if (owner && amount > 0) {
    owner.balances.USDT = roundCrypto('USDT', (owner.balances.USDT || 0) + amount);
    tx = recordTransaction(
      owner.id,
      'tip',
      'USDT',
      amount,
      `Cash code ${rec.code} ${reason} · $${amount.toFixed(2)} returned to Main Wallet`,
      { walletType: 'main', status: 'approved' }
    );
  }
  saveNow();
  await upsertCashCodeDb(rec);
  if (owner && amount > 0) {
    await upsertUserDb(owner);
    if (tx) await upsertTransactionDb(tx);
    notifyUserWalletUpdated(owner.id);
  }
  return amount;
}

export async function sweepExpiredUserCashCodes(): Promise<number> {
  const now = Date.now();
  const due = store.cashCodes.filter(
    (c) => c.createdByUserId && !c.refundedAt && c.expiresAt && now > c.expiresAt
  );
  for (const rec of due) {
    try {
      await refundUserCashCode(rec, 'expired');
    } catch (err) {
      console.error('[cash-codes] refund failed', rec.code, err);
    }
  }
  return due.length;
}

export function startUserCashCodeSweep(intervalMs = 10 * 60_000): void {
  setTimeout(() => void sweepExpiredUserCashCodes(), 15_000);
  setInterval(() => void sweepExpiredUserCashCodes(), intervalMs);
}

export function userCodeToClient(rec: CashCodeRecord) {
  const now = Date.now();
  const status = rec.refundedAt
    ? 'refunded'
    : rec.claims.length >= rec.maxUses
      ? 'fully_claimed'
      : rec.expiresAt && now > rec.expiresAt
        ? 'expired'
        : rec.enabled
          ? 'active'
          : 'paused';
  return {
    id: rec.id,
    code: rec.code,
    amountUsdt: rec.amountUsdt,
    maxUses: rec.maxUses,
    claimed: rec.claims.length,
    note: rec.note,
    status,
    expiresAt: rec.expiresAt ?? null,
    createdAt: rec.createdAt,
    wagerMultiplier: rec.wagerMultiplier,
    claims: rec.claims.slice(0, 20).map((c) => ({ username: c.username, claimedAt: c.claimedAt })),
  };
}
