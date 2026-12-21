/**
 * Hexforge — honeycomb ways slot (19 hex tiles, columns 3-4-5-4-3, 720 ways).
 *
 * Pure game math (no wallet / DB / network). One provably-fair random stream resolves the whole round;
 * the client only replays the returned steps.
 *
 *  - Ways to win: matching symbols on neighbouring columns from the left (3+ columns). The Forge wild
 *    (columns 2-4) substitutes for every symbol except the scatter.
 *  - FORGE ROTATION: after the spin the Forge can rotate the 6-tile inner ring or the 12-tile outer ring
 *    to the alignment that pays best. Every rotation pays again, at a growing multiplier.
 *  - 3+ scatters start FREE SPINS. Every spin there rotates at least once and the multiplier keeps
 *    growing with every rotation of the whole feature.
 *  - The round is capped at HF_MAX_WIN_X times the bet.
 */
import {
  HF_CELLS, HF_COLS, HF_COL_SIZES, HF_COL_START, HF_CELL_COL, HF_RINGS, HF_SYMBOLS, HF_WILD, HF_SCATTER,
  HF_FS_SPINS, HF_SCATTER_PAY, HF_MAX_WIN_X, HF_PAY_SCALE,
} from '../src/lib/hexforgeConfig.ts';

export type Rng = () => number;

/** Tunables. */
export const WILD_WEIGHT = 2.0; // on columns 2-4
export const SCATTER_WEIGHT = 1.8;
/** Chance weights for 0,1,2,3 rotations per base spin / free spin. */
export const BASE_ROTOR_WEIGHTS = [100, 14, 5, 1.5];
export const FREE_ROTOR_WEIGHTS = [0, 55, 33, 12];
/** Multiplier of the n-th rotation inside one base spin (free spins use a running multiplier instead). */
export const BASE_PHASE_MULT = [1, 2, 3];
export const FREE_MULT_START = 1;
export const FREE_MULT_STEP = 2;
export const FREE_MULT_CAP = 60;
/** Applied to every base-spin win; tuned so that RAW_RTP lands where the resolver expects. */
export const PAY_SCALE = HF_PAY_SCALE;
export const RAW_RTP = 0.939;

const symW = HF_SYMBOLS.map((s) => s.weight);
const COL_CELLS: number[][] = HF_COL_SIZES.map((size, c) => Array.from({ length: size }, (_, i) => HF_COL_START[c] + i));

function pickWeighted(rng: Rng, weights: readonly number[]): number {
  let total = 0;
  for (const w of weights) total += w;
  let r = rng() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r < 0) return i;
  }
  return weights.length - 1;
}

const SYM_TOTAL = symW.reduce((a, b) => a + b, 0);

function drawCell(rng: Rng, col: number): number {
  const wild = col >= 1 && col <= 3 ? WILD_WEIGHT : 0;
  let r = rng() * (SYM_TOTAL + wild + SCATTER_WEIGHT);
  if (r < SYM_TOTAL) {
    for (let i = 0; i < symW.length; i++) {
      r -= symW[i];
      if (r < 0) return i;
    }
    return symW.length - 1;
  }
  r -= SYM_TOTAL;
  return r < wild ? HF_WILD : HF_SCATTER;
}

export function newGrid(rng: Rng): number[] {
  const g: number[] = [];
  for (let i = 0; i < HF_CELLS; i++) g.push(drawCell(rng, HF_CELL_COL[i]));
  return g;
}

export interface WayWin {
  symbol: number;
  /** Number of columns in the chain (3..5). */
  len: number;
  ways: number;
  /** x of bet (before any multiplier). */
  x: number;
  cells: number[];
}

export function evalWays(grid: number[]): WayWin[] {
  const wins: WayWin[] = [];
  for (let s = 0; s < HF_SYMBOLS.length; s++) {
    let len = 0;
    let ways = 1;
    const cells: number[] = [];
    for (let c = 0; c < HF_COLS; c++) {
      let n = 0;
      for (const idx of COL_CELLS[c]) {
        const g = grid[idx];
        if (g === s || g === HF_WILD) {
          n++;
          cells.push(idx);
        }
      }
      if (n === 0) break;
      ways *= n;
      len++;
    }
    if (len < 3) continue;
    const usedCells = cells; // only the cells of the chain
    wins.push({ symbol: s, len, ways, x: HF_SYMBOLS[s].pays[len - 3] * ways * PAY_SCALE, cells: usedCells });
  }
  return wins;
}

const sumX = (w: WayWin[]) => w.reduce((a, x) => a + x.x, 0);

export function countScatters(grid: number[]): number {
  let n = 0;
  for (const g of grid) if (g === HF_SCATTER) n++;
  return n;
}

