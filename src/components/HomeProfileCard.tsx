import { Crown } from 'lucide-react';
import { resolveVipStatus } from '../lib/vip';
import type { ClientUser, RainConfig, RainRound } from '../types';
import { RainHourglass, formatClock, useRainClock } from './RainHourglass';
import type { AppSectionId } from './AppSidebar';
import { PlayerAvatar } from './PlayerAvatar';
import { UpcomingTournaments } from './UpcomingTournaments';
import { VIP_TIER_STYLES, VipBadge } from './VipBadge';

interface HomeProfileCardProps {
  user: ClientUser;
  rainConfig: RainConfig;
  currentRainRound: RainRound | null;
  nextRainAt: number;
  onNavigateSection?: (s: AppSectionId) => void;
  onOpenTournament?: (code: string | null) => void;
}

const money = (n: number) =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

/** Home page hero for signed-in players: who they are, their VIP climb, and the sand running to the next rain. */
export function HomeProfileCard({ user, rainConfig, currentRainRound, nextRainAt, onNavigateSection, onOpenTournament }: HomeProfileCardProps) {
  const vip = resolveVipStatus(user.wagerCompletedUsd, user.vipBadgeOverride);
  const nextStyle = vip.nextTier ? VIP_TIER_STYLES[vip.nextTier.id] : null;
  const barColor = (nextStyle ?? (vip.tier ? VIP_TIER_STYLES[vip.tier.id] : null))?.solid ?? 'bg-amber-500';
  const pct = Math.round(vip.progressPct);
  const clock = useRainClock(rainConfig, currentRainRound, nextRainAt);

  return (
    <section aria-label="Profile overview" className="hd-profile p-5 sm:p-7 animate-fade-up">
      <div className="relative z-10 grid gap-6 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-stretch">
        <div className="min-w-0 space-y-5">
          <div className="flex items-center gap-4">
            <PlayerAvatar username={user.username} avatarUrl={user.avatarUrl} size="xl" isAdmin={user.isAdmin} />
            <div className="min-w-0 space-y-1.5">
              <div className="text-sm text-mist-400">Welcome back</div>
              <h1 className="hd-hero-title text-3xl sm:text-4xl text-white truncate">{user.username}</h1>
              <div className="flex flex-wrap items-center gap-2">
                {vip.tier ? (
                  <VipBadge tier={vip.tier.id} size="md" />
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-2.5 py-1 text-xs font-semibold text-mist-200">
                    <Crown className="w-3.5 h-3.5" />
                    Unranked
                  </span>
                )}
                {vip.isGranted && <span className="text-[11px] text-mist-400">granted by admin</span>}
              </div>
            </div>
          </div>

          <div className="hd-profile-tile p-4 space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-[13px]">
              <span className="font-semibold text-white">
                {vip.nextTier ? (
                  <>
                    VIP progress to <span className={nextStyle?.text}>{vip.nextTier.label}</span>
                  </>
                ) : (
                  'Top VIP tier reached'
                )}
              </span>
              <span className="tabular-nums text-mist-200">
                {vip.nextTier ? `${money(vip.wagerUsd)} / ${money(vip.targetUsd)} (${pct}%)` : `${money(vip.wagerUsd)} wagered`}
              </span>
            </div>
            <div
              className="w-full h-2 rounded-full bg-white/10 overflow-hidden"
              role="progressbar"
              aria-label="VIP progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
            >
              <div className={`h-full rounded-full transition-all duration-500 ${barColor}`} style={{ width: `${vip.progressPct}%` }} />
            </div>
            {vip.nextTier && (
              <p className="text-xs text-mist-400">Wager {money(vip.remainingUsd)} more to reach {vip.nextTier.label}.</p>
            )}
          </div>

          {onOpenTournament && (
            <div className="hd-profile-tile p-4">
              <UpcomingTournaments
                limit={3}
                onDark
                onOpen={(code) => onOpenTournament(code)}
                onSeeAll={() => onOpenTournament(null)}
              />
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => onNavigateSection?.('rain')}
          className="hd-profile-tile group flex items-center gap-4 p-4 text-left cursor-pointer transition-colors hover:border-amber-400/40 lg:flex-col lg:justify-center lg:gap-3 lg:text-center"
        >
          <RainHourglass elapsed={clock.elapsed} className="h-28 w-auto shrink-0 lg:h-40" />
          <span className="min-w-0">
            <span className="block text-[13px] text-mist-400">{clock.joinOpen ? 'Rain is open to join' : 'Next rain in'}</span>
            <span className="hd-countdown block text-4xl text-white">{formatClock(clock.remainingMs)}</span>
            <span className="mt-1 inline-flex items-center gap-1 text-[13px] font-semibold text-amber-300 group-hover:text-amber-200">
              {clock.joinOpen ? 'Join the rain' : 'See the rain'}
            </span>
          </span>
        </button>
      </div>
    </section>
  );
}
