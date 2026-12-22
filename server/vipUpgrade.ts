/**
 * Cash bonus for reaching a new VIP tier by wagering. Paid once per tier to the Main Wallet (real cash, no wager).
 * It is paid only for the moment a bet carries the player across a tier threshold, so turning it on never pays
 * retroactively. A tier that was granted by an admin badge (what a VIP transfer gets) never pays, nor does any tier
 * below it; the player gets the bonuses for the tiers above it as they earn them.
 */
import crypto from 'node:crypto';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import { upsertTransactionDb, upsertUserDb } from '../src/db/repository.ts';
import { getVipTier, VIP_TIERS } from '../src/lib/vip.ts';
import { notifyUserTransactionEvent, notifyUserWalletUpdated } from './rainEngine.ts';
import { recordTransaction, roundCrypto, saveNow, store } from './store.ts';
import type { UserRecord } from './types.ts';

export const DEFAULT_VIP_UPGRADE_BONUS_USD: Record<string, number> = {
  bronze: 20,
  silver: 30,
  gold: 50,
  platinum: 500,
  diamond: 2000,
  partner: 20000,
  legend: 200000,
};

/** Index of the tier an admin granted this player (e.g. after a VIP transfer), or -1. */
export function grantedTierIndex(user: UserRecord): number {
  const g = getVipTier(user.vipBadgeOverride);
  return g ? VIP_TIERS.findIndex((t) => t.id === g.id) : -1;
}

export function getVipUpgradeSettings() {
  const s = store.rainConfig.siteSettings;
  const amounts: Record<string, number> = {};
  for (const t of VIP_TIERS) {
    const v = Number((s as { vipUpgradeBonusUsd?: Record<string, number> } | undefined)?.vipUpgradeBonusUsd?.[t.id]);
    amounts[t.id] = Number.isFinite(v) && v >= 0 ? v : DEFAULT_VIP_UPGRADE_BONUS_USD[t.id];
  }
  const enabled = (s as { vipUpgradeBonusEnabled?: boolean } | undefined)?.vipUpgradeBonusEnabled;
  return { enabled: enabled !== false, amounts };
}

const SQL = `CREATE TABLE IF NOT EXISTS "vip_upgrade_bonuses" (
  "user_id" text NOT NULL,
  "tier" text NOT NULL,
  "amount" numeric NOT NULL,
  "paid_at" timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY ("user_id", "tier")
)`;
let ensured = false;
const memory = new Set<string>();
async function pool() {
  if (!isPostgresConfigured()) return null;
  const p = createPool();
  if (!p) return null;
  if (!ensured) {
    await p.query(SQL);
    ensured = true;
  }
  return p;
}

async function claimTier(userId: string, tier: string, amount: number): Promise<boolean> {
  const p = await pool();
  if (!p) {
    const k = `${userId}:${tier}`;
    if (memory.has(k)) return false;
    memory.add(k);
    return true;
  }
  const r = await p.query('INSERT INTO vip_upgrade_bonuses (user_id, tier, amount) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [userId, tier, amount]);
  return (r.rowCount ?? 0) > 0;
}

async function releaseTier(userId: string, tier: string) {
  const p = await pool();
  if (!p) memory.delete(`${userId}:${tier}`);
  else await p.query('DELETE FROM vip_upgrade_bonuses WHERE user_id=$1 AND tier=$2', [userId, tier]);
}

export async function paidUpgradeTiers(userId: string): Promise<Set<string>> {
  const p = await pool();
  if (!p) return new Set([...memory].filter((k) => k.startsWith(`${userId}:`)).map((k) => k.split(':')[1]));
  const rows = (await p.query('SELECT tier FROM vip_upgrade_bonuses WHERE user_id=$1', [userId])).rows;
  return new Set(rows.map((r) => String(r.tier)));
}

/** Call right after a wager was added to the player. `before` and `after` are their lifetime wager totals. */
export async function maybePayVipUpgrade(user: UserRecord, before: number, after: number): Promise<void> {
  try {
    if (!(after > before) || user.suspended || user.isAdmin) return;
    const cfg = getVipUpgradeSettings();
    if (!cfg.enabled) return;
    const grantedIdx = grantedTierIndex(user);
    const crossed = VIP_TIERS.filter((t, i) => i > grantedIdx && before < t.thresholdUsd && after >= t.thresholdUsd && (cfg.amounts[t.id] || 0) > 0);
    if (crossed.length === 0) return;
    for (const tier of crossed) {
      const amount = roundCrypto('USDT', cfg.amounts[tier.id]);
      if (!(await claimTier(user.id, tier.id, amount))) continue;
      try {
        user.balances.USDT = roundCrypto('USDT', (user.balances.USDT || 0) + amount);
        const tx = recordTransaction(user.id, 'airdrop', 'USDT', amount, `VIP upgrade bonus: reached ${tier.label} (+$${amount.toFixed(2)} cash, no wager)`, { walletType: 'main', status: 'approved' });
        saveNow();
        await Promise.all([upsertUserDb(user), upsertTransactionDb(tx)]);
        notifyUserWalletUpdated(user.id);
        notifyUserTransactionEvent(user.id, {
          id: `notif_${crypto.randomUUID().slice(0, 12)}`,
          txId: tx.id,
          type: 'admin',
          status: 'approved',
          amount,
          title: `VIP upgrade: ${tier.label}!`,
          message: `You reached ${tier.label}. $${amount.toFixed(2)} cash was added to your Main Wallet.`,
          createdAt: Date.now(),
        });
      } catch (e) {
        user.balances.USDT = roundCrypto('USDT', Math.max(0, (user.balances.USDT || 0) - amount));
        await releaseTier(user.id, tier.id);
        throw e;
      }
    }
  } catch (e) {
    console.error('[vip-upgrade]', e);
  }
}
