/**
 * VIP transfer requests — pure rules (no store / DB imports) so they can be unit-tested.
 *
 * Flow: player with >= $20 deposited gets a random multiplier from the site, places a bet
 * on their OLD platform that hits it, and submits platform name + username + wager + a betslip
 * screenshot + the reward tier they want. An admin reviews and approves; approval creates a
 * wager milestone on HourDrop (wager X to claim $Y cash) using the existing milestone engine.
 */

export type VipTierNo = 1 | 2 | 3;

export interface VipTransferTier {
  tier: VipTierNo;
  wagerUsd: number;
  rewardUsd: number;
}

export const VIP_TRANSFER_TIERS: VipTransferTier[] = [
  { tier: 1, wagerUsd: 1_000, rewardUsd: 20 },
  { tier: 2, wagerUsd: 5_000, rewardUsd: 100 },
  { tier: 3, wagerUsd: 10_000, rewardUsd: 250 },
];

export const VIP_TRANSFER_MIN_DEPOSIT_USD = 20;
export const VIP_TRANSFER_CHALLENGE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Qualifying odd for the milestone wager (same default as admin milestones). */
export const VIP_TRANSFER_MIN_ODD = 1.2;
export const MAX_BETSLIP_DATA_URL_CHARS = 3_500_000; // ~2.6 MB of image
export const MAX_SUBMISSIONS_PER_DAY = 5;

export type VipTransferStatus = 'draft' | 'pending' | 'approved' | 'rejected';

export interface VipTransfer {
  id: string;
  userId: string;
  username: string;
  status: VipTransferStatus;
  /** Random multiplier the site asked the player to hit on the old platform. */
  challengeMultiplier: number;
  challengeIssuedAt: number;
  platformName?: string;
  platformUsername?: string;
  claimedWagerUsd?: number;
  tier?: VipTierNo;
  submittedAt?: number;
  reviewedAt?: number;
  reviewedBy?: string;
  adminNote?: string;
  milestoneId?: string;
  /** data: URL of the betslip screenshot (kept out of list responses). */
  betslipImage?: string;
}

export function tierInfo(tier: unknown): VipTransferTier | null {
  const n = Number(tier);
  return VIP_TRANSFER_TIERS.find((t) => t.tier === n) || null;
}

/** 1.50x – 25.00x, two decimals. `randInt(min, maxExclusive)` is injected (crypto.randomInt in prod). */
export function generateChallengeMultiplier(randInt: (min: number, maxExclusive: number) => number): number {
  return randInt(150, 2501) / 100;
}

export function isChallengeFresh(issuedAt: number, now: number): boolean {
  return now - issuedAt < VIP_TRANSFER_CHALLENGE_TTL_MS;
}

export function meetsMinDeposit(totalDepositedUsd: number): boolean {
  return Number.isFinite(totalDepositedUsd) && totalDepositedUsd + 1e-9 >= VIP_TRANSFER_MIN_DEPOSIT_USD;
}

function cleanLine(v: unknown, max: number): string {
  return String(v ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Confirms the data URL is a real PNG / JPEG / WEBP of sane size (checks magic bytes, not just the prefix). */
export function validateBetslipImage(dataUrl: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof dataUrl !== 'string') return { ok: false, error: 'Please attach your betslip screenshot.' };
  if (dataUrl.length > MAX_BETSLIP_DATA_URL_CHARS) {
    return { ok: false, error: 'That image is too large. Use a smaller screenshot (under 2.5 MB).' };
  }
  const m = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return { ok: false, error: 'The betslip must be a PNG, JPG or WEBP image.' };
  let head: Buffer;
  try {
    head = Buffer.from(m[2].slice(0, 64), 'base64');
  } catch {
    return { ok: false, error: 'The image could not be read.' };
  }
  const png = head.length > 4 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  const jpg = head.length > 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  const webp =
    head.length > 12 && head.subarray(0, 4).toString('ascii') === 'RIFF' && head.subarray(8, 12).toString('ascii') === 'WEBP';
  if (!png && !jpg && !webp) return { ok: false, error: 'That file is not a valid image.' };
  return { ok: true, value: dataUrl };
}

export function validateSubmission(input: {
  platformName: unknown;
  platformUsername: unknown;
  claimedWagerUsd: unknown;
  tier: unknown;
  betslipImage: unknown;
}):
  | {
      ok: true;
      value: {
        platformName: string;
        platformUsername: string;
        claimedWagerUsd: number;
        tier: VipTierNo;
        betslipImage: string;
      };
    }
  | { ok: false; error: string } {
  const platformName = cleanLine(input.platformName, 60);
  if (platformName.length < 2) return { ok: false, error: 'Enter the name of the platform you are transferring from.' };
  const platformUsername = cleanLine(input.platformUsername, 80);
  if (platformUsername.length < 2) return { ok: false, error: 'Enter your username on that platform.' };
  const wager = Number(input.claimedWagerUsd);
  if (!Number.isFinite(wager) || wager <= 0 || wager > 1_000_000_000) {
    return { ok: false, error: 'Enter the total amount you wagered on that platform (USD).' };
  }
  const t = tierInfo(input.tier);
  if (!t) return { ok: false, error: 'Choose one of the three reward milestones.' };
  const img = validateBetslipImage(input.betslipImage);
  if (!img.ok) return img;
  return {
    ok: true,
    value: {
      platformName,
      platformUsername,
      claimedWagerUsd: Math.round(wager * 100) / 100,
      tier: t.tier,
      betslipImage: img.value,
    },
  };
}

/** Same platform account can only be transferred once (case-insensitive), by anyone. */
export function platformAccountKey(platformName: string, platformUsername: string): string {
  return `${platformName.toLowerCase().replace(/[^a-z0-9]/g, '')}::${platformUsername.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
}

/** What the player sees (never the image of someone else, never admin internals). */
export function toPlayerView(t: VipTransfer) {
  return {
    id: t.id,
    status: t.status,
    platformName: t.platformName ?? null,
    platformUsername: t.platformUsername ?? null,
    claimedWagerUsd: t.claimedWagerUsd ?? null,
    tier: t.tier ?? null,
    submittedAt: t.submittedAt ?? null,
    reviewedAt: t.reviewedAt ?? null,
    adminNote: t.status === 'rejected' || t.status === 'approved' ? t.adminNote ?? null : null,
  };
}
