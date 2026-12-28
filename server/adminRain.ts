/**
 * Admin Rain: an extra rain the admin starts by hand, next to the scheduled Balance and Wager rains.
 * The admin sets the pot, how long it stays open and who may join. Real players who join share the pot
 * equally when it ends; the money goes to their Rain Wallet with the same 3x wager rule as the other rains.
 * Bots never join it. Rounds are kept in the rain_rounds table with rain type "admin".
 */
import crypto from 'node:crypto';
import type { Request, Response, Router } from 'express';
import type { RainRound, UserRecord } from './types.ts';
import {
  addWalletWagerRequirement,
  getUsdValue,
  getUserQualifiedWagerUsd,
  isDbLoaded,
  recordTransaction,
  roundCrypto,
  saveNow,
  store,
} from './store.ts';
import { broadcastChatMessage, broadcastEvent, notifyUserWalletUpdated } from './rainEngine.ts';
import { upsertRainRoundDb, upsertTransactionDb, upsertUserDb } from '../src/db/repository.ts';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import { getRainJoinRules, rainJoinRuleBlocker } from './rainJoinRules.ts';
import { ruleIsActive } from './rainJoinRulesCore.ts';

export interface AdminRainSettings {
  /** Total paid out, split equally between everyone who joined. */
  potUsd: number;
  /** How long the rain stays open. Players can join the whole time. */
  durationMinutes: number;
  /** Live wallet balance a player needs to join. 0 = none. */
  minBalanceUsd: number;
  /** Wagered in the last `lookbackDays` days at `minOdd` or more. 0 = none. */
  minWagerUsd: number;
  lookbackDays: number;
  minOdd: number;
  /** 0 = no limit. */
  maxJoiners: number;
  /** Shown on the panel and in the chat announcement. */
  title: string;
}

export const ADMIN_RAIN_DEFAULTS: AdminRainSettings = {
  potUsd: 10,
  durationMinutes: 10,
  minBalanceUsd: 0,
  minWagerUsd: 0,
  lookbackDays: 7,
  minOdd: 1.2,
  maxJoiners: 0,
  title: 'Admin Rain',
};

export const ADMIN_RAIN_LIMITS = { maxPotUsd: 10_000, maxMinutes: 24 * 60, maxJoiners: 10_000 } as const;

type AdminRainRound = RainRound & { adminRain: Omit<AdminRainSettings, 'potUsd' | 'durationMinutes'>; startedBy?: string; cancelled?: boolean };

let current: AdminRainRound | null = null;
let history: AdminRainRound[] = [];
let loading: Promise<void> | null = null;

const clamp = (n: unknown, lo: number, hi: number, fallback: number) => {
  const v = Number(n);
  return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback;
};

/** Turns whatever the admin sent into safe settings. Pure, so it can be tested. */
export function sanitizeAdminRainSettings(raw: unknown): AdminRainSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = ADMIN_RAIN_DEFAULTS;
  return {
    potUsd: Number(clamp(r.potUsd, 0.01, ADMIN_RAIN_LIMITS.maxPotUsd, d.potUsd).toFixed(2)),
    durationMinutes: Math.round(clamp(r.durationMinutes, 1, ADMIN_RAIN_LIMITS.maxMinutes, d.durationMinutes)),
    minBalanceUsd: Number(clamp(r.minBalanceUsd, 0, 1_000_000, d.minBalanceUsd).toFixed(2)),
    minWagerUsd: Number(clamp(r.minWagerUsd, 0, 100_000_000, d.minWagerUsd).toFixed(2)),
    lookbackDays: Math.round(clamp(r.lookbackDays, 1, 365, d.lookbackDays)),
    minOdd: Number(clamp(r.minOdd, 1.01, 100, d.minOdd).toFixed(2)),
    maxJoiners: Math.round(clamp(r.maxJoiners, 0, ADMIN_RAIN_LIMITS.maxJoiners, d.maxJoiners)),
    title: (typeof r.title === 'string' ? r.title : '').replace(/\s+/g, ' ').trim().slice(0, 60) || d.title,
  };
}

