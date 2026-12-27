import test from 'node:test';
import assert from 'node:assert/strict';
import { addWinner, betQualifies, challengeForClient, parseNewChallenge, settleStatus, type Challenge, type SettledBet } from './challengesCore.ts';

const now = 1_800_000_000_000;
const known = (id: string) => id === 'originals_dice' || id === 'mines';

function make(over: Partial<Challenge> = {}): Challenge {
  return {
    id: 'ch1',
    game: 'originals_dice',
    targetMultiplier: 100,
    minBetUsd: 0.2,
    prizeUsd: 50,
    wagerMult: 0,
    maxWinners: 2,
    startsAt: now - 1000,
    endsAt: null,
    status: 'active',
    createdAt: now - 1000,
    createdBy: 'admin',
    winners: [],
    ...over,
  };
}

const bet = (over: Partial<SettledBet> = {}): SettledBet => ({
  id: 'bet_1',
  userId: 'u1',
  username: 'lucky7',
  game: 'originals_dice',
  multiplier: 120,
  betUsd: 0.5,
  won: true,
  walletType: 'main',
  createdAt: now,
  ...over,
});

test('a winning bet at or above the target with the minimum bet qualifies', () => {
  const c = make();
  assert.ok(betQualifies(c, bet(), false, now));
  assert.ok(betQualifies(c, bet({ multiplier: 100, betUsd: 0.2 }), false, now));
});

test('bets that miss any rule do not qualify', () => {
  const c = make();
  assert.ok(!betQualifies(c, bet({ multiplier: 99.99 }), false, now));
  assert.ok(!betQualifies(c, bet({ betUsd: 0.19 }), false, now));
  assert.ok(!betQualifies(c, bet({ game: 'mines' }), false, now));
  assert.ok(!betQualifies(c, bet({ walletType: 'bonus' }), false, now));
  assert.ok(!betQualifies(c, bet({ won: false }), false, now));
  assert.ok(!betQualifies(c, bet(), true, now), 'admins cannot win');
  assert.ok(!betQualifies(c, bet({ createdAt: now - 5000 }), false, now), 'bet before the start');
  assert.ok(!betQualifies(make({ endsAt: now }), bet(), false, now), 'after the end');
});

test('each player wins once and the challenge ends when full', () => {
  const c = make();
  addWinner(c, bet(), now);
  assert.ok(!betQualifies(c, bet({ id: 'bet_2' }), false, now), 'same player again');
  assert.ok(betQualifies(c, bet({ id: 'bet_3', userId: 'u2', username: 'b' }), false, now));
  addWinner(c, bet({ id: 'bet_3', userId: 'u2', username: 'b' }), now);
  assert.equal(c.status, 'ended');
  assert.ok(!betQualifies(c, bet({ id: 'bet_4', userId: 'u3' }), false, now));
});

test('a challenge past its end time ends', () => {
  const c = make({ endsAt: now + 10 });
  assert.equal(settleStatus(c, now), false);
  assert.equal(settleStatus(c, now + 10), true);
  assert.equal(c.status, 'ended');
});

test('admin form is checked', () => {
  const ok = parseNewChallenge({ game: 'mines', targetMultiplier: '50', minBetUsd: 1, prizeUsd: 25, maxWinners: 3, durationHours: 24 }, known);
  assert.equal(ok.targetMultiplier, 50);
  assert.equal(ok.maxWinners, 3);
  assert.equal(ok.durationMs, 24 * 3600_000);
  assert.equal(ok.wagerMult, 0);
  assert.throws(() => parseNewChallenge({ game: 'nope', targetMultiplier: 2, minBetUsd: 1, prizeUsd: 1 }, known), /Choose a game/);
  assert.throws(() => parseNewChallenge({ game: 'mines', targetMultiplier: 1, minBetUsd: 1, prizeUsd: 1 }, known), /Target/);
  assert.throws(() => parseNewChallenge({ game: 'mines', targetMultiplier: 2, minBetUsd: 1, prizeUsd: 20000 }, known), /Prize/);
  assert.throws(() => parseNewChallenge({ game: 'mines', targetMultiplier: 2, minBetUsd: 1, prizeUsd: 5, maxWinners: 1.5 }, known), /prizes/);
});

test('players see no user ids, and incognito winners show as Hidden', () => {
  const c = make();
  addWinner(c, bet(), now);
  const view = challengeForClient(c, (id) => id === 'u1');
  assert.equal(view.winners[0].username, 'Hidden');
  assert.equal(view.spotsLeft, 1);
  assert.ok(!JSON.stringify(view).includes('"u1"'));
});
