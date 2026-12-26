import { upsertTransactionDb, upsertUserDb } from '../src/db/repository.ts';
import { notifyUserWalletUpdated } from './rainEngine.ts';
import { addWalletWagerRequirement, recordTransaction, roundCrypto, saveNow, store } from './store.ts';
import type { RakebackState, UserRecord } from './types.ts';
import { hasMaintenancePass } from './maintenancePass.ts';

export type RakebackPeriod = 'weekly' | 'monthly';

export interface RakebackSettings {
  enabled: boolean;
  weeklyPct: number;
  monthlyPct: number;
  /** 0 = paid to Main Wallet with no wagering; >0 = paid to Bonus Wallet with this wager multiplier. */
  wagerMultiplier: number;
  /** Max USDT a single claim can pay (0 = no cap). */
  maxPayoutUsd: number;
  minClaimUsd: number;
}

export function getRakebackSettings(): RakebackSettings {
  const s = store.rainConfig.siteSettings;
  return {
    enabled: Boolean(s?.rakebackEnabled),
    weeklyPct: Math.max(0, s?.rakebackWeeklyPct ?? 0.5),
    monthlyPct: Math.max(0, s?.rakebackMonthlyPct ?? 0.25),
    wagerMultiplier: Math.max(0, s?.rakebackWagerMultiplier ?? 0),
    maxPayoutUsd: Math.max(0, s?.rakebackMaxPayoutUsd ?? 500),
    minClaimUsd: Math.max(0, s?.rakebackMinClaimUsd ?? 0.01),
  };
}

/** Monday 00:00 UTC of the week containing `t`. */
export function weekStartMs(t: number): number {
  const d = new Date(t);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day);
}

export function monthStartMs(t: number): number {
  const d = new Date(t);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
}

function nextMonthStartMs(t: number): number {
  const d = new Date(t);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
}

function emptyState(now: number): RakebackState {
  return {
    weekStart: weekStartMs(now),
    weekWagerUsd: 0,
    monthStart: monthStartMs(now),
    monthWagerUsd: 0,
    pendingWeekWagerUsd: 0,
    pendingMonthWagerUsd: 0,
  };
}

/** Close finished periods: their wager moves to "claimable". */
export function rollRakeback(user: UserRecord, now = Date.now()): RakebackState {
  const rb = user.rakeback ?? emptyState(now);
  const ws = weekStartMs(now);
  if (rb.weekStart < ws) {
    rb.pendingWeekWagerUsd = Number((rb.pendingWeekWagerUsd + rb.weekWagerUsd).toFixed(4));
    rb.weekWagerUsd = 0;
    rb.weekStart = ws;
  }
  const ms = monthStartMs(now);
  if (rb.monthStart < ms) {
    rb.pendingMonthWagerUsd = Number((rb.pendingMonthWagerUsd + rb.monthWagerUsd).toFixed(4));
    rb.monthWagerUsd = 0;
    rb.monthStart = ms;
  }
  user.rakeback = rb;
  return rb;
}

/** Count a Main/Rain wallet wager toward weekly + monthly rakeback. Bonus wallet never counts. */
export function accrueRakeback(user: UserRecord, wagerUsd: number, walletType: string, now = Date.now()): void {
  if (walletType !== 'main' && walletType !== 'rain') return;
  if (!Number.isFinite(wagerUsd) || wagerUsd <= 0) return;
  const rb = rollRakeback(user, now);
  rb.weekWagerUsd = Number((rb.weekWagerUsd + wagerUsd).toFixed(4));
  rb.monthWagerUsd = Number((rb.monthWagerUsd + wagerUsd).toFixed(4));
}

function payoutFor(wagerUsd: number, pct: number, cfg: RakebackSettings): number {
  const raw = (wagerUsd * pct) / 100;
  const capped = cfg.maxPayoutUsd > 0 ? Math.min(raw, cfg.maxPayoutUsd) : raw;
  return roundCrypto('USDT', Math.max(0, capped));
}

export function getRakebackStatus(user: UserRecord, now = Date.now()) {
  const cfg = getRakebackSettings();
  const rb = rollRakeback(user, now);
  return {
    enabled: cfg.enabled,
    wagerMultiplier: cfg.wagerMultiplier,
    maxPayoutUsd: cfg.maxPayoutUsd,
    minClaimUsd: cfg.minClaimUsd,
    weekly: {
      pct: cfg.weeklyPct,
      currentWagerUsd: rb.weekWagerUsd,
      currentEstimateUsd: payoutFor(rb.weekWagerUsd, cfg.weeklyPct, cfg),
      claimableWagerUsd: rb.pendingWeekWagerUsd,
      claimableUsd: payoutFor(rb.pendingWeekWagerUsd, cfg.weeklyPct, cfg),
      periodEndsAt: weekStartMs(now) + 7 * 86_400_000,
    },
    monthly: {
      pct: cfg.monthlyPct,
      currentWagerUsd: rb.monthWagerUsd,
      currentEstimateUsd: payoutFor(rb.monthWagerUsd, cfg.monthlyPct, cfg),
      claimableWagerUsd: rb.pendingMonthWagerUsd,
      claimableUsd: payoutFor(rb.pendingMonthWagerUsd, cfg.monthlyPct, cfg),
      periodEndsAt: nextMonthStartMs(now),
    },
  };
}

export async function claimRakeback(user: UserRecord, period: RakebackPeriod): Promise<{ amount: number }> {
  const cfg = getRakebackSettings();
  if (!cfg.enabled) throw new Error('Rakeback is currently turned off by Admin.');
  if (user.suspended) throw new Error('Suspended accounts cannot claim rakeback.');
  const maintenance = store.rainConfig.siteSettings;
  if (maintenance?.maintenanceMode && !user.isAdmin && !hasMaintenancePass(user.id)) {
    throw new Error(maintenance.maintenanceMessage || 'Platform maintenance in progress.');
  }
  const rb = rollRakeback(user);
  const wager = period === 'weekly' ? rb.pendingWeekWagerUsd : rb.pendingMonthWagerUsd;
  const pct = period === 'weekly' ? cfg.weeklyPct : cfg.monthlyPct;
  const amount = payoutFor(wager, pct, cfg);
  if (amount <= 0 || amount + 1e-9 < cfg.minClaimUsd) {
    throw new Error(`Nothing to claim yet. Your ${period} rakeback unlocks when the period ends.`);
  }
  // Flip state synchronously so a double-click cannot pay twice.
  if (period === 'weekly') rb.pendingWeekWagerUsd = 0;
  else rb.pendingMonthWagerUsd = 0;

  const label = period === 'weekly' ? 'Weekly' : 'Monthly';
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
    `${label} Rakeback: +${amount.toFixed(2)} USDT (${pct}% of $${wager.toFixed(2)} wagered)${
      walletType === 'bonus' ? ` -> Bonus Wallet (${cfg.wagerMultiplier}x wager)` : ' -> Main Wallet'
    }`,
    { walletType, status: 'approved' }
  );
  saveNow();
  await Promise.all([upsertUserDb(user), upsertTransactionDb(tx)]);
  notifyUserWalletUpdated(user.id);
  return { amount };
}
