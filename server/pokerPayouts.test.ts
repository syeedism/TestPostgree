import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computePayouts,
  defaultPayoutSplits,
  PAYOUT_PRESETS,
  placeLabel,
  sanitizePayoutSplits,
} from '../src/lib/pokerPayouts.ts';

test('presets are valid and sum to 100', () => {
  for (const p of PAYOUT_PRESETS) assert.deepEqual(sanitizePayoutSplits(p.splits), p.splits);
});

test('sanitize rejects bad structures', () => {
  assert.equal(sanitizePayoutSplits([]), null);
  assert.equal(sanitizePayoutSplits([60, 30]), null); // sums to 90
  assert.equal(sanitizePayoutSplits([30, 70]), null); // 2nd pays more than 1st
  assert.equal(sanitizePayoutSplits([100, 0]), null);
  assert.equal(sanitizePayoutSplits([20, 20, 20, 20, 10, 5, 5]), null); // too many places
  assert.equal(sanitizePayoutSplits('x'), null);
  assert.deepEqual(sanitizePayoutSplits(['50', '30', '20']), [50, 30, 20]);
});

test('legacy default: 70/30 from 4 entrants, else winner takes all', () => {
  assert.deepEqual(defaultPayoutSplits(3), [100]);
  assert.deepEqual(defaultPayoutSplits(4), [70, 30]);
});

test('payouts always add up to the pool to the cent', () => {
  for (const pool of [25, 33.33, 0.07, 1000, 12.5]) {
    for (const splits of [[100], [70, 30], [50, 30, 20], [40, 30, 20, 10], [34, 33, 33]]) {
      for (const entrants of [1, 2, 3, 5, 9]) {
        const out = computePayouts(pool, splits, entrants);
        assert.equal(Math.round(out.reduce((a, b) => a + b, 0) * 100), Math.round(pool * 100));
        assert.ok(out.length === Math.min(splits.length, entrants));
        assert.ok(out.every((v, i) => i === 0 || v <= out[i - 1] + 0.01));
      }
    }
  }
});

test('fewer entrants than places re-shares the unused percentages', () => {
  assert.deepEqual(computePayouts(100, [50, 30, 20], 2), [62.5, 37.5]);
  assert.deepEqual(computePayouts(100, [50, 30, 20], 1), [100]);
  assert.deepEqual(computePayouts(25, [50, 30, 20], 3), [12.5, 7.5, 5]);
});

test('place labels', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22].map(placeLabel), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd']);
});
