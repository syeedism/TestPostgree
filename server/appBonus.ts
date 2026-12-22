/**
 * One-time bonus for linking the native Android app. A player can claim it once per account; the record is kept
 * in its own tiny table (created on demand) so no schema push is needed. Without a database it falls back to
 * memory, which is fine for local runs.
 */
import { createPool, isPostgresConfigured } from '../src/db/index.ts';

const TABLE_SQL = `CREATE TABLE IF NOT EXISTS "app_bonus_claims" (
  "user_id" text PRIMARY KEY NOT NULL,
  "amount" numeric NOT NULL,
  "claimed_at" timestamp NOT NULL DEFAULT now()
)`;

const memory = new Set<string>();
let ensured = false;

async function pool() {
  if (!isPostgresConfigured()) return null;
  const p = createPool();
  if (!ensured) {
    await p.query(TABLE_SQL);
    ensured = true;
  }
  return p;
}

/** Marks the bonus as claimed. Returns false if this account already claimed it (so it is never paid twice). */
export async function claimAppBonus(userId: string, amount: number): Promise<boolean> {
  const p = await pool();
  if (!p) {
    if (memory.has(userId)) return false;
    memory.add(userId);
    return true;
  }
  const res = await p.query('INSERT INTO app_bonus_claims (user_id, amount) VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING', [userId, amount]);
  return (res.rowCount ?? 0) > 0;
}

/** Undo a claim when the payout itself failed, so the player can try again. */
export async function releaseAppBonus(userId: string): Promise<void> {
  const p = await pool();
  if (!p) memory.delete(userId);
  else await p.query('DELETE FROM app_bonus_claims WHERE user_id = $1', [userId]);
}

export async function hasClaimedAppBonus(userId: string): Promise<boolean> {
  const p = await pool();
  if (!p) return memory.has(userId);
  const res = await p.query('SELECT 1 FROM app_bonus_claims WHERE user_id = $1', [userId]);
  return (res.rowCount ?? 0) > 0;
}
