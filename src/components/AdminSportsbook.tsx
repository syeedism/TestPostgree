import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, XCircle } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface Config {
  enabled: boolean;
  realMoney: boolean;
  liveBetting: boolean;
  marginPct: number;
  minStakeUsd: number;
  maxStakeUsd: number;
  maxPayoutUsd: number;
  maxEventLiabilityUsd: number;
  refreshMinutes: number;
  sports: string[];
  suspendedEvents: string[];
  polygonDarkMask: boolean;
  polygonCasinoDarkMask: boolean;
}
interface EventRow {
  id: string;
  sportKey: string;
  league: string;
  home: string;
  away: string;
  commenceTime: number;
  onBoard: boolean;
  suspended: boolean;
  openBets: number;
  openStakeReal: number;
  liability: number;
}
interface OpenBet {
  id: string;
  username: string;
  mode: 'real' | 'practice';
  home: string;
  away: string;
  outcomeName: string;
  odds: number;
  stake: number;
  potential: number;
  placedAt: number;
}
interface Overview {
  config: Config;
  feed: 'sample' | 'the-odds-api';
  keySet: boolean;
  usage: { remaining: number | null; used: number | null; lastError: string; lastFetchAt: number | null };
  events: EventRow[];
  openBets: OpenBet[];
  realTotals: { settledBets: number; staked: number; paid: number; houseProfit: number };
}

const card = 'rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800/80 dark:bg-night-900';
const input = 'h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm dark:border-slate-700 dark:bg-night-950 dark:text-white';
const when = (t: number) => (t ? new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-');

function Switch({ label, hint, on, onChange, danger }: { label: string; hint: string; on: boolean; onChange: (v: boolean) => void; danger?: boolean }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3 py-2">
      <span>
        <span className="block text-sm font-semibold text-slate-900 dark:text-white">{label}</span>
        <span className="block text-[11px] text-slate-500 dark:text-slate-400">{hint}</span>
      </span>
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className={`mt-1 h-5 w-5 ${danger ? 'accent-rose-500' : 'accent-amber-500'}`} />
    </label>
  );
}

