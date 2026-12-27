/**
 * Challenges: the first players to hit a set multiplier on a named game, with at least a set bet,
 * win a prize. Rules only, no storage, so they can be tested on their own.
 *
 * - Only main-wallet bets count, and each player can win a challenge once.
 * - Admin accounts can't win.
 * - A challenge ends when all its prizes are won, its end time passes, or the admin cancels it.
 */

export interface ChallengeWinner {
  userId: string;
  username: string;
  betId: string;
  multiplier: number;
  betUsd: number;
  prizeUsd: number;
  at: number;
}

export type ChallengeStatus = 'active' | 'ended' | 'cancelled';

export interface Challenge {
  id: string;
  game: string;
  targetMultiplier: number;
  minBetUsd: number;
  prizeUsd: number;
  /** 0 = prize goes to the Main Wallet; above 0 = Bonus Wallet with this wager requirement. */
  wagerMult: number;
  maxWinners: number;
  startsAt: number;
  endsAt: number | null;
  status: ChallengeStatus;
  createdAt: number;
  createdBy: string;
  winners: ChallengeWinner[];
}

export const CHALLENGE_LIMITS = {
  minMultiplier: 1.01,
  maxMultiplier: 1_000_000,
  minBetUsd: 0.01,
  maxBetUsd: 100_000,
  minPrizeUsd: 0.01,
  maxPrizeUsd: 10_000,
  maxWinners: 100,
  maxWagerMult: 100,
  maxDays: 90,
} as const;

export interface NewChallengeInput {
  game?: unknown;
  targetMultiplier?: unknown;
  minBetUsd?: unknown;
  prizeUsd?: unknown;
  wagerMult?: unknown;
  maxWinners?: unknown;
  durationHours?: unknown;
}

const num = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN);
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Checks the admin's form. Throws a message the admin sees. */
export function parseNewChallenge(input: NewChallengeInput, knownGame: (id: string) => boolean): Omit<Challenge, 'id' | 'createdAt' | 'createdBy' | 'winners' | 'status' | 'startsAt'> & { durationMs: number | null } {
  const L = CHALLENGE_LIMITS;
  const game = typeof input.game === 'string' ? input.game.trim() : '';
  if (!game || !knownGame(game)) throw new Error('Choose a game.');
  const target = num(input.targetMultiplier);
  if (!Number.isFinite(target) || target < L.minMultiplier || target > L.maxMultiplier) throw new Error(`Target multiplier must be from ${L.minMultiplier}x to ${L.maxMultiplier.toLocaleString('en-US')}x.`);
  const minBet = num(input.minBetUsd);
  if (!Number.isFinite(minBet) || minBet < L.minBetUsd || minBet > L.maxBetUsd) throw new Error(`Minimum bet must be from $${L.minBetUsd} to $${L.maxBetUsd.toLocaleString('en-US')}.`);
  const prize = num(input.prizeUsd);
  if (!Number.isFinite(prize) || prize < L.minPrizeUsd || prize > L.maxPrizeUsd) throw new Error(`Prize must be from $${L.minPrizeUsd} to $${L.maxPrizeUsd.toLocaleString('en-US')}.`);
  const wager = input.wagerMult === undefined || input.wagerMult === '' ? 0 : num(input.wagerMult);
  if (!Number.isFinite(wager) || wager < 0 || wager > L.maxWagerMult) throw new Error(`Wager requirement must be from 0 to ${L.maxWagerMult}x.`);
  const winners = input.maxWinners === undefined || input.maxWinners === '' ? 1 : num(input.maxWinners);
  if (!Number.isInteger(winners) || winners < 1 || winners > L.maxWinners) throw new Error(`Number of prizes must be from 1 to ${L.maxWinners}.`);
  const hours = input.durationHours === undefined || input.durationHours === '' || input.durationHours === null ? null : num(input.durationHours);
  if (hours !== null && (!Number.isFinite(hours) || hours <= 0 || hours > L.maxDays * 24)) throw new Error(`Length must be up to ${L.maxDays} days, or left empty for no end time.`);
  return {
    game,
    targetMultiplier: round2(target),
    minBetUsd: round2(minBet),
    prizeUsd: round2(prize),
    wagerMult: round2(wager),
    maxWinners: winners,
    endsAt: null,
    durationMs: hours === null ? null : Math.round(hours * 3600_000),
  };
}

/** Marks a challenge ended once it is full or past its end time. Returns true when it changed. */
export function settleStatus(c: Challenge, now = Date.now()): boolean {
  if (c.status !== 'active') return false;
  if (c.winners.length >= c.maxWinners || (c.endsAt !== null && c.endsAt <= now)) {
    c.status = 'ended';
    return true;
  }
  return false;
}

export interface SettledBet {
  id: string;
  userId: string;
  username: string;
  game: string;
  multiplier: number;
  betUsd: number;
  won: boolean;
  walletType?: string;
  createdAt: number;
}

/** True when this bet wins a spot in this challenge (does not change anything). */
export function betQualifies(c: Challenge, bet: SettledBet, isAdmin: boolean, now = Date.now()): boolean {
  if (c.status !== 'active' || isAdmin) return false;
  if (now < c.startsAt || (c.endsAt !== null && now >= c.endsAt)) return false;
  if (bet.createdAt < c.startsAt) return false;
  if (c.winners.length >= c.maxWinners) return false;
  if (bet.game !== c.game) return false;
  if (bet.walletType && bet.walletType !== 'main') return false;
  if (!bet.won || !(bet.multiplier >= c.targetMultiplier)) return false;
  if (!(bet.betUsd + 1e-9 >= c.minBetUsd)) return false;
  if (c.winners.some((w) => w.userId === bet.userId)) return false;
  return true;
}

/** Adds the winner and closes the challenge when it is full. */
export function addWinner(c: Challenge, bet: SettledBet, now = Date.now()): ChallengeWinner {
  const w: ChallengeWinner = {
    userId: bet.userId,
    username: bet.username,
    betId: bet.id,
    multiplier: bet.multiplier,
    betUsd: round2(bet.betUsd),
    prizeUsd: c.prizeUsd,
    at: now,
  };
  c.winners.push(w);
  settleStatus(c, now);
  return w;
}

/** What players see: no user ids; hidden names for incognito winners. */
export function challengeForClient(c: Challenge, hideName: (userId: string) => boolean) {
  return {
    id: c.id,
    game: c.game,
    targetMultiplier: c.targetMultiplier,
    minBetUsd: c.minBetUsd,
    prizeUsd: c.prizeUsd,
    wagerMult: c.wagerMult,
    maxWinners: c.maxWinners,
    spotsLeft: Math.max(0, c.maxWinners - c.winners.length),
    startsAt: c.startsAt,
    endsAt: c.endsAt,
    status: c.status,
    winners: c.winners.map((w) => ({
      username: hideName(w.userId) ? 'Hidden' : w.username,
      betId: w.betId,
      multiplier: w.multiplier,
      betUsd: w.betUsd,
      prizeUsd: w.prizeUsd,
      at: w.at,
    })),
  };
}
