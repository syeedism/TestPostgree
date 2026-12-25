import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, ExternalLink, Loader2, RefreshCw, XCircle } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface Row {
  id: string;
  status: 'pending' | 'approved' | 'rejected';
  userId: string;
  username: string;
  platformName: string | null;
  platformUsername: string | null;
  claimedWagerUsd: number | null;
  tier: 1 | 2 | 3 | null;
  challengeMultiplier: number;
  submittedAt: number | null;
  reviewedAt: number | null;
  reviewedBy: string | null;
  adminNote: string | null;
  userTotalDepositedUsd: number;
}

const TIER_TEXT: Record<number, string> = {
  1: 'Wager $1,000 → $20 cash',
  2: 'Wager $5,000 → $100 cash',
  3: 'Wager $10,000 → $250 cash',
};

export function AdminVipTransfers() {
  const [filter, setFilter] = useState<'pending' | 'all'>('pending');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [images, setImages] = useState<Record<string, string | 'loading' | 'error'>>({});
  const [tierPick, setTierPick] = useState<Record<string, 1 | 2 | 3>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<{ requests: Row[] }>(`/api/admin/vip-transfers?status=${filter}`);
      setRows(res.requests);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not load requests.' });
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  const showImage = async (id: string) => {
    setImages((p) => ({ ...p, [id]: 'loading' }));
    try {
      const res = await apiRequest<{ image: string }>(`/api/admin/vip-transfers/${id}/betslip`);
      setImages((p) => ({ ...p, [id]: res.image }));
    } catch {
      setImages((p) => ({ ...p, [id]: 'error' }));
    }
  };

  const decide = async (r: Row, decision: 'approve' | 'reject') => {
    setBusyId(r.id);
    setMsg(null);
    try {
      await apiRequest(`/api/admin/vip-transfers/${r.id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, tier: tierPick[r.id] ?? r.tier, note: notes[r.id] || '' }),
      });
      setMsg({
        ok: true,
        text: decision === 'approve' ? `Approved @${r.username}. Their wager milestone is now active.` : `Rejected @${r.username}.`,
      });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not save.' });
    } finally {
      setBusyId(null);
    }
  };

  const pendingCount = rows?.filter((r) => r.status === 'pending').length ?? 0;

  return (
    <div className="bg-white dark:bg-night-900 border border-slate-200 dark:border-slate-800/80 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            VIP Transfer Requests{filter === 'pending' && pendingCount > 0 ? ` (${pendingCount})` : ''}
          </h2>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            Check the betslip multiplier matches, then approve. Approving starts the player&apos;s wager milestone; cash is paid to
            their Main Wallet automatically when they reach it. You can change the milestone before approving.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {(['pending', 'all'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                filter === f
                  ? 'border-amber-500 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                  : 'border-slate-300 text-slate-600 dark:border-white/10 dark:text-slate-300'
              }`}
            >
              {f === 'pending' ? 'Pending' : 'All'}
            </button>
          ))}
          <button type="button" onClick={() => void load()} aria-label="Refresh" className="cursor-pointer rounded-lg border border-slate-300 p-1.5 text-slate-600 dark:border-white/10 dark:text-slate-300">
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {msg && (
        <p className={`rounded-lg border px-3 py-2 text-xs ${msg.ok ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'border-rose-500/40 bg-rose-500/10 text-rose-500'}`}>
          {msg.text}
        </p>
      )}

      {!rows && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
      {rows && rows.length === 0 && <p className="text-xs text-slate-500">No {filter === 'pending' ? 'pending ' : ''}requests.</p>}

      <div className="space-y-3">
        {rows?.map((r) => {
          const img = images[r.id];
          const pick = tierPick[r.id] ?? r.tier ?? 1;
          return (
            <div key={r.id} className="rounded-xl border border-slate-200 p-4 dark:border-white/[0.08]">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    @{r.username}{' '}
                    <span className="ml-1 font-mono text-[11px] font-normal text-slate-500">deposited ${r.userTotalDepositedUsd.toFixed(2)}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                    From <b>{r.platformName}</b> as <b>{r.platformUsername}</b> · claims <b>${(r.claimedWagerUsd ?? 0).toLocaleString('en-US')}</b> wagered
                  </div>
                  <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                    Betslip must show <b className="font-mono text-amber-600 dark:text-amber-400">{r.challengeMultiplier.toFixed(2)}x</b> · wants: {r.tier ? TIER_TEXT[r.tier] : '—'}
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-500">
                    Submitted {r.submittedAt ? new Date(r.submittedAt).toLocaleString() : '—'}
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${
                    r.status === 'pending'
                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      : r.status === 'approved'
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-rose-500/15 text-rose-500'
                  }`}
                >
                  {r.status === 'pending' ? <Clock className="h-3 w-3" /> : r.status === 'approved' ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                  {r.status}
                </span>
              </div>

              <div className="mt-3">
                {!img && (
                  <button type="button" onClick={() => void showImage(r.id)} className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-white/10 dark:text-slate-200">
                    <ExternalLink className="h-3.5 w-3.5" /> View betslip
                  </button>
                )}
                {img === 'loading' && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
                {img === 'error' && <p className="text-xs text-rose-500">Could not load the betslip image.</p>}
                {img && img !== 'loading' && img !== 'error' && (
                  <img src={img} alt={`Betslip from ${r.username}`} className="max-h-96 w-full rounded-lg border border-slate-200 object-contain dark:border-white/10" />
                )}
              </div>

              {r.status === 'pending' ? (
                <div className="mt-3 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">Milestone:</span>
                    {([1, 2, 3] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTierPick((p) => ({ ...p, [r.id]: t }))}
                        className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                          pick === t
                            ? 'border-amber-500 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                            : 'border-slate-300 text-slate-600 dark:border-white/10 dark:text-slate-300'
                        }`}
                      >
                        {TIER_TEXT[t]}
                      </button>
                    ))}
                  </div>
                  <input
                    value={notes[r.id] || ''}
                    onChange={(e) => setNotes((p) => ({ ...p, [r.id]: e.target.value }))}
                    maxLength={300}
                    placeholder="Note to the player (required to reject)"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-800 dark:bg-night-950 dark:text-white"
                  />
                  <div className="flex gap-2">
                    <button type="button" disabled={busyId === r.id} onClick={() => void decide(r, 'approve')} className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-60">
                      {busyId === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Approve
                    </button>
                    <button type="button" disabled={busyId === r.id} onClick={() => void decide(r, 'reject')} className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-rose-500/50 px-3 py-2 text-xs font-bold text-rose-500 hover:bg-rose-500/10 disabled:opacity-60">
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-[11px] text-slate-500">
                  {r.status === 'approved' ? 'Approved' : 'Rejected'} by {r.reviewedBy || 'admin'}
                  {r.reviewedAt ? ` on ${new Date(r.reviewedAt).toLocaleString()}` : ''}
                  {r.tier ? ` · ${TIER_TEXT[r.tier]}` : ''}
                  {r.adminNote ? ` · "${r.adminNote}"` : ''}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
