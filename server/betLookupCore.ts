// Bet ID lookup: anyone can paste a bet ID and see that bet with its fairness proof.
// Pure helpers so the rules can be tested without the server or the database.

export type BetLookupQuery =
  | { kind: 'full'; id: string }
  | { kind: 'short'; prefix: string };

/** Bet ids are `bet_` + 14 lowercase hex characters; players mostly see the short form `#1A2B3C4D`. */
const BET_BODY_LEN = 14;

/**
 * Reads what a player pasted: a full id (`bet_1a2b3c4d5e6f78`), its 14-character body, or the short
 * `#1A2B3C4D` shown in live bets and chat (8 to 13 hex characters). Returns null for anything else.
 */
export function parseBetLookupInput(raw: unknown): BetLookupQuery | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim().replace(/^#/, '').trim();
  if (!text || text.length > 80) return null;
  const body = text.replace(/^bet_/i, '');
  if (/^[0-9a-f]+$/i.test(body)) {
    if (body.length === BET_BODY_LEN) return { kind: 'full', id: `bet_${body.toLowerCase()}` };
    if (body.length >= 8 && body.length < BET_BODY_LEN) return { kind: 'short', prefix: body.toLowerCase() };
    return null;
  }
  // Other games may use their own id format; allow an exact match on a plain id.
  if (/^[A-Za-z0-9_-]{6,80}$/.test(text)) return { kind: 'full', id: text };
  return null;
}

/**
 * The id range that holds every bet starting with `prefix`. Every bet id has the same length and uses
 * only 0-9 and a-f, so a range on the primary key finds them with its index.
 */
export function rangeForPrefix(prefix: string): { lo: string; hi: string } {
  const p = prefix.toLowerCase().slice(0, BET_BODY_LEN);
  return { lo: `bet_${p.padEnd(BET_BODY_LEN, '0')}`, hi: `bet_${p.padEnd(BET_BODY_LEN, 'f')}` };
}

export function matchesQuery(id: string, query: BetLookupQuery): boolean {
  return query.kind === 'full' ? id === query.id : id.toLowerCase().startsWith(`bet_${query.prefix}`);
}

export interface LookupSourceBet {
  id: string;
  userId: string;
  username: string;
  game: string;
  currency: string;
  betAmount: number;
  betUsd: number;
  multiplier: number;
  payoutAmount: number;
  payoutUsd: number;
  won: boolean;
  summary: string;
  serverSeedHash: string;
  serverSeedRevealed?: string;
  clientSeed: string;
  nonce: number;
  gameData: Record<string, unknown>;
  createdAt: number;
}

/** What the lookup shows. No user id, avatar or wallet details, and the server seed only once it is revealed. */
export interface PublicBetView {
  id: string;
  game: string;
  placedBy: string;
  hiddenPlayer: boolean;
  currency: string;
  betAmount: number;
  betUsd: number;
  multiplier: number;
  payoutAmount: number;
  payoutUsd: number;
  won: boolean;
  summary: string;
  placedAt: number;
  serverSeedHash: string;
  serverSeedRevealed: string | null;
  clientSeed: string;
  nonce: number;
  gameData: { houseEdge?: number; minesCount?: number };
}

export const HIDDEN_PLAYER_NAME = 'Hidden';

export function publicBetView(bet: LookupSourceBet, opts: { hidePlayer: boolean }): PublicBetView {
  const gameData: PublicBetView['gameData'] = {};
  const edge = bet.gameData?.['houseEdge'];
  if (typeof edge === 'number' && Number.isFinite(edge)) gameData.houseEdge = edge;
  const mines = bet.gameData?.['minesCount'] ?? bet.gameData?.['mines'];
  if (typeof mines === 'number' && Number.isFinite(mines)) gameData.minesCount = mines;
  const revealed = typeof bet.serverSeedRevealed === 'string' && bet.serverSeedRevealed.trim() ? bet.serverSeedRevealed : null;
  return {
    id: bet.id,
    game: bet.game,
    placedBy: opts.hidePlayer ? HIDDEN_PLAYER_NAME : bet.username,
    hiddenPlayer: opts.hidePlayer,
    currency: bet.currency,
    betAmount: bet.betAmount,
    betUsd: bet.betUsd,
    multiplier: bet.multiplier,
    payoutAmount: bet.payoutAmount,
    payoutUsd: bet.payoutUsd,
    won: bet.won,
    summary: bet.summary,
    placedAt: bet.createdAt,
    serverSeedHash: bet.serverSeedHash,
    serverSeedRevealed: revealed,
    clientSeed: bet.clientSeed,
    nonce: bet.nonce,
    gameData,
  };
}

/** Joins bets found in memory and in the database, newest first, one per id. */
export function uniqueMatches<T extends { id: string; createdAt: number }>(lists: (T[] | null | undefined)[], query: BetLookupQuery): T[] {
  const byId = new Map<string, T>();
  for (const list of lists) {
    for (const b of list || []) {
      if (matchesQuery(b.id, query) && !byId.has(b.id)) byId.set(b.id, b);
    }
  }
  return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt);
}
