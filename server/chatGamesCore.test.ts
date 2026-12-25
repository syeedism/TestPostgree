import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawChatGame, validateChatGame } from './chatGamesCore.ts';

const e = (id: string, option: number) => ({ userId: id, username: id, option });

test('plan limits', () => {
  assert.ok(validateChatGame({ game: 'race', prize_usd: 5 }, 10).ok);
  for (const bad of [
    { game: 'dice', prize_usd: 1 },
    { game: 'toString', prize_usd: 1 },
    { game: 'race', prize_usd: 11 },
    { game: 'race', prize_usd: 0 },
    { game: 'race', prize_usd: 'x' },
    { game: 'race', prize_usd: 1, seconds: 5 },
    { game: 'race', prize_usd: 1, wager_multiplier: -1 },
  ]) assert.equal(validateChatGame(bad, 10).ok, false, JSON.stringify(bad));
});

test('winners share the prize and never more than the prize', () => {
  const r = drawChatGame('race', [e('a', 2), e('b', 2), e('c', 2)], 1, () => 0);
  assert.equal(r.winners.length, 3);
  assert.equal(r.shareUsd, 0.3333);
  assert.ok(r.shareUsd * 3 <= 1);
});

test('only a picked option can win; wheel has one winner; nobody = no payout', () => {
  const entries = [e('a', 1), e('b', 3)];
  for (let i = 0; i < 2; i++) assert.ok([1, 3].includes(drawChatGame('chest', entries, 2, () => i).winningOption));
  const w = drawChatGame('wheel', entries, 2, () => 1);
  assert.deepEqual(w.winners, [entries[1]]);
  assert.equal(w.shareUsd, 2);
  assert.deepEqual(drawChatGame('wheel', [], 2, () => 0).winners, []);
});
