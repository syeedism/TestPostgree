/**
 * Chat moderators, chosen by the admin. A moderator can delete and pin public messages, time players out of chat,
 * and answer players' personal chats with support. Nothing here touches money, identity checks or accounts.
 * Both tables are listed in tablesFilter so db:push never drops them.
 */
import type { Request, Response, Router } from 'express';
import type { ChatMessage, SupportMessage, UserRecord } from './types.ts';

const TABLES = [
  `CREATE TABLE IF NOT EXISTS "chat_moderators" ("user_id" text PRIMARY KEY NOT NULL, "created_at_ms" bigint NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS "chat_timeouts" ("user_id" text PRIMARY KEY NOT NULL, "until_ms" bigint NOT NULL)`,
];
export const TIMEOUT_MINUTES = [10, 60, 1440];

const moderators = new Set<string>();
const timeouts = new Map<string, number>();
let loading: Promise<void> | null = null;

type Pool = { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> };
let db: () => Pool | null = () => null;
/** The server hands over its database here, so the rules can be tested without one. */
export function useModeratorDb(connect: () => Pool | null): void {
  db = connect;
}

export const isChatModerator = (userId: string): boolean => moderators.has(userId);
export const chatModeratorIds = (): string[] => [...moderators];

/** The message to show a player who is timed out of chat, or null when they may write. */
export function chatTimeoutMessage(userId: string, now = Date.now()): string | null {
  const until = timeouts.get(userId) ?? 0;
  return until > now ? `A moderator paused your chat for ${Math.ceil((until - now) / 60_000)} more minutes.` : null;
}

export function loadModerators(): Promise<void> {
  loading ??= (async () => {
    const p = db();
    if (!p) return;
    for (const q of TABLES) await p.query(q);
    for (const r of (await p.query('SELECT user_id FROM chat_moderators')).rows) moderators.add(r.user_id);
    for (const r of (await p.query('SELECT user_id, until_ms FROM chat_timeouts WHERE until_ms > $1', [Date.now()])).rows) timeouts.set(r.user_id, Number(r.until_ms));
  })().catch((err) => {
    loading = null;
    console.error('[moderator] could not load:', err);
  });
  return loading;
}

export async function setModerator(userId: string, enabled: boolean): Promise<void> {
  await loadModerators();
  const p = db();
  if (p) {
    if (enabled) await p.query('INSERT INTO chat_moderators (user_id, created_at_ms) VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING', [userId, Date.now()]);
    else await p.query('DELETE FROM chat_moderators WHERE user_id = $1', [userId]);
  }
  if (enabled) moderators.add(userId);
  else moderators.delete(userId);
}

async function setTimeoutUntil(userId: string, until: number): Promise<void> {
  const p = db();
  if (p) await p.query('INSERT INTO chat_timeouts (user_id, until_ms) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET until_ms = $2', [userId, until]);
  timeouts.set(userId, until);
}

type Req = Request & { authUser?: UserRecord };
type Mw = (req: any, res: Response, next: () => void) => void;

export interface ModeratorDeps {
  requireAuth: Mw;
  requireAdmin: Mw;
  findUser: (id: string) => UserRecord | undefined;
  /** Support badge: the personal chats and player details, without the chat moderation powers. */
  isSupport?: (userId: string) => boolean;
  playerDetail?: (user: UserRecord) => unknown;
  chat: () => ChatMessage[];
  pinnedId: () => string | null;
  support: () => SupportMessage[];
  deleteMessage: (id: string) => Promise<void>;
  pinMessage: (id: string | null) => Promise<void>;
  reply: (moderator: UserRecord, target: UserRecord, text: string) => Promise<void>;
  markRead: (userId: string) => Promise<void>;
  log: (actor: UserRecord, action: string, target: { id?: string; username?: string }, reason: string) => Promise<void>;
}

