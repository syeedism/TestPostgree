import test from 'node:test';
import assert from 'node:assert/strict';
import { isGameId, MAX_FAVORITES, recentGames, setFavorite, useMyGamesMemoryOnly } from './myGames.ts';

useMyGamesMemoryOnly();

test('recently played lists each game once, newest first', () => {
  const bets = [
    { game: 'originals_dice', createdAt: 1 },
    { game: 'originals_mines', createdAt: 5 },
    { game: 'originals_dice', createdAt: 9 },
    { game: 'poker', createdAt: 3 },
  ];
  assert.deepEqual(recentGames(bets as never), ['originals_dice', 'originals_mines', 'poker']);
  assert.deepEqual(recentGames(bets as never, 2), ['originals_dice', 'originals_mines']);
});

test('favorites add, remove and stay unique', async () => {
  assert.deepEqual(await setFavorite('u1', 'originals_dice', true), ['originals_dice']);
  assert.deepEqual(await setFavorite('u1', 'originals_mines', true), ['originals_mines', 'originals_dice']);
  assert.deepEqual(await setFavorite('u1', 'originals_dice', true), ['originals_mines', 'originals_dice']);
  assert.deepEqual(await setFavorite('u1', 'originals_mines', false), ['originals_dice']);
  await assert.rejects(setFavorite('u1', 'bad id!', true), /Unknown game/);
});

test('favorites have a cap', async () => {
  for (let i = 0; i < MAX_FAVORITES; i++) await setFavorite('u2', `game_${i}`, true);
  await assert.rejects(setFavorite('u2', 'one_more', true), /up to/);
  assert.ok(isGameId('originals_dice') && !isGameId('../x'));
});
