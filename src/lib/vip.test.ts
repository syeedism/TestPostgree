import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VIP_TIERS,
  formatVipThreshold,
  getEarnedVipTier,
  isVipTierId,
  resolveVipStatus,
} from './vip.ts';

test('tier thresholds match the spec', () => {
  assert.deepEqual(
    VIP_TIERS.map((t) => [t.id, t.thresholdUsd]),
    [
      ['bronze', 10_000],
      ['silver', 20_000],
      ['gold', 100_000],
      ['platinum', 500_000],
      ['diamond', 1_000_000],
      ['partner', 10_000_000],
      ['legend', 100_000_000],
    ]
  );
});

test('earned tier is the highest threshold reached', () => {
  assert.equal(getEarnedVipTier(0), null);
  assert.equal(getEarnedVipTier(9_999.99), null);
  assert.equal(getEarnedVipTier(10_000)?.id, 'bronze');
  assert.equal(getEarnedVipTier(19_999)?.id, 'bronze');
  assert.equal(getEarnedVipTier(20_000)?.id, 'silver');
  assert.equal(getEarnedVipTier(100_000)?.id, 'gold');
  assert.equal(getEarnedVipTier(499_999)?.id, 'gold');
  assert.equal(getEarnedVipTier(500_000)?.id, 'platinum');
  assert.equal(getEarnedVipTier(1_000_000)?.id, 'diamond');
  assert.equal(getEarnedVipTier(9_999_999)?.id, 'diamond');
  assert.equal(getEarnedVipTier(10_000_000)?.id, 'partner');
  assert.equal(getEarnedVipTier(99_999_999)?.id, 'partner');
  assert.equal(getEarnedVipTier(100_000_000)?.id, 'legend');
  assert.equal(getEarnedVipTier(5e9)?.id, 'legend');
});

test('bad wager input is treated as zero', () => {
  for (const bad of [undefined, null, NaN, -5, 'abc', Infinity]) {
    assert.equal(getEarnedVipTier(bad), null);
  }
});

test('progress runs from the current tier to the next one', () => {
  const none = resolveVipStatus(5_000);
  assert.equal(none.tier, null);
  assert.equal(none.nextTier?.id, 'bronze');
  assert.equal(none.progressPct, 50);
  assert.equal(none.remainingUsd, 5_000);

  const silverHalf = resolveVipStatus(60_000); // silver 20k -> gold 100k
  assert.equal(silverHalf.tier?.id, 'silver');
  assert.equal(silverHalf.nextTier?.id, 'gold');
  assert.equal(silverHalf.progressPct, 50);
  assert.equal(silverHalf.remainingUsd, 40_000);
  assert.equal(silverHalf.isMaxTier, false);
});

test('top tier shows a full bar and no next tier', () => {
  const top = resolveVipStatus(250_000_000);
  assert.equal(top.tier?.id, 'legend');
  assert.equal(top.nextTier, null);
  assert.equal(top.progressPct, 100);
  assert.equal(top.remainingUsd, 0);
  assert.equal(top.isMaxTier, true);
});

test('an admin grant raises the badge above the earned tier', () => {
  const s = resolveVipStatus(0, 'gold');
  assert.equal(s.tier?.id, 'gold');
  assert.equal(s.earnedTier, null);
  assert.equal(s.isGranted, true);
  assert.equal(s.nextTier?.id, 'platinum');
  assert.equal(s.progressPct, 0); // wager is below the granted tier's floor, never negative
  assert.equal(s.remainingUsd, 500_000);
});

test('an admin grant never lowers an earned tier', () => {
  const s = resolveVipStatus(600_000, 'silver'); // earned platinum
  assert.equal(s.tier?.id, 'platinum');
  assert.equal(s.isGranted, false);
});

test('a grant equal to the earned tier is not reported as granted', () => {
  const s = resolveVipStatus(20_000, 'silver');
  assert.equal(s.tier?.id, 'silver');
  assert.equal(s.isGranted, false);
});

test('invalid overrides are ignored', () => {
  assert.equal(resolveVipStatus(0, 'vip').tier, null);
  assert.equal(resolveVipStatus(0, 123).tier, null);
  assert.equal(isVipTierId('partner'), true);
  assert.equal(isVipTierId('Partner'), false);
});

test('threshold labels are compact', () => {
  assert.equal(formatVipThreshold(10_000), '$10K');
  assert.equal(formatVipThreshold(100_000), '$100K');
  assert.equal(formatVipThreshold(500_000), '$500K');
  assert.equal(formatVipThreshold(1_000_000), '$1M');
  assert.equal(formatVipThreshold(10_000_000), '$10M');
});
