/**
 * VIP Reload: a bonus the admin gives to one player (or to everyone in a VIP tier). The player claims it in the
 * app or on the site; it lands in the Bonus Wallet with a wager requirement. Stored in its own small table
 * (created on demand), so no schema push is needed.
 */
import crypto from 'node:crypto';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import { upsertTransactionDb, upsertUserDb } from '../src/db/repository.ts';
import { notifyUserWalletUpdated } from './rainEngine.ts';
import { addWalletWagerRequirement, recordTransaction, roundCrypto, saveNow, store } from './store.ts';
import type { UserRecord } from './types.ts';
import { hasMaintenancePass } from './maintenancePass.ts';

export interface VipReload {
  id: string;
  userId: string;
  amountUsd: number;
  wagerMult: number;
  note: string;
  grantedAt: number;
  expiresAt: number | null;
  claimedAt: number | null;
}

const SQL = `CREATE TABLE IF NOT EXISTS "vip_reloads" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "amount" numeric NOT NULL,
  "wager_mult" numeric NOT NULL DEFAULT 0,
  "note" text NOT NULL DEFAULT '',
  "granted_at" timestamp NOT NULL DEFAULT now(),
  "expires_at" timestamp,
  "claimed_at" timestamp
)`;
const INDEX_SQL = `CREATE INDEX IF NOT EXISTS "vip_reloads_user_idx" ON "vip_reloads" ("user_id")`;

let ensured = false;
const memory: VipReload[] = [];

async function pool() {
  if (!isPostgresConfigured()) return null;
  const p = createPool();
  if (!p) return null;
  if (!ensured) {
    await p.query(SQL);
    await p.query(INDEX_SQL);
    ensured = true;
  }
  return p;
}

const fromRow = (r: any): VipReload => ({
  id: r.id,
  userId: r.user_id,
  amountUsd: Number(r.amount),
  wagerMult: Number(r.wager_mult),
  note: r.note ?? '',
  grantedAt: new Date(r.granted_at).getTime(),
  expiresAt: r.expires_at ? new Date(r.expires_at).getTime() : null,
  claimedAt: r.claimed_at ? new Date(r.claimed_at).getTime() : null,
});

export async function grantVipReloads(
  userIds: string[],
  opts: { amountUsd: number; wagerMult: number; note: string; expiresInDays: number }
): Promise<number> {
  const p = await pool();
  const now = Date.now();
  const expires = opts.expiresInDays > 0 ? new Date(now + opts.expiresInDays * 86_400_000) : null;
  for (const userId of userIds) {
    const rec: VipReload = {
      id: `vr_${crypto.randomUUID().slice(0, 12)}`,
      userId,
      amountUsd: opts.amountUsd,
      wagerMult: opts.wagerMult,
      note: opts.note,
      grantedAt: now,
      expiresAt: expires ? expires.getTime() : null,
      claimedAt: null,
    };
    if (!p) memory.unshift(rec);
    else
      await p.query('INSERT INTO vip_reloads (id, user_id, amount, wager_mult, note, expires_at) VALUES ($1,$2,$3,$4,$5,$6)', [
        rec.id,
        userId,
        rec.amountUsd,
        rec.wagerMult,
        rec.note,
        expires,
      ]);
  }
  return userIds.length;
}

export async function listReloadsForUser(userId: string): Promise<VipReload[]> {
  const p = await pool();
  if (!p) return memory.filter((r) => r.userId === userId).slice(0, 30);
  const rows = (await p.query('SELECT * FROM vip_reloads WHERE user_id = $1 ORDER BY granted_at DESC LIMIT 30', [userId])).rows;
  return rows.map(fromRow);
}

export async function listRecentReloads(limit = 100): Promise<Array<VipReload & { username: string }>> {
  const p = await pool();
  const rows: VipReload[] = p ? (await p.query('SELECT * FROM vip_reloads ORDER BY granted_at DESC LIMIT $1', [limit])).rows.map(fromRow) : memory.slice(0, limit);
  return rows.map((r) => ({ ...r, username: store.users[r.userId]?.username ?? 'unknown' }));
}

/** Claims one reload for the player. The row is flipped first (atomically) so a double tap cannot pay twice. */
export async function claimVipReload(user: UserRecord, id: string): Promise<{ amount: number; wagerMult: number }> {
  if (user.suspended) throw new Error('Suspended accounts cannot claim bonuses.');
  const site = store.rainConfig.siteSettings;
  if (site?.maintenanceMode && !user.isAdmin && !hasMaintenancePass(user.id)) throw new Error(site.maintenanceMessage || 'Platform maintenance in progress.');
  const p = await pool();
  let rec: VipReload | null = null;
  if (!p) {
    const m = memory.find((r) => r.id === id && r.userId === user.id && !r.claimedAt);
    if (m && (!m.expiresAt || m.expiresAt > Date.now())) {
      m.claimedAt = Date.now();
      rec = m;
    }
  } else {
    const res = await p.query(
      'UPDATE vip_reloads SET claimed_at = now() WHERE id = $1 AND user_id = $2 AND claimed_at IS NULL AND (expires_at IS NULL OR expires_at > now()) RETURNING *',
      [id, user.id]
    );
    rec = res.rows[0] ? fromRow(res.rows[0]) : null;
  }
  if (!rec) throw new Error('This reload was already claimed, has expired, or is not yours.');

  try {
    const amount = roundCrypto('USDT', rec.amountUsd);
    let walletType: 'main' | 'bonus' = 'main';
    if (rec.wagerMult > 0) {
      walletType = 'bonus';
      user.bonusBalanceUsdt = roundCrypto('USDT', (user.bonusBalanceUsdt || 0) + amount);
      addWalletWagerRequirement(user, 'bonus', amount * rec.wagerMult);
    } else {
      user.balances.USDT = roundCrypto('USDT', (user.balances.USDT || 0) + amount);
    }
    const tx = recordTransaction(
      user.id,
      'airdrop',
      'USDT',
      amount,
      `VIP Reload: +${amount.toFixed(2)} USDT${walletType === 'bonus' ? ` -> Bonus Wallet (${rec.wagerMult}x wager)` : ' -> Main Wallet'}`,
      { walletType, status: 'approved' }
    );
    saveNow();
    await Promise.all([upsertUserDb(user), upsertTransactionDb(tx)]);
    notifyUserWalletUpdated(user.id);
    return { amount, wagerMult: rec.wagerMult };
  } catch (e) {
    // Payout failed: hand the reload back so the player can try again.
    if (!p) {
      const m = memory.find((r) => r.id === id);
      if (m) m.claimedAt = null;
    } else await p.query('UPDATE vip_reloads SET claimed_at = NULL WHERE id = $1', [id]);
    throw e;
  }
}
