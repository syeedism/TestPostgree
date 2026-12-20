import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  VIP_TRANSFER_TIERS,
  generateChallengeMultiplier,
  isChallengeFresh,
  meetsMinDeposit,
  platformAccountKey,
  tierInfo,
  toPlayerView,
  validateBetslipImage,
  validateSubmission,
} from './vipTransfersCore.ts';

const PNG = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8]).toString('base64')}`;
const JPG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]).toString('base64')}`;

test('tiers match the product spec', () => {
  assert.deepEqual(
    VIP_TRANSFER_TIERS.map((t) => [t.wagerUsd, t.rewardUsd]),
    [
      [1000, 20],
      [5000, 100],
      [10000, 250],
    ]
  );
  assert.equal(tierInfo(2)?.rewardUsd, 100);
  assert.equal(tierInfo('3')?.wagerUsd, 10000);
  assert.equal(tierInfo(4), null);
  assert.equal(tierInfo('x'), null);
});

test('minimum $20 deposit gate', () => {
  assert.equal(meetsMinDeposit(19.99), false);
  assert.equal(meetsMinDeposit(20), true);
  assert.equal(meetsMinDeposit(250), true);
  assert.equal(meetsMinDeposit(Number.NaN), false);
});

test('challenge multiplier is 1.50x-25.00x with two decimals', () => {
  assert.equal(generateChallengeMultiplier((min) => min), 1.5);
  assert.equal(generateChallengeMultiplier((_min, max) => max - 1), 25);
  for (let i = 0; i < 200; i++) {
    const m = generateChallengeMultiplier((min, max) => min + Math.floor(Math.random() * (max - min)));
    assert.ok(m >= 1.5 && m <= 25);
    assert.equal(Math.round(m * 100) / 100, m);
  }
});

test('challenge freshness', () => {
  const now = 10_000_000_000;
  assert.equal(isChallengeFresh(now - 60_000, now), true);
  assert.equal(isChallengeFresh(now - 8 * 24 * 3600_000, now), false);
});

test('image validation checks real magic bytes', () => {
  assert.equal(validateBetslipImage(PNG).ok, true);
  assert.equal(validateBetslipImage(JPG).ok, true);
  const fakePng = `data:image/png;base64,${Buffer.from('<script>alert(1)</script>').toString('base64')}`;
  assert.equal(validateBetslipImage(fakePng).ok, false);
  assert.equal(validateBetslipImage('data:image/svg+xml;base64,PHN2Zz4=').ok, false);
  assert.equal(validateBetslipImage('https://evil.test/x.png').ok, false);
  assert.equal(validateBetslipImage(undefined).ok, false);
  assert.equal(validateBetslipImage(`data:image/png;base64,${'A'.repeat(3_600_000)}`).ok, false);
});

test('submission validation', () => {
  const good = validateSubmission({
    platformName: '  Stake  ',
    platformUsername: 'bigfish\n99',
    claimedWagerUsd: '12345.678',
    tier: 2,
    betslipImage: PNG,
  });
  assert.equal(good.ok, true);
  if (good.ok) {
    assert.equal(good.value.platformName, 'Stake');
    assert.equal(good.value.platformUsername, 'bigfish 99');
    assert.equal(good.value.claimedWagerUsd, 12345.68);
    assert.equal(good.value.tier, 2);
  }
  const base = { platformName: 'Stake', platformUsername: 'bob', claimedWagerUsd: 100, tier: 1, betslipImage: PNG };
  assert.equal(validateSubmission({ ...base, platformName: '' }).ok, false);
  assert.equal(validateSubmission({ ...base, platformUsername: 'a' }).ok, false);
  assert.equal(validateSubmission({ ...base, claimedWagerUsd: 0 }).ok, false);
  assert.equal(validateSubmission({ ...base, claimedWagerUsd: 'abc' }).ok, false);
  assert.equal(validateSubmission({ ...base, tier: 9 }).ok, false);
  assert.equal(validateSubmission({ ...base, betslipImage: '' }).ok, false);
});

test('same platform account maps to one key regardless of case/spacing', () => {
  assert.equal(platformAccountKey('Stake.com', 'Big_Fish'), platformAccountKey(' stake com', 'bigfish'));
  assert.notEqual(platformAccountKey('Stake', 'a1'), platformAccountKey('Roobet', 'a1'));
});

test('player view hides the image and unreviewed notes', () => {
  const v = toPlayerView({
    id: 'v1',
    userId: 'u',
    username: 'bob',
    status: 'pending',
    challengeMultiplier: 3.2,
    challengeIssuedAt: 0,
    adminNote: 'internal',
    betslipImage: PNG,
  });
  assert.equal('betslipImage' in v, false);
  assert.equal(v.adminNote, null);
});
