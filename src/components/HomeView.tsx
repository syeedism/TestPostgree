import type { LucideIcon } from 'lucide-react';
import { HOURGINALS_GAMES } from '../data/hourginals';
import { useEffect, useState } from 'react';
import { ALL_KIT_EDGES } from '../lib/originalsSingleShot';
import { isPromoExternalTarget, sanitizePromoAnimation } from '../lib/promoLinks';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudRain,
  Crown,
  Dices,
  ExternalLink,
  Folder,
  FolderOpen,
  Gamepad2,
  Gem,
  Grid3X3,
  Coins,
  Crosshair,
  Hourglass,
  Megaphone,
  Palette,
  Rocket,
  ShieldCheck,
  SlidersHorizontal,
  Spade,
  Sun,
  Swords,
  TrendingUp,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import originalZoneImg from '../assets/images/zone_original_casino_1797153402804.jpg';
import skillZoneImg from '../assets/images/zone_skill_arena_1797153401800.jpg';
import { LiveBetsTable } from './LiveBetsTable';
import sportsZoneImg from '../assets/images/zone_sports_book_1797153403125.jpg';
import type {
  BetRecord,
  ChatMessage,
  ClientUser,
  CoinDropRecord,
  GameType,
  PromoBannerConfig,
  RainConfig,
  RainRound,
  SiteSettings,
  TriviaDropRecord,
  WagerRaceRecord,
} from '../types';
import type { AppSectionId } from './AppSidebar';
import { HomeProfileCard } from './HomeProfileCard';
import { PlayerTimerCard } from './PlayerTimerCard';
import { UpcomingTournaments, openTournament } from './UpcomingTournaments';
import { setStudioOpen } from '../lib/studioOpen';
import { HomeGameGrids, type CategoryId } from './HomeGameGrids';
import { PartnerGames } from './PartnerGames';
import { VipTransferBanner } from './VipTransferBanner';

interface HomeViewProps {
  user: ClientUser | null;
  siteSettings?: SiteSettings;
  promoBanners: PromoBannerConfig[];
  chatMessages: ChatMessage[];
  pinnedChatMessage: ChatMessage | null;
  coinDrops: CoinDropRecord[];
  triviaDrops: TriviaDropRecord[];
  rainConfig: RainConfig;
  currentRainRound: RainRound | null;
  nextRainAt: number;
  currentWagerRainRound: RainRound | null;
  nextWagerRainAt: number;
  wagerRaces: WagerRaceRecord[];
  recentBets?: BetRecord[];
  onNavigateSection: (s: AppSectionId) => void;
  onLaunchGame: (g: GameType) => void;
  onOpenChat: () => void;
  onRequireAuth: () => void;
}

type HomeFolderId = 'original' | 'skill' | 'sports';

const ORIGINAL_CASINO_GAMES: {
  id: GameType;
  name: string;
  tagline: string;
  icon: LucideIcon;
  iconBg: string;
}[] = HOURGINALS_GAMES.flatMap((g) =>
  g.appGame
    ? [
        {
          id: g.appGame,
          name: g.name,
          tagline: g.tagline,
          icon: g.icon,
          iconBg: 'bg-[#E5A93C]/15 text-[#F4C364] border border-[#E5A93C]/25',
        },
      ]
    : []
);

const DEFAULT_HOME_HOUSE_EDGES: Record<GameType, number> = {
  ludo: 2,
  poker: 0,
  originals_dice: 1,
  ...ALL_KIT_EDGES,
};

const SKILL_ZONE_GAMES: {
  id: GameType;
  name: string;
  tagline: string;
  meta: string;
  icon: typeof Dices;
  iconBg: string;
}[] = [
  {
    id: 'ludo',
    name: 'PvP Ludo',
    tagline:
      'Real-time 2P, 3P & 4P multiplayer lobbies using your USDT balance, or instant matches vs smart bots.',
    meta: '2P · 3P · 4P · PvP & Bots',
    icon: Dices,
    iconBg: 'bg-gradient-to-br from-cyan-400 via-sky-500 to-amber-400 text-stone-950 shadow-xs',
  },
  {
    id: 'poker',
    name: 'PvP Poker',
    tagline: "P2P Texas Hold'em cash tables, All-In or Fold, Buy-In Tournaments & passcode freerolls.",
    meta: "Hold'em · AoF · Tourneys",
    icon: Spade,
    iconBg: 'bg-gradient-to-br from-emerald-400 via-teal-500 to-amber-400 text-stone-950 shadow-xs',
  },
];

