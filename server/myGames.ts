/**
 * A player's favorite games (stored in `player_favorites`) and recently played games (read from their bets).
 */
import type { Request, Response, Router } from 'express';
import type { BetRecord, UserRecord } from './types.ts';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';

const SQL = `CREATE TABLE IF NOT EXISTS "player_favorites" (
  "user_id" text NOT NULL,
  "game" text NOT NULL,
  "created_at_ms" bigint NOT NULL,
  PRIMARY KEY ("user_id", "game")
)`;

export const MAX_FAVORITES = 50;
export const RECENT_LIMIT = 12;
export const isGameId = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9_]{2,60}$/.test(v);

/** Distinct games from newest bets first. */
export function recentGames(bets: Pick<BetRecord, 'game' | 'createdAt'>[], limit = RECENT_LIMIT): string[] {
  const out: string[] = [];
  for (const b of [...bets].sort((a, c) => c.createdAt - a.createdAt)) {
    const g = String(b.game);
    if (!out.includes(g)) out.push(g);
    if (out.length >= limit) break;
  }
  return out;
}

const favorites = new Map<string, string[]>();
let ready: Promise<void> | null = null;
let poolFn: () => ReturnType<typeof createPool> | null = () => (isPostgresConfigured() ? createPool() : null);

export function useMyGamesMemoryOnly(): void {
  poolFn = () => null;
  favorites.clear();
  ready = Promise.resolve();
}

function ensureTable(): Promise<void> {
  ready ??= (async () => {
    const p = poolFn();
    if (p) await p.query(SQL);
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

async function loadFavorites(userId: string): Promise<string[]> {
  const cached = favorites.get(userId);
  if (cached) return cached;
  const p = poolFn();
  if (!p) return [];
  await ensureTable();
  const rows = (await p.query('SELECT game FROM player_favorites WHERE user_id = $1 ORDER BY created_at_ms DESC LIMIT $2', [userId, MAX_FAVORITES])).rows;
  const list = rows.map((r) => String(r.game));
  favorites.set(userId, list);
  if (favorites.size > 20_000) favorites.clear();
  return list;
}

export async function setFavorite(userId: string, game: string, on: boolean): Promise<string[]> {
  if (!isGameId(game)) throw new Error('Unknown game.');
  const list = [...(await loadFavorites(userId))];
  const has = list.includes(game);
  if (on && !has) {
    if (list.length >= MAX_FAVORITES) throw new Error(`You can keep up to ${MAX_FAVORITES} favorites.`);
    list.unshift(game);
  } else if (!on && has) {
    list.splice(list.indexOf(game), 1);
  }
  const p = poolFn();
  if (p) {
    await ensureTable();
    if (on) await p.query('INSERT INTO player_favorites (user_id, game, created_at_ms) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [userId, game, Date.now()]);
    else await p.query('DELETE FROM player_favorites WHERE user_id = $1 AND game = $2', [userId, game]);
  }
  favorites.set(userId, list);
  return list;
}

type AuthedRequest = Request & { authUser?: UserRecord };
type Mw = (req: AuthedRequest, res: Response, next: () => void) => unknown;

export function registerMyGamesRoutes(
  router: Router,
  deps: { requireAuth: Mw; betsFor: (userId: string) => Promise<BetRecord[]> }
): void {
  router.get('/me/games', deps.requireAuth as never, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    try {
      const [favs, bets] = await Promise.all([loadFavorites(user.id), deps.betsFor(user.id).catch(() => [] as BetRecord[])]);
      res.json({ favorites: favs, recent: recentGames(bets) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Could not load your games.' });
    }
  });

  router.post('/me/favorites', deps.requireAuth as never, async (req: AuthedRequest, res: Response) => {
    const { game, on } = (req.body || {}) as { game?: unknown; on?: unknown };
    try {
      res.json({ favorites: await setFavorite(req.authUser!.id, String(game ?? ''), on === true) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not save.' });
    }
  });
}
