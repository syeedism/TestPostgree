/**
 * Ox Originals rounds that run over several requests (Mines, Tower, Blackjack, Hilo...). The stake has already left
 * the player's wallet when a round starts, so each round is kept in its own table (listed in tablesFilter so db:push
 * never drops it) as well as in memory, and a restart never loses a staked round.
 */
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import type { GameSessionRecord } from '../src/ox/server/types.ts';

const TABLE_SQL = `CREATE TABLE IF NOT EXISTS "ox_game_sessions" (
  "user_id" text NOT NULL,
  "game" text NOT NULL,
  "data" jsonb NOT NULL,
  "updated_at_ms" bigint NOT NULL,
  PRIMARY KEY ("user_id", "game")
)`;

const sessions = new Map<string, GameSessionRecord>();
let loading: Promise<void> | null = null;

const keyOf = (userId: string, game: string) => `${userId}:${game}`;

/** Reads the open rounds once after a restart. A failed read is tried again on the next request. */
export function loadOxSessions(): Promise<void> {
  loading ??= (async () => {
    const p = isPostgresConfigured() ? createPool() : null;
    if (!p) return;
    await p.query(TABLE_SQL);
    for (const r of (await p.query('SELECT data FROM ox_game_sessions')).rows) {
      const s = r.data as GameSessionRecord;
      if (s?.userId && s?.game && s.status === 'active') sessions.set(keyOf(s.userId, s.game), s);
    }
  })().catch((err) => {
    loading = null;
    console.error('[ox-originals] could not load open rounds:', err);
    throw err;
  });
  return loading;
}

export function getOxSession(userId: string, game: string): GameSessionRecord | null {
  const s = sessions.get(keyOf(userId, game));
  return s && s.status === 'active' ? s : null;
}

/** True while the player has an Ox round open. Seeds must not change then, or the round could be worked out. */
export function hasActiveOxSession(userId: string): boolean {
  for (const s of sessions.values()) if (s.userId === userId && s.status === 'active') return true;
  return false;
}

/** Keeps the round in memory at once and writes it to the database (a finished round is removed). */
export async function saveOxSession(session: GameSessionRecord): Promise<void> {
  const key = keyOf(session.userId, session.game);
  if (session.status === 'active') sessions.set(key, session);
  else sessions.delete(key);
  const p = isPostgresConfigured() ? createPool() : null;
  if (!p) return;
  if (session.status === 'active') {
    await p.query(
      `INSERT INTO ox_game_sessions (user_id, game, data, updated_at_ms) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, game) DO UPDATE SET data = EXCLUDED.data, updated_at_ms = EXCLUDED.updated_at_ms`,
      [session.userId, session.game, JSON.stringify(session), Date.now()]
    );
  } else {
    await p.query('DELETE FROM ox_game_sessions WHERE user_id = $1 AND game = $2', [session.userId, session.game]);
  }
}
