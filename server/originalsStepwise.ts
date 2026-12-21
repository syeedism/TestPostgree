import {
  calcMinesMultiplier,
  clamp,
  roundTo,
} from '../src/utils/payoutMath.ts';
import {
  calcChickenMultiplier,
  calcDragonTowerMultiplier,
  calcHiloMultiplier,
  deriveCard,
  type PlayingCard,
} from '../src/utils/extendedGameEngines.ts';

import { SNAKES_BOARDS, SNAKES_MAX_ROLLS as SL_MAX_ROLLS, SNAKES_SHIELDS, applySnakesRoll, getTileMultiplier as slMultiplier, type SnakesRiskMode } from '../src/games/studio/snakesEngine.ts';

/** Public (client-visible) progress of a stepwise round. Hidden info is re-derived from the seeds each step. */
export interface StepwiseState {
  /** Steps survived so far (tiles revealed, lanes crossed, rows cleared, rolls survived, cards predicted). */
  step: number;
  multiplier: number;
  [key: string]: unknown;
}

export interface StepwiseContext {
  /** HMAC-SHA256 hex for a labelled draw: HMAC(serverSeed, `${clientSeed}:${nonce}:${label}`). */
  hex(label: string): string;
  /** Fisher-Yates over items, fully determined by the seeds and `label`. */
  shuffle<T>(items: T[], label: string): T[];
}

export type StepResult =
  | { kind: 'continue'; state: StepwiseState; note: string }
  | { kind: 'complete'; state: StepwiseState; note: string; reveal?: Record<string, unknown> }
  | { kind: 'bust'; state: StepwiseState; note: string; reveal?: Record<string, unknown> };

export class StepError extends Error {}

const f16 = (hex: string, i: number) => parseInt(hex.slice(i * 4, i * 4 + 4), 16) / 65536;

const CHICKEN_SURVIVAL = { easy: 0.85, medium: 0.72, hard: 0.56 } as const;
export const CHICKEN_MAX_STEPS = 20;

const TOWER_LAYOUT = {
  easy: { cols: 4, safe: 3 },
  medium: { cols: 3, safe: 2 },
  hard: { cols: 2, safe: 1 },
  expert: { cols: 3, safe: 1 },
  master: { cols: 4, safe: 1 },
} as const;
export const TOWER_ROWS = 9;

const SNAKE_HAZARDS = { easy: 1, medium: 2, hard: 3, expert: 4, master: 5 } as const;
export const SNAKES_MAX_ROLLS = 20;
export const HILO_MAX_SKIPS = 52;

function oneOf<T extends string>(value: unknown, options: readonly T[], label: string): T {
  if (typeof value === 'string' && (options as readonly string[]).includes(value)) return value as T;
  throw new StepError(`${label} must be one of: ${options.join(', ')}.`);
}

/** Exact probability a twin-dice roll lands on a safe tile (the kit maps sums unevenly onto 12 tiles). */
export function snakesSafeProbability(hazards: number): number {
  let safe = 0;
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (((a + b - 2) % 12) >= hazards) safe++;
  return safe / 36;
}

function toTowerTraps(hex: string, cols: number, safe: number): number[] {
  const pool = Array.from({ length: cols }, (_, i) => i);
  const traps: number[] = [];
  for (let i = 0; i < cols - safe; i++) traps.push(pool.splice(Math.floor(f16(hex, i) * pool.length), 1)[0]);
  return traps.sort((a, b) => a - b);
}

