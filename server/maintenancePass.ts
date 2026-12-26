/**
 * Players the admin lets through maintenance, one by one. Kept in its own table (listed in tablesFilter so db:push
 * never drops it) and held in memory, because every game and cashier check asks.
 */
import type { Request, Response, Router } from 'express';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import type { UserRecord } from './types.ts';

const TABLE_SQL = `CREATE TABLE IF NOT EXISTS "maintenance_passes" (
  "user_id" text PRIMARY KEY NOT NULL,
  "created_at_ms" bigint NOT NULL
)`;

const passes = new Set<string>();
let loading: Promise<void> | null = null;

let badgePass: (userId: string) => boolean = () => false;
/** Staff badges (mod, support, streamer, dev) also get through maintenance. The server hands over the check here. */
export function letBadgesThroughMaintenance(check: (userId: string) => boolean): void {
  badgePass = check;
}

export const hasMaintenancePass = (userId: string): boolean => passes.has(userId) || badgePass(userId);

/** Reads the list once after a restart. A failed read is tried again on the next request. */
export function loadMaintenancePasses(): Promise<void> {
  loading ??= (async () => {
    const p = isPostgresConfigured() ? createPool() : null;
    if (!p) return;
    await p.query(TABLE_SQL);
    for (const r of (await p.query('SELECT user_id FROM maintenance_passes')).rows) passes.add(r.user_id);
  })().catch((err) => {
    loading = null;
    console.error('[maintenance-pass] could not load:', err);
  });
  return loading;
}

export async function setMaintenancePass(userId: string, enabled: boolean): Promise<void> {
  await loadMaintenancePasses();
  const p = isPostgresConfigured() ? createPool() : null;
  if (p) {
    if (enabled) await p.query('INSERT INTO maintenance_passes (user_id, created_at_ms) VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING', [userId, Date.now()]);
    else await p.query('DELETE FROM maintenance_passes WHERE user_id = $1', [userId]);
  }
  if (enabled) passes.add(userId);
  else passes.delete(userId);
}

type Mw = (req: any, res: Response, next: () => void) => void;

export function registerMaintenancePassRoutes(
  router: Router,
  requireAdmin: Mw,
  findUser: (id: string) => UserRecord | undefined,
  log: (admin: UserRecord, target: UserRecord, enabled: boolean) => Promise<void>
): void {
  router.get('/admin/maintenance-passes', requireAdmin, async (_req: Request, res: Response) => {
    await loadMaintenancePasses();
    res.json({ players: [...passes].map((id) => ({ userId: id, username: findUser(id)?.username ?? id })) });
  });

  router.post('/admin/users/:userId/maintenance-pass', requireAdmin, async (req: Request & { authUser?: UserRecord }, res: Response) => {
    const target = findUser(req.params.userId);
    const enabled = (req.body as { enabled?: unknown } | undefined)?.enabled;
    if (!target) return void res.status(404).json({ error: 'User not found.' });
    if (typeof enabled !== 'boolean') return void res.status(400).json({ error: 'Send enabled: true or false.' });
    try {
      await setMaintenancePass(target.id, enabled);
      await log(req.authUser!, target, enabled);
      res.json({ ok: true, username: target.username, maintenancePass: enabled });
    } catch (err) {
      console.error('[maintenance-pass]', err);
      res.status(500).json({ error: 'Could not save. Please try again.' });
    }
  });
}
