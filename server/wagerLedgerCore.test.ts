import test from 'node:test';
import assert from 'node:assert/strict';
import { compactWagerLedger, compactWagerLedgerIfLarge } from './wagerLedgerCore.ts';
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

test('drops entries older than 31 days and broken entries', () => {
  const raw = [
    { amountUsd: 5, odd: 2, at: NOW - 40 * DAY },
    { amountUsd: 5, odd: 2, at: NOW - 2 * DAY },
    { amountUsd: -1, odd: 2, at: NOW },
    { amountUsd: 1, odd: 0, at: NOW },
    null,
  ];
  const compact = compactWagerLedger(raw, NOW);
  assert.equal(compact.length, 1);
  assert.equal(compact[0].amountUsd, 5);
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
