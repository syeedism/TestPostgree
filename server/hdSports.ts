/**
 * HourDrop Sportsbook: HourDrop's own simple sportsbook (beside the Polygon Casinos one), in HourDrop's own screen.
 *
 * - Odds come from The Odds API (the-odds-api.com) once ODDS_API_KEY is set in the server's environment.
 *   Until then a built-in sample feed with made-up teams is used, for practice bets only.
 * - Singles only, on two markets: the match result and total over / under.
 * - REAL-MONEY BETS ARE OFF BY DEFAULT. While they are off, players bet practice credits (1,000 to start, refill
 *   any time), which never touch a wallet. The admin can switch real money on only with a real feed connected.
 * - Real-money bets come from the USDT Main Wallet and settle like HourDrop's own games (commitExternalRound):
 *   limits, maintenance, paused games, wager, rakeback and a bet record (game hd_sports) all apply.
 * - Bets settle by themselves from the feed's final scores (checked every 5 minutes). The admin can suspend a
 *   match, settle it by hand from a score, or void any open bet (stake back).
 *
 * Tables (made here at start-up, listed in tablesFilter so db:push never drops them): sb_bets, sb_state, sb_practice.
 */
import crypto from 'node:crypto';
import express, { type Request, type RequestHandler, type Response, type Router } from 'express';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import { commitExternalRound, validateBetParams } from './gamesEngine.ts';
import {
  fromOddsApiEvent,
  fromOddsApiScore,
  groupLabel,
  groupOf,
  isSampleEvent,
  isSampleSport,
  priceEvent,
  SAMPLE_SPORTS,
  sampleEvents,
  sampleResult,
  settleSelection,
  stakeProblem,
  type SbEvent,
  type SbMarketKey,
  type SbOutcomeKey,
  type SbResult,
} from './hdSportsCore.ts';
import { isLeader } from './leaderLock.ts';
import { store } from './store.ts';
import type { BetRecord, UserRecord } from './types.ts';

export const HD_SPORTS_GAME = 'hd_sports' as const;
const ODDS_API_URL = 'https://api.the-odds-api.com/v4';
const PRACTICE_START = 1000;
const SETTLE_EVERY_MS = 5 * 60_000;
const API_TIMEOUT_MS = 10_000;

export interface SbConfig {
  /** Shows the sportsbook to players. */
  enabled: boolean;
  /** Bets from the USDT Main Wallet. Off: practice credits only. */
  realMoney: boolean;
  /** Bets on matches that have started. Off by default: odds are only refreshed every few minutes. */
  liveBetting: boolean;
  marginPct: number;
  minStakeUsd: number;
  maxStakeUsd: number;
  maxPayoutUsd: number;
  /** The most HourDrop can lose on one match from real-money bets. */
  maxEventLiabilityUsd: number;
  /** How old the odds may get before they are fetched again (each fetch uses feed credits). */
  refreshMinutes: number;
  /** The Odds API sport keys to show, e.g. soccer_epl. */
  sports: string[];
  suspendedEvents: string[];
  /** Dark HourDrop colour filter over the Polygon Casinos sportsbook frame (that screen can't be restyled directly). */
  polygonDarkMask: boolean;
  /** The same mask over SUPERGINALS (Polygon casino) game screens. */
  polygonCasinoDarkMask: boolean;
}

export const DEFAULT_SB_CONFIG: SbConfig = {
  // Archived for now (Dec 29): the Sports page opens Polygon's sportsbook. Switch on in Admin to bring it back.
  enabled: false,
  realMoney: false,
  liveBetting: false,
  marginPct: 5,
  minStakeUsd: 0.1,
  maxStakeUsd: 100,
  maxPayoutUsd: 1000,
  maxEventLiabilityUsd: 2000,
  refreshMinutes: 30,
  sports: ['soccer_epl', 'soccer_uefa_champs_league', 'basketball_nba', 'cricket_ipl'],
  suspendedEvents: [],
  polygonDarkMask: true,
  polygonCasinoDarkMask: true,
};

export type SbBetStatus = 'open' | 'won' | 'lost' | 'void';

export interface SbBet {
  id: string;
  userId: string;
  mode: 'real' | 'practice';
  eventId: string;
  sportKey: string;
  league: string;
  home: string;
  away: string;
  commenceTime: number;
  market: SbMarketKey;
  outcome: SbOutcomeKey;
  outcomeName: string;
  line: number | null;
  odds: number;
  stake: number;
  status: SbBetStatus;
  payout: number;
  placedAt: number;
  settledAt: number | null;
  settledBy: string | null;
  score: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown, lo: number, hi: number, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};

