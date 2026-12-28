import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  countInWindow,
  evaluateRainJoin,
  hourBucket,
  rainJoinBlockerText,
  RAIN_JOIN_RULE_DEFAULT,
  sanitizeRainJoinRule,
} from './rainJoinRulesCore.ts';

test('sanitizeRainJoinRule clamps every field and keeps 0 as off', () => {
  const r = sanitizeRainJoinRule({ minChatMessages: -3, chatHours: 99999, minDepositUsd: '25', depositDays: 0, minWagerUsd: 'x', wagerDays: 400 });
  assert.equal(r.minChatMessages, 0);
  assert.equal(r.chatHours, 720);
  assert.equal(r.minDepositUsd, 25);
  assert.equal(r.depositDays, 0);
  assert.equal(r.minWagerUsd, RAIN_JOIN_RULE_DEFAULT.minWagerUsd);
  assert.equal(r.wagerDays, 30);
});

test('evaluateRainJoin lists only active rules and reports what is missing', () => {
  const rule = { ...RAIN_JOIN_RULE_DEFAULT, minChatMessages: 10, chatHours: 24, minDepositUsd: 20, depositDays: 7 };
  const p = evaluateRainJoin('wager', rule, { chatMessages: 4, depositedUsd: 50, wageredUsd: 0 });
  assert.equal(p.active, true);
  assert.equal(p.ok, false);
  assert.deepEqual(p.needs.map((n) => [n.key, n.ok]), [['chat', false], ['deposit', true]]);
  assert.match(rainJoinBlockerText(p)!, /Send 10 chat messages in the last 1 day \(you have 4\)/);
});

test('rain bypass and an empty rule never block', () => {
  const rule = { ...RAIN_JOIN_RULE_DEFAULT, minWagerUsd: 100 };
  assert.equal(rainJoinBlockerText(evaluateRainJoin('balance', rule, { chatMessages: 0, depositedUsd: 0, wageredUsd: 0 }, true)), null);
  const none = evaluateRainJoin('admin', RAIN_JOIN_RULE_DEFAULT, { chatMessages: 0, depositedUsd: 0, wageredUsd: 0 });
  assert.equal(none.active, false);
  assert.equal(rainJoinBlockerText(none), null);
});

test('countInWindow counts only the chosen hours', () => {
  const now = Date.UTC(2026, 11, 28, 12, 30);
  const h = hourBucket(now);
  const b = new Map([[h, 2], [h - 1, 3], [h - 5, 7]]);
  assert.equal(countInWindow(b, 2, now), 5);
  assert.equal(countInWindow(b, 6, now), 12);
  assert.equal(countInWindow(undefined, 6, now), 0);
});
