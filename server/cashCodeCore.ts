/** Checks a cash code that zyp proposes. Pure, so it can be unit-tested. */
export interface CashCodePlan {
  /** Empty = make a random one when the admin confirms. */
  code: string;
  amountUsdt: number;
  maxUses: number;
  wagerMultiplier: number;
  minDepositUsd: number;
  maxTransferUsd: number;
  /** 0 = never expires. */
  expiresInHours: number;
}

export function validateCashCodePlan(
  input: Record<string, unknown>,
  capUsd: number
): { ok: true; plan: CashCodePlan } | { ok: false; error: string } {
  const fail = (error: string) => ({ ok: false as const, error });
  const num = (v: unknown) => (v === undefined || v === null || v === '' ? 0 : Number(v));
  const code = String(input.code ?? '').trim().toUpperCase();
  if (code && !/^[A-Z0-9_-]{3,24}$/.test(code)) return fail('The code name must be 3 to 24 letters, numbers, _ or -.');
  const amount = Number(input.amount_usd);
  if (!(amount >= 0.01)) return fail('Say how much each player gets.');
  if (amount > capUsd) return fail(`I can give at most $${capUsd} per player.`);
  const uses = Number(input.max_uses);
  if (!Number.isInteger(uses) || uses < 1 || uses > 1000) return fail('Say how many players can claim it (1 to 1000).');
  if (amount * uses > capUsd * 10 + 1e-9) return fail(`The total $${(amount * uses).toFixed(2)} is over my limit of $${capUsd * 10}. Use the admin panel.`);
  if (input.wager_multiplier === undefined || input.wager_multiplier === null) return fail('Say the wager (0 for no wager).');
  const wager = Number(input.wager_multiplier);
  if (!(wager >= 0 && wager <= 100)) return fail('Wager must be 0x to 100x.');
  const minDeposit = num(input.min_deposit_usd);
  if (!(minDeposit >= 0 && minDeposit <= 1_000_000)) return fail('Bad minimum deposit.');
  const maxTransfer = num(input.max_transfer_usd);
  if (!(maxTransfer >= 0 && maxTransfer <= 10_000_000)) return fail('Bad max transfer.');
  if (maxTransfer > 0 && wager <= 0) return fail('Max transfer needs a wager.');
  const hours = num(input.expires_in_hours);
  if (!(hours >= 0 && hours <= 24 * 365)) return fail('Bad expiry time.');
  const two = (n: number) => Number(n.toFixed(2));
  return {
    ok: true,
    plan: {
      code,
      amountUsdt: two(amount),
      maxUses: uses,
      wagerMultiplier: two(wager),
      minDepositUsd: two(minDeposit),
      maxTransferUsd: two(maxTransfer),
      expiresInHours: hours,
    },
  };
}