/** Equal share of the pot for each real joiner, rounded down to a cent's fraction so the total never exceeds the pot. */
export function adminRainShare(potUsd: number, joiners: number): number {
  if (joiners <= 0 || potUsd <= 0) return 0;
  return Math.floor((potUsd / joiners) * 10_000) / 10_000;
}

function persist(round: AdminRainRound) {
  saveNow();
  if (isDbLoaded()) void upsertRainRoundDb(round).catch((err) => console.error('[admin-rain] save failed:', err));
}

export function adminRainState() {
  return { current, history: history.slice(0, 10) };
}

function broadcast() {
  broadcastEvent('admin-rain:state', adminRainState());
}

/** Reads the open round and recent history after a restart. */
export function loadAdminRain(): Promise<void> {
  loading ??= (async () => {
    const p = isPostgresConfigured() ? createPool() : null;
    if (!p) return;
    const rows = (await p.query(`SELECT data FROM rain_rounds WHERE rain_type = 'admin' ORDER BY started_at_ms DESC LIMIT 31`)).rows;
    const rounds = rows.map((r) => r.data as AdminRainRound);
    current = rounds.find((r) => r.status === 'LIVE') ?? null;
    history = rounds.filter((r) => r.status === 'CLOSED').slice(0, 30);
  })().catch((err) => {
    loading = null;
    console.error('[admin-rain] could not load:', err);
  });
  return loading;
}

function announce(text: string, meta: Record<string, unknown>, type: 'rainbot_live' | 'rainbot_report') {
  broadcastChatMessage({
    id: `msg-${crypto.randomUUID()}`,
    userId: 'rainbot',
    username: store.rainConfig.siteSettings?.rainbotName?.trim() || 'RainBot',
    type,
    text,
    meta: { rainType: 'admin', ...meta },
    createdAt: Date.now(),
  });
}

export function startAdminRain(raw: unknown, admin: UserRecord, now = Date.now()): AdminRainRound {
  if (current && current.status === 'LIVE') throw new Error('An Admin Rain is already running. End or cancel it first.');
  const s = sanitizeAdminRainSettings(raw);
  const round: AdminRainRound = {
    roundId: `ADM-${Math.floor(now / 1000)}`,
    rainType: 'admin' as RainRound['rainType'],
    status: 'LIVE',
    startedAt: now,
    endsAt: now + s.durationMinutes * 60_000,
    joinWindowMinutes: s.durationMinutes,
    rewardPercent: 0,
    minBalanceUsd: s.minBalanceUsd,
    maxClaimUsd: s.potUsd,
    wagerPotUsd: s.potUsd,
    minWagerUsd: s.minWagerUsd,
    minOdd: s.minOdd,
    lookbackDays: s.lookbackDays,
    payoutCurrency: 'USDT',
    participants: [],
    claims: [],
    totalUsdDistributed: 0,
    totalCryptoDistributed: 0,
    adminRain: { minBalanceUsd: s.minBalanceUsd, minWagerUsd: s.minWagerUsd, lookbackDays: s.lookbackDays, minOdd: s.minOdd, maxJoiners: s.maxJoiners, title: s.title },
    startedBy: admin.email,
  };
  current = round;
  persist(round);
  const rules = [
    s.minBalanceUsd > 0 ? `$${s.minBalanceUsd.toFixed(2)}+ balance` : '',
    s.minWagerUsd > 0 ? `$${s.minWagerUsd.toLocaleString()} wagered at ${s.minOdd.toFixed(2)}x+ in ${s.lookbackDays}d` : '',
    s.maxJoiners > 0 ? `first ${s.maxJoiners} players` : '',
  ].filter(Boolean);
  announce(
    `${s.title}: $${s.potUsd.toFixed(2)} pot, open for ${s.durationMinutes} min. ${rules.length ? `Needs ${rules.join(', ')}.` : ruleIsActive(getRainJoinRules().admin) ? '' : 'Everyone signed in can join.'}${ruleIsActive(getRainJoinRules().admin) ? ' Join rules apply: see the Admin Rain panel.' : ''} Tap Join in the Admin Rain panel.`,
    { roundId: round.roundId, wagerPotUsd: s.potUsd, durationMinutes: s.durationMinutes },
    'rainbot_live',
  );
  broadcast();
  return round;
}

