/**
 * API for the separate HourDrop Studio site (studio.hourdrop.online).
 *
 * The studio only draws the games. Every result, wallet move and fairness proof happens here, through the same
 * engine as the main site. The studio never sends a win amount.
 *
 * Off unless STUDIO_ORIGIN is set. A signed-in player gets a one-time code here and types it into the studio
 * (or opens a launch link). Either way the studio receives a random token that can only read the balance and
 * play the studio games, and stops working when the player logs out.
 */
import crypto from 'node:crypto';
import type { Request, Response, Router, RequestHandler } from 'express';
import type { UserRecord } from './types.ts';

export const STUDIO_GAME_IDS = ['iron-megaways', 'solar-hive', 'vault-breaker', 'forge-reactor', 'neon-drum', 'golden-keno'];
const TOKEN_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_TOKENS = 5000;
const CODE_TTL_MS = 5 * 60 * 1000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 15;

export interface StudioApiDeps {
  requireAuth: RequestHandler;
  resolveUser: (sessionToken: string) => Promise<UserRecord | null>;
  play: (user: UserRecord, gameId: string, betAmount: number, params: unknown) => Promise<Record<string, unknown>>;
  origin?: string;
  now?: () => number;
}

export function registerStudioRoutes(router: Router, deps: StudioApiDeps): void {
  const origin = (deps.origin ?? process.env.STUDIO_ORIGIN ?? '').trim().replace(/\/+$/, '');
  if (!origin) return;
  const now = deps.now ?? Date.now;
  const tokens = new Map<string, { sessionToken: string; expires: number }>();
  const playing = new Set<string>();
  const digest = (t: string) => crypto.createHash('sha256').update(t).digest('hex');

  const cors = (res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Vary', 'Origin');
    res.setHeader('Cache-Control', 'no-store');
  };

  const player = async (req: Request, res: Response): Promise<UserRecord | null> => {
    const raw = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const entry = raw ? tokens.get(digest(raw)) : undefined;
    const user = entry && entry.expires > now() ? await deps.resolveUser(entry.sessionToken) : null;
    if (!user) res.status(401).json({ error: 'Session ended. Open the studio from HourDrop again.' });
    return user;
  };

  const snapshot = (user: UserRecord) => ({
    username: user.username,
    balance: user.balances?.USDT ?? 0,
    currency: 'USDT',
    // Shown to the player only: the studio plays from the main wallet
    rain: { balance: user.rainBalanceUsdt ?? 0, wagerLeft: user.rainWagerRemainingUsd ?? 0 },
    bonus: { balance: user.bonusBalanceUsdt ?? 0, wagerLeft: user.bonusWagerRemainingUsd ?? 0 },
    fairness: {
      serverSeedHash: user.fairness.serverSeedHash,
      clientSeed: user.fairness.clientSeed,
      nonce: user.fairness.nonce,
    },
  });

  const issueToken = (sessionToken: string) => {
    for (const [key, entry] of tokens) {
      if (entry.expires <= now() || tokens.size >= MAX_TOKENS) tokens.delete(key);
    }
    const token = crypto.randomBytes(32).toString('base64url');
    tokens.set(digest(token), { sessionToken, expires: now() + TOKEN_TTL_MS });
    return token;
  };

  router.post('/studio/launch', deps.requireAuth, (req: Request & { sessionToken?: string }, res: Response) => {
    if (!req.sessionToken) {
      res.status(403).json({ error: 'Log in to open the studio.' });
      return;
    }
    // In the fragment, so it never reaches a server log
    res.json({ url: `${origin}/#hd=${issueToken(req.sessionToken)}` });
  });

  const codes = new Map<string, { sessionToken: string; expires: number }>();
  const attempts = new Map<string, { count: number; until: number }>();

  router.post('/studio/code', deps.requireAuth, (req: Request & { sessionToken?: string }, res: Response) => {
    if (!req.sessionToken) {
      res.status(403).json({ error: 'Log in to connect the studio.' });
      return;
    }
    // One live code per login
    for (const [key, entry] of codes) {
      if (entry.expires <= now() || entry.sessionToken === req.sessionToken || codes.size >= MAX_TOKENS) codes.delete(key);
    }
    const code = Array.from({ length: 8 }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join('');
    const expiresAt = now() + CODE_TTL_MS;
    codes.set(digest(code), { sessionToken: req.sessionToken, expires: expiresAt });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ code, expiresAt });
  });

  for (const path of ['/studio/session', '/studio/play', '/studio/connect']) {
    router.options(path, (_req, res) => {
      cors(res);
      res.status(204).end();
    });
  }

  router.post('/studio/connect', async (req, res) => {
    cors(res);
    try {
      const ip = String(req.ip ?? '');
      if (attempts.size >= MAX_TOKENS) attempts.clear();
      const seen = attempts.get(ip);
      const current = seen && seen.until > now() ? seen : { count: 0, until: now() + ATTEMPT_WINDOW_MS };
      if (current.count >= MAX_ATTEMPTS) {
        res.status(429).json({ error: 'Too many attempts. Wait a few minutes and try again.' });
        return;
      }
      attempts.set(ip, { count: current.count + 1, until: current.until });
      const code = String((req.body as { code?: unknown })?.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const key = digest(code);
      const entry = codes.get(key);
      codes.delete(key); // single use
      if (!entry || entry.expires <= now() || !(await deps.resolveUser(entry.sessionToken))) {
        res.status(401).json({ error: 'That code is wrong or has expired. Get a new one on HourDrop.' });
        return;
      }
      res.json({ token: issueToken(entry.sessionToken) });
    } catch {
      res.status(503).json({ error: 'HourDrop is busy. Please try again.' });
    }
  });

  router.get('/studio/session', async (req, res) => {
    cors(res);
    try {
      const user = await player(req, res);
      if (user) res.json(snapshot(user));
    } catch {
      res.status(503).json({ error: 'HourDrop is busy. Please try again.' });
    }
  });

  router.post('/studio/play', async (req, res) => {
    cors(res);
    try {
      const user = await player(req, res);
      if (!user) return;
      const { gameId, betAmount, params } = (req.body ?? {}) as Record<string, unknown>;
      if (!STUDIO_GAME_IDS.includes(String(gameId))) {
        res.status(400).json({ error: 'Unknown studio game.' });
        return;
      }
      if (playing.has(user.id)) {
        res.status(429).json({ error: 'Finish the current round first.' });
        return;
      }
      playing.add(user.id);
      try {
        // Main wallet only. Bet limits, suspension, maintenance and house edge are enforced by the engine.
        const result = await deps.play(user, String(gameId), Number(betAmount), params);
        res.json({ ...result, ...snapshot(user) });
      } finally {
        playing.delete(user.id);
      }
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Bet failed.' });
    }
  });
}
