import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesQuery, parseBetLookupInput, publicBetView, rangeForPrefix, uniqueMatches, type LookupSourceBet } from './betLookupCore.ts';

test('reads full ids, their bodies and short ids', () => {
  assert.deepEqual(parseBetLookupInput('bet_1a2b3c4d5e6f78'), { kind: 'full', id: 'bet_1a2b3c4d5e6f78' });
  assert.deepEqual(parseBetLookupInput('  BET_1A2B3C4D5E6F78 '), { kind: 'full', id: 'bet_1a2b3c4d5e6f78' });
  assert.deepEqual(parseBetLookupInput('1a2b3c4d5e6f78'), { kind: 'full', id: 'bet_1a2b3c4d5e6f78' });
  assert.deepEqual(parseBetLookupInput('#1A2B3C4D'), { kind: 'short', prefix: '1a2b3c4d' });
  assert.deepEqual(parseBetLookupInput('# 1a2b3c4d5'), { kind: 'short', prefix: '1a2b3c4d5' });
});

test('turns away input that is not a bet id', () => {
  assert.equal(parseBetLookupInput(''), null);
  assert.equal(parseBetLookupInput('#1A2B'), null);
  assert.equal(parseBetLookupInput('hello world'), null);
  assert.equal(parseBetLookupInput("bet_' OR 1=1"), null);
  assert.equal(parseBetLookupInput('x'.repeat(81)), null);
  assert.equal(parseBetLookupInput(42), null);
});

test('prefix range covers exactly the bets that start with it', () => {
  const { lo, hi } = rangeForPrefix('1a2b3c4d');
  assert.equal(lo, 'bet_1a2b3c4d000000');
  assert.equal(hi, 'bet_1a2b3c4dffffff');
  for (const id of ['bet_1a2b3c4d000000', 'bet_1a2b3c4d9f00aa', 'bet_1a2b3c4dffffff']) {
    assert.ok(id >= lo && id <= hi, id);
    assert.ok(matchesQuery(id, { kind: 'short', prefix: '1a2b3c4d' }));
  }
  assert.ok(!('bet_1a2b3c4e000000' <= hi));
  assert.ok(!matchesQuery('bet_1a2b3c4e000000', { kind: 'short', prefix: '1a2b3c4d' }));
});

const sample: LookupSourceBet = {
  id: 'bet_1a2b3c4d5e6f78',
  userId: 'user-secret',
  username: 'lucky7',
  game: 'originals_dice',
  currency: 'USDT',
  betAmount: 5,
  betUsd: 5,
  multiplier: 2,
  payoutAmount: 10,
  payoutUsd: 10,
  won: true,
  summary: 'Rolled 61.20 over 50.00',
  serverSeedHash: 'abc',
  clientSeed: 'seed',
  nonce: 4,
  gameData: { houseEdge: 1, secretThing: 'x', minesCount: 3 },
  createdAt: 1000,
};

test('public view leaves out the user id and unknown game data, and hides an incognito name', () => {
  const v = publicBetView(sample, { hidePlayer: false });
  assert.equal(v.placedBy, 'lucky7');
  assert.equal(v.serverSeedRevealed, null);
  assert.deepEqual(v.gameData, { houseEdge: 1, minesCount: 3 });
  assert.ok(!('userId' in v));
  assert.ok(!JSON.stringify(v).includes('user-secret'));
  assert.ok(!JSON.stringify(v).includes('secretThing'));
  const hidden = publicBetView(sample, { hidePlayer: true });
  assert.equal(hidden.placedBy, 'Hidden');
  assert.ok(!JSON.stringify(hidden).includes('lucky7'));
});

test('shows the server seed only once revealed', () => {
  assert.equal(publicBetView({ ...sample, serverSeedRevealed: 'deadbeef' }, { hidePlayer: false }).serverSeedRevealed, 'deadbeef');
  assert.equal(publicBetView({ ...sample, serverSeedRevealed: '  ' }, { hidePlayer: false }).serverSeedRevealed, null);
});

test('joins memory and database matches without duplicates, newest first', () => {
  const q = { kind: 'short', prefix: '1a2b3c4d' } as const;
  const a = { id: 'bet_1a2b3c4d000001', createdAt: 1 };
  const b = { id: 'bet_1a2b3c4d000002', createdAt: 5 };
  const other = { id: 'bet_ffffffff000000', createdAt: 9 };
  assert.deepEqual(uniqueMatches([[a, other], [a, b], null], q), [b, a]);
});
