/**
 * VIP transfer requests — runtime binding (DB/memory storage, routes, approval → wager milestone).
 * Rules live in vipTransfersCore.ts.
 */
import crypto from 'node:crypto';
import type { NextFunction, Request, Response, Router } from 'express';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db, isPostgresConfigured } from '../src/db/index.ts';
import { vipTransfers } from '../src/db/schema.ts';
import { insertAdminLogDb, upsertUserDb } from '../src/db/repository.ts';
import { notifyUserTransactionEvent, notifyUserWalletUpdated } from './rainEngine.ts';
import { sendVipTransferAdminAlert, sendVipTransferEmail } from './emailService.ts';
import { roundCrypto, saveNow, store } from './store.ts';
import type { AdminAuditLog, UserRecord, UserWagerMilestone } from './types.ts';
import {
  MAX_SUBMISSIONS_PER_DAY,
  VIP_TRANSFER_MIN_DEPOSIT_USD,
  VIP_TRANSFER_MIN_ODD,
  VIP_TRANSFER_TIERS,
  generateChallengeMultiplier,
  isChallengeFresh,
  meetsMinDeposit,
  platformAccountKey,
  tierInfo,
  toPlayerView,
  validateSubmission,
  VIP_TRANSFER_CHALLENGE_TTL_MS,
  type VipTransfer,
  type VipTransferStatus,
} from './vipTransfersCore.ts';

interface AuthedRequest extends Request {
  authUser?: UserRecord;
}

// ---------------------------------------------------------------------------
// Storage: Postgres when configured, in-memory otherwise
// ---------------------------------------------------------------------------

const mem = new Map<string, VipTransfer>();

type Row = typeof vipTransfers.$inferSelect;

function fromRow(r: Row, withImage: boolean): VipTransfer {
  return {
    id: r.id,
    userId: r.userId,
    username: r.username,
    status: r.status as VipTransferStatus,
    challengeMultiplier: r.challengeMultiplier,
    challengeIssuedAt: Number(r.challengeIssuedAtMs),
    platformName: r.platformName ?? undefined,
    platformUsername: r.platformUsername ?? undefined,
    claimedWagerUsd: r.claimedWagerUsd ?? undefined,
    tier: (r.tier ?? undefined) as VipTransfer['tier'],
    submittedAt: r.submittedAtMs != null ? Number(r.submittedAtMs) : undefined,
    reviewedAt: r.reviewedAtMs != null ? Number(r.reviewedAtMs) : undefined,
    reviewedBy: r.reviewedBy ?? undefined,
    adminNote: r.adminNote ?? undefined,
    milestoneId: r.milestoneId ?? undefined,
    betslipImage: withImage ? r.betslipImage ?? undefined : undefined,
  };
}

async function save(t: VipTransfer): Promise<void> {
  if (!isPostgresConfigured()) {
    mem.set(t.id, { ...t });
    return;
  }
  const values = {
    id: t.id,
    userId: t.userId,
    username: t.username,
    status: t.status,
    challengeMultiplier: t.challengeMultiplier,
    challengeIssuedAtMs: t.challengeIssuedAt,
    platformName: t.platformName ?? null,
    platformUsername: t.platformUsername ?? null,
    claimedWagerUsd: t.claimedWagerUsd ?? null,
    tier: t.tier ?? null,
    submittedAtMs: t.submittedAt ?? null,
    reviewedAtMs: t.reviewedAt ?? null,
    reviewedBy: t.reviewedBy ?? null,
    adminNote: t.adminNote ?? null,
    milestoneId: t.milestoneId ?? null,
    betslipImage: t.betslipImage ?? null,
  };
  const { id: _id, ...rest } = values;
  await db.insert(vipTransfers).values(values).onConflictDoUpdate({ target: vipTransfers.id, set: rest });
}

async function getById(id: string): Promise<VipTransfer | null> {
  if (!isPostgresConfigured()) return mem.get(id) ? { ...mem.get(id)! } : null;
  const rows = await db.select().from(vipTransfers).where(eq(vipTransfers.id, id)).limit(1);
  return rows[0] ? fromRow(rows[0], true) : null;
}

/** All of one player's rows, newest first. Images are never loaded here. */
async function listForUser(userId: string): Promise<VipTransfer[]> {
  if (!isPostgresConfigured()) {
    return [...mem.values()]
      .filter((t) => t.userId === userId)
      .sort((a, b) => b.challengeIssuedAt - a.challengeIssuedAt)
      .map(({ betslipImage: _i, ...rest }) => rest);
  }
  const rows = await db
    .select(listColumns())
    .from(vipTransfers)
    .where(eq(vipTransfers.userId, userId))
    .orderBy(desc(vipTransfers.challengeIssuedAtMs))
    .limit(30);
  return rows.map((r) => fromRow({ ...r, betslipImage: null }, false));
}

