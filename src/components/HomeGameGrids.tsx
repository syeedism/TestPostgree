import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { SlotPosterArt } from './games/studio/SlotPosterArt';
import type { GameId } from '../games/studio/types';
import type { LucideIcon } from 'lucide-react';
import { ArrowLeft, ArrowRight, Gamepad2, Hourglass, Lock } from 'lucide-react';
import { SlotDefs, SlotSymbolIcon } from './games/originals/kit/SlotSymbols';
import { HOURGINALS_GAMES, type HourginalsCategory } from '../data/hourginals';
import type { ClientUser, GameType, SiteSettings } from '../types';

export type CategoryId = 'original' | 'pvp' | 'studio';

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

const CATEGORY_HUE: Record<HourginalsCategory, [string, string]> = {
  originals: ['#E5A93C', '#7a3f12'],
  arcade: ['#E55B4D', '#4a1511'],
  instant: ['#2EC486', '#0d3a2a'],
  cards: ['#8A7CFF', '#1f1a4d'],
  table: ['#D98BE0', '#40163f'],
};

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
    background: `linear-gradient(145deg, ${b}, #11100E 80%)`,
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
}: {
  name: string;
  meta: string;
  badge?: string;
  art: ReactNode;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`hg-card group relative block w-full overflow-hidden rounded-xl border border-stone-200 bg-white text-left sm:rounded-2xl dark:border-amber-500/[0.14] dark:bg-[#1A1815] ${
        disabled ? 'cursor-not-allowed' : 'cursor-pointer hover:border-amber-500/55'
      }`}
    >
      {art}
      {badge ? (
        <span className="absolute right-1.5 top-1.5 rounded-full bg-black/70 px-1.5 py-0.5 font-mono text-[8px] font-bold text-amber-300 sm:right-2 sm:top-2 sm:px-2 sm:text-[10px]">
          {badge}
        </span>
      ) : null}
      <div className="flex items-center justify-between gap-1.5 px-2 py-2 sm:gap-2 sm:px-3 sm:py-2.5">
        <div className="min-w-0">
          <div className="truncate font-display text-[11px] font-bold leading-tight text-stone-950 sm:text-sm dark:text-white">{name}</div>
          <div className="truncate text-[9px] text-stone-500 sm:text-[11px] dark:text-stone-400">{meta}</div>
        </div>
        {disabled ? (
          <Lock className="hidden h-3.5 w-3.5 shrink-0 text-stone-400 sm:block" />
        ) : (
          <ArrowRight className="hidden h-3.5 w-3.5 shrink-0 text-stone-400 transition-all sm:block group-hover:translate-x-0.5 group-hover:text-amber-500" />
        )}
      </div>
    </button>
  );
}

