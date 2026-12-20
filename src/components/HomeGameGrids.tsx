import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Activity, ArrowRight, Dribbble, Gamepad2, Goal, Lock, Medal, Swords, Trophy, X } from 'lucide-react';
import { HOURGINALS_GAMES, type HourginalsCategory } from '../data/hourginals';
import type { ClientUser, GameType, SiteSettings } from '../types';

interface Props {
  user: ClientUser | null;
  siteSettings?: SiteSettings;
  /** e.g. "98.0% RTP" for a game id */
  rtpFor: (id: GameType) => string;
  onLaunchGame: (g: GameType) => void;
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

const SPORTS: { name: string; meta: string; icon: LucideIcon; hue: [string, string] }[] = [
  { name: 'Football', meta: 'Pre-match & live', icon: Goal, hue: ['#2EC486', '#0d3a2a'] },
  { name: 'Cricket', meta: 'T20 · ODI · Test', icon: Medal, hue: ['#E5A93C', '#4d2f08'] },
  { name: 'Basketball', meta: 'NBA & leagues', icon: Dribbble, hue: ['#ff8a3d', '#4d1d08'] },
  { name: 'Esports', meta: 'CS2 · Dota · LoL', icon: Gamepad2, hue: ['#8A7CFF', '#1f1a4d'] },
  { name: 'Tennis', meta: 'Grand Slams', icon: Trophy, hue: ['#c9e265', '#34400d'] },
  { name: 'Live Betting', meta: 'In-play markets', icon: Activity, hue: ['#E55B4D', '#4a1511'] },
  { name: 'Fighting', meta: 'MMA · Boxing', icon: Swords, hue: ['#D98BE0', '#40163f'] },
];

type CategoryId = 'original' | 'pvp' | 'sports';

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

/** The "different window" a category opens in: bottom sheet on phones, centred window on larger screens. */
function CategoryWindow({
  title,
  hint,
  onClose,
  children,
}: {
  title: string;
  hint: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[105] flex items-end justify-center bg-black/70 sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="txp-in flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-amber-500/30 bg-[#1A1815] text-[#F4F0E8] shadow-2xl sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 px-4 py-3.5 sm:px-5">
          <div>
            <h2 className="font-display text-lg font-extrabold sm:text-xl">{title}</h2>
            <p className="text-[11px] text-stone-400 sm:text-xs">{hint}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="cursor-pointer rounded-lg p-1.5 text-stone-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-3 py-4 sm:px-5">{children}</div>
      </div>
    </div>
  );
}

export function HomeGameGrids({ user, siteSettings, rtpFor, onLaunchGame }: Props) {
  const [open, setOpen] = useState<CategoryId | null>(null);
  const isPaused = (id: GameType) => Boolean(siteSettings?.disabledGames?.includes(id));
  const grid = 'grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3';
  const close = () => setOpen(null);
  const launch = (g: GameType) => {
    setOpen(null);
    onLaunchGame(g);
  };

  const liveOriginals = HOURGINALS_GAMES.filter((g) => g.appGame).length;
  const coverImage = HOURGINALS_GAMES.find((g) => g.image)?.image;

  return (
    <div className="pt-1 animate-fade-up">
      {/* Homepage: only the three categories, in one row */}
      <div className="mx-auto grid max-w-4xl grid-cols-3 gap-2 sm:gap-4">
        <CategoryCard
          title="HOURGINALS"
          meta={`${liveOriginals} originals`}
          a="#E5A93C"
          b="#4d2f08"
          onClick={() => setOpen('original')}
        >
          {coverImage ? <img src={coverImage} alt="" loading="lazy" /> : null}
          <div className="hg-icon">
            <Gamepad2 strokeWidth={1.6} />
          </div>
          <Sparks />
        </CategoryCard>
        <CategoryCard title="PvP" meta="Poker · Ludo" a="#2EC486" b="#0d3a2a" onClick={() => setOpen('pvp')}>
          <span className="hg-fan f1" style={{ color: '#E55B4D' }}>A♥</span>
          <span className="hg-fan f2" style={{ color: '#11100E' }}>K♠</span>
          <span className="hg-fan f3" style={{ color: '#E55B4D' }}>Q♦</span>
          <Sparks n={3} />
        </CategoryCard>
        <CategoryCard title="Sports" meta="Coming soon" a="#5aa9ff" b="#10284d" onClick={() => setOpen('sports')}>
          <span className="hg-shadow" />
          <span className="hg-ball" />
          <Sparks n={3} />
        </CategoryCard>
      </div>

      {open === 'original' && (
        <CategoryWindow title="HOURGINALS" hint="Provably fair originals made for HourDrop" onClose={close}>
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
                  badge={live ? rtpFor(g.appGame as GameType) : 'SOON'}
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
        </CategoryWindow>
      )}

      {open === 'pvp' && (
        <CategoryWindow title="PvP" hint="Play real people for real USDT" onClose={close}>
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
        </CategoryWindow>
      )}

      {open === 'sports' && (
        <CategoryWindow title="Sports" hint="Sportsbook is on its way" onClose={close}>
          <div className={grid}>
            {SPORTS.map((s, i) => (
              <GameTile
                key={s.name}
                name={s.name}
                meta={s.meta}
                badge="SOON"
                disabled
                art={
                  <ArtFrame a={s.hue[0]} b={s.hue[1]} delay={i * 0.3} soon>
                    <div className="hg-icon">
                      <s.icon strokeWidth={1.6} />
                    </div>
                    <Sparks n={3} />
                  </ArtFrame>
                }
              />
            ))}
          </div>
        </CategoryWindow>
      )}
    </div>
  );
}
