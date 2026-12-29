/**
 * HourDrop Sportsbook: HourDrop's own simple sportsbook, always in the dark HourDrop colours.
 * Match result and total over / under, singles only. While Admin keeps real money off, bets use practice credits.
 * The Sports page shows it beside the Polygon Casinos sportsbook (see SportsPage at the bottom).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Loader2, Radio, Ticket, Trash2, Trophy, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ClientUser } from '../types';
import { useHdSportsStatus, type HdSportsStatus } from '../lib/hdSportsStatus';
import { getSportsFilter, PcSportsPage, usePcStatus } from './PolygonCasino';

type MarketKey = 'h2h' | 'totals';
interface Outcome {
  key: string;
  name: string;
  price: number;
}
interface Market {
  key: MarketKey;
  line?: number;
  outcomes: Outcome[];
}
export interface SbEventView {
  id: string;
  sportKey: string;
  group: string;
  groupLabel: string;
  league: string;
  home: string;
  away: string;
  commenceTime: number;
  markets: Market[];
  live: boolean;
  suspended: boolean;
  bettable: boolean;
  homeScore: number | null;
  awayScore: number | null;
}
type SbStatus = HdSportsStatus;
interface EventsAnswer extends SbStatus {
  groups: Array<{ key: string; label: string; count: number }>;
  events: SbEventView[];
}
interface MyBet {
  id: string;
  mode: 'real' | 'practice';
  league: string;
  home: string;
  away: string;
  commenceTime: number;
  market: MarketKey;
  outcomeName: string;
  odds: number;
  stake: number;
  potential: number;
  status: 'open' | 'won' | 'lost' | 'void';
  payout: number;
  placedAt: number;
  score: string;
}
interface Pick {
  eventId: string;
  sportKey: string;
  market: MarketKey;
  outcome: string;
  name: string;
  match: string;
  odds: number;
  stake: string;
  error?: string;
}

const requireAuth = () => window.dispatchEvent(new CustomEvent('hourdrop:require-auth'));
const money = (n: number) => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pickKey = (p: { eventId: string; market: string; outcome: string }) => `${p.eventId}:${p.market}:${p.outcome}`;

function kickoff(t: number) {
  const d = new Date(t);
  const today = new Date();
  const tomorrow = new Date(Date.now() + 86_400_000);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === today.toDateString()) return `Today ${time}`;
  if (d.toDateString() === tomorrow.toDateString()) return `Tomorrow ${time}`;
  return `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${time}`;
}

function PriceButton({ label, price, active, disabled, onClick }: { label: string; price: number; active: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || !(price > 1)}
      className={`flex min-w-0 flex-1 flex-col items-center justify-center rounded-lg border px-1.5 py-1.5 text-center transition ${
        active
          ? 'border-amber-400 bg-amber-400/15 text-amber-200'
          : 'border-white/10 bg-night-850 text-mist-50 hover:border-amber-400/50 hover:bg-night-800'
      } disabled:cursor-not-allowed disabled:opacity-40`}
    >
      <span className="w-full truncate text-[10px] text-mist-400">{label}</span>
      <span className="font-mono text-sm font-bold">{price > 1 ? price.toFixed(2) : '-'}</span>
    </button>
  );
}

function MatchCard({ ev, picked, onPick }: { ev: SbEventView; picked: Set<string>; onPick: (ev: SbEventView, m: Market, o: Outcome) => void }) {
  const h2h = ev.markets.find((m) => m.key === 'h2h');
  const totals = ev.markets.find((m) => m.key === 'totals');
  const closed = !ev.bettable;
  const shortName = (m: Market, o: Outcome) => (m.key === 'totals' ? (o.key === 'over' ? `Over ${m.line}` : `Under ${m.line}`) : o.key === 'home' ? '1' : o.key === 'draw' ? 'X' : '2');
  return (
    <div className="rounded-xl border border-white/10 bg-night-900 p-3" data-testid="sb-match">
      <div className="mb-2 flex items-center justify-between gap-2 text-[11px]">
        {ev.live ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 font-bold text-rose-400">
            <Radio className="h-3 w-3" /> LIVE
          </span>
        ) : (
          <span className="text-mist-400">{kickoff(ev.commenceTime)}</span>
        )}
        {ev.suspended ? <span className="font-semibold text-amber-400">Paused</span> : closed && ev.live ? <span className="text-mist-400">Betting closed</span> : null}
      </div>
      <div className="mb-2.5 space-y-1">
        {[
          [ev.home, ev.homeScore],
          [ev.away, ev.awayScore],
        ].map(([name, score]) => (
          <div key={String(name)} className="flex items-center justify-between gap-2">
            <span className="truncate text-sm font-semibold text-mist-50">{name}</span>
            {ev.live && score !== null ? <span className="font-mono text-sm font-bold text-amber-300">{score}</span> : null}
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-1.5 sm:flex-row">
        {h2h ? (
          <div className="flex flex-[3] gap-1.5">
            {h2h.outcomes.map((o) => (
              <PriceButton key={o.key} label={shortName(h2h, o)} price={o.price} disabled={closed} active={picked.has(pickKey({ eventId: ev.id, market: 'h2h', outcome: o.key }))} onClick={() => onPick(ev, h2h, o)} />
            ))}
          </div>
        ) : null}
        {totals ? (
          <div className="flex flex-[2] gap-1.5">
            {totals.outcomes.map((o) => (
              <PriceButton key={o.key} label={shortName(totals, o)} price={o.price} disabled={closed} active={picked.has(pickKey({ eventId: ev.id, market: 'totals', outcome: o.key }))} onClick={() => onPick(ev, totals, o)} />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function BetSlip({
  picks,
  status,
  balance,
  busy,
  note,
  onStake,
  onRemove,
  onClear,
  onPlace,
  onClose,
}: {
  picks: Pick[];
  status: SbStatus;
  balance: number;
  busy: boolean;
  note: string;
  onStake: (k: string, v: string) => void;
  onRemove: (k: string) => void;
  onClear: () => void;
  onPlace: () => void;
  onClose?: () => void;
}) {
  const total = picks.reduce((s, p) => s + (Number(p.stake) || 0), 0);
  const ret = picks.reduce((s, p) => s + (Number(p.stake) || 0) * p.odds, 0);
  const unit = status.realMoney ? '$' : '';
  return (
    <div className="flex h-full flex-col rounded-xl border border-white/10 bg-night-925" data-testid="sb-slip">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-2.5">
        <div className="flex items-center gap-2 text-sm font-bold text-mist-50">
          <Ticket className="h-4 w-4 text-amber-400" /> Bet slip
          {picks.length ? <span className="rounded-full bg-amber-400 px-1.5 text-[10px] font-extrabold text-night-950">{picks.length}</span> : null}
        </div>
        <div className="flex items-center gap-1">
          {picks.length ? (
            <button type="button" onClick={onClear} className="rounded-lg px-2 py-1 text-[11px] text-mist-400 hover:bg-night-800 hover:text-mist-50">
              Clear
            </button>
          ) : null}
          {onClose ? (
            <button type="button" onClick={onClose} aria-label="Close bet slip" className="rounded-lg p-1 text-mist-400 hover:bg-night-800">
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {!picks.length ? <p className="py-6 text-center text-xs text-mist-400">Tap a price to add it here. Each pick is its own single bet.</p> : null}
        {picks.map((p) => {
          const k = pickKey(p);
          return (
            <div key={k} className="rounded-lg border border-white/10 bg-night-900 p-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-mist-50">{p.name}</div>
                  <div className="truncate text-[11px] text-mist-400">{p.match}</div>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-sm font-bold text-amber-300">{p.odds.toFixed(2)}</span>
                  <button type="button" onClick={() => onRemove(k)} aria-label="Remove pick" className="rounded p-0.5 text-mist-400 hover:text-rose-400">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <div className="mt-2 flex items-center gap-1.5">
                <input
                  inputMode="decimal"
                  value={p.stake}
                  onChange={(e) => onStake(k, e.target.value.replace(/[^0-9.]/g, ''))}
                  placeholder="Stake"
                  className="h-8 w-24 rounded-lg border border-white/10 bg-night-950 px-2 text-sm text-mist-50 outline-none focus:border-amber-400/60"
                />
                {[1, 5, 10].map((v) => (
                  <button key={v} type="button" onClick={() => onStake(k, String(v))} className="h-8 rounded-lg border border-white/10 px-2 text-[11px] text-mist-200 hover:border-amber-400/50">
                    {unit}
                    {v}
                  </button>
                ))}
                <span className="ml-auto text-right text-[10px] text-mist-400">
                  Returns
                  <br />
                  <span className="font-mono text-xs text-mist-50">
                    {unit}
                    {money((Number(p.stake) || 0) * p.odds)}
                  </span>
                </span>
              </div>
              {p.error ? <div className="mt-1.5 text-[11px] text-rose-400">{p.error}</div> : null}
            </div>
          );
        })}
      </div>
      <div className="space-y-2 border-t border-white/10 p-3">
        <div className="flex justify-between text-xs text-mist-400">
          <span>{status.realMoney ? 'Main Wallet' : 'Practice credits'}</span>
          <span className="font-mono text-mist-50">
            {unit}
            {money(balance)}
          </span>
        </div>
        <div className="flex justify-between text-xs text-mist-400">
          <span>Total stake</span>
          <span className="font-mono text-mist-50">
            {unit}
            {money(total)}
          </span>
        </div>
        <div className="flex justify-between text-xs text-mist-400">
          <span>Possible return</span>
          <span className="font-mono font-bold text-amber-300">
            {unit}
            {money(ret)}
          </span>
        </div>
        {note ? <div className="rounded-lg bg-emerald-500/10 px-2 py-1.5 text-[11px] text-emerald-300">{note}</div> : null}
        <button
          type="button"
          onClick={onPlace}
          disabled={busy || !picks.length || total <= 0}
          className="hd-cta flex h-10 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {picks.length > 1 ? `Place ${picks.length} bets` : 'Place bet'}
        </button>
        <p className="text-center text-[10px] text-mist-400">
          Stakes {unit}
          {money(status.limits.minStakeUsd)} to {unit}
          {money(status.limits.maxStakeUsd)} · payout up to {unit}
          {money(status.limits.maxPayoutUsd)}
        </p>
      </div>
    </div>
  );
}

function MyBets({ bets, realMoney, practice, onRefill }: { bets: MyBet[]; realMoney: boolean; practice: number; onRefill: () => void }) {
  const tone = { open: 'text-sky-300', won: 'text-emerald-400', lost: 'text-rose-400', void: 'text-mist-400' } as const;
  return (
    <div className="space-y-2">
      {!realMoney ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-night-900 p-3 text-xs text-mist-200">
          <span>
            Practice credits: <b className="font-mono text-amber-300">{money(practice)}</b>
          </span>
          <button type="button" onClick={onRefill} className="hd-ghost h-8 px-3 text-[11px]">
            Refill to 1,000
          </button>
        </div>
      ) : null}
      {!bets.length ? <div className="rounded-xl border border-white/10 bg-night-900 p-6 text-center text-xs text-mist-400">No sports bets yet.</div> : null}
      {bets.map((b) => (
        <div key={b.id} className="rounded-xl border border-white/10 bg-night-900 p-3">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="truncate text-mist-400">
              {b.league} · {kickoff(b.commenceTime)}
              {b.mode === 'practice' ? ' · practice' : ''}
            </span>
            <span className={`font-bold uppercase ${tone[b.status]}`}>{b.status}</span>
          </div>
          <div className="mt-1 truncate text-sm font-semibold text-mist-50">
            {b.home} v {b.away}
            {b.score ? <span className="ml-2 font-mono text-amber-300">{b.score}</span> : null}
          </div>
          <div className="mt-1 flex items-center justify-between text-xs text-mist-200">
            <span className="truncate">
              {b.outcomeName} @ <b className="font-mono">{b.odds.toFixed(2)}</b>
            </span>
            <span className="font-mono">
              {b.mode === 'real' ? '$' : ''}
              {money(b.stake)} → {b.mode === 'real' ? '$' : ''}
              {money(b.status === 'open' ? b.potential : b.payout)}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

/** The HourDrop Sportsbook itself. */
export function HdSportsbook({ user }: { user: ClientUser | null }) {
  const [data, setData] = useState<EventsAnswer | null>(null);
  const [error, setError] = useState('');
  // The sidebar's Football / Basketball / Tennis / Live now tiles open the book on that filter.
  const [group, setGroup] = useState(() => (['soccer', 'basketball', 'tennis'].includes(getSportsFilter()) ? getSportsFilter() : ''));
  const [liveOnly, setLiveOnly] = useState(() => getSportsFilter() === 'live');
  useEffect(() => {
    const on = (e: Event) => {
      const f = String((e as CustomEvent).detail ?? '');
      setLiveOnly(f === 'live');
      setGroup(['soccer', 'basketball', 'tennis'].includes(f) ? f : '');
      setTab('matches');
    };
    window.addEventListener('hourdrop:sports-filter', on);
    return () => window.removeEventListener('hourdrop:sports-filter', on);
  }, []);
  const [tab, setTab] = useState<'matches' | 'mine'>('matches');
  const [picks, setPicks] = useState<Pick[]>([]);
  const [slipOpen, setSlipOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [mine, setMine] = useState<{ practiceBalance: number; bets: MyBet[] } | null>(null);

  const load = useCallback(() => {
    apiRequest<EventsAnswer>('/api/sports/events')
      .then((d) => {
        setData(d);
        setError('');
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'The matches could not be loaded.'));
  }, []);
  const loadMine = useCallback(() => {
    if (!user) return;
    apiRequest<{ practiceBalance: number; bets: MyBet[] }>('/api/sports/me')
      .then(setMine)
      .catch(() => undefined);
  }, [user]);

  useEffect(() => {
    load();
    const t = window.setInterval(load, 30_000);
    return () => window.clearInterval(t);
  }, [load]);
  useEffect(() => {
    loadMine();
    const t = window.setInterval(loadMine, 30_000);
    return () => window.clearInterval(t);
  }, [loadMine]);

  const events = useMemo(() => (data?.events ?? []).filter((e) => (!group || e.group === group) && (!liveOnly || e.live)), [data, group, liveOnly]);
  const leagues = useMemo(() => {
    const m = new Map<string, SbEventView[]>();
    for (const e of events) m.set(e.league, [...(m.get(e.league) ?? []), e]);
    return [...m.entries()];
  }, [events]);
  const picked = useMemo(() => new Set(picks.map(pickKey)), [picks]);
  const liveCount = (data?.events ?? []).filter((e) => e.live).length;

  const togglePick = (ev: SbEventView, m: Market, o: Outcome) => {
    if (!user) return requireAuth();
    const p: Pick = { eventId: ev.id, sportKey: ev.sportKey, market: m.key, outcome: o.key, name: o.name, match: `${ev.home} v ${ev.away}`, odds: o.price, stake: '' };
    const k = pickKey(p);
    setNote('');
    setPicks((cur) => {
      if (cur.some((x) => pickKey(x) === k)) return cur.filter((x) => pickKey(x) !== k);
      // One pick per market on a match: a new price on the same market replaces the old one.
      return [...cur.filter((x) => !(x.eventId === p.eventId && x.market === p.market)), p].slice(-10);
    });
  };

  const place = async () => {
    if (!user) return requireAuth();
    setBusy(true);
    setNote('');
    const left: Pick[] = [];
    let placed = 0;
    for (const p of picks) {
      const stake = Number(p.stake);
      if (!(stake > 0)) {
        left.push({ ...p, error: 'Enter a stake.' });
        continue;
      }
      try {
        const out = await apiRequest<{ user: ClientUser }>('/api/sports/bet', {
          method: 'POST',
          body: JSON.stringify({ eventId: p.eventId, sportKey: p.sportKey, market: p.market, outcome: p.outcome, odds: p.odds, stake }),
        });
        placed++;
        if (out.user) window.dispatchEvent(new CustomEvent('hourdrop:user-updated', { detail: out.user }));
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'The bet was not placed.';
        const moved = /price moved from [\d.]+ to ([\d.]+)/.exec(msg);
        left.push({ ...p, odds: moved ? Number(moved[1]) : p.odds, error: msg });
      }
    }
    setPicks(left);
    setBusy(false);
    if (placed) {
      setNote(`${placed} bet${placed > 1 ? 's' : ''} placed. Follow ${placed > 1 ? 'them' : 'it'} on My bets.`);
      loadMine();
    }
  };

  if (error && !data) return <div className="rounded-xl border border-white/10 bg-night-900 p-5 text-sm text-mist-200">{error}</div>;
  if (!data) return <Loader2 className="mx-auto my-12 h-6 w-6 animate-spin text-amber-500" />;
  if (!data.enabled) return <div className="rounded-xl border border-white/10 bg-night-900 p-5 text-sm text-mist-200">The HourDrop Sportsbook opens soon.</div>;

  const balance = data.realMoney ? user?.balances?.USDT ?? 0 : mine?.practiceBalance ?? 1000;
  const slip = (
    <BetSlip
      picks={picks}
      status={data}
      balance={balance}
      busy={busy}
      note={note}
      onStake={(k, v) => setPicks((cur) => cur.map((p) => (pickKey(p) === k ? { ...p, stake: v, error: undefined } : p)))}
      onRemove={(k) => setPicks((cur) => cur.filter((p) => pickKey(p) !== k))}
      onClear={() => setPicks([])}
      onPlace={place}
      onClose={slipOpen ? () => setSlipOpen(false) : undefined}
    />
  );

  return (
    <div className="space-y-3" data-testid="hd-sportsbook">
      {!data.realMoney ? (
        <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-[11px] leading-relaxed text-amber-100">
          <b>Practice mode.</b> Bets use free practice credits, not your wallet.
          {data.feed === 'sample' ? ' The matches below are sample matches with made-up teams.' : ''}
        </div>
      ) : null}

      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {(['matches', 'mine'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => (t === 'mine' && !user ? requireAuth() : setTab(t))}
            className={`h-8 shrink-0 rounded-full px-3 text-xs font-semibold ${tab === t ? 'bg-amber-400 text-night-950' : 'bg-night-850 text-mist-200 hover:bg-night-800'}`}
          >
            {t === 'matches' ? 'Matches' : `My bets${mine?.bets.filter((b) => b.status === 'open').length ? ` (${mine.bets.filter((b) => b.status === 'open').length})` : ''}`}
          </button>
        ))}
        <span className="mx-1 h-5 w-px shrink-0 bg-white/10" />
        {tab === 'matches' ? (
          <>
            <button type="button" onClick={() => setLiveOnly((v) => !v)} className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-xs font-semibold ${liveOnly ? 'bg-rose-500 text-white' : 'bg-night-850 text-mist-200'}`}>
              <Radio className="h-3 w-3" /> Live {liveCount}
            </button>
            {[{ key: '', label: 'All', count: data.events.length }, ...data.groups].map((g) => (
              <button
                key={g.key || 'all'}
                type="button"
                onClick={() => setGroup(g.key)}
                className={`h-8 shrink-0 rounded-full px-3 text-xs font-semibold ${group === g.key ? 'bg-night-750 text-amber-300 ring-1 ring-amber-400/50' : 'bg-night-850 text-mist-200 hover:bg-night-800'}`}
              >
                {g.label} <span className="text-mist-400">{g.count}</span>
              </button>
            ))}
          </>
        ) : null}
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-4">
          {tab === 'mine' ? (
            <MyBets
              bets={mine?.bets ?? []}
              realMoney={data.realMoney}
              practice={mine?.practiceBalance ?? 1000}
              onRefill={() =>
                apiRequest<{ practiceBalance: number }>('/api/sports/practice/refill', { method: 'POST' })
                  .then(() => loadMine())
                  .catch(() => undefined)
              }
            />
          ) : !leagues.length ? (
            <div className="rounded-xl border border-white/10 bg-night-900 p-6 text-center text-xs text-mist-400">{liveOnly ? 'No live matches right now.' : 'No matches on the board right now.'}</div>
          ) : (
            leagues.map(([league, list]) => (
              <section key={league} className="space-y-2">
                <h3 className="flex items-center gap-2 px-0.5 text-xs font-bold uppercase tracking-wide text-mist-400">
                  <Trophy className="h-3.5 w-3.5 text-amber-400" /> {league}
                </h3>
                <div className="grid gap-2 xl:grid-cols-2">
                  {list.map((ev) => (
                    <MatchCard key={ev.id} ev={ev} picked={picked} onPick={togglePick} />
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
        <aside className="hidden lg:block">
          <div className="sticky top-3 h-[calc(100dvh-9rem)]">{slip}</div>
        </aside>
      </div>

      {/* Phones: the slip opens from a bar at the bottom */}
      {picks.length && !slipOpen ? (
        <button
          type="button"
          onClick={() => setSlipOpen(true)}
          className="hd-cta fixed inset-x-3 bottom-20 z-40 flex h-12 items-center justify-between rounded-xl px-4 text-sm font-bold shadow-xl lg:hidden"
        >
          <span className="inline-flex items-center gap-2">
            <Ticket className="h-4 w-4" /> Bet slip ({picks.length})
          </span>
          <span>Open</span>
        </button>
      ) : null}
      {slipOpen ? (
        <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/60 lg:hidden" onClick={() => setSlipOpen(false)}>
          <div className="h-[78dvh]" onClick={(e) => e.stopPropagation()}>
            {slip}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The Sports page: HourDrop's own sportsbook, with the Polygon Casinos sportsbook one tap away when it is set up.
 * HourDrop's opens first while Admin keeps it on; otherwise the Polygon one does.
 */
export function SportsPage({ user, onBack }: { user: ClientUser | null; onBack: () => void }) {
  const pc = usePcStatus();
  const pcOn = Boolean(pc?.configured && (pc.sports || user?.isAdmin));
  const hd = useHdSportsStatus();
  const [which, setWhich] = useState<'hd' | 'pc' | null>(null);
  // While HourDrop Sportsbook is archived (Admin switch off), the Sports page is Polygon's book, for admins too.
  const hdOn = Boolean(hd?.enabled);
  const current = which ?? (hd === null ? null : hdOn ? 'hd' : 'pc');

  if (hd === null) return <Loader2 className="mx-auto my-12 h-6 w-6 animate-spin text-amber-500" />;
  if (!hdOn) return <PcSportsPage user={user} onBack={onBack} />;

  return (
    <div className="animate-fade-up -mx-3 min-h-[calc(100dvh-10rem)] bg-night-950 px-3 pb-24 pt-2 sm:-mx-5 sm:rounded-2xl sm:px-4 lg:mx-0 lg:border lg:border-white/10 lg:pb-4">
      <div className="mb-3 flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to home"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-night-900 text-mist-200 hover:border-amber-400/50 hover:text-amber-300"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <h1 className="mr-auto truncate font-display text-lg font-extrabold text-white">Sportsbook</h1>
        {hdOn && pcOn ? (
          <div className="flex rounded-full bg-night-900 p-0.5 ring-1 ring-white/10">
            {(
              [
                ['hd', 'HourDrop'],
                ['pc', 'Polygon'],
              ] as const
            ).map(([k, label]) => (
              <button key={k} type="button" onClick={() => setWhich(k)} className={`h-7 rounded-full px-3 text-[11px] font-bold ${current === k ? 'bg-amber-400 text-night-950' : 'text-mist-200'}`}>
                {label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {current === null ? <Loader2 className="mx-auto my-12 h-6 w-6 animate-spin text-amber-500" /> : current === 'hd' ? <HdSportsbook user={user} /> : <PcSportsPage user={user} onBack={onBack} />}
    </div>
  );
}
