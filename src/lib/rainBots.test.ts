import assert from 'node:assert/strict';
import test from 'node:test';
import { pickRainBotCount, pickRainBotShareUsd, resolveRainBotSettings } from './rainBots.ts';

test('balance and wager are configured independently', () => {
  const cfg = { botBalanceRainMinCount: 3, botBalanceRainMaxCount: 3, botBalanceRainShareMinUsd: 1, botBalanceRainShareMaxUsd: 1, botWagerRainMaxCount: 20 };
  const b = resolveRainBotSettings(cfg, 'balance');
  const w = resolveRainBotSettings(cfg, 'wager');
  assert.deepEqual([b.minCount, b.maxCount, b.shareMinUsd, b.shareMaxUsd], [3, 3, 1, 1]);
  assert.deepEqual([w.minCount, w.maxCount, w.shareMinUsd, w.shareMaxUsd], [10, 20, 0.2, 0.7]);
  assert.equal(pickRainBotCount(b), 3);
  assert.equal(pickRainBotShareUsd(b), 1);
});
test('max is never below min; picks stay in range', () => {
  const s = resolveRainBotSettings({ botWagerRainMinCount: 8, botWagerRainMaxCount: 2, botWagerRainShareMinUsd: 2, botWagerRainShareMaxUsd: 1 }, 'wager');
  assert.equal(s.maxCount, 8);
  assert.equal(s.shareMaxUsd, 2);
  for (let i = 0; i < 50; i++) {
    const c = pickRainBotCount(resolveRainBotSettings({}, 'balance'));
    assert.ok(c >= 10 && c <= 15);
    const u = pickRainBotShareUsd(resolveRainBotSettings({}, 'balance'));
    assert.ok(u >= 0.2 && u <= 0.7);
  }
  assert.equal(resolveRainBotSettings({ botWagerRainMinCount: 0, botWagerRainMaxCount: 0 }, 'wager').maxCount, 0);
});
