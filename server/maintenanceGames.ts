/**
 * Free games shown on the maintenance screen. Points turn into Bonus Wallet money (20x wager), at most $10 per
 * account for life. Totals are kept in their own table (listed in tablesFilter so db:push never drops it).
 */
import crypto from 'node:crypto';
import type { Request, Response, Router } from 'express';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import { upsertTransactionDb, upsertUserDb } from '../src/db/repository.ts';
import { clientIp } from './clientIp.ts';
import {
  COOLDOWN_MS,
  MAX_ACCOUNTS_PER_SOURCE,
  MAX_POINTS,
  MAX_USD,
  POINTS_PER_USD,
  PRIZES,
  TOTAL_WEIGHT,
  WAGER_MULTIPLIER,
  applyPlay,
  drawPoints,
} from './maintenanceGamesCore.ts';
import { QUESTIONS, buildQuestion, quizPoints } from './maintenanceQuiz.ts';
import { notifyUserWalletUpdated } from './rainEngine.ts';
import { addWalletWagerRequirement, recordTransaction, roundCrypto, saveNow, store } from './store.ts';
import type { UserRecord } from './types.ts';

const TABLE_SQL = `CREATE TABLE IF NOT EXISTS "maintenance_rewards" (
  "user_id" text PRIMARY KEY NOT NULL,
  "points" integer NOT NULL DEFAULT 0,
  "plays" integer NOT NULL DEFAULT 0,
  "last_play" bigint NOT NULL DEFAULT 0,
  "ip" text,
  "device" text
)`;

interface Row { points: number; plays: number; lastPlay: number; ip: string | null; device: string | null }

const memory = new Map<string, Row>();
const busy = new Set<string>();
/** Right answers in a row per player. */
const streaks = new Map<string, number>();
/** The question each player has to answer. Asking again returns the same one, so hard ones cannot be skipped. */
const pending = new Map<string, ReturnType<typeof buildQuestion>>();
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

async function load(userId: string): Promise<Row> {
  const empty = { points: 0, plays: 0, lastPlay: 0, ip: null, device: null };
  const p = await pool();
  if (!p) return memory.get(userId) ?? empty;
  const r = (await p.query('SELECT points, plays, last_play, ip, device FROM maintenance_rewards WHERE user_id = $1', [userId])).rows[0];
  return r ? { points: Number(r.points), plays: Number(r.plays), lastPlay: Number(r.last_play), ip: r.ip, device: r.device } : empty;
}

async function save(userId: string, row: Row): Promise<void> {
  const p = await pool();
  if (!p) {
    memory.set(userId, row);
    return;
  }
  await p.query(
    `INSERT INTO maintenance_rewards (user_id, points, plays, last_play, ip, device) VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (user_id) DO UPDATE SET points = $2, plays = $3, last_play = $4, ip = $5, device = $6`,
    [userId, row.points, row.plays, row.lastPlay, row.ip, row.device]
  );
}

/** How many other accounts have earned from this network or device. */
async function otherEarners(userId: string, ip: string | null, device: string | null): Promise<number> {
  if (!ip && !device) return 0;
  const p = await pool();
  if (!p) return [...memory].filter(([id, r]) => id !== userId && r.points > 0 && ((ip && r.ip === ip) || (device && r.device === device))).length;
  const r = await p.query(
    'SELECT count(*)::int AS n FROM maintenance_rewards WHERE user_id <> $1 AND points > 0 AND (ip = $2 OR device = $3)',
    [userId, ip, device]
  );
  return Number(r.rows[0]?.n ?? 0);
}

const summary = (points: number) => ({
  points,
  earnedUsd: points / POINTS_PER_USD,
  maxUsd: MAX_USD,
  done: points >= MAX_POINTS,
  wagerMultiplier: WAGER_MULTIPLIER,
  cooldownMs: COOLDOWN_MS,
  odds: PRIZES.map((p) => ({ points: p.points, percent: (p.weight * 100) / TOTAL_WEIGHT })),
});

type Guard = (req: any, res: Response, next: any) => void;
type AuthedReq = Request & { authUser?: UserRecord };

