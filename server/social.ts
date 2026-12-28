/**
 * Player cards, privacy, badges, friends and private chat. Nothing here moves money.
 * The tables are listed in tablesFilter so db:push never drops them.
 */
import type { Request, Response, Router } from 'express';
import type { UserRecord } from './types.ts';
import { TITLE_BADGE_IDS, catalogBadge, cleanBadgeInfo, isCatalogBadge, type BadgeInfoOverride } from '../src/lib/badgeCatalog.ts';

const TABLES = [
  `CREATE TABLE IF NOT EXISTS "social_privacy" ("user_id" text PRIMARY KEY NOT NULL, "incognito" boolean NOT NULL, "hide_tips" boolean NOT NULL, "no_requests" boolean NOT NULL, "no_messages" boolean NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS "social_badges" ("user_id" text NOT NULL, "badge" text NOT NULL, PRIMARY KEY ("user_id", "badge"))`,
  `CREATE TABLE IF NOT EXISTS "social_friends" ("low_id" text NOT NULL, "high_id" text NOT NULL, "requested_by" text NOT NULL, "accepted" boolean NOT NULL, "created_at" bigint NOT NULL, PRIMARY KEY ("low_id", "high_id"))`,
  `CREATE TABLE IF NOT EXISTS "social_messages" ("id" text PRIMARY KEY NOT NULL, "from_id" text NOT NULL, "to_id" text NOT NULL, "body" text NOT NULL, "created_at" bigint NOT NULL, "read_at" bigint)`,
  `CREATE INDEX IF NOT EXISTS "social_messages_pair_idx" ON "social_messages" ("to_id", "from_id", "created_at" DESC)`,
  `CREATE TABLE IF NOT EXISTS "badge_info" ("badge" text PRIMARY KEY NOT NULL, "name" text NOT NULL, "perks" text NOT NULL, "requirements" text NOT NULL, "restrictions" text NOT NULL, "warning" boolean, "review_withdrawals" boolean NOT NULL, "updated_at" bigint NOT NULL)`,
];
export const MAX_PENDING_SENT = 30;
export const MAX_MESSAGE = 500;
const MESSAGES_PER_MINUTE = 20;

type Pool = { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount?: number | null }> };
let db: () => Pool | null = () => null;
/** The server hands over its database here, so the rules can be tested without one. */
export function useSocialDb(connect: () => Pool | null): void {
  db = connect;
  loading = null;
}

const incognito = new Set<string>();
const hiddenTips = new Set<string>();
const noRequests = new Set<string>();
const noMessages = new Set<string>();
/**
 * Given by the admin. Mod and streamer are the existing moderator and stream permissions, so support, dev and degen live here.
 * DEGEN lets a player ask for a loan. The title badges (king, queen, ... scammer) are names only: no powers, no maintenance pass,
 * and nothing about money or withdrawals ever reads them.
 */
export const BADGES = ['support', 'dev', 'degen', ...TITLE_BADGE_IDS] as const;
export type Badge = (typeof BADGES)[number];
const badges = Object.fromEntries(BADGES.map((b) => [b, new Set<string>()])) as Record<Badge, Set<string>>;
/** Players the admin took the automatic NO DEPO badge off by hand. Stored in social_badges as "nodepo_off" so it never comes back by itself. */
const noDepoOff = new Set<string>();
export const noDepoRemovedByHand = (userId: string): boolean => noDepoOff.has(userId);
export async function setNoDepoShown(userId: string, shown: boolean): Promise<void> {
  await db()?.query(
    shown ? 'DELETE FROM social_badges WHERE user_id = $1 AND badge = $2' : 'INSERT INTO social_badges (user_id, badge) VALUES ($1,$2) ON CONFLICT (user_id, badge) DO NOTHING',
    [userId, 'nodepo_off'],
  );
  toggle(noDepoOff, userId, !shown);
}
/** What the admin wrote for each badge on the My badges page. Words only. */
const badgeInfo = new Map<string, BadgeInfoOverride>();
export const badgeInfoAll = (): Record<string, BadgeInfoOverride> => Object.fromEntries(badgeInfo);

/** True when one of this player's admin-given badges has "withdrawals wait for admin review" turned on. Off for every badge until the admin sets it. */
export const badgeSendsWithdrawalsToReview = (userId: string): boolean =>
  BADGES.some((b) => badges[b].has(userId) && badgeInfo.get(b)?.reviewWithdrawals === true);

