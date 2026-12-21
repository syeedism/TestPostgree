import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveSingleShot } from './originalsSingleShot.ts';

// Needs the app's TS resolver (tsx), like server/originalsStepwise.test.ts.
test('server resolver scales payout by the house edge and keeps replay out of data', () => {
  const hex = 'ab'.repeat(32);
  const edge6 = resolveSingleShot('studio-slot', hex, {}, 6);
  const edge0 = resolveSingleShot('studio-slot', hex, {}, 0);
  assert.ok(Number.isFinite(edge6.multiplier));
  assert.ok(edge6.replay && !('replay' in edge6.data));
  if (edge6.multiplier > 0) assert.ok(edge0.multiplier > edge6.multiplier);
  const again = resolveSingleShot('studio-slot', hex, {}, 6);
  assert.equal(again.multiplier, edge6.multiplier);
});
