import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { fairShuffle } from './cryptoUtils.ts';
import {
  applyStep,
  snakesSafeProbability,
  startRound,
  StepError,
  type StepwiseContext,
  type StepwiseState,
} from './originalsStepwise.ts';

function ctxFor(i: number): StepwiseContext {
  const serverSeed = crypto.createHash('sha256').update(`s${i}`).digest('hex');
  return {
    hex: (label) => crypto.createHmac('sha256', serverSeed).update(`cs:${i}:${label}`).digest('hex'),
    shuffle: (items, label) => fairShuffle(items, serverSeed, 'cs', i, label),
  };
}

/** Play a round with a fixed "cash out after N successful steps" policy; returns the payout multiplier. */
function play(kitId: string, params: Record<string, unknown>, targetSteps: number, edge: number, i: number, act: (s: StepwiseState, n: number) => Record<string, unknown>): number {
  const ctx = ctxFor(i);
  let { state } = startRound(kitId, params, ctx);
  for (let n = 0; n < targetSteps; n++) {
    const r = applyStep(kitId, state, act(state, n), edge, ctx);
    if (r.kind === 'bust') return 0;
    state = r.state;
    if (r.kind === 'complete') return state.multiplier;
  }
  return state.multiplier;
}

const N = 30000;
function rtp(fn: (i: number) => number) {
  let sum = 0;
  for (let i = 0; i < N; i++) sum += fn(i);
  return sum / N;
}

test('mines: any cash-out policy returns about 1 - edge', () => {
  const r = rtp((i) => play('mines', { minesCount: 3 }, 3, 1, i, (_s, n) => ({ tile: n })));
  assert.ok(r > 0.95 && r < 1.03, `RTP ${r}`);
});

test('chicken: cash-out policy returns about 1 - edge', () => {
  const r = rtp((i) => play('chicken', { difficulty: 'medium' }, 2, 1, i, () => ({})));
  assert.ok(r > 0.95 && r < 1.03, `RTP ${r}`);
});

test('dragon tower: cash-out policy returns about 1 - edge', () => {
  const r = rtp((i) => play('dragon-tower', { difficulty: 'medium' }, 3, 2, i, (_s, n) => ({ column: n % 3 })));
  assert.ok(r > 0.93 && r < 1.03, `RTP ${r}`);
});

test('snakes: cash-out policy returns about 1 - edge (uneven dice mapping is calibrated)', () => {
  for (const difficulty of ['easy', 'hard', 'master']) {
    const r = rtp((i) => play('snakes', { difficulty }, 3, 2, i, () => ({})));
    // The per-step edge compounds (0.98^3 = 0.94), so allow for that plus sampling noise.
    assert.ok(r > 0.89 && r < 1.03, `${difficulty} RTP ${r}`);
  }
});

test('hilo: best-odds policy (never exploitable by skipping) returns at most about 1 - edge', () => {
  const r = rtp((i) =>
    play('hilo', {}, 3, 1, i, (s) => {
      const rank = (s.card as { rank: number }).rank;
      // Skip until the card is an extreme, then take the safest call.
      if (rank > 3 && rank < 11) return { choice: 'skip' };
      return { choice: rank <= 3 ? 'higher' : 'lower' };
    })
  );
  assert.ok(r < 1.03, `RTP ${r}`);
});

test('snakes safe probability matches the dice mapping', () => {
  assert.equal(snakesSafeProbability(0), 1);
  assert.ok(snakesSafeProbability(5) < snakesSafeProbability(1));
});

test('mines: bust reveals mines, repeated tile and bad input are rejected', () => {
  const ctx = ctxFor(1);
  const { state } = startRound('mines', { minesCount: 24 }, ctx);
  let s = state;
  let r = applyStep('mines', s, { tile: 0 }, 1, ctx);
  if (r.kind === 'continue' || r.kind === 'complete') {
    s = r.state;
    assert.throws(() => applyStep('mines', s, { tile: 0 }, 1, ctx), /already revealed/);
  } else {
    assert.ok(Array.isArray((r.reveal as { mines: number[] }).mines));
    assert.equal((r.reveal as { mines: number[] }).mines.length, 24);
  }
  assert.throws(() => applyStep('mines', state, { tile: 99 }, 1, ctx), StepError);
  assert.throws(() => startRound('mines', { minesCount: 25 }, ctx), /between 1 and 24/);
  assert.throws(() => startRound('chicken', { difficulty: 'x' }, ctx), /Traffic risk/);
  assert.throws(() => startRound('dragon-tower', {}, ctx), /Difficulty/);
});

test('hilo skip leaves the multiplier unchanged and is capped', () => {
  const ctx = ctxFor(2);
  let { state } = startRound('hilo', {}, ctx);
  for (let i = 0; i < 52; i++) {
    const r = applyStep('hilo', state, { choice: 'skip' }, 1, ctx);
    assert.equal(r.kind, 'continue');
    state = r.state;
    assert.equal(state.multiplier, 1);
  }
  assert.throws(() => applyStep('hilo', state, { choice: 'skip' }, 1, ctx), /Skip limit/);
});

test('rounds are deterministic for the same seeds', () => {
  const a = applyStep('dragon-tower', startRound('dragon-tower', { difficulty: 'hard' }, ctxFor(5)).state, { column: 0 }, 2, ctxFor(5));
  const b = applyStep('dragon-tower', startRound('dragon-tower', { difficulty: 'hard' }, ctxFor(5)).state, { column: 0 }, 2, ctxFor(5));
  assert.deepEqual(a, b);
});
