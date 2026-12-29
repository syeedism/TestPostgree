import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { SlotPosterArt } from './games/studio/SlotPosterArt';
import type { GameId } from '../games/studio/types';
import type { LucideIcon } from 'lucide-react';
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Dices, Gamepad2, Heart, Hourglass, LayoutGrid, Lock, Search, Swords, Trophy } from 'lucide-react';
import { useMyGames } from '../lib/useMyGames';
import { LoanPanel } from './LoanPanel';
import { PcCasinoPage, PcHomeShelf, usePcStatus } from './PolygonCasino';
import { SportsPage } from './HdSportsbook';
import { useHdSportsStatus } from '../lib/hdSportsStatus';
import { SlotDefs, SlotSymbolIcon } from './games/originals/kit/SlotSymbols';
import { HOURGINALS_GAMES } from '../data/hourginals';
import { OriginalThumb } from './OriginalThumb';
import { useGamePlayers } from '../lib/useGamePlayers';
import type { ClientUser, GameType, SiteSettings } from '../types';

export type CategoryId = 'original' | 'pvp' | 'studio' | 'loan' | 'casino' | 'sports';

interface Props {
  user: ClientUser | null;
  siteSettings?: SiteSettings;
  /** e.g. "98.0% RTP" for a game id */
  rtpFor: (id: GameType) => string;
  onLaunchGame: (g: GameType) => void;
  /** Which category page is open (null = the homepage with the three cards). Owned by HomeView so it can hide the rest of the home. */
  category: CategoryId | null;
  onCategoryChange: (c: CategoryId | null) => void;
}


/** One shared observer: tiles scrolled out of view get data-inview="false" and their animations pause. */
const inViewObserver =
  typeof IntersectionObserver !== 'undefined'
    ? new IntersectionObserver(
        (entries) => {
          for (const e of entries) (e.target as HTMLElement).dataset.inview = e.isIntersecting ? 'true' : 'false';
        },
        { rootMargin: '160px' }
      )
    : null;

function Sparks({ n = 4 }: { n?: number }) {
  const spots = [
    { l: '18%', t: '22%', d: '0s' },
    { l: '78%', t: '30%', d: '.9s' },
    { l: '62%', t: '74%', d: '1.7s' },
    { l: '28%', t: '68%', d: '2.4s' },
    { l: '48%', t: '12%', d: '1.2s' },
  ].slice(0, n);
  return (
    <>
      {spots.map((s, i) => (
        <span key={i} className="hg-spark" style={{ left: s.l, top: s.t, animationDelay: s.d }} />
      ))}
    </>
  );
}

function Header({ title, badge, hint }: { title: string; badge?: ReactNode; hint?: string }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3 px-1">
      <div>
        <h2 className="font-display text-lg font-extrabold text-stone-950 dark:text-white sm:text-xl">{title}</h2>
        {hint ? <p className="text-[11px] text-stone-500 dark:text-stone-400 sm:text-xs">{hint}</p> : null}
      </div>
      {badge}
    </div>
  );
}

function ArtFrame({
  a,
  b,
  delay = 0,
  soon,
  ratio = 'aspect-[4/5]',
  children,
}: {
  a: string;
  b: string;
  delay?: number;
  soon?: boolean;
  ratio?: string;
  children: ReactNode;
}) {
  const style = {
    background: `linear-gradient(145deg, ${b}, #0B1020 82%)`,
    '--hg-a': a,
    '--hg-delay': `${delay}s`,
  } as CSSProperties;
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !inViewObserver) return;
    inViewObserver.observe(el);
    return () => inViewObserver.unobserve(el);
  }, []);
  return (
    <div ref={ref} className={`hg-tile ${ratio} w-full ${soon ? 'hg-soon' : ''}`} style={style}>
      <div className="hg-art">
        <div className="hg-glow" />
        {children}
        <div className="hg-sweep" />
      </div>
    </div>
  );
}