/** Validate params and build the opening state. Throws StepError for bad params. */
export function startRound(kitId: string, params: Record<string, unknown>, ctx: StepwiseContext): {
  params: Record<string, unknown>;
  state: StepwiseState;
} {
  switch (kitId) {
    case 'mines': {
      const m = Number(params.minesCount);
      if (!Number.isInteger(m) || m < 1 || m > 24) throw new StepError('Mines count must be between 1 and 24.');
      return { params: { minesCount: m }, state: { step: 0, multiplier: 1, revealed: [] as number[], minesCount: m } };
    }
    case 'hilo': {
      const card = deriveCard(ctx.hex('c0'), 0);
      return { params: {}, state: { step: 0, multiplier: 1, card, cardIndex: 0, skips: 0, history: [card] } };
    }
    case 'chicken': {
      const difficulty = oneOf(params.difficulty, ['easy', 'medium', 'hard'] as const, 'Traffic risk');
      return { params: { difficulty }, state: { step: 0, multiplier: 1, difficulty, maxSteps: CHICKEN_MAX_STEPS } };
    }
    case 'dragon-tower': {
      const difficulty = oneOf(params.difficulty, ['easy', 'medium', 'hard', 'expert', 'master'] as const, 'Difficulty');
      const { cols, safe } = TOWER_LAYOUT[difficulty];
      return {
        params: { difficulty },
        state: { step: 0, multiplier: 1, difficulty, cols, safe, rows: TOWER_ROWS, picks: [] as number[] },
      };
    }
    case 'snakes': {
      const difficulty = oneOf(params.difficulty, ['easy', 'medium', 'hard', 'expert', 'master'] as const, 'Board risk');
      return {
        params: { difficulty },
        state: { step: 0, multiplier: 1, difficulty, hazards: SNAKE_HAZARDS[difficulty], maxRolls: SNAKES_MAX_ROLLS, rolls: [] as unknown[] },
      };
    }
    case 'snakes-ladders': {
      const mode = oneOf(params.mode, ['classic', 'viper', 'inferno'] as const, 'Board') as SnakesRiskMode;
      return {
        params: { mode },
        state: { step: 0, multiplier: slMultiplier(1, mode, SNAKES_SHIELDS[mode]), mode, tile: 1, shields: SNAKES_SHIELDS[mode], maxRolls: SL_MAX_ROLLS, rolls: [] as unknown[] },
      };
    }
    default:
      throw new StepError('Unknown originals game.');
  }
}

