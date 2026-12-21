import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CELLS,
  MAX_WIN_X,
  MIN_CLUSTER,
  ORB_BASE,
  RAW_RTP,
  SCATTER,
  SYMBOLS,
  newGrid,
  payFor,
  playSlotRound,
  type Rng,
} from './slotEngine.ts';

function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('grids are 6x5 of valid cells', () => {
  const g = newGrid(seeded(1), false);
  assert.equal(g.length, CELLS);
  for (const v of g) assert.ok((v >= 0 && v < SYMBOLS.length) || v === SCATTER || v > ORB_BASE);
});

test('clusters pay only from 8 symbols and pay more with more symbols', () => {
  assert.equal(payFor(0, MIN_CLUSTER - 1), 0);
  assert.ok(payFor(0, 8) > 0);
  assert.ok(payFor(0, 10) > payFor(0, 8));
  assert.ok(payFor(0, 12) > payFor(0, 10));
  assert.ok(payFor(0, 8) > payFor(7, 8));
});

test('same random stream gives the same round, and win never exceeds the cap', () => {
  const a = playSlotRound(seeded(7));
  const b = playSlotRound(seeded(7));
  assert.deepEqual(a, b);
  for (let s = 1; s < 3000; s++) {
    const r = playSlotRound(seeded(s));
    assert.ok(r.total >= 0 && r.total <= MAX_WIN_X);
    const sum = r.spins.reduce((acc, sp) => acc + sp.win, 0);
    if (!r.capped) assert.ok(Math.abs(sum - r.total) < 1e-9);
    assert.equal(r.spins[0].free, false);
    for (const sp of r.spins.slice(1)) assert.equal(sp.free, true);
  }
});

test('measured return matches RAW_RTP (fixed seed)', () => {
  const rng = seeded(12345);
  const n = 1_200_000;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += playSlotRound(rng).total;
  const rtp = sum / n;
  // High-variance game: 1.2M spins gives about +/-0.013 (1 sigma). RAW_RTP was measured over 80M spins.
  assert.ok(Math.abs(rtp - RAW_RTP) < 0.05, `rtp ${rtp} vs ${RAW_RTP}`);
});
