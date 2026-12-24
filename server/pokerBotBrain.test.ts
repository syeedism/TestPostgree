import test from 'node:test';
import assert from 'node:assert/strict';
import { chenScore, decideBotAction, estimateEquity, type BotView } from './pokerBotBrain.ts';

const suits = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' } as const;
const ranks: Record<string, number> = { A: 14, K: 13, Q: 12, J: 11, T: 10 };
const cards = (text: string) =>
  text.split(' ').map((c) => ({ rank: (ranks[c[0]] ?? Number(c[0])) as never, suit: suits[c[1] as 's'] }));
const style = { tight: 0.6, aggression: 0.6, bluff: 0.05 };
const view = (over: Partial<BotView>): BotView => ({
  hole: cards('As Ah'), board: [], pot: 1.5, stack: 100, currentBet: 0, highestBet: 1,
  minRaiseTo: 2, bigBlind: 1, opponents: 3, position: 0.5, allInOrFold: false, ...over,
});

test('starting hand scores', () => {
  assert.equal(chenScore(cards('As Ah')), 20);
  assert.equal(chenScore(cards('As Ks')), 12);
  assert.ok(chenScore(cards('7s 2h')) <= 0);
});

test('equity matches known odds', () => {
  const aces = estimateEquity(cards('As Ah'), [], 1, 4000);
  assert.ok(aces > 0.82 && aces < 0.88, `aces ${aces}`);
  assert.equal(estimateEquity(cards('As Ks'), cards('Qs Js Ts'), 3, 200), 1);
});

test('raises aces, folds trash to a raise, never folds when it can check', () => {
  for (let i = 0; i < 50; i++) {
    assert.ok(['raise', 'all_in'].includes(decideBotAction(view({ highestBet: 3, minRaiseTo: 5 }), style).action));
    assert.equal(decideBotAction(view({ hole: cards('7s 2h'), highestBet: 6 }), style).action, 'fold');
    const free = decideBotAction(view({ hole: cards('7s 2h'), board: cards('Kd 9c 4h'), highestBet: 0 }), style);
    assert.notEqual(free.action, 'fold');
  }
});

test('folds a missed hand to a big bet and goes on with the nuts', () => {
  const board = cards('Kd 9c 4h');
  const spot = { board, pot: 30, highestBet: 20, minRaiseTo: 40 };
  assert.equal(decideBotAction(view({ ...spot, hole: cards('7s 2h') }), style).action, 'fold');
  assert.notEqual(decideBotAction(view({ ...spot, hole: cards('Ks Kh') }), style).action, 'fold');
});

test('raise sizes stay legal; all-in-or-fold only does those', () => {
  for (let i = 0; i < 200; i++) {
    const d = decideBotAction(view({ hole: cards('Ks Kh'), stack: 40, highestBet: 3, minRaiseTo: 5 }), style);
    if (d.raiseTo !== undefined) assert.ok(d.raiseTo >= 5 && d.raiseTo <= 40);
    const a = decideBotAction(view({ allInOrFold: true }), style).action;
    assert.ok(a === 'all_in' || a === 'fold');
  }
});
