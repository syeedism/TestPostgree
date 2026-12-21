/**
 * Gilded Hourglass — HourDrop Studio flagship slot (6 reels x 5 rows, scatter pays, tumbling).
 *
 * Pure game math: no wallet, DB or network code. The server resolves a whole spin (every tumble, free
 * spin and multiplier) from one provably-fair random stream, then the client only replays the result.
 *
 * Rules
 *  - 8 or more of the same symbol ANYWHERE pays (8-9, 10-11, 12+). Winners vanish, the rest fall, new
 *    symbols drop in (tumble) until nothing pays.
 *  - Gold orbs carry multipliers. Base game: the orbs on screen when the tumbling stops multiply that
 *    spin's total win. Free spins: orbs add to a multiplier that sticks for the rest of the round.
 *  - 4+ hourglass scatters (counted when the tumbling stops) award free spins; 3+ inside free spins
 *    adds more.
 *  - Total payout is capped at MAX_WIN_X times the bet.
 */

import { COLS, ROWS, CELLS, MIN_CLUSTER, MAX_WIN_X, SCATTER, ORB_BASE, SYMBOLS } from '../src/lib/slotConfig.ts';
export { COLS, ROWS, CELLS, MIN_CLUSTER, MAX_WIN_X, SCATTER, ORB_BASE, SYMBOLS };

export const MAX_FREE_SPINS = 40;
export const MAX_TUMBLES = 40;

/** Per-cell weights relative to the symbol weights above (sum of symbol weights is 52). */
export const SCATTER_WEIGHT = 1.1;
export const ORB_WEIGHT_BASE = 0.3;
export const ORB_WEIGHT_FREE = 1.3;

export const ORB_VALUES = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 50, 100, 250, 500];
export const ORB_VALUE_WEIGHTS = [330, 250, 180, 120, 80, 60, 40, 30, 22, 14, 9, 4, 2, 1, 0.5];

export type Rng = () => number;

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

const symbolWeights = SYMBOLS.map((s) => s.weight);

function drawCell(rng: Rng, free: boolean): number {
  const orbW = free ? ORB_WEIGHT_FREE : ORB_WEIGHT_BASE;
  const total = symbolWeights.reduce((a, b) => a + b, 0) + SCATTER_WEIGHT + orbW;
  let r = rng() * total;
  for (let i = 0; i < SYMBOLS.length; i++) {
    r -= SYMBOLS[i].weight;
    if (r < 0) return i;
  }
  r -= SCATTER_WEIGHT;
  if (r < 0) return SCATTER;
  return ORB_BASE + ORB_VALUES[pickWeighted(rng, ORB_VALUE_WEIGHTS)];
}

export function newGrid(rng: Rng, free: boolean): number[] {
  const g: number[] = [];
  for (let i = 0; i < CELLS; i++) g.push(drawCell(rng, free));
  return g;
}

export function payFor(symbol: number, count: number): number {
  const s = SYMBOLS[symbol];
  if (!s || count < MIN_CLUSTER) return 0;
  return (count >= 12 ? s.pay[2] : count >= 10 ? s.pay[1] : s.pay[0]);
}

export interface ClusterWin {
  sym: number;
  count: number;
  pay: number;
}

export interface SlotStep {
  /** Grid shown at the start of this step, row-major (index = row * COLS + col). */
  grid: number[];
  /** Winning clusters removed in this step (empty on the final step of a spin). */
  wins: ClusterWin[];
  /** Cells removed after this step's wins. */
  removed: number[];
  /** Raw win of this step in bet multiples (before multipliers). */
  stepWin: number;
}

export interface SlotSpin {
  free: boolean;
  steps: SlotStep[];
  /** Orb values on screen when the tumbling stopped. */
  orbs: number[];
  /** Multiplier applied to this spin's win. */
  multiplier: number;
  /** Win of the tumble sequence before the multiplier. */
  baseWin: number;
  /** Win after the multiplier (this is what counts toward the round). */
  win: number;
  scatters: number;
  /** Free spins awarded at the end of this spin (0 if none). */
  awarded: number;
  /** Running multiplier after this spin (free spins only). */
  freeMultiplier: number;
}

export interface SlotRound {
  spins: SlotSpin[];
  /** Raw total in bet multiples (before the house-edge scale and after the max-win cap). */
  total: number;
  capped: boolean;
  freeSpinsPlayed: number;
  triggered: boolean;
  biggestSpin: number;
}