/** Apply one player action. Pure: returns the next state; the caller persists it and settles money. */
export function applyStep(
  kitId: string,
  state: StepwiseState,
  action: Record<string, unknown>,
  edge: number,
  ctx: StepwiseContext
): StepResult {
  const e = clamp(edge, 0, 10);
  switch (kitId) {
    case 'mines': {
      const tile = Number(action.tile);
      if (!Number.isInteger(tile) || tile < 0 || tile > 24) throw new StepError('Pick a tile from 0 to 24.');
      const revealed = state.revealed as number[];
      if (revealed.includes(tile)) throw new StepError('Tile already revealed.');
      const minesCount = state.minesCount as number;
      const mines = ctx.shuffle(Array.from({ length: 25 }, (_, i) => i), 'originals_mines').slice(0, minesCount).sort((a, b) => a - b);
      if (mines.includes(tile)) {
        return {
          kind: 'bust',
          state: { ...state, revealed: [...revealed, tile], multiplier: 0 },
          note: `Mines: hit a mine on tile ${tile + 1} after ${revealed.length} safe tiles`,
          reveal: { mines },
        };
      }
      const next = [...revealed, tile];
      const multiplier = calcMinesMultiplier(minesCount, next.length, e);
      const ns = { ...state, revealed: next, step: next.length, multiplier };
      if (next.length >= 25 - minesCount) {
        return { kind: 'complete', state: ns, note: `Mines: cleared every safe tile (${multiplier.toFixed(2)}x)`, reveal: { mines } };
      }
      return { kind: 'continue', state: ns, note: `Safe tile ${tile + 1}` };
    }

    case 'hilo': {
      const choice = oneOf(action.choice, ['higher', 'lower', 'skip'] as const, 'Prediction');
      const cardIndex = state.cardIndex as number;
      const card = state.card as PlayingCard;
      const history = state.history as PlayingCard[];
      const nextCard = deriveCard(ctx.hex(`c${cardIndex + 1}`), 0);
      if (choice === 'skip') {
        const skips = (state.skips as number) + 1;
        if (skips > HILO_MAX_SKIPS) throw new StepError('Skip limit reached.');
        return {
          kind: 'continue',
          state: { ...state, card: nextCard, cardIndex: cardIndex + 1, skips, history: [...history, nextCard].slice(-12) },
          note: `Skipped to ${nextCard.label}`,
        };
      }
      const won = choice === 'higher' ? nextCard.rank >= card.rank : nextCard.rank <= card.rank;
      if (!won) {
        return {
          kind: 'bust',
          state: { ...state, card: nextCard, cardIndex: cardIndex + 1, multiplier: 0, history: [...history, nextCard].slice(-12) },
          note: `Hilo: ${card.label} then ${nextCard.label}, called ${choice}`,
        };
      }
      const multiplier = roundTo((state.multiplier as number) * calcHiloMultiplier(card.rank, choice, e), 4);
      return {
        kind: 'continue',
        state: { ...state, card: nextCard, cardIndex: cardIndex + 1, step: (state.step as number) + 1, multiplier, history: [...history, nextCard].slice(-12) },
        note: `Correct: ${card.label} then ${nextCard.label}`,
      };
    }

    case 'chicken': {
      const difficulty = state.difficulty as keyof typeof CHICKEN_SURVIVAL;
      const step = state.step as number;
      const survived = f16(ctx.hex(`s${step}`), 0) < CHICKEN_SURVIVAL[difficulty];
      if (!survived) {
        return { kind: 'bust', state: { ...state, multiplier: 0 }, note: `Chicken: hit by traffic on lane ${step + 1}` };
      }
      const nextStep = step + 1;
      const multiplier = calcChickenMultiplier(difficulty, nextStep, e);
      const ns = { ...state, step: nextStep, multiplier };
      if (nextStep >= CHICKEN_MAX_STEPS) return { kind: 'complete', state: ns, note: `Chicken: crossed all ${CHICKEN_MAX_STEPS} lanes` };
      return { kind: 'continue', state: ns, note: `Crossed lane ${nextStep}` };
    }

    case 'dragon-tower': {
      const difficulty = state.difficulty as keyof typeof TOWER_LAYOUT;
      const { cols, safe } = TOWER_LAYOUT[difficulty];
      const picks = state.picks as number[];
      const column = Number(action.column);
      if (!Number.isInteger(column) || column < 0 || column >= cols) throw new StepError(`Pick a column from 1 to ${cols}.`);
      const level = picks.length;
      const traps = toTowerTraps(ctx.hex(`t${level}`), cols, safe);
      const revealAll = () => Array.from({ length: TOWER_ROWS }, (_, l) => toTowerTraps(ctx.hex(`t${l}`), cols, safe));
      if (traps.includes(column)) {
        return {
          kind: 'bust',
          state: { ...state, picks: [...picks, column], multiplier: 0 },
          note: `Dragon Tower: trap on row ${level + 1}`,
          reveal: { traps: revealAll() },
        };
      }
      const nextPicks = [...picks, column];
      const multiplier = calcDragonTowerMultiplier(difficulty, nextPicks.length, e);
      const ns = { ...state, picks: nextPicks, step: nextPicks.length, multiplier };
      if (nextPicks.length >= TOWER_ROWS) {
        return { kind: 'complete', state: ns, note: 'Dragon Tower: reached the top', reveal: { traps: revealAll() } };
      }
      return { kind: 'continue', state: ns, note: `Cleared row ${nextPicks.length}` };
    }

    case 'snakes': {
      const difficulty = state.difficulty as keyof typeof SNAKE_HAZARDS;
      const hazards = SNAKE_HAZARDS[difficulty];
      const rolls = state.rolls as { d1: number; d2: number; tile: number; hit: boolean }[];
      const hex = ctx.hex(`r${rolls.length}`);
      const d1 = Math.floor(f16(hex, 0) * 6) + 1;
      const d2 = Math.floor(f16(hex, 1) * 6) + 1;
      const tile = (d1 + d2 - 2) % 12;
      const hit = tile < hazards;
      const roll = { d1, d2, tile, hit };
      if (hit) {
        return { kind: 'bust', state: { ...state, rolls: [...rolls, roll], multiplier: 0 }, note: `Snakes: rolled ${d1}+${d2}, bitten on tile ${tile + 1}` };
      }
      const stepMult = roundTo((1 - e / 100) / snakesSafeProbability(hazards), 4);
      const multiplier = roundTo((state.multiplier as number) * stepMult, 4);
      const ns = { ...state, rolls: [...rolls, roll], step: rolls.length + 1, multiplier };
      if (rolls.length + 1 >= SNAKES_MAX_ROLLS) return { kind: 'complete', state: ns, note: `Snakes: survived ${SNAKES_MAX_ROLLS} rolls` };
      return { kind: 'continue', state: ns, note: `Rolled ${d1}+${d2}, safe` };
    }

    case 'snakes-ladders': {
      const mode = state.mode as SnakesRiskMode;
      const rolls = state.rolls as { dice: number; from: number; landed: number; final: number; event: string }[];
      const hex = ctx.hex(`sl${rolls.length}`);
      const dice = Math.floor(f16(hex, 0) * 6) + 1;
      const out = applySnakesRoll({ mode, currentTile: state.tile as number, diceValue: dice, shields: state.shields as number, edgePct: e });
      const roll = { dice, from: out.fromTile, landed: out.landedTile, final: out.finalTile, event: out.event };
      const base = { ...state, rolls: [...rolls, roll], step: rolls.length + 1, tile: out.finalTile, shields: out.shieldsAfter };
      const reveal = { board: SNAKES_BOARDS[mode].label };
      if (out.event === 'bust') {
        return { kind: 'bust', state: { ...base, multiplier: 0 }, note: `Snakes & Ladders: rolled ${dice}, the last shield broke on snake ${out.landedTile}`, reveal };
      }
      const ns = { ...base, multiplier: out.multiplierAfter };
      if (out.event === 'victory') {
        return { kind: 'complete', state: ns, note: `Snakes & Ladders: crowned on 100 at ${out.multiplierAfter.toFixed(2)}x`, reveal };
      }
      if (rolls.length + 1 >= SL_MAX_ROLLS) {
        return { kind: 'complete', state: ns, note: `Snakes & Ladders: ${SL_MAX_ROLLS} rolls played, paid at ${out.multiplierAfter.toFixed(2)}x`, reveal };
      }
      return { kind: 'continue', state: ns, note: `Rolled ${dice}: ${out.event}` };
    }
    default:
      throw new StepError('Unknown originals game.');
  }
}

/** Nominal odds of the next step, used to credit wager on a bust. */
export function nextStepOdds(kitId: string, state: StepwiseState, edge: number): number {
  const e = clamp(edge, 0, 10);
  const cur = Math.max(1, Number(state.multiplier) || 1);
  switch (kitId) {
    case 'mines':
      return calcMinesMultiplier(state.minesCount as number, (state.revealed as number[]).length + 1, e);
    case 'chicken':
      return calcChickenMultiplier(state.difficulty as keyof typeof CHICKEN_SURVIVAL, (state.step as number) + 1, e);
    case 'dragon-tower':
      return calcDragonTowerMultiplier(state.difficulty as keyof typeof TOWER_LAYOUT, (state.step as number) + 1, e);
    case 'snakes':
      return roundTo(cur * ((1 - e / 100) / snakesSafeProbability(SNAKE_HAZARDS[state.difficulty as keyof typeof SNAKE_HAZARDS])), 4);
    case 'snakes-ladders':
      return Math.max(1.01, slMultiplier(100, state.mode as SnakesRiskMode, state.shields as number, e));
    default:
      return Math.max(1.01, cur);
  }
}
