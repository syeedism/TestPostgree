/**
 * Challenges, stored in `challenges`. Rules live in challengesCore.ts.
 * Every settled bet is checked against the active challenges; a winner gets the prize at once
 * (Main Wallet, or Bonus Wallet with a wager requirement if the admin set one), and every payout
 * goes to the admin log.
 */
import crypto from 'node:crypto';
import type { Request, Response, Router } from 'express';
import type { BetRecord, UserRecord } from './types.ts';
import { addWalletWagerRequirement, recordTransaction, roundCrypto, saveNow, store } from './store.ts';
import { notifyUserWalletUpdated } from './rainEngine.ts';
import { upsertTransactionDb, upsertUserDb } from '../src/db/repository.ts';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import { addWinner, betQualifies, challengeForClient, parseNewChallenge, settleStatus, type Challenge } from './challengesCore.ts';

const SQL = `CREATE TABLE IF NOT EXISTS "challenges" (
  "id" text PRIMARY KEY NOT NULL,
  "data" jsonb NOT NULL,
  "status" text NOT NULL,
  "created_at_ms" bigint NOT NULL
)`;

let challenges: Challenge[] = [];
let loading: Promise<void> | null = null;
let poolFn: () => ReturnType<typeof createPool> | null = () => (isPostgresConfigured() ? createPool() : null);

type LogFn = (admin: { email: string } | null, action: string, target: UserRecord | null, reason: string) => Promise<unknown>;
let logFn: LogFn = async () => undefined;
let hideNameFn: (userId: string) => boolean = () => false;

export function setChallengeDeps(d: { log: LogFn; hideName: (userId: string) => boolean }): void {
  logFn = d.log;
  hideNameFn = d.hideName;
}

/** Tests run without a database. */
export function useChallengesMemoryOnly(): void {
  poolFn = () => null;
  challenges = [];
  loading = Promise.resolve();
}

export function loadChallenges(): Promise<void> {
  loading ??= (async () => {
    const p = poolFn();
    if (!p) return;
    await p.query(SQL);
    const rows = (await p.query('SELECT data FROM challenges ORDER BY created_at_ms DESC LIMIT 200')).rows;
    challenges = rows.map((r) => r.data as Challenge);
  })().catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}

async function persist(c: Challenge): Promise<void> {
  const p = poolFn();
  if (!p) return;
  await p.query(
    `INSERT INTO challenges (id, data, status, created_at_ms) VALUES ($1, $2, $3, $4)
     ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, status = EXCLUDED.status`,
    [c.id, JSON.stringify(c), c.status, c.createdAt]
  );
}

function settleAll(now = Date.now()): void {
  for (const c of challenges) if (settleStatus(c, now)) void persist(c).catch((e) => console.error('[challenges] save failed:', e));
}

async function payPrize(c: Challenge, user: UserRecord): Promise<void> {
  const amount = roundCrypto('USDT', c.prizeUsd);
  const walletType: 'main' | 'bonus' = c.wagerMult > 0 ? 'bonus' : 'main';
  if (walletType === 'bonus') {
    user.bonusBalanceUsdt = roundCrypto('USDT', (user.bonusBalanceUsdt || 0) + amount);
    addWalletWagerRequirement(user, 'bonus', amount * c.wagerMult);
  } else {
    user.balances.USDT = roundCrypto('USDT', (user.balances.USDT || 0) + amount);
  }
  const tx = recordTransaction(
    user.id,
    'airdrop',
    'USDT',
    amount,
    `Challenge prize: hit ${c.targetMultiplier}x first -> ${walletType === 'bonus' ? `Bonus Wallet (${c.wagerMult}x wager)` : 'Main Wallet'}`,
    { walletType, status: 'approved' }
  );
  saveNow();
  await Promise.all([upsertUserDb(user), upsertTransactionDb(tx)]);
  notifyUserWalletUpdated(user.id);
}

/** Called for every settled bet. Pays any challenge the bet wins. */
export function checkBetForChallenges(bet: BetRecord): void {
  if (challenges.length === 0) return;
  const now = Date.now();
  settleAll(now);
  const user = store.users[bet.userId];
  if (!user || user.suspended) return;
  for (const c of challenges) {
    if (!betQualifies(c, { ...bet, game: String(bet.game) }, Boolean(user.isAdmin), now)) continue;
    addWinner(c, { ...bet, game: String(bet.game) }, now);
    void (async () => {
      try {
        await persist(c);
        await payPrize(c, user);
        await logFn(null, 'CHALLENGE PRIZE PAID', user, `${c.id}: ${c.targetMultiplier}x on ${c.game}, bet ${bet.id}, $${c.prizeUsd.toFixed(2)}`);
      } catch (err) {
        console.error('[challenges] prize payout failed:', err);
      }
    })();
  }
}

export function listChallengesForClient() {
  settleAll();
  const weekAgo = Date.now() - 7 * 24 * 3600_000;
  return challenges
    .filter((c) => c.status === 'active' || (c.status === 'ended' && (c.winners.at(-1)?.at ?? c.endsAt ?? c.createdAt) >= weekAgo))
    .slice(0, 30)
    .map((c) => challengeForClient(c, hideNameFn));
}

type AuthedRequest = Request & { authUser?: UserRecord };
type Mw = (req: AuthedRequest, res: Response, next: () => void) => unknown;

export function registerChallengeRoutes(router: Router, deps: { requireAdmin: Mw }): void {
  router.get('/challenges', (_req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    res.json({ challenges: listChallengesForClient() });
  });

  router.get('/admin/challenges', deps.requireAdmin as never, (_req: AuthedRequest, res: Response) => {
    settleAll();
    res.json({ challenges });
  });

  router.post('/admin/challenges', deps.requireAdmin as never, async (req: AuthedRequest, res: Response) => {
    const admin = req.authUser!;
    try {
      const input = parseNewChallenge((req.body || {}) as Record<string, unknown>, (id) => /^[a-z0-9_]{2,60}$/.test(id));
      const now = Date.now();
      const c: Challenge = {
        id: `ch_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
        game: input.game,
        targetMultiplier: input.targetMultiplier,
        minBetUsd: input.minBetUsd,
        prizeUsd: input.prizeUsd,
        wagerMult: input.wagerMult,
        maxWinners: input.maxWinners,
        startsAt: now,
        endsAt: input.durationMs === null ? null : now + input.durationMs,
        status: 'active',
        createdAt: now,
        createdBy: admin.email,
        winners: [],
      };
      await persist(c);
      challenges.unshift(c);
      await logFn(admin, 'CHALLENGE CREATED', null, `${c.id}: first ${c.maxWinners} to hit ${c.targetMultiplier}x on ${c.game} with $${c.minBetUsd}+ win $${c.prizeUsd} each`);
      res.json({ challenge: c });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not create the challenge.' });
    }
  });

  router.post('/admin/challenges/:id/cancel', deps.requireAdmin as never, async (req: AuthedRequest, res: Response) => {
    const c = challenges.find((x) => x.id === req.params.id);
    if (!c) return void res.status(404).json({ error: 'Challenge not found.' });
    if (c.status !== 'active') return void res.status(400).json({ error: 'This challenge has already ended.' });
    c.status = 'cancelled';
    await persist(c);
    await logFn(req.authUser!, 'CHALLENGE CANCELLED', null, `${c.id} (${c.winners.length} of ${c.maxWinners} prizes paid)`);
    res.json({ challenge: c });
  });
}
