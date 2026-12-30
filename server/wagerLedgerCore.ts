import type { WagerLedgerEntry } from './types.ts';

/**
 * The wager ledger backs every "wagered in the last N days/hours at odds X or higher" check
 * (Wager Rain, cash codes, poker). It used to be cut to the newest 600 bets when saved, so a fast
 * bettor lost most of their week on every server restart or deploy, and on every admin wager add.
 *
 * Instead of dropping bets, nearby bets with the same odd are merged into one entry:
 * - bets in the last 48 hours merge per 10 minutes,
 * - bets in the last 8 days merge per hour,
 * - older bets merge per 6 hours,
 * - bets older than 31 days are dropped, as before (the longest check, poker, looks back 30 days).
 * The merged entry keeps the total amount and the time of its newest bet, so any window
 * check is off by at most one bucket at its far edge.
 */
export const WAGER_LEDGER_KEEP_DAYS = 31;
export const WAGER_LEDGER_MAX_ENTRIES = 4000;
const RECENT_MS = 48 * 3_600_000;
const WEEK_MS = 8 * 86_400_000;
const RECENT_BUCKET_MS = 10 * 60_000;
const WEEK_BUCKET_MS = 60 * 60_000;
const OLD_BUCKET_MS = 6 * 60 * 60_000;

function bucketSize(ageMs: number): number {
  if (ageMs <= RECENT_MS) return RECENT_BUCKET_MS;
  if (ageMs <= WEEK_MS) return WEEK_BUCKET_MS;
  return OLD_BUCKET_MS;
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
  return { amountUsd, odd: Number(odd.toFixed(4)), at };
}

export function compactWagerLedger(
  ledger: unknown,
  now = Date.now(),
  maxEntries = WAGER_LEDGER_MAX_ENTRIES
): WagerLedgerEntry[] {
  if (!Array.isArray(ledger) || ledger.length === 0) return [];
  const cutoff = now - WAGER_LEDGER_KEEP_DAYS * 86_400_000;
  const buckets = new Map<string, WagerLedgerEntry>();
  for (const raw of ledger) {
    const e = cleanEntry(raw);
    if (!e || e.at < cutoff) continue;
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
  const out = Array.from(buckets.values())
    .map((e) => ({ ...e, amountUsd: Number(e.amountUsd.toFixed(4)) }))
    .filter((e) => e.amountUsd > 0)
    .sort((a, b) => a.at - b.at);
  return out.length > maxEntries ? out.slice(-maxEntries) : out;
}

/** Compact only when the ledger has grown, so a normal bet costs a plain push. */
export function compactWagerLedgerIfLarge(
  ledger: WagerLedgerEntry[],
  now = Date.now(),
  threshold = 1500
): WagerLedgerEntry[] {
  return ledger.length > threshold ? compactWagerLedger(ledger, now) : ledger;
}
