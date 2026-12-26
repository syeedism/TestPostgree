import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_POINTS, MAX_USD, PRIZES, TOTAL_WEIGHT, applyPlay, drawPoints } from './maintenanceGamesCore.ts';

test('prizes stay modest: about 3 points a play on average', () => {
  const mean = PRIZES.reduce((a, p) => a + p.points * p.weight, 0) / TOTAL_WEIGHT;
  assert.ok(mean > 2.5 && mean < 3.5, String(mean));
});

test('every roll gives a listed prize', () => {
  const counts = new Map<number, number>();
  for (let i = 0; i < TOTAL_WEIGHT; i++) {
    const p = drawPoints(() => i);
    counts.set(p, (counts.get(p) || 0) + 1);
  }
  for (const p of PRIZES) assert.equal(counts.get(p.points), p.weight);
});

test('pays only in whole $0.10 steps and keeps the rest as points', () => {
  assert.deepEqual(applyPlay(0, 99), { points: 99, payUsd: 0 });
  assert.deepEqual(applyPlay(99, 1), { points: 100, payUsd: 0.1 });
  assert.deepEqual(applyPlay(190, 25), { points: 215, payUsd: 0.1 });
});

test('never pays more than $10 in total', () => {
  let points = 0;
  let paid = 0;
  for (let i = 0; i < 2000; i++) {
    const r = applyPlay(points, 25);
    points = r.points;
    paid += r.payUsd;
  }
  assert.equal(points, MAX_POINTS);
  assert.equal(Math.round(paid * 100) / 100, MAX_USD);
});
