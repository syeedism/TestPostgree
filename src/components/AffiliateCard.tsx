import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Pencil, Users } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ClientUser } from '../types';

interface AffiliateStatus {
  enabled: boolean;
  code: string;
  pendingUsd: number;
  totalEarnedUsd: number;
  claimedUsd: number;
  referralCount: number;
  referrals: { username: string; joinedAt: number; deposited: boolean; earnedUsd: number }[];
  rules: {
    wagerPct: number;
    depositPct: number;
    depositFirstOnly: boolean;
    firstDepositBonusUsd: number;
    minDepositUsd: number;
    maxPerReferralUsd: number;
    wagerMultiplier: number;
    minClaimUsd: number;
  };
}

export function AffiliateCard({ onUserUpdate }: { onUserUpdate: (user: ClientUser) => void }) {
  const [status, setStatus] = useState<AffiliateStatus | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setStatus(await apiRequest<AffiliateStatus>('/api/affiliate/status'));
    } catch {
      // keep previous state
    }
  }, []);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(id);
  }, [load]);

  if (!status?.enabled) return null;

  const link = `${window.location.origin}/?ref=${status.code}`;
  const r = status.rules;

  const copy = () => {
    navigator.clipboard?.writeText(link).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  const saveCode = async () => {
    setBusy(true);
    setMsg(null);
    try {
      setStatus(
        await apiRequest<AffiliateStatus>('/api/affiliate/code', {
          method: 'POST',
          body: JSON.stringify({ code: draft }),
        })
      );
      setEditing(false);
      setMsg({ ok: true, text: 'Your code was updated. Old links with the previous code stop working.' });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not change code.' });
    } finally {
      setBusy(false);
    }
  };

  const claim = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await apiRequest<{ amount: number; status: AffiliateStatus; user: ClientUser }>(
        '/api/affiliate/claim',
        { method: 'POST' }
      );
      setStatus(res.status);
      onUserUpdate(res.user);
      setMsg({
        ok: true,
        text: `Claimed $${res.amount.toFixed(2)}${r.wagerMultiplier > 0 ? ` (Bonus Wallet, ${r.wagerMultiplier}x wager)` : ' to your Main Wallet'}.`,
      });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Claim failed.' });
    } finally {
      setBusy(false);
    }
  };

  const perks: string[] = [];
  if (r.wagerPct > 0) perks.push(`${r.wagerPct}% of every bet your friends make`);
  if (r.depositPct > 0)
    perks.push(`${r.depositPct}% of ${r.depositFirstOnly ? 'their first deposit' : 'all their deposits'}`);
  if (r.firstDepositBonusUsd > 0)
    perks.push(`$${r.firstDepositBonusUsd.toFixed(2)} when they make their first deposit of $${r.minDepositUsd}+`);

  const input =
    'w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-900 focus:border-yellow-400 focus:outline-none dark:border-white/[0.12] dark:bg-night-950 dark:text-white';

  return (
    <section
      id="affiliate-card"
      data-testid="affiliate-card"
      className="wallet-themed-surface space-y-4 rounded-xl border p-4 sm:p-5"
    >
      <div className="space-y-1">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <Users className="h-4 w-4 text-yellow-500" />
          <span>Affiliate — invite friends, earn</span>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Share your link. {perks.length ? `You earn ${perks.join(', ')}.` : ''} Bonus Wallet play never counts.
          {r.maxPerReferralUsd > 0 ? ` Up to $${r.maxPerReferralUsd.toFixed(2)} per friend.` : ''}
        </p>
      </div>

      <div className="space-y-2">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Your link
        </div>
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1 truncate rounded-lg bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-800 dark:bg-night-950 dark:text-slate-200">
            {link}
          </div>
          <button
            type="button"
            onClick={copy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
        {editing ? (
          <div className="flex items-center gap-2">
            <input
              className={input}
              value={draft}
              maxLength={16}
              placeholder="YOURNAME"
              onChange={(e) => setDraft(e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase())}
            />
            <button
              type="button"
              disabled={busy || draft.length < 4}
              onClick={() => void saveCode()}
              className="rounded-lg bg-amber-400 px-3 py-2 text-xs font-bold text-slate-950 disabled:opacity-40"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-white/[0.12] dark:text-slate-300"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setDraft(status.code);
              setEditing(true);
              setMsg(null);
            }}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-600 hover:underline dark:text-amber-400"
          >
            <Pencil className="h-3 w-3" /> Code: <span className="font-mono">{status.code}</span> — make your own
          </button>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
        {[
          ['Friends', String(status.referralCount)],
          ['Earned', `$${status.totalEarnedUsd.toFixed(2)}`],
          ['To claim', `$${status.pendingUsd.toFixed(2)}`],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-white/[0.08] dark:bg-night-950">
            <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">{k}</div>
            <div className="font-bold text-slate-900 dark:text-white">{v}</div>
          </div>
        ))}
      </div>

      <button
        type="button"
        disabled={busy || status.pendingUsd < Math.max(0.01, r.minClaimUsd)}
        onClick={() => void claim()}
        className="w-full rounded-lg bg-amber-400 px-3 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {busy ? 'Working…' : `Claim $${status.pendingUsd.toFixed(2)}`}
        {status.pendingUsd < Math.max(0.01, r.minClaimUsd) ? ` (min $${Math.max(0.01, r.minClaimUsd).toFixed(2)})` : ''}
      </button>

      {status.referrals.length > 0 && (
        <div className="space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Your friends
          </div>
          <ul className="divide-y divide-slate-200 text-xs dark:divide-white/[0.08]">
            {status.referrals.slice(0, 10).map((f) => (
              <li key={f.username} className="flex items-center justify-between py-1.5">
                <span className="text-slate-800 dark:text-slate-200">
                  {f.username}
                  {f.deposited ? '' : ' · no deposit yet'}
                </span>
                <span className="font-mono text-emerald-600 dark:text-emerald-400">+${f.earnedUsd.toFixed(2)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {msg && (
        <p className={`text-[11px] font-mono ${msg.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
          {msg.text}
        </p>
      )}
    </section>
  );
}
