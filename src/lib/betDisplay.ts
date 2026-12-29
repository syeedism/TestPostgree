import { ALL_KIT_LABELS } from './originalsSingleShot';
/**
 * Shared helpers for showing bets in chat, the live bets bar and the big-win ticker.
 * Pure (type-only imports) so the server and the client can both use it.
 */
import type { GameType, LegacyGameType } from '../types';

/** A win is "big" when it pays at least this much... */
export const BIG_WIN_MIN_PAYOUT_USD = 100;
/** ...or hits this multiplier with a payout of at least BIG_WIN_MULTIPLIER_MIN_PAYOUT_USD. */
export const BIG_WIN_MIN_MULTIPLIER = 100;
export const BIG_WIN_MULTIPLIER_MIN_PAYOUT_USD = 20;

/** Bet fields that display helpers need. A subset of BetRecord. */
export interface DisplayBet {
  id: string;
  game: string;
  multiplier: number;
  betUsd: number;
  payoutUsd: number;
  won: boolean;
}

/** Compact data stored on a chat message (meta.sharedBet) when a player shares a bet. */
export interface SharedBetMeta {
  betId: string;
  placedBy: string;
  game: string;
  multiplier: number;
  betUsd: number;
  payoutUsd: number;
  won: boolean;
  placedAt: number;
}

/** Includes retired games so historical bet records keep their names. */
const GAME_NAMES: Record<GameType | LegacyGameType, string> = {
  mines: 'Mines',
  dice: 'Dice',
  tower: 'Tower',
  blackjack: 'Blackjack',
  baccarat: 'Baccarat',
  limbo: 'Limbo',
  keno: 'Keno',
  crash: 'Crash',
  slide: 'Slide',
  color_game: 'Color Game',
  sands_of_amun: 'Sands of Amun',
  ludo: 'PvP Ludo',
  poker: 'PvP Poker',
  aurelia_keno: 'Aurelia Keno',
  aurelia_tower: 'Aurelia Tower',
  chrono_drop: 'ChronoDrop',
  coin_flip: 'Coin Flip',
  target_drop: 'Target Drop',
  originals_dice: 'Dice',
  originals_ox: 'Ox Originals',
  pc_casino: 'SUPERGINALS',
  pc_sports: 'Sportsbook',
  hd_sports: 'HourDrop Sportsbook',
  ...ALL_KIT_LABELS,
};

export function gameDisplayName(game: string): string {
  const known = (GAME_NAMES as Record<string, string>)[game];
  if (known) return known;
  return game
    .split('_')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/** "bet_1a2b3c4d5e6f78" -> "#1A2B3C4D". Short enough for a minimal card; the full id stays in a tooltip. */
export function shortBetId(id: string): string {
  const body = String(id).replace(/^bet_/i, '');
  return `#${body.slice(0, 8).toUpperCase()}`;
}

export function formatMultiplier(multiplier: number): string {
  const m = Number.isFinite(multiplier) ? multiplier : 0;
  return `${m >= 100 ? m.toFixed(0) : m.toFixed(2)}x`;
}

export function formatBetUsd(usd: number): string {
  const n = Number.isFinite(usd) ? usd : 0;
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function isBigWin(bet: DisplayBet): boolean {
  if (!bet.won) return false;
  if (bet.payoutUsd >= BIG_WIN_MIN_PAYOUT_USD) return true;
  return bet.multiplier >= BIG_WIN_MIN_MULTIPLIER && bet.payoutUsd >= BIG_WIN_MULTIPLIER_MIN_PAYOUT_USD;
}

export function isSharedBetMeta(value: unknown): value is SharedBetMeta {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['betId'] === 'string' &&
    typeof v['placedBy'] === 'string' &&
    typeof v['game'] === 'string' &&
    typeof v['multiplier'] === 'number' &&
    typeof v['payoutUsd'] === 'number' &&
    typeof v['won'] === 'boolean'
  );
}

/** Bets of at least this many USD appear in the High Roller tab. */
export const HIGH_ROLLER_MIN_BET_USD = 50;
/** Winning bets at or above this multiplier appear in the Lucky Win tab. */
export const LUCKY_WIN_MIN_MULTIPLIER = 50;

export function isHighRollerBet(bet: Pick<DisplayBet, 'betUsd'>): boolean {
  return bet.betUsd >= HIGH_ROLLER_MIN_BET_USD;
}

export function isLuckyWinBet(bet: Pick<DisplayBet, 'won' | 'multiplier'>): boolean {
  return bet.won && bet.multiplier >= LUCKY_WIN_MIN_MULTIPLIER;
}
