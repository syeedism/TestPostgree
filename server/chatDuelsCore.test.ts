import test from 'node:test';
import assert from 'node:assert/strict';
import { acceptBlockReason, DUEL_GAMES, duelForClient, parseNewDuel, resolveDuel, type Duel } from './chatDuelsCore.ts';

const seq = (...vals: number[]) => {
  let i = 0;
  return (n: number) => {
    const v = vals[i++ % vals.length];
    assert.ok(v >= 0 && v < n, `random ${v} out of 0..${n - 1}`);
    return v;
  };
};

test('menu lists the games in order', () => {
  assert.deepEqual(DUEL_GAMES.map((g) => g.name), ['Coin Flip', 'Dice Duel', 'Rock Paper Scissors', 'High Card']);
});

test('new duel input is checked', () => {
  assert.deepEqual(parseNewDuel({ game: 'coin', stakeUsd: '1.234', pick: 1 }), { game: 'coin', stakeUsd: 1.23, pick: 1 });
  assert.deepEqual(parseNewDuel({ game: 'dice', stakeUsd: 5 }), { game: 'dice', stakeUsd: 5, pick: -1 });
  assert.throws(() => parseNewDuel({ game: 'poker', stakeUsd: 1 }), /Choose a game/);
  assert.throws(() => parseNewDuel({ game: 'dice', stakeUsd: 0.05 }), /Stake/);
  assert.throws(() => parseNewDuel({ game: 'dice', stakeUsd: 101 }), /Stake/);
  assert.throws(() => parseNewDuel({ game: 'rps', stakeUsd: 1, pick: 3 }), /Pick Rock/);
  assert.throws(() => parseNewDuel({ game: 'coin', stakeUsd: 1 }), /Pick Heads/);
});

test('coin flip: the side that lands wins', () => {
  assert.equal(resolveDuel('coin', 0, 1, seq(0)).winner, 'creator');
  assert.equal(resolveDuel('coin', 0, 1, seq(1)).winner, 'opponent');
});

test('dice duel: higher roll wins, equal rolls tie', () => {
  assert.equal(resolveDuel('dice', -1, -1, seq(80, 10)).winner, 'creator');
  assert.equal(resolveDuel('dice', -1, -1, seq(10, 80)).winner, 'opponent');
  assert.equal(resolveDuel('dice', -1, -1, seq(42, 42)).winner, 'tie');
});

test('rock paper scissors rules', () => {
  // 0 rock, 1 paper, 2 scissors
  assert.equal(resolveDuel('rps', 0, 2, seq(0)).winner, 'creator');
  assert.equal(resolveDuel('rps', 1, 0, seq(0)).winner, 'creator');
  assert.equal(resolveDuel('rps', 2, 1, seq(0)).winner, 'creator');
  assert.equal(resolveDuel('rps', 0, 1, seq(0)).winner, 'opponent');
  assert.equal(resolveDuel('rps', 2, 2, seq(0)).winner, 'tie');
});

test('high card: two different cards, rank decides, same rank ties', () => {
  const r = resolveDuel('highcard', -1, -1, seq(51, 0)); // A♣ vs 2♠
  assert.equal(r.winner, 'creator');
  assert.match(r.creatorShows, /A/);
  const tie = resolveDuel('highcard', -1, -1, seq(48, 48)); // A♠ vs A♥ (second index shifts past the first)
  assert.equal(tie.winner, 'tie');
  assert.notEqual(tie.creatorShows, tie.opponentShows);
});

const duel = (over: Partial<Duel> = {}): Duel => ({
  id: 'd1', messageId: 'm1', game: 'rps', stakeUsd: 1, creatorId: 'a', creatorName: 'alice', creatorPick: 2,
  targetId: null, targetName: null, opponentId: null, opponentName: null, opponentPick: -1,
  status: 'open', result: null, createdAt: 0, expiresAt: 1000, settledAt: null, ...over,
});

test('who can accept', () => {
  assert.equal(acceptBlockReason(duel(), 'b', 10), null);
  assert.match(acceptBlockReason(duel(), 'a', 10) || '', /own duel/);
  assert.match(acceptBlockReason(duel({ targetId: 'c', targetName: 'carol' }), 'b', 10) || '', /@carol/);
  assert.equal(acceptBlockReason(duel({ targetId: 'c', targetName: 'carol' }), 'c', 10), null);
  assert.match(acceptBlockReason(duel(), 'b', 1000) || '', /no longer open/);
});

test('a secret pick stays hidden until the result', () => {
  assert.equal(duelForClient(duel()).creatorPick, null);
  assert.equal(duelForClient(duel({ status: 'done' })).creatorPick, 'Scissors');
  assert.equal(duelForClient(duel({ game: 'coin', creatorPick: 0 })).creatorPick, 'Heads');
});
