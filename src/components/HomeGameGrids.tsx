import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Activity, ArrowRight, Dribbble, Gamepad2, Goal, Lock, Medal, Swords, Trophy } from 'lucide-react';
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
  children,
}: {
  a: string;
  b: string;
  delay?: number;
  soon?: boolean;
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
    <div ref={ref} className={`hg-tile aspect-[4/5] w-full ${soon ? 'hg-soon' : ''}`} style={style}>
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

export function HomeGameGrids({ user, siteSettings, rtpFor, onLaunchGame }: Props) {
  const isPaused = (id: GameType) => Boolean(siteSettings?.disabledGames?.includes(id));
  const grid = 'grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 lg:grid-cols-5 xl:grid-cols-6';

  return (
    <div className="space-y-8 pt-1 animate-fade-up">
      <section aria-labelledby="home-hourginals" className="hg-section">
        <span id="home-hourginals" className="sr-only">HOURGINALS</span>
        <Header
          title="HOURGINALS"
          hint="Provably fair originals made for HourDrop"
          badge={
            <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
              {HOURGINALS_GAMES.filter((g) => g.appGame).length} live
            </span>
          }
        />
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
                onClick={live ? () => onLaunchGame(g.appGame as GameType) : undefined}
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
      </section>

      <section aria-labelledby="home-pvp" className="hg-section">
        <span id="home-pvp" className="sr-only">PvP</span>
        <Header
          title="PvP"
          hint="Play real people for real USDT"
          badge={
            <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
              Live
            </span>
          }
        />
        <div className="grid grid-cols-3 gap-2 sm:max-w-xl sm:gap-3">
          <GameTile
            name="PvP Poker"
            meta="Hold'em · All-in or Fold · Tourneys"
            badge="PvP"
            art={<PokerArt />}
            onClick={() => onLaunchGame('poker')}
          />
          <GameTile
            name="PvP Ludo"
            meta="2P · 3P · 4P · vs players or bots"
            badge="PvP"
            art={<LudoArt />}
            onClick={() => onLaunchGame('ludo')}
          />
        </div>
      </section>

      <section aria-labelledby="home-sports" className="hg-section">
        <span id="home-sports" className="sr-only">Sports</span>
        <Header
          title="Sports"
          hint="Sportsbook is on its way"
          badge={
            <span className="rounded-full bg-amber-500/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-amber-600 dark:text-amber-400">
              Coming soon
            </span>
          }
        />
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
      </section>
    </div>
  );
}
