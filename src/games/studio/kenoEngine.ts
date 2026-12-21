export const KENO_BOARD_SIZES = [20, 30, 40, 50, 60, 70] as const;
export type KenoBoardSize = (typeof KENO_BOARD_SIZES)[number];

export type KenoMode = 'standard' | 'bonus';

export const KENO_DRAW_COUNT = 10;
export const KENO_MAX_PICKS = 10;

export interface KenoMultiplierTier {
  matches: number;
  multiplier: number;
}

export interface KenoDrawResult {
  boardSize: KenoBoardSize;
  mode: KenoMode;
  picks: number[];
  standardBalls: number[]; // always 10 unique balls in draw order
  goldenBall: number | null; // 11th unique ball in bonus mode only
  standardMatches: number[];
  goldenHit: boolean;
  totalMatches: number;
  bet: number;
  multiplier: number;
  payout: number;
  table: KenoMultiplierTier[];
  /** True when bonus mode drew standard matches, but golden ball missed so payout was voided */
  voidedByGoldenMiss: boolean;
}

/** Layout columns/rows tuned for crisp visual balance on every board size */
export function getKenoGridLayout(boardSize: KenoBoardSize): { cols: number; rows: number } {
  switch (boardSize) {
    case 20:
      return { cols: 5, rows: 4 };
    case 30:
      return { cols: 6, rows: 5 };
    case 40:
      return { cols: 8, rows: 5 };
    case 50:
      return { cols: 10, rows: 5 };
    case 60:
      return { cols: 10, rows: 6 };
    case 70:
      return { cols: 10, rows: 7 };
  }
}

function logChoose(n: number, k: number): number {
  if (k < 0 || k > n) return -Infinity;
  if (k === 0 || k === n) return 0;
  let res = 0;
  const kk = Math.min(k, n - k);
  for (let i = 1; i <= kk; i++) {
    res += Math.log(n - kk + i) - Math.log(i);
  }
  return res;
}

/** Hypergeometric probability P(X = k) for drawing `draw` balls from `total` with `picks` marked */
export function hypergeometricProb(total: number, picks: number, draw: number, k: number): number {
  if (k < 0 || k > picks || k > draw || draw - k > total - picks) return 0;
  return Math.exp(logChoose(picks, k) + logChoose(total - picks, draw - k) - logChoose(total, draw));
}

function roundNiceMultiplier(val: number): number {
  if (val < 1) return Math.round(val * 10) / 10;
  if (val < 3) return Math.round(val * 2) / 2;
  if (val < 10) return Math.round(val * 2) / 2;
  if (val < 50) return Math.round(val);
  if (val < 200) return Math.round(val / 5) * 5;
  if (val < 1000) return Math.round(val / 10) * 10;
  if (val < 5000) return Math.round(val / 50) * 50;
  return Math.min(25000, Math.round(val / 100) * 100);
}

/**
 * Generates clean, monotonically increasing multiplier tables for both
 * Standard Mode (10 balls) and Bonus Mode (10 balls + 1 Golden Ball).
 *
 * Key Bonus Mode properties requested by user:
 *  - Only valid when the Golden Ball is one of the player's chosen numbers.
 *  - Higher multipliers with fewer matches required (even 1 match — hitting
 *    the Golden Ball — pays when Golden Ball hits!).
 */
