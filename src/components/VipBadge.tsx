import { Award, Coins, Crown, Gem, Hexagon, Sparkle, Star, Medal } from 'lucide-react';
import type { ComponentType } from 'react';
import {
  VIP_TIERS,
  formatVipThreshold,
  getVipTier,
  resolveVipStatus,
  type VipTierId,
} from '../lib/vip';
import type { ClientUser } from '../types';

interface TierStyle {
  Icon: ComponentType<{ className?: string }>;
  /** Pill: background, border and text colour. */
  chip: string;
  /** Solid colour for progress bars and ladder dots. */
  solid: string;
  /** Soft colour for the ladder when a tier is reached. */
  text: string;
}

export const VIP_TIER_STYLES: Record<VipTierId, TierStyle> = {
  bronze: {
    Icon: Medal,
    chip: 'bg-orange-500/15 border-orange-500/45 text-orange-700 dark:text-orange-300',
    solid: 'bg-orange-500',
    text: 'text-orange-600 dark:text-orange-400',
  },
  silver: {
    Icon: Award,
    chip: 'bg-slate-400/20 border-slate-400/55 text-slate-700 dark:text-slate-200',
    solid: 'bg-slate-400',
    text: 'text-slate-600 dark:text-slate-300',
  },
  gold: {
    Icon: Coins,
    chip: 'bg-yellow-400/20 border-yellow-500/55 text-yellow-700 dark:text-yellow-300',
    solid: 'bg-yellow-400',
    text: 'text-yellow-600 dark:text-yellow-400',
  },
  platinum: {
    Icon: Sparkle,
    chip: 'bg-cyan-400/15 border-cyan-400/50 text-cyan-700 dark:text-cyan-200',
    solid: 'bg-cyan-400',
    text: 'text-cyan-600 dark:text-cyan-300',
  },
  diamond: {
    Icon: Gem,
    chip: 'bg-sky-500/15 border-sky-500/50 text-sky-700 dark:text-sky-300',
    solid: 'bg-sky-500',
    text: 'text-sky-600 dark:text-sky-400',
  },
  partner: {
    Icon: Hexagon,
    chip: 'bg-zinc-900/80 border-violet-400/55 text-violet-200 dark:bg-zinc-900 dark:text-violet-200',
    solid: 'bg-violet-500',
    text: 'text-violet-600 dark:text-violet-300',
  },
  legend: {
    Icon: Star,
    chip: 'bg-gradient-to-r from-amber-400/25 to-rose-500/25 border-amber-400/70 text-amber-700 dark:text-amber-200',
    solid: 'bg-amber-400',
    text: 'text-amber-600 dark:text-amber-300',
  },
};

/** The badge tier a player displays: the higher of earned-by-wager and admin-granted. */
export function getUserVipTierId(
  user: Pick<ClientUser, 'wagerCompletedUsd' | 'vipBadgeOverride'> | null | undefined
): VipTierId | null {
  if (!user) return null;
  return resolveVipStatus(user.wagerCompletedUsd, user.vipBadgeOverride).tier?.id ?? null;
}

interface VipBadgeProps {
  tier: VipTierId | string | null | undefined;
  size?: 'xs' | 'sm' | 'md';
  /** Icon only (still has an accessible label and tooltip). */
  iconOnly?: boolean;
  className?: string;
}

/** Small VIP tier pill. Renders nothing for an unknown or missing tier. */
export function VipBadge({ tier, size = 'sm', iconOnly = false, className = '' }: VipBadgeProps) {
  const def = getVipTier(tier);
  if (!def) return null;
  const style = VIP_TIER_STYLES[def.id];
  const Icon = style.Icon;
  const sizing =
    size === 'xs'
      ? 'text-[9px] px-1 py-px gap-0.5'
      : size === 'md'
        ? 'text-xs px-2.5 py-1 gap-1.5'
        : 'text-[10px] px-1.5 py-0.5 gap-1';
  const iconSize = size === 'xs' ? 'w-2.5 h-2.5' : size === 'md' ? 'w-3.5 h-3.5' : 'w-3 h-3';
  return (
    <span
      title={`${def.label} VIP`}
      aria-label={`${def.label} VIP`}
      className={`inline-flex items-center shrink-0 rounded-md border font-bold uppercase tracking-wide leading-none ${sizing} ${style.chip} ${className}`}
    >
      <Icon className={`${iconSize} shrink-0`} />
      {!iconOnly && <span>{def.label}</span>}
    </span>
  );
}

