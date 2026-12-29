import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMargin,
  fromOddsApiEvent,
  fromOddsApiScore,
  sampleEvents,
  sampleResult,
  settleSelection,
  stakeProblem,
} from './hdSportsCore.ts';

test('margin: an even 2.00 / 2.00 becomes 1.90 / 1.90 at 5%', () => {
  assert.deepEqual(applyMargin([2, 2], 5), [1.9, 1.9]);
});

test('margin: prices keep their order and add up to 1 + margin', () => {
  const out = applyMargin([1.5, 4.2, 6.5], 6);
  assert.ok(out[0] < out[1] && out[1] < out[2]);
  const book = out.reduce((s, p) => s + 1 / p, 0);
  assert.ok(Math.abs(book - 1.06) < 0.01, `overround ${book}`);
  assert.deepEqual(applyMargin([1, 2], 5), [0, 0], 'a broken price closes the market');
});

test('settle: match result and totals, push on the line is void', () => {
  assert.equal(settleSelection('h2h', 'home', null, 2, 1), 'won');
  assert.equal(settleSelection('h2h', 'away', null, 2, 1), 'lost');
  assert.equal(settleSelection('h2h', 'draw', null, 1, 1), 'won');
  assert.equal(settleSelection('h2h', 'home', null, 1, 1), 'lost');
  assert.equal(settleSelection('totals', 'over', 2.5, 2, 1), 'won');
  assert.equal(settleSelection('totals', 'under', 2.5, 2, 1), 'lost');
  assert.equal(settleSelection('totals', 'over', 3, 2, 1), 'void');
  assert.equal(settleSelection('totals', 'under', 210.5, 100, 99), 'won');
});

test('The Odds API: bookmakers are averaged, the common totals line is kept', () => {
  const ev = fromOddsApiEvent(
    {
      id: 'abc',
      sport_key: 'soccer_epl',
      sport_title: 'EPL',
      commence_time: '2030-01-01T15:00:00Z',
      home_team: 'Home FC',
      away_team: 'Away FC',
      bookmakers: [
        {
          markets: [
            { key: 'h2h', outcomes: [{ name: 'Home FC', price: 2.0 }, { name: 'Away FC', price: 3.6 }, { name: 'Draw', price: 3.4 }] },
            { key: 'totals', outcomes: [{ name: 'Over', price: 1.9, point: 2.5 }, { name: 'Under', price: 1.9, point: 2.5 }] },
          ],
        },
        {
          markets: [
            { key: 'h2h', outcomes: [{ name: 'Home FC', price: 2.2 }, { name: 'Away FC', price: 3.4 }, { name: 'Draw', price: 3.2 }] },
            { key: 'totals', outcomes: [{ name: 'Over', price: 2.0, point: 2.5 }, { name: 'Under', price: 1.8, point: 2.5 }, { name: 'Over', price: 1.5, point: 1.5 }] },
          ],
        },
      ],
    },
    Date.parse('2029-12-31T00:00:00Z')
  )!;
  assert.equal(ev.group, 'soccer');
  assert.equal(ev.live, false);
  const h2h = ev.markets.find((m) => m.key === 'h2h')!;
  assert.deepEqual(h2h.outcomes.map((o) => [o.key, o.price]), [['home', 2.1], ['draw', 3.3], ['away', 3.5]]);
  const tot = ev.markets.find((m) => m.key === 'totals')!;
  assert.equal(tot.line, 2.5);
  assert.deepEqual(tot.outcomes.map((o) => o.price), [1.95, 1.85]);
  assert.equal(fromOddsApiEvent({ id: 'x' }), null);
});

test('The Odds API scores: cricket runs before the slash', () => {
  const r = fromOddsApiScore({ id: 'c1', home_team: 'A', away_team: 'B', completed: true, scores: [{ name: 'A', score: '187/6' }, { name: 'B', score: '180' }] })!;
  assert.deepEqual([r.completed, r.homeScore, r.awayScore], [true, 187, 180]);
  const n = fromOddsApiScore({ id: 'c2', home_team: 'A', away_team: 'B', completed: false, scores: null })!;
  assert.equal(n.homeScore, null);
});

test('sample feed: the same events at the same time, finished events have a fixed result', () => {
  const t = Date.parse('2026-12-29T09:00:00Z');
  const a = sampleEvents(t);
  const b = sampleEvents(t);
  assert.deepEqual(a, b);
  assert.ok(a.some((e) => !e.completed && e.commenceTime > t), 'has upcoming matches');
  assert.ok(a.some((e) => e.live), 'has a live match');
  const done = a.find((e) => e.completed)!;
  const later = sampleResult(done.id, t + 30 * 24 * 3600_000)!;
  assert.deepEqual([later.homeScore, later.awayScore], [done.homeScore, done.awayScore]);
  const up = a.find((e) => e.commenceTime > t)!;
  assert.equal(sampleResult(up.id, t)?.completed ?? false, false);
  for (const e of a) for (const m of e.markets) for (const o of m.outcomes) assert.ok(o.price > 1, `${e.id} ${o.name}`);
});

test('stake limits', () => {
  const lim = { minStakeUsd: 0.1, maxStakeUsd: 100, maxPayoutUsd: 1000 };
  assert.equal(stakeProblem(5, 2, lim), null);
  assert.match(stakeProblem(0.05, 2, lim)!, /smallest/);
  assert.match(stakeProblem(150, 2, lim)!, /biggest stake/);
  assert.match(stakeProblem(90, 12, lim)!, /most you can stake at 12.00 is \$83.33/);
});