function CasinoHologramSvg({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 160 120"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Holographic projection base ellipse */}
      <ellipse
        cx="80"
        cy="104"
        rx="54"
        ry="9"
        stroke="url(#casHoloGrad)"
        strokeWidth="1.2"
        strokeDasharray="4 3"
        opacity="0.7"
      />
      {/* Projection beam lines */}
      <path
        d="M36 102 L58 34 M124 102 L102 34 M80 108 L80 22"
        stroke="url(#casHoloGrad)"
        strokeWidth="0.9"
        opacity="0.35"
      />
      {/* Isometric Playing Card + Diamond Core */}
      <rect
        x="52"
        y="22"
        width="38"
        height="52"
        rx="6"
        transform="rotate(-12 71 48)"
        stroke="url(#casHoloGrad)"
        strokeWidth="1.6"
        fill="rgba(250, 204, 21, 0.08)"
      />
      <rect
        x="70"
        y="26"
        width="38"
        height="52"
        rx="6"
        transform="rotate(10 89 52)"
        stroke="url(#casHoloGrad)"
        strokeWidth="1.6"
        fill="rgba(249, 115, 22, 0.09)"
      />
      {/* Center Hourglass Diamond Emblem */}
      <path
        d="M80 34 L94 52 L80 70 L66 52 Z"
        stroke="#FACC15"
        strokeWidth="1.8"
        fill="rgba(250, 204, 21, 0.16)"
      />
      <circle cx="80" cy="52" r="3.5" fill="#FACC15" />
      {/* Orbiting Dice pips */}
      <circle cx="42" cy="48" r="2.2" fill="#F08A3C" opacity="0.85" />
      <circle cx="118" cy="44" r="2.2" fill="#E55B4D" opacity="0.85" />
      <circle cx="112" cy="82" r="1.8" fill="#FACC15" opacity="0.75" />
      <defs>
        <linearGradient id="casHoloGrad" x1="26" y1="20" x2="134" y2="104" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FACC15" />
          <stop offset="55%" stopColor="#F08A3C" />
          <stop offset="100%" stopColor="#E55B4D" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function SkillHologramSvg({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 160 120"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Projection base ring */}
      <ellipse
        cx="80"
        cy="104"
        rx="54"
        ry="9"
        stroke="url(#skillHoloGrad)"
        strokeWidth="1.2"
        strokeDasharray="4 3"
        opacity="0.7"
      />
      {/* Precision Tactical Rings */}
      <circle
        cx="80"
        cy="54"
        r="34"
        stroke="url(#skillHoloGrad)"
        strokeWidth="1.3"
        strokeDasharray="6 4"
        opacity="0.75"
      />
      <circle
        cx="80"
        cy="54"
        r="22"
        stroke="#22D3EE"
        strokeWidth="1.2"
        opacity="0.65"
      />
      {/* Hexagon Arena Frame */}
      <polygon
        points="80,24 106,39 106,69 80,84 54,69 54,39"
        stroke="url(#skillHoloGrad)"
        strokeWidth="1.6"
        fill="rgba(34, 211, 238, 0.08)"
      />
      {/* Crossed Duel Vectors */}
      <path
        d="M62 72 L98 36 M98 72 L62 36"
        stroke="#E5A93C"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="80" cy="54" r="4.5" fill="#22D3EE" />
      <path
        d="M42 54 H50 M110 54 H118 M80 16 V24 M80 84 V92"
        stroke="#E5A93C"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.8"
      />
      <defs>
        <linearGradient id="skillHoloGrad" x1="34" y1="22" x2="126" y2="96" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E5A93C" />
          <stop offset="55%" stopColor="#22D3EE" />
          <stop offset="100%" stopColor="#FACC15" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function SportsHologramSvg({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 160 120"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Stadium turf & projection base */}
      <ellipse
        cx="80"
        cy="104"
        rx="56"
        ry="9"
        stroke="url(#sportHoloGrad)"
        strokeWidth="1.2"
        strokeDasharray="4 3"
        opacity="0.7"
      />
      {/* Stadium Kinetic Arcs */}
      <path
        d="M32 76 C44 38, 116 38, 128 76"
        stroke="url(#sportHoloGrad)"
        strokeWidth="1.4"
        strokeDasharray="5 3"
        opacity="0.7"
      />
      <path
        d="M44 82 C54 52, 106 52, 116 82"
        stroke="#F08A3C"
        strokeWidth="1.2"
        opacity="0.55"
      />
      {/* Championship Cup Hologram */}
      <path
        d="M64 30 H96 V48 C96 58, 89 65, 80 65 C71 65, 64 58, 64 48 Z"
        stroke="url(#sportHoloGrad)"
        strokeWidth="1.8"
        fill="rgba(249, 115, 22, 0.14)"
      />
      <path
        d="M64 35 H55 C55 46, 59 51, 65 51 M96 35 H105 C105 46, 101 51, 95 51"
        stroke="#F08A3C"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M80 65 V78 M68 78 H92"
        stroke="#FACC15"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      {/* Motion Stars / Odds Spark */}
      <circle cx="48" cy="40" r="2.2" fill="#FACC15" opacity="0.85" />
      <circle cx="114" cy="38" r="2.2" fill="#E55B4D" opacity="0.85" />
      <circle cx="80" cy="46" r="3" fill="#FACC15" opacity="0.9" />
      <defs>
        <linearGradient id="sportHoloGrad" x1="32" y1="26" x2="128" y2="92" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E55B4D" />
          <stop offset="50%" stopColor="#F08A3C" />
          <stop offset="100%" stopColor="#FACC15" />
        </linearGradient>
      </defs>
    </svg>
  );
}

let deepLinkConsumed = false;

export function HomeView({
  user,
  siteSettings,
  promoBanners,
  rainConfig,
  recentBets = [],
  onNavigateSection,
  onLaunchGame,
  onRequireAuth,
}: HomeViewProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [failedZoneImgs, setFailedZoneImgs] = useState<Partial<Record<HomeFolderId, boolean>>>({});
  const [openFolder, setOpenFolder] = useState<HomeFolderId | null>(null);
  // The app opens ?open=studio: start inside that page (its intro animation) right away, once, with no Home flash.
  const [category, setCategory] = useState<CategoryId | null>(() => {
    if (deepLinkConsumed || typeof window === 'undefined') return null;
    deepLinkConsumed = true;
    const z = new URLSearchParams(window.location.search).get('open');
    return z === 'original' || z === 'pvp' || z === 'studio' ? z : null;
  });
  useEffect(() => {
    setStudioOpen(category === 'studio');
    return () => setStudioOpen(false);
  }, [category]);
  useEffect(() => {
    const open = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      if (id === 'original' || id === 'pvp' || id === 'studio') setCategory(id);
    };
    window.addEventListener('hourdrop:open-category', open);
    return () => window.removeEventListener('hourdrop:open-category', open);
  }, []);
  const [activePromoIdx, setActivePromoIdx] = useState(0);
  const [promoDir, setPromoDir] = useState<1 | -1>(1);
  const [promoPaused, setPromoPaused] = useState(false);
  const brandName = siteSettings?.siteName || 'HourDrop';

  const enabledPromos = (Array.isArray(promoBanners) ? promoBanners : []).filter(
    (b) => b && b.enabled
  );

  useEffect(() => {
    if (enabledPromos.length <= 1 || promoPaused) return;
    const timer = setInterval(() => {
      setPromoDir(1);
      setActivePromoIdx((idx) => (idx + 1) % enabledPromos.length);
    }, 7000);
    return () => clearInterval(timer);
  }, [enabledPromos.length, promoPaused]);

  const safePromoIdx =
    enabledPromos.length > 0 ? activePromoIdx % enabledPromos.length : 0;
  const activePromo = enabledPromos[safePromoIdx] ?? null;

  const markZoneImgFailed = (id: HomeFolderId) => {
    setFailedZoneImgs((prev) => ({ ...prev, [id]: true }));
  };

  const promoAnimation = sanitizePromoAnimation(siteSettings?.promoAnimation);
  const promoAnimClass =
    promoAnimation === 'flip'
      ? 'promo-anim-flip'
      : promoDir === 1
        ? 'promo-anim-slide-next'
        : 'promo-anim-slide-prev';

  const handlePromoCta = (target: PromoBannerConfig['ctaTarget']) => {
    if (isPromoExternalTarget(target)) {
      window.open(target, '_blank', 'noopener,noreferrer');
      return;
    }
    if (target === 'wallet') {
      if (!user) onRequireAuth();
      else onNavigateSection('wallet');
    } else if (target === 'rain') {
      onNavigateSection('rain');
    } else {
      onNavigateSection('games');
    }
  };

  const getPromoStyle = (accent: PromoBannerConfig['accentColor']) => {
    if (accent === 'amber') {
      return {
        border: 'border-amber-500/35 dark:border-amber-400/35',
        glow: 'from-amber-500/18 via-orange-500/10 to-transparent',
        kicker: 'text-amber-700 dark:text-amber-300',
        cta: 'bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 text-stone-950',
        Icon: Trophy,
        iconBox: 'bg-amber-500/15 border-amber-500/35 text-amber-600 dark:text-amber-400',
      };
    }
    if (accent === 'emerald') {
      return {
        border: 'border-emerald-500/35 dark:border-emerald-400/35',
        glow: 'from-emerald-500/18 via-teal-500/10 to-transparent',
        kicker: 'text-emerald-700 dark:text-emerald-300',
        cta: 'bg-gradient-to-r from-emerald-400 to-teal-400 text-stone-950',
        Icon: CloudRain,
        iconBox: 'bg-emerald-500/15 border-emerald-500/35 text-emerald-600 dark:text-emerald-400',
      };
    }
    return {
      border: 'border-amber-500/35 dark:border-amber-400/30',
      glow: 'from-red-500/15 via-amber-400/12 to-cyan-500/10',
      kicker: 'text-amber-700 dark:text-amber-300',
      cta: 'bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 text-stone-950',
      Icon: Megaphone,
      iconBox: 'bg-amber-500/15 border-amber-500/35 text-amber-600 dark:text-amber-400',
    };
  };

  return (
    <div className="space-y-8 pb-10 max-w-6xl mx-auto">
      {user && <PlayerTimerCard userId={user.id} />}

      {/* Signed-in players see their profile overview; guests see the brand hero. */}
      {category === 'studio' ? null : user ? (
        <HomeProfileCard
          user={user}
          onNavigateSection={onNavigateSection}
          onOpenTournament={(code) => { if (code) openTournament(code); else { try { sessionStorage.setItem('hd-open-mtt', '*'); } catch { /* ignore */ } } onLaunchGame('poker'); }}
        />
      ) : (
      <section className="home-hero relative overflow-hidden rounded-2xl border border-stone-200 dark:border-amber-500/[0.16] bg-white dark:bg-[#1A1815] p-6 sm:p-8 animate-fade-up">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 right-0 h-[2px] valence-spectrum-bar"
        />
        <div aria-hidden="true" className="home-hero-logo-glow">
          <img
            src="/assets/aistudio/1797083378671_bf045f2e.jpg"
            alt=""
            className="home-hero-logo-image"
          />
        </div>
        <div aria-hidden="true" className="home-hero-aurora" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-start sm:items-center gap-4 sm:gap-5">
            <div className="home-main-logo w-32 h-32 sm:w-36 sm:h-36 lg:w-40 lg:h-40 rounded-[1.75rem] overflow-hidden border border-amber-400/35 dark:border-amber-400/45 bg-[#161618] shrink-0 flex items-center justify-center">
              {!heroImgFailed ? (
                <video
                  src="/assets/startup-animation.mp4?v=2"
                  poster="/assets/aistudio/1797083378671_bf045f2e.jpg"
                  aria-label={`${brandName} animated emblem`}
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="font-display text-lg font-extrabold text-amber-400">
                  {brandName.slice(0, 1).toUpperCase()}
                </span>
              )}
            </div>

            <div className="space-y-0.5 min-w-0">
              <div className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight bg-gradient-to-r from-red-600 via-amber-600 to-orange-500 dark:from-red-400 dark:via-amber-300 dark:to-orange-400 bg-clip-text text-transparent">
                {brandName}
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-stone-950 dark:text-white leading-tight text-balance">
                Select a Gaming Zone
              </h1>
              <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 max-w-xl leading-relaxed">
                Play provably fair originals or enter the Skill Game Zone for real-time PvP Ludo &amp; bot matches.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onLaunchGame('ludo')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-[#23201C] dark:hover:bg-[#302C26] border border-stone-200 dark:border-amber-500/25 text-stone-900 dark:text-white font-semibold text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Swords className="w-4 h-4 text-cyan-500" />
              <span>Play PvP Ludo</span>
            </button>
            <button
              type="button"
              onClick={() => onLaunchGame('poker')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-[#23201C] dark:hover:bg-[#2B2730] border border-emerald-500/40 text-stone-900 dark:text-white font-semibold text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Spade className="w-4 h-4 text-emerald-500" />
              <span>Play Poker</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!user) onRequireAuth();
                else onNavigateSection('wallet');
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 hover:brightness-105 text-stone-950 font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer transition-all"
            >
              <Wallet className="w-4 h-4" />
              <span>{user ? 'Open Wallets' : 'Sign In'}</span>
            </button>
          </div>
        </div>
      </section>
      )}

      {/* Guests have no profile card, so they get the same short list as its own card. */}
      {!user && category === null && openFolder === null && (
        <section className="rounded-2xl border border-stone-200 dark:border-amber-500/[0.16] bg-white dark:bg-[#1A1815] p-4 sm:p-5 animate-fade-up">
          <UpcomingTournaments
            limit={3}
            onOpen={(code) => { openTournament(code); onLaunchGame('poker'); }}
            onSeeAll={() => { try { sessionStorage.setItem('hd-open-mtt', '*'); } catch { /* ignore */ } onLaunchGame('poker'); }}
          />
        </section>
      )}

      {openFolder === null && category === null && (
        <VipTransferBanner user={user} onRequireAuth={onRequireAuth} onGoToWallet={() => onNavigateSection('wallet')} />
      )}

      {/* Promotional Banners Section */}
      {openFolder === null && category === null && activePromo && (
        <section
          aria-label="Promotional announcements"
          onMouseEnter={() => setPromoPaused(true)}
          onMouseLeave={() => setPromoPaused(false)}
          className="animate-fade-up overflow-x-clip"
          style={{ perspective: '1200px' }}
        >
          {(() => {
            const style = getPromoStyle(activePromo.accentColor);
            const PromoIcon = style.Icon;
            return (
              <div
                key={activePromo.id}
                className={`${promoAnimClass} relative flex min-h-[182px] flex-col justify-center overflow-hidden rounded-2xl border ${style.border} bg-white dark:bg-[#1A1815] p-4 sm:p-5 shadow-[0_18px_42px_-24px_rgba(245,158,11,0.35)]`}
              >
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 bg-gradient-to-r ${style.glow}`}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 w-44 bg-gradient-to-r from-transparent via-white/15 dark:via-amber-300/10 to-transparent animate-shimmer-sweep"
                />

                <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl border ${style.iconBox} flex items-center justify-center shrink-0 mt-0.5`}
                    >
                      <PromoIcon className="w-5 h-5" />
                    </div>
                    <div className="space-y-1.5 min-w-0">
                      <div
                        className={`text-[10px] font-mono font-bold uppercase tracking-[0.14em] ${style.kicker}`}
                      >
                        {activePromo.badge}
                      </div>
                      <h2 className="font-display text-base sm:text-lg font-extrabold text-stone-950 dark:text-white tracking-tight leading-snug">
                        {activePromo.title}
                      </h2>
                      <p className="text-xs text-stone-600 dark:text-stone-300 max-w-2xl leading-snug line-clamp-2">
                        {activePromo.subtitle}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    {enabledPromos.length > 1 && (
                      <div className="inline-flex items-center gap-1 mr-1">
                        <button
                          type="button"
                          onClick={() => {
                            setPromoDir(-1);
                            setActivePromoIdx(
                              (idx) => (idx - 1 + enabledPromos.length) % enabledPromos.length
                            );
                          }}
                          className="p-2 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-[#23201C] dark:hover:bg-[#302C26] border border-stone-200 dark:border-amber-500/20 text-stone-700 dark:text-stone-300 cursor-pointer transition-colors"
                          aria-label="Previous promotion"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-2 text-[11px] font-mono tabular-nums text-stone-500 dark:text-stone-400">
                          {safePromoIdx + 1}/{enabledPromos.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setPromoDir(1);
                            setActivePromoIdx((idx) => (idx + 1) % enabledPromos.length);
                          }}
                          className="p-2 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-[#23201C] dark:hover:bg-[#302C26] border border-stone-200 dark:border-amber-500/20 text-stone-700 dark:text-stone-300 cursor-pointer transition-colors"
                          aria-label="Next promotion"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => handlePromoCta(activePromo.ctaTarget)}
                      className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl ${style.cta} hover:brightness-105 font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer shadow-sm transition-all`}
                    >
                      <span>{activePromo.ctaText}</span>
                      {isPromoExternalTarget(activePromo.ctaTarget) ? (
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <ArrowRight className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {enabledPromos.length > 1 && (
                  <div className="relative z-10 mt-2.5 pt-2 border-t border-stone-200/70 dark:border-white/[0.08] flex flex-wrap items-center gap-1.5">
                    {enabledPromos.map((banner, idx) => (
                      <button
                        key={banner.id}
                        type="button"
                        onClick={() => {
                          setPromoDir(idx >= safePromoIdx ? 1 : -1);
                          setActivePromoIdx(idx);
                        }}
                        className={`text-left text-[11px] font-medium px-2.5 py-1 rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                          idx === safePromoIdx
                            ? 'bg-amber-500/15 border-amber-500/45 text-amber-800 dark:text-amber-200 font-semibold'
                            : 'bg-transparent border-transparent text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                        }`}
                      >
                        {banner.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
        </section>
      )}

      {openFolder === null ? (
        <>
        <HomeGameGrids
          user={user}
          siteSettings={siteSettings}
          onLaunchGame={onLaunchGame}
          category={category}
          onCategoryChange={setCategory}
          rtpFor={(id) => {
            const edge = rainConfig.gameHouseEdges?.[id] ?? DEFAULT_HOME_HOUSE_EDGES[id];
            return `${(100 - edge).toFixed(1)}% RTP`;
          }}
        />
        {category === null && <PartnerGames user={user} onRequireAuth={onRequireAuth} />}
        {category === null && <LiveBetsTable bets={recentBets} user={user} onRequireAuth={onRequireAuth} />}
        </>
      ) : openFolder === 'original' ? (
        /* Animated Open Folder View: Casino / Original */
        <section className="relative overflow-hidden rounded-2xl border border-stone-200 dark:border-amber-500/30 bg-white dark:bg-[#1A1815] p-5 sm:p-6 space-y-5 animate-folder-open shadow-[0_24px_60px_-22px_rgba(245,158,11,0.32)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 right-6 w-72 h-56 opacity-20 dark:opacity-30 folder-hologram-proj"
          >
            <CasinoHologramSvg className="w-full h-full" />
          </div>

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-200 dark:border-amber-500/[0.14]">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setOpenFolder(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-[#23201C] dark:hover:bg-[#302C26] border border-stone-200 dark:border-amber-500/[0.15] text-xs font-semibold text-stone-800 dark:text-stone-200 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Zones</span>
              </button>

              <div className="flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-amber-500 shrink-0" />
                <div className="flex items-center gap-1.5 text-sm font-display font-bold text-stone-950 dark:text-white">
                  <span className="text-stone-500 dark:text-stone-400 font-normal">Casino /</span>
                  <span>Original Zone</span>
                </div>
              </div>
            </div>

            <span className="text-xs font-mono text-stone-500 dark:text-stone-400 tabular-nums">
              {ORIGINAL_CASINO_GAMES.length} Provably Fair Games
            </span>
          </div>

          <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
            {ORIGINAL_CASINO_GAMES.map((g, idx) => {
              const Icon = g.icon;
              const isPaused = Boolean(siteSettings?.disabledGames?.includes(g.id));

              return (
                <button
                  key={g.id}
                  type="button"
                  style={{ animationDelay: `${idx * 35}ms` }}
                  disabled={isPaused && !user?.isAdmin}
                  onClick={() => onLaunchGame(g.id)}
                  className={`group text-left rounded-xl border border-stone-200 dark:border-amber-500/[0.14] bg-stone-50/75 dark:bg-[#11100E] hover:border-amber-500/55 dark:hover:border-amber-400/55 p-4 flex flex-col justify-between gap-4 valence-card-hover animate-folder-item transition-colors ${
                    isPaused && !user?.isAdmin ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className={`w-9 h-9 rounded-lg ${g.iconBg} flex items-center justify-center transition-transform duration-200 group-hover:scale-105`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <span
                      className={`font-mono tabular-nums text-[11px] font-medium ${
                        isPaused
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-stone-500 dark:text-stone-400'
                      }`}
                    >
                      {isPaused ? 'Paused' : ''}
                    </span>
                  </div>

                  <div>
                    <div className="font-display text-sm font-bold text-stone-950 dark:text-white flex items-center justify-between gap-2">
                      <span className="truncate">{g.name}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-stone-400 group-hover:text-amber-500 group-hover:translate-x-0.5 transition-all shrink-0" />
                    </div>
                    <p className="text-xs text-stone-600 dark:text-stone-400 mt-1 leading-snug line-clamp-2">
                      {g.tagline}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ) : openFolder === 'skill' ? (
        /* Animated Open Folder View: Skill Game Zone (Live PvP Ludo) */
        <section className="relative overflow-hidden rounded-2xl border border-stone-200 dark:border-cyan-500/30 bg-white dark:bg-[#1A1815] p-5 sm:p-6 space-y-5 animate-folder-open shadow-[0_24px_60px_-22px_rgba(34,211,238,0.28)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 right-6 w-72 h-56 opacity-20 dark:opacity-30 folder-hologram-proj"
          >
            <SkillHologramSvg className="w-full h-full" />
          </div>

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-200 dark:border-amber-500/[0.14]">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setOpenFolder(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-[#23201C] dark:hover:bg-[#302C26] border border-stone-200 dark:border-amber-500/[0.15] text-xs font-semibold text-stone-800 dark:text-stone-200 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Zones</span>
              </button>

              <div className="flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-cyan-500 shrink-0" />
                <div className="flex items-center gap-1.5 text-sm font-display font-bold text-stone-950 dark:text-white">
                  <span className="text-stone-500 dark:text-stone-400 font-normal">Skill /</span>
                  <span>Skill Game Zone</span>
                </div>
              </div>
            </div>

            <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums">
              PvP &amp; Bot Arena Live
            </span>
          </div>

          <div className="relative z-10 grid grid-cols-1 lg:grid-cols-2 gap-4">
            {SKILL_ZONE_GAMES.map((g, idx) => {
              const Icon = g.icon;
              const isPaused = Boolean(siteSettings?.disabledGames?.includes(g.id));

              return (
                <button
                  key={g.id}
                  type="button"
                  style={{ animationDelay: `${idx * 40}ms` }}
                  disabled={isPaused && !user?.isAdmin}
                  onClick={() => onLaunchGame(g.id)}
                  className={`group text-left rounded-2xl border border-stone-200 dark:border-cyan-500/30 bg-stone-50/75 dark:bg-[#11100E] hover:border-cyan-400/70 p-5 flex flex-col justify-between gap-5 valence-card-hover animate-folder-item transition-colors ${
                    isPaused && !user?.isAdmin ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5">
                      <div
                        className={`w-12 h-12 rounded-xl ${g.iconBg} flex items-center justify-center transition-transform duration-200 group-hover:scale-105`}
                      >
                        <Icon className="w-6 h-6" />
                      </div>
                      <div>
                        <div className="font-mono text-[11px] uppercase tracking-wider text-cyan-600 dark:text-cyan-400 font-semibold">
                          {g.meta}
                        </div>
                        <h3 className="font-display text-xl font-extrabold text-stone-950 dark:text-white">
                          {g.name}
                        </h3>
                      </div>
                    </div>

                    <span
                      className={`font-mono tabular-nums text-xs font-semibold ${
                        isPaused
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {isPaused ? 'Paused' : ''}
                    </span>
                  </div>

                  <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                    {g.tagline}
                  </p>

                  <div className="pt-3 border-t border-stone-200 dark:border-amber-500/[0.12] flex items-center justify-between gap-3">
                    <span className="text-xs font-mono text-stone-500 dark:text-stone-400">
                      Main Wallet PvP · 3-Wallet Bots
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-amber-400 group-hover:brightness-105 text-stone-950 font-bold text-xs shadow-xs transition-all whitespace-nowrap shrink-0">
                      <Gamepad2 className="w-3.5 h-3.5" />
                      <span>Enter Arena</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </div>
                </button>
              );
            })}

            <div className="rounded-2xl border border-dashed border-stone-300 dark:border-amber-500/20 bg-stone-50/40 dark:bg-[#141316] p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <div className="text-[11px] font-mono uppercase tracking-wider text-amber-600 dark:text-amber-400 font-semibold">
                  Upcoming Skill Brackets
                </div>
                <h3 className="font-display text-lg font-bold text-stone-900 dark:text-white">
                  More Head-to-Head Modes Coming Soon
                </h3>
                <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                  Scheduled PvP Chess, Backgammon, and Dominoes brackets are next in line for the Skill Game Zone.
                </p>
              </div>
              <div className="flex items-center justify-between text-xs font-mono text-stone-500 dark:text-stone-400 pt-3 border-t border-stone-200 dark:border-white/[0.06]">
                <span>Real-time WebSocket Escrow</span>
                <span className="text-amber-600 dark:text-amber-400 font-semibold">In Roadmap</span>
              </div>
            </div>
          </div>
        </section>
      ) : (
        /* Animated Open Folder View: Sports Book (Coming Soon) */
        <section className="relative overflow-hidden rounded-2xl border border-stone-200 dark:border-amber-500/25 bg-white dark:bg-[#1A1815] p-6 sm:p-8 space-y-6 animate-folder-open">
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-200 dark:border-amber-500/[0.12]">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setOpenFolder(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-[#23201C] dark:hover:bg-[#302C26] border border-stone-200 dark:border-amber-500/[0.15] text-xs font-semibold text-stone-800 dark:text-stone-200 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Zones</span>
              </button>

              <div className="flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-amber-500 shrink-0" />
                <span className="text-sm font-display font-bold text-stone-950 dark:text-white">
                  3. Sports Book Zone
                </span>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-amber-600 dark:text-amber-400">
              <Clock className="w-3.5 h-3.5" />
              <span>Coming Soon</span>
            </span>
          </div>

          <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-8 py-4">
            <div className="space-y-3 max-w-lg text-center md:text-left">
              <h3 className="font-display text-2xl font-extrabold text-stone-950 dark:text-white">
                Sports Book Zone Coming Soon
              </h3>
              <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                Pre-match and live in-play odds across football, basketball, tennis, and esports with instant 3-wallet USDT settlement will launch in this zone soon.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setOpenFolder('original')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 hover:brightness-105 text-stone-950 font-bold text-xs cursor-pointer transition-all"
                >
                  <FolderOpen className="w-4 h-4" />
                  <span>Open Original Zone</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="w-full md:w-80 aspect-[16/9] shrink-0 relative rounded-xl overflow-hidden border border-stone-200 dark:border-amber-500/25 bg-[#141316] shadow-[0_18px_36px_-14px_rgba(245,158,11,0.35)]">
              {!failedZoneImgs.sports ? (
                <img
                  src={sportsZoneImg}
                  alt="Sports Book Zone illuminated night stadium and golden trophy"
                  referrerPolicy="no-referrer"
                  onError={() => markZoneImgFailed('sports')}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <SportsHologramSvg className="w-40 h-32" />
                </div>
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent"
              />
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