/** Compact sidebar row: current badge (or "Unranked") with a thin progress bar toward the next tier. */
export function VipSidebarRow({ user }: { user: ClientUser }) {
  const vip = resolveVipStatus(user.wagerCompletedUsd, user.vipBadgeOverride);
  const barColor = (vip.nextTier ? VIP_TIER_STYLES[vip.nextTier.id] : vip.tier ? VIP_TIER_STYLES[vip.tier.id] : null)?.solid;
  return (
    <div className="space-y-1" title={vip.nextTier ? `${Math.round(vip.progressPct)}% to ${vip.nextTier.label}` : 'Top VIP tier'}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-stone-500 dark:text-stone-400">VIP</span>
        {vip.tier ? (
          <VipBadge tier={vip.tier.id} size="xs" />
        ) : (
          <span className="text-[10px] font-mono text-stone-500 dark:text-stone-400">Unranked</span>
        )}
      </div>
      <div className="w-full h-1 rounded-full bg-stone-200 dark:bg-white/10 overflow-hidden">
        <div
          className={`h-full transition-all duration-500 ${barColor ?? 'bg-amber-500'}`}
          style={{ width: `${vip.progressPct}%` }}
        />
      </div>
    </div>
  );
}

/** Profile card: current VIP badge, progress bar to the next tier, and the full tier ladder. */
export function VipProgressCard({ user }: { user: ClientUser }) {
  const vip = resolveVipStatus(user.wagerCompletedUsd, user.vipBadgeOverride);
  const currentStyle = vip.tier ? VIP_TIER_STYLES[vip.tier.id] : null;
  const nextStyle = vip.nextTier ? VIP_TIER_STYLES[vip.nextTier.id] : null;
  const pct = Math.round(vip.progressPct);
  const money = (n: number) =>
    `$${n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

  return (
    <div
      id="vip-progress"
      className="bg-white dark:bg-night-900 border border-amber-500/40 rounded-xl p-5 space-y-4 scroll-mt-24"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Crown className="w-4 h-4 text-amber-500 dark:text-amber-400" />
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">VIP Status</h2>
        </div>
        {vip.tier ? (
          <VipBadge tier={vip.tier.id} size="md" />
        ) : (
          <span className="text-[11px] font-mono text-slate-500">Not ranked yet</span>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs">
          <span className="font-semibold text-slate-900 dark:text-white">
            {vip.nextTier ? (
              <>
                Progress to <span className={nextStyle?.text}>{vip.nextTier.label}</span>
              </>
            ) : (
              'Top tier reached'
            )}
          </span>
          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
            {vip.nextTier
              ? `${money(vip.wagerUsd)} / ${money(vip.targetUsd)} (${pct}%)`
              : `${money(vip.wagerUsd)} wagered`}
          </span>
        </div>

        <div
          className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden"
          role="progressbar"
          aria-label="VIP progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
        >
          <div
            className={`h-full transition-all duration-500 ${
              (nextStyle ?? currentStyle)?.solid ?? 'bg-amber-500'
            }`}
            style={{ width: `${vip.progressPct}%` }}
          />
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          {vip.nextTier
            ? `Wager ${money(vip.remainingUsd)} more to reach ${vip.nextTier.label}.`
            : 'You have reached the highest VIP tier.'}
          {vip.isGranted && vip.tier ? ` Your ${vip.tier.label} badge was granted by an admin.` : ''}
        </p>
      </div>

      <ol className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        {VIP_TIERS.map((t) => {
          const style = VIP_TIER_STYLES[t.id];
          const Icon = style.Icon;
          const idx = VIP_TIERS.findIndex((x) => x.id === t.id);
          const currentIdx = vip.tier ? VIP_TIERS.findIndex((x) => x.id === vip.tier!.id) : -1;
          const reached = idx <= currentIdx;
          const isCurrent = idx === currentIdx;
          return (
            <li
              key={t.id}
              className={`rounded-lg border px-2 py-2 text-center transition-colors ${
                isCurrent
                  ? `${style.chip} ring-1 ring-current`
                  : reached
                    ? 'border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/[0.04]'
                    : 'border-slate-200 dark:border-white/[0.07] opacity-55'
              }`}
            >
              <Icon className={`w-4 h-4 mx-auto ${reached ? style.text : 'text-slate-400'}`} />
              <div className="mt-1 text-[10px] font-bold uppercase tracking-wide text-slate-800 dark:text-slate-100">
                {t.label}
              </div>
              <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                {formatVipThreshold(t.thresholdUsd)}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
