import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addToBuckets,
  applyDuePending,
  changeLimit,
  depositBlockReason,
  emptyLimits,
  fromStoredMs,
  isStricter,
  limitsForClient,
  parseMoneyLimit,
  playBlockReason,
  RAISE_DELAY_MS,
  startPause,
  toStoredMs,
  windowSum,
  type HourBuckets,
} from './playerLimitsCore.ts';

const H = 3600_000;
const now = 1_800_000_000_000;

test('stricter means same or less over the same or a longer period', () => {
  assert.ok(isStricter(null, { amountUsd: 100, period: 'day' }));
  assert.ok(isStricter({ amountUsd: 100, period: 'day' }, { amountUsd: 50, period: 'day' }));
  assert.ok(isStricter({ amountUsd: 100, period: 'day' }, { amountUsd: 100, period: 'week' }));
  assert.ok(!isStricter({ amountUsd: 100, period: 'day' }, { amountUsd: 200, period: 'day' }));
  assert.ok(!isStricter({ amountUsd: 500, period: 'week' }, { amountUsd: 100, period: 'day' }));
  assert.ok(!isStricter({ amountUsd: 100, period: 'day' }, null));
});

test('lowering counts at once, raising or removing waits 24 hours', () => {
  const l = emptyLimits('u', now);
  assert.equal(changeLimit(l, 'loss', { amountUsd: 100, period: 'day' }, now), 'now');
  assert.deepEqual(l.loss, { amountUsd: 100, period: 'day' });
  assert.equal(changeLimit(l, 'loss', { amountUsd: 300, period: 'day' }, now), 'later');
  assert.deepEqual(l.loss, { amountUsd: 100, period: 'day' });
  assert.equal(l.lossPending?.appliesAt, now + RAISE_DELAY_MS);
  applyDuePending(l, now + RAISE_DELAY_MS - 1);
  assert.equal(l.loss?.amountUsd, 100);
  applyDuePending(l, now + RAISE_DELAY_MS);
  assert.equal(l.loss?.amountUsd, 300);
  assert.equal(changeLimit(l, 'loss', null, now + RAISE_DELAY_MS), 'later');
  applyDuePending(l, now + 2 * RAISE_DELAY_MS);
  assert.equal(l.loss, null);
});

test('a stricter change cancels a waiting raise', () => {
  const l = emptyLimits('u', now);
  changeLimit(l, 'deposit', { amountUsd: 100, period: 'day' }, now);
  changeLimit(l, 'deposit', { amountUsd: 1000, period: 'day' }, now);
  changeLimit(l, 'deposit', { amountUsd: 50, period: 'day' }, now);
  assert.equal(l.deposit?.amountUsd, 50);
  assert.equal(l.depositPending, null);
});

test('reads limit input and turns away bad amounts', () => {
  assert.deepEqual(parseMoneyLimit({ amountUsd: '25.555', period: 'week' }), { amountUsd: 25.56, period: 'week' });
  assert.equal(parseMoneyLimit(null), null);
  assert.throws(() => parseMoneyLimit({ amountUsd: 0, period: 'day' }));
  assert.throws(() => parseMoneyLimit({ amountUsd: 10, period: 'year' }));
});

test('rolling window sums only recent hours', () => {
  const b: HourBuckets = new Map();
  addToBuckets(b, now - 2 * H, 30);
  addToBuckets(b, now - 30 * H, 50);
  addToBuckets(b, now - 40 * 24 * H, 999);
  assert.equal(windowSum(b, 'day', now), 30);
  assert.equal(windowSum(b, 'week', now), 80);
  assert.equal(b.size, 2, 'old bucket dropped');
});

test('loss limit blocks at the limit and bets above what is left', () => {
  const l = emptyLimits('u', now);
  changeLimit(l, 'loss', { amountUsd: 100, period: 'day' }, now);
  const b: HourBuckets = new Map();
  addToBuckets(b, now - H, 80);
  assert.equal(playBlockReason(l, b, 10, now), null);
  assert.match(playBlockReason(l, b, 25, now) || '', /\$20\.00 left/);
  addToBuckets(b, now, 20);
  assert.match(playBlockReason(l, b, 1, now) || '', /reached your loss limit/);
  addToBuckets(b, now, -50); // a win frees room
  assert.equal(playBlockReason(l, b, 10, now), null);
});

test('deposit limit blocks at the limit and deposits above what is left', () => {
  const l = emptyLimits('u', now);
  changeLimit(l, 'deposit', { amountUsd: 200, period: 'week' }, now);
  const b: HourBuckets = new Map();
  addToBuckets(b, now - 3 * 24 * H, 150);
  assert.equal(depositBlockReason(l, b, 0, now), null);
  assert.match(depositBlockReason(l, b, 60, now) || '', /\$50\.00 left/);
  addToBuckets(b, now, 50);
  assert.match(depositBlockReason(l, b, 0, now) || '', /reached your deposit limit/);
});

test('a break and self-exclusion block play and deposits until they end', () => {
  const l = emptyLimits('u', now);
  startPause(l, 'break', '24h', now);
  assert.match(playBlockReason(l, undefined, 1, now) || '', /on a break/);
  assert.match(depositBlockReason(l, undefined, 0, now) || '', /deposits are off/);
  assert.equal(playBlockReason(l, undefined, 1, now + 24 * H), null);
  startPause(l, 'exclusion', 'permanent', now);
  assert.match(playBlockReason(l, undefined, 1, now + 1000 * 24 * H) || '', /self-exclude permanently/);
  assert.equal(limitsForClient(l, undefined, undefined, now).excludedPermanently, true);
});

test('a shorter break never shortens a longer one', () => {
  const l = emptyLimits('u', now);
  startPause(l, 'break', '30d', now);
  startPause(l, 'break', '24h', now);
  assert.equal(l.breakUntil, now + 30 * 24 * H);
  assert.throws(() => startPause(l, 'break', '1y', now));
});

test('permanent survives storage as a number', () => {
  assert.equal(fromStoredMs(toStoredMs(Number.POSITIVE_INFINITY)), Number.POSITIVE_INFINITY);
  assert.equal(fromStoredMs(toStoredMs(now)), now);
  assert.equal(fromStoredMs(null), null);
});