/** Drops the remaining cells down each column and fills the top with new symbols. */
function tumble(grid: number[], removed: Set<number>, rng: Rng, free: boolean): number[] {
  const next = new Array<number>(CELLS);
  for (let c = 0; c < COLS; c++) {
    const kept: number[] = [];
    for (let r = ROWS - 1; r >= 0; r--) {
      const i = r * COLS + c;
      if (!removed.has(i)) kept.push(grid[i]);
    }
    let r = ROWS - 1;
    for (const v of kept) next[r-- * COLS + c] = v;
    for (; r >= 0; r--) next[r * COLS + c] = drawCell(rng, free);
  }
  return next;
}

export function countScatters(grid: number[]): number {
  let n = 0;
  for (const v of grid) if (v === SCATTER) n++;
  return n;
}

function orbValues(grid: number[]): number[] {
  const out: number[] = [];
  for (const v of grid) if (v >= ORB_BASE) out.push(v - ORB_BASE);
  return out;
}

function playSpin(rng: Rng, free: boolean, freeMultiplierIn: number): SlotSpin {
  let grid = newGrid(rng, free);
  const steps: SlotStep[] = [];
  let baseWin = 0;
  for (let t = 0; t <= MAX_TUMBLES; t++) {
    const counts = new Array<number>(SYMBOLS.length).fill(0);
    for (const v of grid) if (v < SYMBOLS.length) counts[v]++;
    const wins: ClusterWin[] = [];
    const removed = new Set<number>();
    for (let s = 0; s < SYMBOLS.length; s++) {
      if (counts[s] >= MIN_CLUSTER) {
        wins.push({ sym: s, count: counts[s], pay: payFor(s, counts[s]) });
        for (let i = 0; i < CELLS; i++) if (grid[i] === s) removed.add(i);
      }
    }
    const stepWin = wins.reduce((a, w) => a + w.pay, 0);
    steps.push({ grid, wins, removed: [...removed], stepWin });
    if (!wins.length) break;
    baseWin += stepWin;
    grid = tumble(grid, removed, rng, free);
  }
  const finalGrid = steps[steps.length - 1].grid;
  const orbs = orbValues(finalGrid);
  const orbSum = orbs.reduce((a, b) => a + b, 0);
  let multiplier = 1;
  let freeMultiplier = freeMultiplierIn;
  if (free) {
    freeMultiplier += orbSum;
    multiplier = Math.max(1, freeMultiplier);
  } else if (orbSum > 0) {
    multiplier = orbSum;
  }
  const win = baseWin > 0 ? baseWin * multiplier : 0;
  const scatters = countScatters(finalGrid);
  let awarded = 0;
  if (!free && scatters >= 4) awarded = scatters >= 6 ? 15 : scatters === 5 ? 12 : 10;
  if (free && scatters >= 3) awarded = 5;
  return { free, steps, orbs, multiplier, baseWin, win, scatters, awarded, freeMultiplier };
}

/** Plays one paid spin including any free spins it triggers. */
export function playSlotRound(rng: Rng): SlotRound {
  const spins: SlotSpin[] = [];
  let total = 0;
  let capped = false;
  const first = playSpin(rng, false, 0);
  spins.push(first);
  total += first.win;
  let biggest = first.win;
  let freeLeft = first.awarded;
  let freeMult = 0;
  let freePlayed = 0;
  const triggered = first.awarded > 0;
  while (freeLeft > 0 && freePlayed < MAX_FREE_SPINS && total < MAX_WIN_X) {
    const s = playSpin(rng, true, freeMult);
    freeMult = s.freeMultiplier;
    spins.push(s);
    total += s.win;
    biggest = Math.max(biggest, s.win);
    freeLeft += s.awarded - 1;
    freePlayed++;
  }
  if (total >= MAX_WIN_X) {
    total = MAX_WIN_X;
    capped = true;
  }
  return { spins, total, capped, freeSpinsPlayed: freePlayed, triggered, biggestSpin: biggest };
}

/**
 * Raw return-to-player of the unscaled paytable, measured by simulation (see slotEngine.test.ts).
 * The live payout multiplier is round.total * (1 - houseEdge/100) / RAW_RTP, so the admin house edge
 * still works for this game exactly like every other Original.
 */
export const RAW_RTP = 0.9286;