export function sanitizeSbConfig(input: unknown, base: SbConfig = DEFAULT_SB_CONFIG): SbConfig {
  const b = (input && typeof input === 'object' ? input : {}) as Partial<Record<keyof SbConfig, unknown>>;
  const bool = (k: 'enabled' | 'realMoney' | 'liveBetting' | 'polygonDarkMask' | 'polygonCasinoDarkMask') => (typeof b[k] === 'boolean' ? (b[k] as boolean) : base[k]);
  const minStake = num(b.minStakeUsd, 0.01, 1000, base.minStakeUsd);
  const sports = Array.isArray(b.sports)
    ? [...new Set(b.sports.map((s) => String(s).trim()).filter((s) => /^[a-z0-9_]{2,60}$/.test(s)))].slice(0, 12)
    : base.sports;
  return {
    enabled: bool('enabled'),
    realMoney: bool('realMoney'),
    liveBetting: bool('liveBetting'),
    polygonDarkMask: bool('polygonDarkMask'),
    polygonCasinoDarkMask: bool('polygonCasinoDarkMask'),
    marginPct: num(b.marginPct, 0, 20, base.marginPct),
    minStakeUsd: minStake,
    maxStakeUsd: Math.max(minStake, num(b.maxStakeUsd, 0.01, 100_000, base.maxStakeUsd)),
    maxPayoutUsd: num(b.maxPayoutUsd, 1, 1_000_000, base.maxPayoutUsd),
    maxEventLiabilityUsd: num(b.maxEventLiabilityUsd, 1, 10_000_000, base.maxEventLiabilityUsd),
    refreshMinutes: Math.round(num(b.refreshMinutes, 2, 24 * 60, base.refreshMinutes)),
    sports: sports.length ? sports : base.sports,
    suspendedEvents: Array.isArray(b.suspendedEvents)
      ? [...new Set(b.suspendedEvents.map(String))].slice(-500)
      : base.suspendedEvents,
  };
}

// --- Storage ---------------------------------------------------------------------------------------

const SQL = [
  `CREATE TABLE IF NOT EXISTS "sb_bets" (
    "id" text PRIMARY KEY NOT NULL,
    "user_id" text NOT NULL,
    "mode" text NOT NULL,
    "event_id" text NOT NULL,
    "data" jsonb NOT NULL,
    "status" text NOT NULL,
    "placed_at" timestamp NOT NULL DEFAULT now(),
    "settled_at" timestamp
  )`,
  `CREATE INDEX IF NOT EXISTS "sb_bets_user_idx" ON "sb_bets" ("user_id")`,
  `CREATE INDEX IF NOT EXISTS "sb_bets_open_idx" ON "sb_bets" ("status")`,
  `CREATE TABLE IF NOT EXISTS "sb_state" ("key" text PRIMARY KEY NOT NULL, "value" jsonb NOT NULL, "updated_at" timestamp NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS "sb_practice" ("user_id" text PRIMARY KEY NOT NULL, "balance" numeric NOT NULL, "updated_at" timestamp NOT NULL DEFAULT now())`,
];

export interface SbStorage {
  load(): Promise<{ config: SbConfig | null; bets: SbBet[]; practice: Record<string, number> }>;
  saveBet(b: SbBet): Promise<void>;
  saveConfig(c: SbConfig): Promise<void>;
  savePractice(userId: string, balance: number): Promise<void>;
}

export const memoryStorage = (): SbStorage => ({
  load: async () => ({ config: null, bets: [], practice: {} }),
  saveBet: async () => {},
  saveConfig: async () => {},
  savePractice: async () => {},
});

