// Who is playing each game right now: distinct players with a bet in the last few minutes.
// Kept in memory only; it starts empty after a restart and fills as people play.
import type { Request, Response, Router } from 'express';

const WINDOW_MS = 15 * 60 * 1000;
const lastBet = new Map<string, Map<string, number>>();

export function noteGamePlayer(game: string, userId: string, at = Date.now()) {
  if (!game || !userId) return;
  let players = lastBet.get(game);
  if (!players) {
    players = new Map();
    lastBet.set(game, players);
  }
  players.set(userId, at);
}

export function gamePlayerCounts(now = Date.now()): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [game, players] of lastBet) {
    for (const [id, at] of players) if (now - at > WINDOW_MS) players.delete(id);
    if (players.size) out[game] = players.size;
    else lastBet.delete(game);
  }
  return out;
}

export function registerGamePlayerRoutes(router: Router) {
  // Public: counts only, no names.
  router.get('/games/players', (_req: Request, res: Response) => {
    res.set('Cache-Control', 'public, max-age=30');
    res.json({ windowMinutes: WINDOW_MS / 60000, players: gamePlayerCounts() });
  });
}
