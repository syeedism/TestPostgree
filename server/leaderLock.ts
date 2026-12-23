/**
 * Single-writer lock. The server keeps every player's balances and wager stats in memory and writes whole rows
 * to Postgres. When a new version is deployed, the new server used to load the database while the old one was
 * still serving players, so for a while two servers held two different copies: whichever wrote last overwrote
 * the other, and players' wager stats, deposits and balances jumped back to an older state.
 *
 * Now a server only loads the database after it holds this lock, and the old server gives it up when it shuts down.
 * The lock is a Postgres advisory lock on a dedicated, direct connection (a pooled connection cannot hold one).
 */
import { Client } from 'pg';
import { getPostgresConnectionString, isPostgresConfigured, isServerlessRuntime } from '../src/db/index.ts';

const LOCK_KEY = 727_270_001;
const POLL_MS = 1000;
const MAX_WAIT_MS = 240_000;

let client: Client | null = null;
/** Set on shutdown, so a lock that was given up on purpose is never taken again. */
let released = false;
let reacquiring = false;

/** Neon's pooled host ("-pooler") shares connections between sessions, so it cannot hold a session lock. */
function directConnectionString(raw: string): string {
  return raw.replace(/(@[^/:?]*?)-pooler(\.)/i, '$1$2');
}

export function isLeader(): boolean {
  return client !== null;
}

/** One attempt on a fresh connection: the connection holding the lock, or null if another server has it. */
async function tryLock(raw: string, log: (m: string) => void): Promise<Client | null> {
  const c = new Client({
    connectionString: directConnectionString(raw),
    ssl: /localhost|127\.0\.0\.1/i.test(raw) ? undefined : { rejectUnauthorized: false },
    keepAlive: true,
    connectionTimeoutMillis: 15_000,
  });
  const lost = (why: string) => {
    // Only the connection that holds the lock matters; a released or failed attempt is ignored.
    if (client !== c) return;
    client = null;
    console.error(`[leader] writer lock lost (${why}); taking it again`);
    void reacquire(raw, log);
  };
  // An unhandled 'error' event would crash the process, so listen before connecting.
  c.on('error', (e: Error) => {
    console.error('[leader] lock connection error:', e.message);
    lost(e.message);
  });
  c.on('end', () => lost('connection closed'));
  try {
    await c.connect();
    const r = await c.query('SELECT pg_try_advisory_lock($1) AS ok', [LOCK_KEY]);
    if (r.rows[0]?.ok) return c;
  } catch (e) {
    await c.end().catch(() => {});
    throw e;
  }
  await c.end().catch(() => {});
  return null;
}

/**
 * A database restart drops the lock. Without it the next deploy would not wait for this server, so keep trying
 * until it is held again or this server shuts down.
 */
async function reacquire(raw: string, log: (m: string) => void): Promise<void> {
  if (reacquiring) return;
  reacquiring = true;
  let warned = false;
  while (!released && !client) {
    await new Promise((r) => setTimeout(r, POLL_MS).unref());
    if (released) break;
    try {
      const c = await tryLock(raw, log);
      if (c && released) await c.end().catch(() => {});
      else if (c) {
        client = c;
        log('[leader] writer lock acquired again');
      } else if (!warned) {
        warned = true;
        console.error('[leader] WARNING: another server holds the writer lock');
      }
    } catch {
      /* the database is still restarting */
    }
  }
  reacquiring = false;
}

/** Waits until no other server holds the lock, then holds it. Fails open after a long wait, with a loud log. */
export async function acquireLeaderLock(log: (m: string) => void = console.log): Promise<void> {
  if (isServerlessRuntime() || !isPostgresConfigured()) return;
  const raw = getPostgresConnectionString();
  if (!raw) return;
  released = false;
  const started = Date.now();
  let announced = false;
  while (Date.now() - started < MAX_WAIT_MS) {
    try {
      const c = await tryLock(raw, log);
      if (c) {
        client = c;
        log(`[leader] writer lock acquired after ${Math.round((Date.now() - started) / 1000)}s`);
        return;
      }
      if (!announced) {
        announced = true;
        log('[leader] the previous server is still running: waiting for it to stop before loading data');
      }
    } catch (e) {
      console.error('[leader] lock check failed:', (e as Error).message);
      // A database that cannot be reached will also fail the normal data load, which reports the real error.
      if (Date.now() - started > 30_000) break;
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
  console.error('[leader] WARNING: could not get the writer lock in time; continuing without it');
}

export async function releaseLeaderLock(): Promise<void> {
  released = true;
  const c = client;
  client = null;
  if (!c) return;
  try {
    await c.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]);
  } catch {
    /* closing the connection releases it anyway */
  }
  await c.end().catch(() => {});
}