function pgStorage(): SbStorage {
  const pool = () => createPool();
  return {
    async load() {
      const p = pool();
      for (const q of SQL) await p.query(q);
      const cfg = await p.query(`SELECT value FROM sb_state WHERE key = 'config'`);
      // Every open bet, and the latest settled ones for history.
      const bets = await p.query(
        `(SELECT data FROM sb_bets WHERE status = 'open') UNION ALL (SELECT data FROM sb_bets WHERE status <> 'open' ORDER BY placed_at DESC LIMIT 5000)`
      );
      const practice = await p.query(`SELECT user_id, balance FROM sb_practice`);
      return {
        config: cfg.rows[0]?.value ? sanitizeSbConfig(cfg.rows[0].value) : null,
        bets: bets.rows.map((r) => r.data as SbBet),
        practice: Object.fromEntries(practice.rows.map((r) => [r.user_id, Number(r.balance)])),
      };
    },
    async saveBet(b) {
      await pool().query(
        `INSERT INTO sb_bets (id, user_id, mode, event_id, data, status, placed_at, settled_at)
         VALUES ($1,$2,$3,$4,$5,$6,to_timestamp($7/1000.0),$8)
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, status = EXCLUDED.status, settled_at = EXCLUDED.settled_at`,
        [b.id, b.userId, b.mode, b.eventId, JSON.stringify(b), b.status, b.placedAt, b.settledAt ? new Date(b.settledAt) : null]
      );
    },
    async saveConfig(c) {
      await pool().query(
        `INSERT INTO sb_state (key, value, updated_at) VALUES ('config', $1, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
        [JSON.stringify(c)]
      );
    },
    async savePractice(userId, balance) {
      await pool().query(
        `INSERT INTO sb_practice (user_id, balance, updated_at) VALUES ($1,$2,now()) ON CONFLICT (user_id) DO UPDATE SET balance = EXCLUDED.balance, updated_at = now()`,
        [userId, balance]
      );
    },
  };
}

// --- The odds feed -----------------------------------------------------------------------------------

export interface SbFeed {
  kind: 'sample' | 'the-odds-api';
  events(sportKey: string): Promise<SbEvent[]>;
  /** Live and recently finished scores. */
  results(sportKey: string): Promise<Array<SbResult & { live?: boolean }>>;
}

export interface FeedUsage {
  remaining: number | null;
  used: number | null;
  lastError: string;
  lastFetchAt: number | null;
}

export function sampleFeed(now: () => number = Date.now): SbFeed {
  return {
    kind: 'sample',
    events: async (sportKey) => sampleEvents(now()).filter((e) => e.sportKey === sportKey && !e.completed),
    results: async (sportKey) =>
      sampleEvents(now())
        .filter((e) => e.sportKey === sportKey && (e.live || e.completed))
        .map((e) => ({ eventId: e.id, completed: e.completed, homeScore: e.homeScore, awayScore: e.awayScore, live: e.live })),
  };
}

export function oddsApiFeed(apiKey: string, usage: FeedUsage, fetchImpl: typeof fetch = fetch): SbFeed {
  const get = async (path: string, params: Record<string, string>) => {
    const url = new URL(`${ODDS_API_URL}${path}`);
    url.searchParams.set('apiKey', apiKey);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), API_TIMEOUT_MS);
    try {
      const res = await fetchImpl(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
      const rem = Number(res.headers.get('x-requests-remaining'));
      const used = Number(res.headers.get('x-requests-used'));
      if (Number.isFinite(rem) && res.headers.get('x-requests-remaining') !== null) usage.remaining = rem;
      if (Number.isFinite(used) && res.headers.get('x-requests-used') !== null) usage.used = used;
      usage.lastFetchAt = Date.now();
      if (!res.ok) {
        const msg = res.status === 401 ? 'The odds feed key was refused.' : res.status === 429 ? 'The odds feed has no credits left this month.' : `The odds feed answered ${res.status}.`;
        usage.lastError = msg;
        throw new Error(msg);
      }
      usage.lastError = '';
      return (await res.json()) as unknown;
    } finally {
      clearTimeout(t);
    }
  };
  return {
    kind: 'the-odds-api',
    async events(sportKey) {
      const raw = await get(`/sports/${encodeURIComponent(sportKey)}/odds`, { regions: 'eu', markets: 'h2h,totals', oddsFormat: 'decimal' });
      return (Array.isArray(raw) ? raw : []).map((e) => fromOddsApiEvent(e)).filter((e): e is SbEvent => Boolean(e));
    },
    async results(sportKey) {
      const raw = await get(`/sports/${encodeURIComponent(sportKey)}/scores`, { daysFrom: '3' });
      return (Array.isArray(raw) ? raw : []).map((e) => fromOddsApiScore(e)).filter((e): e is NonNullable<typeof e> => Boolean(e));
    },
  };
}

// --- The book ------------------------------------------------------------------------------------------

export interface SbDeps {
  storage?: SbStorage;
  feed?: () => SbFeed;
  now?: () => number;
  findUser: (id: string) => Promise<UserRecord | null>;
  broadcastBet?: (bet: BetRecord) => void;
  log?: (entry: { adminEmail: string; action: string; targetUserId: string; targetUsername: string; reason: string }) => void;
  notify?: (userId: string, title: string, message: string) => void;
  /** For tests: how a real-money stake, win or refund is applied, and how a stake is checked. */
  commit?: typeof commitExternalRound;
  checkStake?: typeof validateBetParams;
  /** For tests: the leader check before the settle timer runs. */
  canSettle?: () => boolean;
}

export function createSportsbook(deps: SbDeps) {
  const storage = deps.storage ?? (isPostgresConfigured() ? pgStorage() : memoryStorage());
  const now = deps.now ?? Date.now;
  const usage: FeedUsage = { remaining: null, used: null, lastError: '', lastFetchAt: null };
  const feed = deps.feed ?? (() => (process.env.ODDS_API_KEY ? oddsApiFeed(process.env.ODDS_API_KEY, usage) : sampleFeed(now)));
  const log = deps.log ?? (() => {});
  const notify = deps.notify ?? (() => {});
  const commit = deps.commit ?? commitExternalRound;
  const checkStake = deps.checkStake ?? validateBetParams;
  const canSettle = deps.canSettle ?? (() => !isPostgresConfigured() || isLeader());

  let config: SbConfig = { ...DEFAULT_SB_CONFIG };
  let bets: SbBet[] = [];
  let practice: Record<string, number> = {};
  let loading: Promise<void> | null = null;

  const load = () => {
    loading ??= storage
      .load()
      .then((d) => {
        if (d.config) config = d.config;
        bets = d.bets.sort((a, b) => b.placedAt - a.placedAt);
        practice = d.practice;
      })
      .catch((e) => {
        loading = null;
        throw e;
      });
    return loading;
  };

  const saveSoon = (b: SbBet) => void storage.saveBet(b).catch((e) => console.error('[sports] bet save failed:', e));

  /** The sports to show: the admin's list on a real feed, the sample leagues on the sample feed. */
  const sportKeys = () => (feed().kind === 'sample' ? SAMPLE_SPORTS.map((s) => s.key) : config.sports);

  // Odds cache per sport, fetched again once older than refreshMinutes (each fetch uses feed credits).
  const cache = new Map<string, { at: number; events: SbEvent[]; kind: SbFeed['kind'] }>();
  const inflight = new Map<string, Promise<SbEvent[]>>();
  async function eventsFor(sportKey: string, force = false): Promise<SbEvent[]> {
    const f = feed();
    const c = cache.get(sportKey);
    const maxAge = f.kind === 'sample' ? 30_000 : config.refreshMinutes * 60_000;
    if (!force && c && c.kind === f.kind && now() - c.at < maxAge) return c.events;
    const running = inflight.get(sportKey);
    if (running) return running;
    const p = f
      .events(sportKey)
      .then((events) => {
        cache.set(sportKey, { at: now(), events, kind: f.kind });
        return events;
      })
      .catch((e) => {
        console.error(`[sports] odds for ${sportKey} failed:`, e instanceof Error ? e.message : e);
        return c?.events ?? [];
      })
      .finally(() => inflight.delete(sportKey));
    inflight.set(sportKey, p);
    return p;
  }

  async function allEvents(): Promise<SbEvent[]> {
    const lists = await Promise.all(sportKeys().map((k) => eventsFor(k)));
    return lists.flat().sort((a, b) => a.commenceTime - b.commenceTime);
  }

  const isSuspended = (eventId: string) => config.suspendedEvents.includes(eventId);
  const openBets = () => bets.filter((b) => b.status === 'open');

  /**
   * Real-money exposure per match: for each market, what HourDrop pays out above the stakes if the worst outcome
   * wins (its winnings less the stakes lost on the other outcomes); the markets are added up, which is on the safe side.
   */
  function liabilityOf(eventId: string): number {
    const mine = openBets().filter((b) => b.eventId === eventId && b.mode === 'real');
    let total = 0;
    for (const market of new Set(mine.map((b) => b.market))) {
      const inMarket = mine.filter((b) => b.market === market);
      const stakes = inMarket.reduce((s, b) => s + b.stake, 0);
      let worst = 0;
      for (const outcome of new Set(inMarket.map((b) => b.outcome))) {
        const on = inMarket.filter((b) => b.outcome === outcome);
        const win = on.reduce((s, b) => s + b.stake * b.odds, 0);
        worst = Math.max(worst, win - stakes);
      }
      total += worst;
    }
    return round2(Math.max(0, total));
  }

  const practiceOf = (userId: string) => (practice[userId] ?? PRACTICE_START);
  const setPractice = (userId: string, bal: number) => {
    practice[userId] = round2(Math.max(0, bal));
    void storage.savePractice(userId, practice[userId]).catch((e) => console.error('[sports] practice save failed:', e));
  };

  function publicEvent(ev: SbEvent) {
    const priced = priceEvent(ev, config.marginPct);
    const started = ev.commenceTime <= now();
    const open = !ev.completed && !isSuspended(ev.id) && (!started || config.liveBetting);
    return {
      ...priced,
      groupLabel: groupLabel(ev.group),
      live: started && !ev.completed,
      suspended: isSuspended(ev.id),
      bettable: open,
    };
  }

  // Live scores for the board (one results call per sport, cached like the odds).
  const scoreCache = new Map<string, { at: number; results: Map<string, SbResult & { live?: boolean }> }>();
  async function scoresFor(sportKey: string): Promise<Map<string, SbResult & { live?: boolean }>> {
    const f = feed();
    const c = scoreCache.get(sportKey);
    const maxAge = f.kind === 'sample' ? 30_000 : Math.max(5, config.refreshMinutes) * 60_000;
    if (c && now() - c.at < maxAge) return c.results;
    try {
      const list = await f.results(sportKey);
      const m = new Map(list.map((r) => [r.eventId, r]));
      scoreCache.set(sportKey, { at: now(), results: m });
      return m;
    } catch {
      return c?.results ?? new Map();
    }
  }

  async function board(sportFilter?: string) {
    const keys = sportKeys().filter((k) => !sportFilter || k === sportFilter || groupOf(k) === sportFilter);
    const lists = await Promise.all(keys.map((k) => eventsFor(k)));
    const events = lists.flat();
    // Only fetch scores where something has started, to save feed credits.
    const startedSports = [...new Set(events.filter((e) => e.commenceTime <= now()).map((e) => e.sportKey))];
    const scoreMaps = await Promise.all(startedSports.map((k) => scoresFor(k)));
    const scores = new Map(scoreMaps.flatMap((m) => [...m.entries()]));
    return events
      .map((e) => {
        const s = scores.get(e.id);
        return s ? { ...e, homeScore: s.homeScore, awayScore: s.awayScore, completed: s.completed } : e;
      })
      .filter((e) => !e.completed)
      .sort((a, b) => a.commenceTime - b.commenceTime)
      .map(publicEvent);
  }

  async function placeBet(user: UserRecord, input: Record<string, unknown>): Promise<SbBet> {
    if (!config.enabled && !user.isAdmin) throw new SbError('The sportsbook is closed for now.');
    if (user.suspended) throw new SbError('Account is suspended.');
    const eventId = String(input.eventId ?? '');
    const market = String(input.market ?? '') as SbMarketKey;
    const outcome = String(input.outcome ?? '') as SbOutcomeKey;
    const seenOdds = Number(input.odds);
    const stake = round2(Number(input.stake));
    const sportKey = String(input.sportKey ?? '');
    if (!sportKeys().includes(sportKey)) throw new SbError('This match is no longer on the board.');
    const events = await eventsFor(sportKey);
    const raw = events.find((e) => e.id === eventId);
    if (!raw) throw new SbError('This match is no longer on the board.');
    const ev = publicEvent(raw);
    if (ev.suspended) throw new SbError('Betting on this match is paused.');
    if (!ev.bettable) throw new SbError(ev.live ? 'This match has started, so betting on it is closed.' : 'Betting on this match is closed.');
    const m = ev.markets.find((x) => x.key === market);
    const o = m?.outcomes.find((x) => x.key === outcome);
    if (!m || !o || !(o.price > 1)) throw new SbError('This price is not offered any more.');
    if (Number.isFinite(seenOdds) && o.price + 1e-9 < seenOdds) {
      throw new SbError(`The price moved from ${seenOdds.toFixed(2)} to ${o.price.toFixed(2)}. Check your slip and place it again.`, 409, { odds: o.price });
    }
    const problem = stakeProblem(stake, o.price, config);
    if (problem) throw new SbError(problem);

    const mode: SbBet['mode'] = config.realMoney ? 'real' : 'practice';
    if (mode === 'real') {
      if (feed().kind === 'sample' || isSampleEvent(raw.id)) throw new SbError('Real-money bets need a live odds feed.');
      if (user.isAdmin) throw new SbError('Admin accounts cannot place real-money sports bets.');
      const err = checkStake(user, 'USDT', stake, 'main', HD_SPORTS_GAME);
      if (err) throw new SbError(err);
      const after = liabilityOf(raw.id) + (stake * o.price - stake);
      if (after > config.maxEventLiabilityUsd)
        throw new SbError('This match has reached its betting limit for now. Try a smaller stake or another match.');
    } else if (practiceOf(user.id) + 1e-9 < stake) {
      throw new SbError('Not enough practice credits. Refill them on the My bets tab.');
    }

    const bet: SbBet = {
      id: `sb_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      userId: user.id,
      mode,
      eventId: raw.id,
      sportKey: raw.sportKey,
      league: raw.league,
      home: raw.home,
      away: raw.away,
      commenceTime: raw.commenceTime,
      market,
      outcome,
      outcomeName: o.name,
      line: m.line ?? null,
      odds: o.price,
      stake,
      status: 'open',
      payout: 0,
      placedAt: now(),
      settledAt: null,
      settledBy: null,
      score: '',
    };
    if (mode === 'real') {
      await commit(user, { game: HD_SPORTS_GAME, label: 'Sportsbook (HourDrop)', stakes: [stake], payouts: [] });
    } else {
      setPractice(user.id, practiceOf(user.id) - stake);
    }
    bets.unshift(bet);
    saveSoon(bet);
    return bet;
  }

  const settling = new Set<string>();

  /** Settles one open bet from a final score, or voids it. Safe to call twice: only an open bet moves. */
  async function settleBet(bet: SbBet, homeScore: number | null, awayScore: number | null, by: string, forceVoid = false): Promise<SbBet> {
    if (bet.status !== 'open' || settling.has(bet.id)) return bet;
    settling.add(bet.id);
    try {
      const result = forceVoid || homeScore === null || awayScore === null ? 'void' : settleSelection(bet.market, bet.outcome, bet.line, homeScore, awayScore);
      const payout = result === 'won' ? round2(bet.stake * bet.odds) : result === 'void' ? bet.stake : 0;
      if (bet.mode === 'real') {
        const user = await deps.findUser(bet.userId);
        if (!user) throw new Error(`Player ${bet.userId} not found for bet ${bet.id}.`);
        if (result === 'void') {
          await commit(user, { game: HD_SPORTS_GAME, label: 'Sportsbook (HourDrop)', stakes: [], payouts: [], refunds: [bet.stake] });
        } else {
          const { bet: record } = await commit(user, {
            game: HD_SPORTS_GAME,
            label: 'Sportsbook (HourDrop)',
            stakes: [],
            payouts: result === 'won' ? [payout] : [],
            bet: {
              betAmount: bet.stake,
              multiplier: bet.odds,
              effectiveOdd: bet.odds,
              summary: `${bet.home} v ${bet.away}: ${bet.outcomeName} @ ${bet.odds.toFixed(2)}`,
              serverSeedHash: '',
              clientSeed: '',
              nonce: 0,
              gameData: { provider: 'hourdrop', sportsBetId: bet.id, eventId: bet.eventId, league: bet.league, market: bet.market, outcome: bet.outcome, line: bet.line, odds: bet.odds, score: `${homeScore}-${awayScore}` },
            },
          });
          if (record) deps.broadcastBet?.(record);
        }
      } else if (payout > 0) {
        setPractice(bet.userId, practiceOf(bet.userId) + payout);
      }
      bet.status = result;
      bet.payout = payout;
      bet.settledAt = now();
      bet.settledBy = by;
      bet.score = homeScore !== null && awayScore !== null ? `${homeScore}-${awayScore}` : '';
      saveSoon(bet);
      if (bet.mode === 'real') {
        const title = result === 'won' ? 'Sports bet won' : result === 'void' ? 'Sports bet void' : 'Sports bet lost';
        const text =
          result === 'won'
            ? `${bet.outcomeName} won. $${payout.toFixed(2)} went to your Main Wallet.`
            : result === 'void'
              ? `Your $${bet.stake.toFixed(2)} stake on ${bet.home} v ${bet.away} is back in your Main Wallet.`
              : `${bet.home} v ${bet.away} ended ${bet.score}.`;
        notify(bet.userId, title, text);
      }
      return bet;
    } finally {
      settling.delete(bet.id);
    }
  }

  /** Looks up final scores for every match with open bets and settles what has finished. */
  async function settleFinished(): Promise<number> {
    const open = openBets();
    if (!open.length) return 0;
    let done = 0;
    const bySport = new Map<string, SbBet[]>();
    for (const b of open) bySport.set(b.sportKey, [...(bySport.get(b.sportKey) ?? []), b]);
    for (const [sportKey, list] of bySport) {
      let results: Map<string, SbResult>;
      try {
        if (isSampleSport(sportKey)) {
          results = new Map(list.map((b) => [b.eventId, sampleResult(b.eventId, now())]).filter((x): x is [string, SbResult] => Boolean(x[1])));
        } else if (feed().kind === 'sample') {
          continue; // a real league's bets wait until a real feed is connected again
        } else {
          results = new Map((await feed().results(sportKey)).map((r) => [r.eventId, r]));
        }
      } catch (e) {
        console.error(`[sports] scores for ${sportKey} failed:`, e instanceof Error ? e.message : e);
        continue;
      }
      for (const b of list) {
        const r = results.get(b.eventId);
        if (!r?.completed) continue;
        try {
          await settleBet(b, r.homeScore, r.awayScore, 'feed');
          done++;
        } catch (e) {
          console.error('[sports] settle failed:', e instanceof Error ? e.message : e);
        }
      }
    }
    return done;
  }

  let timer: ReturnType<typeof setInterval> | null = null;
  function startSettler() {
    if (timer) return;
    timer = setInterval(() => {
      if (!canSettle()) return;
      void load()
        .then(settleFinished)
        .catch((e) => console.error('[sports] settle run failed:', e));
    }, SETTLE_EVERY_MS);
    timer.unref?.();
  }

  async function setConfig(admin: UserRecord, patch: unknown): Promise<SbConfig> {
    const next = sanitizeSbConfig({ ...config, ...(patch as object) }, config);
    if (next.realMoney && !config.realMoney && feed().kind === 'sample')
      throw new SbError('Connect an odds feed (ODDS_API_KEY) before switching real-money bets on.');
    const changed = (Object.keys(next) as Array<keyof SbConfig>).filter((k) => JSON.stringify(next[k]) !== JSON.stringify(config[k]));
    config = next;
    cache.clear();
    await storage.saveConfig(config);
    if (changed.length)
      log({ adminEmail: admin.email, action: 'SPORTSBOOK_SETTINGS', targetUserId: admin.id, targetUsername: admin.username, reason: `Changed ${changed.join(', ')}${changed.includes('realMoney') ? ` (real money ${config.realMoney ? 'ON' : 'OFF'})` : ''}` });
    return config;
  }

  async function adminSettleEvent(admin: UserRecord, eventId: string, homeRaw: unknown, awayRaw: unknown): Promise<number> {
    const home = Number(homeRaw);
    const away = Number(awayRaw);
    if (!Number.isInteger(home) || !Number.isInteger(away) || home < 0 || away < 0) throw new SbError('Enter both final scores as whole numbers.');
    const list = openBets().filter((b) => b.eventId === eventId);
    if (!list.length) throw new SbError('No open bets on this match.');
    for (const b of list) await settleBet(b, home, away, admin.email);
    log({ adminEmail: admin.email, action: 'SPORTSBOOK_SETTLED', targetUserId: admin.id, targetUsername: admin.username, reason: `${list[0].home} v ${list[0].away} settled by hand at ${home}-${away} (${list.length} bets)` });
    return list.length;
  }

  async function adminVoidBet(admin: UserRecord, id: string): Promise<SbBet> {
    const b = bets.find((x) => x.id === id);
    if (!b || b.status !== 'open') throw new SbError('Only an open bet can be voided.');
    await settleBet(b, null, null, admin.email, true);
    const u = store.users[b.userId];
    log({ adminEmail: admin.email, action: 'SPORTSBOOK_BET_VOID', targetUserId: b.userId, targetUsername: u?.username ?? 'unknown', reason: `${b.id}: $${b.stake.toFixed(2)} on ${b.home} v ${b.away} voided (${b.mode})` });
    return b;
  }

  function adminSuspend(admin: UserRecord, eventId: string, on: boolean) {
    const set = new Set(config.suspendedEvents);
    if (on) set.add(eventId);
    else set.delete(eventId);
    config = { ...config, suspendedEvents: [...set].slice(-500) };
    void storage.saveConfig(config).catch((e) => console.error('[sports] config save failed:', e));
    log({ adminEmail: admin.email, action: on ? 'SPORTSBOOK_SUSPEND' : 'SPORTSBOOK_RESUME', targetUserId: admin.id, targetUsername: admin.username, reason: eventId });
  }

  return {
    load,
    startSettler,
    settleFinished,
    placeBet,
    board,
    eventsFor,
    allEvents,
    settleBet,
    setConfig,
    adminSettleEvent,
    adminVoidBet,
    adminSuspend,
    liabilityOf,
    practiceOf,
    refillPractice: (userId: string) => {
      setPractice(userId, Math.max(practiceOf(userId), PRACTICE_START));
      return practiceOf(userId);
    },
    feedKind: () => feed().kind,
    usage: () => ({ ...usage }),
    config: () => config,
    bets: () => bets,
    betsOf: (userId: string) => bets.filter((b) => b.userId === userId).slice(0, 60),
    refresh: async () => {
      cache.clear();
      scoreCache.clear();
      await allEvents();
    },
  };
}

export class SbError extends Error {
  status: number;
  extra: Record<string, unknown>;
  constructor(message: string, status = 400, extra: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export type Sportsbook = ReturnType<typeof createSportsbook>;

// --- Routes (/api/sports) -------------------------------------------------------------------------------

type AuthedReq = Request & { authUser?: UserRecord };

const publicBet = (b: SbBet) => ({
  id: b.id,
  mode: b.mode,
  eventId: b.eventId,
  league: b.league,
  home: b.home,
  away: b.away,
  commenceTime: b.commenceTime,
  market: b.market,
  outcomeName: b.outcomeName,
  odds: b.odds,
  stake: b.stake,
  potential: round2(b.stake * b.odds),
  status: b.status,
  payout: b.payout,
  placedAt: b.placedAt,
  settledAt: b.settledAt,
  score: b.score,
});

export function createSportsRouter(
  book: Sportsbook,
  deps: { requireAuth: RequestHandler; requireAdmin: RequestHandler; sanitizeUser: (u: UserRecord) => unknown }
): Router {
  const router = express.Router();
  router.use(express.json({ limit: '16kb' }));
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    book
      .load()
      .then(() => next())
      .catch(() => res.status(503).json({ error: 'The sportsbook is starting. Try again in a moment.' }));
  });
  const run =
    (fn: (req: AuthedReq, res: Response) => Promise<void> | void) =>
    async (req: AuthedReq, res: Response) => {
      try {
        await fn(req, res);
      } catch (e) {
        if (e instanceof SbError) res.status(e.status).json({ error: e.message, ...e.extra });
        else {
          console.error('[sports] request failed:', e);
          res.status(500).json({ error: 'Something went wrong. Nothing was taken from your wallet.' });
        }
      }
    };

  const status = () => {
    const c = book.config();
    return {
      enabled: c.enabled,
      realMoney: c.realMoney,
      liveBetting: c.liveBetting,
      polygonDarkMask: c.polygonDarkMask,
      polygonCasinoDarkMask: c.polygonCasinoDarkMask,
      feed: book.feedKind(),
      limits: { minStakeUsd: c.minStakeUsd, maxStakeUsd: c.maxStakeUsd, maxPayoutUsd: c.maxPayoutUsd },
    };
  };

  router.get('/status', (_req, res) => res.json(status()));

  router.get(
    '/events',
    run(async (req, res) => {
      const sport = String(req.query.sport ?? '');
      const events = await book.board(/^[a-z0-9_]{0,60}$/.test(sport) ? sport : '');
      const groups = [...new Set(events.map((e) => e.group))].map((g) => ({ key: g, label: groupLabel(g), count: events.filter((e) => e.group === g).length }));
      res.json({ ...status(), groups, events });
    })
  );

  router.get(
    '/me',
    deps.requireAuth,
    run((req, res) => {
      const u = req.authUser!;
      res.json({ practiceBalance: book.practiceOf(u.id), bets: book.betsOf(u.id).map(publicBet) });
    })
  );

  router.post(
    '/bet',
    deps.requireAuth,
    run(async (req, res) => {
      const u = req.authUser!;
      const bet = await book.placeBet(u, (req.body ?? {}) as Record<string, unknown>);
      res.json({ bet: publicBet(bet), practiceBalance: book.practiceOf(u.id), user: deps.sanitizeUser(u) });
    })
  );

  router.post(
    '/practice/refill',
    deps.requireAuth,
    run((req, res) => {
      res.json({ practiceBalance: book.refillPractice(req.authUser!.id) });
    })
  );

  // --- Admin ---
  router.get(
    '/admin/overview',
    deps.requireAdmin,
    run(async (_req, res) => {
      const c = book.config();
      const events = await book.allEvents().catch(() => [] as SbEvent[]);
      const open = book.bets().filter((b) => b.status === 'open');
      const ids = new Set([...events.map((e) => e.id), ...open.map((b) => b.eventId)]);
      const rows = [...ids].map((id) => {
        const ev = events.find((e) => e.id === id);
        const onIt = open.filter((b) => b.eventId === id);
        const first = onIt[0];
        return {
          id,
          sportKey: ev?.sportKey ?? first?.sportKey ?? '',
          league: ev?.league ?? first?.league ?? '',
          home: ev?.home ?? first?.home ?? '',
          away: ev?.away ?? first?.away ?? '',
          commenceTime: ev?.commenceTime ?? first?.commenceTime ?? 0,
          onBoard: Boolean(ev),
          suspended: c.suspendedEvents.includes(id),
          openBets: onIt.length,
          openStakeReal: round2(onIt.filter((b) => b.mode === 'real').reduce((s, b) => s + b.stake, 0)),
          liability: book.liabilityOf(id),
        };
      });
      rows.sort((a, b) => b.openBets - a.openBets || a.commenceTime - b.commenceTime);
      const settled = book.bets().filter((b) => b.status !== 'open' && b.mode === 'real');
      const staked = settled.reduce((s, b) => s + b.stake, 0);
      const paid = settled.reduce((s, b) => s + b.payout, 0);
      res.json({
        config: c,
        feed: book.feedKind(),
        keySet: Boolean(process.env.ODDS_API_KEY),
        usage: book.usage(),
        events: rows.slice(0, 200),
        openBets: open.slice(0, 200).map((b) => ({ ...publicBet(b), username: store.users[b.userId]?.username ?? 'unknown' })),
        realTotals: { settledBets: settled.length, staked: round2(staked), paid: round2(paid), houseProfit: round2(staked - paid) },
      });
    })
  );

  router.post(
    '/admin/config',
    deps.requireAdmin,
    run(async (req, res) => {
      res.json({ config: await book.setConfig(req.authUser!, req.body ?? {}) });
    })
  );

  router.post(
    '/admin/events/:id/suspend',
    deps.requireAdmin,
    run((req, res) => {
      book.adminSuspend(req.authUser!, String(req.params.id), Boolean((req.body ?? {}).suspended));
      res.json({ ok: true, config: book.config() });
    })
  );

  router.post(
    '/admin/events/:id/settle',
    deps.requireAdmin,
    run(async (req, res) => {
      const b = (req.body ?? {}) as { homeScore?: unknown; awayScore?: unknown };
      res.json({ settled: await book.adminSettleEvent(req.authUser!, String(req.params.id), b.homeScore, b.awayScore) });
    })
  );

  router.post(
    '/admin/bets/:id/void',
    deps.requireAdmin,
    run(async (req, res) => {
      res.json({ bet: publicBet(await book.adminVoidBet(req.authUser!, String(req.params.id))) });
    })
  );

  router.post(
    '/admin/refresh',
    deps.requireAdmin,
    run(async (_req, res) => {
      await book.refresh();
      const settled = await book.settleFinished();
      res.json({ ok: true, settled, usage: book.usage() });
    })
  );

  return router;
}
