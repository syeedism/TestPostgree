import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bonusCap } from './bonusCap.ts';

test('no code cap keeps the old behaviour', () => {
  assert.equal(bonusCap(0, 0, 0), 0);
  assert.equal(bonusCap(undefined, 20, undefined), 20);
  assert.equal(bonusCap(50, 20, 0), 50);
});

test('a cash code cap only ever lowers the limit', () => {
  assert.equal(bonusCap(0, 0, 10), 10);
  assert.equal(bonusCap(50, 0, 10), 10);
  assert.equal(bonusCap(0, 5, 10), 5);
});
