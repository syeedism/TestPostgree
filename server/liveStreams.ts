/**
 * Live game streams on the site's own chat room. Admin can always stream; admin can give any
 * player permission to stream too. Permissions live in a small table made on demand
 * (listed in the drizzle tablesFilter so a deploy keeps it). Video goes peer to peer (WebRTC);
 * this server only relays signals over the existing /ws socket.
 */
import crypto from 'node:crypto';
import type { Request, Response, Router } from 'express';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import { ADMIN_EMAIL, DEFAULT_SITE_SETTINGS, getUsdValue, store } from './store.ts';
import { chatTimeoutMessage, isChatModerator } from './moderator.ts';
import { broadcastEvent } from './rainEngine.ts';
import { StreamHub, iceServersFromEnv, type StreamPeer } from './liveStreamsCore.ts';
import type { UserRecord } from './types.ts';

const TABLE_SQL = `CREATE TABLE IF NOT EXISTS "stream_permissions" (
  "user_id" text PRIMARY KEY NOT NULL,
  "granted_by" text NOT NULL,
  "granted_at" bigint NOT NULL
)`;

const MAX_VIEWERS = Math.max(1, Math.min(100, Number(process.env['STREAM_MAX_VIEWERS']) || 20));

interface Grant {
  userId: string;
  grantedBy: string;
  grantedAt: number;
}

const grants = new Map<string, Grant>();
let loaded: Promise<void> | null = null;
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

function loadGrants(): Promise<void> {
  if (!loaded) {
    loaded = (async () => {
      const p = await pool();
      if (!p) return;
      const r = await p.query('SELECT user_id, granted_by, granted_at FROM stream_permissions');
      for (const row of r.rows) {
        grants.set(row.user_id, { userId: row.user_id, grantedBy: row.granted_by, grantedAt: Number(row.granted_at) });
      }
    })().catch((err) => {
      loaded = null;
      throw err;
    });
  }
  return loaded;
}

export { loadGrants as loadStreamGrants };
export const streamerIds = (): string[] => [...grants.keys()];

/** Gives or removes the right to go live (the streamer badge). */
export async function setStreamPermission(userId: string, allow: boolean, grantedBy: string): Promise<void> {
  await loadGrants();
  const p = await pool();
  if (allow) {
    const g = { userId, grantedBy, grantedAt: Date.now() };
    if (p) {
      await p.query(
        'INSERT INTO stream_permissions (user_id, granted_by, granted_at) VALUES ($1, $2, $3) ON CONFLICT (user_id) DO UPDATE SET granted_by = $2, granted_at = $3',
        [g.userId, g.grantedBy, g.grantedAt]
      );
    }
    grants.set(userId, g);
  } else {
    if (p) await p.query('DELETE FROM stream_permissions WHERE user_id = $1', [userId]);
    grants.delete(userId);
    streamHub.endStreamsOfUser(userId, 'Admin removed stream permission.');
  }
  broadcastEvent('streams:permission', { userId, canStream: canUserStream(userId) });
}

export function isVerifiedAdminUser(user: UserRecord | undefined): boolean {
  return Boolean(user && user.isAdmin && user.email?.toLowerCase() === ADMIN_EMAIL && user.authMethod === 'google');
}

export function canUserStream(userId: string): boolean {
  const user = store.users[userId];
  if (!user || user.suspended) return false;
  return isVerifiedAdminUser(user) || grants.has(userId);
}

export const streamHub = new StreamHub({
  maxViewers: MAX_VIEWERS,
  canStream: canUserStream,
  findUser: (id) => {
    const u = store.users[id];
    return u ? { id: u.id, username: u.username, avatarUrl: u.avatarUrl, suspended: u.suspended } : undefined;
  },
  isAdmin: (id) => isVerifiedAdminUser(store.users[id]),
  broadcast: broadcastEvent,
  iceServers: () => iceServersFromEnv(process.env),
  newId: () => crypto.randomBytes(6).toString('hex'),
  now: () => Date.now(),
  // Stream chat follows the same rules as public chat: timeouts, chat switched off, funded wallet.
  chatBlock: (id) => {
    const u = store.users[id];
    if (!u) return 'Sign in to chat.';
    const timedOut = chatTimeoutMessage(id);
    if (timedOut) return timedOut;
    if (!(store.rainConfig.siteSettings || DEFAULT_SITE_SETTINGS).chatEnabled) return 'Chat is temporarily muted by Admin.';
    const funded =
      u.hasDeposited || getUsdValue(u.balances) > 0 || (u.rainBalanceUsdt || 0) > 0 || (u.bonusBalanceUsdt || 0) > 0;
    if (!funded) return 'Deposit or hold a funded Main, Rain, or Bonus wallet balance to chat.';
    return null;
  },
  isModerator: (id) => isChatModerator(id),
});

