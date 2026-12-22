import { Crown } from 'lucide-react';
import { resolveVipStatus } from '../lib/vip';
import type { ClientUser } from '../types';
import type { AppSectionId } from './AppSidebar';
import { PlayerAvatar } from './PlayerAvatar';
import { UpcomingTournaments } from './UpcomingTournaments';
import { VIP_TIER_STYLES, VipBadge } from './VipBadge';

interface HomeProfileCardProps {
  user: ClientUser;
  onNavigateSection?: (s: AppSectionId) => void;
  onOpenTournament?: (code: string | null) => void;
}

const money = (n: number) =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

/** Home page hero for signed-in players: avatar, username, VIP level with progress, and key account stats. */
export function HomeProfileCard({ user, onOpenTournament }: HomeProfileCardProps) {
  const vip = resolveVipStatus(user.wagerCompletedUsd, user.vipBadgeOverride);
  const nextStyle = vip.nextTier ? VIP_TIER_STYLES[vip.nextTier.id] : null;
  const barColor = (nextStyle ?? (vip.tier ? VIP_TIER_STYLES[vip.tier.id] : null))?.solid ?? 'bg-amber-500';
  const pct = Math.round(vip.progressPct);

  return (
    <section
      aria-label="Profile overview"
      className="holo-card home-profile-dark relative flex min-h-[190px] flex-col justify-center overflow-hidden rounded-2xl p-5 sm:p-7 animate-fade-up"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 right-0 h-[2px] valence-spectrum-bar"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-orange-300/40 blur-3xl"
      />

      <div className="relative z-10 space-y-5">
        <div className="flex items-center gap-4">
          <PlayerAvatar username={user.username} avatarUrl={user.avatarUrl} size="xl" isAdmin={user.isAdmin} />
          <div className="min-w-0 space-y-1.5">
            <div className="text-[11px] font-mono uppercase tracking-wider text-stone-600">
              Welcome back
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-stone-950 leading-tight truncate">
              {user.username}
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              {vip.tier ? (
                <VipBadge tier={vip.tier.id} size="md" />
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 dark:border-white/15 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                  <Crown className="w-3.5 h-3.5" />
                  Unranked
                </span>
              )}
              {vip.isGranted && (
                <span className="text-[10px] font-mono text-stone-600">granted by admin</span>
              )}
            </div>
          </div>
        </div>

        <div className="holo-glass rounded-xl p-3.5 space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs">
            <span className="font-semibold text-stone-900">
              {vip.nextTier ? (
                <>
                  VIP progress to <span className={nextStyle?.text}>{vip.nextTier.label}</span>
                </>
              ) : (
                'Top VIP tier reached'
              )}
            </span>
            <span className="font-mono tabular-nums text-stone-700">
              {vip.nextTier
                ? `${money(vip.wagerUsd)} / ${money(vip.targetUsd)} (${pct}%)`
                : `${money(vip.wagerUsd)} wagered`}
            </span>
          </div>
          <div
            className="w-full h-2.5 rounded-full bg-stone-900/10 overflow-hidden"
            role="progressbar"
            aria-label="VIP progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
          >
            <div
              className={`h-full transition-all duration-500 ${barColor}`}
              style={{ width: `${vip.progressPct}%` }}
            />
          </div>
          {vip.nextTier && (
            <p className="text-[11px] text-stone-600">
              Wager {money(vip.remainingUsd)} more to reach {vip.nextTier.label}.
            </p>
          )}
        </div>

        {onOpenTournament && (
          <div className="holo-glass rounded-xl p-3.5">
            <UpcomingTournaments
              limit={3}
              onDark
              onOpen={(code) => onOpenTournament(code)}
              onSeeAll={() => onOpenTournament(null)}
            />
          </div>
        )}
      </div>
    </section>
  );
}
