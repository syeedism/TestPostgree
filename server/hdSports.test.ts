import test from 'node:test';
import assert from 'node:assert/strict';
import { createSportsbook, memoryStorage, sampleFeed, type SbFeed } from './hdSports.ts';
import type { SbEvent, SbResult } from './hdSportsCore.ts';
import type { UserRecord } from './types.ts';

const T0 = Date.parse('2027-01-10T12:00:00Z');
let clock = T0;
const now = () => clock;

const mkUser = (id: string, usdt: number, extra: Partial<UserRecord> = {}) =>
  ({ id, username: id, email: `${id}@t`, isAdmin: false, suspended: false, balances: { USDT: usdt }, ...extra }) as unknown as UserRecord;

const event = (id: string, startsIn: number): SbEvent => ({
  id,
  sportKey: 'soccer_epl',
  group: 'soccer',
  league: 'EPL',
  home: 'Home FC',
  away: 'Away FC',
  commenceTime: T0 + startsIn,
  markets: [
    { key: 'h2h', outcomes: [{ key: 'home', name: 'Home FC', price: 2.0 }, { key: 'draw', name: 'Draw', price: 3.5 }, { key: 'away', name: 'Away FC', price: 3.8 }] },
    { key: 'totals', line: 2.5, outcomes: [{ key: 'over', name: 'Over 2.5', price: 1.95 }, { key: 'under', name: 'Under 2.5', price: 1.95 }] },
  ],
  live: false,
  completed: false,
  homeScore: null,
  awayScore: null,
  updatedAt: T0,
});

function setup(kind: SbFeed['kind'] = 'the-odds-api') {
  clock = T0;
  const results = new Map<string, SbResult>();
  const events = [event('e1', 3600_000), event('e2', -60_000)];
  const feed: SbFeed =
    kind === 'sample'
      ? sampleFeed(now)
      : { kind, events: async () => events, results: async () => [...results.values()] };
  const users = new Map<string, UserRecord>();
  const moves: string[] = [];
  const book = createSportsbook({
    storage: memoryStorage(),
    feed: () => feed,
    now,
    canSettle: () => true,
    findUser: async (id) => users.get(id) ?? null,
    checkStake: (user, _c, amount) => ((user.balances.USDT || 0) + 1e-9 < amount ? 'Insufficient Main Wallet USDT balance.' : null),
    commit: (async (user: UserRecord, m: { stakes: number[]; payouts: number[]; refunds?: number[]; bet?: unknown }) => {
      for (const s of m.stakes) user.balances.USDT -= s;
      for (const p of m.payouts) user.balances.USDT += p;
      for (const r of m.refunds ?? []) user.balances.USDT += r;
      moves.push(`${m.stakes.length ? `stake ${m.stakes}` : ''}${m.payouts.length ? `pay ${m.payouts}` : ''}${m.refunds?.length ? `refund ${m.refunds}` : ''}${m.bet ? ' +bet' : ''}`.trim());
      return { bet: undefined, paid: 0 };
    }) as never,
  });
  const admin = mkUser('admin', 0, { isAdmin: true });
  return { book, users, moves, results, admin };
}

const odds = async (book: ReturnType<typeof setup>['book'], id: string, outcome: string) => {
  const ev = (await book.board()).find((e) => e.id === id)!;
  return ev.markets.flatMap((m) => m.outcomes).find((o) => o.key === outcome)!.price;
};

test('practice bets by default: no wallet money moves, credits go down and come back on a win', async () => {
  const { book, users, moves, results } = setup();
  await book.load();
  await book.setConfig(mkUser('admin0', 0, { isAdmin: true }), { enabled: true });
  const u = mkUser('p1', 50);
  users.set(u.id, u);
  const price = await odds(book, 'e1', 'home');
  // The feed's 2.00 / 3.50 / 3.80 already carries about 5% margin, so HourDrop's 5% keeps it near 2.00
  assert.equal(price, 2);
  const bet = await book.placeBet(u, { sportKey: 'soccer_epl', eventId: 'e1', market: 'h2h', outcome: 'home', odds: price, stake: 10 });
  assert.equal(bet.mode, 'practice');
  assert.equal(book.practiceOf(u.id), 990);
  assert.equal(u.balances.USDT, 50);
  results.set('e1', { eventId: 'e1', completed: true, homeScore: 2, awayScore: 0 });
  assert.equal(await book.settleFinished(), 1);
  assert.equal(bet.status, 'won');
  assert.equal(book.practiceOf(u.id), 1010);
  assert.deepEqual(moves, []);
});

test('closed and moved prices are refused', async () => {
  const { book, users } = setup();
  await book.load();
  await book.setConfig(mkUser('admin0', 0, { isAdmin: true }), { enabled: true });
  const u = mkUser('p2', 50);
  users.set(u.id, u);
  await assert.rejects(book.placeBet(u, { sportKey: 'soccer_epl', eventId: 'e2', market: 'h2h', outcome: 'home', odds: 2, stake: 1 }), /started/);
  await assert.rejects(book.placeBet(u, { sportKey: 'soccer_epl', eventId: 'e1', market: 'h2h', outcome: 'home', odds: 2.4, stake: 1 }), /price moved/);
  await assert.rejects(book.placeBet(u, { sportKey: 'soccer_epl', eventId: 'e1', market: 'h2h', outcome: 'home', odds: 2, stake: 500 }), /biggest stake/);
  book.adminSuspend(mkUser('a', 0, { isAdmin: true }), 'e1', true);
  await assert.rejects(book.placeBet(u, { sportKey: 'soccer_epl', eventId: 'e1', market: 'h2h', outcome: 'home', odds: 2, stake: 1 }), /paused/);
});

