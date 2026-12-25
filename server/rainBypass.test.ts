import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expireRainBypasses, setRainBypass, type BypassUser } from './rainBypass.ts';

test('a timed bypass ends at its time, not before', () => {
  const u: BypassUser = {};
  assert.equal(setRainBypass(u, true, 10, 1000), null);
  assert.equal(u.rainBypassUntil, 1000 + 600_000);
  assert.deepEqual(expireRainBypasses([u], 600_999), []);
  assert.deepEqual(expireRainBypasses([u], 601_000), [u]);
  assert.equal(u.rainBypassRequirements, false);
});

test('no minutes means no end, and switching off clears the time', () => {
  const u: BypassUser = {};
  setRainBypass(u, true, undefined, 0);
  assert.deepEqual(expireRainBypasses([u], 1e15), []);
  setRainBypass(u, true, 5, 0);
  setRainBypass(u, false, 5, 0);
  assert.equal(u.rainBypassUntil, undefined);
});

test('bad times change nothing', () => {
  const u: BypassUser = {};
  for (const m of [-1, 'soon', 525_601]) assert.ok(setRainBypass(u, true, m, 0));
  assert.equal(u.rainBypassRequirements, undefined);
});
