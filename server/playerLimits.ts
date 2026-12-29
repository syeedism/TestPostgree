/**
 * Self-service limits (deposit and loss limits, take a break, self-exclusion), stored in `player_limits`.
 * The rules live in playerLimitsCore.ts. This file keeps them in memory, saves them, keeps each player's
 * recent losses and deposits in hour buckets, and serves the Security page.
 */
import type { Request, Response, Router } from 'express';
import type { BetRecord, UserRecord } from './types.ts';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import {
  addToBuckets,
  applyDuePending,
  changeLimit,
  depositBlockReason,
  emptyLimits,
  fromStoredMs,
  limitsForClient,
  parseMoneyLimit,
  PERIOD_MS,
  playBlockReason,
  startPause,
  toStoredMs,
  type HourBuckets,
  type PlayerLimits,
} from './playerLimitsCore.ts';

const SQL = `CREATE TABLE IF NOT EXISTS "player_limits" (
  "user_id" text PRIMARY KEY NOT NULL,
  "limits" jsonb NOT NULL,
  "updated_at_ms" bigint NOT NULL
)`;

const limits = new Map<string, PlayerLimits>();
const lossBuckets = new Map<string, HourBuckets>();
const depositBuckets = new Map<string, HourBuckets>();
const refreshedAt = new Map<string, number>();
const REFRESH_MS = 60_000;

let loading: Promise<void> | null = null;
let poolFn: () => ReturnType<typeof createPool> | null = () => (isPostgresConfigured() ? createPool() : null);

/** Tests run without a database. */
export function usePlayerLimitsMemoryOnly(): void {
  poolFn = () => null;
  limits.clear();
  lossBuckets.clear();
  depositBuckets.clear();
  refreshedAt.clear();
  loading = Promise.resolve();
}

const toStored = (l: PlayerLimits) => ({ ...l, breakUntil: toStoredMs(l.breakUntil), excludedUntil: toStoredMs(l.excludedUntil) });
const fromStored = (userId: string, raw: any): PlayerLimits => ({
  ...emptyLimits(userId),
  ...raw,
  userId,
  breakUntil: fromStoredMs(raw?.breakUntil),
  excludedUntil: fromStoredMs(raw?.excludedUntil),
});

const needsTotals = (l: PlayerLimits | undefined) => Boolean(l && (l.loss || l.deposit || l.lossPending || l.depositPending));

export function loadPlayerLimits(): Promise<void> {
  loading ??= (async () => {
    const p = poolFn();
    if (!p) return;
    await p.query(SQL);
    const rows = (await p.query('SELECT user_id, limits FROM player_limits')).rows;
    limits.clear();
    for (const r of rows) limits.set(r.user_id, fromStored(r.user_id, r.limits));
    // Load recent totals before anyone bets, so a restart never lets a bet past a limit.
    await Promise.all([...limits.values()].filter(needsTotals).map((l) => refreshTotals(l.userId).catch(() => undefined)));
  })().catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}

async function persist(l: PlayerLimits): Promise<void> {
  const p = poolFn();
  if (!p) return;
  await p.query(
    `INSERT INTO player_limits (user_id, limits, updated_at_ms) VALUES ($1, $2, $3)
     ON CONFLICT (user_id) DO UPDATE SET limits = EXCLUDED.limits, updated_at_ms = EXCLUDED.updated_at_ms`,
    [l.userId, JSON.stringify(toStored(l)), l.updatedAt]
  );
}

/** Reloads a player's last month of main-wallet losses and credited deposits from the database. */
async function refreshTotals(userId: string): Promise<void> {
  const p = poolFn();
  if (!p) return;
  refreshedAt.set(userId, Date.now());
  const since = Date.now() - PERIOD_MS.month - 3600_000;
  const [betRows, depRows, duelRows] = await Promise.all([
    p.query(
      `SELECT FLOOR(created_at_ms / 3600000) AS h, SUM(bet_usd - payout_usd) AS v FROM bets
       WHERE user_id = $1 AND created_at_ms >= $2 AND wallet_type = 'main' GROUP BY h`,
      [userId, since]
    ),
    p.query(
      `SELECT FLOOR(COALESCE(reviewed_at_ms, created_at_ms) / 3600000) AS h, SUM(usd_value) AS v FROM transactions
       WHERE user_id = $1 AND type = 'deposit' AND status = 'approved' AND COALESCE(reviewed_at_ms, created_at_ms) >= $2 GROUP BY h`,
      [userId, since]
    ),
    // Chat duels move money through transactions, not the bets table: a stake is negative, a payout or refund positive.
    p.query(
      `SELECT FLOOR(created_at_ms / 3600000) AS h, -SUM(amount) AS v FROM transactions
       WHERE user_id = $1 AND type IN ('bet', 'payout') AND status = 'approved' AND wallet_type = 'main'
         AND details LIKE 'Chat duel %' AND created_at_ms >= $2 GROUP BY h`,
      [userId, since]
    ),
  ]);
  const toBuckets = (rows: { h: unknown; v: unknown }[]) => new Map(rows.map((r) => [Number(r.h), Number(r.v) || 0]));
  const losses = toBuckets(betRows.rows);
  for (const [h, v] of toBuckets(duelRows.rows)) losses.set(h, (losses.get(h) || 0) + v);
  lossBuckets.set(userId, losses);
  depositBuckets.set(userId, toBuckets(depRows.rows));
}

