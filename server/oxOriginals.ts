/**
 * Ox Originals inside HourDrop (/api/originals/*), played in the floating game window.
 *
 * The Ox engine (src/ox/server/gameEngine.ts) works out each round. It talks to a wallet through an adapter, and
 * here that adapter only takes notes: no money moves while the engine runs. When the engine has finished the step
 * without an error, the notes are settled once through commitExternalRound, the same way HourDrop's own originals
 * are: the player's USDT Main Wallet, HourDrop's seeds and nonce, limits, maintenance, paused games, min and max bet,
 * the payout cap, wager, rakeback and the bet record (game "originals_ox") all apply.
 *
 * So a bad request (for example Keno with no numbers picked) never costs the player anything, and the window has no
 * accounts, deposits or withdrawals of its own. The player signs in once, on HourDrop.
 */
import crypto from 'node:crypto';
import express, { type Request, type RequestHandler, type Response, type Router } from 'express';
import { CURRENCIES, ORIGINALS_BY_SLUG, ORIGINALS_CATALOG, type CurrencyCode } from '../src/ox/shared/catalog.ts';
import { getDiceMultiplier } from '../src/ox/shared/payouts.ts';
import {
  actInteractiveSession,
  sanitizeSession,
  settleInstantBet,
  startInteractiveSession,
  verifyBetOutcome,
} from '../src/ox/server/gameEngine.ts';
import type {
  BetRecord as OxBet,
  GameSessionRecord,
  OriginalsHostAdapter,
  PublicSeedPair,
  PublicUser,
  SeedPair,
  WalletBalances,
} from '../src/ox/server/types.ts';
import { commitExternalRound, validateBetParams } from './gamesEngine.ts';
import { getOxSession, loadOxSessions, saveOxSession } from './oxSessions.ts';
import { roundCrypto } from './store.ts';
import type { BetRecord, UserRecord } from './types.ts';

const GAME = 'originals_ox' as const;
const ONLY_USDT = 'Ox Originals plays from your USDT Main Wallet.';

const zeroBalances = () => Object.fromEntries(CURRENCIES.map((c) => [c.code, 0])) as Record<CurrencyCode, number>;

export function oxWallet(user: UserRecord, delta = 0): WalletBalances {
  const balances = zeroBalances();
  balances.USDT = roundCrypto('USDT', Math.max(0, (user.balances.USDT || 0) + delta));
  return { balances, vault: zeroBalances(), activeCurrency: 'USDT' };
}

function oxPublicUser(user: UserRecord): PublicUser {
  return {
    id: user.id,
    username: user.username,
    email: '',
    role: user.isAdmin ? 'admin' : 'player',
    hostUserId: user.id,
    createdAt: new Date(user.createdAt || Date.now()).toISOString(),
  };
}

function oxSeed(user: UserRecord, extraNonce = 0): SeedPair {
  const f = user.fairness;
  return {
    id: f.serverSeedHash,
    userId: user.id,
    serverSeed: f.serverSeed,
    serverSeedHash: f.serverSeedHash,
    nextServerSeed: '',
    nextServerSeedHash: '',
    clientSeed: f.clientSeed,
    nonce: f.nonce + extraNonce,
    revealed: false,
    createdAt: new Date().toISOString(),
  };
}

