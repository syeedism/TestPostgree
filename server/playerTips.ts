import { upsertTransactionDb, upsertUserDb } from '../src/db/repository.ts';
import { notifyUserTransactionEvent, notifyUserWalletUpdated } from './rainEngine.ts';
import { recordTransaction, roundCrypto, saveNow, store } from './store.ts';
import type { UserRecord } from './types.ts';
import { isIncognito } from './social.ts';
import { hasMaintenancePass } from './maintenancePass.ts';

const DAY_MS = 86_400_000;

export interface PlayerTipLimits {
  enabled: boolean;
  minUsd: number;
  maxUsd: number;
  dailyCapUsd: number;
}

export function getPlayerTipLimits(): PlayerTipLimits {
  const s = store.rainConfig.siteSettings;
  return {
    enabled: s?.playerTipsEnabled !== false,
    minUsd: Math.max(0.01, s?.playerTipMinUsd ?? 0.1),
    maxUsd: Math.max(0.01, s?.playerTipMaxUsd ?? 500),
    dailyCapUsd: Math.max(0.01, s?.playerTipDailyCapUsd ?? 1000),
  };
}

/** Sum of tips this user sent in the last 24h (positive USD). */
function sentLast24h(userId: string, now: number): number {
  return store.transactions
    .filter(
      (t) =>
        t.userId === userId &&
        t.type === 'tip' &&
        t.amount < 0 &&
        t.details.startsWith('Tip sent to') &&
        now - t.createdAt < DAY_MS
    )
    .reduce((sum, t) => sum + Math.abs(t.amount), 0);
}

export async function sendPlayerTip(
  sender: UserRecord,
  input: { toUserId?: string; toUsername?: string; amountUsdt: number; note?: string }
): Promise<{ amount: number; toUsername: string }> {
  const limits = getPlayerTipLimits();
  if (!limits.enabled) throw new Error('Player tipping is turned off by Admin.');
  if (sender.suspended) throw new Error('Suspended accounts cannot send tips.');
  const settings = store.rainConfig.siteSettings;
  if (settings?.maintenanceMode && !hasMaintenancePass(sender.id)) throw new Error(settings.maintenanceMessage || 'Platform maintenance in progress.');
  if (!sender.hasDeposited) throw new Error('Make a deposit first to unlock tipping.');

  let target = input.toUserId ? store.users[input.toUserId] : undefined;
  if (!target && input.toUsername) {
    const id = store.usernameIndex[input.toUsername.trim().replace(/^@/, '').toLowerCase()];
    if (id) target = store.users[id];
  }
  if (!target) throw new Error('Player not found.');
  if (target.id === sender.id) throw new Error('You cannot tip yourself.');
  if (target.suspended || (isIncognito(target.id) && !sender.isAdmin)) throw new Error('This player cannot receive tips.');

  const amount = Math.round(Number(input.amountUsdt) * 100) / 100;
  if (!Number.isFinite(amount) || amount < limits.minUsd - 1e-9) {
    throw new Error(`Minimum tip is $${limits.minUsd.toFixed(2)}.`);
  }
  if (amount > limits.maxUsd + 1e-9) throw new Error(`Maximum tip is $${limits.maxUsd.toFixed(2)}.`);

  const now = Date.now();
  const used = sentLast24h(sender.id, now);
  if (used + amount > limits.dailyCapUsd + 1e-9) {
    const left = Math.max(0, limits.dailyCapUsd - used);
    throw new Error(`Daily tip limit is $${limits.dailyCapUsd.toFixed(2)}. You can still tip $${left.toFixed(2)} today.`);
  }
  const balance = sender.balances.USDT || 0;
  if (balance + 1e-9 < amount) throw new Error('Insufficient Main Wallet balance.');

  const note = (input.note || '').trim().slice(0, 120);
  // Debit and credit synchronously (no await in between) so concurrent tips cannot overspend.
  sender.balances.USDT = roundCrypto('USDT', Math.max(0, balance - amount));
  target.balances.USDT = roundCrypto('USDT', (target.balances.USDT || 0) + amount);
  const outTx = recordTransaction(
    sender.id,
    'tip',
    'USDT',
    -amount,
    `Tip sent to @${target.username}${note ? ` · ${note}` : ''}`,
    { walletType: 'main', status: 'approved' }
  );
  const inTx = recordTransaction(
    target.id,
    'tip',
    'USDT',
    amount,
    `Tip from @${sender.username}${note ? ` · ${note}` : ''}`,
    { walletType: 'main', status: 'approved' }
  );
  saveNow();
  await Promise.all([
    upsertUserDb(sender),
    upsertUserDb(target),
    upsertTransactionDb(outTx),
    upsertTransactionDb(inTx),
  ]);
  notifyUserWalletUpdated(sender.id);
  notifyUserWalletUpdated(target.id);
  notifyUserTransactionEvent(target.id, {
    id: `ntf_${inTx.id}`,
    txId: inTx.id,
    type: 'tip',
    status: 'approved',
    amount,
    adminNote: note || undefined,
    message: `@${sender.username} tipped you +${amount.toFixed(2)} USDT!${note ? ` (${note})` : ''}`,
    createdAt: Date.now(),
  });
  return { amount, toUsername: target.username };
}