function maybeRefresh(userId: string): void {
  if (!needsTotals(limits.get(userId))) return;
  if (Date.now() - (refreshedAt.get(userId) || 0) < REFRESH_MS) return;
  void refreshTotals(userId).catch((err) => console.error('[limits] totals refresh failed:', err instanceof Error ? err.message : err));
}

function settle(l: PlayerLimits): void {
  if (applyDuePending(l)) void persist(l).catch((err) => console.error('[limits] save failed:', err));
}

/** Why this player can't bet `betUsd` now (break, self-exclusion or loss limit), or null. */
export function playLimitBlock(user: Pick<UserRecord, 'id'>, betUsd: number): string | null {
  const l = limits.get(user.id);
  if (!l) return null;
  settle(l);
  maybeRefresh(user.id);
  return playBlockReason(l, lossBuckets.get(user.id), betUsd);
}

/** Why this player can't deposit `usd` now (0 = any amount), or null. */
export function depositLimitBlock(user: Pick<UserRecord, 'id'>, usd = 0): string | null {
  const l = limits.get(user.id);
  if (!l) return null;
  settle(l);
  maybeRefresh(user.id);
  return depositBlockReason(l, depositBuckets.get(user.id), usd);
}

/** An active self-exclusion or break, for promo email checks. Self-exclusion wins when both are set. */
export function activePause(userId: string, now = Date.now()): 'self_exclusion' | 'break' | null {
  const l = limits.get(userId);
  if (!l) return null;
  if (l.excludedUntil !== null && l.excludedUntil > now) return 'self_exclusion';
  if (l.breakUntil !== null && l.breakUntil > now) return 'break';
  return null;
}

/** Test helper: set a break or self-exclusion end directly. */
export function setPauseForTest(userId: string, kind: 'break' | 'exclusion', until: number): void {
  const l = getOrCreate(userId);
  if (kind === 'break') l.breakUntil = until;
  else l.excludedUntil = until;
}

/** Called for every settled bet. Only main-wallet money counts toward a loss limit. */
export function recordBetForLimits(bet: Pick<BetRecord, 'userId' | 'betUsd' | 'payoutUsd' | 'createdAt' | 'walletType'>): void {
  if (!limits.has(bet.userId)) return;
  if (bet.walletType && bet.walletType !== 'main') return;
  let b = lossBuckets.get(bet.userId);
  if (!b) lossBuckets.set(bet.userId, (b = new Map()));
  addToBuckets(b, bet.createdAt || Date.now(), (Number(bet.betUsd) || 0) - (Number(bet.payoutUsd) || 0));
}

/** Called for every credited deposit. */
export function recordDepositForLimits(userId: string, usd: number): void {
  if (!limits.has(userId)) return;
  let b = depositBuckets.get(userId);
  if (!b) depositBuckets.set(userId, (b = new Map()));
  addToBuckets(b, Date.now(), Number(usd) || 0);
}

function getOrCreate(userId: string): PlayerLimits {
  let l = limits.get(userId);
  if (!l) limits.set(userId, (l = emptyLimits(userId)));
  return l;
}

function view(userId: string) {
  const l = limits.get(userId) || emptyLimits(userId);
  return limitsForClient(l, lossBuckets.get(userId), depositBuckets.get(userId));
}

type AuthedRequest = Request & { authUser?: UserRecord };
type Mw = (req: AuthedRequest, res: Response, next: () => void) => unknown;

export function registerPlayerLimitRoutes(router: Router, deps: { requireAuth: Mw }): void {
  router.get('/limits', deps.requireAuth as never, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const l = limits.get(user.id);
    if (l) settle(l);
    if (needsTotals(l)) await refreshTotals(user.id).catch(() => undefined);
    res.json({ limits: view(user.id) });
  });

  router.get('/limits/deposit-status', deps.requireAuth as never, (req: AuthedRequest, res: Response) => {
    res.json({ blocked: depositLimitBlock(req.authUser!) });
  });

  router.post('/limits', deps.requireAuth as never, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const body = (req.body || {}) as Record<string, unknown>;
    try {
      const l = getOrCreate(user.id);
      settle(l);
      const outcome: Record<string, string> = {};
      if ('deposit' in body) outcome['deposit'] = changeLimit(l, 'deposit', parseMoneyLimit(body['deposit']));
      if ('loss' in body) outcome['loss'] = changeLimit(l, 'loss', parseMoneyLimit(body['loss']));
      if (Object.keys(outcome).length === 0) throw new Error('Nothing to change.');
      await persist(l);
      if (needsTotals(l)) await refreshTotals(user.id).catch(() => undefined);
      res.json({ limits: view(user.id), outcome });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not save your limits.' });
    }
  });

  router.post('/limits/pause', deps.requireAuth as never, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const { kind, duration, confirm } = (req.body || {}) as { kind?: unknown; duration?: unknown; confirm?: unknown };
    try {
      if (kind !== 'break' && kind !== 'exclusion') throw new Error('Choose a break or self-exclusion.');
      if (confirm !== true) throw new Error('Please confirm first.');
      const l = getOrCreate(user.id);
      settle(l);
      startPause(l, kind, String(duration || ''));
      await persist(l);
      console.log(`[limits] ${user.id} started ${kind} (${String(duration)})`);
      res.json({ limits: view(user.id) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not start it.' });
    }
  });
}
