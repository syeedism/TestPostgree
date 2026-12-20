import { Sparkles, Target } from 'lucide-react';
import type { ClientUser, UserWagerMilestone } from '../types';

const pctOf = (done: number, total: number) =>
  total > 0 ? Math.min(100, Math.max(0, (done / total) * 100)) : 100;

function statusClass(status: UserWagerMilestone['status']) {
  return status === 'COMPLETED'
    ? 'bg-yellow-400/15 border-yellow-400/45 text-yellow-700 dark:text-yellow-300'
    : status === 'CANCELLED'
      ? 'bg-red-500/15 border-red-500/40 text-red-600 dark:text-red-400'
      : 'bg-blue-500/15 border-blue-500/40 text-blue-700 dark:text-blue-300';
}

/** Profile card: every wager milestone bonus with live progress (updates as the user object updates). */
export function WagerMilestonesCard({ user }: { user: ClientUser }) {
  const all = user.wagerMilestones || [];
  const order = { ACTIVE: 0, COMPLETED: 1, CANCELLED: 2 } as const;
  const list = [...all]
    .filter((m) => m.status !== 'CANCELLED')
    .sort((a, b) => order[a.status] - order[b.status] || b.createdAt - a.createdAt);
  const active = list.filter((m) => m.status === 'ACTIVE').length;

  return (
    <div className="bg-white dark:bg-[#1A1815] border border-blue-500/40 rounded-xl p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-yellow-500 dark:text-yellow-400" />
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Wager Milestone Bonuses
          </h2>
        </div>
        <span className="text-[11px] font-mono text-slate-500">{active} active</span>
      </div>

      {list.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          No milestone bonuses yet. When you are assigned one, your progress will appear here and update live as you play.
        </p>
      ) : (
        <div className="space-y-2.5">
          {list.map((m) => {
            const pct = pctOf(m.progressWagerUsd, m.targetWagerUsd);
            return (
              <div
                key={m.id}
                className="rounded-xl bg-slate-50 dark:bg-[#11100E] border border-slate-200 dark:border-amber-500/[0.14] p-3 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-white">{m.title}</span>
                  <span className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded border uppercase ${statusClass(m.status)}`}>
                    {m.status}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${m.status === 'COMPLETED' ? 'bg-yellow-400' : 'bg-blue-600'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-600 dark:text-slate-400">
                  <span>
                    ${m.progressWagerUsd.toFixed(2)} / ${m.targetWagerUsd.toFixed(2)} ({pct.toFixed(0)}%) · ≥{' '}
                    {m.minOdd.toFixed(2)}x
                  </span>
                  <span className="text-yellow-600 dark:text-yellow-400 font-semibold">
                    +${m.rewardUsdt.toFixed(2)} USDT ({m.walletType.toUpperCase()})
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function MiniBar({ label, left, target, barClass }: { label: string; left: number; target: number; barClass: string }) {
  const done = pctOf(Math.max(0, target - left), target);
  return (
    <div className="flex items-center gap-1.5 min-w-0" title={`${label} wager: $${left.toFixed(2)} left of $${target.toFixed(2)}`}>
      <span className="text-[10px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400 shrink-0">{label}</span>
      <span className="w-14 sm:w-20 h-1.5 rounded-full bg-stone-200 dark:bg-white/10 overflow-hidden shrink-0">
        <span className={`block h-full transition-all duration-300 ${barClass}`} style={{ width: `${done}%` }} />
      </span>
      <span className="text-[10px] font-mono tabular-nums text-stone-700 dark:text-stone-300 whitespace-nowrap">
        ${left.toFixed(2)} left
      </span>
    </div>
  );
}

/** Minimal in-game strip: rain + bonus wager left and the nearest active milestone. Renders nothing if there is nothing to show. */
export function WagerMiniStrip({ user }: { user: ClientUser | null }) {
  if (!user) return null;
  const rainLeft = Math.max(0, user.rainWagerRemainingUsd || 0);
  const rainTarget = Math.max(user.rainWagerTargetUsd || 0, rainLeft);
  const bonusLeft = Math.max(0, user.bonusWagerRemainingUsd || 0);
  const bonusTarget = Math.max(user.bonusWagerTargetUsd || 0, bonusLeft);
  const ms = (user.wagerMilestones || [])
    .filter((m) => m.status === 'ACTIVE')
    .sort((a, b) => pctOf(b.progressWagerUsd, b.targetWagerUsd) - pctOf(a.progressWagerUsd, a.targetWagerUsd))[0];

  const showRain = rainLeft > 0;
  const showBonus = bonusLeft > 0;
  if (!showRain && !showBonus && !ms) return null;

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-stone-200 dark:border-amber-500/[0.14] bg-white/70 dark:bg-[#141210]/80 px-3 py-1.5">
      {showRain && <MiniBar label="Rain" left={rainLeft} target={rainTarget} barClass="bg-cyan-500" />}
      {showBonus && <MiniBar label="Bonus" left={bonusLeft} target={bonusTarget} barClass="bg-violet-500" />}
      {ms && (
        <div
          className="flex items-center gap-1.5 min-w-0"
          title={`${ms.title}: $${ms.progressWagerUsd.toFixed(2)} / $${ms.targetWagerUsd.toFixed(2)} at ≥${ms.minOdd}x`}
        >
          <Target className="w-3 h-3 text-yellow-500 shrink-0" />
          <span className="w-14 sm:w-20 h-1.5 rounded-full bg-stone-200 dark:bg-white/10 overflow-hidden shrink-0">
            <span
              className="block h-full bg-yellow-400 transition-all duration-300"
              style={{ width: `${pctOf(ms.progressWagerUsd, ms.targetWagerUsd)}%` }}
            />
          </span>
          <span className="text-[10px] font-mono tabular-nums text-stone-700 dark:text-stone-300 whitespace-nowrap">
            ${ms.progressWagerUsd.toFixed(0)}/${ms.targetWagerUsd.toFixed(0)} · +${ms.rewardUsdt.toFixed(2)}
          </span>
        </div>
      )}
    </div>
  );
}
