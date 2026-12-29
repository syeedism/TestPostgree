/**
 * Vault: a player moves money from the Main Wallet into a Vault and takes it back later.
 *  - Flexible: take it back any time.
 *  - Locked: the player picks a lock time from 10 minutes to 24 hours; it cannot be taken back before then.
 *    Locks made before this change (up to 365 days) keep their stored unlock time and work as before.
 * No interest is paid. Positions live in their own table (created on demand), so no schema push is needed.
 * Withdrawing flips the row first (atomically), so a double tap cannot pay twice.
 */
import crypto from 'node:crypto';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import { upsertTransactionDb, upsertUserDb } from '../src/db/repository.ts';
import { notifyUserWalletUpdated } from './rainEngine.ts';
import { recordTransaction, roundCrypto, saveNow, store } from './store.ts';
import type { UserRecord } from './types.ts';
import { hasMaintenancePass } from './maintenancePass.ts';

export const VAULT_MIN_USD = 1;
export const VAULT_MIN_LOCK_MINUTES = 10;
export const VAULT_MAX_LOCK_MINUTES = 24 * 60;

/** "2 h 30 min", "45 min", "24 h". */
export function formatLockMinutes(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h && m) return `${h} h ${m} min`;
  return h ? `${h} h` : `${m} min`;
}

/** Reads the lock time from a request: lockMinutes, or the older lockDays (days). 0 = flexible. */
export function parseLockMinutes(lockMinutesRaw: unknown, lockDaysRaw?: unknown): number {
  const empty = (v: unknown) => v === null || v === undefined || v === '';
  let mins: number;
  if (!empty(lockMinutesRaw)) mins = Math.floor(Number(lockMinutesRaw));
  else if (!empty(lockDaysRaw)) mins = Math.floor(Number(lockDaysRaw)) * 1440;
  else return 0;
  if (mins === 0) return 0;
  if (!Number.isFinite(mins) || mins < VAULT_MIN_LOCK_MINUTES || mins > VAULT_MAX_LOCK_MINUTES) {
    throw new Error(`Lock time must be between ${VAULT_MIN_LOCK_MINUTES} minutes and 24 hours, or flexible.`);
  }
  return mins;
}

export interface VaultPosition {
  id: string;
  userId: string;
  amountUsd: number;
  /** null = flexible. */
  unlockAt: number | null;
  createdAt: number;
  closedAt: number | null;
}

const SQL = `CREATE TABLE IF NOT EXISTS "vault_positions" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "amount" numeric NOT NULL,
  "unlock_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "closed_at" timestamp
)`;
const INDEX_SQL = `CREATE INDEX IF NOT EXISTS "vault_positions_user_idx" ON "vault_positions" ("user_id")`;

let ensured = false;
const memory: VaultPosition[] = [];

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

const fromRow = (r: any): VaultPosition => ({
  id: r.id,
  userId: r.user_id,
  amountUsd: Number(r.amount),
  unlockAt: r.unlock_at ? new Date(r.unlock_at).getTime() : null,
  createdAt: new Date(r.created_at).getTime(),
  closedAt: r.closed_at ? new Date(r.closed_at).getTime() : null,
});

export async function listVault(userId: string): Promise<{ open: VaultPosition[]; closed: VaultPosition[] }> {
  const p = await pool();
  let rows: VaultPosition[];
  if (!p) rows = memory.filter((r) => r.userId === userId);
  else rows = (await p.query('SELECT * FROM vault_positions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100', [userId])).rows.map(fromRow);
  return { open: rows.filter((r) => !r.closedAt), closed: rows.filter((r) => r.closedAt).slice(0, 20) };
}

function guard(user: UserRecord) {
  if (user.suspended) throw new Error('Suspended accounts cannot use the Vault.');
  if (user.isAdmin) throw new Error('Admin accounts cannot use the Vault.');
  const site = store.rainConfig.siteSettings;
  if (site?.maintenanceMode && !hasMaintenancePass(user.id)) throw new Error(site.maintenanceMessage || 'Platform maintenance in progress.');
}

