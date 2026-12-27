/**
 * Player-vs-player chat duels (rules in chatDuelsCore.ts), stored in `chat_duels`.
 * Stakes come from and go back to the Main Wallet. An open duel that nobody accepts in time, or that the
 * creator cancels, is refunded. If the server restarts while a duel is open, the stake is refunded on start.
 */
import crypto from 'node:crypto';
import type { Request, Response, Router } from 'express';
import type { ChatMessage, UserRecord } from './types.ts';
import { recordTransaction, roundCrypto, saveNow, store } from './store.ts';
import { broadcastChatMessage, broadcastEvent, notifyUserWalletUpdated } from './rainEngine.ts';
import { upsertTransactionDb, upsertUserDb } from '../src/db/repository.ts';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import { hasMaintenancePass } from './maintenancePass.ts';
import { acceptBlockReason, duelForClient, duelGame, DUEL_LIMITS, parseNewDuel, parsePick, resolveDuel, type Duel } from './chatDuelsCore.ts';

const SQL = `CREATE TABLE IF NOT EXISTS "chat_duels" (
  "id" text PRIMARY KEY NOT NULL,
  "data" jsonb NOT NULL,
  "status" text NOT NULL,
  "created_at_ms" bigint NOT NULL
)`;

let duels: Duel[] = [];
let loading: Promise<void> | null = null;
let poolFn: () => ReturnType<typeof createPool> | null = () => (isPostgresConfigured() ? createPool() : null);
let timer: ReturnType<typeof setInterval> | null = null;
const lastCreateAt = new Map<string, number>();

/** Tests run without a database. */
export function useChatDuelsMemoryOnly(): void {
  poolFn = () => null;
  duels = [];
  loading = Promise.resolve();
}

async function persist(d: Duel): Promise<void> {
  const p = poolFn();
  if (!p) return;
  await p.query(
    `INSERT INTO chat_duels (id, data, status, created_at_ms) VALUES ($1, $2, $3, $4)
     ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, status = EXCLUDED.status`,
    [d.id, JSON.stringify(d), d.status, d.createdAt]
  );
}

type MoneyListener = (userId: string, deltaUsd: number) => void;
const moneyListeners: MoneyListener[] = [];
/** Called for every duel stake (negative) and payout or refund (positive), so loss limits can count them. */
export function onDuelMoney(fn: MoneyListener): void {
  moneyListeners.push(fn);
}
function emitMoney(userId: string, deltaUsd: number): void {
  for (const fn of moneyListeners) {
    try {
      fn(userId, deltaUsd);
    } catch (err) {
      console.error('[duels] money listener failed:', err);
    }
  }
}

async function moveMoney(user: UserRecord, deltaUsd: number, type: 'bet' | 'payout', details: string): Promise<void> {
  emitMoney(user.id, deltaUsd);
  user.balances.USDT = roundCrypto('USDT', Math.max(0, (user.balances.USDT || 0) + deltaUsd));
  const tx = recordTransaction(user.id, type, 'USDT', deltaUsd, details, { walletType: 'main', status: 'approved' });
  saveNow();
  await Promise.all([upsertUserDb(user), upsertTransactionDb(tx)]);
  notifyUserWalletUpdated(user.id);
}

function announce(d: Duel): void {
  broadcastEvent('duels:update', duelForClient(d));
}

async function refundCreator(d: Duel, why: 'expired' | 'cancelled'): Promise<void> {
  d.status = why;
  d.settledAt = Date.now();
  const creator = store.users[d.creatorId];
  if (creator) await moveMoney(creator, d.stakeUsd, 'payout', `Chat duel ${d.id} ${why}: stake returned`);
  await persist(d);
  announce(d);
}

function expireDue(): void {
  const now = Date.now();
  for (const d of duels) {
    if (d.status === 'open' && now >= d.expiresAt) void refundCreator(d, 'expired').catch((e) => console.error('[duels] refund failed:', e));
  }
  if (duels.length > 300) duels = duels.filter((d) => d.status === 'open' || now - (d.settledAt || d.createdAt) < 24 * 3600_000).slice(0, 300);
}