/** Called once per new /ws socket. Returns the helpers server.ts needs for that socket. */
export function attachStreamPeer(send: (event: string, data: unknown) => void) {
  const peer: StreamPeer = { peerId: crypto.randomBytes(8).toString('hex'), send };
  streamHub.addPeer(peer);
  void loadGrants().catch((err) => console.error('[streams] permissions load failed:', err?.message));
  return {
    setUser: (userId?: string) => streamHub.setPeerUser(peer.peerId, userId),
    handle: (msg: { type?: string }) => streamHub.handle(peer.peerId, msg),
    close: () => streamHub.removePeer(peer.peerId),
  };
}

type Guard = (req: any, res: Response, next: any) => void;
type AuthedReq = Request & { authUser?: UserRecord };

export function registerLiveStreamRoutes(
  router: Router,
  requireAuth: Guard,
  requireAdmin: Guard,
  audit: (adminEmail: string, action: string, user: { id: string; username: string }, reason: string) => Promise<void>
) {
  const fail = (res: Response, e: unknown) => {
    console.error('[streams] failed:', (e as Error)?.message);
    res.status(500).json({ error: 'Stream settings could not be saved or read. Try again.' });
  };

  router.get('/streams', async (_req, res) => {
    res.json({ streams: streamHub.list(), maxViewers: MAX_VIEWERS });
  });

  router.get('/streams/me', requireAuth, async (req: AuthedReq, res: Response) => {
    try {
      await loadGrants();
      res.json({ canStream: canUserStream(req.authUser!.id), isAdmin: isVerifiedAdminUser(req.authUser) });
    } catch (e) {
      fail(res, e);
    }
  });

  router.get('/admin/streamers', requireAdmin, async (_req, res: Response) => {
    try {
      await loadGrants();
      const list = [...grants.values()]
        .map((g) => ({ ...g, username: store.users[g.userId]?.username || '(deleted user)' }))
        .sort((a, b) => b.grantedAt - a.grantedAt);
      res.json({ streamers: list, streams: streamHub.list(), maxViewers: MAX_VIEWERS });
    } catch (e) {
      fail(res, e);
    }
  });

  router.post('/admin/streamers', requireAdmin, async (req: AuthedReq, res: Response) => {
    const { username, userId, allow } = (req.body || {}) as { username?: string; userId?: string; allow?: boolean };
    const name = typeof username === 'string' ? username.trim().replace(/^@/, '').toLowerCase() : '';
    const target =
      (userId && store.users[userId]) ||
      (name ? Object.values(store.users).find((u) => u.username?.toLowerCase() === name) : undefined);
    if (!target) {
      res.status(404).json({ error: 'No player with that username.' });
      return;
    }
    try {
      const admin = req.authUser!;
      await setStreamPermission(target.id, allow !== false, admin.email);
      if (allow === false) await audit(admin.email, 'REMOVE STREAM PERMISSION', target, 'Player can no longer go live');
      else await audit(admin.email, 'GIVE STREAM PERMISSION', target, 'Player can go live in the chat room');
      res.json({ ok: true, userId: target.id, username: target.username, canStream: canUserStream(target.id) });
    } catch (e) {
      fail(res, e);
    }
  });

  router.post('/admin/streams/:streamId/stop', requireAdmin, async (req: AuthedReq, res: Response) => {
    const s = streamHub.list().find((x) => x.id === req.params.streamId);
    if (!s) {
      res.status(404).json({ error: 'That stream already ended.' });
      return;
    }
    streamHub.endStream(s.id, 'Admin ended the stream.');
    await audit(req.authUser!.email, 'STOP LIVE STREAM', { id: s.hostUserId, username: s.hostUsername }, s.title).catch(() => null);
    res.json({ ok: true });
  });
}
