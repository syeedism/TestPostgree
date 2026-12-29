/**
 * Polygon Casinos on HourDrop, shown to players as SUPERGINALS (the casino lobby) and Sportsbook, kept apart
 * from HOURGINALS and Studio.
 * Games open in the provider's window and play from the player's USDT Main Wallet; the provider's window shows
 * amounts in POL at the live price.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ChevronLeft, ChevronRight, Loader2, Radio, Search, Trophy, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ClientUser } from '../types';
import { useHdSportsStatus } from '../lib/hdSportsStatus';
import { splitSimilar } from '../lib/similarGames';

export interface PcStatus {
  configured: boolean;
  casino: boolean;
  sports: boolean;
}

interface PcGame {
  slug: string;
  name: string;
  category: string;
  categoryLabel: string;
  group: string;
  rtp: number | null;
  thumbnail: string;
  isNew: boolean;
  isHot: boolean;
  featured: boolean;
}

const GROUPS: Array<{ key: string; label: string }> = [
  { key: '', label: 'All' },
  { key: 'slots', label: 'Slots' },
  { key: 'table', label: 'Table Games' },
  { key: 'originals', label: 'Originals' },
];

let statusCache: { at: number; value: PcStatus } | null = null;

/** Whether the provider is set up and which of its two sections are switched on. */
export function usePcStatus(): PcStatus | null {
  const [status, setStatus] = useState<PcStatus | null>(statusCache?.value ?? null);
  useEffect(() => {
    if (statusCache && Date.now() - statusCache.at < 60_000) return;
    let alive = true;
    apiRequest<PcStatus>('/api/polygon/status')
      .then((s) => {
        statusCache = { at: Date.now(), value: s };
        if (alive) setStatus(s);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return status;
}

let gamesCache: PcGame[] | null = null;

function usePcGames(enabled: boolean) {
  const [games, setGames] = useState<PcGame[] | null>(gamesCache);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!enabled || gamesCache) return;
    let alive = true;
    apiRequest<{ games: PcGame[] }>('/api/polygon/games')
      .then((d) => {
        gamesCache = d.games;
        if (alive) setGames(d.games);
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : 'Games could not be loaded.'));
    return () => {
      alive = false;
    };
  }, [enabled]);
  return { games, error };
}

const requireAuth = () => window.dispatchEvent(new CustomEvent('hourdrop:require-auth'));

function formatUsdt(n: number | undefined) {
  return `$${(Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

interface LastRound {
  roundId: string;
  game: string;
  stakePol: number;
  stakeUsdt: number;
  payoutPol: number;
  payoutUsdt: number;
  status: 'open' | 'closed' | 'cancelled';
  at: number;
}

interface Follow {
  balance: number | null;
  polPrice: number | null;
  lastRound: LastRound | null;
}

/** While a provider game is open, keep the HourDrop balance, the POL rate and the latest bet's USD value up to date. */
function useBalanceFollow(active: boolean): Follow {
  const [state, setState] = useState<Follow>({ balance: null, polPrice: null, lastRound: null });
  useEffect(() => {
    if (!active) return;
    let alive = true;
    const tick = () =>
      apiRequest<{ user: ClientUser; polPrice: number | null; lastRound: LastRound | null }>('/api/polygon/me')
        .then((d) => {
          if (!alive) return;
          setState({ balance: d.user.balances?.USDT ?? 0, polPrice: d.polPrice ?? null, lastRound: d.lastRound ?? null });
          window.dispatchEvent(new CustomEvent('hourdrop:user-updated', { detail: d.user }));
        })
        .catch(() => undefined);
    void tick();
    const t = window.setInterval(tick, 2500);
    return () => {
      alive = false;
      window.clearInterval(t);
      void tick();
    };
  }, [active]);
  return state;
}

const fmtPol = (n: number) => `${(Math.round(n * 1e4) / 1e4).toLocaleString('en-US', { maximumFractionDigits: 4 })} POL`;

/**
 * The USD side of a provider game: the provider's screen counts in POL, so this strip shows the live rate,
 * a quick POL to USD check, and the latest bet and win in dollars.
 */
function UsdStrip({ follow, dark }: { follow: Follow; dark: boolean }) {
  const [pol, setPol] = useState('');
  const { balance, polPrice, lastRound } = follow;
  const typed = Number(pol);
  const muted = dark ? 'text-mist-300' : 'text-stone-500 dark:text-mist-400';
  const strong = dark ? 'text-white' : 'text-stone-900 dark:text-white';
  const recent = lastRound && Date.now() - lastRound.at < 10 * 60_000 ? lastRound : null;
  const inputCls = dark
    ? 'border-white/15 bg-white/10 text-white'
    : 'border-stone-300 bg-white text-stone-900 dark:border-[var(--hd-line)] dark:bg-night-950 dark:text-white';
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] ${muted}`} data-testid="pc-usd-strip">
      <span className={`font-semibold ${strong}`}>{balance !== null ? `${formatUsdt(balance)} USDT` : 'USDT Main Wallet'}</span>
      <span>{polPrice ? `1 POL = $${polPrice.toFixed(4)}` : 'POL price loading'}</span>
      <label className="inline-flex items-center gap-1">
        <input
          inputMode="decimal"
          value={pol}
          onChange={(e) => setPol(e.target.value.replace(/[^0-9.]/g, '').slice(0, 12))}
          placeholder="POL"
          aria-label="POL amount to see in USD"
          className={`h-6 w-16 rounded-md border px-1.5 text-[11px] ${inputCls}`}
        />
        <span className={strong}>{polPrice && typed > 0 ? `= ${formatUsdt(typed * polPrice)}` : '= $0.00'}</span>
      </label>
      {recent ? (
        <span className={`font-semibold ${strong}`} data-testid="pc-last-bet">
          Bet {fmtPol(recent.stakePol)} = {formatUsdt(recent.stakeUsdt)}
          {recent.status === 'open'
            ? ' · waiting'
            : recent.status === 'cancelled'
              ? ' · refunded'
              : recent.payoutUsdt > 0
                ? ` · Won ${fmtPol(recent.payoutPol)} = ${formatUsdt(recent.payoutUsdt)}`
                : ' · Lost'}
        </span>
      ) : null}
    </div>
  );
}

