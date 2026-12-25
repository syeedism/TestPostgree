/**
 * Max a player can move from Bonus Wallet to Main in one transfer. 0 = no cap.
 * `own` (set by an admin) wins over the site default. A cap that came with a cash code can only
 * lower the result, and it ends at the player's next transfer.
 */
export function bonusCap(own: unknown, site: unknown, code: unknown): number {
  const pos = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
  const base = pos(own) || pos(site);
  const fromCode = pos(code);
  return fromCode && base ? Math.min(base, fromCode) : fromCode || base;
}
