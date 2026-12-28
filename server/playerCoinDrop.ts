/**
 * Player-started coin drops. The host pays the pot from their Main Wallet, the drop appears in chat for everyone
 * except the host to join, and the pot is split between the joiners when time is up or spots run out. Whatever is
 * not paid out goes back to the host (see settleCoinDrop).
 */
import { upsertTransactionDb, upsertUserDb } from '../src/db/repository.ts';
import { getPlayerTipLimits } from './playerTips.ts';
import { createCoinDrop, notifyUserWalletUpdated } from './rainEngine.ts';
import { recordTransaction, roundCrypto, saveNow, store } from './store.ts';
import type { CoinDropRecord, UserRecord } from './types.ts';
import { hasMaintenancePass } from './maintenancePass.ts';

export async function startPlayerCoinDrop(
  user: UserRecord,
  input: { potUsdt: number; maxParticipants: number; durationMinutes: number; title?: string; anonymous?: boolean }
): Promise<CoinDropRecord> {
  const limits = getPlayerTipLimits();
  if (!limits.enabled) throw new Error('Player tipping and drops are turned off by Admin.');
  if (user.suspended) throw new Error('Suspended accounts cannot start coin drops.');
  const settings = store.rainConfig.siteSettings;
  if (settings?.maintenanceMode && !hasMaintenancePass(user.id)) throw new Error(settings.maintenanceMessage || 'Platform maintenance in progress.');
  if (!user.hasDeposited) throw new Error('Make a deposit first to unlock coin drops.');

  const pot = Math.round(Number(input.potUsdt) * 100) / 100;
  const max = Math.round(Number(input.maxParticipants));
  const minutes = Math.round(Number(input.durationMinutes));
  const minPot = Math.max(1, limits.minUsd);
  if (!Number.isFinite(pot) || pot < minPot - 1e-9) throw new Error(`The pot must be at least $${minPot.toFixed(2)}.`);
  if (pot > limits.maxUsd + 1e-9) throw new Error(`The pot can be at most $${limits.maxUsd.toFixed(2)}.`);
  if (!Number.isFinite(max) || max < 1 || max > 50) throw new Error('Choose between 1 and 50 winners.');
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > 30) throw new Error('Choose a duration between 1 and 30 minutes.');
  if (pot / max < 0.01) throw new Error('That pot is too small for so many winners.');

  const now = Date.now();
  if ((store.coinDrops || []).some((d) => d.status === 'LIVE' && d.createdBy === `user:${user.id}` && d.endsAt > now)) {
    throw new Error('You already have a coin drop running. Wait for it to finish.');
  }
  const balance = user.balances.USDT || 0;
  if (balance + 1e-9 < pot) throw new Error('Insufficient Main Wallet balance for that pot.');

  // Take the pot synchronously so two quick taps cannot spend the same money twice.
  user.balances.USDT = roundCrypto('USDT', Math.max(0, balance - pot));
  const anonymous = input.anonymous === true;
  const title = (input.title || '').trim().slice(0, 60) || (anonymous ? 'Anonymous Coin Drop' : `@${user.username}'s Coin Drop`);
  let drop: CoinDropRecord;
  try {
    drop = createCoinDrop({
      title,
      potUsdt: pot,
      maxParticipants: max,
      durationMinutes: minutes,
      minBalanceUsd: 0,
      minWagerUsd: 0,
      lookbackDays: 7,
      minOdd: 1.2,
      wagerMultiplier: 0,
      createdBy: `user:${user.id}`,
      owner: { userId: user.id, username: user.username, avatarUrl: user.avatarUrl },
      anonymous,
    });
  } catch (e) {
    user.balances.USDT = roundCrypto('USDT', (user.balances.USDT || 0) + pot);
    throw e;
  }
  const tx = recordTransaction(user.id, 'tip', 'USDT', -pot, `Coin Drop "${drop.title}" pot (${drop.id})${anonymous ? ' · sent as anonymous' : ''}`, { walletType: 'main', status: 'approved' });
  saveNow();
  await Promise.all([upsertUserDb(user), upsertTransactionDb(tx)]);
  notifyUserWalletUpdated(user.id);
  return drop;
}