async function launchGame(slug: string): Promise<{ url: string; name: string }> {
  const lang = (navigator.language || 'en').slice(0, 2).toLowerCase();
  return apiRequest<{ url: string; name: string }>('/api/polygon/launch', {
    method: 'POST',
    body: JSON.stringify({ game: slug, lang }),
  });
}

/**
 * Polygon's sportsbook loads from their site in a frame, so HourDrop can't restyle it. This dark mask does what a
 * frame allows: the frame's colours are flipped (white turns dark, hues kept), and a see-through navy layer that
 * lets every tap through lifts the near-black to HourDrop's midnight. Photos, logos and flags inside get flipped too.
 */
const MASK_FILTER = 'invert(0.94) hue-rotate(180deg) saturate(1.25) contrast(0.96)';
function DarkMask() {
  return (
    <>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: '#0B1020', mixBlendMode: 'lighten' }} />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(242,184,80,0.10), rgba(242,184,80,0) 30%)', mixBlendMode: 'screen' }} />
    </>
  );
}

/** The provider's game, full screen over HourDrop. */
function GameOverlay({ title, url, onClose, dark = false }: { title: string; url: string; onClose: () => void; dark?: boolean }) {
  const follow = useBalanceFollow(true);
  // The game's own Lobby button lands on /pc-return.html inside this frame, which asks us to close
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin === window.location.origin && (e.data as { type?: string } | null)?.type === 'hourdrop:pc-close') onClose();
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [onClose]);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  // On <body>, so no animated parent, header or bottom bar can sit over the game
  return createPortal(
    <div className="fixed inset-0 z-[400] flex flex-col bg-night-950" role="dialog" aria-modal="true" aria-label={title}>
      <div className="flex items-center gap-2 border-b border-white/10 bg-night-925 px-3 py-2 text-white">
        <button type="button" onClick={onClose} className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-white/10" aria-label="Back to the lobby">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="truncate text-sm font-bold">{title}</span>
          <UsdStrip follow={follow} dark />
        </div>
        <button type="button" onClick={onClose} className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-white/10" aria-label="Close game">
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="relative flex-1">
        <iframe
          title={title}
          src={url}
          className="absolute inset-0 h-full w-full border-0 bg-black"
          style={dark ? { filter: MASK_FILTER, background: '#fff' } : undefined}
          allow="fullscreen; autoplay; clipboard-write"
          allowFullScreen
          referrerPolicy="no-referrer"
        />
        {dark ? <DarkMask /> : null}
      </div>
    </div>,
    document.body
  );
}

