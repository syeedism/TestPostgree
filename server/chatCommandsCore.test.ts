import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatCommandReply, isPersonalCommand, parseChatCommand, personalCommandReply, topChatters } from './chatCommandsCore.ts';

test('new commands: duels in public, account commands only for the asker', () => {
  assert.equal(parseChatCommand('zyp balance'), 'balance');
  assert.equal(parseChatCommand('zyp bal'), 'balance');
  assert.equal(parseChatCommand('zyp kyc'), 'kyc');
  assert.equal(parseChatCommand('zyp wager'), 'wager');
  assert.equal(parseChatCommand('zyp duels'), 'duels');
  assert.ok(isPersonalCommand('balance') && isPersonalCommand('kyc') && isPersonalCommand('wager') && isPersonalCommand('vip'));
  assert.ok(!isPersonalCommand('lb') && !isPersonalCommand('duels'));
  const d = { mainUsd: 12.5, bonusUsd: 0, rainUsd: 1, kycStatus: 'pending' as const, wagerCompletedUsd: 300, bonusWagerRemainingUsd: 20, vipTier: 'Bronze', nextVipTier: 'Silver', usdToNextVip: 700 };
  assert.equal(personalCommandReply('balance', d), 'Your balance: Main $12.50, Bonus $0.00, Rain $1.00. Only you can see this.');
  assert.match(personalCommandReply('kyc', d), /under review/);
  assert.match(personalCommandReply('wager', d), /\$300\.00 in total\. \$20\.00 wager is left/);
  assert.match(personalCommandReply('vip', d), /You are Bronze\. Wager \$700\.00 more to reach Silver/);
  const base = { now: 0, chatters: [], race: null, rainOn: false, nextRainAt: 0, games: [] };
  assert.match(chatCommandReply('duels', { ...base, duels: ['Coin Flip $1.00 by @a'] }), /Open duels: Coin Flip/);
  assert.match(chatCommandReply('duels', base), /No open duels/);
});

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
