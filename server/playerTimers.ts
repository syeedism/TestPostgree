/**
 * A countdown with a notice that an admin puts on one player's home page. One per player: a new
 * one replaces the old. It only informs the player; it does not block or change anything.
 * The table is created on demand (and listed in the drizzle tablesFilter so a deploy keeps it).
 */
import type { Request, Response, Router } from 'express';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import { validatePlayerTimer, type PlayerTimer } from './playerTimerCore.ts';

const TABLE_SQL = `CREATE TABLE IF NOT EXISTS "player_timers" (
  "user_id" text PRIMARY KEY NOT NULL,
  "payload" jsonb NOT NULL,
  "ends_at" bigint NOT NULL
)`;

const memory = new Map<string, PlayerTimer>();
let ensured = false;

async function pool() {
  if (!isPostgresConfigured()) return null;
  const p = createPool();
  if (!p) return null;
  if (!ensured) {
    await p.query(TABLE_SQL);
    ensured = true;
  }
  return p;
}

export async function setPlayerTimer(userId: string, timer: PlayerTimer): Promise<void> {
  const p = await pool();
  if (!p) {
    memory.set(userId, timer);
    return;
  }
  await p.query(
    'INSERT INTO player_timers (user_id, payload, ends_at) VALUES ($1, $2, $3) ON CONFLICT (user_id) DO UPDATE SET payload = $2, ends_at = $3',
    [userId, JSON.stringify(timer), timer.endsAt]
  );
}

export async function getPlayerTimer(userId: string): Promise<PlayerTimer | null> {
  const p = await pool();
  if (!p) return memory.get(userId) ?? null;
  const r = await p.query('SELECT payload FROM player_timers WHERE user_id = $1', [userId]);
  return (r.rows[0]?.payload as PlayerTimer) ?? null;
}

export async function removePlayerTimer(userId: string): Promise<boolean> {
  const p = await pool();
  if (!p) return memory.delete(userId);
  const r = await p.query('DELETE FROM player_timers WHERE user_id = $1', [userId]);
  return (r.rowCount ?? 0) > 0;
}

type Guard = (req: any, res: Response, next: any) => void;

export function registerPlayerTimerRoutes(
  router: Router,
  requireAuth: Guard,
  requireAdmin: Guard,
  findUser: (id: string) => { id: string; username: string } | undefined,
  audit: (adminEmail: string, action: string, user: { id: string; username: string }, reason: string) => Promise<void>
) {
  const fail = (res: Response, e: unknown) => {
    console.error('[timer] failed:', (e as Error)?.message);
    res.status(500).json({ error: 'Timer could not be saved or read. Try again.' });
  };

  router.get('/timer/me', requireAuth, async (req: Request & { authUser?: { id: string } }, res: Response) => {
    try {
      res.json({ timer: await getPlayerTimer(req.authUser!.id), now: Date.now() });
    } catch (e) {
      fail(res, e);
    }
  });

  router.get('/admin/users/:userId/timer', requireAdmin, async (req: Request, res: Response) => {
    try {
      res.json({ timer: await getPlayerTimer(req.params.userId), now: Date.now() });
    } catch (e) {
      fail(res, e);
    }
  });

  router.post('/admin/users/:userId/timer', requireAdmin, async (req: Request & { authUser?: { email: string } }, res: Response) => {
    const user = findUser(req.params.userId);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const v = validatePlayerTimer(req.body ?? {}, Date.now());
    if (!v.ok) {
      res.status(400).json({ error: v.error });
      return;
    }
    try {
      await setPlayerTimer(user.id, v.timer);
      await audit(req.authUser!.email, 'SET PLAYER TIMER', user, `${v.timer.title}: ${v.timer.message}`.slice(0, 200));
      res.json({ ok: true, timer: v.timer });
    } catch (e) {
      fail(res, e);
    }
  });

  router.delete('/admin/users/:userId/timer', requireAdmin, async (req: Request & { authUser?: { email: string } }, res: Response) => {
    const user = findUser(req.params.userId);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    try {
      const removed = await removePlayerTimer(user.id);
      if (removed) await audit(req.authUser!.email, 'REMOVE PLAYER TIMER', user, 'Admin removed the timer');
      res.json({ ok: true, removed });
    } catch (e) {
      fail(res, e);
    }
  });
}