export function registerModeratorRoutes(router: Router, deps: ModeratorDeps): void {
  const run = (fn: (req: Req, res: Response) => Promise<unknown>) => async (req: Req, res: Response) => {
    try {
      await fn(req, res);
    } catch (err) {
      console.error('[moderator]', err);
      if (!res.headersSent) res.status(500).json({ error: 'Something went wrong. Please try again.' });
    }
  };
  const onlyModerator: Mw = (req: Req, res, next) =>
    void deps.requireAuth(req, res, () => {
      if (!req.authUser || req.authUser.suspended || !moderators.has(req.authUser.id)) {
        res.status(403).json({ error: 'Moderators only.' });
        return;
      }
      next();
    });
  const supports = (userId: string) => Boolean(deps.isSupport?.(userId));
  const onlyDesk: Mw = (req: Req, res, next) =>
    void deps.requireAuth(req, res, () => {
      const u = req.authUser;
      if (!u || u.suspended || !(moderators.has(u.id) || supports(u.id))) {
        res.status(403).json({ error: 'Support staff only.' });
        return;
      }
      next();
    });

  router.get('/mod/players/:userId', onlyDesk, run(async (req, res) => {
    if (!supports(req.authUser!.id)) return res.status(403).json({ error: 'Support staff only.' });
    const target = deps.findUser(req.params.userId);
    if (!target || target.isAdmin) return res.status(404).json({ error: 'Player not found.' });
    await deps.log(req.authUser!, 'SUPPORT VIEWED PLAYER', target, 'Opened player details');
    res.json({ player: deps.playerDetail?.(target) });
  }));

  /** Staff cannot be acted on: the admin and other moderators. */
  const isStaff = (userId: string) => Boolean(deps.findUser(userId)?.isAdmin) || moderators.has(userId);

  router.post('/admin/users/:userId/moderator', deps.requireAdmin, run(async (req, res) => {
    const target = deps.findUser(req.params.userId);
    const enabled = (req.body as { enabled?: unknown } | undefined)?.enabled;
    if (!target) return res.status(404).json({ error: 'User not found.' });
    if (typeof enabled !== 'boolean') return res.status(400).json({ error: 'Send enabled: true or false.' });
    await setModerator(target.id, enabled);
    await deps.log(req.authUser!, enabled ? 'MODERATOR ADDED' : 'MODERATOR REMOVED', target, 'Set by admin');
    res.json({ ok: true, username: target.username, moderator: enabled });
  }));

  router.get('/mod/chat', onlyModerator, run(async (_req, res) => {
    const messages = [...deps.chat()].sort((a, b) => b.createdAt - a.createdAt).slice(0, 60)
      .map((m) => ({ id: m.id, userId: m.userId, username: m.username, text: m.text, createdAt: m.createdAt, staff: Boolean(m.isAdmin) || isStaff(m.userId), pinned: m.id === deps.pinnedId(), timedOut: Boolean(chatTimeoutMessage(m.userId)) }));
    res.json({ messages });
  }));

  router.post('/mod/chat/:messageId/delete', onlyModerator, run(async (req, res) => {
    const msg = deps.chat().find((m) => m.id === req.params.messageId);
    if (!msg) return res.status(404).json({ error: 'Message not found.' });
    if (msg.isAdmin || isStaff(msg.userId)) return res.status(403).json({ error: 'Staff messages can only be removed by the admin.' });
    await deps.deleteMessage(msg.id);
    await deps.log(req.authUser!, 'MOD DELETE MESSAGE', { id: msg.userId, username: msg.username }, msg.text.slice(0, 100));
    res.json({ ok: true });
  }));

  router.post('/mod/chat/:messageId/pin', onlyModerator, run(async (req, res) => {
    const msg = deps.chat().find((m) => m.id === req.params.messageId);
    if (!msg) return res.status(404).json({ error: 'Message not found.' });
    const unpin = deps.pinnedId() === msg.id;
    await deps.pinMessage(unpin ? null : msg.id);
    await deps.log(req.authUser!, unpin ? 'MOD UNPIN' : 'MOD PIN', { id: msg.userId, username: msg.username }, msg.text.slice(0, 100));
    res.json({ ok: true, pinned: !unpin });
  }));

  router.post('/mod/users/:userId/timeout', onlyModerator, run(async (req, res) => {
    const target = deps.findUser(req.params.userId);
    const minutes = Number((req.body as { minutes?: unknown } | undefined)?.minutes);
    if (!target) return res.status(404).json({ error: 'User not found.' });
    if (isStaff(target.id)) return res.status(403).json({ error: 'Staff cannot be timed out.' });
    if (minutes !== 0 && !TIMEOUT_MINUTES.includes(minutes)) return res.status(400).json({ error: 'Choose 10 minutes, 1 hour or 24 hours.' });
    await setTimeoutUntil(target.id, minutes ? Date.now() + minutes * 60_000 : 0);
    await deps.log(req.authUser!, minutes ? 'MOD CHAT TIMEOUT' : 'MOD TIMEOUT LIFTED', target, minutes ? `${minutes} minutes` : 'Lifted');
    res.json({ ok: true });
  }));

  router.get('/mod/inbox', onlyDesk, run(async (_req, res) => {
    const threads = new Map<string, SupportMessage[]>();
    for (const m of deps.support()) {
      if (deps.findUser(m.userId)?.isAdmin) continue;
      threads.set(m.userId, [...(threads.get(m.userId) ?? []), m]);
    }
    res.json({
      threads: [...threads].map(([userId, list]) => {
        const sorted = list.sort((a, b) => a.createdAt - b.createdAt).slice(-30);
        return {
          userId,
          username: deps.findUser(userId)?.username ?? sorted[0].username,
          unread: sorted.filter((m) => m.senderRole === 'user' && !m.readByAdmin).length,
          lastAt: sorted[sorted.length - 1].createdAt,
          // Pictures and files stay with the admin; the moderator only sees that one was sent.
          messages: sorted.map((m) => ({ id: m.id, fromPlayer: m.senderRole === 'user', name: m.senderName, text: m.text, attachment: Boolean(m.mediaId), createdAt: m.createdAt })),
        };
      }).sort((a, b) => Number(b.unread > 0) - Number(a.unread > 0) || b.lastAt - a.lastAt).slice(0, 40),
    });
  }));

  router.post('/mod/inbox/:userId/reply', onlyDesk, run(async (req, res) => {
    const target = deps.findUser(req.params.userId);
    const text = String((req.body as { text?: unknown } | undefined)?.text ?? '').trim();
    if (!target || target.isAdmin) return res.status(404).json({ error: 'Player not found.' });
    if (!text || text.length > 500) return res.status(400).json({ error: 'Write 1 to 500 characters.' });
    await deps.reply(req.authUser!, target, text);
    await deps.log(req.authUser!, 'MOD SUPPORT REPLY', target, text.slice(0, 100));
    res.json({ ok: true });
  }));

  router.post('/mod/inbox/:userId/read', onlyDesk, run(async (req, res) => {
    await deps.markRead(req.params.userId);
    res.json({ ok: true });
  }));
}