export function getKenoMultiplierTable(
  boardSize: KenoBoardSize,
  pickCount: number,
  mode: KenoMode
): KenoMultiplierTier[] {
  const safePicks = Math.max(1, Math.min(KENO_MAX_PICKS, pickCount));
  // Expected hits in 10 standard draws
  const expectedStandard = (safePicks * KENO_DRAW_COUNT) / boardSize;
  // Relative difficulty factor compared to classic 40-tile board (higher board = higher multipliers)
  const boardScale = boardSize / 40;

  const tiers: KenoMultiplierTier[] = [];

  for (let m = 0; m <= safePicks; m++) {
    if (m === 0) {
      tiers.push({ matches: 0, multiplier: 0 });
      continue;
    }

    if (mode === 'standard') {
      // Standard mode requires more matches as picks grow
      const minPayMatch =
        safePicks <= 2 ? 1 : safePicks <= 4 ? 2 : safePicks <= 7 ? Math.max(2, Math.floor(expectedStandard) + 1) : Math.max(3, Math.floor(expectedStandard) + 1);

      if (m < minPayMatch) {
        tiers.push({ matches: m, multiplier: 0 });
        continue;
      }

      const prob = hypergeometricProb(boardSize, safePicks, KENO_DRAW_COUNT, m);
      // Shape payout curve gently so rare top hits stay exciting and near-expected hits feel crisp
      const hitRatio = m / safePicks;
      const raw =
        prob > 0
          ? Math.min(
              15000,
              Math.max(1, (0.095 / Math.pow(prob, 0.72)) * Math.pow(hitRatio + 0.35, 1.35) * Math.pow(boardScale, 0.45))
            )
          : 0;
      const mult = roundNiceMultiplier(raw);
      tiers.push({ matches: m, multiplier: Math.max(1, mult) });
    } else {
      // BONUS (GOLDEN BALL) MODE:
      // Valid ONLY when goldenBall is one of the player's chosen numbers.
      // Because player must hit goldenBall (prob = safePicks / boardSize),
      // fewer matches pay significantly MORE than standard mode!
      const probGivenGolden =
        m === 1
          ? hypergeometricProb(boardSize - 1, safePicks - 1, KENO_DRAW_COUNT, 0)
          : hypergeometricProb(boardSize - 1, safePicks - 1, KENO_DRAW_COUNT, m - 1);

      const pGolden = safePicks / boardSize;
      const jointProb = Math.max(1e-10, pGolden * Math.max(1e-8, probGivenGolden));

      // Compute generous boosted bonus multiplier (even m=1 pays!)
      const rawBonus = Math.min(
        25000,
        (0.145 / Math.pow(jointProb, 0.76)) * Math.pow(m / safePicks + 0.55, 1.2) * Math.pow(boardScale, 0.32)
      );

      // Ensure Bonus Mode strictly exceeds Standard Mode at every match level >= 1
      const stdReference = getSingleStandardMult(boardSize, safePicks, m);
      const minBoosted = stdReference > 0 ? stdReference * 1.45 : Math.max(1.5, 1.2 + (boardSize / 40) * 0.6 * m);
      const mult = roundNiceMultiplier(Math.max(rawBonus, minBoosted));
      tiers.push({ matches: m, multiplier: Math.max(1.5, mult) });
    }
  }

  // Enforce strictly non-decreasing multipliers across paying tiers
  let runningMax = 0;
  for (let i = 1; i < tiers.length; i++) {
    if (tiers[i].multiplier > 0) {
      if (tiers[i].multiplier <= runningMax) {
        const bump = runningMax < 10 ? 0.5 : runningMax < 50 ? 2 : runningMax < 200 ? 10 : 50;
        tiers[i].multiplier = roundNiceMultiplier(runningMax + bump);
      }
      runningMax = tiers[i].multiplier;
    }
  }

  return tiers;
}

function getSingleStandardMult(boardSize: KenoBoardSize, safePicks: number, m: number): number {
  const expectedStandard = (safePicks * KENO_DRAW_COUNT) / boardSize;
  const boardScale = boardSize / 40;
  const minPayMatch =
    safePicks <= 2 ? 1 : safePicks <= 4 ? 2 : safePicks <= 7 ? Math.max(2, Math.floor(expectedStandard) + 1) : Math.max(3, Math.floor(expectedStandard) + 1);
  if (m < minPayMatch) return 0;
  const prob = hypergeometricProb(boardSize, safePicks, KENO_DRAW_COUNT, m);
  if (prob <= 0) return 0;
  const hitRatio = m / safePicks;
  return roundNiceMultiplier(
    Math.min(15000, Math.max(1, (0.095 / Math.pow(prob, 0.72)) * Math.pow(hitRatio + 0.35, 1.35) * Math.pow(boardScale, 0.45)))
  );
}

/** Draw `count` unique numbers from `1..boardSize` using Fisher-Yates */
function sampleUnique(boardSize: number, count: number, rng: () => number): number[] {
  const pool = Array.from({ length: boardSize }, (_, i) => i + 1);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(count, boardSize));
}

export function generateAutoPicks(
  boardSize: KenoBoardSize,
  count: number,
  rng: () => number = Math.random
): number[] {
  const safeCount = Math.max(1, Math.min(KENO_MAX_PICKS, boardSize, count));
  return sampleUnique(boardSize, safeCount, rng).sort((a, b) => a - b);
}

