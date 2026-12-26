import test from 'node:test';
import assert from 'node:assert/strict';
import { ADMIN_RAIN_DEFAULTS, adminRainShare, sanitizeAdminRainSettings } from './adminRain.ts';

test('admin rain settings are clamped and defaulted', () => {
  assert.deepEqual(sanitizeAdminRainSettings({}), ADMIN_RAIN_DEFAULTS);
  const s = sanitizeAdminRainSettings({ potUsd: '25.556', durationMinutes: 0, minBalanceUsd: -5, minWagerUsd: 100, lookbackDays: 999, minOdd: 0.5, maxJoiners: 3.6, title: '  Weekend   bonus  ' });
  assert.deepEqual(s, { potUsd: 25.56, durationMinutes: 1, minBalanceUsd: 0, minWagerUsd: 100, lookbackDays: 365, minOdd: 1.01, maxJoiners: 4, title: 'Weekend bonus' });
  assert.equal(sanitizeAdminRainSettings({ potUsd: 1e9 }).potUsd, 10_000);
  assert.equal(sanitizeAdminRainSettings({ title: 'x'.repeat(90) }).title.length, 60);
});

test('equal shares never add up to more than the pot', () => {
  assert.equal(adminRainShare(10, 0), 0);
  assert.equal(adminRainShare(10, 4), 2.5);
  for (const n of [3, 7, 9, 13]) assert.ok(adminRainShare(10, n) * n <= 10 + 1e-9, String(n));
});