function GameTile({
  name,
  meta,
  badge,
  art,
  disabled,
  onClick,
  fav,
  poster,
}: {
  name: string;
  meta: string;
  badge?: string;
  art: ReactNode;
  disabled?: boolean;
  onClick?: () => void;
  /** The art already carries the name and any badge, so the text bar under it is left out. */
  poster?: boolean;
  /** Shown for signed-in players: a heart in the tile's top-left corner. */
  fav?: { on: boolean; onToggle: () => void };
}) {
  const tile = (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={poster ? `${name}, ${meta}` : undefined}
      className={`hg-card group relative block w-full overflow-hidden rounded-xl border border-stone-200 bg-white text-left sm:rounded-2xl dark:border-[var(--hd-line)] dark:bg-night-900 ${
        disabled ? 'cursor-not-allowed' : 'cursor-pointer hover:border-amber-500/55'
      }`}
    >
      {art}
      {poster ? null : badge ? (
        <span className="absolute right-1.5 top-1.5 rounded-full bg-black/70 px-1.5 py-0.5 font-mono text-[8px] font-bold text-amber-300 sm:right-2 sm:top-2 sm:px-2 sm:text-[10px]">
          {badge}
        </span>
      ) : null}
      {poster ? null : <div className="flex items-center justify-between gap-1.5 px-2 py-2 sm:gap-2 sm:px-3 sm:py-2.5">
        <div className="min-w-0">
          <div className="truncate font-display text-[11px] font-bold leading-tight text-stone-950 sm:text-sm dark:text-white">{name}</div>
          <div className="truncate text-[9px] text-stone-500 sm:text-[11px] dark:text-stone-400">{meta}</div>
        </div>
        {disabled ? (
          <Lock className="hidden h-3.5 w-3.5 shrink-0 text-stone-400 sm:block" />
        ) : (
          <ArrowRight className="hidden h-3.5 w-3.5 shrink-0 text-stone-400 transition-all sm:block group-hover:translate-x-0.5 group-hover:text-amber-500" />
        )}
      </div>}
    </button>
  );
  if (!fav) return tile;
  return (
    <div className="relative">
      {tile}
      <button
        type="button"
        aria-label={fav.on ? `Remove ${name} from favorites` : `Add ${name} to favorites`}
        aria-pressed={fav.on}
        onClick={fav.onToggle}
        className={`absolute left-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-black/60 transition sm:left-2 sm:top-2 sm:h-7 sm:w-7 ${
          fav.on ? 'text-rose-400' : 'text-white/80 hover:text-rose-300'
        }`}
      >
        <Heart className="h-3.5 w-3.5 sm:h-4 sm:w-4" fill={fav.on ? 'currentColor' : 'none'} />
      </button>
    </div>
  );
}

function PokerArt() {
  return (
    <ArtFrame a="#2EC486" b="#0d3a2a">
      <span className="hg-fan f1" style={{ color: '#E55B4D' }}>A♥</span>
      <span className="hg-fan f2" style={{ color: '#0B1020' }}>K♠</span>
      <span className="hg-fan f3" style={{ color: '#E55B4D' }}>Q♦</span>
      <Sparks />
    </ArtFrame>
  );
}

function LudoArt() {
  const pips = [true, false, true, false, true, false, true, false, true];
  const tokens = [
    { l: '16%', t: '66%', c: '#E55B4D', d: '0s' },
    { l: '74%', t: '66%', c: '#2EC486', d: '.4s' },
    { l: '16%', t: '22%', c: '#F4C364', d: '.8s' },
    { l: '74%', t: '22%', c: '#5aa9ff', d: '1.2s' },
  ];
  return (
    <ArtFrame a="#5aa9ff" b="#10284d" delay={0.4}>
      {tokens.map((t, i) => (
        <span key={i} className="hg-token" style={{ left: t.l, top: t.t, background: t.c, animationDelay: t.d }} />
      ))}
      <div className="hg-dice">
        {pips.map((on, i) => (
          <i key={i} className={on ? 'on' : ''} />
        ))}
      </div>
      <Sparks n={3} />
    </ArtFrame>
  );
}

