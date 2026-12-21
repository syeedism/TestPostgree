export type SnakesRiskMode = 'classic' | 'viper' | 'inferno';

export interface SnakesBoardConfig {
  id: SnakesRiskMode;
  label: string;
  maxMultiplier: number;
  accent: string;
  ladders: Record<number, number>; // start -> top
  snakes: Record<number, number>; // head -> tail
}

export const SNAKES_BOARDS: Record<SnakesRiskMode, SnakesBoardConfig> = {
  classic: {
    id: 'classic',
    label: 'Classic',
    maxMultiplier: 10,
    accent: '#22c55e',
    ladders: {
      4: 25,
      13: 46,
      33: 49,
      42: 63,
      50: 69,
      62: 81,
      74: 92,
    },
    snakes: {
      27: 5,
      40: 3,
      43: 18,
      54: 31,
      76: 58,
      98: 41,
    },
  },
  viper: {
    id: 'viper',
    label: 'Viper',
    maxMultiplier: 25,
    accent: '#f59e0b',
    ladders: {
      5: 26,
      19: 39,
      34: 55,
      48: 68,
      64: 83,
      77: 95,
    },
    snakes: {
      24: 7,
      36: 14,
      49: 21,
      56: 29,
      66: 44,
      73: 52,
      87: 45,
      94: 53,
      99: 38,
    },
  },
  inferno: {
    id: 'inferno',
    label: 'Inferno',
    maxMultiplier: 50,
    accent: '#ef4444',
    ladders: {
      6: 35,
      22: 58,
      44: 78,
      61: 89,
      72: 96,
    },
    snakes: {
      17: 3,
      28: 9,
      38: 12,
      47: 19,
      53: 26,
      63: 34,
      69: 41,
      79: 48,
      86: 51,
      92: 60,
      95: 43,
      99: 20,
    },
  },
};

/** Lives per board: the riskier the board, the fewer snake bites you survive. */
export const SNAKES_SHIELDS: Record<SnakesRiskMode, number> = { classic: 3, viper: 2, inferno: 1 };
export const SNAKES_MAX_SHIELDS = 3;
/** A round ends (paying the current multiplier) after this many rolls. */
export const SNAKES_MAX_ROLLS = 100;

const winProbCache = new Map<string, number[][]>();

/**
 * P(reach tile 100 exactly before the last shield breaks) from every (tile, shields) state, solved by value
 * iteration. The cash-out multiplier is proportional to it, which makes the multiplier a martingale: whatever
 * you do (cash out early, late, or never) the expected return is the same (1 - edge). No strategy beats the house.
 */
function winProbTable(mode: SnakesRiskMode): number[][] {
  const hit = winProbCache.get(mode);
  if (hit) return hit;
  const S = SNAKES_SHIELDS[mode];
  const board = SNAKES_BOARDS[mode];
  const P: number[][] = Array.from({ length: 101 }, () => Array(S + 1).fill(0));
  for (let t = 1; t <= 100; t++) P[t][0] = 0;
  const next = (t: number, d: number, sh: number): number => {
    const target = t + d;
    if (target > 100) return P[t][sh];
    if (target === 100) return 1;
    if (board.ladders[target] !== undefined) return P[board.ladders[target]][sh];
    if (board.snakes[target] !== undefined) {
      const ns = sh - 1;
      return ns <= 0 ? 0 : P[board.snakes[target]][ns];
    }
    return P[target][sh];
  };
  for (let it = 0; it < 50000; it++) {
    let change = 0;
    for (let t = 99; t >= 1; t--) {
      for (let sh = 1; sh <= S; sh++) {
        let e = 0;
        for (let d = 1; d <= 6; d++) e += next(t, d, sh);
        e /= 6;
        change = Math.max(change, Math.abs(e - P[t][sh]));
        P[t][sh] = e;
      }
    }
    if (change < 1e-13) break;
  }
  winProbCache.set(mode, P);
  return P;
}

/** Cash-out multiplier of the biggest prize (reaching 100). */
export function snakesMaxMultiplier(mode: SnakesRiskMode, edgePct = 6): number {
  const P = winProbTable(mode);
  return (1 - edgePct / 100) / P[1][SNAKES_SHIELDS[mode]];
}