/** Admin > Platform > HourDrop Sportsbook: switches, limits, the odds feed, matches and open bets. */
export function AdminSportsbook() {
  const [data, setData] = useState<Overview | null>(null);
  const [draft, setDraft] = useState<Config | null>(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [scores, setScores] = useState<Record<string, { h: string; a: string }>>({});

  const load = useCallback(() => {
    apiRequest<Overview>('/api/sports/admin/overview')
      .then((d) => {
        setData(d);
        setDraft(d.config);
        setError('');
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load.'));
  }, []);
  useEffect(load, [load]);

  const act = async (key: string, path: string, body: unknown, done: string) => {
    setBusy(key);
    setMsg('');
    try {
      await apiRequest(path, { method: 'POST', body: JSON.stringify(body ?? {}) });
      setMsg(done);
      load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'That did not work.');
    } finally {
      setBusy('');
    }
  };

  if (error) return <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-700 dark:text-rose-300">{error}</div>;
  if (!data || !draft) return <Loader2 className="mx-auto my-8 h-6 w-6 animate-spin text-amber-500" />;

  const set = <K extends keyof Config>(k: K, v: Config[K]) => setDraft({ ...draft, [k]: v });
  const numField = (k: 'marginPct' | 'minStakeUsd' | 'maxStakeUsd' | 'maxPayoutUsd' | 'maxEventLiabilityUsd' | 'refreshMinutes', label: string) => (
    <label className="space-y-1">
      <span className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">{label}</span>
      <input className={input} inputMode="decimal" value={String(draft[k])} onChange={(e) => set(k, Number(e.target.value.replace(/[^0-9.]/g, '')) as never)} />
    </label>
  );
  const save = () => {
    if (draft.realMoney && !data.config.realMoney) {
      const ok = window.confirm('Switch real-money sports bets on? Players will bet from their USDT Main Wallet. Make sure your licence covers sports betting first.');
      if (!ok) return;
    }
    void act('save', '/api/sports/admin/config', draft, 'Saved.');
  };

  return (
    <div className="space-y-4">
      <div className={card}>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">HourDrop Sportsbook</h3>
          <button type="button" onClick={load} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-night-800">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
        <div className="flex items-center justify-between py-1.5 text-xs">
          <span className="text-slate-500 dark:text-slate-400">Odds feed (ODDS_API_KEY)</span>
          <span className={`inline-flex items-center gap-1 font-semibold ${data.keySet ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
            {data.keySet ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
            {data.keySet ? 'The Odds API connected' : 'Not set: sample matches, practice only'}
          </span>
        </div>
        {data.keySet ? (
          <div className="flex items-center justify-between py-1.5 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Feed credits left this month</span>
            <span className="font-mono text-slate-900 dark:text-white">{data.usage.remaining ?? '-'}</span>
          </div>
        ) : null}
        {data.usage.lastError ? (
          <div className="mt-1 flex items-center gap-1 text-xs text-rose-600 dark:text-rose-400">
            <XCircle className="h-3.5 w-3.5" /> {data.usage.lastError}
          </div>
        ) : null}
        <div className="mt-2 grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-4">
          {[
            ['Real bets settled', String(data.realTotals.settledBets)],
            ['Staked', `$${data.realTotals.staked.toFixed(2)}`],
            ['Paid out', `$${data.realTotals.paid.toFixed(2)}`],
            ['House profit', `$${data.realTotals.houseProfit.toFixed(2)}`],
          ].map(([l, v]) => (
            <div key={l} className="rounded-lg bg-slate-50 p-2 dark:bg-night-950">
              <div className="text-[10px] text-slate-500 dark:text-slate-400">{l}</div>
              <div className="font-mono font-bold text-slate-900 dark:text-white">{v}</div>
            </div>
          ))}
        </div>
      </div>

      <div className={card}>
        <Switch label="Show HourDrop Sportsbook" hint="Archived for now: off, the Sports page opens Polygon's sportsbook. On, players see HourDrop's own book first, with a switch to Polygon." on={draft.enabled} onChange={(v) => set('enabled', v)} />
        <Switch
          label="Real-money bets"
          hint={data.keySet ? 'Off: practice credits only. On: bets come from the USDT Main Wallet. Needs a licence that covers sports.' : 'Connect the odds feed first. Until then bets are practice only.'}
          on={draft.realMoney}
          onChange={(v) => set('realMoney', v)}
          danger
        />
        <Switch
          label="Dark mask over Polygon"
          hint="Turns Polygon's white sportsbook dark in HourDrop colours. Photos, logos and flags inside it get odd colours."
          on={draft.polygonDarkMask}
          onChange={(v) => set('polygonDarkMask', v)}
        />
        <Switch
          label="Dark mask over SUPERGINALS games"
          hint="The same dark mask on Polygon's casino game screens. Slot art and pictures come out in odd colours."
          on={draft.polygonCasinoDarkMask}
          onChange={(v) => set('polygonCasinoDarkMask', v)}
        />
        <Switch label="Live betting" hint="Bets on matches that have started. Odds only refresh every few minutes, so keep this off unless the refresh is short." on={draft.liveBetting} onChange={(v) => set('liveBetting', v)} />
        <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {numField('marginPct', 'House margin %')}
          {numField('minStakeUsd', 'Min stake $')}
          {numField('maxStakeUsd', 'Max stake $')}
          {numField('maxPayoutUsd', 'Max payout per bet $')}
          {numField('maxEventLiabilityUsd', 'Max loss per match $')}
          {numField('refreshMinutes', 'Odds refresh (minutes)')}
        </div>
        <label className="mt-3 block space-y-1">
          <span className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">Leagues (The Odds API sport keys, comma separated)</span>
          <input className={input} value={draft.sports.join(', ')} onChange={(e) => set('sports', e.target.value.split(',').map((s) => s.trim()).filter(Boolean))} />
          <span className="block text-[10px] text-slate-500 dark:text-slate-400">Each league costs about 2 feed credits per odds refresh and 2 per results check.</span>
        </label>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={save} disabled={busy === 'save'} className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-bold text-night-950 disabled:opacity-50">
            {busy === 'save' ? 'Saving...' : 'Save'}
          </button>
          <button type="button" onClick={() => void act('refresh', '/api/sports/admin/refresh', {}, 'Odds and results refreshed.')} disabled={busy === 'refresh'} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200">
            {busy === 'refresh' ? 'Refreshing...' : 'Refresh odds and settle finished'}
          </button>
          {msg ? <span className="text-xs text-slate-600 dark:text-slate-300">{msg}</span> : null}
        </div>
      </div>

      <div className={card}>
        <h4 className="mb-2 text-sm font-bold text-slate-900 dark:text-white">Matches</h4>
        <p className="mb-2 text-[11px] text-slate-500 dark:text-slate-400">Bets settle by themselves from the final score. Settle by hand only when the feed has no result (for example a match older than 3 days).</p>
        <div className="space-y-2">
          {data.events.slice(0, 60).map((e) => {
            const sc = scores[e.id] ?? { h: '', a: '' };
            return (
              <div key={e.id} className="rounded-lg border border-slate-200 p-2 text-xs dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-slate-900 dark:text-white">
                      {e.home} v {e.away}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {e.league} · {when(e.commenceTime)} · {e.openBets} open bets · real stake ${e.openStakeReal.toFixed(2)} · worst case -${e.liability.toFixed(2)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void act(`s-${e.id}`, `/api/sports/admin/events/${encodeURIComponent(e.id)}/suspend`, { suspended: !e.suspended }, e.suspended ? 'Betting resumed.' : 'Betting paused on this match.')}
                    className={`rounded-lg px-2.5 py-1 font-semibold ${e.suspended ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'}`}
                  >
                    {e.suspended ? 'Resume' : 'Pause betting'}
                  </button>
                </div>
                {e.openBets ? (
                  <div className="mt-2 flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-500">Final score</span>
                    <input className="h-7 w-12 rounded border border-slate-300 bg-transparent px-1 text-center dark:border-slate-700" value={sc.h} onChange={(x) => setScores({ ...scores, [e.id]: { ...sc, h: x.target.value } })} placeholder="H" />
                    <input className="h-7 w-12 rounded border border-slate-300 bg-transparent px-1 text-center dark:border-slate-700" value={sc.a} onChange={(x) => setScores({ ...scores, [e.id]: { ...sc, a: x.target.value } })} placeholder="A" />
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Settle ${e.openBets} bets on ${e.home} v ${e.away} at ${sc.h}-${sc.a}? This pays winners and cannot be undone.`))
                          void act(`x-${e.id}`, `/api/sports/admin/events/${encodeURIComponent(e.id)}/settle`, { homeScore: Number(sc.h), awayScore: Number(sc.a) }, 'Match settled.');
                      }}
                      className="rounded-lg bg-slate-900 px-2.5 py-1 font-semibold text-white dark:bg-white dark:text-night-950"
                    >
                      Settle
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
          {!data.events.length ? <p className="text-xs text-slate-500">No matches on the board.</p> : null}
        </div>
      </div>

      <div className={card}>
        <h4 className="mb-2 text-sm font-bold text-slate-900 dark:text-white">Open bets ({data.openBets.length})</h4>
        <div className="space-y-1.5">
          {data.openBets.map((b) => (
            <div key={b.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-2 text-xs dark:border-slate-800">
              <div className="min-w-0">
                <div className="truncate font-semibold text-slate-900 dark:text-white">
                  {b.username} · {b.outcomeName} @ {b.odds.toFixed(2)}
                </div>
                <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {b.home} v {b.away} · {b.mode} · stake {b.stake.toFixed(2)} → {b.potential.toFixed(2)} · {when(b.placedAt)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => window.confirm('Void this bet and give the stake back?') && void act(`v-${b.id}`, `/api/sports/admin/bets/${b.id}/void`, {}, 'Bet voided, stake returned.')}
                className="shrink-0 rounded-lg bg-rose-500/15 px-2.5 py-1 font-semibold text-rose-600 dark:text-rose-400"
              >
                Void
              </button>
            </div>
          ))}
          {!data.openBets.length ? <p className="text-xs text-slate-500">No open bets.</p> : null}
        </div>
      </div>
    </div>
  );
}
