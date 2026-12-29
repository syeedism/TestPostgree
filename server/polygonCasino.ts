/**
 * Polygon Casinos (polygoncasinos.net) on HourDrop: the provider's casino lobby and its sportsbook, both played
 * from the player's USDT Main Wallet through the provider's seamless wallet.
 *
 * Off until the admin puts POLYGON_CASINO_API_KEY and POLYGON_CASINO_API_SECRET in the server's environment.
 * The provider then calls POST /api/polygon/wallet (registered in the provider's partner panel) for every
 * balance, stake, win and cancelled stake. Each call is signature-checked, applied once per transaction_id,
 * and settled like HourDrop's own games: the Main Wallet, limits, maintenance, paused games, min and max bet,
 * the payout cap, wager, rakeback and a bet record (game pc_casino or pc_sports) all apply.
 * The provider counts in POL; see polygonCasinoCore.ts for how POL is converted at the live price.
 *
 * New bets stop when the admin pauses the game, during maintenance, or when the keys are removed. Wins and
 * cancelled stakes for bets already taken always go through, so an open sports coupon can always settle.
 */
import crypto from 'node:crypto';
import express, { type Request, type RequestHandler, type Response, type Router } from 'express';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import { commitExternalRound, validateBetParams } from './gamesEngine.ts';
import { hasMaintenancePass } from './maintenancePass.ts';
import { playLimitBlock } from './playerLimits.ts';
import {
  gameTypeForSlug,
  handleWalletCall,
  memoryLedger,
  PC_SPORTSBOOK_SLUG,
  pcSign,
  pcVerify,
  PLAYER_ID_RE,
  prettySlug,
  type PcLedger,
  type PcRoundRow,
  type PcTxRow,
  type PcWalletResult,
} from './polygonCasinoCore.ts';
import { store } from './store.ts';
import type { BetRecord, UserRecord } from './types.ts';

const DEFAULT_API_URL = 'https://polygoncasinos.net/api/v1';
const API_TIMEOUT_MS = 8000;
const GAMES_CACHE_MS = 10 * 60_000;
const EVENTS_CACHE_MS = 60_000;
const LANGS = new Set('en tr de fr es pt it ru uk pl nl ro el sv az kk ar fa hi id vi th ja ko zh'.split(' '));

export interface PcConfig {
  apiUrl: string;
  apiKey: string;
  apiSecret: string;
}

export function pcConfigFromEnv(env: NodeJS.ProcessEnv = process.env): PcConfig {
  return {
    apiUrl: String(env.POLYGON_CASINO_API_URL || DEFAULT_API_URL).trim().replace(/\/+$/, ''),
    apiKey: String(env.POLYGON_CASINO_API_KEY || '').trim(),
    apiSecret: String(env.POLYGON_CASINO_API_SECRET || '').trim(),
  };
}

