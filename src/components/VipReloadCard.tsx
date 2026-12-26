import { useCallback, useEffect, useState } from 'react';
import { Gift, Loader2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ClientUser } from '../types';
import { reloadState, type VipReloadItem } from '../lib/vipReload';

function expiryText(expiresAt: number | null, now: number): string {
  if (!expiresAt) return 'No expiry';
  const ms = expiresAt - now;
  if (ms >= 86_400_000) {
    const days = Math.ceil(ms / 86_400_000);
    return `Expires in ${days} day${days === 1 ? '' : 's'}`;
  }
  const hours = Math.max(1, Math.floor(ms / 3_600_000));
  return `Expires in ${hours} hour${hours === 1 ? '' : 's'}`;
}

const walletText = (r: VipReloadItem) => (r.wagerMult > 0 ? `Bonus Wallet, ${r.wagerMult}x wager` : 'Main Wallet');

/** Reloads the admin sent this player, with a Claim button for each one still open. Shown in Profile > VIP. */
export function VipReloadCard({ user, onUserUpdate }: { user: ClientUser; onUserUpdate: (u: ClientUser) => void }) {
  const [reloads, setReloads] = useState<VipReloadItem[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<{ reloads?: VipReloadItem[] }>('/api/vip/status');
      setReloads(Array.isArray(res.reloads) ? res.reloads : []);
    } catch {
      setReloads((prev) => prev ?? []);
    }
  }, []);

  useEffect(() => {
    void load();
    // A new reload arrives as a notification; refresh when the wallet or notifications change.
    const onUpdate = () => void load();
    window.addEventListener('vip-reload:refresh', onUpdate);
    const t = window.setInterval(onUpdate, 60_000);
    return () => {
      window.removeEventListener('vip-reload:refresh', onUpdate);
      window.clearInterval(t);
    };
  }, [load, user.id]);

  const claim = async (r: VipReloadItem) => {
    setBusyId(r.id);
    setMsg(null);
    try {
      const res = await apiRequest<{ amount: number; wagerMult: number; user: ClientUser }>(`/api/vip/reloads/${r.id}/claim`, {
        method: 'POST',
      });
      if (res.user) onUserUpdate(res.user);
      setMsg({
        ok: true,
        text: `$${res.amount.toFixed(2)} added to your ${res.wagerMult > 0 ? `Bonus Wallet (${res.wagerMult}x wager)` : 'Main Wallet'}.`,
      });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not claim this reload.' });
    } finally {
      setBusyId(null);
      void load();
    }
  };

  const now = Date.now();
  const list = reloads ?? [];
  const open = list.filter((r) => reloadState(r, now) === 'ready');
  const past = list.filter((r) => reloadState(r, now) !== 'ready').slice(0, 5);

  return (
    <div
      id="hd-vip-reload"
      data-testid="vip-reload-card"
      className="scroll-mt-40 bg-white dark:bg-night-900 border border-stone-200 dark:border-[var(--hd-line)] rounded-xl p-5 space-y-4"
    >
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
          <Gift className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            VIP Reload
            {open.length > 0 && (
              <span className="ml-2 inline-flex items-center rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-stone-950 align-middle">
                {open.length} to claim
              </span>
            )}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Bonuses the HourDrop team sends to VIP players. Claim each one here before it expires.
          </p>
        </div>
      </div>

      {msg && (
        <div
          role="status"
          className={`text-xs rounded-lg px-3.5 py-2 border ${
            msg.ok
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          {msg.text}
        </div>
      )}

      {reloads === null ? (
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading reloads...
        </div>
      ) : open.length === 0 ? (
        <div className="rounded-lg border border-dashed border-stone-300 dark:border-[var(--hd-line)] px-4 py-5 text-center text-xs text-slate-500 dark:text-slate-400">
          No reload to claim right now. When one is sent to you, it shows up here and in your notifications.
        </div>
      ) : (
        <ul className="space-y-2">
          {open.map((r) => (
            <li
              key={r.id}
              data-testid="vip-reload-row"
              className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-500/30 bg-amber-500/[0.06] px-4 py-3"
            >
              <div className="min-w-0 flex-1">
                <div className="font-mono text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">
                  ${r.amountUsd.toFixed(2)}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  {walletText(r)} · {expiryText(r.expiresAt, now)}
                </div>
                {r.note && <div className="mt-0.5 text-[11px] text-slate-700 dark:text-slate-300 break-words">{r.note}</div>}
              </div>
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => void claim(r)}
                data-testid="vip-reload-claim"
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-b from-amber-300 to-amber-500 px-4 py-2 text-sm font-extrabold text-stone-950 hover:brightness-105 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
              >
                {busyId === r.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Claim
              </button>
            </li>
          ))}
        </ul>
      )}

      {past.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Earlier</div>
          <ul className="divide-y divide-stone-200 dark:divide-[var(--hd-line)] text-xs">
            {past.map((r) => {
              const st = reloadState(r, now);
              return (
                <li key={r.id} className="flex items-center justify-between gap-3 py-1.5">
                  <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">${r.amountUsd.toFixed(2)}</span>
                  <span className="text-slate-500 dark:text-slate-400 truncate">{walletText(r)}</span>
                  <span className={st === 'claimed' ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'}>
                    {st === 'claimed' ? `Claimed ${new Date(r.claimedAt!).toLocaleDateString()}` : 'Expired'}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
