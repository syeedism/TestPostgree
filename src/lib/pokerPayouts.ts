/**
 * Poker tournament prize structure. Shared by the server engine (who gets paid) and the host UI
 * (live preview), so what a host sees is exactly what is paid. Pure TypeScript, no imports.
 */

export const MAX_PAYOUT_PLACES = 6;

export const PAYOUT_PRESETS: { id: string; label: string; splits: number[] }[] = [
  { id: 'winner', label: 'Winner takes all', splits: [100] },
  { id: 'top2', label: 'Top 2 · 70 / 30', splits: [70, 30] },
  { id: 'top3', label: 'Top 3 · 50 / 30 / 20', splits: [50, 30, 20] },
  { id: 'top4', label: 'Top 4 · 40 / 30 / 20 / 10', splits: [40, 30, 20, 10] },
];

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Validates a host-supplied split list (percentages, 1st place first).
 * Returns null when it is not usable: empty, too long, non-positive, increasing order, or not summing to 100.
 */
export function sanitizePayoutSplits(input: unknown): number[] | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > MAX_PAYOUT_PLACES) return null;
  const splits = input.map((v) => round2(Number(v)));
  if (splits.some((v) => !Number.isFinite(v) || v <= 0 || v > 100)) return null;
  for (let i = 1; i < splits.length; i++) {
    if (splits[i] > splits[i - 1]) return null; // a lower place may never pay more than a higher one
  }
  const sum = round2(splits.reduce((a, b) => a + b, 0));
  if (Math.abs(sum - 100) > 0.001) return null;
  return splits;
}

/** The structure used before hosts could choose one: top 2 (70/30) from 4 entrants, otherwise winner takes all. */
export function defaultPayoutSplits(entrants: number): number[] {
  return entrants >= 4 ? [70, 30] : [100];
}

/**
 * Splits `prizePool` across finishing places. Only as many places are paid as there are entrants; the
 * unused percentages are shared out in proportion across the paid places. Cents always add up exactly
 * (any rounding remainder goes to 1st place).
 */
export function computePayouts(prizePool: number, splits: number[], entrants: number): number[] {
  const pool = round2(Math.max(0, prizePool));
  const places = Math.max(1, Math.min(splits.length, Math.floor(entrants) || 1));
  const used = splits.slice(0, places);
  const total = used.reduce((a, b) => a + b, 0) || 1;
  const amounts = used.map((s) => Math.floor(((pool * s) / total) * 100 + 1e-9) / 100);
  const remainder = round2(pool - amounts.reduce((a, b) => a + b, 0));
  amounts[0] = round2(amounts[0] + remainder);
  return amounts;
}

export function placeLabel(place: number): string {
  const mod100 = place % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${place}th`;
  const last = place % 10;
  return `${place}${last === 1 ? 'st' : last === 2 ? 'nd' : last === 3 ? 'rd' : 'th'}`;
}