export function loadChatDuels(): Promise<void> {
  loading ??= (async () => {
    timer ??= setInterval(expireDue, 5_000);
    const p = poolFn();
    if (!p) return;
    await p.query(SQL);
    const rows = (await p.query(`SELECT data FROM chat_duels WHERE status = 'open' OR created_at_ms > $1 ORDER BY created_at_ms DESC LIMIT 200`, [Date.now() - 24 * 3600_000])).rows;
    duels = rows.map((r) => r.data as Duel);
    // A duel left open by a restart can't finish fairly: give the stake back.
    for (const d of duels) if (d.status === 'open') await refundCreator(d, 'expired').catch((e) => console.error('[duels] restart refund failed:', e));
  })().catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}

function gate(user: UserRecord): string | null {
  if (user.suspended) return 'Suspended accounts cannot play.';
  if (user.isAdmin) return 'Admin accounts cannot play duels.';
  const settings = store.rainConfig.siteSettings;
  if (settings?.maintenanceMode && !hasMaintenancePass(user.id)) return settings.maintenanceMessage || 'Platform maintenance is in progress.';
  if (settings?.chatEnabled === false) return 'Public chat is paused by Admin.';
  return null;
}

export async function createDuel(user: UserRecord, input: { game?: unknown; stakeUsd?: unknown; pick?: unknown; opponent?: unknown }, extraGate?: (u: UserRecord, usd: number) => string | null): Promise<Duel> {
  const blocked = gate(user);
  if (blocked) throw new Error(blocked);
  const { game, stakeUsd, pick } = parseNewDuel(input);
  const extra = extraGate?.(user, stakeUsd);
  if (extra) throw new Error(extra);
  const now = Date.now();
  if (now - (lastCreateAt.get(user.id) || 0) < 3_000) throw new Error('Wait a few seconds before starting another duel.');
  if (duels.filter((d) => d.status === 'open' && d.creatorId === user.id).length >= DUEL_LIMITS.maxOpenPerPlayer) {
    throw new Error(`You can have ${DUEL_LIMITS.maxOpenPerPlayer} open duels at a time.`);
  }
  let target: UserRecord | null = null;
  const rawName = typeof input.opponent === 'string' ? input.opponent.trim().replace(/^@/, '') : '';
  if (rawName) {
    const id = store.usernameIndex[rawName.toLowerCase()];
    target = id ? store.users[id] ?? null : null;
    if (!target || target.isAdmin) throw new Error(`No player called @${rawName}.`);
    if (target.id === user.id) throw new Error("You can't challenge yourself.");
  }
  if ((user.balances.USDT || 0) + 1e-9 < stakeUsd) throw new Error('Not enough in your Main Wallet for that stake.');

  const id = `duel_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const d: Duel = {
    id,
    messageId: `msg-${crypto.randomUUID()}`,
    game,
    stakeUsd,
    creatorId: user.id,
    creatorName: user.username,
    creatorPick: pick,
    targetId: target?.id ?? null,
    targetName: target?.username ?? null,
    opponentId: null,
    opponentName: null,
    opponentPick: -1,
    status: 'open',
    result: null,
    createdAt: now,
    expiresAt: now + DUEL_LIMITS.openSeconds * 1000,
    settledAt: null,
  };
  lastCreateAt.set(user.id, now);
  // Take the stake before anything else, so two quick taps can't spend the same money twice.
  await moveMoney(user, -stakeUsd, 'bet', `Chat duel ${id}: ${duelGame(game)!.name} stake`);
  duels.unshift(d);
  await persist(d);
  const g = duelGame(game)!;
  const msg: ChatMessage = {
    id: d.messageId,
    userId: user.id,
    username: user.username,
    avatarUrl: user.avatarUrl,
    type: 'chat_duel',
    text: target
      ? `@${user.username} challenges @${target.username} to ${g.name} for $${stakeUsd.toFixed(2)}`
      : `@${user.username} started ${g.name} for $${stakeUsd.toFixed(2)}. Anyone can accept.`,
    meta: { duelId: id },
    createdAt: now,
  };
  broadcastChatMessage(msg);
  announce(d);
  return d;
}

export async function acceptDuel(user: UserRecord, duelId: string, rawPick: unknown, extraGate?: (u: UserRecord, usd: number) => string | null): Promise<Duel> {
  const blocked = gate(user);
  if (blocked) throw new Error(blocked);
  const d = duels.find((x) => x.id === duelId);
  if (!d) throw new Error('Duel not found.');
  const why = acceptBlockReason(d, user.id);
  if (why) throw new Error(why);
  const extra = extraGate?.(user, d.stakeUsd);
  if (extra) throw new Error(extra);
  const pick = d.game === 'rps' ? parsePick('rps', rawPick) : d.game === 'coin' ? 1 - d.creatorPick : -1;
  if ((user.balances.USDT || 0) + 1e-9 < d.stakeUsd) throw new Error('Not enough in your Main Wallet for this stake.');
  const creator = store.users[d.creatorId];
  if (!creator) throw new Error('This duel is no longer open.');

  // Lock the duel and take the stake synchronously, before any await.
  d.status = 'done';
  d.opponentId = user.id;
  d.opponentName = user.username;
  d.opponentPick = pick;
  user.balances.USDT = roundCrypto('USDT', (user.balances.USDT || 0) - d.stakeUsd);
  emitMoney(user.id, -d.stakeUsd);
  d.result = resolveDuel(d.game, d.creatorPick, pick, (n) => crypto.randomInt(n));
  d.settledAt = Date.now();
  const name = duelGame(d.game)!.name;
  const stakeTx = recordTransaction(user.id, 'bet', 'USDT', -d.stakeUsd, `Chat duel ${d.id}: ${name} stake`, { walletType: 'main', status: 'approved' });
  await Promise.all([upsertUserDb(user), upsertTransactionDb(stakeTx)]);
  const pot = roundCrypto('USDT', d.stakeUsd * 2);
  if (d.result.winner === 'tie') {
    await moveMoney(creator, d.stakeUsd, 'payout', `Chat duel ${d.id}: tie, stake returned`);
    await moveMoney(user, d.stakeUsd, 'payout', `Chat duel ${d.id}: tie, stake returned`);
  } else {
    const winner = d.result.winner === 'creator' ? creator : user;
    await moveMoney(winner, pot, 'payout', `Chat duel ${d.id}: won ${name}`);
    if (winner.id !== user.id) notifyUserWalletUpdated(user.id);
  }
  await persist(d);
  announce(d);
  return d;
}

export async function cancelDuel(user: UserRecord, duelId: string): Promise<Duel> {
  const d = duels.find((x) => x.id === duelId);
  if (!d || d.creatorId !== user.id) throw new Error('Duel not found.');
  if (d.status !== 'open') throw new Error('This duel is no longer open.');
  await refundCreator(d, 'cancelled');
  return d;
}

export function listDuels() {
  expireDue();
  return duels.slice(0, 100).map(duelForClient);
}

export function openDuelsSummary(): string[] {
  return duels
    .filter((d) => d.status === 'open' && Date.now() < d.expiresAt)
    .slice(0, 5)
    .map((d) => `${duelGame(d.game)!.name} $${d.stakeUsd.toFixed(2)} by @${d.creatorName}${d.targetName ? ` vs @${d.targetName}` : ''}`);
}

type AuthedRequest = Request & { authUser?: UserRecord };
type Mw = (req: AuthedRequest, res: Response, next: () => void) => unknown;

export function registerChatDuelRoutes(router: Router, deps: { requireAuth: Mw; extraGate?: (u: UserRecord, usd: number) => string | null; sanitizeUser: (u: UserRecord) => unknown }): void {
  router.get('/chat/duels', (_req: Request, res: Response) => {
    res.json({ duels: listDuels(), now: Date.now() });
  });
  const run = (fn: (req: AuthedRequest) => Promise<Duel>) => async (req: AuthedRequest, res: Response) => {
    try {
      const d = await fn(req);
      res.json({ duel: duelForClient(d), user: deps.sanitizeUser(req.authUser!) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Something went wrong.' });
    }
  };
  router.post('/chat/duels', deps.requireAuth as never, run((req) => createDuel(req.authUser!, (req.body || {}) as Record<string, unknown>, deps.extraGate)));
  router.post('/chat/duels/:id/accept', deps.requireAuth as never, run((req) => acceptDuel(req.authUser!, String(req.params.id), (req.body || {}).pick, deps.extraGate)));
  router.post('/chat/duels/:id/cancel', deps.requireAuth as never, run((req) => cancelDuel(req.authUser!, String(req.params.id))));
}