const isConfigured = (c: PcConfig) => Boolean(c.apiKey && c.apiSecret && /^https?:\/\//.test(c.apiUrl));

// ---------------------------------------------------------------------------
// POL price: Binance first, Coinbase as the fallback, 30 s cache, a stale price is used for up to 10 minutes
// ---------------------------------------------------------------------------

let priceCache: { at: number; price: number } | null = null;
let priceInflight: Promise<number | null> | null = null;

async function fetchJson(url: string, timeoutMs = 4000): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function getPolUsdPrice(): Promise<number | null> {
  if (priceCache && Date.now() - priceCache.at < 30_000) return priceCache.price;
  priceInflight ??= (async () => {
    let p = 0;
    try {
      const d = (await fetchJson('https://api.binance.com/api/v3/ticker/price?symbol=POLUSDT')) as { price?: string };
      p = Number(d?.price);
    } catch {
      p = 0;
    }
    if (!(p > 0)) {
      try {
        const d = (await fetchJson('https://api.coinbase.com/v2/prices/POL-USD/spot')) as { data?: { amount?: string } };
        p = Number(d?.data?.amount);
      } catch {
        p = 0;
      }
    }
    if (p > 0 && Number.isFinite(p)) {
      priceCache = { at: Date.now(), price: p };
      return p;
    }
    return priceCache && Date.now() - priceCache.at < 10 * 60_000 ? priceCache.price : null;
  })().finally(() => {
    priceInflight = null;
  });
  return priceInflight;
}

// ---------------------------------------------------------------------------
// Ledger tables (created at runtime; listed in drizzle tablesFilter so db:push never drops them)
// ---------------------------------------------------------------------------

const TABLES_SQL = [
  `CREATE TABLE IF NOT EXISTS "polygon_wallet_tx" (
    "tx_id" text PRIMARY KEY,
    "action" text NOT NULL,
    "user_id" text NOT NULL,
    "round_id" text NOT NULL DEFAULT '',
    "game" text NOT NULL DEFAULT '',
    "amount_pol" numeric NOT NULL DEFAULT 0,
    "amount_usdt" numeric NOT NULL DEFAULT 0,
    "pol_price" numeric NOT NULL DEFAULT 0,
    "ref_tx_id" text NOT NULL DEFAULT '',
    "status" text NOT NULL,
    "created_at_ms" bigint NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "polygon_rounds" (
    "round_id" text PRIMARY KEY,
    "user_id" text NOT NULL,
    "game" text NOT NULL DEFAULT '',
    "stake_usdt" numeric NOT NULL DEFAULT 0,
    "stake_pol" numeric NOT NULL DEFAULT 0,
    "payout_usdt" numeric NOT NULL DEFAULT 0,
    "payout_pol" numeric NOT NULL DEFAULT 0,
    "pol_price" numeric NOT NULL DEFAULT 0,
    "status" text NOT NULL,
    "bet_id" text NOT NULL DEFAULT '',
    "created_at_ms" bigint NOT NULL,
    "updated_at_ms" bigint NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS "polygon_rounds_updated_idx" ON "polygon_rounds" ("updated_at_ms")`,
];

function pgLedger(): PcLedger {
  const pool = createPool();
  let ready: Promise<void> | null = null;
  const q = async (sql: string, params: unknown[] = []) => {
    if (!pool) throw new Error('Database is not configured.');
    ready ??= (async () => {
      for (const s of TABLES_SQL) await pool.query(s);
    })().catch((err) => {
      ready = null;
      throw err;
    });
    await ready;
    return pool.query(sql, params);
  };
  const toTx = (r: Record<string, unknown>): PcTxRow => ({
    txId: String(r.tx_id),
    action: r.action as PcTxRow['action'],
    userId: String(r.user_id),
    roundId: String(r.round_id),
    game: String(r.game),
    amountPol: Number(r.amount_pol),
    amountUsdt: Number(r.amount_usdt),
    polPrice: Number(r.pol_price),
    refTxId: String(r.ref_tx_id),
    status: r.status as PcTxRow['status'],
    createdAt: Number(r.created_at_ms),
  });
  const toRound = (r: Record<string, unknown>): PcRoundRow => ({
    roundId: String(r.round_id),
    userId: String(r.user_id),
    game: String(r.game),
    stakeUsdt: Number(r.stake_usdt),
    stakePol: Number(r.stake_pol),
    payoutUsdt: Number(r.payout_usdt),
    payoutPol: Number(r.payout_pol),
    polPrice: Number(r.pol_price),
    status: r.status as PcRoundRow['status'],
    betId: String(r.bet_id),
    createdAt: Number(r.created_at_ms),
    updatedAt: Number(r.updated_at_ms),
  });
  return {
    getTx: async (id) => {
      const { rows } = await q('SELECT * FROM polygon_wallet_tx WHERE tx_id = $1', [id]);
      return rows[0] ? toTx(rows[0]) : null;
    },
    insertTx: async (t) => {
      const { rowCount } = await q(
        `INSERT INTO polygon_wallet_tx (tx_id, action, user_id, round_id, game, amount_pol, amount_usdt, pol_price, ref_tx_id, status, created_at_ms)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (tx_id) DO NOTHING`,
        [t.txId, t.action, t.userId, t.roundId, t.game, t.amountPol, t.amountUsdt, t.polPrice, t.refTxId, t.status, t.createdAt]
      );
      return (rowCount ?? 0) > 0;
    },
    updateTxStatus: async (id, status, refTxId) => {
      await q('UPDATE polygon_wallet_tx SET status = $2, ref_tx_id = COALESCE($3, ref_tx_id) WHERE tx_id = $1', [id, status, refTxId ?? null]);
    },
    deleteTx: async (id) => {
      await q('DELETE FROM polygon_wallet_tx WHERE tx_id = $1', [id]);
    },
    getRound: async (id) => {
      const { rows } = await q('SELECT * FROM polygon_rounds WHERE round_id = $1', [id]);
      return rows[0] ? toRound(rows[0]) : null;
    },
    saveRound: async (r) => {
      await q(
        `INSERT INTO polygon_rounds (round_id, user_id, game, stake_usdt, stake_pol, payout_usdt, payout_pol, pol_price, status, bet_id, created_at_ms, updated_at_ms)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT (round_id) DO UPDATE SET stake_usdt = EXCLUDED.stake_usdt, stake_pol = EXCLUDED.stake_pol,
           payout_usdt = EXCLUDED.payout_usdt, payout_pol = EXCLUDED.payout_pol, status = EXCLUDED.status,
           bet_id = EXCLUDED.bet_id, updated_at_ms = EXCLUDED.updated_at_ms`,
        [r.roundId, r.userId, r.game, r.stakeUsdt, r.stakePol, r.payoutUsdt, r.payoutPol, r.polPrice, r.status, r.betId, r.createdAt, r.updatedAt]
      );
    },
    recentRounds: async (limit) => {
      const { rows } = await q('SELECT * FROM polygon_rounds ORDER BY updated_at_ms DESC LIMIT $1', [limit]);
      return rows.map(toRound);
    },
    lastRoundFor: async (userId) => {
      const { rows } = await q('SELECT * FROM polygon_rounds WHERE user_id = $1 ORDER BY updated_at_ms DESC LIMIT 1', [userId]);
      return rows[0] ? toRound(rows[0]) : null;
    },
    openRoundCount: async () => {
      const { rows } = await q(`SELECT COUNT(*)::int AS n FROM polygon_rounds WHERE status = 'open'`);
      return Number(rows[0]?.n ?? 0);
    },
  };
}

// ---------------------------------------------------------------------------
// The provider's API
// ---------------------------------------------------------------------------

export interface PcGame {
  slug: string;
  name: string;
  category: string;
  categoryLabel: string;
  group: string;
  rtp: number | null;
  minBet: number | null;
  maxBet: number | null;
  thumbnail: string;
  isNew: boolean;
  isHot: boolean;
  featured: boolean;
}

export interface PcEvent {
  id: string;
  sport: string;
  league: string;
  home: string;
  away: string;
  homeLogo: string;
  awayLogo: string;
  startAt: string;
  live: boolean;
  minute: string | null;
  score: { home: number; away: number } | null;
  market: string;
  outcomes: Array<{ pick: string; label: string; odds: number }>;
}

export class PcApiError extends Error {
  constructor(message: string, readonly status: number, readonly code = '') {
    super(message);
  }
}

export function createPcApi(config: () => PcConfig, fetchImpl: typeof fetch = fetch) {
  const call = async (method: 'GET' | 'POST', path: string, body?: unknown): Promise<Record<string, unknown>> => {
    const c = config();
    if (!isConfigured(c)) throw new PcApiError('Polygon Casinos is not set up yet.', 503, 'NOT_CONFIGURED');
    const raw = body === undefined ? '' : JSON.stringify(body);
    const ts = String(Math.floor(Date.now() / 1000));
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), API_TIMEOUT_MS);
    try {
      const res = await fetchImpl(`${c.apiUrl}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-API-Key': c.apiKey,
          'X-Timestamp': ts,
          'X-Signature': pcSign(c.apiSecret, ts, raw),
        },
        body: method === 'POST' ? raw : undefined,
        signal: ctrl.signal,
        redirect: 'error',
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok || data.ok === false) {
        const code = String(data.error ?? data.code ?? '');
        const msg =
          res.status === 402 || code === 'PAYMENT_REQUIRED'
            ? 'The provider has paused games until its invoice is paid.'
            : code === 'WALLET_NOT_CONFIGURED'
              ? 'The wallet address is not set in the provider’s partner panel yet.'
              : String(data.message ?? data.error ?? `The provider answered ${res.status}.`);
        throw new PcApiError(msg, res.status, code);
      }
      return data;
    } catch (err) {
      if (err instanceof PcApiError) throw err;
      throw new PcApiError('The provider did not answer. Please try again.', 502, 'UNREACHABLE');
    } finally {
      clearTimeout(timer);
    }
  };

  let gamesCache: { at: number; games: PcGame[]; categories: Array<{ key: string; label: string; group: string }> } | null = null;
  const games = async () => {
    if (gamesCache && Date.now() - gamesCache.at < GAMES_CACHE_MS) return gamesCache;
    const d = await call('GET', '/games');
    const list = (Array.isArray(d.games) ? d.games : []) as Array<Record<string, unknown>>;
    const apiOrigin = new URL(config().apiUrl).origin;
    const safeImg = (u: unknown) =>
      typeof u === 'string' && (/^https:\/\//.test(u) || u.startsWith(`${apiOrigin}/`)) ? u.slice(0, 500) : '';
    const num = (v: unknown) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null);
    const out: PcGame[] = list
      .filter((g) => typeof g.slug === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(g.slug) && g.slug !== PC_SPORTSBOOK_SLUG)
      .map((g) => ({
        slug: String(g.slug),
        name: String(g.name ?? prettySlug(String(g.slug))).slice(0, 80),
        category: String(g.category ?? '').slice(0, 40),
        categoryLabel: String(g.category_label ?? g.category ?? '').slice(0, 60),
        group: String(g.group ?? '').slice(0, 40),
        rtp: num(g.rtp),
        minBet: num(g.min_bet),
        maxBet: num(g.max_bet),
        thumbnail: safeImg(g.thumbnail),
        isNew: Boolean(g.is_new),
        isHot: Boolean(g.is_hot),
        featured: Boolean(g.featured),
      }));
    const cats = ((Array.isArray(d.categories) ? d.categories : []) as Array<Record<string, unknown>>).map((c) => ({
      key: String(c.key ?? '').slice(0, 40),
      label: String(c.label ?? c.key ?? '').slice(0, 60),
      group: String(c.group ?? '').slice(0, 40),
    }));
    gamesCache = { at: Date.now(), games: out, categories: cats };
    return gamesCache;
  };

  const eventsCache = new Map<string, { at: number; events: PcEvent[] }>();
  /** Upcoming and live matches for the homepage slider: live first, then the soonest, main market only. */
  const featuredEvents = async (sport: string) => {
    const key = sport || 'all';
    const hit = eventsCache.get(key);
    if (hit && Date.now() - hit.at < EVENTS_CACHE_MS) return hit.events;
    const apiOrigin = new URL(config().apiUrl).origin;
    const safeImg = (u: unknown) =>
      typeof u === 'string' && (/^https:\/\//.test(u) || u.startsWith(`${apiOrigin}/`)) ? u.slice(0, 500) : '';
    const pull = async (day: string) => {
      const q = new URLSearchParams({ day, limit: '20' });
      if (sport) q.set('sport', sport);
      const d = await call('GET', `/sports/events?${q.toString()}`);
      const list = Array.isArray(d.events) ? d.events : Array.isArray(d.data) ? d.data : [];
      return list as Array<Record<string, unknown>>;
    };
    const raw = [...(await pull('live').catch(() => [])), ...(await pull('today').catch(() => [])), ...(await pull('tomorrow').catch(() => []))];
    const seen = new Set<string>();
    const events: PcEvent[] = [];
    for (const e of raw) {
      const id = String(e.id ?? '');
      if (!id || seen.has(id) || e.suspended === true) continue;
      const status = String(e.status ?? '');
      if (['final', 'canceled', 'cancelled', 'postponed'].includes(status)) continue;
      seen.add(id);
      const home = String(e.home ?? '').slice(0, 40);
      const away = String(e.away ?? '').slice(0, 40);
      const markets = (Array.isArray(e.markets) ? e.markets : []) as Array<Record<string, unknown>>;
      const main =
        markets.find((m) => ['1x2', 'ml', 'winner'].includes(String(m.key)) && m.suspended !== true) ??
        markets.find((m) => m.main === true && m.suspended !== true);
      const outcomes = ((main?.outcomes ?? []) as Array<Record<string, unknown>>)
        .map((o) => ({
          pick: String(o.pick ?? '').slice(0, 8),
          label: String(o.label ?? o.pick ?? '').replace('{home}', home).replace('{away}', away).slice(0, 40),
          odds: Number(o.odds),
        }))
        .filter((o) => o.odds > 1 && Number.isFinite(o.odds))
        .slice(0, 3);
      const score = e.score && typeof e.score === 'object' ? (e.score as Record<string, unknown>) : null;
      events.push({
        id,
        sport: String(e.sport ?? '').slice(0, 20),
        league: String(e.league_name ?? e.league ?? '').slice(0, 60),
        home,
        away,
        homeLogo: safeImg(e.home_logo),
        awayLogo: safeImg(e.away_logo),
        startAt: String(e.start_at ?? ''),
        live: Boolean(e.live) || status === 'live',
        minute: e.minute === null || e.minute === undefined ? null : String(e.minute).slice(0, 8),
        score: score ? { home: Number(score.home ?? score[0] ?? 0), away: Number(score.away ?? score[1] ?? 0) } : null,
        market: String(main?.name ?? '').slice(0, 40),
        outcomes,
      });
    }
    events.sort((a, b) => Number(b.live) - Number(a.live) || Date.parse(a.startAt) - Date.parse(b.startAt));
    const top = events.slice(0, 10);
    eventsCache.set(key, { at: Date.now(), events: top });
    return top;
  };

  return {
    call,
    games,
    featuredEvents,
    gameName: (slug: string) => gamesCache?.games.find((g) => g.slug === slug)?.name ?? prettySlug(slug),
    session: async (body: { player_id: string; username: string; game: string; return_url: string; lang: string }) => {
      const d = await call('POST', '/sessions', body);
      const url = String(d.launch_url ?? '');
      let ok = false;
      try {
        const u = new URL(url);
        const api = new URL(config().apiUrl);
        // https in production; a local stand-in provider on plain http may only send http game addresses of its own
        ok = u.protocol === api.protocol && (u.protocol === 'https:' || ['127.0.0.1', 'localhost'].includes(api.hostname)) &&
          (u.hostname === api.hostname || u.hostname.endsWith(`.${api.hostname}`));
      } catch {
        ok = false;
      }
      if (!ok) throw new PcApiError('The provider sent an unexpected game address.', 502, 'BAD_LAUNCH_URL');
      return { url, expiresAt: String(d.expires_at ?? '') };
    },
    ping: () => call('GET', '/ping'),
  };
}

/**
 * When a wallet call fails the signature check, log what differs so the cause can be found from the server logs.
 * Only lengths, formats and yes/no answers are logged: never the secret, the key or a signature.
 */
function logSignatureMiss(c: PcConfig, ts: string, sig: string, raw: string, bodySource: string) {
  const hmac = (key: string, msg: string, enc: 'hex' | 'base64' = 'hex') => crypto.createHmac('sha256', key).update(msg).digest(enc);
  const given = sig.trim();
  const same = (want: string) => want.length === given.length && want.toLowerCase() === given.toLowerCase();
  const t = Number(ts);
  const skewS = Number.isFinite(t) && t > 0 ? Math.round(Date.now() / 1000 - (t > 1e12 ? t / 1000 : t)) : null;
  const checks = c.apiSecret
    ? {
        tsDotBody: same(hmac(c.apiSecret, `${ts}.${raw}`)),
        tsBody: same(hmac(c.apiSecret, `${ts}${raw}`)),
        bodyOnly: same(hmac(c.apiSecret, raw)),
        base64: same(hmac(c.apiSecret, `${ts}.${raw}`, 'base64')),
        keyAsSecret: c.apiKey ? same(hmac(c.apiKey, `${ts}.${raw}`)) : false,
      }
    : null;
  console.warn(
    '[polygon] wallet signature check failed',
    JSON.stringify({
      secretSet: Boolean(c.apiSecret),
      secretLength: c.apiSecret.length,
      tsFormat: /^\d+$/.test(ts) ? `digits:${ts.length}` : ts ? 'other' : 'missing',
      skewS,
      sigLength: given.length,
      sigHex: /^[0-9a-f]+$/i.test(given),
      bodyLength: raw.length,
      bodySource,
      checks,
    })
  );
}

// ---------------------------------------------------------------------------
// Routes (mounted at /api/polygon)
// ---------------------------------------------------------------------------

export interface PcRouteDeps {
  requireAuth: RequestHandler;
  requireAdmin: RequestHandler;
  broadcastBet: (bet: BetRecord) => void;
  sanitizeUser: (user: UserRecord) => unknown;
  findUser: (id: string) => Promise<UserRecord | null>;
  config?: () => PcConfig;
  ledger?: PcLedger;
  polPrice?: () => Promise<number | null>;
  fetchImpl?: typeof fetch;
}

type AuthedReq = Request & { authUser?: UserRecord; rawBody?: string };
type PcHolder = { id: string; user: UserRecord; balanceUsdt: () => number };

export function createPolygonCasinoRouter(deps: PcRouteDeps): Router {
  const router = express.Router();
  const config = deps.config ?? (() => pcConfigFromEnv());
  const ledger = deps.ledger ?? (isPostgresConfigured() ? pgLedger() : memoryLedger());
  const polPrice = deps.polPrice ?? getPolUsdPrice;
  const api = createPcApi(config, deps.fetchImpl);

  const settings = () => store.rainConfig.siteSettings;
  const paused = (type: string) => Boolean(settings()?.disabledGames?.includes(type as never));

  // One wallet call at a time per player, so two calls can never read the same balance
  const queues = new Map<string, Promise<unknown>>();
  const oneAtATime = <T>(key: string, fn: () => Promise<T>): Promise<T> => {
    const prev = queues.get(key) ?? Promise.resolve();
    const run = prev.catch(() => undefined).then(fn);
    const tail = run.catch(() => undefined);
    queues.set(key, tail);
    void tail.then(() => {
      if (queues.get(key) === tail) queues.delete(key);
    });
    return run;
  };

  const label = (slug: string) => (slug === PC_SPORTSBOOK_SLUG ? 'Sportsbook' : `SUPERGINALS ${api.gameName(slug)}`);

  const walletDeps = {
    ledger,
    findPlayer: async (id: string): Promise<PcHolder | null> => {
      const user = await deps.findUser(id);
      return user ? { id: user.id, user, balanceUsdt: () => user.balances?.USDT || 0 } : null;
    },
    polPrice,
    acceptsBets: () => isConfigured(config()),
    checkStake: ({ user }: PcHolder, usdt: number, game: string) => validateBetParams(user, 'USDT', usdt, 'main', gameTypeForSlug(game)),
    takeStake: async ({ user }: PcHolder, usdt: number, info: { game: string }) => {
      await commitExternalRound(user, { game: gameTypeForSlug(info.game), label: label(info.game), stakes: [usdt], payouts: [] });
    },
    refund: async ({ user }: PcHolder, usdt: number, info: { game: string }) => {
      await commitExternalRound(user, { game: gameTypeForSlug(info.game), label: label(info.game), stakes: [], payouts: [], refunds: [usdt] });
    },
    payWin: async ({ user }: PcHolder, usdt: number, round: PcRoundRow, info: { game: string; closesRound: boolean }) => {
      const withBet = info.closesRound && round.stakeUsdt > 0;
      const x = withBet ? usdt / round.stakeUsdt : 0;
      const { bet } = await commitExternalRound(user, {
        game: gameTypeForSlug(info.game),
        label: label(info.game),
        stakes: [],
        payouts: [usdt],
        bet: withBet
          ? {
              betAmount: round.stakeUsdt,
              multiplier: x,
              effectiveOdd: x >= 1.01 ? x : 2,
              summary: `${info.game === PC_SPORTSBOOK_SLUG ? 'Sports coupon' : api.gameName(info.game)} ${x.toFixed(2)}x`,
              serverSeedHash: '',
              clientSeed: '',
              nonce: 0,
              gameData: {
                provider: 'polygoncasinos',
                pcGame: info.game,
                roundId: round.roundId,
                stakePol: round.stakePol,
                payoutPol: round.payoutPol,
                polPriceAtStake: round.polPrice,
              },
            }
          : undefined,
      });
      if (bet) deps.broadcastBet(bet);
      return bet?.id ?? '';
    },
  };

  // --- The provider's wallet callback ------------------------------------------------------------
  router.post('/wallet', express.raw({ type: () => true, limit: '64kb' }), async (req: AuthedReq, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const send = (out: PcWalletResult) => res.status(200).json(out);
    const c = config();
    const raw =
      typeof req.rawBody === 'string' ? req.rawBody : Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
    const ts = String(req.headers['x-pc-timestamp'] ?? '');
    const sig = String(req.headers['x-pc-signature'] ?? '');
    if (!c.apiSecret || !pcVerify(c.apiSecret, ts, sig, raw)) {
      logSignatureMiss(c, ts, sig, raw, typeof req.rawBody === 'string' ? 'json' : Buffer.isBuffer(req.body) ? 'raw' : 'none');
      send({ ok: false, error: 'INVALID_SIGNATURE' });
      return;
    }
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(raw) as Record<string, unknown>;
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('not an object');
    } catch {
      send({ ok: false, error: 'BAD_AMOUNT', message: 'Body is not JSON.' });
      return;
    }
    try {
      const out = await oneAtATime(`pc:${String(body.player_id ?? '')}`, () => handleWalletCall(walletDeps, body));
      send(out);
    } catch (err) {
      console.error('[polygon] wallet call failed:', err instanceof Error ? err.message : err);
      // Not ok, so the provider cancels a stake or retries a win later. Nothing was changed.
      res.status(500).json({ ok: false, error: 'TRANSACTION_CONFLICT', message: 'Temporary error, try again.' });
    }
  });

  // --- Players ------------------------------------------------------------------------------------
  router.use(express.json({ limit: '16kb' }));

  router.get('/status', (_req, res) => {
    const on = isConfigured(config());
    res.json({ configured: on, casino: on && !paused('pc_casino'), sports: on && !paused('pc_sports') });
  });

  router.get('/games', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isConfigured(config())) {
      res.json({ configured: false, games: [], categories: [] });
      return;
    }
    try {
      const g = await api.games();
      res.json({ configured: true, paused: paused('pc_casino'), games: g.games, categories: g.categories });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Games could not be loaded.' });
    }
  });

  /** Featured matches for the homepage slider and the Sportsbook page (read only, cached for a minute). */
  router.get('/sports/featured', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const sport = String(req.query.sport ?? '');
    if (!isConfigured(config()) || paused('pc_sports')) {
      res.json({ events: [] });
      return;
    }
    try {
      res.json({ events: await api.featuredEvents(['soccer', 'basketball', 'tennis'].includes(sport) ? sport : '') });
    } catch {
      res.json({ events: [] });
    }
  });

  router.post('/launch', deps.requireAuth, async (req: AuthedReq, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const user = req.authUser!;
    const b = (req.body ?? {}) as Record<string, unknown>;
    const game = String(b.game ?? '');
    const lang = LANGS.has(String(b.lang ?? 'en')) ? String(b.lang ?? 'en') : 'en';
    if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(game)) {
      res.status(400).json({ error: 'Unknown game.' });
      return;
    }
    const type = gameTypeForSlug(game);
    const s = settings();
    const block = !isConfigured(config())
      ? 'Polygon Casinos is not set up yet.'
      : user.suspended
        ? 'Account is suspended.'
        : s?.maintenanceMode && !user.isAdmin && !hasMaintenancePass(user.id)
          ? s.maintenanceMessage || 'Platform maintenance is in progress.'
          : paused(type) && !user.isAdmin
            ? `${type === 'pc_sports' ? 'The sportsbook' : 'Casino games'} are paused by Admin.`
            : !PLAYER_ID_RE.test(user.id)
              ? 'This account cannot open provider games.'
              : playLimitBlock(user, 0);
    if (block) {
      res.status(403).json({ error: block });
      return;
    }
    try {
      const origin = `${req.protocol}://${req.get('host')}`;
      const out = await api.session({
        player_id: user.id,
        username: user.username,
        game,
        return_url: `${origin}/pc-return.html?open=${type === 'pc_sports' ? 'sports' : 'casino'}`,
        lang,
      });
      res.json({ url: out.url, expiresAt: out.expiresAt, name: game === PC_SPORTSBOOK_SLUG ? 'Sportsbook' : api.gameName(game) });
    } catch (err) {
      res.status(err instanceof PcApiError && err.status === 402 ? 503 : 502).json({
        error: err instanceof Error ? err.message : 'The game could not be started.',
      });
    }
  });

  /** The player's HourDrop account while a provider game is open, so the header balance follows their bets. */
  router.get('/me', deps.requireAuth, async (req: AuthedReq, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const user = req.authUser!;
    const [price, last] = await Promise.all([polPrice().catch(() => null), ledger.lastRoundFor(user.id).catch(() => null)]);
    res.json({
      user: deps.sanitizeUser(user),
      polPrice: price,
      lastRound: last
        ? {
            roundId: last.roundId,
            game: last.game === PC_SPORTSBOOK_SLUG ? 'Sportsbook' : api.gameName(last.game),
            stakePol: last.stakePol,
            stakeUsdt: last.stakeUsdt,
            payoutPol: last.payoutPol,
            payoutUsdt: last.payoutUsdt,
            status: last.status,
            at: last.updatedAt,
          }
        : null,
    });
  });

  // --- Admin ---------------------------------------------------------------------------------------
  router.get('/admin/overview', deps.requireAdmin, async (req: AuthedReq, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const c = config();
    try {
      const [price, rounds, open] = await Promise.all([polPrice(), ledger.recentRounds(30), ledger.openRoundCount()]);
      res.json({
        configured: isConfigured(c),
        keySet: Boolean(c.apiKey),
        secretSet: Boolean(c.apiSecret),
        apiUrl: c.apiUrl,
        callbackUrl: `${req.protocol}://${req.get('host')}/api/polygon/wallet`,
        polPrice: price,
        casinoLive: !paused('pc_casino'),
        sportsLive: !paused('pc_sports'),
        openRounds: open,
        rounds: rounds.map((r) => ({
          ...r,
          username: store.users[r.userId]?.username ?? r.userId,
        })),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Could not load.' });
    }
  });

  /** Read-only check against the provider: are the keys right, and which wallet address does it have? */
  router.post('/admin/ping', deps.requireAdmin, async (_req, res) => {
    try {
      const d = await api.ping();
      res.json({ ok: true, walletUrl: String(d.wallet_url ?? d.wallet ?? d.callback_url ?? ''), raw: Object.keys(d) });
    } catch (err) {
      res.json({ ok: false, error: err instanceof Error ? err.message : 'No answer.', code: err instanceof PcApiError ? err.code : '' });
    }
  });

  return router;
}