function PageHead({ title, hint, onBack }: { title: string; hint: string; onBack: () => void }) {
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={onBack}
        aria-label="Back to home"
        className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700 transition hover:border-amber-500/55 hover:text-amber-600 dark:border-[var(--hd-line)] dark:bg-night-900 dark:text-stone-200"
      >
        <ArrowLeft className="h-5 w-5" />
      </button>
      <div className="min-w-0">
        <h1 className="truncate font-display text-xl font-extrabold text-stone-950 sm:text-2xl dark:text-white">{title}</h1>
        <p className="truncate text-[11px] text-stone-500 sm:text-xs dark:text-stone-400">{hint}</p>
      </div>
    </div>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-stone-200 bg-white p-5 text-sm text-stone-600 dark:border-[var(--hd-line)] dark:bg-night-900 dark:text-mist-300">
      {children}
    </div>
  );
}

function GameCard({ g, busy, onPlay, similarTo }: { g: PcGame; busy: boolean; onPlay: () => void; similarTo?: string }) {
  const badge = g.isNew ? 'NEW' : g.isHot ? 'HOT' : g.featured ? 'TOP' : '';
  return (
    <button
      type="button"
      onClick={onPlay}
      disabled={busy}
      className="group relative w-full cursor-pointer overflow-hidden rounded-xl border border-stone-200 bg-white text-left transition-transform hover:-translate-y-0.5 dark:border-[var(--hd-line)] dark:bg-night-900"
    >
      <div className="aspect-[3/4] overflow-hidden bg-night-950">
        {g.thumbnail ? (
          <img src={g.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-3xl font-black text-amber-500/60">{g.name.slice(0, 1)}</div>
        )}
      </div>
      {badge ? (
        <span className="absolute left-1.5 top-1.5 rounded-full bg-amber-400 px-1.5 py-0.5 text-[9px] font-extrabold text-night-950">{badge}</span>
      ) : null}
      {busy ? (
        <span className="absolute inset-0 flex items-center justify-center bg-black/55">
          <Loader2 className="h-6 w-6 animate-spin text-white" />
        </span>
      ) : null}
      <div className="p-2">
        <div className="truncate text-xs font-bold text-stone-900 dark:text-white">{g.name}</div>
        <div className="truncate text-[10px] text-stone-500 dark:text-mist-400">
          {similarTo ? `Like ${similarTo}` : g.categoryLabel || 'Casino'}
          {g.rtp ? ` · ${g.rtp}% RTP` : ''}
        </div>
      </div>
    </button>
  );
}

/** The provider's casino lobby, on its own page. */
export function PcCasinoPage({ user, onBack }: { user: ClientUser | null; onBack: () => void }) {
  const status = usePcStatus();
  const live = Boolean(status?.configured && (status.casino || user?.isAdmin));
  const { games, error } = usePcGames(live);
  const [group, setGroup] = useState('');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [playing, setPlaying] = useState<{ title: string; url: string } | null>(null);
  // Admin > Platform > HourDrop Sportsbook > "Dark mask over SUPERGINALS games"
  const dark = useHdSportsStatus()?.polygonCasinoDarkMask !== false;
  // Look-alike games (same family name or same picture) go to the Archive tab; one of each family stays in Unique.
  const [shelf, setShelf] = useState<'unique' | 'archive'>('unique');
  const split = useMemo(() => splitSimilar(games ?? []), [games]);
  const similarTo = useMemo(() => new Map(split.archive.map((g) => [g.slug, g.similarTo])), [split]);

  const groups = useMemo(() => GROUPS.filter((g) => !g.key || games?.some((x) => x.group === g.key)), [games]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    // A search looks in both tabs, so no game is ever hard to find.
    const pool: PcGame[] = needle ? (games ?? []) : shelf === 'unique' ? split.unique : split.archive;
    return pool.filter((g) => (!group || g.group === group) && (!needle || `${g.name} ${g.categoryLabel}`.toLowerCase().includes(needle)));
  }, [games, group, q, shelf, split]);

  const play = async (g: PcGame) => {
    if (!user) return requireAuth();
    setMsg('');
    setBusy(g.slug);
    try {
      const d = await launchGame(g.slug);
      setPlaying({ title: d.name || g.name, url: d.url });
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'The game could not be started.');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="animate-fade-up space-y-4 pt-1">
      <PageHead title="SUPERGINALS" hint="Slots, table games and originals" onBack={onBack} />
      {!status ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-amber-500" />
        </div>
      ) : !status.configured ? (
        <Notice>SUPERGINALS opens soon.</Notice>
      ) : !live ? (
        <Notice>SUPERGINALS is paused by Admin for now.</Notice>
      ) : (
        <>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex gap-1.5 overflow-x-auto">
              {groups.map((g) => (
                <button
                  key={g.key || 'all'}
                  type="button"
                  onClick={() => setGroup(g.key)}
                  className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                    group === g.key
                      ? 'border-amber-400 bg-amber-400 text-night-950'
                      : 'border-stone-300 text-stone-600 dark:border-[var(--hd-line)] dark:text-mist-300'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
            <label className="hd-search sm:ml-auto sm:w-64">
              <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="sr-only">Search SUPERGINALS</span>
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search SUPERGINALS" autoComplete="off" />
            </label>
          </div>
          <div className="flex items-center gap-1.5">
            {(
              [
                ['unique', `Unique ${split.unique.length}`],
                ['archive', `Archive ${split.archive.length}`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setShelf(k)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  shelf === k && !q.trim() ? 'bg-night-750 text-amber-300 ring-1 ring-amber-400/50' : 'bg-stone-100 text-stone-600 dark:bg-night-850 dark:text-mist-300'
                }`}
              >
                {label}
              </button>
            ))}
            <span className="ml-1 truncate text-[11px] text-stone-500 dark:text-mist-400">
              {q.trim() ? 'Searching both tabs' : shelf === 'archive' ? 'Games that look like one in Unique' : 'One game of each kind'}
            </span>
          </div>
          <p className="px-1 text-[11px] text-stone-500 dark:text-mist-400">
            Plays from your USDT Main Wallet. The game shows amounts in POL at the live price.
          </p>
          {msg || error ? <div className="px-1 text-xs font-semibold text-rose-600 dark:text-rose-400">{msg || error}</div> : null}
          {!games ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-amber-500" />
            </div>
          ) : shown.length ? (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 lg:grid-cols-5 xl:grid-cols-6">
              {shown.map((g) => (
                <GameCard key={g.slug} g={g} busy={busy === g.slug} onPlay={() => void play(g)} similarTo={similarTo.get(g.slug)} />
              ))}
            </div>
          ) : (
            <Notice>No games match.</Notice>
          )}
        </>
      )}
      {playing ? <GameOverlay title={playing.title} url={playing.url} dark={dark} onClose={() => setPlaying(null)} /> : null}
    </div>
  );
}

/** The provider's sportsbook, on its own page: the whole book (lobby, live, bet slip, my bets) runs inside it. */
export function PcSportsPage({ user, onBack }: { user: ClientUser | null; onBack: () => void }) {
  const status = usePcStatus();
  const live = Boolean(status?.configured && (status.sports || user?.isAdmin));
  const [url, setUrl] = useState('');
  const [msg, setMsg] = useState('');
  const [full, setFull] = useState(false);
  const started = useRef(false);
  const follow = useBalanceFollow(Boolean(url && user));
  // Admin > Platform > HourDrop Sportsbook > "Dark mask over Polygon"
  const dark = useHdSportsStatus()?.polygonDarkMask !== false;
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin === window.location.origin && (e.data as { type?: string } | null)?.type === 'hourdrop:pc-close' && !full) onBack();
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [onBack, full]);

  useEffect(() => {
    if (!live || !user || started.current) return;
    started.current = true;
    launchGame('sportsbook')
      .then((d) => setUrl(d.url))
      .catch((e) => setMsg(e instanceof Error ? e.message : 'The sportsbook could not be opened.'));
  }, [live, user]);

  // Once the book is open it shows on its own, in HourDrop's dark colours: no title, chips or featured match above it
  if (status && live && user && !msg && url) {
    return (
      <div className="animate-fade-up -mx-3 flex flex-col overflow-hidden bg-night-950 sm:-mx-5 sm:rounded-2xl lg:-mx-0 lg:border lg:border-white/10" data-testid="pc-sportsbook">
        <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-night-925 px-3 py-1.5">
          <UsdStrip follow={follow} dark />
          <button type="button" onClick={() => setFull(true)} className="hd-ghost h-7 shrink-0 px-3 text-[11px]">
            Full screen
          </button>
        </div>
        <div className="relative">
          <iframe
            title="Sportsbook"
            src={url}
            className="block h-[calc(100dvh-12.5rem)] min-h-[520px] w-full border-0 bg-night-950 lg:h-[calc(100dvh-7.5rem)]"
            style={dark ? { filter: MASK_FILTER, background: '#fff' } : undefined}
            allow="fullscreen; clipboard-write"
            allowFullScreen
            referrerPolicy="no-referrer"
          />
          {dark ? <DarkMask /> : null}
        </div>
        {full ? <GameOverlay title="Sportsbook" url={url} dark={dark} onClose={() => setFull(false)} /> : null}
      </div>
    );
  }

  return (
    <div className="animate-fade-up space-y-3 pt-1">
      <PageHead title="Sportsbook" hint="Football, basketball and tennis, pre-match and live" onBack={onBack} />
      {!status ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-amber-500" />
        </div>
      ) : !status.configured ? (
        <Notice>The sportsbook opens soon.</Notice>
      ) : !live ? (
        <Notice>The sportsbook is paused by Admin for now.</Notice>
      ) : !user ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-stone-200 bg-white p-8 text-center dark:border-[var(--hd-line)] dark:bg-night-900">
          <Trophy className="h-10 w-10 text-amber-400" />
          <div className="text-sm text-stone-700 dark:text-mist-200">Sign in to bet on sports with your HourDrop wallet.</div>
          <button type="button" onClick={requireAuth} className="hd-cta rounded-xl px-5 py-2.5 text-sm font-bold">
            Sign in
          </button>
        </div>
      ) : msg ? (
        <Notice>{msg}</Notice>
      ) : (
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-amber-500" />
        </div>
      )}
    </div>
  );
}

/** Home lobby shelf: a few of the provider's games and a way into the Casino and Sportsbook pages. */
export function PcHomeShelf({
  user,
  status,
  onOpenCasino,
}: {
  user: ClientUser | null;
  status: PcStatus | null;
  onOpenCasino: () => void;
}) {
  const casinoOn = Boolean(status?.configured && (status.casino || user?.isAdmin));
  const { games } = usePcGames(casinoOn);
  const dark = useHdSportsStatus()?.polygonCasinoDarkMask !== false;
  const [busy, setBusy] = useState('');
  const [playing, setPlaying] = useState<{ title: string; url: string } | null>(null);
  if (!casinoOn) return null;
  const play = async (g: PcGame) => {
    if (!user) return requireAuth();
    setBusy(g.slug);
    try {
      const d = await launchGame(g.slug);
      setPlaying({ title: d.name || g.name, url: d.url });
    } catch {
      onOpenCasino();
    } finally {
      setBusy('');
    }
  };
  // Only one game of each kind on the home shelf (look-alikes are in the lobby's Archive tab)
  const top = splitSimilar(games ?? []).unique.slice().sort((a, b) => Number(b.featured) - Number(a.featured)).slice(0, 10);
  return (
    <section className="animate-fade-up space-y-3" aria-label="SUPERGINALS">
      <div className="flex items-end justify-between gap-3 px-1">
        <div className="min-w-0">
          <h2 className="hd-section-title truncate">SUPERGINALS</h2>
          <p className="truncate text-xs text-stone-500 dark:text-mist-400">Slots, table games and originals from your USDT wallet</p>
        </div>
        {casinoOn ? (
          <button type="button" onClick={onOpenCasino} className="hd-ghost h-9 shrink-0 px-3 text-xs">
            View all
          </button>
        ) : null}
      </div>
      <div className="hd-shelf flex gap-2.5 overflow-x-auto pb-1 sm:gap-3">
        {casinoOn
          ? top.map((g) => (
              <div key={g.slug} className="w-[7.75rem] shrink-0 sm:w-[9.25rem] lg:w-[10rem]">
                <GameCard g={g} busy={busy === g.slug} onPlay={() => void play(g)} />
              </div>
            ))
          : null}
      </div>
      {playing ? <GameOverlay title={playing.title} url={playing.url} dark={dark} onClose={() => setPlaying(null)} /> : null}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Featured matches: a sliding row of the provider's live and upcoming matches
// ---------------------------------------------------------------------------

export type SportKey = '' | 'live' | 'soccer' | 'basketball' | 'tennis';

interface PcEvent {
  id: string;
  sport: string;
  league: string;
  home: string;
  away: string;
  homeLogo: string;
  awayLogo: string;
  startAt: string;
  live: boolean;
  minute: string | null;
  score: { home: number; away: number } | null;
  market: string;
  outcomes: Array<{ pick: string; label: string; odds: number }>;
}

let sportsFilter: SportKey = '';
/** The sport the Sportsbook page opens on (set by the sidebar's Sports tiles). */
export function setSportsFilter(s: SportKey) {
  sportsFilter = s;
}
export function getSportsFilter(): SportKey {
  return sportsFilter;
}

/** Opens the Sportsbook page, optionally on one sport. */
export function openSportsbook(sport: SportKey = '') {
  setSportsFilter(sport);
  window.dispatchEvent(new CustomEvent('hourdrop:open-category', { detail: 'sports' }));
  window.dispatchEvent(new CustomEvent('hourdrop:sports-filter', { detail: sport }));
}

const SPORT_EMOJI: Record<string, string> = { soccer: '⚽', basketball: '🏀', tennis: '🎾' };

function useFeaturedMatches(enabled: boolean, sport: SportKey) {
  const [events, setEvents] = useState<PcEvent[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const q = sport && sport !== 'live' ? `?sport=${sport}` : '';
    const load = () =>
      apiRequest<{ events: PcEvent[] }>(`/api/polygon/sports/featured${q}`)
        .then((d) => alive && setEvents(sport === 'live' ? d.events.filter((e) => e.live) : d.events))
        .catch(() => alive && setEvents([]));
    void load();
    const t = window.setInterval(load, 60_000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [enabled, sport]);
  return events;
}

function kickoff(e: PcEvent) {
  if (e.live) return e.minute ? `LIVE ${e.minute}'` : 'LIVE';
  const d = new Date(e.startAt);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return sameDay ? `Today ${time}` : `${d.toLocaleDateString([], { weekday: 'short' })} ${time}`;
}

function TeamBadge({ name, logo }: { name: string; logo: string }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
      <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-white/10 ring-1 ring-white/15">
        {logo ? (
          <img src={logo} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-8 w-8 object-contain" />
        ) : (
          <span className="text-sm font-black text-white/80">{name.slice(0, 2).toUpperCase()}</span>
        )}
      </div>
      <span className="w-full truncate text-[12px] font-bold text-white">{name}</span>
    </div>
  );
}

function MatchSlide({ e, onOpen, active }: { e: PcEvent; onOpen: () => void; active: boolean }) {
  return (
    <div
      role="group"
      aria-roledescription="slide"
      aria-label={`${e.home} against ${e.away}`}
      aria-hidden={!active}
      className="hd-promo-slide relative overflow-hidden rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-900 via-night-900 to-night-950"
    >
      <button type="button" tabIndex={active ? 0 : -1} onClick={onOpen} className="block w-full cursor-pointer px-3.5 pb-3 pt-2.5 text-left">
        <div className="flex items-center justify-between gap-2 text-[10.5px] font-bold uppercase tracking-wide">
          <span className="truncate text-emerald-300">
            {SPORT_EMOJI[e.sport] ?? '🏆'} {e.league}
          </span>
          <span className={`inline-flex shrink-0 items-center gap-1 ${e.live ? 'text-rose-300' : 'text-mist-300'}`}>
            {e.live ? <Radio className="h-3 w-3 animate-pulse" /> : null}
            {kickoff(e)}
          </span>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <TeamBadge name={e.home} logo={e.homeLogo} />
          <div className="shrink-0 text-center font-display text-lg font-extrabold text-white">
            {e.score ? `${e.score.home} : ${e.score.away}` : 'VS'}
          </div>
          <TeamBadge name={e.away} logo={e.awayLogo} />
        </div>
        {e.outcomes.length ? (
          <div className="mt-2.5 flex gap-1.5">
            {e.outcomes.map((o) => (
              <span key={o.pick} className="flex flex-1 flex-col items-center rounded-lg bg-white/10 py-1.5">
                <span className="max-w-full truncate px-1 text-[10px] text-mist-300">{o.pick === 'X' ? 'Draw' : o.pick === '1' ? '1' : o.pick === '2' ? '2' : o.label}</span>
                <span className="font-mono text-[13px] font-bold text-amber-300">{o.odds.toFixed(2)}</span>
              </span>
            ))}
          </div>
        ) : null}
      </button>
    </div>
  );
}

/** Featured matches as a sliding row that moves on every 5 seconds; a tap opens the Sportsbook. */
export function FeaturedMatches({ user, sport = '', title = 'Featured matches', inBook = false }: { user: ClientUser | null; sport?: SportKey; title?: string; inBook?: boolean }) {
  const status = usePcStatus();
  const on = Boolean(status?.configured && (status.sports || user?.isAdmin));
  const events = useFeaturedMatches(on, sport);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState(0);
  const [held, setHeld] = useState(false);
  const activeRef = useRef(0);
  activeRef.current = active;
  const count = events?.length ?? 0;

  const goTo = (idx: number) => {
    const track = trackRef.current;
    if (!track || !count) return;
    const i = ((idx % count) + count) % count;
    const slide = track.children[i] as HTMLElement | undefined;
    if (slide) track.scrollTo({ left: slide.offsetLeft - track.offsetLeft, behavior: 'smooth' });
  };
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const onScroll = () => setActive(Math.max(0, Math.min(count - 1, Math.round(track.scrollLeft / (track.clientWidth || 1)))));
    track.addEventListener('scroll', onScroll, { passive: true });
    return () => track.removeEventListener('scroll', onScroll);
  }, [count]);
  useEffect(() => {
    if (count <= 1 || held) return;
    const t = window.setInterval(() => {
      if (!document.hidden) goTo(activeRef.current + 1);
    }, 5000);
    return () => window.clearInterval(t);
  });

  if (!on || !events || !events.length) return null;
  return (
    <section
      aria-label={title}
      aria-roledescription="carousel"
      className="hd-promo min-w-0 animate-fade-up space-y-2"
      onPointerDown={() => setHeld(true)}
      onPointerUp={() => setHeld(false)}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
    >
      <div className="flex items-center justify-between px-1">
        <h2 className="hd-section-title">{title}</h2>
        {inBook ? null : (
          <button type="button" onClick={() => openSportsbook(sport)} className="hd-ghost h-8 px-3 text-xs">
            Sportsbook
          </button>
        )}
      </div>
      <div ref={trackRef} className="hd-promo-track">
        {events.map((e, i) => (
          <MatchSlide key={e.id} e={e} active={i === active} onOpen={() => openSportsbook(sport)} />
        ))}
      </div>
      {count > 1 ? (
        <div className="flex items-center justify-center gap-2">
          <button type="button" onClick={() => goTo(active - 1)} className="hd-promo-arrow" aria-label="Previous match">
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <div className="flex items-center gap-1.5">
            {events.map((e, i) => (
              <button key={e.id} type="button" aria-label={`${e.home} against ${e.away}`} onClick={() => goTo(i)} className={`hd-promo-dot ${i === active ? 'is-active' : ''}`} />
            ))}
          </div>
          <button type="button" onClick={() => goTo(active + 1)} className="hd-promo-arrow" aria-label="Next match">
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}
    </section>
  );
}
