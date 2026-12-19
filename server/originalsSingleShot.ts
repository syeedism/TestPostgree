import {
  binomial,
  hexToNormalizedFloat,
  calcLimboWinChance,
  calcPlinkoMultipliers,
  calcWheelSegments,
  clamp,
  deriveLimboResult,
  deriveWheelIndex,
  roundTo,
  type RiskLevel,
} from '../src/utils/payoutMath.ts';
import {
  DARTS_RINGS,
  PACK_DROP_TABLES,
  calcKenoMultiplier,
  resolveDartThrow,
  resolveDragonSlayer,
  resolveDragonTigerRound,
  resolveFlipStreak,
  resolveMarbleRace,
  resolveRpsRound,
  resolveRussianRoulette,
  resolveSlideRound,
  resolveTrenballRound,
} from '../src/utils/extendedGameEngines.ts';
import type { SingleShotKitId } from '../src/lib/originalsSingleShot.ts';

export interface SingleShotOutcome {
  /** Payout multiplier applied to the stake (0 = loss, 1 = push). */
  multiplier: number;
  /** Nominal odds of the chosen play; used for wager-qualification and odds history. */
  odds: number;
  summary: string;
  /** Everything the client needs to animate / show the result. */
  data: Record<string, unknown>;
}

type Params = Record<string, unknown>;
type Resolver = (hex: string, params: Params, edge: number) => SingleShotOutcome;

class ParamError extends Error {}

function oneOf<T extends string>(value: unknown, options: readonly T[], label: string): T {
  if (typeof value === 'string' && (options as readonly string[]).includes(value)) return value as T;
  throw new ParamError(`${label} must be one of: ${options.join(', ')}.`);
}

function numIn(value: unknown, min: number, max: number, label: string): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) throw new ParamError(`${label} must be between ${min} and ${max}.`);
  return n;
}


/**
 * Several kit payout tables are tuned for show, not for the house (raw RTP of 120%-590% in
 * simulation). These helpers rescale a table so its exact expected return equals 1 - edge.
 */
function rtpScale(values: number[], probs: number[], edge: number): number {
  const ev = values.reduce((acc, v, i) => acc + v * probs[i], 0);
  return ev > 0 ? (1 - edge / 100) / ev : 0;
}

function kenoProbs(spots: number): number[] {
  const total = binomial(40, spots);
  return Array.from({ length: spots + 1 }, (_, h) => (binomial(10, h) * binomial(30, spots - h)) / total);
}

const WHEEL_CACHE = new Map<string, { multiplier: number; tone: string }[]>();
function calibratedWheel(segments: 10 | 20 | 30, risk: RiskLevel, edge: number) {
  const key = `${segments}:${risk}:${edge}`;
  let cached = WHEEL_CACHE.get(key);
  if (!cached) {
    const raw = calcWheelSegments(segments, risk, 0);
    const k = rtpScale(raw.map((r) => r.multiplier), raw.map(() => 1 / segments), edge);
    cached = raw.map((r) => ({ multiplier: roundTo(r.multiplier * k, 2), tone: r.tone }));
    WHEEL_CACHE.set(key, cached);
  }
  return cached;
}

/** 10 of 40 without replacement, each draw from its own 3 bytes of the HMAC so draws are independent. */
function drawKeno(hex: string): number[] {
  const pool = Array.from({ length: 40 }, (_, i) => i + 1);
  const drawn: number[] = [];
  for (let i = 0; i < 10; i++) {
    const v = parseInt(hex.slice(i * 6, i * 6 + 6), 16) / 0x1000000;
    drawn.push(pool.splice(Math.floor(v * pool.length), 1)[0]);
  }
  return drawn.sort((a, b) => a - b);
}

/** Independent fair coin per row (one hex byte each) so pockets follow the binomial table exactly. */
function plinkoPath(hex: string, rows: number): number[] {
  return Array.from({ length: rows }, (_, r) => (parseInt(hex.slice(r * 2, r * 2 + 2), 16) >= 128 ? 1 : 0));
}

const RISKS = ['low', 'medium', 'high'] as const;
const DART_LEVELS = ['easy', 'medium', 'hard', 'expert'] as const;

