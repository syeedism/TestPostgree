/**
 * Hourglass Vault — Hold & Win slot (5 reels x 3 rows, 10 paylines).
 *
 * Pure game math (no wallet / DB / network). One provably-fair random stream resolves the whole round;
 * the client only replays the returned steps.
 *
 *  - Base spin: 10 paylines, 3/4/5 of a kind from the left. The hourglass wild (reels 2-4) substitutes
 *    for every symbol except coins.
 *  - 6+ gold coins anywhere starts HOLD & WIN: coins lock, you get 3 respins, every new coin resets the
 *    respins to 3. Each coin pays its cash value; jackpot coins pay MINI / MINOR / MAJOR.
 *    Fill all 15 cells to win the GRAND.
 *  - The round is capped at HW_MAX_WIN_X times the bet.
 */
import {
  HW_COLS, HW_ROWS, HW_CELLS, HW_WILD, HW_COIN_BASE, HW_JP_BASE, HW_SYMBOLS, HW_JACKPOTS, HW_GRAND_X,
  HW_PAYLINES, HW_TRIGGER_COINS, HW_START_RESPINS, HW_MAX_WIN_X,
} from '../src/lib/holdWinConfig.ts';

export type Rng = () => number;

/** Tunables (probabilities are per cell). */
export const BASE_COIN_P = 0.13;
export const RESPIN_COIN_P = 0.078;
export const WILD_WEIGHT = 3;
export const COIN_VALUES = [1, 2, 3, 5, 6, 10, 15, 20, 30, 40, 75];
export const COIN_VALUE_WEIGHTS = [300, 240, 160, 110, 80, 50, 30, 18, 10, 6, 2];
/** Weights of jackpot coins MINI/MINOR/MAJOR relative to the cash-value weights above. */
export const JP_WEIGHTS = [4, 1.5, 0.35];

export const RAW_RTP = 0.95;

function pickWeighted(rng: Rng, weights: number[]): number {
  let total = 0;
  for (const w of weights) total += w;
  let r = rng() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r < 0) return i;
  }
  return weights.length - 1;
}

const COIN_TABLE_WEIGHTS = [...COIN_VALUE_WEIGHTS, ...JP_WEIGHTS];

export function drawCoin(rng: Rng): number {
  const i = pickWeighted(rng, COIN_TABLE_WEIGHTS);
  return i < COIN_VALUES.length ? HW_COIN_BASE + COIN_VALUES[i] : HW_JP_BASE + (i - COIN_VALUES.length + 1);
}

export const isCoin = (c: number) => c >= HW_COIN_BASE;
export function coinX(c: number): number {
  if (c >= HW_JP_BASE) return HW_JACKPOTS[c - HW_JP_BASE - 1].x;
  return c - HW_COIN_BASE;
}

const symW = HW_SYMBOLS.map((s) => s.weight);

function drawSymbol(rng: Rng, col: number): number {
  const wild = col >= 1 && col <= 3 ? WILD_WEIGHT : 0;
  const total = symW.reduce((a, b) => a + b, 0) + wild;
  let r = rng() * total;
  for (let i = 0; i < symW.length; i++) {
    r -= symW[i];
    if (r < 0) return i;
  }
  return HW_WILD;
}

/** Grid is row-major: index = row * HW_COLS + col. */
export function newGrid(rng: Rng): number[] {
  const g: number[] = [];
  for (let i = 0; i < HW_CELLS; i++) {
    const col = i % HW_COLS;
    g.push(rng() < BASE_COIN_P ? drawCoin(rng) : drawSymbol(rng, col));
  }
  return g;
}

export interface LineWin { line: number; symbol: number; count: number; x: number; cells: number[] }

export function lineWins(grid: number[]): LineWin[] {
  const wins: LineWin[] = [];
  HW_PAYLINES.forEach((rows, line) => {
    const cells = rows.map((r, c) => r * HW_COLS + c);
    const syms = cells.map((i) => grid[i]);
    if (isCoin(syms[0])) return;
    let base = -1;
    let count = 0;
    for (const s of syms) {
      if (isCoin(s)) break;
      if (s === HW_WILD) { count++; continue; }
      if (base === -1) base = s;
      else if (s !== base) break;
      count++;
    }
    if (count < 3) return;
    const sym = base === -1 ? 0 : base; // all wilds pay as the crown
    const pay = HW_SYMBOLS[sym].pays[count - 3];
    wins.push({ line, symbol: sym, count, x: pay / HW_PAYLINES.length, cells: cells.slice(0, count) });
  });
  return wins;
}

export interface Respin { landed: { idx: number; code: number }[]; left: number }
export interface Feature {
  start: { idx: number; code: number }[];
  respins: Respin[];
  filled: number;
  grand: boolean;
  total: number; // x of bet (before the round cap)
}

export function playFeature(rng: Rng, grid: number[]): Feature {
  const locked: number[] = grid.map((c) => (isCoin(c) ? c : 0));
  const start = locked.map((c, idx) => ({ idx, code: c })).filter((o) => o.code);
  const respins: Respin[] = [];
  let left = HW_START_RESPINS;
  let guard = 0;
  while (left > 0 && guard++ < 60) {
    left--;
    const landed: { idx: number; code: number }[] = [];
    for (let i = 0; i < HW_CELLS; i++) {
      if (locked[i]) continue;
      if (rng() < RESPIN_COIN_P) {
        const code = drawCoin(rng);
        locked[i] = code;
        landed.push({ idx: i, code });
      }
    }
    if (landed.length) left = HW_START_RESPINS;
    respins.push({ landed, left });
    if (locked.every(Boolean)) break;
  }
  const filled = locked.filter(Boolean).length;
  const grand = filled === HW_CELLS;
  let total = 0;
  for (const c of locked) if (c) total += coinX(c);
  if (grand) total += HW_GRAND_X;
  return { start, respins, filled, grand, total };
}

export interface HoldWinRound {
  grid: number[];
  wins: LineWin[];
  lineX: number;
  feature: Feature | null;
  total: number;
  capped: boolean;
}

export function playHoldWinRound(rng: Rng): HoldWinRound {
  const grid = newGrid(rng);
  const wins = lineWins(grid);
  const lineX = wins.reduce((a, w) => a + w.x, 0);
  const coins = grid.filter(isCoin).length;
  const feature = coins >= HW_TRIGGER_COINS ? playFeature(rng, grid) : null;
  let total = lineX + (feature ? feature.total : 0);
  const capped = total > HW_MAX_WIN_X;
  if (capped) total = HW_MAX_WIN_X;
  return { grid, wins, lineX, feature, total, capped };
}

export { HW_COLS, HW_ROWS, HW_CELLS, HW_MAX_WIN_X };