export function oxPublicSeed(user: UserRecord): PublicSeedPair {
  const s = oxSeed(user);
  return {
    id: s.id,
    serverSeedHash: s.serverSeedHash,
    nextServerSeedHash: '',
    clientSeed: s.clientSeed,
    nonce: s.nonce,
    revealed: false,
    createdAt: s.createdAt,
  };
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** The odds the player chose, for the wager ledger. Games without a single target count as 2x. */
function chosenOdds(bet: OxBet): number {
  const r = bet.result || {};
  const edge = (ORIGINALS_BY_SLUG[bet.game]?.houseEdge ?? 1) / 100;
  if ((bet.game === 'dice' || bet.game === 'primedice') && Number(r.winChance) > 0) {
    return getDiceMultiplier(Number(r.winChance), edge);
  }
  if ((bet.game === 'limbo' || bet.game === 'slide') && Number(r.target) > 1) return Number(r.target);
  if (bet.game === 'crash' && Number(r.cashedOutAt || r.bustedAt) > 1) return Number(r.cashedOutAt || r.bustedAt);
  return bet.multiplier >= 1.01 ? bet.multiplier : 2;
}

/**
 * One request against one player. The adapter the engine sees reads the player's real balance and seeds, and writes
 * only into this object. commit() then settles everything at once.
 */
class OxStep {
  stakes: number[] = [];
  payouts: number[] = [];
  bets: OxBet[] = [];
  sessions = new Map<string, GameSessionRecord>();
  noncesUsed = 0;

  constructor(private readonly user: UserRecord) {}

  private balanceNow() {
    return roundCrypto('USDT', (this.user.balances.USDT || 0) - sum(this.stakes) + sum(this.payouts));
  }

  readonly adapter: OriginalsHostAdapter = {
    modeName: 'hourdrop',
    createUser: async () => {
      throw new Error('Not available.');
    },
    authenticateUser: async () => null,
    getUserById: async (id) => (id === this.user.id ? oxPublicUser(this.user) : null),
    upsertHostUser: async () => oxPublicUser(this.user),
    createSessionToken: async () => {
      throw new Error('Not available.');
    },
    verifySessionToken: async () => null,
    revokeSessionToken: async () => undefined,

    getWallet: async () => oxWallet(this.user, sum(this.payouts) - sum(this.stakes)),
    setActiveCurrency: async () => oxWallet(this.user),
    debit: async (_userId, currency, amount) => {
      if (currency !== 'USDT') throw new Error(ONLY_USDT);
      const stake = roundCrypto('USDT', amount);
      if (!(stake > 0)) throw new Error('Bet amount must be positive.');
      const err = validateBetParams(this.user, 'USDT', stake, 'main', GAME);
      if (err) throw new Error(err);
      if (this.balanceNow() + 1e-9 < stake) throw new Error('Insufficient Main Wallet USDT balance.');
      this.stakes.push(stake);
      return this.balanceNow();
    },
    credit: async (_userId, currency, amount) => {
      if (currency !== 'USDT') throw new Error(ONLY_USDT);
      if (Number.isFinite(amount) && amount > 0) this.payouts.push(amount);
      return this.balanceNow();
    },
    transferVault: async () => {
      throw new Error('Not available.');
    },
    swapCurrency: async () => {
      throw new Error('Not available.');
    },
    getTransactions: async () => [],

    getActiveSeeds: async () => oxSeed(this.user, this.noncesUsed),
    getSeedHistory: async () => [oxPublicSeed(this.user)],
    updateClientSeed: async () => {
      throw new Error('Change your client seed in HourDrop’s Provably Fair window.');
    },
    rotateServerSeed: async () => {
      throw new Error('Rotate your server seed in HourDrop’s Provably Fair window.');
    },
    incrementNonce: async () => {
      const seed = oxSeed(this.user, this.noncesUsed);
      this.noncesUsed += 1;
      return seed;
    },

    recordBet: async (bet) => {
      const rec: OxBet = { ...bet, id: 'pending', createdAt: new Date().toISOString() };
      this.bets.push(rec);
      return rec;
    },
    getBetById: async () => null,
    getLiveBets: async () => [],
    getHighRollerBets: async () => [],
    getUserBets: async () => [],

    getActiveGameSession: async (_userId, game) => {
      const pending = this.sessions.get(game);
      if (pending) return pending.status === 'active' ? pending : null;
      const stored = getOxSession(this.user.id, game);
      // A copy: if the step fails half way, the stored round stays exactly as it was
      return stored ? structuredClone(stored) : null;
    },
    saveGameSession: async (session) => {
      this.sessions.set(session.game, session);
      return session;
    },
  };

  /** Settles the step. Nothing waits until the money, the nonce and the rounds are all updated in memory. */
  async commit(broadcast: (bet: BetRecord) => void) {
    if (this.bets.length > 1) throw new Error('Unexpected round. Nothing was charged.');
    const oxBet = this.bets[0];
    const meta = oxBet ? ORIGINALS_BY_SLUG[oxBet.game] : undefined;
    const name = meta?.name ?? 'Ox Originals';
    const anyGame = oxBet?.game ?? [...this.sessions.keys()][0] ?? '';
    const label = `Ox ${ORIGINALS_BY_SLUG[anyGame]?.name ?? name}`;

    this.user.fairness.nonce += this.noncesUsed;
    const writes = [...this.sessions.values()].map((s) => saveOxSession(s));

    const { bet, paid } = await commitExternalRound(this.user, {
      game: GAME,
      label,
      stakes: this.stakes,
      payouts: this.payouts,
      bet: oxBet
        ? {
            betAmount: oxBet.amount,
            multiplier: oxBet.multiplier,
            effectiveOdd: chosenOdds(oxBet),
            summary: `${name} ${(oxBet.amount > 0 ? oxBet.payout / oxBet.amount : 0).toFixed(2)}x`,
            serverSeedHash: oxBet.serverSeedHash,
            clientSeed: oxBet.clientSeed,
            nonce: oxBet.nonce,
            gameData: { oxGame: oxBet.game, oxPayload: oxBet.payload, oxResult: oxBet.result },
          }
        : undefined,
    });

    for (const w of writes) {
      await w.catch((err) => console.error('[ox-originals] could not save an open round:', err));
    }

    if (oxBet && bet) {
      // The client sees the bet as HourDrop recorded it (the payout cap may have lowered it)
      oxBet.id = bet.id;
      oxBet.payout = paid;
      oxBet.profit = roundCrypto('USDT', paid - oxBet.amount);
      oxBet.multiplier = oxBet.amount > 0 ? Math.round((paid / oxBet.amount) * 10000) / 10000 : 0;
      oxBet.win = bet.won || (paid > 0 && paid >= oxBet.amount && oxBet.multiplier >= 1);
      oxBet.createdAt = new Date(bet.createdAt).toISOString();
      broadcast(bet);
    }
    return { bet, paid };
  }
}

export interface OxRouteDeps {
  requireAuth: RequestHandler;
  broadcastBet: (bet: BetRecord) => void;
  sanitizeUser: (user: UserRecord) => unknown;
}

type AuthedReq = Request & { authUser?: UserRecord };

export function createOxOriginalsRouter(deps: OxRouteDeps): Router {
  const router = express.Router();
  router.use(express.json({ limit: '64kb' }));
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // One step at a time per player, so a double tap can never settle two steps from the same balance read
  const queues = new Map<string, Promise<unknown>>();
  const oneAtATime = <T>(userId: string, fn: () => Promise<T>): Promise<T> => {
    const prev = queues.get(userId) ?? Promise.resolve();
    const run = prev.catch(() => undefined).then(fn);
    const tail = run.catch(() => undefined);
    queues.set(userId, tail);
    void tail.then(() => {
      if (queues.get(userId) === tail) queues.delete(userId);
    });
    return run;
  };

  const ready: RequestHandler = (_req, res, next) => {
    loadOxSessions().then(
      () => next(),
      () => res.status(503).json({ error: 'Games are starting up. Please try again in a moment.' })
    );
  };

  const respond = (res: Response, user: UserRecord, out: Record<string, unknown>) => {
    res.json({ ...out, balance: oxWallet(user).balances.USDT, wallet: oxWallet(user), seeds: oxPublicSeed(user) });
  };

  const play =
    (run: (step: OxStep, user: UserRecord, body: Record<string, unknown>) => Promise<Record<string, unknown>>, fallback: string) =>
    async (req: AuthedReq, res: Response) => {
      const user = req.authUser!;
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      try {
        const out = await oneAtATime(user.id, async () => {
          const step = new OxStep(user);
          const result = await run(step, user, body);
          await step.commit(deps.broadcastBet);
          return result;
        });
        respond(res, user, out);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : fallback });
      }
    };

  const currencyOf = (raw: unknown): CurrencyCode => {
    const c = String(raw || 'USDT').toUpperCase();
    // The window shows USDT; plain USD from an older window means the same wallet
    return (c === 'USD' ? 'USDT' : c) as CurrencyCode;
  };
  const paramsOf = (raw: unknown) => (raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {});

  router.get('/health', (_req, res) => {
    res.json({ ok: true, adapter: 'hourdrop', gamesCount: ORIGINALS_CATALOG.length });
  });

  router.get('/catalog', (_req, res) => {
    res.json({ games: ORIGINALS_CATALOG });
  });

  router.get('/state', deps.requireAuth, (req: AuthedReq, res) => {
    const user = req.authUser!;
    res.json({ user: oxPublicUser(user), wallet: oxWallet(user), seeds: oxPublicSeed(user) });
  });

  /** For the floating window's host page: the HourDrop user after an Ox bet, so the header balance updates. */
  router.get('/host-user', deps.requireAuth, (req: AuthedReq, res) => {
    res.json({ user: deps.sanitizeUser(req.authUser!) });
  });

  router.get('/fairness', deps.requireAuth, (req: AuthedReq, res) => {
    const active = oxPublicSeed(req.authUser!);
    res.json({ active, history: [active] });
  });

  router.post('/fairness/client-seed', deps.requireAuth, (_req, res) => {
    res.status(400).json({ error: 'Change your client seed in HourDrop’s Provably Fair window.' });
  });

  router.post('/fairness/rotate', deps.requireAuth, (_req, res) => {
    res.status(400).json({ error: 'Rotate your server seed in HourDrop’s Provably Fair window.' });
  });

  router.post('/fairness/verify', (req, res) => {
    try {
      const b = (req.body || {}) as Record<string, unknown>;
      const game = String(b.game || 'dice');
      const serverSeed = String(b.serverSeed || '').slice(0, 256);
      const clientSeed = String(b.clientSeed || '').slice(0, 256);
      const nonce = Math.max(0, Math.floor(Number(b.nonce ?? 0)));
      if (!serverSeed || !clientSeed) {
        res.status(400).json({ error: 'Server seed and client seed are required.' });
        return;
      }
      const outcome = verifyBetOutcome({ game, serverSeed, clientSeed, nonce, params: paramsOf(b.params) });
      const serverSeedHash = crypto.createHash('sha256').update(serverSeed).digest('hex');
      res.json({ game, serverSeedHash, clientSeed, nonce, outcome });
    } catch {
      res.status(400).json({ error: 'Verification failed.' });
    }
  });

  router.post(
    '/games/bet',
    deps.requireAuth,
    ready,
    play(async (step, user, b) => {
      const game = String(b.game || '');
      if (!ORIGINALS_BY_SLUG[game]) throw new Error('Unknown game.');
      const out = await settleInstantBet(step.adapter, oxPublicUser(user), {
        game,
        currency: currencyOf(b.currency),
        amount: roundCrypto('USDT', Number(b.amount)),
        params: paramsOf(b.params),
      });
      return { ...out };
    }, 'Bet could not be placed.')
  );

  router.get('/games/session/:game', deps.requireAuth, ready, (req: AuthedReq, res) => {
    const session = getOxSession(req.authUser!.id, String(req.params.game));
    res.json({ session: session ? sanitizeSession(session) : null });
  });

  router.post(
    '/games/session/start',
    deps.requireAuth,
    ready,
    play(async (step, user, b) => {
      const game = String(b.game || '');
      if (!ORIGINALS_BY_SLUG[game]) throw new Error('Unknown game.');
      const out = await startInteractiveSession(step.adapter, oxPublicUser(user), {
        game,
        currency: currencyOf(b.currency),
        amount: roundCrypto('USDT', Number(b.amount)),
        params: paramsOf(b.params),
      });
      return { ...out };
    }, 'Could not start game.')
  );

  router.post(
    '/games/session/action',
    deps.requireAuth,
    ready,
    play(async (step, user, b) => {
      const out = await actInteractiveSession(step.adapter, oxPublicUser(user), {
        game: String(b.game || ''),
        action: String(b.action || ''),
        payload: paramsOf(b.payload),
      });
      return { ...out };
    }, 'Invalid move.')
  );

  return router;
}
