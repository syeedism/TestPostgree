import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatBetUsd,
  formatMultiplier,
  gameDisplayName,
  isBigWin,
  isSharedBetMeta,
  shortBetId,
} from './betDisplay.ts';

const bet = (o: Partial<Parameters<typeof isBigWin>[0]>) => ({
  id: 'bet_x',
  game: 'dice',
  multiplier: 2,
  betUsd: 10,
  payoutUsd: 20,
  won: true,
  ...o,
});

test('big win: payout threshold, multiplier threshold, and losses never count', () => {
  assert.equal(isBigWin(bet({ payoutUsd: 99.99 })), false);
  assert.equal(isBigWin(bet({ payoutUsd: 100 })), true);
  assert.equal(isBigWin(bet({ multiplier: 150, payoutUsd: 25 })), true);
  assert.equal(isBigWin(bet({ multiplier: 150, payoutUsd: 5 })), false);
  assert.equal(isBigWin(bet({ payoutUsd: 5000, won: false })), false);
});

test('formatting helpers', () => {
  assert.equal(shortBetId('bet_1a2b3c4d5e6f78'), '#1A2B3C4D');
  assert.equal(formatMultiplier(2.5), '2.50x');
  assert.equal(formatMultiplier(1234.5), '1235x');
  assert.equal(formatMultiplier(NaN), '0.00x');
  assert.equal(formatBetUsd(1234.5), '$1,234.50');
  assert.equal(gameDisplayName('sands_of_amun'), 'Sands of Amun');
  assert.equal(gameDisplayName('new_game'), 'New Game');
});

test('shared bet meta validation rejects malformed data', () => {
  const ok = { betId: 'bet_1', placedBy: 'a', game: 'dice', multiplier: 2, betUsd: 1, payoutUsd: 2, won: true, placedAt: 1 };
  assert.equal(isSharedBetMeta(ok), true);
  assert.equal(isSharedBetMeta({ ...ok, multiplier: '2' }), false);
  assert.equal(isSharedBetMeta(null), false);
  assert.equal(isSharedBetMeta('x'), false);
});

import { isHighRollerBet, isLuckyWinBet } from './betDisplay.ts';

test('high roller is a bet of $50 or more', () => {
  assert.equal(isHighRollerBet({ betUsd: 50 }), true);
  assert.equal(isHighRollerBet({ betUsd: 49.99 }), false);
});

test('lucky win needs a win at 50x or more', () => {
  assert.equal(isLuckyWinBet({ won: true, multiplier: 50 }), true);
  assert.equal(isLuckyWinBet({ won: true, multiplier: 49.9 }), false);
  assert.equal(isLuckyWinBet({ won: false, multiplier: 80 }), false);
});
