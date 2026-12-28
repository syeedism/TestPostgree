import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  deriveFloats,
  evaluateBaccaratCardValue,
  evaluateBlackjackHand,
  evaluateVideoPokerHand,
  generateCrashPoint,
  generateDiamondsHand,
  generateKenoDraw,
  generateMinesGrid,
  generatePlinkoPath,
  generateRouletteNumber,
  generateSlotSpin,
  generateTowerRows,
  rollDiceResult,
  rollLimboResult,
  shuffleDeck,
} from './provablyFair.ts';
import { getDiceMultiplier, getMinesMultiplier, PLINKO_MULTIPLIERS } from './payouts.ts';
import { ORIGINALS_CATALOG } from './catalog.ts';

const nodeHmac = (key: string, message: string): string =>
  crypto.createHmac('sha256', key).update(message).digest('hex');

test('catalog includes all 31 Ox Originals with unique slugs', () => {
  assert.equal(ORIGINALS_CATALOG.length, 31);
  const unique = new Set(ORIGINALS_CATALOG.map((g) => g.slug));
  assert.equal(unique.size, 31);
});

test('deriveFloats is deterministic and bounded in [0, 1)', () => {
  const a = deriveFloats(nodeHmac, 'server-1', 'client-1', 0, 20);
  const b = deriveFloats(nodeHmac, 'server-1', 'client-1', 0, 20);
  assert.deepEqual(a, b);
  assert.equal(a.length, 20);
  for (const v of a) {
    assert.ok(v >= 0 && v < 1, `Expected [0,1), got ${v}`);
  }
});

test('dice roll is deterministic and in [0, 100]', () => {
  const r1 = rollDiceResult(nodeHmac, 'seed-a', 'cli-a', 42);
  const r2 = rollDiceResult(nodeHmac, 'seed-a', 'cli-a', 42);
  assert.equal(r1, r2);
  assert.ok(r1 >= 0 && r1 <= 100);
});

test('dice multiplier respects 1% house edge', () => {
  assert.equal(getDiceMultiplier(49.5, 0.01), 2);
  assert.ok(getDiceMultiplier(10, 0.01) > 9.8 && getDiceMultiplier(10, 0.01) <= 9.9);
});

test('mines generator produces unique sorted positions and accurate multipliers', () => {
  const mines = generateMinesGrid(nodeHmac, 'srv', 'cli', 7, 5);
  assert.equal(mines.length, 5);
  assert.equal(new Set(mines).size, 5);
  for (const pos of mines) {
    assert.ok(pos >= 0 && pos < 25);
  }
  assert.equal(getMinesMultiplier(3, 0, 0.01), 1);
  const m1 = getMinesMultiplier(3, 1, 0.01);
  assert.ok(Math.abs(m1 - (0.99 / (22 / 25))) < 0.001);
});

test('plinko path length matches rows and bucket matches right turns', () => {
  const res = generatePlinkoPath(nodeHmac, 'srv', 'cli', 3, 12, 'high');
  assert.equal(res.path.length, 12);
  assert.equal(res.bucket, res.path.reduce((a, b) => a + b, 0));
  assert.equal(res.multiplier, PLINKO_MULTIPLIERS.high[12][res.bucket]);
});

test('limbo and crash points are always >= 1.00', () => {
  for (let n = 0; n < 50; n++) {
    assert.ok(rollLimboResult(nodeHmac, 'srv', 'cli', n) >= 1);
    assert.ok(generateCrashPoint(nodeHmac, 'srv', 'cli', n) >= 1);
  }
});

test('keno draws 10 unique numbers between 1 and 40', () => {
  const draw = generateKenoDraw(nodeHmac, 'srv', 'cli', 9);
  assert.equal(draw.length, 10);
  assert.equal(new Set(draw).size, 10);
  for (const num of draw) {
    assert.ok(num >= 1 && num <= 40);
  }
});

test('tower rows match configured mine counts', () => {
  const rows = generateTowerRows(nodeHmac, 'srv', 'cli', 2, 'medium');
  assert.equal(rows.length, 9);
  for (const row of rows) {
    assert.equal(row.length, 1);
    assert.ok(row[0] >= 0 && row[0] < 3);
  }
});

test('roulette number is in [0, 36]', () => {
  for (let n = 0; n < 40; n++) {
    const r = generateRouletteNumber(nodeHmac, 'srv', 'cli', n);
    assert.ok(r >= 0 && r <= 36);
  }
});

test('deck shuffle keeps 52 unique cards', () => {
  const deck = shuffleDeck(nodeHmac, 'srv', 'cli', 11);
  assert.equal(deck.length, 52);
  assert.equal(new Set(deck.map((c) => `${c.rank}${c.suit}`)).size, 52);
});

test('blackjack evaluates soft aces and blackjacks accurately', () => {
  const bj = evaluateBlackjackHand([
    { rank: 14, suit: 'S', label: 'A' },
    { rank: 13, suit: 'H', label: 'K' },
  ]);
  assert.equal(bj.value, 21);
  assert.equal(bj.isBlackjack, true);

  const soft = evaluateBlackjackHand([
    { rank: 14, suit: 'S', label: 'A' },
    { rank: 6, suit: 'H', label: '6' },
    { rank: 9, suit: 'D', label: '9' },
  ]);
  assert.equal(soft.value, 16);
  assert.equal(soft.isBust, false);
});

test('video poker identifies Royal Flush and Jacks or Better', () => {
  const royal = evaluateVideoPokerHand([
    { rank: 10, suit: 'H', label: '10' },
    { rank: 11, suit: 'H', label: 'J' },
    { rank: 12, suit: 'H', label: 'Q' },
    { rank: 13, suit: 'H', label: 'K' },
    { rank: 14, suit: 'H', label: 'A' },
  ]);
  assert.equal(royal.hand, 'royal_flush');
  assert.equal(royal.multiplier, 800);

  const pairJ = evaluateVideoPokerHand([
    { rank: 11, suit: 'H', label: 'J' },
    { rank: 11, suit: 'S', label: 'J' },
    { rank: 3, suit: 'D', label: '3' },
    { rank: 7, suit: 'C', label: '7' },
    { rank: 9, suit: 'H', label: '9' },
  ]);
  assert.equal(pairJ.hand, 'jacks_or_better');
});

test('diamonds, baccarat, and slots return valid outputs', () => {
  const d = generateDiamondsHand(nodeHmac, 'srv', 'cli', 5);
  assert.equal(d.gems.length, 5);
  assert.ok(d.multiplier >= 0);

  assert.equal(evaluateBaccaratCardValue({ rank: 10, suit: 'S', label: '10' }), 0);
  assert.equal(evaluateBaccaratCardValue({ rank: 14, suit: 'H', label: 'A' }), 1);

  const slot = generateSlotSpin(nodeHmac, 'srv', 'cli', 1, 'blue-samurai');
  assert.equal(slot.grid.length, 5);
  assert.equal(slot.grid[0].length, 3);
  assert.ok(slot.multiplier >= 0);
});
