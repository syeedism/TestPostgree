/** Rules of the chat room games. Pure, so they can be unit-tested. All games are free to join. */
export type ChatGameKind = 'race' | 'chest' | 'wheel';

export const CHAT_GAMES: Record<ChatGameKind, { name: string; options: number }> = {
  race: { name: 'Rocket Race', options: 4 },
  chest: { name: 'Treasure Chests', options: 6 },
  wheel: { name: 'Lucky Wheel', options: 0 }, // no pick: joining is the entry
};

export const MAX_LIVE_CHAT_GAMES = 3;
export const MAX_PLAYERS_PER_IP = 3;

export interface ChatGameEntry {
  userId: string;
  username: string;
  option: number;
}

export interface ChatGamePlan {
  game: ChatGameKind;
  prizeUsd: number;
  wagerMultiplier: number;
  seconds: number;
}

export function validateChatGame(
  input: { game?: unknown; prize_usd?: unknown; wager_multiplier?: unknown; seconds?: unknown },
  maxPrizeUsd: number
): { ok: true; plan: ChatGamePlan } | { ok: false; error: string } {
  const game = String(input.game ?? '') as ChatGameKind;
  if (!Object.hasOwn(CHAT_GAMES, game)) return { ok: false, error: 'Pick a game: race, chest or wheel.' };
  const prizeUsd = Math.round(Number(input.prize_usd) * 100) / 100;
  if (!Number.isFinite(prizeUsd) || prizeUsd < 0.05 || prizeUsd > maxPrizeUsd) {
    return { ok: false, error: `Prize must be between $0.05 and $${maxPrizeUsd}.` };
  }
  const wager = Number(input.wager_multiplier ?? 0);
  if (!Number.isFinite(wager) || wager < 0 || wager > 100) return { ok: false, error: 'Wager must be 0 to 100.' };
  const seconds = Math.round(Number(input.seconds ?? 60));
  if (!Number.isFinite(seconds) || seconds < 20 || seconds > 600) {
    return { ok: false, error: 'Time must be 20 to 600 seconds.' };
  }
  return { ok: true, plan: { game, prizeUsd, wagerMultiplier: wager, seconds } };
}

/**
 * Draws the result. `randomInt(n)` must return 0..n-1 (crypto on the server).
 * Race and chests: the winning pick is drawn among picks somebody made, so a prize is never lost,
 * and everyone on it shares the prize. Wheel: one player wins all of it.
 */
export function drawChatGame(
  game: ChatGameKind,
  entries: ChatGameEntry[],
  prizeUsd: number,
  randomInt: (n: number) => number
): { winningOption: number; winners: ChatGameEntry[]; shareUsd: number } {
  if (!entries.length) return { winningOption: -1, winners: [], shareUsd: 0 };
  if (game === 'wheel') {
    const i = randomInt(entries.length);
    return { winningOption: i, winners: [entries[i]], shareUsd: prizeUsd };
  }
  const picked = [...new Set(entries.map((e) => e.option))].sort((a, b) => a - b);
  const winningOption = picked[randomInt(picked.length)];
  const winners = entries.filter((e) => e.option === winningOption);
  // Rounded down so the total never exceeds the posted prize.
  const shareUsd = Math.floor((prizeUsd / winners.length) * 10_000 + 1e-6) / 10_000;
  return { winningOption, winners, shareUsd };
}
