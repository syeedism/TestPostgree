import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HW_CELLS, HW_COIN_BASE, HW_JP_BASE, HW_MAX_WIN_X, HW_WILD } from '../src/lib/holdWinConfig.ts';
import { RAW_RTP, isCoin, lineWins, newGrid, playHoldWinRound, type Rng } from './holdWinEngine.ts';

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

test('grids are 5x3 of valid cells, wild only on reels 2-4', () => {
  const rng = seeded(3);
  for (let n = 0; n < 200; n++) {
    const g = newGrid(rng);
    assert.equal(g.length, HW_CELLS);
    g.forEach((v, i) => {
      assert.ok((v >= 0 && v < 5) || v === HW_WILD || v > HW_COIN_BASE || v > HW_JP_BASE - 1);
      if (v === HW_WILD) assert.ok(i % 5 >= 1 && i % 5 <= 3);
    });
  }
});

test('line wins: wild substitutes, coins break lines, 3 of a kind needed', () => {
  const coin = HW_COIN_BASE + 5;
  // middle row (line 0): crown, wild, crown, goblet, goblet
  const g = new Array(15).fill(4);
  [0, 1, 2, 3, 4].forEach((c, i) => (g[5 + i] = [0, HW_WILD, 0, 1, 1][i]));
  const w = lineWins(g).find((x) => x.line === 0)!;
  assert.equal(w.count, 3);
  assert.equal(w.symbol, 0);
  g[6] = coin;
  assert.equal(lineWins(g).find((x) => x.line === 0), undefined);
});

test('rounds are deterministic and capped', () => {
  const a = playHoldWinRound(seeded(11));
  const b = playHoldWinRound(seeded(11));
  assert.deepEqual(a, b);
  const rng = seeded(5);
  for (let i = 0; i < 50000; i++) {
    const r = playHoldWinRound(rng);
    assert.ok(r.total <= HW_MAX_WIN_X);
    if (r.feature) {
      assert.ok(r.feature.filled >= 6 && r.feature.filled <= 15);
      assert.ok(r.grid.filter(isCoin).length >= 6);
    } else assert.ok(r.grid.filter(isCoin).length < 6);
  }
});

test('measured RTP is within 0.06 of RAW_RTP', () => {
  const rng = seeded(2024);
  const N = 1_500_000;
  let sum = 0;
  for (let i = 0; i < N; i++) sum += playHoldWinRound(rng).total;
  assert.ok(Math.abs(sum / N - RAW_RTP) < 0.06, `rtp ${sum / N}`);
});