/** Whether this player may join, and why not. */
export function adminRainBlocker(user: UserRecord, round: AdminRainRound, now = Date.now()): string | null {
  if (user.suspended) return 'Suspended accounts cannot join rain.';
  if (round.status !== 'LIVE' || now >= round.endsAt) return 'This Admin Rain has ended.';
  if (round.participants.some((p) => p.userId === user.id)) return 'You have already joined this Admin Rain.';
  const rule = round.adminRain;
  if (rule.maxJoiners > 0 && round.participants.length >= rule.maxJoiners) return 'This Admin Rain is full.';
  const joinRule = rainJoinRuleBlocker(user, 'admin', now);
  if (joinRule) return joinRule;
  if (user.rainBypassRequirements) return null;
  const balance = getUsdValue(user.balances);
  if (rule.minBalanceUsd > 0 && balance + 1e-9 < rule.minBalanceUsd) return `Needs $${rule.minBalanceUsd.toFixed(2)} in your wallet (you have $${balance.toFixed(2)}).`;
  if (rule.minWagerUsd > 0) {
    const wagered = getUserQualifiedWagerUsd(user, rule.minOdd, rule.lookbackDays, now);
    if (wagered + 1e-9 < rule.minWagerUsd) return `Needs $${rule.minWagerUsd.toLocaleString()} wagered at ${rule.minOdd.toFixed(2)}x or more in the last ${rule.lookbackDays} days (you have $${wagered.toFixed(2)}).`;
  }
  return null;
}

export function joinAdminRain(user: UserRecord, now = Date.now()) {
  const round = current;
  if (!round) throw new Error('No Admin Rain is running right now.');
  const blocker = adminRainBlocker(user, round, now);
  if (blocker) throw new Error(blocker);
  round.participants.push({ userId: user.id, username: user.username, avatarUrl: user.avatarUrl, balanceUsdAtJoin: getUsdValue(user.balances), joinedAt: now, isBot: false });
  persist(round);
  broadcast();
  return { estimatedUsd: adminRainShare(round.wagerPotUsd ?? 0, round.participants.length), joiners: round.participants.length };
}

/** Ends the round. Pays every real joiner an equal share unless `cancel` is set. */
export function closeAdminRain(cancel = false, now = Date.now()): AdminRainRound | null {
  const round = current;
  if (!round || round.status !== 'LIVE') return null;
  if (round.endsAt > now) round.endsAt = now;
  const joiners = round.participants.filter((p) => !p.isBot && store.users[p.userId] && !store.users[p.userId].suspended);
  const share = cancel ? 0 : adminRainShare(round.wagerPotUsd ?? 0, joiners.length);
  if (share > 0) {
    const pct = Number((100 / joiners.length).toFixed(2));
    for (const p of joiners) {
      const user = store.users[p.userId];
      user.rainBalanceUsdt = roundCrypto('USDT', (user.rainBalanceUsdt || 0) + share);
      addWalletWagerRequirement(user, 'rain', share * 3);
      const tx = recordTransaction(user.id, 'airdrop', 'USDT', share, `${round.adminRain.title} ${round.roundId} -> Rain Wallet (equal 1/${joiners.length} share of $${(round.wagerPotUsd ?? 0).toFixed(2)} pot · 3x wager @ ≥1.2x)`, {
        walletType: 'rain',
        status: 'approved',
      });
      void upsertUserDb(user).catch((err) => console.error('[admin-rain] payout user failed:', err));
      void upsertTransactionDb(tx).catch((err) => console.error('[admin-rain] payout tx failed:', err));
      round.claims.push({ userId: user.id, username: user.username, avatarUrl: user.avatarUrl, balanceUsdAtClaim: getUsdValue(user.balances), usdAmount: share, cryptoAmount: share, currency: 'USDT', percent: pct, claimedAt: now });
      round.totalUsdDistributed += share;
      round.totalCryptoDistributed = roundCrypto('USDT', round.totalCryptoDistributed + share);
      notifyUserWalletUpdated(user.id);
    }
  }
  round.totalUsdDistributed = Number(round.totalUsdDistributed.toFixed(4));
  round.status = 'CLOSED';
  round.cancelled = cancel || undefined;
  current = null;
  history.unshift(round);
  history = history.slice(0, 30);
  persist(round);
  announce(
    cancel
      ? `${round.adminRain.title} was cancelled. Nothing was paid out.`
      : round.claims.length
        ? `${round.adminRain.title} paid $${share.toFixed(4)} each to ${round.claims.length} player${round.claims.length === 1 ? '' : 's'} ($${round.totalUsdDistributed.toFixed(2)} in total).`
        : `${round.adminRain.title} ended with no joiners. Nothing was paid out.`,
    { roundId: round.roundId, claims: round.claims, totalUsdDistributed: round.totalUsdDistributed, equalShareUsdt: share, cancelled: cancel },
    'rainbot_report',
  );
  broadcast();
  return round;
}

