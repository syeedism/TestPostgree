import { BotTag } from './BotTag';
import { PokerTerms } from './PokerTerms';
import { ArrowLeft, Layers, Link2, Lock, Plus, Trophy, Users, X } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ModalPortal } from '../../ModalPortal';
import { apiRequest } from '../../../lib/api';
import {
  MAX_PAYOUT_PLACES,
  PAYOUT_PRESETS,
  computePayouts,
  placeLabel,
} from '../../../lib/pokerPayouts';
import type { ClientUser, PokerMttDetail, PokerMttSummary } from '../../../types';
import { PokerStartTime, formatPokerCountdown } from './PokerStartTime';

interface Props {
  user: ClientUser | null;
  pokerRefreshTick?: number;
  onUserUpdate: (u: ClientUser) => void;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
  /** Open a (child) table by id in the poker table view. */
  onOpenTable: (tableId: string) => void;
  initialMttId?: string | null;
}

const usd = (n: number) => `$${(Math.round(n * 100) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

/** Copies (or shares, on phones) the invite link of a multi-table tournament. */
async function shareMttLink(m: { name: string; shareCode: string }, notify: (msg: string) => void) {
  const url = `${window.location.origin}/?mtt=${encodeURIComponent(m.shareCode)}`;
  let copied = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      copied = true;
    }
  } catch { /* fall through */ }
  if (!copied) {
    try {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      copied = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch { /* ignore */ }
  }
  if (copied) {
    notify(`Tournament link copied (code ${m.shareCode}).`);
    return;
  }
  if (navigator.share) {
    try { await navigator.share({ title: m.name, url }); return; } catch { /* cancelled */ }
  }
  notify(`Share this link: ${url}`);
}

function statusBadge(s: PokerMttSummary['status']) {
  const map = {
    registering: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300',
    running: 'bg-amber-500/15 text-amber-600 dark:text-amber-300',
    finished: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
    cancelled: 'bg-rose-500/15 text-rose-600 dark:text-rose-300',
  } as const;
  const label = { registering: 'Registering', running: 'Running', finished: 'Finished', cancelled: 'Cancelled' }[s];
  return <span className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide ${map[s]}`}>{label}</span>;
}