/** Moves `amount` from the Main Wallet into a new Vault position. lockMinutes null/0 = flexible. */
export async function depositToVault(user: UserRecord, amountRaw: unknown, lockMinutesRaw: unknown, lockDaysRaw?: unknown): Promise<VaultPosition> {
  guard(user);
  const amount = roundCrypto('USDT', Number(amountRaw));
  if (!Number.isFinite(amount) || amount < VAULT_MIN_USD) throw new Error(`The minimum Vault deposit is $${VAULT_MIN_USD}.`);
  const mins = parseLockMinutes(lockMinutesRaw, lockDaysRaw);
  if ((user.balances.USDT || 0) + 1e-9 < amount) throw new Error('Not enough in your Main Wallet.');

  // Take the money first, then record the position; give it back if recording fails.
  user.balances.USDT = roundCrypto('USDT', (user.balances.USDT || 0) - amount);
  const now = Date.now();
  const rec: VaultPosition = {
    id: `vt_${crypto.randomUUID().slice(0, 12)}`,
    userId: user.id,
    amountUsd: amount,
    unlockAt: mins > 0 ? now + mins * 60_000 : null,
    createdAt: now,
    closedAt: null,
  };
  try {
    const p = await pool();
    if (!p) memory.unshift(rec);
    else await p.query('INSERT INTO vault_positions (id, user_id, amount, unlock_at) VALUES ($1,$2,$3,$4)', [rec.id, user.id, amount, rec.unlockAt ? new Date(rec.unlockAt) : null]);
    const tx = recordTransaction(user.id, 'vault', 'USDT', amount, `Vault: moved ${amount.toFixed(2)} USDT to the Vault (${mins > 0 ? `locked ${formatLockMinutes(mins)}` : 'flexible'})`, {
      walletType: 'main',
      status: 'approved',
    });
    saveNow();
    await Promise.all([upsertUserDb(user), upsertTransactionDb(tx)]);
  } catch (e) {
    user.balances.USDT = roundCrypto('USDT', (user.balances.USDT || 0) + amount);
    const p = await pool().catch(() => null);
    if (!p) {
      const i = memory.findIndex((m) => m.id === rec.id);
      if (i >= 0) memory.splice(i, 1);
    } else await p.query('DELETE FROM vault_positions WHERE id = $1', [rec.id]).catch(() => {});
    throw e;
  }
  notifyUserWalletUpdated(user.id);
  return rec;
}

/** Takes a Vault position back into the Main Wallet. Locked positions are refused until they mature. */
export async function withdrawFromVault(user: UserRecord, id: string): Promise<{ amount: number }> {
  guard(user);
  const p = await pool();
  let rec: VaultPosition | null = null;
  if (!p) {
    const m = memory.find((r) => r.id === id && r.userId === user.id && !r.closedAt);
    if (m) {
      if (m.unlockAt && m.unlockAt > Date.now()) throw new Error(`This Vault is locked until ${new Date(m.unlockAt).toUTCString()}.`);
      m.closedAt = Date.now();
      rec = m;
    }
  } else {
    const res = await p.query(
      'UPDATE vault_positions SET closed_at = now() WHERE id = $1 AND user_id = $2 AND closed_at IS NULL AND (unlock_at IS NULL OR unlock_at <= now()) RETURNING *',
      [id, user.id]
    );
    rec = res.rows[0] ? fromRow(res.rows[0]) : null;
    if (!rec) {
      const cur = (await p.query('SELECT * FROM vault_positions WHERE id = $1 AND user_id = $2', [id, user.id])).rows[0];
      if (cur && !cur.closed_at && cur.unlock_at) throw new Error(`This Vault is locked until ${new Date(cur.unlock_at).toUTCString()}.`);
    }
  }
  if (!rec) throw new Error('This Vault was already withdrawn or is not yours.');
  try {
    const amount = roundCrypto('USDT', rec.amountUsd);
    user.balances.USDT = roundCrypto('USDT', (user.balances.USDT || 0) + amount);
    const tx = recordTransaction(user.id, 'vault', 'USDT', amount, `Vault: ${amount.toFixed(2)} USDT returned to the Main Wallet`, { walletType: 'main', status: 'approved' });
    saveNow();
    await Promise.all([upsertUserDb(user), upsertTransactionDb(tx)]);
    notifyUserWalletUpdated(user.id);
    return { amount };
  } catch (e) {
    if (!p) {
      const m = memory.find((r) => r.id === id);
      if (m) m.closedAt = null;
    } else await p.query('UPDATE vault_positions SET closed_at = NULL WHERE id = $1', [id]);
    throw e;
  }
}