export async function saveBadgeInfo(badge: string, raw: unknown): Promise<BadgeInfoOverride> {
  if (!isCatalogBadge(badge)) throw new Error('That badge does not exist.');
  const info = cleanBadgeInfo(raw);
  await db()?.query(
    'INSERT INTO badge_info (badge, name, perks, requirements, restrictions, warning, review_withdrawals, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (badge) DO UPDATE SET name = EXCLUDED.name, perks = EXCLUDED.perks, requirements = EXCLUDED.requirements, restrictions = EXCLUDED.restrictions, warning = EXCLUDED.warning, review_withdrawals = EXCLUDED.review_withdrawals, updated_at = EXCLUDED.updated_at',
    [badge, info.name ?? '', info.perks ?? '', info.requirements ?? '', info.restrictions ?? '', info.warning ?? null, info.reviewWithdrawals === true, Date.now()],
  );
  badgeInfo.set(badge, info);
  return info;
}
export const hasBadge = (userId: string, badge: Badge): boolean => badges[badge].has(userId);

const toggle = (set: Set<string>, id: string, on: boolean) => void (on ? set.add(id) : set.delete(id));

export interface Privacy {
  incognito: boolean;
  hideTips: boolean;
  allowRequests: boolean;
  /** Who may send private messages. The admin and support always can. */
  messages: 'friends' | 'none';
}
export const privacyOf = (userId: string): Privacy => ({
  incognito: incognito.has(userId),
  hideTips: hiddenTips.has(userId),
  allowRequests: !noRequests.has(userId),
  messages: noMessages.has(userId) ? 'none' : 'friends',
});
function remember(userId: string, p: Privacy) {
  toggle(incognito, userId, p.incognito);
  toggle(hiddenTips, userId, p.hideTips);
  toggle(noRequests, userId, !p.allowRequests);
  toggle(noMessages, userId, p.messages === 'none');
}

export async function setBadge(userId: string, badge: Badge, enabled: boolean): Promise<void> {
  await db()?.query(
    enabled ? 'INSERT INTO social_badges (user_id, badge) VALUES ($1,$2) ON CONFLICT (user_id, badge) DO NOTHING' : 'DELETE FROM social_badges WHERE user_id = $1 AND badge = $2',
    [userId, badge],
  );
  toggle(badges[badge], userId, enabled);
}
let loading: Promise<void> | null = null;

export const isIncognito = (userId: string): boolean => incognito.has(userId);
/** A tip stays off the public chat when either side asked for that. */
export const tipIsPrivate = (fromId: string, toId: string): boolean => hiddenTips.has(fromId) || hiddenTips.has(toId);

export function loadSocial(): Promise<void> {
  loading ??= (async () => {
    const p = db();
    if (!p) return;
    for (const q of TABLES) await p.query(q);
    for (const set of [incognito, hiddenTips, noRequests, noMessages, noDepoOff, ...Object.values(badges)]) set.clear();
    badgeInfo.clear();
    for (const r of (await p.query('SELECT user_id, incognito, hide_tips, no_requests, no_messages FROM social_privacy')).rows) {
      remember(r.user_id, { incognito: r.incognito, hideTips: r.hide_tips, allowRequests: !r.no_requests, messages: r.no_messages ? 'none' : 'friends' });
    }
    for (const r of (await p.query('SELECT user_id, badge FROM social_badges')).rows) {
      if (r.badge === 'nodepo_off') noDepoOff.add(r.user_id);
      else badges[r.badge as Badge]?.add(r.user_id);
    }
    for (const r of (await p.query('SELECT badge, name, perks, requirements, restrictions, warning, review_withdrawals FROM badge_info')).rows) {
      if (!catalogBadge(r.badge)) continue;
      badgeInfo.set(r.badge, {
        name: r.name,
        perks: r.perks,
        requirements: r.requirements,
        restrictions: r.restrictions,
        ...(typeof r.warning === 'boolean' ? { warning: r.warning } : {}),
        reviewWithdrawals: r.review_withdrawals === true,
      });
    }
  })().catch((err) => {
    loading = null;
    console.error('[social] could not load:', err);
  });
  return loading;
}

export const pair = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);

export type FriendState = 'none' | 'sent' | 'received' | 'friends';
export const friendState = (row: { requested_by: string; accepted: boolean } | undefined, viewerId: string): FriendState =>
  !row ? 'none' : row.accepted ? 'friends' : row.requested_by === viewerId ? 'sent' : 'received';