/** Studio slot art: three Studio symbols fanned over a maroon glow. */
function SlotArt() {
  return (
    <ArtFrame a="#D6283C" b="#3a0c16" delay={0}>
      <SlotDefs />
      <div className="absolute inset-0 flex items-center justify-center gap-[2%]">
        <SlotSymbolIcon symbol={3} className="h-[34%] w-[34%] -rotate-12 translate-y-[6%]" />
        <SlotSymbolIcon symbol={8} className="h-[46%] w-[46%]" />
        <SlotSymbolIcon symbol={0} className="h-[34%] w-[34%] rotate-12 translate-y-[6%]" />
      </div>
      <Sparks />
    </ArtFrame>
  );
}


function VaultArt() {
  return (
    <ArtFrame a="#E5A93C" b="#3a0c16" delay={0.15}>
      <SlotDefs />
      <div className="absolute inset-0 flex items-center justify-center gap-[2%]">
        <SlotSymbolIcon symbol={105} className="h-[34%] w-[34%] -rotate-12 translate-y-[6%]" />
        <SlotSymbolIcon symbol={150} className="h-[48%] w-[48%]" />
        <SlotSymbolIcon symbol={110} className="h-[34%] w-[34%] rotate-12 translate-y-[6%]" />
      </div>
      <Sparks />
    </ArtFrame>
  );
}

/** Poster art for the Studio pattern slots (shared with the in-game cabinets). */
function StudioPoster({ slotId }: { slotId: GameId }) {
  return (
    <div className="relative aspect-[4/5] w-full overflow-hidden bg-night-950">
      <div className="absolute inset-0 flex items-center justify-center">
        <SlotPosterArt slotId={slotId} />
      </div>
    </div>
  );
}

/** Hexforge art: a little honeycomb with a glowing ember core. */
function HexforgeArt() {
  const hexPts = (cx: number, cy: number, r: number) =>
    Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i;
      return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
    }).join(' ');
  const cells: Array<[number, number]> = [[50, 50], [50, 25], [71.6, 37.5], [71.6, 62.5], [50, 75], [28.4, 62.5], [28.4, 37.5]];
  return (
    <ArtFrame a="#F08A3C" b="#16181d" delay={0.3}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" aria-hidden>
        <defs>
          <radialGradient id="hfArtCore" cx="50%" cy="50%" r="60%">
            <stop offset="0" stopColor="#FFD08A" />
            <stop offset="1" stopColor="#F08A3C" />
          </radialGradient>
        </defs>
        {cells.map(([cx, cy], i) => (
          <polygon
            key={i}
            points={hexPts(cx, cy, i === 0 ? 11.5 : 11)}
            fill={i === 0 ? 'url(#hfArtCore)' : '#232830'}
            stroke={i === 0 ? '#FFE3B5' : '#F08A3C'}
            strokeOpacity={i === 0 ? 1 : 0.7}
            strokeWidth="1.4"
          />
        ))}
      </svg>
      <Sparks />
    </ArtFrame>
  );
}

/** Big animated category card shown on the homepage (three in one row). */
function CategoryCard({
  title,
  meta,
  onClick,
  children,
  a,
  b,
}: {
  title: string;
  meta: string;
  onClick: () => void;
  children: ReactNode;
  a: string;
  b: string;
}) {
  return (
    <button type="button" onClick={onClick} aria-haspopup="dialog" className="hd-cat group bg-night-900">
      <ArtFrame a={a} b={b} ratio="aspect-[3/4] sm:aspect-[16/11]">
        {children}
      </ArtFrame>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-night-925 via-night-925/75 to-transparent px-2.5 pb-2.5 pt-10 sm:px-5 sm:pb-4 sm:pt-16">
        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate font-display text-[13px] font-bold leading-tight text-white sm:text-2xl">{title}</div>
            <div className="truncate text-[10px] text-mist-200 sm:text-[13px]">{meta}</div>
          </div>
          <ArrowRight className="hidden h-5 w-5 shrink-0 text-white/70 transition-all sm:block group-hover:translate-x-0.5 group-hover:text-amber-300" />
        </div>
      </div>
    </button>
  );
}

/** Full page for one category, with a back button. */
function CategoryPage({
  title,
  hint,
  onBack,
  children,
}: {
  title: string;
  hint: string;
  onBack: () => void;
  children: ReactNode;
}) {
  return (
    <div className="animate-fade-up space-y-4 pt-1">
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
      {children}
    </div>
  );
}

