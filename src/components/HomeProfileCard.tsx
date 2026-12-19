import { Crown, UserRound, Wallet } from 'lucide-react';
import { resolveVipStatus } from '../lib/vip';
import type { ClientUser } from '../types';
import type { AppSectionId } from './AppSidebar';
import { PlayerAvatar } from './PlayerAvatar';
import { VIP_TIER_STYLES, VipBadge } from './VipBadge';

interface HomeProfileCardProps {
  user: ClientUser;
  onNavigateSection: (s: AppSectionId) => void;
}

const money = (n: number) =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

/** Fits a narrow tile: cents under $1,000, whole dollars up to $1M, then compact ($1.25M). */
function statMoney(n: number): string {
  const v = Number.isFinite(n) ? n : 0;
  if (v >= 1_000_000) return `$${Number((v / 1_000_000).toFixed(2))}M`;
  if (v >= 1_000) return `$${Math.round(v).toLocaleString('en-US')}`;
  return `$${v.toFixed(2)}`;
}

/** Home page hero for signed-in players: avatar, username, VIP level with progress, and key account stats. */
export function HomeProfileCard({ user, onNavigateSection }: HomeProfileCardProps) {
  const vip = resolveVipStatus(user.wagerCompletedUsd, user.vipBadgeOverride);
  const nextStyle = vip.nextTier ? VIP_TIER_STYLES[vip.nextTier.id] : null;
  const barColor = (nextStyle ?? (vip.tier ? VIP_TIER_STYLES[vip.tier.id] : null))?.solid ?? 'bg-amber-500';
  const pct = Math.round(vip.progressPct);

  const stats = [
    { label: 'Main Balance', value: statMoney(user.totalBalanceUsd), tone: 'text-amber-600 dark:text-amber-400' },
    { label: 'Total Wagered', value: statMoney(user.wagerCompletedUsd || 0), tone: 'text-orange-600 dark:text-orange-400' },
    { label: 'Total Deposited', value: statMoney(user.totalDepositedUsd || 0), tone: 'text-emerald-600 dark:text-emerald-400' },
  ];

  return (
    <section
      aria-label="Profile overview"
      className="relative overflow-hidden rounded-2xl border border-stone-200 dark:border-amber-500/[0.16] bg-white dark:bg-[#18171A] p-5 sm:p-7 animate-fade-up"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 right-0 h-[2px] valence-spectrum-bar"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-amber-500/[0.07] blur-3xl"
      />

      <div className="relative z-10 space-y-5">
        <div className="flex items-center gap-4">
          <PlayerAvatar username={user.username} avatarUrl={user.avatarUrl} size="xl" isAdmin={user.isAdmin} />
          <div className="min-w-0 space-y-1.5">
            <div className="text-[11px] font-mono uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Welcome back
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-stone-950 dark:text-white leading-tight truncate">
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
                <span className="text-[10px] font-mono text-stone-500 dark:text-stone-400">granted by admin</span>
              )}
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-stone-50 dark:bg-[#111113] border border-stone-200 dark:border-amber-500/[0.14] p-3.5 space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs">
            <span className="font-semibold text-stone-900 dark:text-white">
              {vip.nextTier ? (
                <>
                  VIP progress to <span className={nextStyle?.text}>{vip.nextTier.label}</span>
                </>
              ) : (
                'Top VIP tier reached'
              )}
            </span>
            <span className="font-mono tabular-nums text-stone-600 dark:text-stone-400">
              {vip.nextTier
                ? `${money(vip.wagerUsd)} / ${money(vip.targetUsd)} (${pct}%)`
                : `${money(vip.wagerUsd)} wagered`}
            </span>
          </div>
          <div
            className="w-full h-2.5 rounded-full bg-stone-200 dark:bg-white/[0.08] overflow-hidden"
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
            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              Wager {money(vip.remainingUsd)} more to reach {vip.nextTier.label}.
            </p>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {stats.map((s) => (
            <div
              key={s.label}
              className="rounded-xl bg-stone-50 dark:bg-[#111113] border border-stone-200 dark:border-amber-500/[0.14] px-3 py-2.5 min-w-0"
            >
              <div className="text-[10px] sm:text-[11px] text-stone-500 dark:text-stone-400 truncate">{s.label}</div>
              <div className={`mt-0.5 font-mono tabular-nums font-bold text-sm sm:text-base truncate ${s.tone}`}>
                {s.value}
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigateSection('profile')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-[#221F25] dark:hover:bg-[#2C2830] border border-stone-200 dark:border-amber-500/25 text-stone-900 dark:text-white font-semibold text-xs whitespace-nowrap cursor-pointer transition-colors"
          >
            <UserRound className="w-4 h-4 text-amber-500" />
            <span>View Profile &amp; VIP</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateSection('wallet')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 hover:brightness-105 text-stone-950 font-bold text-xs whitespace-nowrap cursor-pointer transition-all"
          >
            <Wallet className="w-4 h-4" />
            <span>Open Wallets</span>
          </button>
        </div>
      </div>
    </section>
  );
}