async function listByStatus(statuses: VipTransferStatus[], limit: number): Promise<VipTransfer[]> {
  if (!isPostgresConfigured()) {
    return [...mem.values()]
      .filter((t) => statuses.includes(t.status))
      .sort((a, b) => (b.submittedAt || b.challengeIssuedAt) - (a.submittedAt || a.challengeIssuedAt))
      .slice(0, limit)
      .map(({ betslipImage: _i, ...rest }) => rest);
  }
  const rows = await db
    .select(listColumns())
    .from(vipTransfers)
    .where(inArray(vipTransfers.status, statuses))
    .orderBy(desc(vipTransfers.submittedAtMs))
    .limit(limit);
  return rows.map((r) => fromRow({ ...r, betslipImage: null }, false));
}

function listColumns() {
  return {
    id: vipTransfers.id,
    userId: vipTransfers.userId,
    username: vipTransfers.username,
    status: vipTransfers.status,
    challengeMultiplier: vipTransfers.challengeMultiplier,
    challengeIssuedAtMs: vipTransfers.challengeIssuedAtMs,
    platformName: vipTransfers.platformName,
    platformUsername: vipTransfers.platformUsername,
    claimedWagerUsd: vipTransfers.claimedWagerUsd,
    tier: vipTransfers.tier,
    submittedAtMs: vipTransfers.submittedAtMs,
    reviewedAtMs: vipTransfers.reviewedAtMs,
    reviewedBy: vipTransfers.reviewedBy,
    adminNote: vipTransfers.adminNote,
    milestoneId: vipTransfers.milestoneId,
  };
}

/** Platform accounts already pending/approved (so one old account can't be transferred twice). */
async function takenAccountKeys(excludeId?: string): Promise<Set<string>> {
  const rows = await listByStatus(['pending', 'approved'], 2000);
  const keys = new Set<string>();
  for (const r of rows) {
    if (r.id === excludeId || !r.platformName || !r.platformUsername) continue;
    keys.add(platformAccountKey(r.platformName, r.platformUsername));
  }
  return keys;
}

async function appendLog(entry: Omit<AdminAuditLog, 'id' | 'createdAt'>) {
  const row: AdminAuditLog = { ...entry, id: `adm_${crypto.randomUUID().slice(0, 12)}`, createdAt: Date.now() };
  store.adminLogs.unshift(row);
  if (store.adminLogs.length > 200) store.adminLogs.length = 200;
  await insertAdminLogDb(row);
}

