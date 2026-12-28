/**
 * Do not disturb for chat: a player who turns it on never gets a pop-up or notification when someone
 * tags them (@name) in chat. Kept in its own table (listed in tablesFilter so db:push never drops it)
 * and held in memory, because every chat message with a tag asks.
 */
import type { Request, Response, Router } from 'express';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import type { UserRecord } from './types.ts';

const TABLE_SQL = `CREATE TABLE IF NOT EXISTS "chat_dnd" (
  "user_id" text PRIMARY KEY NOT NULL,
  "created_at_ms" bigint NOT NULL
)`;

const dnd = new Set<string>();
let loading: Promise<void> | null = null;

export const isChatDnd = (userId: string): boolean => dnd.has(userId);

/** Reads the list once after a restart. A failed read is tried again on the next request. */
export function loadChatDnd(): Promise<void> {
  loading ??= (async () => {
    const p = isPostgresConfigured() ? createPool() : null;
    if (!p) return;
    await p.query(TABLE_SQL);
    for (const r of (await p.query('SELECT user_id FROM chat_dnd')).rows) dnd.add(r.user_id);
  })().catch((err) => {
    loading = null;
    console.error('[chat-dnd] could not load:', err);
  });
  return loading;
}

export async function setChatDnd(userId: string, enabled: boolean): Promise<void> {
  await loadChatDnd();
  const p = isPostgresConfigured() ? createPool() : null;
  if (p) {
    if (enabled) await p.query('INSERT INTO chat_dnd (user_id, created_at_ms) VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING', [userId, Date.now()]);
    else await p.query('DELETE FROM chat_dnd WHERE user_id = $1', [userId]);
  }
  if (enabled) dnd.add(userId);
  else dnd.delete(userId);
}

type Mw = (req: any, res: Response, next: () => void) => void;
type AuthedReq = Request & { authUser?: UserRecord };

export function registerChatDndRoutes(router: Router, requireAuth: Mw): void {
  router.get('/chat/dnd', requireAuth, async (req: AuthedReq, res: Response) => {
    await loadChatDnd();
    res.json({ dnd: isChatDnd(req.authUser!.id) });
  });

  router.post('/chat/dnd', requireAuth, async (req: AuthedReq, res: Response) => {
    const enabled = (req.body as { enabled?: unknown } | undefined)?.enabled;
    if (typeof enabled !== 'boolean') return void res.status(400).json({ error: 'Send enabled: true or false.' });
    try {
      await setChatDnd(req.authUser!.id, enabled);
      res.json({ ok: true, dnd: enabled });
    } catch (err) {
      console.error('[chat-dnd]', err);
      res.status(500).json({ error: 'Could not save. Please try again.' });
    }
  });
}
