import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAT_GAMES, drawChatGame, potShare, validateChatGame } from './chatGamesCore.ts';

const e = (id: string, option: number) => ({ userId: id, username: id, option });

test('plan limits', () => {
  assert.ok(validateChatGame({ game: 'race', prize_usd: 5 }, 10).ok);
  for (const bad of [
    { game: 'slots', prize_usd: 1 },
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

test('every game can be posted, and a picked game pays one of the picks', () => {
  for (const game of ['coin', 'dice', 'penalty', 'plinko'] as const) {
    assert.ok(validateChatGame({ game, prize_usd: 1 }, 10).ok);
    assert.equal(drawChatGame(game, [e('a', 1)], 1, () => 0).winningOption, 1);
  }
});

test('entry fee: limits, and the pot never pays out more than was paid in', () => {
  const ok = validateChatGame({ game: 'coin', prize_usd: 1, entry_fee_usd: 0.5 }, 10);
  assert.equal(ok.ok && ok.plan.entryFeeUsd, 0.5);
  assert.equal(validateChatGame({ game: 'coin', prize_usd: 1, entry_fee_usd: -1 }, 10).ok, false);
  assert.equal(validateChatGame({ game: 'coin', prize_usd: 1, entry_fee_usd: 11 }, 10).ok, false);
  assert.equal(potShare(1, 10, 3), 3.3333);
  assert.ok(potShare(0.1, 7, 3) * 3 <= 0.7);
  assert.equal(potShare(1, 5, 0), 0);
});

test('each listed game pays a picked choice, including the last one', () => {
  for (const [game, info] of Object.entries(CHAT_GAMES)) {
    if (!info.options) continue;
    const r = drawChatGame(game as keyof typeof CHAT_GAMES, [e('a', info.options - 1)], 1, () => 0);
    assert.equal(r.winningOption, info.options - 1, game);
    assert.equal(r.winners.length, 1, game);
  }
});