export interface SnakesMoveOutcome {
  fromTile: number;
  diceValue: number;
  landedTile: number;
  finalTile: number;
  event: 'normal' | 'ladder' | 'snake' | 'overshoot' | 'victory' | 'bust';
  shieldsAfter: number;
  multiplierAfter: number;
  stepPath: number[]; // tile-by-tile hops for crisp animation
}

/**
 * Converts board tile number (1..100) into 0-indexed (row, col) coordinates
 * in standard boustrophedon layout: tile 1 bottom-left (9,0), tile 100 top-left (0,0).
 */
export function tileToGridCoord(tile: number): { row: number; col: number } {
  const clamped = Math.max(1, Math.min(100, tile));
  const zero = clamped - 1;
  const rowFromBottom = Math.floor(zero / 10);
  const posInRow = zero % 10;
  const col = rowFromBottom % 2 === 0 ? posInRow : 9 - posInRow;
  const row = 9 - rowFromBottom;
  return { row, col };
}

/** Center percentage coordinates (0..100) inside the 10×10 board for SVG ladders & snakes */
export function tileToPercentCenter(tile: number): { x: number; y: number } {
  const { row, col } = tileToGridCoord(tile);
  return {
    x: col * 10 + 5,
    y: row * 10 + 5,
  };
}

/** Cash-out multiplier at a tile with `shields` lives left: (1 - edge) x P(win from here) / P(win from the start). */
export function getTileMultiplier(tile: number, mode: SnakesRiskMode, shields: number = SNAKES_SHIELDS[mode], edgePct = 6): number {
  if (shields <= 0) return 0;
  const P = winProbTable(mode);
  const S = SNAKES_SHIELDS[mode];
  const p = tile >= 100 ? 1 : P[Math.max(1, tile)][Math.min(S, shields)];
  return Math.round(((1 - edgePct / 100) * p / P[1][S]) * 10000) / 10000;
}

/** Applies a single dice roll deterministically to the current game state */
export function applySnakesRoll(params: {
  mode: SnakesRiskMode;
  currentTile: number;
  diceValue: number;
  shields: number;
  edgePct?: number;
}): SnakesMoveOutcome {
  const { mode, currentTile, diceValue, shields } = params;
  const edge = params.edgePct ?? 6;
  const board = SNAKES_BOARDS[mode];
  const target = currentTile + diceValue;

  if (target > 100) {
    return {
      fromTile: currentTile,
      diceValue,
      landedTile: currentTile,
      finalTile: currentTile,
      event: 'overshoot',
      shieldsAfter: shields,
      multiplierAfter: getTileMultiplier(currentTile, mode, shields, edge),
      stepPath: [],
    };
  }

  const stepPath: number[] = [];
  for (let t = currentTile + 1; t <= target; t++) {
    stepPath.push(t);
  }

  if (target === 100) {
    return {
      fromTile: currentTile,
      diceValue,
      landedTile: 100,
      finalTile: 100,
      event: 'victory',
      shieldsAfter: shields,
      multiplierAfter: getTileMultiplier(100, mode, shields, edge),
      stepPath,
    };
  }

  if (board.ladders[target] !== undefined) {
    const top = board.ladders[target];
    return {
      fromTile: currentTile,
      diceValue,
      landedTile: target,
      finalTile: top,
      event: 'ladder',
      shieldsAfter: shields,
      multiplierAfter: getTileMultiplier(top, mode, shields, edge),
      stepPath,
    };
  }

  if (board.snakes[target] !== undefined) {
    const tail = board.snakes[target];
    const nextShields = Math.max(0, shields - 1);
    return {
      fromTile: currentTile,
      diceValue,
      landedTile: target,
      finalTile: tail,
      event: nextShields === 0 ? 'bust' : 'snake',
      shieldsAfter: nextShields,
      multiplierAfter: nextShields === 0 ? 0 : getTileMultiplier(tail, mode, nextShields, edge),
      stepPath,
    };
  }

  return {
    fromTile: currentTile,
    diceValue,
    landedTile: target,
    finalTile: target,
    event: 'normal',
    shieldsAfter: shields,
    multiplierAfter: getTileMultiplier(target, mode, shields, edge),
    stepPath,
  };
}
