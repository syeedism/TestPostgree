import { useMemo, useState } from 'react';
import { Crown, Search, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { VIP_TIERS, formatVipThreshold, resolveVipStatus, type VipTierId } from '../lib/vip';
import type { AdminUserRow } from '../types';
import { formatUsd } from './CryptoIcon';
import { AdminVipTransfers } from './AdminVipTransfers';
import { AdminVipReloadPanel } from './AdminVipReloadPanel';
import { PlayerAvatar } from './PlayerAvatar';
import { VIP_TIER_STYLES, VipBadge } from './VipBadge';

interface AdminVipPanelProps {
  /** Which part to show; leave out to show all three. */
  part?: 'badges' | 'transfers' | 'reload';
  users: AdminUserRow[];
  /** Called after the server accepted a grant (tier) or removal (null) so the parent can update its list. */
  onBadgeChanged: (userId: string, override: VipTierId | null) => void;
}

const MAX_ROWS = 100;

export function AdminVipPanel({ users, onBadgeChanged, part }: AdminVipPanelProps) {
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const rows = useMemo(
    () =>
      users.map((u) => ({
        user: u,
        vip: resolveVipStatus(u.wagerCompletedUsd, u.vipBadgeOverride),
      })),
    [users]
  );

  const counts = useMemo(() => {
    const byTier = new Map<VipTierId, number>();
    let unranked = 0;
    for (const { vip } of rows) {
      if (!vip.tier) unranked += 1;
      else byTier.set(vip.tier.id, (byTier.get(vip.tier.id) || 0) + 1);
    }
    return { byTier, unranked };
  }, [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? rows.filter(
          ({ user: u }) =>
            u.username.toLowerCase().includes(q) ||
            u.email.toLowerCase().includes(q) ||
            u.id.toLowerCase().includes(q)
        )
      : rows;
    return [...list].sort((a, b) => b.vip.wagerUsd - a.vip.wagerUsd);
  }, [rows, query]);

  const visible = filtered.slice(0, MAX_ROWS);

  const grant = async (u: AdminUserRow, tier: VipTierId) => {
    setBusyId(u.id);
    setMsg(null);
    try {
      await apiRequest(`/api/admin/users/${u.id}/vip-badge`, {
        method: 'POST',
        body: JSON.stringify({ tier }),
      });
      onBadgeChanged(u.id, tier);
      const label = VIP_TIERS.find((t) => t.id === tier)?.label ?? tier;
      setMsg({ ok: true, text: `${label} badge granted to ${u.username}.` });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to grant VIP badge.' });
    } finally {
      setBusyId(null);
    }
  };

  const revoke = async (u: AdminUserRow) => {
    setBusyId(u.id);
    setMsg(null);
    try {
      await apiRequest(`/api/admin/users/${u.id}/vip-badge`, { method: 'DELETE' });
      onBadgeChanged(u.id, null);
      setMsg({ ok: true, text: `Granted badge removed from ${u.username}.` });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to remove VIP badge.' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {(!part || part === 'transfers') && <AdminVipTransfers />}
      {(!part || part === 'reload') && <AdminVipReloadPanel users={users} />}
      {(!part || part === 'badges') && (
      <>
      <div className="bg-white dark:bg-night-900 border border-slate-200 dark:border-slate-800/80 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Crown className="w-4 h-4 text-amber-500 dark:text-amber-400" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">VIP Badges</h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Players earn a badge from their total wagered. Grant one instantly with a click; a grant never lowers
              a tier the player already earned.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-7 gap-2">
          {VIP_TIERS.map((t) => (
            <div
              key={t.id}
              className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-night-950 px-2 py-2 text-center"
            >
              <VipBadge tier={t.id} size="xs" />
              <div className="mt-1 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                {formatVipThreshold(t.thresholdUsd)}+
              </div>
              <div className="text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                {counts.byTier.get(t.id) || 0}
              </div>
            </div>
          ))}
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-night-950 px-2 py-2 text-center">
            <span className="text-[9px] font-bold uppercase tracking-wide text-slate-500">Unranked</span>
            <div className="mt-1 text-[10px] font-mono text-slate-500 dark:text-slate-400">&lt;$10K</div>
            <div className="text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white">
              {counts.unranked}
            </div>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-night-900 border border-slate-200 dark:border-slate-800/80 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Give a VIP badge ({filtered.length})
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              {filtered.length > MAX_ROWS
                ? `Showing the top ${MAX_ROWS} by wagered. Search to find a specific player.`
                : 'Sorted by total wagered.'}
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search username, email, ID..."
              className="w-full bg-slate-50 dark:bg-night-950 border border-slate-200 dark:border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        {msg && (
          <div
            className={`mx-5 mt-3 text-xs rounded-lg px-3.5 py-2 border ${
              msg.ok
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
            }`}
            role="status"
          >
            {msg.text}
          </div>
        )}

        {visible.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-500">No players match your search.</div>
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800/70">
            {visible.map(({ user: u, vip }) => {
              const busy = busyId === u.id;
              const granted = u.vipBadgeOverride;
              return (
                <li key={u.id} className="px-5 py-3 flex flex-col lg:flex-row lg:items-center gap-3 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0 lg:w-72 shrink-0">
                    <PlayerAvatar username={u.username} avatarUrl={u.avatarUrl} size="sm" isAdmin={u.isAdmin} />
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate">{u.username}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{u.email}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 lg:w-56 shrink-0">
                    <div className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatUsd(vip.wagerUsd)}
                    </div>
                    {vip.tier ? (
                      <span className="inline-flex items-center gap-1.5">
                        <VipBadge tier={vip.tier.id} />
                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                          {vip.isGranted ? 'granted' : 'earned'}
                        </span>
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-500">Unranked</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 lg:ml-auto">
                    {VIP_TIERS.map((t, tIdx) => {
                      const style = VIP_TIER_STYLES[t.id];
                      const Icon = style.Icon;
                      const isCurrent = vip.tier?.id === t.id;
                      const earnedIdx = vip.earnedTier
                        ? VIP_TIERS.findIndex((x) => x.id === vip.earnedTier!.id)
                        : -1;
                      // Granting at or below the earned tier would change nothing the player sees.
                      const alreadyEarned = tIdx <= earnedIdx;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          disabled={busy || isCurrent || alreadyEarned}
                          onClick={() => void grant(u, t.id)}
                          title={
                            isCurrent
                              ? `Currently ${t.label}`
                              : alreadyEarned
                                ? `${u.username} has already earned ${t.label} or higher`
                                : `Grant ${t.label}`
                          }
                          aria-label={`Grant ${t.label} to ${u.username}`}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-bold uppercase tracking-wide cursor-pointer transition-opacity disabled:cursor-not-allowed ${
                            style.chip
                          } ${isCurrent ? 'opacity-100 ring-1 ring-current' : 'opacity-70 hover:opacity-100'} ${
                            busy ? 'opacity-40' : ''
                          }`}
                        >
                          <Icon className="w-3 h-3" />
                          <span>{t.label}</span>
                        </button>
                      );
                    })}
                    {granted && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void revoke(u)}
                        title="Remove the granted badge (earned tiers are kept)"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-rose-500/40 text-[10px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer disabled:opacity-40"
                      >
                        <X className="w-3 h-3" />
                        Remove grant
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      </>
      )}
    </div>
  );
}
