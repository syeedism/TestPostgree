import type { WagerLedgerEntry } from './types.ts';

/**
 * The wager ledger backs every "wagered in the last N days/hours at odds X or higher" check
 * (Wager Rain, cash codes, coin drops, poker). It used to be cut to the newest 600 bets when
 * saved, so a fast bettor lost most of their week on every server restart or deploy, and on
 * every admin wager add.
 *
 * Instead of dropping bets, nearby bets are merged into one entry. No amount is ever dropped,
 * however old: wager only goes away when an admin removes it by hand. Each check still looks
 * only at its own window (Wager Rain counts the last N days), but the history itself stays.
 * - odds keep the 4 decimals every bet is recorded with, so "odd >= X" gives the same answer as
 *   before for every threshold (coin drops may use more than 2 decimals),
 * - bets in the last 48 hours merge per 10 minutes,
 * - bets in the last 8 days merge per hour,
 * - bets in the last 31 days merge per 6 hours,
 * - bets in the last 366 days merge per day (coin drops look back up to 365 days),
 * - older bets merge per 30 days and are kept.
 * The merged entry keeps the total amount and the time of its newest bet, so any window
 * check is off by at most one bucket at its far edge.
 */
const DAY_MS = 86_400_000;
const TIERS: Array<{ maxAgeMs: number; bucketMs: number }> = [
  { maxAgeMs: 2 * DAY_MS, bucketMs: 10 * 60_000 },
  { maxAgeMs: 8 * DAY_MS, bucketMs: 60 * 60_000 },
  { maxAgeMs: 31 * DAY_MS, bucketMs: 6 * 60 * 60_000 },
  { maxAgeMs: 366 * DAY_MS, bucketMs: DAY_MS },
  { maxAgeMs: Number.POSITIVE_INFINITY, bucketMs: 30 * DAY_MS },
];

function bucketSize(ageMs: number): number {
  for (const t of TIERS) if (ageMs <= t.maxAgeMs) return t.bucketMs;
  return 30 * DAY_MS;
}

/** Floor to 4 decimals (the precision bets are recorded with), so a merged odd never passes a threshold that a bet in it missed. */
function floorOdd(odd: number): number {
  return Math.floor(odd * 10_000 + 1e-7) / 10_000;
}

function cleanEntry(e: unknown): WagerLedgerEntry | null {
  if (!e || typeof e !== 'object') return null;
  const r = e as Record<string, unknown>;
  const amountUsd = Number(r.amountUsd);
  const odd = Number(r.odd);
  const at = Number(r.at);
  if (!Number.isFinite(amountUsd) || amountUsd <= 0) return null;
  if (!Number.isFinite(odd) || odd <= 0) return null;
  if (!Number.isFinite(at) || at <= 0) return null;
  return { amountUsd, odd: floorOdd(odd), at };
}

export function compactWagerLedger(ledger: unknown, now = Date.now()): WagerLedgerEntry[] {
  if (!Array.isArray(ledger) || ledger.length === 0) return [];
  const buckets = new Map<string, WagerLedgerEntry>();
  for (const raw of ledger) {
    const e = cleanEntry(raw);
    if (!e) continue;
    const size = bucketSize(now - e.at);
    const key = `${size}:${Math.floor(e.at / size)}:${e.odd}`;
    const prev = buckets.get(key);
    if (prev) {
      prev.amountUsd += e.amountUsd;
      if (e.at > prev.at) prev.at = e.at;
    } else {
      buckets.set(key, { ...e });
    }
  }
  return Array.from(buckets.values())
    .map((e) => ({ ...e, amountUsd: Number(e.amountUsd.toFixed(4)) }))
    .filter((e) => e.amountUsd > 0)
    .sort((a, b) => a.at - b.at);
}

/** Total amount in a ledger, used to pick the fuller of two copies of the same history. */
export function wagerLedgerTotalUsd(ledger: unknown): number {
  if (!Array.isArray(ledger)) return 0;
  let sum = 0;
  for (const raw of ledger) {
    const e = cleanEntry(raw);
    if (e) sum += e.amountUsd;
  }
  return sum;
}

/** Entries added to each in-memory ledger since it was last compacted. */
const addedSinceCompact = new WeakMap<WagerLedgerEntry[], number>();

/**
 * Call once after each push in the bet path. Compacts only when the ledger is past `threshold`
 * entries and `every` entries were added since its last compaction, so a ledger that stays long
 * after compaction (many distinct odds) is not re-compacted on every bet.
 */
export function compactWagerLedgerIfLarge(
  ledger: WagerLedgerEntry[],
  now = Date.now(),
  threshold = 1500,
  every = 500
): WagerLedgerEntry[] {
  const added = (addedSinceCompact.get(ledger) ?? 0) + 1;
  if (ledger.length < threshold || added < every) {
    addedSinceCompact.set(ledger, added);
    return ledger;
  }
  const out = compactWagerLedger(ledger, now);
  addedSinceCompact.set(out, 0);
  return out;
}

/** Of two copies of a player's history, keep the one with more wager, so an import never lowers it. */
export function fullerWagerLedger(a: unknown, b: unknown, now = Date.now()): WagerLedgerEntry[] {
  const ca = compactWagerLedger(a, now);
  const cb = compactWagerLedger(b, now);
  return wagerLedgerTotalUsd(cb) > wagerLedgerTotalUsd(ca) ? cb : ca;
}
