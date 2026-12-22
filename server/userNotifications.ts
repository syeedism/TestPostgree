/**
 * Durable player notifications (deposit approved, withdrawal paid, admin messages...).
 * The live socket only reaches people who happen to be connected at that moment, so every notification is also
 * stored here and the site and app fetch whatever they missed. The table is created on demand (and is listed in
 * the drizzle tablesFilter so a deploy never drops it).
 */
import type { Request, Response, Router } from 'express';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';

const TABLE_SQL = [
  `CREATE TABLE IF NOT EXISTS "user_notifications" (
    "id" text PRIMARY KEY NOT NULL,
    "user_id" text NOT NULL,
    "payload" jsonb NOT NULL,
    "created_at" bigint NOT NULL,
    "read_at" bigint
  )`,
  `CREATE INDEX IF NOT EXISTS "user_notifications_user_idx" ON "user_notifications" ("user_id", "created_at" DESC)`,
];

type Stored = { id: string; createdAt: number; [k: string]: unknown };
const memory = new Map<string, { data: Stored; read: boolean }[]>();
let ensured = false;
const KEEP_PER_USER = 100;

async function pool() {
  if (!isPostgresConfigured()) return null;
  const p = createPool();
  if (!p) return null;
  if (!ensured) {
    for (const q of TABLE_SQL) await p.query(q);
    ensured = true;
  }
  return p;
}

/** Saves a notification (once per id). Never throws: the live message must not depend on it. */
export async function storeUserNotification(userId: string, data: Stored): Promise<void> {
  try {
    const p = await pool();
    if (!p) {
      const list = memory.get(userId) ?? [];
      if (list.some((n) => n.data.id === data.id)) return;
      list.unshift({ data, read: false });
      memory.set(userId, list.slice(0, KEEP_PER_USER));
      return;
    }
    await p.query(
      'INSERT INTO user_notifications (id, user_id, payload, created_at) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING',
      [data.id, userId, JSON.stringify(data), data.createdAt || Date.now()]
    );
    await p.query(
      'DELETE FROM user_notifications WHERE user_id = $1 AND id NOT IN (SELECT id FROM user_notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2)',
      [userId, KEEP_PER_USER]
    );
  } catch (e) {
    console.error('[notifications] could not store:', (e as Error)?.message);
  }
}

async function listFor(userId: string, limit: number) {
  const p = await pool();
  if (!p) return (memory.get(userId) ?? []).slice(0, limit).map((n) => ({ ...n.data, read: n.read }));
  const rows = (
    await p.query('SELECT payload, read_at FROM user_notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2', [userId, limit])
  ).rows as { payload: Stored; read_at: string | null }[];
  return rows.map((r) => ({ ...r.payload, read: r.read_at !== null }));
}

async function markRead(userId: string, ids: string[] | null) {
  const p = await pool();
  if (!p) {
    for (const n of memory.get(userId) ?? []) if (!ids || ids.includes(n.data.id)) n.read = true;
    return;
  }
  if (ids && ids.length) {
    await p.query('UPDATE user_notifications SET read_at = $3 WHERE user_id = $1 AND id = ANY($2::text[]) AND read_at IS NULL', [userId, ids, Date.now()]);
  } else {
    await p.query('UPDATE user_notifications SET read_at = $2 WHERE user_id = $1 AND read_at IS NULL', [userId, Date.now()]);
  }
}

type Auth = (req: any, res: Response, next: any) => void;

export function registerUserNotificationRoutes(router: Router, requireAuth: Auth) {
  router.get('/notifications', requireAuth, async (req: Request & { authUser?: { id: string } }, res: Response) => {
    try {
      const limit = Math.min(60, Math.max(1, Number(req.query.limit) || 30));
      res.json({ notifications: await listFor(req.authUser!.id, limit) });
    } catch (e) {
      console.error('[notifications] list failed:', (e as Error)?.message);
      res.json({ notifications: [] });
    }
  });
  router.post('/notifications/read', requireAuth, async (req: Request & { authUser?: { id: string } }, res: Response) => {
    try {
      const ids = Array.isArray(req.body?.ids) ? (req.body.ids as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 100) : null;
      await markRead(req.authUser!.id, ids);
    } catch (e) {
      console.error('[notifications] mark read failed:', (e as Error)?.message);
    }
    res.json({ ok: true });
  });
}