type StudioEntry = { name: string; meta: string; game: GameType; art: ReactNode; badge?: string };

/** Every Studio game in lobby order. One list for the Studio page, the lobby row and search. */
function studioEntries(): StudioEntry[] {
  return [
    { name: 'Gilded Hourglass', meta: '6x5 scatter pays', game: 'originals_slot', art: <SlotArt /> },
    { name: 'Hourglass Vault', meta: 'Hold & Win', game: 'originals_vault', art: <VaultArt /> },
    { name: 'Hexforge', meta: '720 ways', game: 'originals_hexforge', art: <HexforgeArt /> },
    { name: 'Iron Verdict', meta: 'Megaways', game: 'originals_iron_megaways', art: <StudioPoster slotId="iron-megaways" /> },
    { name: 'Solar Hive', meta: 'Clusters', game: 'originals_solar_hive', art: <StudioPoster slotId="solar-hive" /> },
    { name: 'Vault Breaker', meta: 'Hold & Win', game: 'originals_vault_breaker', art: <StudioPoster slotId="vault-breaker" /> },
    { name: 'Forge Reactor', meta: '7x7 clusters', game: 'originals_forge_reactor', art: <StudioPoster slotId="forge-reactor" /> },
    { name: 'Neon Drum', meta: '3x3 arcade', game: 'originals_neon_drum', art: <StudioPoster slotId="neon-drum" /> },
    { name: 'Golden Keno', meta: 'Golden ball', game: 'originals_golden_keno', art: <StudioPoster slotId="golden-keno" /> },
    { name: 'Snakes & Ladders', meta: 'Roll to 100', game: 'originals_snakes_ladders', art: <StudioPoster slotId="snakes-ladders" /> },
    { name: 'Ludo Arena', meta: 'Live PvP', game: 'ludo', art: <StudioPoster slotId="ludo-arena" />, badge: 'LIVE' },
  ];
}

/** Names and ids only, for search outside this file. */
export function getStudioGameList(): Array<{ name: string; meta: string; game: GameType }> {
  return studioEntries().map(({ name, meta, game }) => ({ name, meta, game }));
}

/**
 * HourDrop Studio as its own page: a dedicated lobby with every Studio game as a small thumbnail.
 */
function StudioPage({
  onBack,
  isPaused,
  isAdmin,
  launch,
}: {
  onBack: () => void;
  isPaused: (g: GameType) => boolean;
  isAdmin: boolean;
  launch: (g: GameType) => void;
}) {
  const entries = studioEntries();
  return (
    <div className="animate-fade-up relative isolate space-y-4 overflow-hidden rounded-2xl border border-[var(--hd-line)] bg-[radial-gradient(circle_at_50%_0%,#1E284A_0%,#0B1020_72%)] p-3 pb-6 sm:p-5">
      <div className="studio-bg" aria-hidden="true">
        <span className="orb o1" />
        <span className="orb o2" />
        <span className="orb o3" />
        <span className="aurora" />
        <span className="gridfloor" />
        <span className="beam" />
        <span className="scan" />
        {Array.from({ length: 14 }, (_, i) => (
          <span key={i} className="spark" style={{ left: `${(i * 37 + 8) % 96}%`, animationDuration: `${7 + (i % 5) * 2.3}s`, animationDelay: `${-(i * 1.7) % 9}s` }} />
        ))}
      </div>
      <div className="relative z-10 flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to home"
          className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[var(--hd-line)] bg-night-900 text-stone-200 transition hover:border-amber-500/55 hover:text-amber-400"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="flex min-w-0 items-center gap-2">
          <Hourglass className="h-6 w-6 shrink-0 text-amber-400" strokeWidth={1.6} />
          <div className="min-w-0">
            <h1 className="truncate font-display text-lg font-bold leading-tight text-white sm:text-2xl">HourDrop Studio</h1>
            <p className="truncate text-[11px] text-stone-400 sm:text-xs">{entries.length} games built in-house</p>
          </div>
        </div>
      </div>
      <div className="relative z-10 grid grid-cols-4 gap-1.5 sm:grid-cols-6 sm:gap-2.5 lg:grid-cols-8">
        {entries.map((e) => {
          const paused = isPaused(e.game);
          return (
            <GameTile
              key={e.game}
              name={e.name}
              meta={paused ? 'Paused' : e.meta}
              badge={paused ? 'PAUSED' : e.badge}
              disabled={paused && !isAdmin}
              art={e.art}
              onClick={() => launch(e.game)}
            />
          );
        })}
      </div>
    </div>
  );
}