export function PokerMttPanel({ user, pokerRefreshTick = 0, onUserUpdate, onRequireAuth, onNotify, onOpenTable, initialMttId = null }: Props) {
  const [list, setList] = useState<PokerMttSummary[]>([]);
  const [detail, setDetail] = useState<PokerMttDetail | null>(null);
  const [openId, setOpenId] = useState<string | null>(initialMttId);
  const [creating, setCreating] = useState(false);
  useEffect(() => { if (initialMttId) setOpenId(initialMttId); }, [initialMttId]);
  const [busy, setBusy] = useState(false);
  const [passcodeFor, setPasscodeFor] = useState<PokerMttSummary | null>(null);
  const [passcode, setPasscode] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    try {
      const d = await apiRequest<{ tournaments: PokerMttSummary[] }>('/api/poker/mtt');
      setList(d.tournaments ?? []);
    } catch { /* keep last list */ }
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    try {
      const d = await apiRequest<{ tournament: PokerMttDetail }>(`/api/poker/mtt/${encodeURIComponent(id)}`);
      setDetail(d.tournament);
    } catch (e) {
      // A bad or expired link: go back to the list instead of staying on a blank screen.
      if (e instanceof Error && /not found/i.test(e.message)) {
        setOpenId(null);
        onNotify('That tournament was not found. It may have been removed.');
      }
    }
  }, [onNotify]);

  useEffect(() => { void loadList(); }, [loadList, pokerRefreshTick]);
  useEffect(() => {
    const t = window.setInterval(() => void loadList(), 6000);
    return () => window.clearInterval(t);
  }, [loadList]);

  useEffect(() => {
    if (!openId) { setDetail(null); return; }
    void loadDetail(openId);
    const t = window.setInterval(() => void loadDetail(openId), 2500);
    return () => window.clearInterval(t);
  }, [openId, loadDetail, pokerRefreshTick]);

  const act = async (m: PokerMttSummary, action: 'register' | 'unregister' | 'start' | 'cancel', code?: string) => {
    if (!user) { onRequireAuth(); return; }
    setBusy(true);
    setErr(null);
    try {
      const d = await apiRequest<{ tournament: PokerMttDetail; tournaments: PokerMttSummary[]; user?: ClientUser }>(
        `/api/poker/mtt/${m.id}/${action}`,
        { method: 'POST', body: JSON.stringify(code ? { passcode: code } : {}) },
      );
      setList(d.tournaments ?? []);
      setDetail(d.tournament);
      if (d.user) onUserUpdate(d.user);
      setPasscodeFor(null);
      setPasscode('');
      onNotify(
        action === 'register' ? 'You are in! Seats are drawn when it starts.'
        : action === 'unregister' ? 'Registration cancelled and buy-in refunded.'
        : action === 'start' ? 'Tournament started.' : 'Tournament cancelled and buy-ins refunded.',
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Request failed.';
      setErr(msg);
      onNotify(msg);
    } finally {
      setBusy(false);
    }
  };

  const addPlayer = async (m: PokerMttSummary, username: string): Promise<boolean> => {
    setBusy(true);
    setErr(null);
    try {
      const d = await apiRequest<{ tournament: PokerMttDetail; tournaments: PokerMttSummary[] }>(
        `/api/poker/mtt/${m.id}/add-player`,
        { method: 'POST', body: JSON.stringify({ username }) },
      );
      setList(d.tournaments ?? []);
      setDetail(d.tournament);
      onNotify('Player added.');
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Request failed.';
      setErr(msg);
      onNotify(msg);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const clickRegister = (m: PokerMttSummary) => {
    if (!user) { onRequireAuth(); return; }
    if (m.isPasscodeProtected) { setPasscodeFor(m); return; }
    void act(m, 'register');
  };

  if (openId && !detail) {
    return <p className="py-10 text-center text-sm text-stone-600 dark:text-slate-400">Opening tournament…</p>;
  }

  if (openId && detail) {
    return (
      <>
        <MttDetailView
          d={detail}
          user={user}
          busy={busy}
          err={err}
          onBack={() => { setOpenId(null); setDetail(null); }}
          onRegister={() => clickRegister(detail)}
          onAct={(a) => void act(detail, a)}
          onAddPlayer={(username) => addPlayer(detail, username)}
          onOpenTable={onOpenTable}
          onNotify={onNotify}
        />
        {passcodeFor && <PasscodeModal m={passcodeFor} code={passcode} setCode={setPasscode} busy={busy} onClose={() => setPasscodeFor(null)} onSubmit={() => void act(passcodeFor, 'register', passcode)} />}
      </>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-xs text-stone-600 dark:text-slate-400 max-w-xl">
          Multi-table tournaments: up to 60 players on 6-max tables. Tables are balanced and merged automatically until one champion remains.
        </p>
        <button
          type="button"
          onClick={() => (user ? setCreating(true) : onRequireAuth())}
          className="inline-flex items-center gap-2 px-5 py-3 text-sm font-bold rounded-xl bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Create MTT
        </button>
      </div>

      {list.length === 0 ? (
        <section className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#1A1815] py-12 px-6 text-center">
          <p className="text-sm font-medium text-stone-800 dark:text-slate-200">No multi-table tournaments yet. Be the first to create one.</p>
        </section>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {list.map((m) => {
            return (
              <article key={m.id} className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#1A1815] p-3 flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold text-stone-950 dark:text-white truncate flex items-center gap-1.5">
                      {m.name}{m.isPasscodeProtected && <Lock className="w-3.5 h-3.5 text-amber-500" />}
                    </h3>
                    <p className="text-[11px] text-stone-500 dark:text-slate-400">by {m.createdByUsername} · code {m.shareCode}</p>
                  </div>
                  {statusBadge(m.status)}
                </div>
                <dl className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div><dt className="text-stone-500 dark:text-slate-400">Buy-in</dt><dd className="font-semibold text-stone-900 dark:text-white">{m.buyIn > 0 ? usd(m.buyIn) : 'Free'}</dd></div>
                  <div><dt className="text-stone-500 dark:text-slate-400">Prize pool</dt><dd className="font-semibold text-amber-600 dark:text-amber-300">{usd(Math.max(m.prizePool, m.guaranteedPrize))}</dd></div>
                  <div><dt className="text-stone-500 dark:text-slate-400">Players</dt><dd className="font-semibold text-stone-900 dark:text-white">{m.status === 'running' ? `${m.aliveCount}/${m.registeredCount}` : `${m.registeredCount}/${m.maxPlayers}`}</dd></div>
                </dl>
                <PokerTerms t={m} />
                {m.status === 'registering' && m.startsAt && <PokerStartTime startsAt={m.startsAt} className="text-[11px]" />}
                {m.status === 'running' && <p className="text-[11px] text-stone-500 dark:text-slate-400">Blinds {m.smallBlind}/{m.bigBlind} · {m.tablesCount} table{m.tablesCount === 1 ? '' : 's'}</p>}
                <button
                  type="button"
                  onClick={() => void shareMttLink(m, onNotify)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-3 text-sm font-semibold rounded-xl border border-slate-300 dark:border-slate-700 text-stone-700 dark:text-slate-300 hover:bg-slate-500/10 cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5" /> Share link
                </button>
                <button
                  type="button"
                  onClick={() => setOpenId(m.id)}
                  className="mt-auto px-4 py-3 text-sm font-bold rounded-xl border border-amber-500/50 text-amber-600 dark:text-amber-300 hover:bg-amber-500/10 cursor-pointer"
                >
                  {m.status === 'registering' ? 'View / Register' : 'View'}
                </button>
              </article>
            );
          })}
        </div>
      )}

      <CreateMttModal
        open={creating}
        user={user}
        onClose={() => setCreating(false)}
        onCreated={(d, all, u) => {
          setList(all);
          setDetail(d);
          setOpenId(d.id);
          if (u) onUserUpdate(u);
          onNotify('Tournament created.');
        }}
      />
      {passcodeFor && <PasscodeModal m={passcodeFor} code={passcode} setCode={setPasscode} busy={busy} onClose={() => setPasscodeFor(null)} onSubmit={() => void act(passcodeFor, 'register', passcode)} />}
    </div>
  );
}

function PasscodeModal({ m, code, setCode, busy, onClose, onSubmit }: { m: PokerMttSummary; code: string; setCode: (v: string) => void; busy: boolean; onClose: () => void; onSubmit: () => void }) {
  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4" role="dialog" aria-modal="true">
        <form onSubmit={(e) => { e.preventDefault(); onSubmit(); }} className="w-full max-w-sm rounded-xl bg-white dark:bg-[#1A1815] border border-stone-200 dark:border-slate-800 p-5 space-y-3">
          <h3 className="font-semibold text-stone-950 dark:text-white">Passcode for {m.name}</h3>
          <input autoFocus value={code} onChange={(e) => setCode(e.target.value)} className="w-full rounded-lg border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-stone-900 dark:text-white" placeholder="Passcode" />
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={onClose} className="px-3 py-2 text-xs rounded-lg border border-stone-300 dark:border-slate-700 text-stone-700 dark:text-slate-300 cursor-pointer">Cancel</button>
            <button type="submit" disabled={busy || !code} className="px-3 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 disabled:opacity-50 cursor-pointer">Register</button>
          </div>
        </form>
      </div>
    </ModalPortal>
  );
}

function MttDetailView({ d, user, busy, err, onBack, onRegister, onAct, onAddPlayer, onOpenTable, onNotify }: {
  d: PokerMttDetail; user: ClientUser | null; busy: boolean; err: string | null;
  onBack: () => void; onRegister: () => void; onAct: (a: 'unregister' | 'start' | 'cancel') => void; onAddPlayer: (username: string) => Promise<boolean>; onOpenTable: (id: string) => void; onNotify: (msg: string) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t); }, []);
  const isHost = !!user && user.id === d.createdByUserId;
  const [newPlayer, setNewPlayer] = useState('');
  const nextLevelMs = d.nextLevelAt ? new Date(d.nextLevelAt).getTime() - now : 0;
  const splits = d.payoutSplits ?? [100];
  const pool = Math.max(d.prizePool, d.guaranteedPrize);
  const prizes = d.payouts?.length
    ? d.payouts.map((p) => ({ place: p.place, amount: p.amount }))
    : computePayouts(pool, splits, Math.max(d.registeredCount, 2)).map((amount, i) => ({ place: i + 1, amount }));
  const standings = [...d.players].sort((a, b) => {
    if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
    if (a.eliminated && b.eliminated) return (a.place ?? 99) - (b.place ?? 99);
    return b.stack - a.stack;
  });

  return (
    <div className="flex flex-col gap-3 h-[calc(100dvh-7.5rem)] min-h-[420px]">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-xs text-stone-600 dark:text-slate-400 hover:text-stone-950 dark:hover:text-white cursor-pointer shrink-0 self-start">
        <ArrowLeft className="w-4 h-4" /> All tournaments
      </button>

      <section className="rounded-xl border border-stone-200 dark:border-amber-500/[0.16] bg-white dark:bg-[#1A1815] p-3 sm:p-4 space-y-2.5 shrink-0">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-lg font-bold text-stone-950 dark:text-white flex items-center gap-2"><Layers className="w-5 h-5 text-amber-500" />{d.name}</h2>
            <p className="text-[11px] text-stone-500 dark:text-slate-400">Hosted by {d.createdByUsername} · code {d.shareCode} · 6-max tables</p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => void shareMttLink(d, onNotify)} className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold rounded-xl border border-amber-500/50 text-amber-600 dark:text-amber-300 hover:bg-amber-500/10 cursor-pointer"><Link2 className="w-3.5 h-3.5" /> Share link</button>
            {statusBadge(d.status)}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center text-xs">
          <Stat label="Buy-in" value={d.buyIn > 0 ? usd(d.buyIn) : 'Free'} />
          <Stat label="Prize pool" value={usd(pool)} accent />
          <Stat label={d.status === 'running' ? 'Alive' : 'Players'} value={d.status === 'running' ? `${d.aliveCount}/${d.registeredCount}` : `${d.registeredCount}/${d.maxPlayers}`} />
          <Stat label="Start stack" value={d.startingStack.toLocaleString()} />
        </div>

        {d.status === 'running' && (
          <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs text-stone-800 dark:text-slate-200 flex flex-wrap gap-x-4 gap-y-1 justify-between">
            <span>Level {d.blindLevel} · Blinds <b>{d.smallBlind}/{d.bigBlind}</b></span>
            <span>Next level in <b>{formatPokerCountdown(nextLevelMs)}</b></span>
            <span>{d.tablesCount} table{d.tablesCount === 1 ? '' : 's'}</span>
          </div>
        )}
        <PokerTerms t={d} />
        {d.status === 'registering' && d.startsAt && <PokerStartTime startsAt={d.startsAt} className="text-xs" />}
        {d.status === 'registering' && <p className="text-[11px] text-stone-500 dark:text-slate-400">Blinds start at {d.smallBlind}/{d.bigBlind} and rise every {d.blindIntervalMinutes} min. Minimum 2 players. Starts automatically when full or at the scheduled time.</p>}
        {d.status === 'finished' && d.winnersSummary && <p className="text-sm font-semibold text-amber-600 dark:text-amber-300 flex items-center gap-2"><Trophy className="w-4 h-4" />{d.winnersSummary}</p>}
        {d.myPlace && d.status !== 'registering' && <p className="text-sm font-semibold text-rose-500">You finished {placeLabel(d.myPlace)}.</p>}
        {err && <p className="text-xs text-rose-500">{err}</p>}

        <div className="flex flex-wrap gap-2">
          {d.status === 'registering' && !d.amRegistered && (
            <button type="button" disabled={busy || d.registeredCount >= d.maxPlayers} onClick={onRegister} className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-50 cursor-pointer">
              {d.registeredCount >= d.maxPlayers ? 'Full' : d.buyIn > 0 ? `Register · ${usd(d.buyIn)}` : 'Register (free)'}
            </button>
          )}
          {d.status === 'registering' && d.amRegistered && (
            <button type="button" disabled={busy} onClick={() => onAct('unregister')} className="px-4 py-2 text-xs font-medium rounded-lg border border-stone-300 dark:border-slate-700 text-stone-800 dark:text-slate-200 cursor-pointer">Unregister (refund)</button>
          )}
          {d.status === 'running' && d.myTableId && !d.myPlace && (
            <button type="button" onClick={() => onOpenTable(d.myTableId!)} className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 cursor-pointer">Go to my table</button>
          )}
          {isHost && d.status === 'registering' && (
            <>
              <button type="button" disabled={busy || d.registeredCount < 2} onClick={() => onAct('start')} className="px-4 py-2 text-xs font-semibold rounded-lg border border-amber-500/50 text-amber-600 dark:text-amber-300 disabled:opacity-50 cursor-pointer">Start now</button>
              <button type="button" disabled={busy} onClick={() => onAct('cancel')} className="px-4 py-2 text-xs font-medium rounded-lg border border-rose-500/40 text-rose-500 cursor-pointer">Cancel &amp; refund</button>
            </>
          )}
        </div>

        {user?.isAdmin && d.buyIn === 0 && d.status === 'registering' && (
          <form
            className="flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await onAddPlayer(newPlayer.trim())) setNewPlayer('');
            }}
          >
            <input value={newPlayer} onChange={(e) => setNewPlayer(e.target.value)} placeholder="Player username" autoCapitalize="none" autoCorrect="off" className="min-w-0 flex-1 rounded-lg border border-stone-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs text-stone-900 dark:text-white" />
            <button type="submit" disabled={busy || !newPlayer.trim() || d.registeredCount >= d.maxPlayers} className="px-4 py-2 text-xs font-semibold rounded-lg border border-amber-500/50 text-amber-600 dark:text-amber-300 disabled:opacity-50 cursor-pointer">Add player</button>
          </form>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 flex-1 min-h-0 grid-rows-[minmax(0,1fr)_auto] lg:grid-rows-1">
        <section className="lg:col-span-2 min-h-0 flex flex-col rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#1A1815] p-3">
          <h3 className="text-sm font-semibold text-stone-900 dark:text-white mb-2 flex items-center gap-1.5"><Users className="w-4 h-4" />{d.status === 'registering' ? 'Registered players' : 'Standings'}</h3>
          <ol className="divide-y divide-stone-100 dark:divide-slate-800 flex-1 min-h-0 overflow-y-auto text-xs">
            {standings.length === 0 && <li className="py-3 text-stone-500">Nobody registered yet.</li>}
            {standings.map((p, i) => (
              <li key={p.userId} className={`flex items-center justify-between py-1.5 gap-2 ${p.userId === user?.id ? 'text-amber-600 dark:text-amber-300 font-semibold' : 'text-stone-800 dark:text-slate-200'}`}>
                <span className="truncate">{p.eliminated ? placeLabel(p.place ?? 0) : d.status === 'registering' ? i + 1 : `#${i + 1}`} · {p.username}<BotTag userId={p.userId} /></span>
                <span className="shrink-0 text-stone-500 dark:text-slate-400">
                  {p.eliminated ? 'out' : d.status === 'running' ? `${p.stack.toLocaleString()} · T${p.tableNo ?? '-'}` : ''}
                </span>
              </li>
            ))}
          </ol>
        </section>

        <div className="flex flex-col gap-3 min-h-0 max-h-[34dvh] lg:max-h-none overflow-y-auto">
          <section className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#1A1815] p-3 shrink-0">
            <h3 className="text-sm font-semibold text-stone-900 dark:text-white mb-2 flex items-center gap-1.5"><Trophy className="w-4 h-4" />Payouts</h3>
            <ul className="text-xs space-y-1">
              {prizes.slice(0, MAX_PAYOUT_PLACES).map((p) => (
                <li key={p.place} className="flex justify-between text-stone-800 dark:text-slate-200"><span>{placeLabel(p.place)}</span><b>{usd(p.amount)}</b></li>
              ))}
            </ul>
          </section>
          {d.status === 'running' && d.tables.length > 0 && (
            <section className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#1A1815] p-4">
              <h3 className="text-sm font-semibold text-stone-900 dark:text-white mb-2">Tables</h3>
              <ul className="text-xs space-y-1">
                {d.tables.map((t) => (
                  <li key={t.id} className="flex justify-between gap-2 text-stone-700 dark:text-slate-300">
                    <span>Table {t.tableNo}{t.id === d.myTableId ? ' (you)' : ''}</span>
                    <span>{t.players} players · {t.chips.toLocaleString()} chips</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-lg bg-stone-50 dark:bg-slate-900/60 py-2">
      <div className="text-stone-500 dark:text-slate-400">{label}</div>
      <div className={`font-bold ${accent ? 'text-amber-600 dark:text-amber-300' : 'text-stone-900 dark:text-white'}`}>{value}</div>
    </div>
  );
}

function CreateMttModal({ open, user, onClose, onCreated }: {
  open: boolean; user: ClientUser | null; onClose: () => void;
  onCreated: (d: PokerMttDetail, all: PokerMttSummary[], u?: ClientUser) => void;
}) {
  const [name, setName] = useState('');
  const [buyIn, setBuyIn] = useState(5);
  const [stack, setStack] = useState(5000);
  const [interval, setIntervalMin] = useState(8);
  const [maxPlayers, setMaxPlayers] = useState(30);
  const [guarantee, setGuarantee] = useState(0);
  const [preset, setPreset] = useState('top3');
  const [startsAt, setStartsAt] = useState('');
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [reqDeposit, setReqDeposit] = useState(0);
  const [reqWager, setReqWager] = useState(0);
  const [reqHours, setReqHours] = useState(24);

  useEffect(() => { if (open) { setError(null); setName(''); } }, [open]);
  if (!open) return null;

  const splits = PAYOUT_PRESETS.find((p) => p.id === preset)?.splits ?? [100];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const d = await apiRequest<{ tournament: PokerMttDetail; tournaments: PokerMttSummary[]; user?: ClientUser }>('/api/poker/mtt', {
        method: 'POST',
        body: JSON.stringify({
          name, buyIn, startingStack: stack, blindIntervalMinutes: interval, maxPlayers,
          guaranteedPrize: guarantee, payoutSplits: splits, passcode: passcode || undefined,
          startsAt: startsAt ? new Date(startsAt).toISOString() : undefined,
          ...(user?.isAdmin ? { reqMinDepositUsd: reqDeposit, reqMinWagerUsd: reqWager, reqWagerWindowHours: reqHours } : {}),
        }),
      });
      onCreated(d.tournament, d.tournaments, d.user);
      onClose();
    } catch (er) {
      setError(er instanceof Error ? er.message : 'Could not create tournament.');
    } finally {
      setSubmitting(false);
    }
  };

  const field = 'w-full rounded-lg border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-stone-900 dark:text-white';
  const lab = 'block text-[11px] font-medium text-stone-600 dark:text-slate-400 mb-1';
  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4" role="dialog" aria-modal="true">
        <form onSubmit={submit} className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl bg-white dark:bg-[#1A1815] border border-stone-200 dark:border-slate-800 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-stone-950 dark:text-white">Create multi-table tournament</h3>
            <button type="button" onClick={onClose} aria-label="Close" className="cursor-pointer text-stone-500"><X className="w-5 h-5" /></button>
          </div>
          <div><label className={lab}>Name</label><input className={field} value={name} onChange={(e) => setName(e.target.value)} minLength={3} maxLength={56} required /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={lab}>Buy-in (USDT, 0 = free)</label><input type="number" min={0} max={1000} step="0.5" className={field} value={buyIn} onChange={(e) => setBuyIn(Number(e.target.value))} /></div>
            <div><label className={lab}>Max players (7–60)</label><input type="number" min={7} max={60} className={field} value={maxPlayers} onChange={(e) => setMaxPlayers(Number(e.target.value))} /></div>
            <div><label className={lab}>Starting chips</label><input type="number" min={1000} max={100000} step={500} className={field} value={stack} onChange={(e) => setStack(Number(e.target.value))} /></div>
            <div><label className={lab}>Blinds rise every (min)</label><input type="number" min={2} max={60} className={field} value={interval} onChange={(e) => setIntervalMin(Number(e.target.value))} /></div>
            <div><label className={lab}>{user?.isAdmin ? 'Prize pool (platform pays)' : buyIn > 0 ? 'Prize pot you fund (min $1)' : 'Guaranteed prize (you fund it)'}</label><input type="number" min={0} step="1" className={field} value={guarantee} onChange={(e) => setGuarantee(Number(e.target.value))} /></div>
            <div>
              <label className={lab}>Payout</label>
              <select className={field} value={preset} onChange={(e) => setPreset(e.target.value)}>
                {PAYOUT_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
            </div>
            <div><label className={lab}>Start time (optional)</label><input type="datetime-local" className={field} value={startsAt} onChange={(e) => setStartsAt(e.target.value)} /></div>
            <div><label className={lab}>Passcode (optional)</label><input className={field} value={passcode} onChange={(e) => setPasscode(e.target.value)} /></div>
          </div>
          {user?.isAdmin && buyIn === 0 && (
            <div className="space-y-2 rounded-lg border border-sky-500/30 bg-sky-500/10 p-3">
              <div className="text-xs font-semibold text-sky-700 dark:text-sky-200">Freeroll entry requirements (0 = none)</div>
              <div className="grid grid-cols-3 gap-2">
                <div><label className={lab}>Min total deposits ($)</label><input type="number" min={0} className={field} value={reqDeposit} onChange={(e) => setReqDeposit(Number(e.target.value))} /></div>
                <div><label className={lab}>Min wagered ($)</label><input type="number" min={0} className={field} value={reqWager} onChange={(e) => setReqWager(Number(e.target.value))} /></div>
                <div><label className={lab}>…within last (hours)</label><input type="number" min={1} max={720} className={field} value={reqHours} onChange={(e) => setReqHours(Number(e.target.value))} /></div>
              </div>
            </div>
          )}
          <p className="text-[11px] text-stone-500 dark:text-slate-400">
            {user?.isAdmin
              ? 'The platform pays the prize pool. '
              : guarantee > 0
                ? `${usd(guarantee)} is taken from your Main Wallet now and refunded if the event is cancelled. `
                : ''}
            {!user?.isAdmin && buyIn > 0
              ? 'Every buy-in goes to you when the tournament starts; the prize pot you funded is paid to the top places. '
              : 'Players pay the buy-in from their Main Wallet; the whole pool is paid out to the top places. '}
            {user ? '' : 'Log in first.'}
          </p>
          {error && <p className="text-xs text-rose-500">{error}</p>}
          <button type="submit" disabled={submitting || !user} className="w-full px-4 py-2.5 text-sm font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-50 cursor-pointer">
            {submitting ? 'Creating…' : 'Create tournament'}
          </button>
        </form>
      </div>
    </ModalPortal>
  );
}