/** Who may see the numbers: the player themself and admins always; others unless the player is incognito. */
export const seesStats = (viewer: { id: string; isAdmin: boolean }, targetId: string): boolean =>
  viewer.isAdmin || viewer.id === targetId || !incognito.has(targetId);

export interface PlayerStats {
  pnlUsd: number;
  bets: number;
  bigWins: { game: string; profitUsd: number; multiplier: number; at: number }[];
}

async function stats(userId: string): Promise<PlayerStats> {
  const p = db();
  if (!p) return { pnlUsd: 0, bets: 0, bigWins: [] };
  const total = (await p.query('SELECT COUNT(*) AS bets, COALESCE(SUM(payout_usd - bet_usd), 0) AS pnl FROM bets WHERE user_id = $1', [userId])).rows[0];
  const wins = (await p.query('SELECT game, payout_usd - bet_usd AS profit, multiplier, created_at_ms FROM bets WHERE user_id = $1 AND payout_usd > bet_usd ORDER BY payout_usd - bet_usd DESC LIMIT 5', [userId])).rows;
  return {
    pnlUsd: Number(total?.pnl ?? 0),
    bets: Number(total?.bets ?? 0),
    bigWins: wins.map((w) => ({ game: String(w.game), profitUsd: Number(w.profit), multiplier: Number(w.multiplier), at: Number(w.created_at_ms) })),
  };
}

async function link(a: string, b: string): Promise<{ requested_by: string; accepted: boolean } | undefined> {
  return (await db()?.query('SELECT requested_by, accepted FROM social_friends WHERE low_id = $1 AND high_id = $2', pair(a, b)))?.rows[0];
}

/** Sends a request, or accepts theirs if they already asked. */
export async function requestFriend(fromId: string, toId: string, now = Date.now()): Promise<FriendState> {
  const p = db();
  if (!p) throw new Error('Friends are not available right now.');
  const state = friendState(await link(fromId, toId), fromId);
  if (state === 'friends' || state === 'sent') return state;
  if (state === 'received') return acceptFriend(fromId, toId);
  if (noRequests.has(toId)) throw new Error('This player is not accepting friend requests.');
  const pending = (await p.query('SELECT COUNT(*) AS n FROM social_friends WHERE requested_by = $1 AND NOT accepted', [fromId])).rows[0];
  if (Number(pending?.n ?? 0) >= MAX_PENDING_SENT) throw new Error('You have too many requests waiting. Cancel some first.');
  await p.query('INSERT INTO social_friends (low_id, high_id, requested_by, accepted, created_at) VALUES ($1,$2,$3,false,$4) ON CONFLICT (low_id, high_id) DO NOTHING', [...pair(fromId, toId), fromId, now]);
  return 'sent';
}

/** Only the person who was asked can accept. */
export async function acceptFriend(userId: string, fromId: string): Promise<FriendState> {
  const r = await db()?.query('UPDATE social_friends SET accepted = true WHERE low_id = $1 AND high_id = $2 AND requested_by = $3', [...pair(userId, fromId), fromId]);
  if (!r?.rowCount) throw new Error('There is no request to accept.');
  return 'friends';
}

/** Declines, cancels or unfriends. */
export async function removeFriend(userId: string, otherId: string): Promise<void> {
  await db()?.query('DELETE FROM social_friends WHERE low_id = $1 AND high_id = $2', pair(userId, otherId));
}

/** True when `toId` has already written to `fromId`, so there is something to reply to. */
async function wroteTo(toId: string, fromId: string): Promise<boolean> {
  return Boolean((await db()?.query('SELECT 1 FROM social_messages WHERE from_id = $1 AND to_id = $2 LIMIT 1', [toId, fromId]))?.rows.length);
}

/** Staff (admin or support) may write to anyone and be answered. Everyone else needs a friend who accepts messages. */
export async function canMessage(fromId: string, toId: string, staff: (id: string) => boolean): Promise<boolean> {
  if (staff(fromId)) return true;
  if (staff(toId) && (await wroteTo(toId, fromId))) return true;
  return !noMessages.has(toId) && friendState(await link(fromId, toId), fromId) === 'friends';
}

const sentAt = new Map<string, number[]>();