const LOBBY_TABS: Array<{ id: CategoryId | null; label: string; Icon: LucideIcon }> = [
  { id: null, label: 'Lobby', Icon: LayoutGrid },
  { id: 'original', label: 'HOURGINALS', Icon: Gamepad2 },
  { id: 'studio', label: 'Studio', Icon: Hourglass },
  { id: 'pvp', label: 'PvP', Icon: Swords },
];
/** Polygon Casinos' own sections, shown once the provider is set up. */
const PC_TABS: Array<{ id: CategoryId; label: string; Icon: LucideIcon }> = [
  { id: 'casino', label: 'SUPERGINALS', Icon: Dices },
  { id: 'sports', label: 'Sports', Icon: Trophy },
];


/** Lobby tabs with the game search beside them. */
function LobbyBar({
  open,
  query,
  onQuery,
  onOpen,
  extraTabs = [],
}: {
  open: CategoryId | null;
  query: string;
  onQuery: (q: string) => void;
  onOpen: (c: CategoryId | null) => void;
  extraTabs?: Array<{ id: CategoryId; label: string; Icon: LucideIcon }>;
}) {
  return (
    <div className="hd-lobbybar sticky top-[var(--hd-header-h,64px)] z-20 -mx-3 flex flex-col gap-2 px-3 py-2.5 sm:-mx-5 sm:px-5 lg:-mx-7 lg:flex-row lg:items-center lg:px-7">
      <div role="tablist" aria-label="Game lobby" className="hd-tabs flex min-w-0 gap-1 overflow-x-auto">
        {[...LOBBY_TABS, ...extraTabs].map(({ id, label, Icon }) => (
          <button
            key={label}
            type="button"
            role="tab"
            aria-selected={open === id && !query.trim()}
            onClick={() => onOpen(id)}
            className="hd-tab-pill"
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      <label className="hd-search lg:ml-auto lg:w-72">
        <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="sr-only">Search games</span>
        <input
          id="hd-game-search"
          type="search"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder="Search games"
          autoComplete="off"
        />
      </label>
    </div>
  );
}

/** One horizontal shelf of games with arrows and a View all link. */
function GameRow({ title, hint, onViewAll, children }: { title: string; hint?: string; onViewAll?: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const scroll = (dir: 1 | -1) => {
    const el = ref.current;
    if (el) el.scrollBy({ left: dir * Math.max(240, el.clientWidth * 0.8), behavior: 'smooth' });
  };
  return (
    <section className="animate-fade-up space-y-3" aria-label={title}>
      <div className="flex items-end justify-between gap-3 px-1">
        <div className="min-w-0">
          <h2 className="hd-section-title truncate">{title}</h2>
          {hint ? <p className="truncate text-xs text-stone-500 dark:text-mist-400">{hint}</p> : null}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {onViewAll ? (
            <button type="button" onClick={onViewAll} className="hd-ghost h-9 px-3 text-xs">
              View all
            </button>
          ) : null}
          <button type="button" onClick={() => scroll(-1)} className="hd-ghost hidden h-9 w-9 sm:inline-flex" aria-label={`Scroll ${title} left`}>
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => scroll(1)} className="hd-ghost hidden h-9 w-9 sm:inline-flex" aria-label={`Scroll ${title} right`}>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div ref={ref} className="hd-shelf flex gap-2.5 overflow-x-auto pb-1 sm:gap-3">
        {children}
      </div>
    </section>
  );
}

function RowItem({ wide, children }: { wide?: boolean; children: ReactNode }) {
  return <div className={`shrink-0 snap-start ${wide ? 'w-[11rem] sm:w-[13rem]' : 'w-[7.75rem] sm:w-[9.25rem] lg:w-[10rem]'}`}>{children}</div>;
}

export function HomeGameGrids({ user, siteSettings, rtpFor, onLaunchGame, category: open, onCategoryChange }: Props) {
  const isPaused = (id: GameType) => Boolean(siteSettings?.disabledGames?.includes(id));
  const grid = 'grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 lg:grid-cols-5 xl:grid-cols-6';

  // Each category is a real page: the phone's back button / gesture returns to the homepage.
  const openCategory = (c: CategoryId) => {
    try {
      window.history.pushState({ hgCat: c }, '');
    } catch {
      /* history unavailable: still switch the view */
    }
    window.scrollTo({ top: 0 });
    onCategoryChange(c);
  };
  const closeCategory = () => {
    if ((window.history.state as { hgCat?: string } | null)?.hgCat) window.history.back();
    else onCategoryChange(null);
  };
  useEffect(() => {
    const onPop = () => onCategoryChange(((window.history.state as { hgCat?: CategoryId } | null)?.hgCat ?? null) as CategoryId | null);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [onCategoryChange]);
  const launch = (g: GameType) => onLaunchGame(g);
  const pc = usePcStatus();
  const hdSports = useHdSportsStatus();
  const pcTabs = PC_TABS.filter((t) =>
    t.id === 'sports'
      ? Boolean(hdSports?.enabled || (pc?.configured && (user?.isAdmin || pc.sports)))
      : Boolean(pc?.configured && (user?.isAdmin || pc.casino))
  );

  // Favorites and recently played, for signed-in players only.
  const { favorites, recent, toggleFavorite } = useMyGames(user?.id, user?.balances?.USDT);
  const favFor = (g: GameType) => (user ? { on: favorites.includes(g), onToggle: () => void toggleFavorite(g) } : undefined);
  const players = useGamePlayers();
  const catalog = new Map<string, { name: string; meta: string; art: ReactNode; badge?: string; origId?: string }>();
  HOURGINALS_GAMES.forEach((g) => {
    if (g.appGame && !catalog.has(g.appGame)) catalog.set(g.appGame, { name: g.name, meta: g.tagline, art: null, origId: g.id });
  });
  for (const e of studioEntries()) if (!catalog.has(e.game)) catalog.set(e.game, { name: e.name, meta: e.meta, art: e.art, badge: e.badge });
  if (!catalog.has('poker')) catalog.set('poker', { name: 'PvP Poker', meta: "Hold'em · Tourneys", art: <PokerArt />, badge: 'PvP' });
  const personalRow = (ids: string[]) =>
    ids
      .filter((id) => catalog.has(id))
      .map((id) => {
        const c = catalog.get(id)!;
        const g = id as GameType;
        const paused = isPaused(g);
        return (
          <RowItem key={id}>
            <GameTile
              name={c.name}
              meta={paused ? 'Paused' : c.meta}
              badge={paused ? 'PAUSED' : c.badge}
              disabled={paused && !user?.isAdmin}
              art={c.origId ? <OriginalThumb id={c.origId} name={c.name} players={players[id]} badge={paused ? 'PAUSED' : undefined} /> : c.art}
              poster={Boolean(c.origId)}
              fav={favFor(g)}
              onClick={() => launch(g)}
            />
          </RowItem>
        );
      });
  const favoriteTiles = personalRow(favorites);
  const recentTiles = personalRow(recent);

  const liveOriginals = HOURGINALS_GAMES.filter((g) => g.appGame).length;
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const results: Array<{ key: string; name: string; meta: string; game: GameType; art: ReactNode; blocked: boolean; poster?: boolean }> = q
    ? [
        ...HOURGINALS_GAMES.filter((g) => g.appGame && `${g.name} ${g.category}`.toLowerCase().includes(q)).map((g) => {
          const blocked = isPaused(g.appGame as GameType);
          return {
            key: g.id,
            name: g.name,
            meta: g.tagline,
            game: g.appGame as GameType,
            blocked,
            poster: true,
            art: <OriginalThumb id={g.id} name={g.name} players={players[g.appGame as string]} badge={blocked ? 'PAUSED' : undefined} />,
          };
        }),
        ...studioEntries()
          .filter((e) => `${e.name} ${e.meta} studio slot`.toLowerCase().includes(q))
          .map((e) => ({ key: e.game, name: e.name, meta: e.meta, game: e.game, blocked: isPaused(e.game), art: e.art })),
        ...[
          { key: 'poker', name: 'PvP Poker', meta: "Hold'em · Tourneys", game: 'poker' as GameType, art: <PokerArt /> },
          { key: 'ludo-pvp', name: 'PvP Ludo', meta: '2P · 3P · 4P', game: 'ludo' as GameType, art: <LudoArt /> },
        ]
          .filter((e) => `${e.name} pvp`.toLowerCase().includes(q))
          .map((e) => ({ ...e, blocked: isPaused(e.game) })),
      ]
    : [];
  // A search typed in the header search box arrives here.
  useEffect(() => {
    const onSearch = (e: Event) => setQuery(String((e as CustomEvent<string>).detail ?? ''));
    window.addEventListener('hourdrop:search-games', onSearch);
    return () => window.removeEventListener('hourdrop:search-games', onSearch);
  }, []);

  return (
    <>
      {/* The Sportsbook opens on its own, with no game tabs or search above it */}
      {open !== 'sports' && <LobbyBar
        open={open}
        query={query}
        onQuery={setQuery}
        extraTabs={pcTabs}
        onOpen={(c) => {
          setQuery('');
          if (c === open) return;
          if (c === null) closeCategory();
          else if (open === null) openCategory(c);
          else {
            // Moving between tabs keeps one history entry, so Back always returns to the lobby.
            try {
              window.history.replaceState({ hgCat: c }, '');
            } catch {
              /* history unavailable */
            }
            window.scrollTo({ top: 0 });
            onCategoryChange(c);
          }
        }}
      />}

      {query.trim() ? (
        <section aria-label="Search results" className="animate-fade-up space-y-3">
          <h2 className="hd-section-title px-1">
            {results.length ? `${results.length} ${results.length === 1 ? 'game' : 'games'} for “${query.trim()}”` : `No games match “${query.trim()}”`}
          </h2>
          {results.length ? (
            <div className={grid}>
              {results.map((r) => (
                <GameTile
                  key={r.key}
                  name={r.name}
                  meta={r.blocked && !user?.isAdmin ? 'Paused' : r.meta}
                  disabled={r.blocked && !user?.isAdmin}
                  art={r.art}
                  poster={r.poster}
                  fav={favFor(r.game)}
                  onClick={() => launch(r.game)}
                />
              ))}
            </div>
          ) : (
            <p className="px-1 text-sm text-stone-500 dark:text-mist-400">Try a shorter name, like “dice” or “vault”.</p>
          )}
        </section>
      ) : null}

      {!query.trim() && open === null && (
        <div className="space-y-8">
          {favoriteTiles.length ? (
            <GameRow title="Favorites" hint="Tap the heart on any game to keep it here">
              {favoriteTiles}
            </GameRow>
          ) : null}
          {recentTiles.length ? (
            <GameRow title="Recently played" hint="Pick up where you left off">
              {recentTiles}
            </GameRow>
          ) : null}
          <GameRow title="HOURGINALS" hint={`${liveOriginals} provably fair originals`} onViewAll={() => openCategory('original')}>
            {HOURGINALS_GAMES.filter((g) => g.appGame).map((g) => {
              const paused = isPaused(g.appGame as GameType);
              return (
                <RowItem key={g.id}>
                  <GameTile
                    name={g.name}
                    meta={paused ? 'Paused' : `${rtpFor(g.appGame as GameType)}`}
                    disabled={paused && !user?.isAdmin}
                    fav={favFor(g.appGame as GameType)}
                    onClick={() => launch(g.appGame as GameType)}
                    poster
                    art={<OriginalThumb id={g.id} name={g.name} players={players[g.appGame as string]} badge={paused ? 'PAUSED' : undefined} />}
                  />
                </RowItem>
              );
            })}
          </GameRow>

          <GameRow title="HourDrop Studio" hint="Slots built in-house" onViewAll={() => openCategory('studio')}>
            {studioEntries().map((e) => {
              const paused = isPaused(e.game);
              return (
                <RowItem key={e.game}>
                  <GameTile
                    name={e.name}
                    meta={paused ? 'Paused' : e.meta}
                    badge={paused ? 'PAUSED' : e.badge}
                    disabled={paused && !user?.isAdmin}
                    art={e.art}
                    fav={favFor(e.game)}
                    onClick={() => launch(e.game)}
                  />
                </RowItem>
              );
            })}
          </GameRow>

          <PcHomeShelf user={user} status={pc} onOpenCasino={() => openCategory('casino')} />

          <GameRow title="PvP" hint="Play real people for real USDT" onViewAll={() => openCategory('pvp')}>
            <RowItem>
              <GameTile name="PvP Poker" meta="Hold'em · All-in or Fold · Tourneys" badge="PvP" art={<PokerArt />} fav={favFor('poker')} onClick={() => launch('poker')} />
            </RowItem>
            <RowItem>
              <GameTile name="PvP Ludo" meta="2P · 3P · 4P · vs players or bots" badge="PvP" art={<LudoArt />} fav={favFor('ludo')} onClick={() => launch('ludo')} />
            </RowItem>
          </GameRow>
        </div>
      )}

      {!query.trim() && open === 'original' && (
        <CategoryPage title="HOURGINALS" hint="Provably fair originals made for HourDrop" onBack={closeCategory}>
          <div className={grid}>
            {HOURGINALS_GAMES.map((g) => {
              const live = g.appGame !== null;
              const paused = live && isPaused(g.appGame as GameType);
              const blocked = !live || (paused && !user?.isAdmin);
              return (
                <GameTile
                  key={g.id}
                  name={g.name}
                  meta={!live ? 'Coming soon' : paused ? 'Paused' : g.tagline}
                  badge={live ? undefined : 'SOON'}
                  disabled={blocked}
                  fav={live ? favFor(g.appGame as GameType) : undefined}
                  onClick={live ? () => launch(g.appGame as GameType) : undefined}
                  poster
                  art={
                    <OriginalThumb
                      id={g.id}
                      name={g.name}
                      players={live ? players[g.appGame as string] : undefined}
                      badge={!live ? 'SOON' : paused ? 'PAUSED' : undefined}
                      soon={!live}
                    />
                  }
                />
              );
            })}
          </div>
        </CategoryPage>
      )}

      {!query.trim() && open === 'loan' && (
        <CategoryPage title="Loan" hint="Borrow up to $500 with the DEGEN badge" onBack={closeCategory}>
          {user && !user.isAdmin ? (
            <LoanPanel user={user} />
          ) : (
            <div className="rounded-xl border border-stone-200 bg-white p-5 text-sm text-stone-600 dark:border-[var(--hd-line)] dark:bg-night-900 dark:text-mist-300">
              {user ? 'Admin accounts cannot take loans. Approve requests in Admin > Loans.' : 'Sign in to see loans. You need the DEGEN badge to take one. Contact admin to get it.'}
            </div>
          )}
        </CategoryPage>
      )}

      {!query.trim() && open === 'pvp' && (
        <CategoryPage title="PvP" hint="Play real people for real USDT" onBack={closeCategory}>
          <div className={grid}>
            <GameTile
              name="PvP Poker"
              meta="Hold'em · All-in or Fold · Tourneys"
              badge="PvP"
              art={<PokerArt />}
              onClick={() => launch('poker')}
            />
            <GameTile
              name="PvP Ludo"
              meta="2P · 3P · 4P · vs players or bots"
              badge="PvP"
              art={<LudoArt />}
              onClick={() => launch('ludo')}
            />
          </div>
        </CategoryPage>
      )}

      {!query.trim() && open === 'casino' && <PcCasinoPage user={user} onBack={closeCategory} />}

      {!query.trim() && open === 'sports' && <SportsPage user={user} onBack={closeCategory} />}

      {!query.trim() && open === 'studio' && (
        <StudioPage
          onBack={closeCategory}
          isPaused={isPaused}
          isAdmin={Boolean(user?.isAdmin)}
          launch={launch}
        />
      )}
    </>
  );
}
