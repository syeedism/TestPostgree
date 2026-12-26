/** Rules for the free games on the maintenance screen. The server draws every result. */
export const PRIZES = [
  { points: 0, weight: 150 },
  { points: 1, weight: 250 },
  { points: 2, weight: 250 },
  { points: 3, weight: 170 },
  { points: 5, weight: 110 },
  { points: 10, weight: 50 },
  { points: 25, weight: 15 },
  { points: 50, weight: 5 },
] as const;
export const TOTAL_WEIGHT = PRIZES.reduce((a, p) => a + p.weight, 0);

export const POINTS_PER_USD = 1000;
/** Points are moved to the Bonus Wallet every 100 points ($0.10). */
export const PAY_EVERY_POINTS = 100;
export const MAX_USD = 10;
export const MAX_POINTS = MAX_USD * POINTS_PER_USD;
export const WAGER_MULTIPLIER = 20;
export const COOLDOWN_MS = 3_000;
/** At most this many accounts on one network or device can earn. */
export const MAX_ACCOUNTS_PER_SOURCE = 2;

export function drawPoints(randomInt: (n: number) => number): number {
  let roll = randomInt(TOTAL_WEIGHT);
  for (const p of PRIZES) {
    if (roll < p.weight) return p.points;
    roll -= p.weight;
  }
  return 0;
}

export function applyPlay(before: number, won: number): { points: number; payUsd: number } {
  const points = Math.min(MAX_POINTS, before + won);
  const steps = Math.floor(points / PAY_EVERY_POINTS) - Math.floor(before / PAY_EVERY_POINTS);
  return { points, payUsd: (steps * PAY_EVERY_POINTS) / POINTS_PER_USD };
}
