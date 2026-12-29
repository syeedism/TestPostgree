/**
 * Polygon Casinos on HourDrop: its own casino lobby and a Sportsbook page, kept apart from HOURGINALS and Studio.
 * Games open in the provider's window and play from the player's USDT Main Wallet; the provider's window shows
 * amounts in POL at the live price.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Loader2, Search, Trophy, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ClientUser } from '../types';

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

/** While a provider game is open, keep the HourDrop balance in step with the bets made inside it. */
function useBalanceFollow(active: boolean) {
  const [balance, setBalance] = useState<number | null>(null);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    const tick = () =>
      apiRequest<{ user: ClientUser }>('/api/polygon/me')
        .then((d) => {
          if (!alive) return;
          setBalance(d.user.balances?.USDT ?? 0);
          window.dispatchEvent(new CustomEvent('hourdrop:user-updated', { detail: d.user }));
        })
        .catch(() => undefined);
    void tick();
    const t = window.setInterval(tick, 4000);
    return () => {
      alive = false;
      window.clearInterval(t);
      void tick();
    };
  }, [active]);
  return balance;
}

async function launchGame(slug: string): Promise<{ url: string; name: string }> {
  const lang = (navigator.language || 'en').slice(0, 2).toLowerCase();
  return apiRequest<{ url: string; name: string }>('/api/polygon/launch', {
    method: 'POST',
    body: JSON.stringify({ game: slug, lang }),
  });
}

function WalletNote({ balance }: { balance: number | null }) {
  return (
    <span className="truncate text-[11px] text-mist-300">
      {balance !== null ? `${formatUsdt(balance)} USDT` : 'USDT Main Wallet'} · shown in POL inside the game
    </span>
  );
}

/** The provider's game, full screen over HourDrop. */
function GameOverlay({ title, url, onClose }: { title: string; url: string; onClose: () => void }) {
  const balance = useBalanceFollow(true);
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
          <WalletNote balance={balance} />
        </div>
        <button type="button" onClick={onClose} className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-white/10" aria-label="Close game">
          <X className="h-5 w-5" />
        </button>
      </div>
      <iframe
        title={title}
        src={url}
        className="w-full flex-1 border-0 bg-black"
        allow="fullscreen; autoplay; clipboard-write"
        allowFullScreen
        referrerPolicy="no-referrer"
      />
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

function GameCard({ g, busy, onPlay }: { g: PcGame; busy: boolean; onPlay: () => void }) {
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
          {g.categoryLabel || 'Casino'}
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

  const groups = useMemo(() => GROUPS.filter((g) => !g.key || games?.some((x) => x.group === g.key)), [games]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (games ?? []).filter((g) => (!group || g.group === group) && (!needle || `${g.name} ${g.categoryLabel}`.toLowerCase().includes(needle)));
  }, [games, group, q]);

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
      <PageHead title="Casino" hint="Slots and table games by Polygon Casinos" onBack={onBack} />
      {!status ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-amber-500" />
        </div>
      ) : !status.configured ? (
        <Notice>The casino opens soon.</Notice>
      ) : !live ? (
        <Notice>Casino games are paused by Admin for now.</Notice>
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
              <span className="sr-only">Search casino games</span>
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search casino" autoComplete="off" />
            </label>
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
                <GameCard key={g.slug} g={g} busy={busy === g.slug} onPlay={() => void play(g)} />
              ))}
            </div>
          ) : (
            <Notice>No games match.</Notice>
          )}
        </>
      )}
      {playing ? <GameOverlay title={playing.title} url={playing.url} onClose={() => setPlaying(null)} /> : null}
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
  const balance = useBalanceFollow(Boolean(url && user));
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
      ) : !url ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-amber-500" />
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2 px-1">
            <WalletNoteLight balance={balance} />
            <button type="button" onClick={() => setFull(true)} className="hd-ghost h-8 px-3 text-xs">
              Full screen
            </button>
          </div>
          <div className="overflow-hidden rounded-2xl border border-stone-200 bg-night-950 dark:border-[var(--hd-line)]">
            <iframe
              title="Sportsbook"
              src={url}
              className="block h-[calc(100vh-11rem)] min-h-[560px] w-full border-0 lg:h-[900px]"
              allow="fullscreen; clipboard-write"
              allowFullScreen
              referrerPolicy="no-referrer"
            />
          </div>
          {full ? <GameOverlay title="Sportsbook" url={url} onClose={() => setFull(false)} /> : null}
        </>
      )}
    </div>
  );
}

function WalletNoteLight({ balance }: { balance: number | null }) {
  return (
    <span className="truncate text-[11px] text-stone-500 dark:text-mist-400">
      {balance !== null ? `${formatUsdt(balance)} USDT` : 'USDT Main Wallet'} · the book shows POL at the live price
    </span>
  );
}

/** Home lobby shelf: a few of the provider's games and a way into the Casino and Sportsbook pages. */
export function PcHomeShelf({
  user,
  status,
  onOpenCasino,
  onOpenSports,
}: {
  user: ClientUser | null;
  status: PcStatus | null;
  onOpenCasino: () => void;
  onOpenSports: () => void;
}) {
  const casinoOn = Boolean(status?.configured && (status.casino || user?.isAdmin));
  const sportsOn = Boolean(status?.configured && (status.sports || user?.isAdmin));
  const { games } = usePcGames(casinoOn);
  const [busy, setBusy] = useState('');
  const [playing, setPlaying] = useState<{ title: string; url: string } | null>(null);
  if (!casinoOn && !sportsOn) return null;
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
  const top = (games ?? []).slice().sort((a, b) => Number(b.featured) - Number(a.featured)).slice(0, 10);
  return (
    <section className="animate-fade-up space-y-3" aria-label="Casino and Sportsbook">
      <div className="flex items-end justify-between gap-3 px-1">
        <div className="min-w-0">
          <h2 className="hd-section-title truncate">Casino & Sportsbook</h2>
          <p className="truncate text-xs text-stone-500 dark:text-mist-400">By Polygon Casinos, played from your USDT wallet</p>
        </div>
        {casinoOn ? (
          <button type="button" onClick={onOpenCasino} className="hd-ghost h-9 shrink-0 px-3 text-xs">
            View all
          </button>
        ) : null}
      </div>
      <div className="hd-shelf flex gap-2.5 overflow-x-auto pb-1 sm:gap-3">
        {sportsOn ? (
          <button
            type="button"
            onClick={onOpenSports}
            className="relative flex w-[11rem] shrink-0 cursor-pointer flex-col justify-end overflow-hidden rounded-xl border border-amber-500/40 bg-gradient-to-br from-emerald-700 via-night-900 to-night-950 p-3 text-left sm:w-[13rem]"
          >
            <Trophy className="absolute right-3 top-3 h-10 w-10 text-amber-300/80" />
            <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">Live & pre-match</span>
            <span className="font-display text-lg font-extrabold text-white">Sportsbook</span>
            <span className="text-[11px] text-mist-300">Football · Basketball · Tennis</span>
          </button>
        ) : null}
        {casinoOn
          ? top.map((g) => (
              <div key={g.slug} className="w-[7.75rem] shrink-0 sm:w-[9.25rem] lg:w-[10rem]">
                <GameCard g={g} busy={busy === g.slug} onPlay={() => void play(g)} />
              </div>
            ))
          : null}
      </div>
      {playing ? <GameOverlay title={playing.title} url={playing.url} onClose={() => setPlaying(null)} /> : null}
    </section>
  );
}
