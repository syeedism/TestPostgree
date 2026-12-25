import {
  binomial,
  hexToNormalizedFloat,
  calcLimboWinChance,
  calcPlinkoMultipliers,
  clamp,
  deriveCrashPoint,
  deriveLimboResult,
  deriveWheelIndex,
  roundTo,
  type RiskLevel,
} from '../src/utils/payoutMath.ts';
import {
  DARTS_RINGS,
  resolveBaccaratRound,
  resolveBlackjackRound,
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
import { calibratedWheelSegments, rtpScale } from '../src/lib/originalsMath.ts';
import { hmacSha256Hex } from './cryptoUtils.ts';
import { RAW_RTP, playSlotRound, type Rng } from './slotEngine.ts';
import { RAW_RTP as HW_RAW_RTP, playHoldWinRound } from './holdWinEngine.ts';
import { RAW_RTP as HF_RAW_RTP, playHexforgeRound } from './hexforgeEngine.ts';
import { RAW_RTP as STUDIO_RAW_RTP, playStudioRound } from './studioSlotsEngine.ts';
import type { PatternSlotId } from '../src/games/studio/types.ts';
import { KENO_BOARD_SIZES, KENO_MAX_PICKS, kenoScale, playKenoRound, type KenoBoardSize, type KenoMode } from '../src/games/studio/kenoEngine.ts';
import type { SingleShotKitId } from '../src/lib/originalsSingleShot.ts';

export interface SingleShotOutcome {
  /** Payout multiplier applied to the stake (0 = loss, 1 = push). */
  multiplier: number;
  /** Nominal odds of the chosen play; used for wager-qualification and odds history. */
  odds: number;
  summary: string;
  /** Everything the client needs to animate / show the result. */
  data: Record<string, unknown>;
  /** Large client-only playback data (never stored with the bet). */
  replay?: unknown;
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

function kenoProbs(spots: number): number[] {
  const total = binomial(40, spots);
  return Array.from({ length: spots + 1 }, (_, h) => (binomial(10, h) * binomial(30, spots - h)) / total);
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

/** Independent 16-bit uniform float per index (2 bytes of the HMAC each, up to 16 of them). */
function f16(hex: string, i: number): number {
  return parseInt(hex.slice(i * 4, i * 4 + 4), 16) / 65536;
}

const MIN_COMBINED_CHANCE = 0.001; // caps single-shot multipliers at ~1000x

function requireChance(p: number) {
  if (p < MIN_COMBINED_CHANCE) throw new ParamError('That combination is too unlikely (max about 1000x). Lower the difficulty.');
}

const SLICE_SAFE = { easy: 0.8, medium: 0.65, hard: 0.45 } as const;
const PUMP_MAX = { easy: 24, medium: 20, hard: 16, expert: 12 } as const;
const HUNT_DIM = { '4x4': 4, '5x5': 5, '6x6': 6 } as const;

/** Kit Cash Hunt wall (relative values, edge-calibrated later). */
function huntBase(count: number): number[] {
  return Array.from({ length: count }, (_, i) => {
    const pct = i / count;
    return pct < 0.45 ? 0.2 : pct < 0.72 ? 0.8 : pct < 0.9 ? 1.8 : pct < 0.96 ? 4.0 : 10.0;
  });
}

const RISKS = ['low', 'medium', 'high'] as const;
const DART_LEVELS = ['easy', 'medium', 'hard', 'expert'] as const;

/** HourDrop Studio pattern slots: the server plays the whole round, the client replays it. */
function studioResolver(slotId: PatternSlotId, label: string): Resolver {
  return (hex, p, edge) => {
    let counter = 0;
    const buf: number[] = [];
    const rng: Rng = () => {
      if (!buf.length) {
        const h = hmacSha256Hex(hex, `${slotId}:${counter++}`);
        for (let i = 0; i < 8; i++) buf.push(parseInt(h.slice(i * 8, i * 8 + 8), 16) / 4294967296);
      }
      return buf.shift() as number;
    };
    // The bet only shapes the money labels drawn inside the replay; the payout itself is multiplier x real bet.
    const shownBet = Number.isFinite(Number(p.bet)) ? clamp(Number(p.bet), 0.1, 1000) : 1;
    const round = playStudioRound(slotId, shownBet, rng);
    const scale = (1 - edge / 100) / STUDIO_RAW_RTP[slotId];
    const multiplier = roundTo(round.total * scale, 4);
    return {
      multiplier,
      odds: 2,
      summary: `${label} ${multiplier.toFixed(2)}x${round.bonusSpins ? ` (${round.bonusSpins} free spins)` : round.triggered ? ' (Hold & Win)' : ''}`,
      data: {
        totalX: multiplier,
        triggered: round.triggered,
        bonusSpins: round.bonusSpins,
        capped: round.capped,
        biggestSpinX: roundTo(round.biggestSpin * scale, 4),
        spinCount: round.spins.length,
      },
      replay: { scale, spins: round.spins, bonusSpins: round.bonusSpins, triggered: round.triggered },
    };
  };
}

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
    const wheel = calibratedWheelSegments(segments, risk, edge);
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
  baccarat(hex, p) {
    const side = oneOf(p.side, ['player', 'banker', 'tie'] as const, 'Hand');
    const r = resolveBaccaratRound(hex, side);
    return {
      multiplier: r.multiplier,
      odds: side === 'tie' ? 9 : side === 'banker' ? 1.95 : 2,
      summary: `Baccarat ${r.playerTotal}-${r.bankerTotal} -> ${r.winner}, bet ${side}`,
      data: { side, player: r.player, banker: r.banker, playerTotal: r.playerTotal, bankerTotal: r.bankerTotal, winner: r.winner },
    };
  },

  blackjack(hex, p) {
    const standAt = Math.floor(numIn(p.standAt ?? 17, 12, 20, 'Stand on'));
    const r = resolveBlackjackRound(hex, standAt);
    return {
      multiplier: r.multiplier,
      odds: 2,
      summary: `Blackjack ${r.playerTotal} vs dealer ${r.dealerTotal} -> ${r.outcome}`,
      data: { standAt, player: r.player, dealer: r.dealer, playerTotal: r.playerTotal, dealerTotal: r.dealerTotal, outcome: r.outcome },
    };
  },

  crash(hex, p, edge) {
    const cashout = roundTo(numIn(p.autoCashout, 1.01, 10_000, 'Auto cashout'), 2);
    const point = deriveCrashPoint(hex, edge);
    const won = point >= cashout;
    return {
      multiplier: won ? cashout : 0,
      odds: cashout,
      summary: `Crash at ${point.toFixed(2)}x, auto cashout ${cashout.toFixed(2)}x`,
      data: { crashPoint: point, cashout },
    };
  },

  flappy(hex, p, edge) {
    const mode = oneOf(p.mode ?? 'normal', ['normal', 'turbo'] as const, 'Flight pace');
    const gates = Math.floor(numIn(p.gates ?? 5, 1, 10, 'Gates'));
    const surviveP = mode === 'turbo' ? 0.68 : 0.78;
    let cleared = 0;
    while (cleared < gates && f16(hex, cleared) < surviveP) cleared++;
    const odds = roundTo((1 - edge / 100) / surviveP ** gates, 4);
    return {
      multiplier: cleared >= gates ? odds : 0,
      odds,
      summary: `Flappy ${mode}: cleared ${cleared}/${gates} gates`,
      data: { mode, gates, cleared },
    };
  },

  lines(hex, p, edge) {
    const lanes = Math.floor(numIn(p.lanes, 1, 5, 'Lines'));
    const chance = numIn(p.chance ?? 50, 5, 95, 'Chance');
    const combined = (chance / 100) ** lanes;
    requireChance(combined);
    const rolls = Array.from({ length: lanes }, (_, i) => {
      const roll = roundTo(f16(hex, i) * 100, 2);
      return { roll, hit: roll < chance };
    });
    const odds = roundTo((1 - edge / 100) / combined, 4);
    const all = rolls.every((r) => r.hit);
    return {
      multiplier: all ? odds : 0,
      odds,
      summary: `Lines ${rolls.filter((r) => r.hit).length}/${lanes} hit (under ${chance}%)`,
      data: { lanes, chance, rolls },
    };
  },

  blitz(hex, p, edge) {
    const rounds = Math.floor(numIn(p.rounds, 1, 16, 'Burst length'));
    const winChance = numIn(p.winChance ?? 55, 10, 95, 'Win chance');
    const prob = (winChance / 100) ** rounds;
    requireChance(prob);
    const results = Array.from({ length: rounds }, (_, i) => f16(hex, i) < winChance / 100);
    const odds = roundTo((1 - edge / 100) / prob, 4);
    return {
      multiplier: results.every(Boolean) ? odds : 0,
      odds,
      summary: `Blitz ${results.filter(Boolean).length}/${rounds} rounds won`,
      data: { rounds, winChance, results },
    };
  },

  slice(hex, p, edge) {
    const difficulty = oneOf(p.difficulty, ['easy', 'medium', 'hard'] as const, 'Difficulty');
    const cuts = Math.floor(numIn(p.cuts ?? 3, 1, 12, 'Cuts'));
    const safe = SLICE_SAFE[difficulty];
    requireChance(safe ** cuts);
    const results = Array.from({ length: cuts }, (_, i) => f16(hex, i) < safe);
    const odds = roundTo((1 - edge / 100) / safe ** cuts, 4);
    return {
      multiplier: results.every(Boolean) ? odds : 0,
      odds,
      summary: `Slice ${difficulty}: ${results.filter(Boolean).length}/${cuts} clean cuts`,
      data: { difficulty, cuts, results },
    };
  },

  moles(hex, p, edge) {
    const holes = Math.floor(numIn(p.holes, 1, 6, 'Hazard count'));
    const raw = Array.isArray(p.picks) ? p.picks.map(Number) : [];
    const picks = Array.from(new Set(raw.filter((n) => Number.isInteger(n) && n >= 0 && n < 9)));
    if (picks.length < 1 || picks.length !== raw.length || picks.length > 9 - holes) {
      throw new ParamError(`Pick between 1 and ${9 - holes} different holes (0-8).`);
    }
    const pool = Array.from({ length: 9 }, (_, i) => i);
    const traps: number[] = [];
    for (let i = 0; i < holes; i++) traps.push(pool.splice(Math.floor(f16(hex, i) * pool.length), 1)[0]);
    const hit = picks.some((n) => traps.includes(n));
    let prob = 1;
    for (let i = 0; i < picks.length; i++) prob *= (9 - holes - i) / (9 - i);
    const odds = roundTo((1 - edge / 100) / prob, 4);
    return {
      multiplier: hit ? 0 : odds,
      odds,
      summary: hit ? 'Moles: hit a hazard' : `Moles: ${picks.length} safe pick(s)`,
      data: { holes, picks, traps: traps.sort((a, b) => a - b) },
    };
  },

  'cash-hunt'(hex, p, edge) {
    const size = oneOf(p.boardSize ?? '5x5', ['4x4', '5x5', '6x6'] as const, 'Wall size');
    const dim = HUNT_DIM[size];
    const count = dim * dim;
    const pickIndex = Math.floor(numIn(p.pick, 0, count - 1, 'Pick'));
    const base = huntBase(count);
    const k = rtpScale(base, base.map(() => 1 / count), edge);
    const values = base.map((v) => roundTo(v * k, 2));
    // The outcome is one uniformly random wall value; the rest of the wall is a display shuffle.
    const winIdx = Math.min(count - 1, Math.floor(f16(hex, 0) * count));
    const wall = [...values];
    let seed = parseInt(hex.slice(4, 12), 16) >>> 0;
    const rand = () => {
      seed = (seed + 0x6d2b79f5) >>> 0;
      let t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = count - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [wall[i], wall[j]] = [wall[j], wall[i]];
    }
    const at = wall.indexOf(values[winIdx]);
    [wall[at], wall[pickIndex]] = [wall[pickIndex], wall[at]];
    return {
      multiplier: wall[pickIndex],
      odds: 2,
      summary: `Cash Hunt ${size} cell ${pickIndex + 1} -> ${wall[pickIndex].toFixed(2)}x`,
      data: { boardSize: size, pick: pickIndex, wall },
    };
  },

  'studio-slot'(hex, _p, edge) {
    // Provably fair stream: HMAC(round hash, counter) -> 8 uniform numbers per call.
    let counter = 0;
    let buf: number[] = [];
    const rng: Rng = () => {
      if (!buf.length) {
        const h = hmacSha256Hex(hex, `slot:${counter++}`);
        for (let i = 0; i < 8; i++) buf.push(parseInt(h.slice(i * 8, i * 8 + 8), 16) / 4294967296);
      }
      return buf.shift() as number;
    };
    const round = playSlotRound(rng);
    const scale = (1 - edge / 100) / RAW_RTP;
    const multiplier = roundTo(round.total * scale, 4);
    const free = round.freeSpinsPlayed;
    return {
      multiplier,
      odds: 2,
      summary: `Gilded Hourglass ${multiplier.toFixed(2)}x${free ? ` (${free} free spins)` : ''}`,
      data: {
        totalX: multiplier,
        freeSpins: free,
        triggered: round.triggered,
        capped: round.capped,
        biggestSpinX: roundTo(round.biggestSpin * scale, 4),
        spinCount: round.spins.length,
      },
      replay: { scale, spins: round.spins },
    };
  },

  'hourglass-vault'(hex, _p, edge) {
    let counter = 0;
    let buf: number[] = [];
    const rng: Rng = () => {
      if (!buf.length) {
        const h = hmacSha256Hex(hex, `vault:${counter++}`);
        for (let i = 0; i < 8; i++) buf.push(parseInt(h.slice(i * 8, i * 8 + 8), 16) / 4294967296);
      }
      return buf.shift() as number;
    };
    const round = playHoldWinRound(rng);
    const scale = (1 - edge / 100) / HW_RAW_RTP;
    const multiplier = roundTo(round.total * scale, 4);
    const f = round.feature;
    return {
      multiplier,
      odds: 2,
      summary: `Hourglass Vault ${multiplier.toFixed(2)}x${f ? ` (Hold & Win, ${f.filled} coins${f.grand ? ', GRAND' : ''})` : ''}`,
      data: {
        totalX: multiplier,
        holdWin: !!f,
        coins: f ? f.filled : 0,
        grand: !!f?.grand,
        capped: round.capped,
        lineX: roundTo(round.lineX * scale, 4),
      },
      replay: { scale, grid: round.grid, wins: round.wins, lineX: round.lineX, feature: round.feature },
    };
  },

  hexforge(hex, _p, edge) {
    let counter = 0;
    let buf: number[] = [];
    const rng: Rng = () => {
      if (!buf.length) {
        const h = hmacSha256Hex(hex, `hexforge:${counter++}`);
        for (let i = 0; i < 8; i++) buf.push(parseInt(h.slice(i * 8, i * 8 + 8), 16) / 4294967296);
      }
      return buf.shift() as number;
    };
    const round = playHexforgeRound(rng);
    const scale = (1 - edge / 100) / HF_RAW_RTP;
    const multiplier = roundTo(round.total * scale, 4);
    const rotations = round.spins.reduce((n, s) => n + s.phases.length, 0);
    return {
      multiplier,
      odds: 2,
      summary: `Hexforge ${multiplier.toFixed(2)}x${round.freeSpins ? ` (${round.freeSpins} free spins)` : ''}${rotations ? `, ${rotations} rotation${rotations === 1 ? '' : 's'}` : ''}`,
      data: {
        totalX: multiplier,
        freeSpins: round.freeSpins,
        triggered: round.triggered,
        rotations,
        capped: round.capped,
        biggestSpinX: roundTo(round.biggestSpin * scale, 4),
        spinCount: round.spins.length,
      },
      replay: { scale, spins: round.spins, triggered: round.triggered, freeSpins: round.freeSpins },
    };
  },

  'golden-keno'(hex, p, edge) {
    const boardSize = Number(p.boardSize) as KenoBoardSize;
    if (!(KENO_BOARD_SIZES as readonly number[]).includes(boardSize)) throw new ParamError('Board must be 20, 30, 40, 50, 60 or 70 tiles.');
    const mode = oneOf(p.mode, ['standard', 'bonus'] as const, 'Mode') as KenoMode;
    const rawPicks = Array.isArray(p.picks) ? p.picks.map(Number) : [];
    const picks = Array.from(new Set(rawPicks.filter((n) => Number.isInteger(n) && n >= 1 && n <= boardSize))).sort((a, b) => a - b);
    if (picks.length < 1 || picks.length > KENO_MAX_PICKS || picks.length !== new Set(rawPicks).size) throw new ParamError(`Pick between 1 and ${KENO_MAX_PICKS} different numbers.`);
    let counter = 0;
    const buf: number[] = [];
    const rng: Rng = () => {
      if (!buf.length) {
        const h = hmacSha256Hex(hex, `golden-keno:${counter++}`);
        for (let i = 0; i < 8; i++) buf.push(parseInt(h.slice(i * 8, i * 8 + 8), 16) / 4294967296);
      }
      return buf.shift() as number;
    };
    const round = playKenoRound({ boardSize, picks, bet: 1, mode, rng });
    const scale = kenoScale(boardSize, picks.length, mode, edge);
    const multiplier = roundTo(round.multiplier * scale, 4);
    return {
      multiplier,
      odds: 2,
      summary: `Golden Keno ${round.totalMatches} match${round.totalMatches === 1 ? '' : 'es'}${mode === 'bonus' ? (round.goldenHit ? ' · golden hit' : ' · golden missed') : ''} ${multiplier.toFixed(2)}x`,
      data: {
        boardSize, mode, picks,
        standardBalls: round.standardBalls, goldenBall: round.goldenBall, standardMatches: round.standardMatches,
        goldenHit: round.goldenHit, totalMatches: round.totalMatches, voidedByGoldenMiss: round.voidedByGoldenMiss, scale,
      },
    };
  },

  'iron-megaways': studioResolver('iron-megaways', 'Iron Verdict'),
  'solar-hive': studioResolver('solar-hive', 'Solar Hive'),
  'vault-breaker': studioResolver('vault-breaker', 'Vault Breaker'),
  'forge-reactor': studioResolver('forge-reactor', 'Forge Reactor'),
  'neon-drum': studioResolver('neon-drum', 'Neon Drum'),
  // Played through playStudioLiveRound, which asks the studio's live engine for the round
  'studio-live'() {
    throw new ParamError('Play this game on HourDrop Studio.');
  },

  pump(hex, p, edge) {
    const difficulty = oneOf(p.difficulty, ['easy', 'medium', 'hard', 'expert'] as const, 'Pressure risk');
    const max = PUMP_MAX[difficulty];
    const target = Math.floor(numIn(p.targetPumps ?? 4, 1, max - 1, 'Target pumps'));
    const popAt = Math.min(max, Math.floor(f16(hex, 0) * max) + 1);
    const survived = target < popAt;
    const odds = roundTo((1 - edge / 100) / ((max - target) / max), 4);
    return {
      multiplier: survived ? odds : 0,
      odds,
      summary: survived ? `Pump: cashed ${target} pumps, it popped at ${popAt}` : `Pump: popped at ${popAt} (target ${target})`,
      data: { difficulty, target, popAt, max },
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