function newId(): string {
  return `vt_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

// ---------------------------------------------------------------------------
// Player flow
// ---------------------------------------------------------------------------

async function playerStatus(user: UserRecord) {
  const rows = await listForUser(user.id);
  const hasPending = rows.some((r) => r.status === 'pending');
  const hasApproved = rows.some((r) => r.status === 'approved');
  const eligible = meetsMinDeposit(user.totalDepositedUsd || 0);

  let draft = rows.find((r) => r.status === 'draft') || null;
  const canSubmit = eligible && !hasPending && !hasApproved;
  if (canSubmit) {
    const now = Date.now();
    if (!draft || !isChallengeFresh(draft.challengeIssuedAt, now)) {
      draft = {
        id: draft?.id || newId(),
        userId: user.id,
        username: user.username,
        status: 'draft',
        challengeMultiplier: generateChallengeMultiplier((min, max) => crypto.randomInt(min, max)),
        challengeIssuedAt: now,
      };
      await save(draft);
    }
  }

  return {
    minDepositUsd: VIP_TRANSFER_MIN_DEPOSIT_USD,
    totalDepositedUsd: Math.round((user.totalDepositedUsd || 0) * 100) / 100,
    eligible,
    canSubmit,
    hasPending,
    hasApproved,
    tiers: VIP_TRANSFER_TIERS,
    challenge:
      canSubmit && draft
        ? {
            multiplier: draft.challengeMultiplier,
            issuedAt: draft.challengeIssuedAt,
            expiresAt: draft.challengeIssuedAt + VIP_TRANSFER_CHALLENGE_TTL_MS,
          }
        : null,
    requests: rows.filter((r) => r.status !== 'draft').slice(0, 5).map(toPlayerView),
  };
}

async function submit(user: UserRecord, body: Record<string, unknown>) {
  if (!meetsMinDeposit(user.totalDepositedUsd || 0)) {
    throw httpError(403, `Deposit at least $${VIP_TRANSFER_MIN_DEPOSIT_USD} first to start a VIP transfer.`);
  }
  const rows = await listForUser(user.id);
  if (rows.some((r) => r.status === 'pending')) throw httpError(409, 'You already have a transfer waiting for review.');
  if (rows.some((r) => r.status === 'approved')) throw httpError(409, 'Your VIP transfer was already approved.');
  const since = Date.now() - 24 * 3600 * 1000;
  if (rows.filter((r) => (r.submittedAt || 0) > since).length >= MAX_SUBMISSIONS_PER_DAY) {
    throw httpError(429, 'Too many submissions today. Please try again tomorrow.');
  }

  const draft = rows.find((r) => r.status === 'draft');
  if (!draft || !isChallengeFresh(draft.challengeIssuedAt, Date.now())) {
    throw httpError(409, 'Your random multiplier expired. Reopen the form to get a new one.');
  }

  const v = validateSubmission({
    platformName: body.platformName,
    platformUsername: body.platformUsername,
    claimedWagerUsd: body.claimedWagerUsd,
    tier: body.tier,
    betslipImage: body.betslipImage,
  });
  if (!v.ok) throw httpError(400, v.error);

  const taken = await takenAccountKeys(draft.id);
  if (taken.has(platformAccountKey(v.value.platformName, v.value.platformUsername))) {
    throw httpError(409, 'That platform account has already been submitted for transfer.');
  }

  const t: VipTransfer = {
    ...draft,
    username: user.username,
    status: 'pending',
    ...v.value,
    submittedAt: Date.now(),
  };
  await save(t);
  const info = {
    id: t.id,
    platformName: t.platformName,
    platformUsername: t.platformUsername,
    claimedWagerUsd: t.claimedWagerUsd,
  };
  void sendVipTransferEmail(user, 'submitted', info).catch(() => {});
  void sendVipTransferAdminAlert(user.username, info).catch(() => {});
  return toPlayerView(t);
}

// ---------------------------------------------------------------------------
// Admin review
// ---------------------------------------------------------------------------

function adminView(t: VipTransfer) {
  return {
    ...toPlayerView(t),
    userId: t.userId,
    username: t.username,
    challengeMultiplier: t.challengeMultiplier,
    reviewedBy: t.reviewedBy ?? null,
    milestoneId: t.milestoneId ?? null,
    adminNote: t.adminNote ?? null,
    userTotalDepositedUsd: Math.round((store.users[t.userId]?.totalDepositedUsd || 0) * 100) / 100,
  };
}

async function review(
  adminEmail: string,
  id: string,
  decision: unknown,
  tierOverride: unknown,
  noteRaw: unknown
) {
  const t = await getById(id);
  if (!t) throw httpError(404, 'Request not found.');
  if (t.status !== 'pending') throw httpError(409, `This request is already ${t.status}.`);
  const note = String(noteRaw ?? '').trim().slice(0, 300);
  const user = store.users[t.userId];

  if (decision === 'reject') {
    if (note.length < 3) throw httpError(400, 'Add a short reason so the player knows why.');
    t.status = 'rejected';
    t.adminNote = note;
    t.reviewedAt = Date.now();
    t.reviewedBy = adminEmail;
    await save(t);
    await appendLog({
      adminEmail,
      action: 'VIP_TRANSFER_REJECT',
      targetUserId: t.userId,
      targetUsername: t.username,
      reason: `${t.platformName}/${t.platformUsername}: ${note}`.slice(0, 200),
    });
    if (user) {
      notifyPlayer(user, 'rejected', `Your VIP transfer was not approved. ${note}`);
      void sendVipTransferEmail(user, 'rejected', {
        id: t.id,
        platformName: t.platformName,
        platformUsername: t.platformUsername,
        claimedWagerUsd: t.claimedWagerUsd,
        adminNote: note,
      }).catch(() => {});
    }
    return adminView(t);
  }

  if (decision !== 'approve') throw httpError(400, 'Decision must be approve or reject.');
  if (!user) throw httpError(404, 'That player no longer exists.');
  const tier = tierInfo(tierOverride ?? t.tier);
  if (!tier) throw httpError(400, 'Choose a valid milestone.');

  // One approved transfer per player, and one per old platform account.
  const mine = await listForUser(user.id);
  if (mine.some((r) => r.status === 'approved')) throw httpError(409, 'This player already has an approved transfer.');
  const taken = await takenAccountKeys(t.id);
  if (t.platformName && t.platformUsername && taken.has(platformAccountKey(t.platformName, t.platformUsername))) {
    throw httpError(409, 'That platform account was already approved or is pending on another request.');
  }

  if (!Array.isArray(user.wagerMilestones)) user.wagerMilestones = [];
  if (user.wagerMilestones.length >= 40) user.wagerMilestones = user.wagerMilestones.slice(0, 39);
  const milestone: UserWagerMilestone = {
    id: `MS-${crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`,
    title: `VIP Transfer: wager $${tier.wagerUsd.toLocaleString('en-US')} → $${tier.rewardUsd} cash`,
    targetWagerUsd: tier.wagerUsd,
    progressWagerUsd: 0,
    minOdd: VIP_TRANSFER_MIN_ODD,
    rewardUsdt: roundCrypto('USDT', tier.rewardUsd),
    walletType: 'main',
    wagerMultiplier: 0,
    status: 'ACTIVE',
    createdAt: Date.now(),
    createdBy: adminEmail,
  };
  user.wagerMilestones.unshift(milestone);

  t.status = 'approved';
  t.tier = tier.tier;
  t.adminNote = note || undefined;
  t.reviewedAt = Date.now();
  t.reviewedBy = adminEmail;
  t.milestoneId = milestone.id;
  await save(t);
  await appendLog({
    adminEmail,
    action: 'VIP_TRANSFER_APPROVE',
    targetUserId: user.id,
    targetUsername: user.username,
    reason: `${t.platformName}/${t.platformUsername} -> wager $${tier.wagerUsd} for $${tier.rewardUsd} cash (${milestone.id})`.slice(0, 200),
  });
  saveNow();
  await upsertUserDb(user);
  notifyUserWalletUpdated(user.id);
  notifyPlayer(
    user,
    'approved',
    `VIP transfer approved! Wager $${tier.wagerUsd.toLocaleString('en-US')} (bets at ${VIP_TRANSFER_MIN_ODD}x or higher) on HourDrop to claim $${tier.rewardUsd} cash, paid to your Main Wallet automatically. Follow your progress in Wager Progress.`
  );
  void sendVipTransferEmail(user, 'approved', {
    id: t.id,
    platformName: t.platformName,
    platformUsername: t.platformUsername,
    claimedWagerUsd: t.claimedWagerUsd,
    tierWagerUsd: tier.wagerUsd,
    tierRewardUsd: tier.rewardUsd,
    minOdd: VIP_TRANSFER_MIN_ODD,
    adminNote: note || undefined,
  }).catch(() => {});
  return adminView(t);
}

function notifyPlayer(user: UserRecord, status: 'approved' | 'rejected', message: string) {
  notifyUserTransactionEvent(user.id, {
    id: `notif_${crypto.randomUUID().slice(0, 12)}`,
    txId: `vip_transfer_${Date.now().toString(36)}`,
    type: 'tip',
    status,
    amount: 0,
    message,
    createdAt: Date.now(),
  });
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}
function httpError(status: number, message: string) {
  return new HttpError(status, message);
}

function handle(fn: (req: AuthedRequest) => Promise<unknown>) {
  return async (req: AuthedRequest, res: Response) => {
    try {
      res.json(await fn(req));
    } catch (e) {
      if (e instanceof HttpError) {
        res.status(e.status).json({ error: e.message });
      } else {
        console.error('[vip-transfer]', e);
        res.status(500).json({ error: 'Something went wrong. Please try again.' });
      }
    }
  };
}

type Mw = (req: AuthedRequest, res: Response, next: NextFunction) => void;

export function registerVipTransferRoutes(router: Router, requireAuth: Mw, requireAdmin: Mw) {
  router.get('/vip-transfer/status', requireAuth, handle((req) => playerStatus(req.authUser!)));

  router.post(
    '/vip-transfer/submit',
    requireAuth,
    handle(async (req) => ({ ok: true, request: await submit(req.authUser!, (req.body || {}) as Record<string, unknown>) }))
  );

  router.get(
    '/admin/vip-transfers',
    requireAdmin,
    handle(async (req) => {
      const status = String(req.query.status || 'pending');
      const list = await listByStatus(status === 'all' ? ['pending', 'approved', 'rejected'] : [status as VipTransferStatus], 200);
      return { requests: list.map(adminView) };
    })
  );

  router.get(
    '/admin/vip-transfers/:id/betslip',
    requireAdmin,
    handle(async (req) => {
      const t = await getById(String(req.params.id));
      if (!t || !t.betslipImage) throw httpError(404, 'No betslip image found.');
      return { image: t.betslipImage };
    })
  );

  router.post(
    '/admin/vip-transfers/:id/review',
    requireAdmin,
    handle(async (req) => {
      const b = (req.body || {}) as { decision?: unknown; tier?: unknown; note?: unknown };
      return { ok: true, request: await review(req.authUser!.email, String(req.params.id), b.decision, b.tier, b.note) };
    })
  );
}

/** True if this player has ever sent a VIP transfer that was not rejected. Such players do not get VIP upgrade cash bonuses. */
export async function userHasVipTransfer(userId: string): Promise<boolean> {
  const rows = await listForUser(userId);
  return rows.some((r) => r.status !== 'rejected');
}