const RESOLVERS: Record<SingleShotKitId, Resolver> = {
  limbo(hex, p, edge) {
    const target = roundTo(numIn(p.targetMultiplier, 1.01, 1_000_000, 'Target multiplier'), 2);
    const result = deriveLimboResult(hex, edge);
    const won = result >= target;
    return {
      multiplier: won ? target : 0,
      odds: target,
      summary: `Limbo ${result.toFixed(2)}x vs target ${target.toFixed(2)}x`,
      data: { result, target, winChance: calcLimboWinChance(target, edge) },
    };
  },

  wheel(hex, p, edge) {
    const risk = oneOf(p.risk, RISKS, 'Risk') as RiskLevel;
    const segments = Number(p.segments);
    if (segments !== 10 && segments !== 20 && segments !== 30) throw new ParamError('Segments must be 10, 20 or 30.');
    const wheel = calibratedWheel(segments, risk, edge);
    const index = deriveWheelIndex(hex, segments);
    const multiplier = wheel[index].multiplier;
    return {
      multiplier,
      odds: Math.max(...wheel.map((s) => s.multiplier)),
      summary: `Wheel ${risk} landed ${multiplier.toFixed(2)}x`,
      data: { index, segments: wheel, risk },
    };
  },

  keno(hex, p, edge) {
    const raw = Array.isArray(p.picks) ? p.picks : [];
    const picks = Array.from(new Set(raw.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 40)));
    if (picks.length < 1 || picks.length > 10 || picks.length !== raw.length) {
      throw new ParamError('Pick between 1 and 10 different numbers from 1 to 40.');
    }
    const risk = oneOf(p.risk ?? 'classic', ['classic', 'low', 'medium', 'high'] as const, 'Risk');
    const drawn = drawKeno(hex);
    const drawnSet = new Set(drawn);
    const hits = picks.filter((n) => drawnSet.has(n)).length;
    const probs = kenoProbs(picks.length);
    const table = probs.map((_, h) => calcKenoMultiplier(picks.length, h, risk, 0));
    const k = rtpScale(table, probs, edge);
    const multiplier = roundTo(table[hits] * k, 2);
    return {
      multiplier,
      odds: Math.max(2, picks.length),
      summary: `Keno ${hits}/${picks.length} hits`,
      data: { picks, drawn, hits, risk, payouts: table.map((m) => roundTo(m * k, 2)) },
    };
  },

  plinko(hex, p, edge) {
    const risk = oneOf(p.risk, RISKS, 'Risk') as RiskLevel;
    const rows = Number(p.rows);
    if (rows !== 8 && rows !== 12 && rows !== 16) throw new ParamError('Rows must be 8, 12 or 16.');
    const table = calcPlinkoMultipliers(rows, risk, edge);
    const path = plinkoPath(hex, rows);
    const pocket = path.reduce((a, b) => a + b, 0);
    return {
      multiplier: table[pocket] ?? 0,
      odds: Math.max(...table),
      summary: `Plinko ${risk} ${rows} rows -> pocket ${pocket} (${(table[pocket] ?? 0).toFixed(2)}x)`,
      data: { path, pocket, multipliers: table, rows, risk },
    };
  },

  slide(hex, p, edge) {
    const target = roundTo(numIn(p.target, 1.01, 100_000, 'Target multiplier'), 2);
    const r = resolveSlideRound(hex, target, edge);
    return {
      multiplier: r.multiplier,
      odds: target,
      summary: `Slide ${r.result.toFixed(2)}x vs target ${target.toFixed(2)}x`,
      data: { result: r.result, target },
    };
  },

  flip(hex, p, edge) {
    const side = oneOf(p.side, ['heads', 'tails'] as const, 'Side');
    const r = resolveFlipStreak(hex, [side], edge);
    return {
      multiplier: r.multiplier,
      odds: roundTo((1 - edge / 100) * 2, 4),
      summary: `Flip called ${side}, landed ${r.flips[0].landed}`,
      data: { side, landed: r.flips[0].landed },
    };
  },

  'dragon-tiger'(hex, p) {
    const side = oneOf(p.side, ['dragon', 'tiger', 'tie'] as const, 'Side');
    const r = resolveDragonTigerRound(hex, side);
    return {
      multiplier: r.multiplier,
      odds: side === 'tie' ? 11 : 2,
      summary: `Dragon ${r.dragon.label} vs Tiger ${r.tiger.label} -> ${r.winner}`,
      data: { side, dragon: r.dragon, tiger: r.tiger, winner: r.winner },
    };
  },

  'rock-paper-scissors'(hex, p, edge) {
    const choice = oneOf(p.throw, ['rock', 'paper', 'scissors'] as const, 'Selection');
    const r = resolveRpsRound(hex, choice, edge);
    return {
      multiplier: r.multiplier,
      odds: roundTo(2 * (1 - edge / 100), 2),
      summary: `RPS ${choice} vs ${r.houseThrow} -> ${r.outcome}`,
      data: { playerThrow: choice, houseThrow: r.houseThrow, outcome: r.outcome },
    };
  },

  trenball(hex, p, edge) {
    const bucket = oneOf(p.bucket, ['red', 'green', 'moon'] as const, 'Outcome band');
    const r = resolveTrenballRound(hex, bucket, edge);
    return {
      multiplier: r.multiplier,
      odds: bucket === 'red' ? 1.96 : bucket === 'green' ? 2 : 10,
      summary: `Trenball ${r.crashPoint.toFixed(2)}x (${r.outcome}), picked ${bucket}`,
      data: { bucket, crashPoint: r.crashPoint, outcome: r.outcome },
    };
  },

  darts(hex, p, edge) {
    const difficulty = oneOf(p.difficulty, DART_LEVELS, 'Board layout');
    const rings = DARTS_RINGS[difficulty];
    const probs = rings.map((ring, i) => ring.maxR ** 2 - (i === 0 ? 0 : rings[i - 1].maxR ** 2));
    const k = rtpScale(rings.map((r) => r.mult), probs, edge);
    const r = resolveDartThrow(hex, difficulty, 0);
    const ring = rings.findIndex((x) => r.radius <= x.maxR);
    const idx = ring === -1 ? rings.length - 1 : ring;
    const multiplier = roundTo(rings[idx].mult * k, 2);
    return {
      multiplier,
      odds: 2,
      summary: `Darts ${difficulty} ring ${idx + 1} (${multiplier.toFixed(2)}x)`,
      data: { difficulty, radius: r.radius, angleDeg: r.angleDeg, ring: idx, rings: rings.map((x) => ({ maxR: x.maxR, multiplier: roundTo(x.mult * k, 2) })) },
    };
  },

  'russian-roulette'(hex, p, edge) {
    const bullets = Math.floor(numIn(p.bullets, 1, 5, 'Live chambers'));
    const r = resolveRussianRoulette(hex, bullets, edge);
    return {
      multiplier: r.multiplier,
      odds: roundTo(((100 - edge) / 100) * (6 / (6 - bullets)), 4),
      summary: `Roulette ${bullets} bullet(s) -> ${r.survived ? 'survived' : 'bang'}`,
      data: { bullets, chamber: r.chamber, survived: r.survived },
    };
  },

  'dragon-slayer'(hex, p, edge) {
    const stance = oneOf(p.stance, ['safe', 'balanced', 'critical'] as const, 'Stance');
    const r = resolveDragonSlayer(hex, stance, edge);
    return {
      multiplier: r.multiplier,
      odds: roundTo((1 - edge / 100) / r.hitChance, 4),
      summary: `Slayer ${stance} -> ${r.won ? 'dragon slain' : 'missed'}`,
      data: { stance, roll: r.roll, hitChance: r.hitChance },
    };
  },

  packs(hex, p, edge) {
    const tier = oneOf(p.tier, ['bronze', 'standard', 'gold', 'apex'] as const, 'Pack tier');
    const table = PACK_DROP_TABLES[tier];
    const k = rtpScale(table.map((t) => t.mult), table.map((t) => t.weight / 100), edge);
    const f = hexToNormalizedFloat(hex, 0) * 100;
    let acc = 0;
    let chosen = table[table.length - 1];
    for (const item of table) {
      acc += item.weight;
      if (f <= acc) {
        chosen = item;
        break;
      }
    }
    const multiplier = roundTo(chosen.mult * k, 2);
    return {
      multiplier,
      odds: 2,
      summary: `${tier} pack -> ${chosen.rarity} (${multiplier.toFixed(2)}x)`,
      data: { tier, rarity: chosen.rarity, table: table.map((t) => ({ rarity: t.rarity, multiplier: roundTo(t.mult * k, 2) })) },
    };
  },

  'marble-race'(hex, p, edge) {
    const marble = oneOf(p.marble, ['amber', 'crimson', 'orange', 'obsidian', 'ivory'] as const, 'Marble lane');
    const r = resolveMarbleRace(hex, marble, edge);
    return {
      multiplier: r.multiplier,
      odds: roundTo(5 * (1 - edge / 100), 2),
      summary: `Marble race: ${r.winner} won, picked ${marble}`,
      data: { marble, order: r.order, winner: r.winner },
    };
  },
};

/** Resolve one round. Throws a user-facing Error for invalid parameters. */
export function resolveSingleShot(kitId: string, hex: string, params: unknown, edge: number): SingleShotOutcome {
  const resolver = (RESOLVERS as Record<string, Resolver | undefined>)[kitId];
  if (!resolver) throw new Error('Unknown originals game.');
  const p = params && typeof params === 'object' ? (params as Params) : {};
  try {
    const out = resolver(hex, p, clamp(edge, 0, 10));
    if (!Number.isFinite(out.multiplier) || out.multiplier < 0) throw new Error('Invalid outcome.');
    return out;
  } catch (err) {
    if (err instanceof ParamError) throw new Error(err.message);
    throw err;
  }
}
