import test from 'node:test';
import assert from 'node:assert/strict';
import { familyKey, splitSimilar } from './similarGames.ts';

test('family key: edition words, numbers and small words do not count', () => {
  assert.equal(familyKey('Big Bass Bonanza'), 'big bass');
  assert.equal(familyKey('Big Bass Xmas Xtreme'), 'big bass');
  assert.equal(familyKey('Sweet Bonanza 1000'), 'sweet bonanza');
  assert.equal(familyKey('Sweet Bonanza Xmas'), 'sweet bonanza');
  assert.equal(familyKey('Book of Dead'), 'book dead');
  assert.notEqual(familyKey('Book of Ra Deluxe'), familyKey('Book of Dead'));
  assert.equal(familyKey('Gates of Olympus 1000'), familyKey('Gates of Olympus'));
  assert.equal(familyKey('Plinko'), 'plinko');
});

test('split: one per family stays unique, the rest go to archive and none are lost', () => {
  const games = [
    { slug: 'a', name: 'Big Bass Splash' },
    { slug: 'b', name: 'Big Bass Bonanza', featured: true },
    { slug: 'c', name: 'Big Bass Xmas Xtreme' },
    { slug: 'd', name: 'Plinko', thumbnail: 'p.png' },
    { slug: 'e', name: 'Plinko X', thumbnail: 'q.png' },
    { slug: 'f', name: 'Drop Ball', thumbnail: 'p.png' },
    { slug: 'g', name: 'Mines' },
  ];
  const { unique, archive } = splitSimilar(games);
  assert.deepEqual(unique.map((g) => g.slug), ['b', 'd', 'g']);
  assert.deepEqual(archive.map((g) => [g.slug, g.similarTo]), [
    ['a', 'Big Bass Bonanza'],
    ['c', 'Big Bass Bonanza'],
    ['e', 'Plinko'],
    ['f', 'Plinko'],
  ]);
  assert.equal(unique.length + archive.length, games.length);
});
