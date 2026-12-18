import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoBetStopReason,
  DEFAULT_AUTO_BET_RULES,
  nextAutoBetAmount,
  sanitizeAutoBetRules,
} from './autoBetRules.ts';

test('reset returns to the base bet after a win or loss', () => {
  assert.equal(nextAutoBetAmount(1, 4, true, DEFAULT_AUTO_BET_RULES), 1);
  assert.equal(nextAutoBetAmount(1, 4, false, DEFAULT_AUTO_BET_RULES), 1);
});

test('increase by N% multiplies the current bet; 0% keeps it unchanged', () => {
  const rules = sanitizeAutoBetRules({ onLossMode: 'increase', onLossPct: 100, onWinMode: 'increase', onWinPct: 0 });
  assert.equal(nextAutoBetAmount(1, 1, false, rules), 2);
  assert.equal(nextAutoBetAmount(1, 2, false, rules), 4);
  assert.equal(nextAutoBetAmount(1, 4, true, rules), 4);
});

test('stop limits trigger on session profit and loss, 0 disables', () => {
  const rules = sanitizeAutoBetRules({ stopOnWin: 10, stopOnLoss: 5 });
  assert.equal(autoBetStopReason(rules, 9.99), null);
  assert.match(autoBetStopReason(rules, 10) ?? '', /Stop on win/);
  assert.match(autoBetStopReason(rules, -5) ?? '', /Stop on loss/);
  assert.equal(autoBetStopReason(DEFAULT_AUTO_BET_RULES, -1000), null);
});

test('sanitize clamps bad input', () => {
  const r = sanitizeAutoBetRules({ onWinPct: -5, onLossPct: 99999, stopOnWin: Number.NaN, onWinMode: 'x' as never });
  assert.equal(r.onWinPct, 0);
  assert.equal(r.onLossPct, 1000);
  assert.equal(r.stopOnWin, 0);
  assert.equal(r.onWinMode, 'reset');
});