test('real money can not be switched on with the sample feed', async () => {
  const { book, admin } = setup('sample');
  await book.load();
  await book.setConfig(mkUser('admin0', 0, { isAdmin: true }), { enabled: true });
  await assert.rejects(book.setConfig(admin, { realMoney: true }), /odds feed/);
  assert.equal(book.config().realMoney, false);
});

test('real money: stake from the Main Wallet, win paid, loss recorded, void refunded', async () => {
  const { book, users, moves, results, admin } = setup();
  await book.load();
  await book.setConfig(mkUser('admin0', 0, { isAdmin: true }), { enabled: true });
  await book.setConfig(admin, { realMoney: true });
  const u = mkUser('r1', 100);
  users.set(u.id, u);
  const home = await odds(book, 'e1', 'home');
  const over = await odds(book, 'e1', 'over');
  const draw = await odds(book, 'e1', 'draw');
  const b1 = await book.placeBet(u, { sportKey: 'soccer_epl', eventId: 'e1', market: 'h2h', outcome: 'home', odds: home, stake: 10 });
  const b2 = await book.placeBet(u, { sportKey: 'soccer_epl', eventId: 'e1', market: 'totals', outcome: 'over', odds: over, stake: 10 });
  const b3 = await book.placeBet(u, { sportKey: 'soccer_epl', eventId: 'e1', market: 'h2h', outcome: 'draw', odds: draw, stake: 5 });
  assert.equal(b1.mode, 'real');
  assert.equal(u.balances.USDT, 75);
  await book.adminVoidBet(admin, b3.id);
  assert.equal(u.balances.USDT, 80);
  results.set('e1', { eventId: 'e1', completed: true, homeScore: 1, awayScore: 0 });
  await book.settleFinished();
  assert.equal(b1.status, 'won');
  assert.equal(b2.status, 'lost');
  assert.equal(u.balances.USDT, 80 + 20);
  assert.deepEqual(moves.slice(0, 4), ['stake 10', 'stake 10', 'stake 5', 'refund 5']);
  assert.deepEqual(moves.slice(4).sort(), ['+bet', 'pay 20 +bet']);
  // Settling again changes nothing
  await book.settleFinished();
  assert.equal(u.balances.USDT, 100);
  await assert.rejects(book.placeBet(mkUser('admin2', 100, { isAdmin: true }), { sportKey: 'soccer_epl', eventId: 'e1', market: 'h2h', outcome: 'home', odds: home, stake: 1 }), /Admin/);
});

test('real money: the per-match limit stops one side from piling up', async () => {
  const { book, users, admin } = setup();
  await book.load();
  await book.setConfig(mkUser('admin0', 0, { isAdmin: true }), { enabled: true });
  await book.setConfig(admin, { realMoney: true, maxEventLiabilityUsd: 30, maxStakeUsd: 100 });
  const u = mkUser('r2', 500);
  users.set(u.id, u);
  const away = await odds(book, 'e1', 'away');
  await book.placeBet(u, { sportKey: 'soccer_epl', eventId: 'e1', market: 'h2h', outcome: 'away', odds: away, stake: 10 });
  assert.ok(book.liabilityOf('e1') > 20);
  await assert.rejects(book.placeBet(u, { sportKey: 'soccer_epl', eventId: 'e1', market: 'h2h', outcome: 'away', odds: away, stake: 10 }), /betting limit/);
});

test('admin settles a match by hand from the final score', async () => {
  const { book, users, admin } = setup();
  await book.load();
  await book.setConfig(mkUser('admin0', 0, { isAdmin: true }), { enabled: true });
  const u = mkUser('p3', 0);
  users.set(u.id, u);
  const under = await odds(book, 'e1', 'under');
  const bet = await book.placeBet(u, { sportKey: 'soccer_epl', eventId: 'e1', market: 'totals', outcome: 'under', odds: under, stake: 20 });
  await assert.rejects(book.adminSettleEvent(admin, 'e1', 1.5, 0), /whole numbers/);
  assert.equal(await book.adminSettleEvent(admin, 'e1', 1, 1), 1);
  assert.equal(bet.status, 'won');
  assert.equal(bet.score, '1-1');
});

test('sample feed: a practice bet on a sample match settles once it has finished', async () => {
  const { book, users } = setup('sample');
  await book.load();
  await book.setConfig(mkUser('admin0', 0, { isAdmin: true }), { enabled: true });
  const u = mkUser('p4', 0);
  users.set(u.id, u);
  const ev = (await book.board()).find((e) => e.bettable)!;
  const o = ev.markets[0].outcomes[0];
  const bet = await book.placeBet(u, { sportKey: ev.sportKey, eventId: ev.id, market: 'h2h', outcome: o.key, odds: o.price, stake: 5 });
  assert.equal(await book.settleFinished(), 0);
  clock = ev.commenceTime + 5 * 3600_000;
  assert.equal(await book.settleFinished(), 1);
  assert.ok(['won', 'lost'].includes(bet.status));
});

test('archived by default: no bets while the sportsbook is switched off', async () => {
  const { book, users } = setup();
  await book.load();
  assert.equal(book.config().enabled, false);
  assert.equal(book.config().polygonDarkMask, true);
  assert.equal(book.config().polygonCasinoDarkMask, true);
  const u = mkUser('p9', 10);
  users.set(u.id, u);
  await assert.rejects(book.placeBet(u, { sportKey: 'soccer_epl', eventId: 'e1', market: 'h2h', outcome: 'home', odds: 2, stake: 1 }), /closed/);
});
