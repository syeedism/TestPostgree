import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_WIN_X, MAX_ROUND_SPINS, STUDIO_SLOT_IDS, playStudioRound } from './studioSlotsEngine.ts';

function mulberry(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

for (const id of STUDIO_SLOT_IDS) {
  test(`${id}: rounds are well formed and capped`, () => {
    const rng = mulberry(7);
    let wins = 0;
    for (let i = 0; i < 1500; i++) {
      const r = playStudioRound(id, 1, rng);
      assert.ok(r.spins.length >= 1 && r.spins.length <= MAX_ROUND_SPINS);
      assert.equal(r.spins[0].phase, 'base');
      assert.ok(Number.isFinite(r.total) && r.total >= 0 && r.total <= MAX_WIN_X[id]);
      const sum = r.spins.reduce((s, x) => s + x.winX, 0);
      assert.ok(Math.abs(Math.min(sum, MAX_WIN_X[id]) - r.total) < 0.01, 'total is the sum of the spins');
      if (r.total > 0) wins++;
    }
    assert.ok(wins > 20, 'some rounds win');
  });

  test(`${id}: the same random stream gives the same round`, () => {
    const a = playStudioRound(id, 2, mulberry(99));
    const b = playStudioRound(id, 2, mulberry(99));
    assert.equal(a.total, b.total);
    assert.equal(a.spins.length, b.spins.length);
  });
}