export function registerMaintenanceGameRoutes(router: Router, requireAuth: Guard) {
  const fail = (res: Response, e: unknown) => {
    console.error('[maintenance-games]', (e as Error)?.message);
    res.status(500).json({ error: 'The game could not be played. Try again.' });
  };

  router.get('/maintenance/games', requireAuth, async (req: AuthedReq, res: Response) => {
    try {
      res.json(summary((await load(req.authUser!.id)).points));
    } catch (e) {
      fail(res, e);
    }
  });

  // The player's own money totals for the maintenance poster (approved deposits, withdrawals waiting or being paid, paid withdrawals).
  router.get('/maintenance/my-totals', requireAuth, (req: AuthedReq, res: Response) => {
    const user = req.authUser!;
    let pendingWithdrawUsd = 0;
    let withdrawnUsd = 0;
    for (const t of store.transactions) {
      if (t.userId !== user.id || t.type !== 'withdrawal') continue;
      const usd = Math.abs(Number(t.usdValue || t.amount || 0));
      if (t.status === 'pending') pendingWithdrawUsd += usd;
      else if (t.status === 'approved') withdrawnUsd += usd;
    }
    const r2 = (n: number) => Math.round(n * 100) / 100;
    res.json({
      depositedUsd: r2(Number(user.totalDepositedUsd || 0)),
      pendingWithdrawUsd: r2(pendingWithdrawUsd),
      withdrawnUsd: r2(withdrawnUsd),
    });
  });

  router.get('/maintenance/games/quiz', requireAuth, (req: AuthedReq, res: Response) => {
    const id = req.authUser!.id;
    const q = pending.get(id) ?? buildQuestion(crypto.randomInt(QUESTIONS.length), (n) => crypto.randomInt(n));
    pending.set(id, q);
    const streak = streaks.get(id) ?? 0;
    res.json({ question: q.question, choices: q.choices, points: quizPoints(streak), streak });
  });

  router.post('/maintenance/games/play', requireAuth, async (req: AuthedReq, res: Response) => {
    const user = req.authUser!;
    if (!store.rainConfig.siteSettings?.maintenanceMode) return void res.status(400).json({ error: 'These games are open during maintenance only.' });
    if (user.suspended) return void res.status(403).json({ error: 'Account is suspended.' });
    if (busy.has(user.id)) return void res.status(429).json({ error: 'Wait a moment.' });
    busy.add(user.id);
    try {
      const row = await load(user.id);
      const now = Date.now();
      if (row.points >= MAX_POINTS) return void res.status(400).json({ error: `You already earned the $${MAX_USD} maximum.` });
      if (now - row.lastPlay < COOLDOWN_MS) return void res.status(429).json({ error: 'Wait a moment before the next play.' });
      const ip = clientIp(req as unknown as { headers: Record<string, unknown>; ip?: string }) || null;
      const device = String(req.headers['x-device-id'] || '').slice(0, 80) || null;
      if (row.points === 0 && (await otherEarners(user.id, ip, device)) >= MAX_ACCOUNTS_PER_SOURCE) {
        return void res.status(403).json({ error: 'Rewards were already earned on this device or network by other accounts.' });
      }
      const answer = (req.body as { answer?: unknown } | undefined)?.answer;
      const quiz = answer === undefined ? null : pending.get(user.id);
      if (answer !== undefined && !quiz) return void res.status(400).json({ error: 'That question expired. Here is a new one.' });
      const won = quiz ? (answer === quiz.correct ? quizPoints(streaks.get(user.id) ?? 0) : 0) : drawPoints((n) => crypto.randomInt(n));
      const next = applyPlay(row.points, won);
      // Saved before paying, so a failure can never pay the same points twice.
      await save(user.id, { points: next.points, plays: row.plays + 1, lastPlay: now, ip, device });
      if (next.payUsd > 0) {
        user.bonusBalanceUsdt = roundCrypto('USDT', (user.bonusBalanceUsdt || 0) + next.payUsd);
        addWalletWagerRequirement(user, 'bonus', next.payUsd * WAGER_MULTIPLIER);
        const tx = recordTransaction(user.id, 'airdrop', 'USDT', next.payUsd, `Maintenance games reward (${WAGER_MULTIPLIER}x wager)`, {
          walletType: 'bonus',
          status: 'approved',
        });
        saveNow();
        await upsertUserDb(user);
        await upsertTransactionDb(tx);
        notifyUserWalletUpdated(user.id);
      }
      if (quiz) {
        pending.delete(user.id);
        streaks.set(user.id, answer === quiz.correct ? (streaks.get(user.id) ?? 0) + 1 : 0);
      }
      res.json({ won, paidUsd: next.payUsd, ...(quiz ? { correct: quiz.correct } : {}), ...summary(next.points) });
    } catch (e) {
      fail(res, e);
    } finally {
      busy.delete(user.id);
    }
  });
}