export function scatterPayX(n: number): number {
  if (n < 3) return 0;
  return HF_SCATTER_PAY[Math.min(2, n - 3)];
}

/** Rotate ring tiles by `shift` places (positive = along the ring order, negative = against it). */
export function rotateRing(grid: number[], ring: 1 | 2, shift: number): number[] {
  const cells = HF_RINGS[ring];
  const n = cells.length;
  const out = grid.slice();
  for (let i = 0; i < n; i++) out[cells[(((i + shift) % n) + n) % n]] = grid[cells[i]];
  return out;
}

export interface Phase {
  ring: 1 | 2;
  shift: number;
  grid: number[];
  wins: WayWin[];
  /** x of bet for this rotation, before the multiplier. */
  x: number;
  mult: number;
}

/** Every distinct non-identity rotation, as [ring, shift] (shift is the shortest way round). */
const CANDIDATES: Array<[1 | 2, number]> = [];
for (const ring of [1, 2] as const) {
  const n = HF_RINGS[ring].length;
  for (let s = 1; s < n; s++) CANDIDATES.push([ring, s <= n / 2 ? s : s - n]);
}

function bestRotation(rng: Rng, grid: number[]): { ring: 1 | 2; shift: number; grid: number[]; wins: WayWin[]; x: number } {
  let best = -1;
  let pool: Array<{ ring: 1 | 2; shift: number; grid: number[]; wins: WayWin[]; x: number }> = [];
  for (const [ring, shift] of CANDIDATES) {
    const g = rotateRing(grid, ring, shift);
    const wins = evalWays(g);
    const x = sumX(wins);
    if (x > best + 1e-9) {
      best = x;
      pool = [{ ring, shift, grid: g, wins, x }];
    } else if (Math.abs(x - best) <= 1e-9) pool.push({ ring, shift, grid: g, wins, x });
  }
  return pool[Math.floor(rng() * pool.length)];
}

export interface SpinRec {
  free: boolean;
  grid: number[];
  wins: WayWin[];
  /** x of bet from the first alignment, before the multiplier. */
  x: number;
  /** Multiplier applied to that first alignment (1 in the base game, running in free spins). */
  mult: number;
  phases: Phase[];
  scatters: number;
  scatterX: number;
  /** Total x of bet this spin paid (multipliers included, before the round cap). */
  total: number;
}

export interface HexforgeRound {
  spins: SpinRec[];
  triggered: number; // scatter count that started the feature (0 = none)
  freeSpins: number;
  total: number;
  capped: boolean;
  biggestSpin: number;
}

function playSpin(rng: Rng, free: boolean, runningMult: { v: number }): SpinRec {
  const grid = newGrid(rng);
  const scatters = countScatters(grid);
  const scatterX = free ? 0 : scatterPayX(scatters);
  const wins = evalWays(grid);
  const x = sumX(wins);
  const charges = pickWeighted(rng, free ? FREE_ROTOR_WEIGHTS : BASE_ROTOR_WEIGHTS);
  const mult0 = free ? runningMult.v : 1;
  let total = x * mult0 + scatterX;
  const phases: Phase[] = [];
  let cur = grid;
  for (let p = 0; p < charges; p++) {
    const best = bestRotation(rng, cur);
    let mult: number;
    if (free) {
      runningMult.v = Math.min(FREE_MULT_CAP, runningMult.v + FREE_MULT_STEP);
      mult = runningMult.v;
    } else {
      mult = BASE_PHASE_MULT[Math.min(p, BASE_PHASE_MULT.length - 1)];
    }
    phases.push({ ring: best.ring, shift: best.shift, grid: best.grid, wins: best.wins, x: best.x, mult });
    total += best.x * mult;
    cur = best.grid;
  }
  return { free, grid, wins, x, mult: mult0, phases, scatters, scatterX, total };
}

export function playHexforgeRound(rng: Rng): HexforgeRound {
  const spins: SpinRec[] = [];
  const first = playSpin(rng, false, { v: 1 });
  spins.push(first);
  let total = first.total;
  let biggest = first.total;
  let freeSpins = 0;
  const triggered = first.scatters >= 3 ? first.scatters : 0;
  if (triggered) {
    freeSpins = HF_FS_SPINS[Math.min(2, triggered - 3)];
    const run = { v: FREE_MULT_START };
    for (let i = 0; i < freeSpins; i++) {
      const s = playSpin(rng, true, run);
      spins.push(s);
      total += s.total;
      biggest = Math.max(biggest, s.total);
      if (total >= HF_MAX_WIN_X) break;
    }
  }
  const capped = total > HF_MAX_WIN_X;
  if (capped) total = HF_MAX_WIN_X;
  return { spins, triggered, freeSpins, total, capped, biggestSpin: biggest };
}

export { HF_CELLS, HF_MAX_WIN_X };