/** Called by the rain scheduler: ends the round on time. */
export function tickAdminRain(now = Date.now()): void {
  if (current && current.status === 'LIVE' && now >= current.endsAt) closeAdminRain(false, now);
}

type Mw = (req: any, res: Response, next: () => void) => void;

export function registerAdminRainRoutes(router: Router, deps: { requireAuth: Mw; requireAdmin: Mw; log: (admin: UserRecord, action: string, reason: string) => Promise<void> }): void {
  const fail = (res: Response, err: unknown) => res.status(400).json({ error: err instanceof Error ? err.message : 'Something went wrong.' });
  type Req = Request & { authUser?: UserRecord };

  router.get('/rain/admin', async (_req: Request, res: Response) => {
    await loadAdminRain();
    res.json({ ...adminRainState(), defaults: ADMIN_RAIN_DEFAULTS, limits: ADMIN_RAIN_LIMITS });
  });

  router.get('/rain/admin/eligibility', deps.requireAuth, async (req: Req, res: Response) => {
    await loadAdminRain();
    res.json({ blocker: current ? adminRainBlocker(req.authUser!, current) : 'No Admin Rain is running right now.' });
  });

  router.post('/rain/admin/join', deps.requireAuth, async (req: Req, res: Response) => {
    try {
      await loadAdminRain();
      res.json(joinAdminRain(req.authUser!));
    } catch (err) {
      fail(res, err);
    }
  });

  router.post('/admin/rain/admin/start', deps.requireAdmin, async (req: Req, res: Response) => {
    try {
      await loadAdminRain();
      const round = startAdminRain(req.body, req.authUser!);
      await deps.log(req.authUser!, 'START_ADMIN_RAIN', `${round.adminRain.title} · $${(round.wagerPotUsd ?? 0).toFixed(2)} pot · ${round.joinWindowMinutes} min`);
      res.json(adminRainState());
    } catch (err) {
      fail(res, err);
    }
  });

  router.post('/admin/rain/admin/end', deps.requireAdmin, async (req: Req, res: Response) => {
    try {
      await loadAdminRain();
      const cancel = (req.body as { cancel?: unknown } | undefined)?.cancel === true;
      const round = closeAdminRain(cancel);
      if (!round) throw new Error('No Admin Rain is running right now.');
      await deps.log(req.authUser!, cancel ? 'CANCEL_ADMIN_RAIN' : 'END_ADMIN_RAIN', `${round.roundId} · paid $${round.totalUsdDistributed.toFixed(2)} to ${round.claims.length}`);
      res.json(adminRainState());
    } catch (err) {
      fail(res, err);
    }
  });
}
