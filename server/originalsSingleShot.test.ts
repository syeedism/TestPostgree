import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { SINGLE_SHOT_GAMES } from '../src/lib/originalsSingleShot.ts';
import { resolveSingleShot } from './originalsSingleShot.ts';

const hexAt = (i: number) => crypto.createHash('sha256').update(`seed:${i}`).digest('hex');

function rtp(kitId: string, params: unknown, edge: number, n = 40000): number {
  let sum = 0;
  for (let i = 0; i < n; i++) sum += resolveSingleShot(kitId, hexAt(i), params, edge).multiplier;
  return sum / n;
}

// Low/medium-variance plays only, so a 40k-round sample stays well inside the tolerance.
const RTP_CASES: [string, unknown][] = [
  ['limbo', { targetMultiplier: 2 }],
  ['wheel', { risk: 'low', segments: 10 }],
  ['wheel', { risk: 'medium', segments: 20 }],
  ['keno', { picks: [1, 2, 3, 4, 5], risk: 'classic' }],
  ['keno', { picks: [3, 9, 14, 22, 31, 40, 7], risk: 'high' }],
  ['plinko', { risk: 'low', rows: 8 }],
  ['plinko', { risk: 'medium', rows: 12 }],
  ['slide', { target: 2.5 }],
  ['flip', { side: 'tails' }],
  ['rock-paper-scissors', { throw: 'paper' }],
  ['trenball', { bucket: 'green' }],
  ['darts', { difficulty: 'easy' }],
  ['darts', { difficulty: 'medium' }],
  ['russian-roulette', { bullets: 3 }],
  ['dragon-slayer', { stance: 'safe' }],
  ['packs', { tier: 'bronze' }],
  ['packs', { tier: 'standard' }],
  ['baccarat', { side: 'banker' }],
  ['baccarat', { side: 'player' }],
  ['blackjack', { standAt: 17 }],
  ['crash', { autoCashout: 2 }],
  ['flappy', { mode: 'normal', gates: 3 }],
  ['lines', { lanes: 2, chance: 50 }],
  ['blitz', { rounds: 2, winChance: 55 }],
  ['slice', { difficulty: 'easy', cuts: 3 }],
  ['moles', { holes: 2, picks: [0, 4] }],
  ['cash-hunt', { boardSize: '5x5', pick: 7 }],
  ['pump', { difficulty: 'medium', targetPumps: 4 }],
];

for (const [kitId, params] of RTP_CASES) {
  test(`${kitId} ${JSON.stringify(params)} pays back roughly 93-103% (house-safe within sampling noise)`, () => {
    const r = rtp(kitId, params, 1);
    assert.ok(r > 0.93 && r < 1.03, `RTP ${r}`);
  });
}

test('a larger house edge lowers the return', () => {
  assert.ok(rtp('wheel', { risk: 'medium', segments: 20 }, 5) < rtp('wheel', { risk: 'medium', segments: 20 }, 1) - 0.02);
  assert.ok(rtp('packs', { tier: 'gold' }, 5) < rtp('packs', { tier: 'gold' }, 1) - 0.02);
});

test('every registered single-shot game has a resolver and is deterministic', () => {
  const sample: Record<string, unknown> = {
    limbo: { targetMultiplier: 3 },
    wheel: { risk: 'high', segments: 30 },
    keno: { picks: [1, 2, 3] },
    plinko: { risk: 'high', rows: 16 },
    slide: { target: 2 },
    flip: { side: 'heads' },
    'dragon-tiger': { side: 'tie' },
    'rock-paper-scissors': { throw: 'rock' },
    trenball: { bucket: 'moon' },
    darts: { difficulty: 'expert' },
    'russian-roulette': { bullets: 5 },
    'dragon-slayer': { stance: 'critical' },
    packs: { tier: 'apex' },
    'marble-race': { marble: 'ivory' },
    baccarat: { side: 'tie' },
    blackjack: { standAt: 15 },
    crash: { autoCashout: 5 },
    flappy: { mode: 'turbo', gates: 4 },
    lines: { lanes: 3, chance: 40 },
    blitz: { rounds: 4, winChance: 60 },
    slice: { difficulty: 'hard', cuts: 2 },
    moles: { holes: 3, picks: [1] },
    'cash-hunt': { boardSize: '6x6', pick: 35 },
    pump: { difficulty: 'expert', targetPumps: 3 },
  };
  for (const g of SINGLE_SHOT_GAMES) {
    if (g.kitId === 'studio-live') continue; // played by the studio's live engine
    const a = resolveSingleShot(g.kitId, hexAt(7), sample[g.kitId], 1);
    const b = resolveSingleShot(g.kitId, hexAt(7), sample[g.kitId], 1);
    assert.deepEqual(a, b, g.kitId);
    assert.ok(a.multiplier >= 0 && Number.isFinite(a.multiplier));
    assert.ok(a.odds > 0 && a.summary.length > 0);
  }
});

test('invalid parameters are rejected with a readable error', () => {
  const bad: [string, unknown, RegExp][] = [
    ['limbo', { targetMultiplier: 1 }, /Target multiplier/],
    ['limbo', {}, /Target multiplier/],
    ['wheel', { risk: 'x', segments: 10 }, /Risk/],
    ['wheel', { risk: 'low', segments: 11 }, /Segments/],
    ['keno', { picks: [] }, /Pick between/],
    ['keno', { picks: [1, 1, 2] }, /Pick between/],
    ['keno', { picks: [0, 41] }, /Pick between/],
    ['plinko', { risk: 'low', rows: 9 }, /Rows/],
    ['flip', { side: 'edge' }, /Side/],
    ['russian-roulette', { bullets: 6 }, /Live chambers/],
    ['packs', { tier: 'mythic' }, /Pack tier/],
    ['lines', { lanes: 5, chance: 5 }, /too unlikely/],
    ['blitz', { rounds: 17, winChance: 50 }, /Burst length/],
    ['moles', { holes: 6, picks: [0, 1, 2, 3] }, /Pick between/],
    ['moles', { holes: 2, picks: [0, 0] }, /Pick between/],
    ['cash-hunt', { boardSize: '4x4', pick: 16 }, /Pick/],
    ['pump', { difficulty: 'easy', targetPumps: 24 }, /Target pumps/],
    ['crash', { autoCashout: 1 }, /Auto cashout/],
    ['blackjack', { standAt: 22 }, /Stand on/],
  ];
  bad.push(['studio-live', {}, /HourDrop Studio/]);
  for (const [id, params, re] of bad) assert.throws(() => resolveSingleShot(id, hexAt(1), params, 1), re, id);
  assert.throws(() => resolveSingleShot('nope', hexAt(1), {}, 1), /Unknown originals game/);
  assert.throws(() => resolveSingleShot('limbo', hexAt(1), null, 1), /Target multiplier/);
});

test('limbo pays the target when the result reaches it', () => {
  let wins = 0;
  for (let i = 0; i < 2000; i++) {
    const r = resolveSingleShot('limbo', hexAt(i), { targetMultiplier: 1.5 }, 1);
    if (r.multiplier > 0) {
      assert.equal(r.multiplier, 1.5);
      wins++;
    }
  }
  assert.ok(wins > 1000 && wins < 1500);
});
