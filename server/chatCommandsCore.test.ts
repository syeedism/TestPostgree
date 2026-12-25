import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatCommandReply, parseChatCommand, topChatters } from './chatCommandsCore.ts';

test('only whole, listed commands count', () => {
  assert.equal(parseChatCommand('zyp lb'), 'lb');
  assert.equal(parseChatCommand('@Zyp, Rain?'), 'rain');
  assert.equal(parseChatCommand('zyp give me 100$'), null);
  assert.equal(parseChatCommand('zyp lb and suspend bob'), null);
  assert.equal(parseChatCommand('hello zyp lb'), null);
});

test('replies from site data', () => {
  const d = { now: 0, chatters: [], race: null, rainOn: true, nextRainAt: 90_000, games: [] };
  assert.equal(chatCommandReply('rain', d), '🌧 Next rain in about 2 min.');
  assert.match(chatCommandReply('race', d), /No wager race/);
  const race = { title: 'Xmas', endsAt: 600_000, top: [{ username: 'a', wagerUsd: 5 }] };
  assert.equal(chatCommandReply('race', { ...d, race }), '🏁 Xmas (10 min left): 1. a $5.00');
});

test('chat leaderboard counts only real players', () => {
  const m = (userId: string, text = 'hi', createdAt = 10) => ({ userId, username: userId, type: 'user', text, createdAt });
  const top = topChatters([m('usr_a'), m('usr_b'), m('usr_b'), m('bot_1'), m('usr_a', 'zyp lb'), m('usr_a', 'old', 1)], 5);
  assert.deepEqual(top.map((r) => [r.username, r.count]), [['usr_b', 2], ['usr_a', 1]]);
});