export function playKenoRound(params: {
  boardSize: KenoBoardSize;
  picks: number[];
  bet: number;
  mode: KenoMode;
  rng?: () => number;
}): KenoDrawResult {
  const { boardSize, bet, mode, rng = Math.random } = params;
  const uniquePicks = Array.from(
    new Set(params.picks.filter((n) => Number.isInteger(n) && n >= 1 && n <= boardSize))
  )
    .slice(0, KENO_MAX_PICKS)
    .sort((a, b) => a - b);

  const pickSet = new Set(uniquePicks);
  const drawTotal = mode === 'bonus' ? KENO_DRAW_COUNT + 1 : KENO_DRAW_COUNT;
  const allDrawn = sampleUnique(boardSize, drawTotal, rng);
  const standardBalls = allDrawn.slice(0, KENO_DRAW_COUNT);
  const goldenBall = mode === 'bonus' ? allDrawn[KENO_DRAW_COUNT] ?? null : null;

  const standardMatches = standardBalls.filter((n) => pickSet.has(n));
  const goldenHit = mode === 'bonus' && goldenBall !== null && pickSet.has(goldenBall);
  const totalMatches = standardMatches.length + (goldenHit ? 1 : 0);

  const table = getKenoMultiplierTable(boardSize, uniquePicks.length, mode);

  let multiplier = 0;
  let voidedByGoldenMiss = false;

  if (mode === 'standard') {
    const tier = table.find((t) => t.matches === standardMatches.length);
    multiplier = tier?.multiplier ?? 0;
  } else {
    // CRITICAL RULE: In Bonus Mode, NO winning is paid unless the Golden Ball is one of the player's picks!
    if (goldenHit) {
      const tier = table.find((t) => t.matches === Math.min(uniquePicks.length, totalMatches));
      multiplier = tier?.multiplier ?? 0;
    } else {
      multiplier = 0;
      voidedByGoldenMiss = standardMatches.length > 0;
    }
  }

  const payout = Math.round(bet * multiplier * 100) / 100;

  return {
    boardSize,
    mode,
    picks: uniquePicks,
    standardBalls,
    goldenBall,
    standardMatches,
    goldenHit,
    totalMatches,
    bet,
    multiplier,
    payout,
    table,
    voidedByGoldenMiss,
  };
}

/**
 * Exact return-to-player of the raw multiplier table for one configuration (hypergeometric, no sampling).
 * The server divides the table by this and multiplies by (1 - house edge), so every board / pick count /
 * mode pays back exactly the configured RTP.
 */
export function kenoRawRtp(boardSize: KenoBoardSize, pickCount: number, mode: KenoMode): number {
  const picks = Math.max(1, Math.min(KENO_MAX_PICKS, pickCount));
  const table = getKenoMultiplierTable(boardSize, picks, mode);
  const mult = (m: number) => table.find((t) => t.matches === m)?.multiplier ?? 0;
  let rtp = 0;
  if (mode === 'standard') {
    for (let k = 0; k <= picks; k++) rtp += hypergeometricProb(boardSize, picks, KENO_DRAW_COUNT, k) * mult(k);
  } else {
    // Pays only when the golden (11th) ball is one of the picks; then total matches = standard matches + 1.
    const pGolden = picks / boardSize;
    for (let s = 0; s <= picks - 1; s++) {
      rtp += pGolden * hypergeometricProb(boardSize - 1, picks - 1, KENO_DRAW_COUNT, s) * mult(Math.min(picks, s + 1));
    }
  }
  return rtp;
}

/** Multiplier applied to the raw table so the configuration returns exactly `1 - edge/100`. */
export function kenoScale(boardSize: KenoBoardSize, pickCount: number, mode: KenoMode, edgePct = 6): number {
  const rtp = kenoRawRtp(boardSize, pickCount, mode);
  if (!(rtp > 0)) return 0;
  return (1 - edgePct / 100) / rtp;
}

/** The multiplier table players actually get (raw table x kenoScale), rounded for display. */
export function getKenoPayTable(boardSize: KenoBoardSize, pickCount: number, mode: KenoMode, edgePct = 6): KenoMultiplierTier[] {
  const scale = kenoScale(boardSize, pickCount, mode, edgePct);
  return getKenoMultiplierTable(boardSize, pickCount, mode).map((t) => ({
    matches: t.matches,
    multiplier: Math.round(t.multiplier * scale * 100) / 100,
  }));
}
