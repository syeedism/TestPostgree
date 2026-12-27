/**
 * Player-vs-player chat duels: a player puts up a stake from their Main Wallet, picks a game and either
 * challenges one named player or leaves it open to anyone. The first to accept puts up the same stake,
 * the server draws the result, and the winner takes both stakes. Ties give both stakes back.
 * The site keeps no fee. Rules only, so they can be tested on their own.
 */

export type DuelGame = 'coin' | 'dice' | 'rps' | 'highcard';

/** In menu order. `picks` are the choices a player makes, if any. */
export const DUEL_GAMES: { id: DuelGame; name: string; picks: string[]; text: string }[] = [
  { id: 'coin', name: 'Coin Flip', picks: ['Heads', 'Tails'], text: 'Pick a side. The other player gets the other side.' },
  { id: 'dice', name: 'Dice Duel', picks: [], text: 'Both roll 1 to 100. Higher roll wins.' },
  { id: 'rps', name: 'Rock Paper Scissors', picks: ['Rock', 'Paper', 'Scissors'], text: 'Both pick in secret. Rock beats scissors, scissors beat paper, paper beats rock.' },
  { id: 'highcard', name: 'High Card', picks: [], text: 'Both draw a card. Higher card wins, ace high.' },
];
export const duelGame = (id: unknown) => DUEL_GAMES.find((g) => g.id === id) || null;

export const DUEL_LIMITS = { minStakeUsd: 0.1, maxStakeUsd: 100, openSeconds: 120, maxOpenPerPlayer: 2 } as const;

export type DuelStatus = 'open' | 'done' | 'cancelled' | 'expired';

export interface DuelResult {
  winner: 'creator' | 'opponent' | 'tie';
  creatorShows: string;
  opponentShows: string;
}

export interface Duel {
  id: string;
  messageId: string;
  game: DuelGame;
  stakeUsd: number;
  creatorId: string;
  creatorName: string;
  /** Index into the game's picks; -1 when the game has none. Secret for rps until the result. */
  creatorPick: number;
  /** Set when the creator challenged one player. */
  targetId: string | null;
  targetName: string | null;
  opponentId: string | null;
  opponentName: string | null;
  opponentPick: number;
  status: DuelStatus;
  result: DuelResult | null;
  createdAt: number;
  expiresAt: number;
  settledAt: number | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Checks a new duel's stake and pick. Throws a player-facing message. */
export function parseNewDuel(input: { game?: unknown; stakeUsd?: unknown; pick?: unknown }): { game: DuelGame; stakeUsd: number; pick: number } {
  const g = duelGame(input.game);
  if (!g) throw new Error('Choose a game.');
  const stake = round2(Number(input.stakeUsd));
  if (!Number.isFinite(stake) || stake < DUEL_LIMITS.minStakeUsd || stake > DUEL_LIMITS.maxStakeUsd) {
    throw new Error(`Stake must be from $${DUEL_LIMITS.minStakeUsd.toFixed(2)} to $${DUEL_LIMITS.maxStakeUsd.toFixed(2)}.`);
  }
  return { game: g.id, stakeUsd: stake, pick: parsePick(g.id, input.pick) };
}

export function parsePick(game: DuelGame, raw: unknown): number {
  const g = duelGame(game)!;
  if (g.picks.length === 0) return -1;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0 || n >= g.picks.length) throw new Error(`Pick ${g.picks.join(' or ')}.`);
  return n;
}

const CARDS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const SUITS = ['♠', '♥', '♦', '♣'];

/** Draws the result. `randomInt(n)` returns 0..n-1 (crypto on the server). */
export function resolveDuel(game: DuelGame, creatorPick: number, opponentPick: number, randomInt: (n: number) => number): DuelResult {
  if (game === 'coin') {
    const side = randomInt(2);
    const names = ['Heads', 'Tails'];
    return {
      winner: side === creatorPick ? 'creator' : 'opponent',
      creatorShows: `${names[creatorPick]} (coin: ${names[side]})`,
      opponentShows: names[1 - creatorPick],
    };
  }
  if (game === 'dice') {
    const a = randomInt(100) + 1;
    const b = randomInt(100) + 1;
    return { winner: a > b ? 'creator' : b > a ? 'opponent' : 'tie', creatorShows: `rolled ${a}`, opponentShows: `rolled ${b}` };
  }
  if (game === 'highcard') {
    const deck = CARDS.length * SUITS.length;
    const a = randomInt(deck);
    let b = randomInt(deck - 1);
    if (b >= a) b += 1; // two different cards from one deck
    const rank = (c: number) => Math.floor(c / SUITS.length);
    const show = (c: number) => `${CARDS[rank(c)]}${SUITS[c % SUITS.length]}`;
    return {
      winner: rank(a) > rank(b) ? 'creator' : rank(b) > rank(a) ? 'opponent' : 'tie',
      creatorShows: `drew ${show(a)}`,
      opponentShows: `drew ${show(b)}`,
    };
  }
  // rps: 0 rock, 1 paper, 2 scissors
  const names = ['Rock', 'Paper', 'Scissors'];
  const diff = (creatorPick - opponentPick + 3) % 3;
  return {
    winner: diff === 0 ? 'tie' : diff === 1 ? 'creator' : 'opponent',
    creatorShows: names[creatorPick],
    opponentShows: names[opponentPick],
  };
}

/** Why `userId` can't accept this duel now, or null. */
export function acceptBlockReason(d: Duel, userId: string, now = Date.now()): string | null {
  if (d.status !== 'open' || now >= d.expiresAt) return 'This duel is no longer open.';
  if (d.creatorId === userId) return "You can't accept your own duel.";
  if (d.targetId && d.targetId !== userId) return `This duel is a challenge for @${d.targetName}.`;
  return null;
}

/** What everyone sees. The creator's secret Rock Paper Scissors pick stays hidden until the result. */
export function duelForClient(d: Duel) {
  const g = duelGame(d.game)!;
  const hidePick = d.game === 'rps' && d.status === 'open';
  return {
    id: d.id,
    messageId: d.messageId,
    game: d.game,
    gameName: g.name,
    stakeUsd: d.stakeUsd,
    potUsd: round2(d.stakeUsd * 2),
    creatorId: d.creatorId,
    creatorName: d.creatorName,
    creatorPick: hidePick || d.creatorPick < 0 ? null : g.picks[d.creatorPick],
    targetName: d.targetName,
    opponentName: d.opponentName,
    status: d.status,
    result: d.result,
    expiresAt: d.expiresAt,
  };
}