function PokerArt() {
  return (
    <ArtFrame a="#2EC486" b="#0d3a2a">
      <span className="hg-fan f1" style={{ color: '#E55B4D' }}>A♥</span>
      <span className="hg-fan f2" style={{ color: '#11100E' }}>K♠</span>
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

function IconArt({
  Icon,
  hue,
  delay,
  image,
  soon,
}: {
  Icon: LucideIcon;
  hue: [string, string];
  delay: number;
  image?: string;
  soon?: boolean;
}) {
  return (
    <ArtFrame a={hue[0]} b={hue[1]} delay={delay} soon={soon}>
      {image ? <img src={image} alt="" loading="lazy" /> : null}
      <div className="hg-icon">
        <Icon strokeWidth={1.6} />
      </div>
      <Sparks />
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
    <div className="relative aspect-[4/5] w-full overflow-hidden bg-[#11100E]">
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
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      className="hg-card group relative block w-full cursor-pointer overflow-hidden rounded-xl border border-stone-200 bg-white text-left hover:border-amber-500/55 sm:rounded-2xl dark:border-amber-500/[0.14] dark:bg-[#1A1815]"
    >
      <ArtFrame a={a} b={b} ratio="aspect-[4/5] sm:aspect-[5/4]">
        {children}
      </ArtFrame>
      <div className="flex items-center justify-between gap-1.5 px-2 py-2 sm:px-4 sm:py-3">
        <div className="min-w-0">
          <div className="truncate font-display text-[12px] font-extrabold leading-tight text-stone-950 sm:text-lg dark:text-white">
            {title}
          </div>
          <div className="truncate text-[9px] text-stone-500 sm:text-xs dark:text-stone-400">{meta}</div>
        </div>
        <ArrowRight className="hidden h-4 w-4 shrink-0 text-stone-400 transition-all sm:block group-hover:translate-x-0.5 group-hover:text-amber-500" />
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
          className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700 transition hover:border-amber-500/55 hover:text-amber-600 dark:border-amber-500/[0.18] dark:bg-[#1A1815] dark:text-stone-200"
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

  const liveOriginals = HOURGINALS_GAMES.filter((g) => g.appGame).length;
  const coverImage = HOURGINALS_GAMES.find((g) => g.image)?.image;

  return (
    <>
      {open === null && (
    <div className="pt-1 animate-fade-up">
      {/* Homepage: only the three categories, in one row */}
      <div className="mx-auto grid max-w-4xl grid-cols-3 gap-2 sm:gap-4">
        <CategoryCard
          title="HOURGINALS"
          meta={`${liveOriginals} originals`}
          a="#E5A93C"
          b="#4d2f08"
          onClick={() => openCategory('original')}
        >
          {coverImage ? <img src={coverImage} alt="" loading="lazy" /> : null}
          <div className="hg-icon">
            <Gamepad2 strokeWidth={1.6} />
          </div>
          <Sparks />
        </CategoryCard>
        <CategoryCard title="PvP" meta="Poker · Ludo" a="#2EC486" b="#0d3a2a" onClick={() => openCategory('pvp')}>
          <span className="hg-fan f1" style={{ color: '#E55B4D' }}>A♥</span>
          <span className="hg-fan f2" style={{ color: '#11100E' }}>K♠</span>
          <span className="hg-fan f3" style={{ color: '#E55B4D' }}>Q♦</span>
          <Sparks n={3} />
        </CategoryCard>
        <CategoryCard title="HourDrop Studio" meta="Slots · Gilded Hourglass" a="#D6283C" b="#3a0c16" onClick={() => openCategory('studio')}>
          <div className="hg-icon">
            <Hourglass strokeWidth={1.6} />
          </div>
          <Sparks n={3} />
        </CategoryCard>
      </div>
    </div>
      )}

      {open === 'original' && (
        <CategoryPage title="HOURGINALS" hint="Provably fair originals made for HourDrop" onBack={closeCategory}>
          <div className={grid}>
            {HOURGINALS_GAMES.map((g, i) => {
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
                  onClick={live ? () => launch(g.appGame as GameType) : undefined}
                  art={
                    <IconArt
                      Icon={g.icon}
                      hue={CATEGORY_HUE[g.category]}
                      delay={(i % 7) * 0.35}
                      image={g.image}
                      soon={!live}
                    />
                  }
                />
              );
            })}
          </div>
        </CategoryPage>
      )}

      {open === 'pvp' && (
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

      {open === 'studio' && (
        <CategoryPage title="HourDrop Studio" hint="Original slots built in-house" onBack={closeCategory}>
          <div className={grid}>
            <GameTile
              name="Gilded Hourglass"
              meta="6x5 scatter pays · Tumbles · Free spins"
              badge={isPaused('originals_slot') ? 'PAUSED' : 'NEW'}
              disabled={isPaused('originals_slot') && !user?.isAdmin}
              art={<SlotArt />}
              onClick={() => launch('originals_slot')}
            />
            <GameTile
              name="Hourglass Vault"
              meta="Hold & Win · 4 jackpots · up to 3000x"
              badge={isPaused('originals_vault') ? 'PAUSED' : 'NEW'}
              disabled={isPaused('originals_vault') && !user?.isAdmin}
              art={<VaultArt />}
              onClick={() => launch('originals_vault')}
            />
            <GameTile
              name="Hexforge"
              meta="720 ways · Rotating rings · up to 5000x"
              badge={isPaused('originals_hexforge') ? 'PAUSED' : 'NEW'}
              disabled={isPaused('originals_hexforge') && !user?.isAdmin}
              art={<HexforgeArt />}
              onClick={() => launch('originals_hexforge')}
            />
            <GameTile
              name="Iron Verdict"
              meta="Megaways tribunal · 117,649 ways · up to 20,000x"
              badge={isPaused('originals_iron_megaways') ? 'PAUSED' : 'NEW'}
              disabled={isPaused('originals_iron_megaways') && !user?.isAdmin}
              art={<StudioPoster slotId="iron-megaways" />}
              onClick={() => launch('originals_iron_megaways')}
            />
            <GameTile
              name="Solar Hive"
              meta="Honeycomb clusters · hex bursts · up to 15,000x"
              badge={isPaused('originals_solar_hive') ? 'PAUSED' : 'NEW'}
              disabled={isPaused('originals_solar_hive') && !user?.isAdmin}
              art={<StudioPoster slotId="solar-hive" />}
              onClick={() => launch('originals_solar_hive')}
            />
            <GameTile
              name="Vault Breaker"
              meta="Hold & Win · 4 jackpots · up to 5,000x"
              badge={isPaused('originals_vault_breaker') ? 'PAUSED' : 'NEW'}
              disabled={isPaused('originals_vault_breaker') && !user?.isAdmin}
              art={<StudioPoster slotId="vault-breaker" />}
              onClick={() => launch('originals_vault_breaker')}
            />
            <GameTile
              name="Forge Reactor"
              meta="7x7 clusters · 4-stage charge meter · up to 12,000x"
              badge={isPaused('originals_forge_reactor') ? 'PAUSED' : 'NEW'}
              disabled={isPaused('originals_forge_reactor') && !user?.isAdmin}
              art={<StudioPoster slotId="forge-reactor" />}
              onClick={() => launch('originals_forge_reactor')}
            />
            <GameTile
              name="Neon Drum"
              meta="3x3 arcade · multiplier drum x1-x100 · up to 10,000x"
              badge={isPaused('originals_neon_drum') ? 'PAUSED' : 'NEW'}
              disabled={isPaused('originals_neon_drum') && !user?.isAdmin}
              art={<StudioPoster slotId="neon-drum" />}
              onClick={() => launch('originals_neon_drum')}
            />
            <GameTile
              name="Golden Keno"
              meta="20-70 tiles · Golden ball · up to 25,000x"
              badge={isPaused('originals_golden_keno') ? 'PAUSED' : 'NEW'}
              disabled={isPaused('originals_golden_keno') && !user?.isAdmin}
              art={<StudioPoster slotId="golden-keno" />}
              onClick={() => launch('originals_golden_keno')}
            />
            <GameTile
              name="Snakes & Ladders"
              meta="Roll to 100 · Shields · Cash out any time"
              badge={isPaused('originals_snakes_ladders') ? 'PAUSED' : 'NEW'}
              disabled={isPaused('originals_snakes_ladders') && !user?.isAdmin}
              art={<StudioPoster slotId="snakes-ladders" />}
              onClick={() => launch('originals_snakes_ladders')}
            />
            <GameTile
              name="Ludo Arena"
              meta="Live PvP · 2-4 players · Real stakes"
              badge="LIVE"
              disabled={isPaused('ludo') && !user?.isAdmin}
              art={<StudioPoster slotId="ludo-arena" />}
              onClick={() => launch('ludo')}
            />
            <GameTile
              name="More from the Studio"
              meta="New titles on the way"
              badge="SOON"
              disabled
              art={
                <ArtFrame a="#E5A93C" b="#4d2f08" delay={0.3} soon>
                  <div className="hg-icon">
                    <Hourglass strokeWidth={1.6} />
                  </div>
                  <Sparks n={3} />
                </ArtFrame>
              }
            />
          </div>
        </CategoryPage>
      )}
    </>
  );
}
