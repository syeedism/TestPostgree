import { Crown, Wallet } from 'lucide-react';
import { requestProfileTab } from './ProfileView';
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

/** Home page hero for signed-in players: who they are, their VIP climb, and the sand running to the next rain. */
export function HomeProfileCard({ user, onNavigateSection, onOpenTournament }: HomeProfileCardProps) {
  const vip = resolveVipStatus(user.wagerCompletedUsd, user.vipBadgeOverride);
  const nextStyle = vip.nextTier ? VIP_TIER_STYLES[vip.nextTier.id] : null;
  const barColor = (nextStyle ?? (vip.tier ? VIP_TIER_STYLES[vip.tier.id] : null))?.solid ?? 'bg-amber-500';
  const pct = Math.round(vip.progressPct);

  return (
    <section aria-label="Profile overview" className="hd-profile h-full p-5 sm:p-7 animate-fade-up">
      <div className="relative z-10 grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-6">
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

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => onNavigateSection?.('wallet')} className="hd-cta h-10 px-4 text-[13px]">
              <Wallet className="h-4 w-4" /> Wallet
            </button>
            <button
              type="button"
              onClick={() => {
                requestProfileTab('vip');
                onNavigateSection?.('profile');
              }}
              className="inline-flex h-10 items-center gap-2 rounded-[0.8rem] border border-white/15 bg-white/[0.04] px-4 text-[13px] font-semibold text-white hover:border-violet-300/60"
            >
              <Crown className="h-4 w-4 text-violet-300" /> VIP Club
            </button>
          </div>
        </div>

        {onOpenTournament && (
          <div className="min-w-0">
            <div className="hd-profile-tile h-full p-4">
              <UpcomingTournaments
                limit={3}
                onDark
                onOpen={(code) => onOpenTournament(code)}
                onSeeAll={() => onOpenTournament(null)}
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
