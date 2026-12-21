import test from 'node:test';
import assert from 'node:assert/strict';
import { HF_CELLS, HF_COL_SIZES, HF_RINGS, HF_CENTER, HF_WILD, HF_SCATTER, HF_MAX_WIN_X } from '../src/lib/hexforgeConfig.ts';
import { evalWays, rotateRing, playHexforgeRound, PAY_SCALE } from './hexforgeEngine.ts';

function mulberry(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('board geometry: 19 cells, rings cover the 18 non-centre cells exactly once', () => {
  assert.equal(HF_CELLS, 19);
  assert.deepEqual([...HF_COL_SIZES], [3, 4, 5, 4, 3]);
  const seen = new Set<number>([...HF_RINGS[1], ...HF_RINGS[2]]);
  assert.equal(HF_RINGS[1].length, 6);
  assert.equal(HF_RINGS[2].length, 12);
  assert.equal(seen.size, 18);
  assert.ok(!seen.has(HF_CENTER));
});

test('rotation is a permutation, reversible, and leaves other cells alone', () => {
  const grid = Array.from({ length: HF_CELLS }, (_, i) => i % 8);
  for (const ring of [1, 2] as const) {
    const n = HF_RINGS[ring].length;
    const r = rotateRing(grid, ring, 2);
    assert.deepEqual(r.slice().sort(), grid.slice().sort());
    assert.deepEqual(rotateRing(r, ring, -2), grid);
    assert.deepEqual(rotateRing(grid, ring, n), grid);
    const ringSet = new Set(HF_RINGS[ring]);
    for (let i = 0; i < HF_CELLS; i++) if (!ringSet.has(i)) assert.equal(r[i], grid[i]);
  }
});

test('ways: needs 3 columns from the left; wild substitutes; scatter never does', () => {
  const grid = Array.from({ length: HF_CELLS }, () => 7);
  // column 0 (cells 0-2), column 1 (3-6), column 2 (7-11): put symbol 0 once in each, rest rivets.
  grid[0] = 0; grid[3] = 0; grid[7] = 0;
  const w = evalWays(grid).find((x) => x.symbol === 0)!;
  assert.equal(w.len, 3);
  assert.equal(w.ways, 1);
  grid[4] = HF_WILD; // a wild in column 1 adds a way
  assert.equal(evalWays(grid).find((x) => x.symbol === 0)!.ways, 2);
  grid[3] = HF_SCATTER;
  grid[4] = HF_SCATTER;
  assert.equal(evalWays(grid).find((x) => x.symbol === 0), undefined);
});

test('rounds are deterministic per seed and respect the cap', () => {
  const a = playHexforgeRound(mulberry(42));
  const b = playHexforgeRound(mulberry(42));
  assert.deepEqual(a, b);
  for (let s = 1; s < 3000; s++) {
    const r = playHexforgeRound(mulberry(s));
    assert.ok(r.total >= 0 && r.total <= HF_MAX_WIN_X);
  }
});

test('raw RTP stays in a sane band', () => {
  const rng = mulberry(7);
  const N = 200000;
  let sum = 0;
  for (let i = 0; i < N; i++) sum += playHexforgeRound(rng).total;
  const rtp = sum / N;
  assert.ok(rtp > 0.8 && rtp < 1.1, `rtp ${rtp} (scale ${PAY_SCALE})`);
});
