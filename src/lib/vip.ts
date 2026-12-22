/**
 * VIP tiers are earned from lifetime wagered USD (`wagerCompletedUsd`).
 * An admin can also grant a badge instantly (`vipBadgeOverride`). The badge a
 * player shows is the higher of the earned tier and the granted tier, so a
 * grant never lowers a tier the player already earned.
 *
 * This module is pure (no imports) so the server and the client share it.
 */

export type VipTierId = 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond' | 'partner' | 'legend';

export interface VipTier {
  id: VipTierId;
  label: string;
  /** Lifetime wagered USD needed to earn this tier. */
  thresholdUsd: number;
}

export const VIP_TIERS: readonly VipTier[] = [
  { id: 'bronze', label: 'Bronze', thresholdUsd: 10_000 },
  { id: 'silver', label: 'Silver', thresholdUsd: 20_000 },
  { id: 'gold', label: 'Gold', thresholdUsd: 100_000 },
  { id: 'platinum', label: 'Platinum', thresholdUsd: 500_000 },
  { id: 'diamond', label: 'Diamond', thresholdUsd: 1_000_000 },
  // The id stays 'partner' so saved badges and bonus records keep working; it is shown as Obsidian.
  { id: 'partner', label: 'Obsidian', thresholdUsd: 10_000_000 },
  { id: 'legend', label: 'Legend', thresholdUsd: 100_000_000 },
];

export function isVipTierId(value: unknown): value is VipTierId {
  return typeof value === 'string' && VIP_TIERS.some((t) => t.id === value);
}

export function getVipTier(id: unknown): VipTier | null {
  return isVipTierId(id) ? (VIP_TIERS.find((t) => t.id === id) ?? null) : null;
}

function tierIndex(tier: VipTier | null): number {
  return tier ? VIP_TIERS.findIndex((t) => t.id === tier.id) : -1;
}

function cleanWager(wagerUsd: unknown): number {
  const n = Number(wagerUsd);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Highest tier whose wager threshold has been reached, or null below Bronze. */
export function getEarnedVipTier(wagerUsd: unknown): VipTier | null {
  const wager = cleanWager(wagerUsd);
  let earned: VipTier | null = null;
  for (const tier of VIP_TIERS) {
    if (wager >= tier.thresholdUsd) earned = tier;
  }
  return earned;
}

export interface VipStatus {
  wagerUsd: number;
  /** Tier reached through wagering alone. */
  earnedTier: VipTier | null;
  /** Tier an admin granted, if any (may be lower than earned). */
  grantedTier: VipTier | null;
  /** Tier to display: the higher of earned and granted. */
  tier: VipTier | null;
  /** True when the displayed tier comes from an admin grant, not from wagering. */
  isGranted: boolean;
  nextTier: VipTier | null;
  /** Wager amount where the current progress bar segment starts. */
  floorUsd: number;
  /** Wager amount where the current progress bar segment ends (next tier). */
  targetUsd: number;
  /** 0-100 progress toward the next tier. 100 once the top tier is reached. */
  progressPct: number;
  /** Wager still needed to reach the next tier. */
  remainingUsd: number;
  isMaxTier: boolean;
}

export function resolveVipStatus(wagerUsd: unknown, override?: unknown): VipStatus {
  const wager = cleanWager(wagerUsd);
  const earnedTier = getEarnedVipTier(wager);
  const grantedTier = getVipTier(override);
  const tier = tierIndex(grantedTier) > tierIndex(earnedTier) ? grantedTier : earnedTier;
  const isGranted = Boolean(grantedTier) && tier === grantedTier && tier !== earnedTier;

  const idx = tierIndex(tier);
  const nextTier = idx + 1 < VIP_TIERS.length ? VIP_TIERS[idx + 1] : null;
  const floorUsd = tier ? tier.thresholdUsd : 0;
  const targetUsd = nextTier ? nextTier.thresholdUsd : (tier?.thresholdUsd ?? 0);

  let progressPct = 100;
  let remainingUsd = 0;
  if (nextTier) {
    const span = Math.max(1, targetUsd - floorUsd);
    progressPct = Math.min(100, Math.max(0, ((wager - floorUsd) / span) * 100));
    remainingUsd = Math.max(0, targetUsd - wager);
  }

  return {
    wagerUsd: wager,
    earnedTier,
    grantedTier,
    tier,
    isGranted,
    nextTier,
    floorUsd,
    targetUsd,
    progressPct,
    remainingUsd,
    isMaxTier: !nextTier,
  };
}

/** Compact USD for tier thresholds: 10000 -> "$10K", 1000000 -> "$1M". */
export function formatVipThreshold(usd: number): string {
  if (usd >= 1_000_000) return `$${trimZeros(usd / 1_000_000)}M`;
  if (usd >= 1_000) return `$${trimZeros(usd / 1_000)}K`;
  return `$${trimZeros(usd)}`;
}

function trimZeros(n: number): string {
  return String(Number(n.toFixed(2)));
}
