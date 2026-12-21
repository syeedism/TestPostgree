/** Pure helpers for multi-table poker tournaments (seating, balancing, blinds, places). No I/O. */

export const MTT_TABLE_SIZE = 6;
export const MTT_MAX_PLAYERS = 60;
export const MTT_MIN_PLAYERS = 2;

/** Small-blind multipliers per level; after the list ends the blinds keep doubling. */
const BLIND_LADDER = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128];

export function mttBaseSmallBlind(startingStack: number): number {
  return Math.max(5, Math.round(startingStack / 120 / 5) * 5 || 5);
}

export function mttBlindsForLevel(level: number, startingStack: number): { sb: number; bb: number } {
  const base = mttBaseSmallBlind(startingStack);
  const lvl = Math.max(1, Math.floor(level));
  const mult = lvl <= BLIND_LADDER.length ? BLIND_LADDER[lvl - 1] : BLIND_LADDER[BLIND_LADDER.length - 1] * Math.pow(2, lvl - BLIND_LADDER.length);
  const sb = Math.round(base * mult);
  return { sb, bb: sb * 2 };
}

export function mttLevelAt(startedAtMs: number, intervalMinutes: number, nowMs: number): number {
  if (!startedAtMs || intervalMinutes <= 0 || nowMs < startedAtMs) return 1;
  return 1 + Math.floor((nowMs - startedAtMs) / (intervalMinutes * 60_000));
}

/** Shuffle (Fisher-Yates with injected rand) and deal players across the fewest 6-max tables, evenly. */
export function planInitialSeating<T>(players: T[], tableSize: number, rand: () => number): T[][] {
  const n = players.length;
  if (n === 0) return [];
  const tables = Math.max(1, Math.ceil(n / tableSize));
  const pool = [...players];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const out: T[][] = Array.from({ length: tables }, () => []);
  pool.forEach((p, i) => out[i % tables].push(p));
  return out;
}

export interface MttRebalancePlan {
  /** Current table is emptied and closed; `moves` has one destination table id per player. */
  breakCurrent: boolean;
  /** Destination table ids for players leaving the current table (one entry per moved player). */
  moves: string[];
}

/**
 * Decide what to do with the table that just finished a hand.
 * counts: players still alive at every table (including the current one).
 */
export function planRebalance(counts: Record<string, number>, currentId: string, tableSize: number): MttRebalancePlan {
  const ids = Object.keys(counts);
  const cur = counts[currentId] ?? 0;
  const alive = ids.reduce((a, id) => a + counts[id], 0);
  const neededTables = Math.max(1, Math.ceil(alive / tableSize));
  const others = ids.filter((id) => id !== currentId);
  if (others.length === 0) return { breakCurrent: false, moves: [] };

  const free: Record<string, number> = {};
  for (const id of others) free[id] = tableSize - counts[id];

  const smallestOther = Math.min(...others.map((id) => counts[id]));
  const currentIsSmallest = cur < smallestOther || (cur === smallestOther && currentId < others.filter((id) => counts[id] === smallestOther).sort()[0]);

  // A table with a single player left must always be folded into another table.
  if (cur <= 1 || (ids.length > neededTables && currentIsSmallest)) {
    const moves: string[] = [];
    for (let i = 0; i < cur; i++) {
      // the table with the most free seats (fewest players) gets the next player
      const best = others.filter((id) => free[id] > 0).sort((a, b) => free[b] - free[a] || (a < b ? -1 : 1))[0];
      if (!best) break;
      moves.push(best);
      free[best] -= 1;
    }
    if (moves.length === cur) return { breakCurrent: true, moves };
  }

  // Even out: move one player to the emptiest other table when the gap is 2 or more.
  const target = others.filter((id) => free[id] > 0).sort((a, b) => counts[a] - counts[b] || (a < b ? -1 : 1))[0];
  if (target && cur - counts[target] >= 2) return { breakCurrent: false, moves: [target] };
  return { breakCurrent: false, moves: [] };
}

/**
 * Finishing places for players busted in the same hand. Larger contribution to the pot (a bigger stack
 * at the start of the hand) finishes ahead. Returns places in the same order as `busted`.
 */
export function assignBustPlaces(busted: { id: string; contribution: number }[], aliveBefore: number): Record<string, number> {
  const order = [...busted].sort((a, b) => a.contribution - b.contribution || (a.id < b.id ? -1 : 1));
  const out: Record<string, number> = {};
  let place = aliveBefore;
  for (const b of order) {
    out[b.id] = place;
    place -= 1;
  }
  return out;
}
