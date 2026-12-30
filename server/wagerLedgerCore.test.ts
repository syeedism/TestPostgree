import test from 'node:test';
import assert from 'node:assert/strict';
import { compactWagerLedger, compactWagerLedgerIfLarge, fullerWagerLedger, wagerLedgerTotalUsd } from './wagerLedgerCore.ts';
import type { WagerLedgerEntry } from './types.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 30, 9, 0, 0);

function qualified(ledger: WagerLedgerEntry[], minOdd: number, sinceMs: number): number {
  return ledger.filter((e) => e.at >= sinceMs && e.odd + 1e-9 >= minOdd).reduce((s, e) => s + e.amountUsd, 0);
}

/** A fast bettor: $0.50 at 1.31x every 2 seconds for 6 days (about 260,000 bets, $130,000). */
function fastBettor(): WagerLedgerEntry[] {
  const out: WagerLedgerEntry[] = [];
  for (let at = NOW - 6 * DAY; at < NOW; at += 2000) out.push({ amountUsd: 0.5, odd: 1.31, at });
  return out;
}

test('keeps the whole 7-day wager of a fast bettor (the old save kept only the last 600 bets)', () => {
  const raw = fastBettor();
  const total = qualified(raw, 1.31, NOW - 7 * DAY);
  const compact = compactWagerLedger(raw, NOW);
  assert.ok(compact.length < 1000, `stays small: ${compact.length} entries`);
  assert.ok(Math.abs(qualified(compact, 1.31, NOW - 7 * DAY) - total) < 0.01);
  const oldSave = raw.slice(-600);
  assert.equal(qualified(oldSave, 1.31, NOW - 7 * DAY), 300);
});

test('bets below the minimum odd stay separate and do not count', () => {
  const raw: WagerLedgerEntry[] = [
    { amountUsd: 100, odd: 1.25, at: NOW - HOUR },
    { amountUsd: 50, odd: 1.31, at: NOW - HOUR + 1000 },
  ];
  const compact = compactWagerLedger(raw, NOW);
  assert.equal(qualified(compact, 1.31, NOW - DAY), 50);
  assert.equal(qualified(compact, 1.2, NOW - DAY), 150);
});

test('a window check is off by at most one bucket at its edge', () => {
  const raw: WagerLedgerEntry[] = [];
  for (let at = NOW - 3 * HOUR; at < NOW; at += 1000) raw.push({ amountUsd: 0.1, odd: 2, at });
  const compact = compactWagerLedger(raw, NOW);
  const exact = qualified(raw, 2, NOW - HOUR);
  const got = qualified(compact, 2, NOW - HOUR);
  assert.ok(Math.abs(got - exact) <= 0.1 * 600 + 1e-6, `exact ${exact}, got ${got}`);
});

test('never drops wager, however old; only broken entries go', () => {
  const raw = [
    { amountUsd: 7, odd: 2, at: NOW - 800 * DAY },
    { amountUsd: 3, odd: 2, at: NOW - 790 * DAY },
    { amountUsd: 1000, odd: 2, at: NOW - 40 * DAY },
    { amountUsd: 5, odd: 2, at: NOW - 2 * DAY },
    { amountUsd: -1, odd: 2, at: NOW },
    { amountUsd: 1, odd: 0, at: NOW },
    null,
  ];
  const compact = compactWagerLedger(raw, NOW);
  assert.equal(wagerLedgerTotalUsd(compact), 1015);
  assert.equal(qualified(compact, 2, NOW - 90 * DAY), 1005, 'a 90-day check still counts only its window');
  assert.equal(qualified(compactWagerLedger(compact, NOW + 1000 * DAY), 2, 0), 1015, 'still all there years later');
});

test('many distinct odds never lose an unexpired amount', () => {
  const raw: WagerLedgerEntry[] = [{ amountUsd: 1000, odd: 20, at: NOW - 5 * DAY }];
  for (let i = 0; i < 6000; i++) raw.push({ amountUsd: 0.01, odd: 20 + i / 100, at: NOW - 60_000 });
  const compact = compactWagerLedger(raw, NOW);
  assert.ok(Math.abs(wagerLedgerTotalUsd(compact) - 1060) < 0.01);
});

test('odd precision is kept, so thresholds with more decimals still match', () => {
  const raw: WagerLedgerEntry[] = [
    { amountUsd: 1000, odd: 1.3182, at: NOW - 60_000 },
    { amountUsd: 2, odd: 1.31, at: NOW - 50_000 },
    { amountUsd: 4, odd: 1.3149, at: NOW - 40_000 },
  ];
  const compact = compactWagerLedger(raw, NOW);
  for (const t of [1.3, 1.31, 1.3149, 1.315, 1.3182, 1.32]) {
    assert.equal(qualified(compact, t, NOW - DAY), qualified(raw, t, NOW - DAY), `threshold ${t}`);
  }
});

test('the bet path compacts on growth, not on every bet of a long ledger', () => {
  // 1,499 distinct odds that never merge, then repeated bets that merge into one bucket.
  let ledger: WagerLedgerEntry[] = Array.from({ length: 1499 }, (_, i) => ({
    amountUsd: 1,
    odd: 2 + i / 100,
    at: NOW - 60_000,
  }));
  let compactions = 0;
  for (let i = 0; i < 1000; i++) {
    ledger.push({ amountUsd: 1, odd: 2, at: NOW - 30_000 });
    const next = compactWagerLedgerIfLarge(ledger, NOW);
    if (next !== ledger) compactions++;
    ledger = next;
  }
  assert.equal(compactions, 2, 'once per 500 new entries');
  assert.ok(Math.abs(wagerLedgerTotalUsd(ledger) - 2499) < 0.01);
});

test('an import never lowers wager history', () => {
  const kept: WagerLedgerEntry[] = [
    { amountUsd: 500, odd: 2, at: NOW - DAY },
    { amountUsd: 500, odd: 2, at: NOW - 2 * DAY },
  ];
  const smaller: WagerLedgerEntry[] = [{ amountUsd: 20, odd: 2, at: NOW - HOUR }];
  assert.equal(wagerLedgerTotalUsd(fullerWagerLedger(kept, smaller, NOW)), 1000);
  assert.equal(wagerLedgerTotalUsd(fullerWagerLedger(smaller, kept, NOW)), 1000);
  const bigger: WagerLedgerEntry[] = [{ amountUsd: 3000, odd: 2, at: NOW - HOUR }];
  assert.equal(wagerLedgerTotalUsd(fullerWagerLedger(kept, bigger, NOW)), 3000);
});

test('total amount picks the fuller copy, whatever the entry count', () => {
  const full: WagerLedgerEntry[] = [];
  for (let i = 0; i < 100; i++) full.push({ amountUsd: 10, odd: 2, at: NOW - 60_000 + i });
  const compacted = compactWagerLedger(full, NOW);
  const shortCopy = full.slice(-2);
  assert.equal(compacted.length, 1);
  assert.ok(wagerLedgerTotalUsd(shortCopy) < wagerLedgerTotalUsd(compacted));
});

test('admin wager added as one big entry is kept', () => {
  const raw = fastBettor();
  raw.push({ amountUsd: 10000, odd: 1.25, at: NOW - 3 * DAY });
  const compact = compactWagerLedger(raw, NOW);
  assert.ok(qualified(compact, 1.25, NOW - 7 * DAY) >= 10000 + 129_000);
});

test('small ledgers are left as they are', () => {
  const raw: WagerLedgerEntry[] = [{ amountUsd: 1, odd: 2, at: NOW }];
  assert.equal(compactWagerLedgerIfLarge(raw, NOW), raw);
});