export async function sendMessage(fromId: string, toId: string, text: unknown, staff: (id: string) => boolean = () => false, now = Date.now()): Promise<{ id: string; fromId: string; text: string; createdAt: number }> {
  const p = db();
  const body = String(text ?? '').trim();
  if (!p) throw new Error('Messages are not available right now.');
  if (!body || body.length > MAX_MESSAGE) throw new Error(`Write 1 to ${MAX_MESSAGE} characters.`);
  if (!(await canMessage(fromId, toId, staff))) throw new Error('This player is not accepting your messages.');
  const recent = (sentAt.get(fromId) ?? []).filter((t) => t > now - 60_000);
  if (recent.length >= MESSAGES_PER_MINUTE) throw new Error('Slow down a little.');
  sentAt.set(fromId, [...recent, now]);
  const id = `fm_${now.toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  await p.query('INSERT INTO social_messages (id, from_id, to_id, body, created_at) VALUES ($1,$2,$3,$4,$5)', [id, fromId, toId, body, now]);
  return { id, fromId, text: body, createdAt: now };
}

async function conversation(userId: string, otherId: string, staff: (id: string) => boolean) {
  const p = db();
  const open = p && (friendState(await link(userId, otherId), userId) === 'friends' || staff(userId) || (staff(otherId) && (await wroteTo(otherId, userId))));
  if (!p || !open) throw new Error('You can only message friends.');
  await p.query('UPDATE social_messages SET read_at = $3 WHERE to_id = $1 AND from_id = $2 AND read_at IS NULL', [userId, otherId, Date.now()]);
  const rows = (await p.query('SELECT id, from_id, body, created_at FROM social_messages WHERE (from_id = $1 AND to_id = $2) OR (from_id = $2 AND to_id = $1) ORDER BY created_at DESC LIMIT 100', [userId, otherId])).rows;
  return rows.reverse().map((r) => ({ id: r.id, fromId: r.from_id, text: r.body, createdAt: Number(r.created_at) }));
}

type Req = Request & { authUser?: UserRecord };
type Mw = (req: any, res: Response, next: () => void) => void;

export interface SocialDeps {
  requireAuth: Mw;
  getUser: (idOrName: string) => UserRecord | undefined;
  /** The same test the admin console uses. */
  isAdmin: (user: UserRecord) => boolean;
  vipTier: (user: UserRecord) => string | null;
  /** Tells an online player to refresh. */
  ping: (userId: string) => void;
  notify: (userId: string, title: string, message: string) => void;
  requireAdmin: Mw;
  isModerator: (userId: string) => boolean;
  setModerator: (userId: string, enabled: boolean) => Promise<void>;
  moderatorIds: () => string[];
  setStreamer: (userId: string, enabled: boolean, by: string) => Promise<void>;
  streamerIds: () => string[];
  /** Tells every open page to reload the badges, and the player to reload their account. */
  badgesChanged: (userId: string) => void;
  /** Tells every open page to reload the badge names, perks and requirements. */
  badgeInfoChanged: () => void;
  log: (actor: UserRecord, action: string, target: UserRecord) => Promise<void>;
  /** Saves only the site look (colours, fonts, zoom, moved elements) and returns the new site settings. */
  saveTheme: (actor: UserRecord, theme: unknown) => Promise<unknown>;
}

export function registerSocialRoutes(router: Router, deps: SocialDeps): void {
  const run = (fn: (req: Req, res: Response, me: UserRecord) => Promise<unknown>) => async (req: Req, res: Response) => {
    try {
      await loadSocial();
      await fn(req, res, req.authUser!);
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      // Our own messages are full sentences; anything else is a fault we keep to ourselves.
      if (/\.$/.test(message)) res.status(400).json({ error: message });
      else {
        console.error('[social]', err);
        res.status(500).json({ error: 'Something went wrong. Please try again.' });
      }
    }
  };
  const other = (req: Req, me: UserRecord): UserRecord => {
    const target = deps.getUser(String(req.params.id));
    if (!target || target.id === me.id) throw new Error('Player not found.');
    return target;
  };

  const staff = (id: string): boolean => {
    const u = deps.getUser(id);
    return Boolean(u && !u.suspended && (deps.isAdmin(u) || badges.support.has(id)));
  };
  /** NO DEPO is given by itself to every player with no credited deposit, and leaves after the first one. If the admin removes it by hand it stays off. */
  const noDepositYet = (id: string): boolean => {
    const u = deps.getUser(id);
    return Boolean(u && !deps.isAdmin(u) && !u.hasDeposited && !noDepoOff.has(id));
  };
  const badgesOf = (id: string): string[] => [
    ...(deps.isModerator(id) ? ['mod'] : []),
    ...(badges.support.has(id) ? ['support'] : []),
    ...(deps.streamerIds().includes(id) ? ['streamer'] : []),
    ...(badges.dev.has(id) ? ['dev'] : []),
    ...(badges.degen.has(id) ? ['degen'] : []),
    ...TITLE_BADGE_IDS.filter((b) => badges[b].has(id)),
    ...(noDepositYet(id) ? ['nodepo'] : []),
  ];

  router.get('/badges', run(async (_req, res) => {
    // The automatic NO DEPO badge is left out of this list (it would hold every new account); chat messages carry it instead.
    const ids = new Set([...deps.moderatorIds(), ...deps.streamerIds(), ...Object.values(badges).flatMap((set) => [...set])]);
    res.json({ badges: Object.fromEntries([...ids].map((id) => [id, badgesOf(id)])), noDepoOff: [...noDepoOff] });
  }));

  /** Names, perks and requirements the admin wrote. Anyone may read them; the My badges page shows them. */
  router.get('/badges/info', run(async (_req, res) => res.json({ info: badgeInfoAll() })));

  router.post('/admin/badges/info', deps.requireAdmin, run(async (req, res, me) => {
    const { badge, ...rest } = (req.body ?? {}) as Record<string, unknown>;
    const info = await saveBadgeInfo(String(badge ?? ''), rest);
    await deps.log(me, `BADGE INFO ${String(badge).toUpperCase()} SAVED`, me);
    deps.badgeInfoChanged();
    res.json({ badge, info });
  }));

  router.post('/admin/users/:id/badges', deps.requireAdmin, run(async (req, res, me) => {
    const target = deps.getUser(String(req.params.id));
    const { badge, enabled } = (req.body ?? {}) as { badge?: unknown; enabled?: unknown };
    if (!target) return res.status(404).json({ error: 'Player not found.' });
    if (typeof enabled !== 'boolean' || !['mod', 'streamer', 'nodepo', ...BADGES].includes(badge as string)) throw new Error(`Choose one of: mod, streamer, nodepo, ${BADGES.join(', ')}.`);
    if (badge === 'mod') await deps.setModerator(target.id, enabled);
    else if (badge === 'nodepo') await setNoDepoShown(target.id, enabled);
    else if (badge === 'streamer') await deps.setStreamer(target.id, enabled, me.email);
    else await setBadge(target.id, badge as Badge, enabled);
    await deps.log(me, `BADGE ${String(badge).toUpperCase()} ${enabled ? 'GIVEN' : 'REMOVED'}`, target);
    deps.badgesChanged(target.id);
    res.json({ badges: badgesOf(target.id) });
  }));

  /** The admin and DEV badge holders edit the site look. Nothing else in the site settings can be changed here. */
  router.post('/design/theme', deps.requireAuth, run(async (req, res, me) => {
    if (me.suspended || !(deps.isAdmin(me) || badges.dev.has(me.id))) return void res.status(403).json({ error: 'Only the admin and DEV badge holders can edit the site look.' });
    res.json({ siteSettings: await deps.saveTheme(me, (req.body ?? {}).uiTheme) });
  }));

  router.get('/players/:id', deps.requireAuth, run(async (req, res, me) => {
    const target = deps.getUser(String(req.params.id));
    if (!target) return res.status(404).json({ error: 'This player has no profile.' });
    const state = target.id === me.id ? 'none' : friendState(await link(me.id, target.id), me.id);
    const isAdmin = deps.isAdmin(me);
    const open = seesStats({ id: me.id, isAdmin }, target.id);
    res.json({
      id: target.id,
      username: target.username,
      avatarUrl: target.avatarUrl ?? null,
      self: target.id === me.id,
      incognito: incognito.has(target.id),
      friend: state,
      canTip: target.id !== me.id && open && !target.suspended,
      badges: badgesOf(target.id),
      canRequest: !noRequests.has(target.id),
      canMessage: target.id !== me.id && (await canMessage(me.id, target.id, staff)),
      adminView: isAdmin,
      supportView: !isAdmin && badges.support.has(me.id) && !deps.isAdmin(target),
      ...(open
        ? {
            stats: {
              vipTier: deps.vipTier(target),
              wagerUsd: target.wagerCompletedUsd || 0,
              kyc: target.kyc.status === 'verified' || target.kyc.status === 'pending' ? target.kyc.status : 'unverified',
              ...(await stats(target.id)),
            },
          }
        : {}),
    });
  }));

  router.get('/social/privacy', deps.requireAuth, run(async (_req, res, me) => res.json(privacyOf(me.id))));

  router.post('/social/privacy', deps.requireAuth, run(async (req, res, me) => {
    const body = (req.body ?? {}) as Partial<Privacy>;
    const next: Privacy = {
      incognito: body.incognito === true,
      hideTips: body.hideTips === true,
      allowRequests: body.allowRequests !== false,
      messages: body.messages === 'none' ? 'none' : 'friends',
    };
    await db()?.query(
      'INSERT INTO social_privacy (user_id, incognito, hide_tips, no_requests, no_messages) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (user_id) DO UPDATE SET incognito = $2, hide_tips = $3, no_requests = $4, no_messages = $5',
      [me.id, next.incognito, next.hideTips, !next.allowRequests, next.messages === 'none'],
    );
    remember(me.id, next);
    res.json(next);
  }));

  /** The Personal tab: requests waiting for me, then my friends with their newest line and unread count. */
  router.get('/friends', deps.requireAuth, run(async (_req, res, me) => {
    const p = db();
    const links = p ? (await p.query('SELECT low_id, high_id, requested_by, accepted FROM social_friends WHERE low_id = $1 OR high_id = $1 ORDER BY created_at DESC LIMIT 300', [me.id])).rows : [];
    const unread = new Map<string, number>(p ? (await p.query('SELECT from_id, COUNT(*) AS n FROM social_messages WHERE to_id = $1 AND read_at IS NULL GROUP BY from_id', [me.id])).rows.map((r) => [r.from_id, Number(r.n)] as [string, number]) : []);
    const people = links.flatMap((l) => {
      const u = deps.getUser(l.low_id === me.id ? l.high_id : l.low_id);
      return u ? [{ userId: u.id, username: u.username, avatarUrl: u.avatarUrl ?? null, state: friendState(l, me.id), unread: unread.get(u.id) ?? 0 }] : [];
    });
    const friends = people.filter((x) => x.state === 'friends');
    const partners = p ? (await p.query('SELECT DISTINCT CASE WHEN from_id = $1 THEN to_id ELSE from_id END AS other FROM social_messages WHERE from_id = $1 OR to_id = $1 LIMIT 100', [me.id])).rows : [];
    for (const { other: id } of partners) {
      const u = deps.getUser(id);
      if (u && !friends.some((f) => f.userId === id) && (staff(id) || staff(me.id))) friends.push({ userId: id, username: u.username, avatarUrl: u.avatarUrl ?? null, state: 'none', unread: unread.get(id) ?? 0 });
    }
    res.json({
      requests: people.filter((x) => x.state === 'received'),
      friends: friends.sort((a, b) => b.unread - a.unread || a.username.localeCompare(b.username)),
      // Requests I sent that are still waiting, so I can see and cancel them.
      sent: people.filter((x) => x.state === 'sent'),
    });
  }));

  router.post('/friends/:id/request', deps.requireAuth, run(async (req, res, me) => {
    const target = other(req, me);
    if (me.suspended || target.suspended) throw new Error('This request cannot be sent.');
    const before = friendState(await link(me.id, target.id), me.id);
    const state = await requestFriend(me.id, target.id);
    if (state !== before) {
      deps.notify(target.id, state === 'friends' ? 'Friend request accepted' : 'New friend request', state === 'friends' ? `@${me.username} is now your friend.` : `@${me.username} sent you a friend request. Open Chat to accept or decline it.`);
      deps.ping(target.id);
    }
    res.json({ friend: state });
  }));

  router.post('/friends/:id/accept', deps.requireAuth, run(async (req, res, me) => {
    const target = other(req, me);
    const state = await acceptFriend(me.id, target.id);
    deps.notify(target.id, 'Friend request accepted', `@${me.username} accepted your friend request.`);
    deps.ping(target.id);
    res.json({ friend: state });
  }));

  router.delete('/friends/:id', deps.requireAuth, run(async (req, res, me) => {
    const target = other(req, me);
    await removeFriend(me.id, target.id);
    deps.ping(target.id);
    res.json({ friend: 'none' });
  }));

  router.get('/friends/:id/messages', deps.requireAuth, run(async (req, res, me) => res.json({ messages: await conversation(me.id, other(req, me).id, staff) })));

  router.post('/friends/:id/messages', deps.requireAuth, run(async (req, res, me) => {
    const target = other(req, me);
    if (me.suspended) throw new Error('Suspended accounts cannot send messages.');
    const message = await sendMessage(me.id, target.id, req.body?.text, staff);
    deps.ping(target.id);
    res.json({ message });
  }));
}
