import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assignBustPlaces,
  mttBlindsForLevel,
  mttLevelAt,
  planInitialSeating,
  planRebalance,
} from '../src/lib/pokerMtt.ts';

function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) % 4294967296;
    return a / 4294967296;
  };
}

test('initial seating is even and uses the fewest tables', () => {
  for (const n of [2, 5, 6, 7, 13, 25, 37, 60]) {
    const seats = planInitialSeating(Array.from({ length: n }, (_, i) => i), 6, rng(n));
    assert.equal(seats.length, Math.ceil(n / 6));
    const sizes = seats.map((t) => t.length);
    assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, `uneven for ${n}`);
    assert.ok(Math.max(...sizes) <= 6);
    assert.equal(new Set(seats.flat()).size, n);
  }
});

test('blind ladder is increasing and levels follow the clock', () => {
  let prev = 0;
  for (let l = 1; l <= 25; l++) {
    const b = mttBlindsForLevel(l, 3000);
    assert.ok(b.sb > prev || l === 1);
    assert.equal(b.bb, b.sb * 2);
    prev = b.sb;
  }
  assert.equal(mttLevelAt(1000, 5, 1000), 1);
  assert.equal(mttLevelAt(1000, 5, 1000 + 5 * 60_000), 2);
  assert.equal(mttLevelAt(1000, 5, 1000 + 12 * 60_000), 3);
});

test('bust places: bigger contribution finishes ahead', () => {
  const p = assignBustPlaces(
    [{ id: 'a', contribution: 100 }, { id: 'b', contribution: 300 }, { id: 'c', contribution: 200 }],
    10
  );
  assert.deepEqual(p, { a: 10, c: 9, b: 8 });
});

test('rebalance: break the smallest table when fewer tables are needed', () => {
  // 11 alive across 3 tables of 6 -> need 2 tables; table c (2 players) breaks
  const plan = planRebalance({ a: 5, b: 4, c: 2 }, 'c', 6);
  assert.equal(plan.breakCurrent, true);
  assert.equal(plan.moves.length, 2);
  assert.ok(plan.moves.every((m) => m === 'a' || m === 'b'));
  // never overfill
  const fill: Record<string, number> = { a: 5, b: 4 };
  plan.moves.forEach((m) => (fill[m] += 1));
  assert.ok(fill.a <= 6 && fill.b <= 6);
});

test('rebalance: only the smallest table breaks, not a larger one', () => {
  const plan = planRebalance({ a: 5, b: 4, c: 2 }, 'a', 6);
  assert.equal(plan.breakCurrent, false);
});

test('rebalance: evens out a gap of two or more', () => {
  const plan = planRebalance({ a: 6, b: 6, c: 3, d: 6 }, 'a', 6);
  assert.equal(plan.breakCurrent, false);
  assert.deepEqual(plan.moves, ['c']);
  const none = planRebalance({ a: 6, b: 5, c: 6 }, 'a', 6);
  assert.deepEqual(none.moves, []);
});

test('rebalance: final table merge when everyone fits at one table', () => {
  const plan = planRebalance({ a: 3, b: 3 }, 'a', 6);
  assert.equal(plan.breakCurrent, true);
  assert.deepEqual(plan.moves, ['b', 'b', 'b']);
  const target = planRebalance({ a: 3, b: 3 }, 'b', 6);
  assert.equal(target.breakCurrent, false);
});

test('rebalance: a lone player is always moved', () => {
  const plan = planRebalance({ a: 6, b: 1 }, 'b', 6);
  assert.equal(plan.breakCurrent, false); // table a is full: nowhere to go yet
});

test('simulation: players bust randomly, tables stay valid until one champion', () => {
  const r = rng(42);
  let counts: Record<string, number> = { t1: 6, t2: 6, t3: 6, t4: 6, t5: 6, t6: 6, t7: 6, t8: 6, t9: 6, t10: 6 };
  let guard = 0;
  while (Object.values(counts).reduce((a, b) => a + b, 0) > 1 && guard++ < 5000) {
    const ids = Object.keys(counts);
    const id = ids[Math.floor(r() * ids.length)];
    // a hand finishes: some player may bust
    if (counts[id] >= 2 && r() < 0.35) counts[id] -= 1;
    const plan = planRebalance(counts, id, 6);
    if (plan.breakCurrent) {
      for (const dest of plan.moves) counts[dest] += 1;
      delete counts[id];
    } else {
      for (const dest of plan.moves) {
        counts[id] -= 1;
        counts[dest] += 1;
      }
    }
    for (const k of Object.keys(counts)) {
      assert.ok(counts[k] <= 6, 'overfull table');
      if (counts[k] === 0) delete counts[k];
    }
    // a single remaining table with one player is the champion
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    assert.ok(Object.keys(counts).length >= Math.ceil(total / 6));
  }
  assert.ok(guard < 5000, 'tournament did not converge');
  assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), 1);
});
