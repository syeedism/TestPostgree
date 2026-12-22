/**
 * Durable storage for poker tables and multi-table tournaments.
 *
 * Render's disk is wiped on every deploy and restart, so the JSON files under .data/ cannot be the
 * only copy. Snapshots are kept in Postgres (table poker_snapshots); the files remain as a local
 * fallback for development without a database.
 */
import { createPool, isPostgresConfigured } from '../src/db/index.ts';

const TABLE_SQL = `CREATE TABLE IF NOT EXISTS "poker_snapshots" (
  "key" text PRIMARY KEY NOT NULL,
  "data" jsonb NOT NULL,
  "updated_at" timestamp NOT NULL DEFAULT now()
)`;

let ready = false; // saves are ignored until hydration finished, so an empty boot can never wipe the DB
let tableEnsured = false;
const pending = new Map<string, unknown>();
let flushing = false;

function pool() {
  return isPostgresConfigured() ? createPool() : null;
}

async function ensureTable(): Promise<void> {
  if (tableEnsured) return;
  const p = pool();
  if (!p) return;
  await p.query(TABLE_SQL);
  tableEnsured = true;
}

export async function loadPokerSnapshot<T>(key: string): Promise<T | null> {
  const p = pool();
  if (!p) return null;
  try {
    await ensureTable();
    const res = await p.query('SELECT data FROM poker_snapshots WHERE key = $1', [key]);
    return res.rows.length ? (res.rows[0].data as T) : null;
  } catch (err) {
    console.error('[poker] snapshot load failed:', (err as Error)?.message || err);
    throw err; // never boot with empty state when the DB is merely unreachable
  }
}

export function markPokerStoreReady(): void {
  ready = true;
}

async function flush(): Promise<void> {
  if (flushing) return;
  flushing = true;
  try {
    while (pending.size) {
      const [key, data] = pending.entries().next().value as [string, unknown];
      pending.delete(key);
      const p = pool();
      if (!p) continue;
      try {
        await ensureTable();
        await p.query(
          `INSERT INTO poker_snapshots (key, data, updated_at) VALUES ($1, $2::jsonb, now())
           ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
          [key, JSON.stringify(data)],
        );
      } catch (err) {
        console.error('[poker] snapshot save failed:', (err as Error)?.message || err);
        if (!pending.has(key)) pending.set(key, data); // retry with the next change / tick
        break;
      }
    }
  } finally {
    flushing = false;
  }
}

/** Queue the latest state for a key; only the newest value per key is ever written. */
export function savePokerSnapshot(key: string, data: unknown): void {
  if (!ready || !isPostgresConfigured()) return;
  pending.set(key, data);
  void flush();
}

/** Retry anything that failed earlier (called from the watchdog tick). */
export function retryPokerSnapshots(): void {
  if (pending.size) void flush();
}
