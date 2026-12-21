import test from 'node:test';
import assert from 'node:assert/strict';
import { computeDepositMatch, validateDepositMatch } from './depositMatchCore.ts';

const on = { depositMatchEnabled: true, depositMatchPercent: 200, depositMatchMinUsd: 19, depositMatchMaxBonusUsd: 100, depositMatchWagerMult: 20 };

test('200% match with cap and wager', () => {
  assert.deepEqual(computeDepositMatch(on, 19, false), { bonusUsd: 38, wagerUsd: 760, wagerMult: 20, percent: 200 });
  assert.equal(computeDepositMatch(on, 50, false)?.bonusUsd, 100);
  assert.equal(computeDepositMatch(on, 1000, false)?.bonusUsd, 100);
});
test('no bonus when off, below minimum, or already claimed', () => {
  assert.equal(computeDepositMatch({ ...on, depositMatchEnabled: false }, 50, false), null);
  assert.equal(computeDepositMatch(on, 18.99, false), null);
  assert.equal(computeDepositMatch(on, 50, true), null);
  assert.equal(computeDepositMatch(undefined, 50, false), null);
  assert.equal(computeDepositMatch({ ...on, depositMatchMaxBonusUsd: 0 }, 50, false), null);
});
test('validation requires a cap and sane numbers', () => {
  assert.equal(validateDepositMatch({ enabled: true, percent: 200, minUsd: 19, maxBonusUsd: 0, wagerMult: 20 }, on).ok, false);
  assert.equal(validateDepositMatch({ enabled: true, percent: 900 }, on).ok, false);
  const ok = validateDepositMatch({ enabled: true }, on);
  assert.equal(ok.ok, true);
  assert.equal(validateDepositMatch({ enabled: false }, {}).ok, true);
});
