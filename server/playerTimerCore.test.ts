import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validatePlayerTimer } from './playerTimerCore.ts';

test('builds a timer that ends after the given minutes', () => {
  const v = validatePlayerTimer({ message: ' Verify your account ', minutes: 90 }, 1000);
  assert.ok(v.ok);
  assert.deepEqual(v.timer, { title: 'Notice', message: 'Verify your account', endsAt: 1000 + 90 * 60_000, createdAt: 1000 });
});

test('rejects an empty notice and times outside 1 minute to 30 days', () => {
  assert.equal(validatePlayerTimer({ message: '', minutes: 5 }, 0).ok, false);
  for (const minutes of [0, -1, 'soon', 43_201]) {
    assert.equal(validatePlayerTimer({ message: 'x', minutes }, 0).ok, false);
  }
});

test('rejects text that is too long', () => {
  assert.equal(validatePlayerTimer({ message: 'x'.repeat(301), minutes: 5 }, 0).ok, false);
  assert.equal(validatePlayerTimer({ title: 'x'.repeat(61), message: 'x', minutes: 5 }, 0).ok, false);
});
