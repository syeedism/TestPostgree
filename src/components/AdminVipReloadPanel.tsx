import { useCallback, useEffect, useMemo, useState } from 'react';
import { Gift, Loader2, Search } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { VIP_TIERS, resolveVipStatus, type VipTierId } from '../lib/vip';
import type { AdminUserRow } from '../types';

interface AdminReloadRow {
  id: string;
  userId: string;
  username: string;
  amountUsd: number;
  wagerMult: number;
  note: string;
  grantedAt: number;
  expiresAt: number | null;
  claimedAt: number | null;
}

type Target = 'player' | 'tier';

const inputCls =
  'w-full bg-slate-50 dark:bg-night-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500';
const labelCls = 'block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1';

/** Admin form to send a VIP Reload to one player or a whole VIP tier, plus the recent sends. */
export function AdminVipReloadPanel({ users }: { users: AdminUserRow[] }) {
  const [target, setTarget] = useState<Target>('player');
  const [query, setQuery] = useState('');
  const [playerId, setPlayerId] = useState<string>('');
  const [tier, setTier] = useState<VipTierId>('bronze');
  const [amount, setAmount] = useState('10');
  const [wagerMult, setWagerMult] = useState('0');
  const [expiresInDays, setExpiresInDays] = useState('7');
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [recent, setRecent] = useState<AdminReloadRow[] | null>(null);

  const players = useMemo(() => users.filter((u) => !u.isAdmin), [users]);
  const tierCounts = useMemo(() => {
    const m = new Map<VipTierId, number>();
    for (const u of players) {
      if (u.suspended) continue;
      const t = resolveVipStatus(u.wagerCompletedUsd, u.vipBadgeOverride).tier;
      if (t) m.set(t.id, (m.get(t.id) || 0) + 1);
    }
    return m;
  }, [players]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return players
      .filter((u) => u.username.toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || u.id.toLowerCase().includes(q))
      .slice(0, 8);
  }, [players, query]);

  const picked = players.find((u) => u.id === playerId) ?? null;
  const count = target === 'player' ? (picked ? 1 : 0) : tierCounts.get(tier) || 0;
  const amountNum = Number(amount);
  const wagerNum = Number(wagerMult) || 0;
  const daysNum = Math.floor(Number(expiresInDays) || 0);
  const amountOk = Number.isFinite(amountNum) && amountNum >= 0.01 && amountNum <= 10_000;
  const canSend = amountOk && count > 0 && wagerNum >= 0 && wagerNum <= 100 && daysNum >= 0 && daysNum <= 365;
  const targetLabel =
    target === 'player' ? (picked ? picked.username : 'no player') : `all ${VIP_TIERS.find((t) => t.id === tier)?.label} VIPs`;

  const loadRecent = useCallback(async () => {
    try {
      const res = await apiRequest<{ reloads: AdminReloadRow[] }>('/api/admin/vip-reloads');
      setRecent(res.reloads ?? []);
    } catch {
      setRecent((prev) => prev ?? []);
    }
  }, []);
  useEffect(() => {
    void loadRecent();
  }, [loadRecent]);

  const send = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const body =
        target === 'player'
          ? { userId: playerId, amountUsd: amountNum, wagerMult: wagerNum, expiresInDays: daysNum, note }
          : { tier, amountUsd: amountNum, wagerMult: wagerNum, expiresInDays: daysNum, note };
      const res = await apiRequest<{ ok: boolean; count: number }>('/api/admin/vip-reloads', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setMsg({ ok: true, text: `Sent a $${amountNum.toFixed(2)} reload to ${res.count} player${res.count === 1 ? '' : 's'}. They were notified.` });
      setConfirming(false);
      setNote('');
      void loadRecent();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not send the reload.' });
    } finally {
      setBusy(false);
    }
  };

  const now = Date.now();
  const statusOf = (r: AdminReloadRow) =>
    r.claimedAt ? 'Claimed' : r.expiresAt && r.expiresAt <= now ? 'Expired' : 'Waiting';

  return (
    <div data-testid="admin-vip-reload" className="bg-white dark:bg-night-900 border border-slate-200 dark:border-slate-800/80 rounded-xl p-5 space-y-4">
      <div className="flex items-center gap-2">
        <Gift className="w-4 h-4 text-amber-500 dark:text-amber-400" />
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Send a VIP Reload</h2>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            Players get a notification and claim it in Profile &gt; VIP. With a wager it goes to the Bonus Wallet; at 0x it goes to the Main Wallet.
          </p>
        </div>
      </div>

      <div className="flex gap-1.5">
        {(['player', 'tier'] as Target[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              setTarget(t);
              setConfirming(false);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
              target === t
                ? 'bg-amber-500 border-amber-500 text-stone-950'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-amber-500/60'
            }`}
          >
            {t === 'player' ? 'One player' : 'A whole VIP tier'}
          </button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {target === 'player' ? (
          <div className="sm:col-span-2">
            <label className={labelCls}>Player</label>
            {picked ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/[0.06] px-3 py-1.5 text-xs">
                <span className="truncate">
                  <span className="font-semibold text-slate-900 dark:text-white">{picked.username}</span>{' '}
                  <span className="text-slate-500">{picked.email}</span>
                </span>
                <button type="button" onClick={() => setPlayerId('')} className="text-amber-700 dark:text-amber-400 font-semibold cursor-pointer">
                  Change
                </button>
              </div>
            ) : (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search username, email, ID..."
                  className={`${inputCls} pl-8`}
                  data-testid="vip-reload-search"
                />
                {matches.length > 0 && (
                  <ul className="absolute z-10 mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-night-950 shadow-lg text-xs max-h-56 overflow-auto">
                    {matches.map((u) => (
                      <li key={u.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setPlayerId(u.id);
                            setQuery('');
                            setConfirming(false);
                          }}
                          className="w-full text-left px-3 py-1.5 hover:bg-amber-500/10 cursor-pointer"
                        >
                          <span className="font-semibold text-slate-900 dark:text-white">{u.username}</span>{' '}
                          <span className="text-slate-500">{u.email}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="sm:col-span-2">
            <label className={labelCls}>VIP tier</label>
            <select
              value={tier}
              onChange={(e) => {
                setTier(e.target.value as VipTierId);
                setConfirming(false);
              }}
              className={inputCls}
              data-testid="vip-reload-tier"
            >
              {VIP_TIERS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label} ({tierCounts.get(t.id) || 0} players)
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className={labelCls}>Amount per player (USD)</label>
          <input type="number" min={0.01} max={10000} step="0.01" value={amount} onChange={(e) => { setAmount(e.target.value); setConfirming(false); }} className={inputCls} data-testid="vip-reload-amount" />
        </div>
        <div>
          <label className={labelCls}>Wager requirement (x)</label>
          <input type="number" min={0} max={100} step="1" value={wagerMult} onChange={(e) => { setWagerMult(e.target.value); setConfirming(false); }} className={inputCls} data-testid="vip-reload-wager" />
        </div>
        <div>
          <label className={labelCls}>Expires after (days, 0 = never)</label>
          <input type="number" min={0} max={365} step="1" value={expiresInDays} onChange={(e) => { setExpiresInDays(e.target.value); setConfirming(false); }} className={inputCls} data-testid="vip-reload-days" />
        </div>
        <div>
          <label className={labelCls}>Note to the player (optional)</label>
          <input maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Thanks for playing!" className={inputCls} data-testid="vip-reload-note" />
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

      {confirming ? (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/[0.06] p-3 text-xs space-y-2" data-testid="vip-reload-confirm">
          <p className="text-slate-800 dark:text-slate-200">
            Send ${amountNum.toFixed(2)} to {targetLabel}
            {count > 1 ? ` (${count} players, up to $${(amountNum * count).toFixed(2)} in total)` : ''}, {wagerNum > 0 ? `${wagerNum}x wager` : 'no wager'},{' '}
            {daysNum > 0 ? `expires in ${daysNum} day${daysNum === 1 ? '' : 's'}` : 'no expiry'}?
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void send()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 font-bold text-stone-950 cursor-pointer disabled:opacity-50"
              data-testid="vip-reload-confirm-send"
            >
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Yes, send it
            </button>
            <button type="button" disabled={busy} onClick={() => setConfirming(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={!canSend}
          onClick={() => {
            setMsg(null);
            setConfirming(true);
          }}
          className="rounded-lg bg-gradient-to-b from-amber-300 to-amber-500 px-4 py-2 text-sm font-extrabold text-stone-950 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          data-testid="vip-reload-send"
        >
          Send reload{count > 1 ? ` to ${count} players` : ''}
        </button>
      )}

      <div className="space-y-1.5">
        <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Recent reloads</div>
        {recent === null ? (
          <div className="text-xs text-slate-500">Loading...</div>
        ) : recent.length === 0 ? (
          <div className="text-xs text-slate-500">None sent yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-1 pr-3 font-semibold">Player</th>
                  <th className="py-1 pr-3 font-semibold">Amount</th>
                  <th className="py-1 pr-3 font-semibold">Wager</th>
                  <th className="py-1 pr-3 font-semibold">Sent</th>
                  <th className="py-1 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                {recent.slice(0, 20).map((r) => {
                  const st = statusOf(r);
                  return (
                    <tr key={r.id}>
                      <td className="py-1.5 pr-3 font-semibold text-slate-900 dark:text-white">{r.username}</td>
                      <td className="py-1.5 pr-3 font-mono tabular-nums">${r.amountUsd.toFixed(2)}</td>
                      <td className="py-1.5 pr-3">{r.wagerMult > 0 ? `${r.wagerMult}x` : 'none'}</td>
                      <td className="py-1.5 pr-3 text-slate-500">{new Date(r.grantedAt).toLocaleDateString()}</td>
                      <td className={`py-1.5 ${st === 'Claimed' ? 'text-emerald-600 dark:text-emerald-400' : st === 'Expired' ? 'text-slate-500' : 'text-amber-600 dark:text-amber-400'}`}>
                        {st}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
