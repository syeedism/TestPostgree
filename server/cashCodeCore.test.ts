import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateCashCodePlan } from './cashCodeCore.ts';

const base = { amount_usd: 5, max_uses: 25, wager_multiplier: 10, min_deposit_usd: 1, max_transfer_usd: 10 };

test('a normal code with a max transfer is accepted', () => {
  const r = validateCashCodePlan(base, 100);
  assert.ok(r.ok);
  assert.equal(r.plan.maxTransferUsd, 10);
});

test('unsafe or unclear requests are refused', () => {
  for (const bad of [
    { amount_usd: 101 },
    { max_uses: 500 },
    { max_uses: 0 },
    { wager_multiplier: undefined },
    { wager_multiplier: 0 },
    { code: 'no spaces' },
  ]) assert.equal(validateCashCodePlan({ ...base, ...bad }, 100).ok, false, JSON.stringify(bad));
});
