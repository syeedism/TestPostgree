import { useEffect, useState } from 'react';
import {
  Building2,
  ChevronDown,
  CloudRain,
  Crown,
  Dices,
  ExternalLink,
  Gem,
  Gift,
  HandCoins,
  Grid3X3,
  Coins,
  Crosshair,
  Download,
  Hourglass,
  Headphones,
  Home,
  MessageSquare,
  Moon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Rocket,
  Scale,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Spade,
  Smartphone,
  Sparkles,
  Sun,
  Swords,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import type { ClientUser, GameType, SiteSettings } from '../types';
import { formatUsd } from './CryptoIcon';
import { VipSidebarRow } from './VipBadge';
import { HOURGINALS_GAMES } from '../data/hourginals';
import { requestProfileTab } from './ProfileView';
import { requestPairTarget } from './AppPairCard';

const CONNECT_ITEMS = [
  { id: 'app' as const, label: 'Connect App', short: 'App', Icon: Smartphone, tone: 'app' },
  { id: 'poker' as const, label: 'Connect Poker', short: 'Poker', Icon: Spade, tone: 'poker' },
  { id: 'studio' as const, label: 'Connect Studio', short: 'Studio', Icon: Hourglass, tone: 'studio' },
];

export type AppSectionId =
  | 'home'
  | 'games'
  | 'rain'
  | 'futures'
  | 'wallet'
  | 'profile'
  | 'security'
  | 'admin';

interface AppSidebarProps {
  section: AppSectionId;
  activeGame: GameType;
  collapsed: boolean;
  mobileOpen: boolean;
  user: ClientUser | null;
  siteSettings?: SiteSettings;
  liveWagerRacesCount: number;
  liveRainWindowOpen: boolean;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onSelectSection: (s: AppSectionId) => void;
  onSelectGame: (g: GameType) => void;
  onOpenFairness: () => void;
  onOpenSupport: () => void;
  onRequireAuth: () => void;
}

const GAME_SHORTCUTS = HOURGINALS_GAMES;

// One distinct colour per HOURGINALS icon so the list is easy to scan.
const GAME_ICON_COLORS = ['#F4C364', '#FF7A66', '#4FD6A0', '#7CC4FF', '#B7A3FF', '#FF8FD0', '#FFB454', '#5EE0E0', '#C9E265'];
const gameIconColor = (index: number) => GAME_ICON_COLORS[index % GAME_ICON_COLORS.length];

export function AppSidebar({
  section,
  activeGame,
  collapsed,
  mobileOpen,
  user,
  siteSettings,
  liveWagerRacesCount,
  liveRainWindowOpen,
  theme = 'dark',
  onToggleTheme,
  onToggleCollapse,
  onCloseMobile,
  onSelectSection,
  onSelectGame,
  onOpenFairness,
  onOpenSupport,
  onRequireAuth,
}: AppSidebarProps) {
  const [showAllGames, setShowAllGames] = useState(false);
  // Show the Download button only when an APK is published.
  const [apkAvailable, setApkAvailable] = useState(false);
  useEffect(() => {
    let alive = true;
    fetch('/api/app/release')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { available?: boolean } | null) => { if (alive && d?.available) setApkAvailable(true); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);
  const [mobileMounted, setMobileMounted] = useState(mobileOpen);
  const [mobileClosing, setMobileClosing] = useState(false);

  useEffect(() => {
    if (mobileOpen) {
      setMobileMounted(true);
      setMobileClosing(false);
      return;
    }
    if (!mobileMounted) return;

    setMobileClosing(true);
    const timer = window.setTimeout(() => setMobileMounted(false), 240);
    return () => window.clearTimeout(timer);
  }, [mobileOpen, mobileMounted]);

  const mainNav: {
    id: AppSectionId;
    label: string;
    icon: typeof Home;
    badge?: string;
    activeClass: string;
    iconColor: string;
  }[] = [
    {
      id: 'home',
      label: 'Home & Notices',
      icon: Home,
      activeClass:
        'bg-gradient-to-r from-amber-500/20 via-emerald-500/15 to-cyan-500/10 border-amber-500/50 text-amber-800 dark:text-amber-300',
      iconColor: 'text-amber-500',
    },
    {
      id: 'games',
      label: 'Originals Games',
      icon: Dices,
      activeClass:
        'bg-gradient-to-r from-cyan-500/20 to-indigo-500/10 border-cyan-500/50 text-cyan-800 dark:text-cyan-300',
      iconColor: 'text-cyan-500',
    },
    {
      id: 'rain',
      label: 'Hourly Rain & Race',
      icon: CloudRain,
      badge: liveRainWindowOpen
        ? 'JOIN'
        : liveWagerRacesCount > 0
          ? 'RACE'
          : undefined,
      activeClass:
        'bg-gradient-to-r from-sky-500/20 to-emerald-500/10 border-sky-500/50 text-sky-800 dark:text-sky-300',
      iconColor: 'text-sky-500',
    },
    ...(siteSettings?.futuresEnabled || user?.isAdmin
      ? [
          {
            id: 'futures' as AppSectionId,
            label: 'Futures Trading',
            icon: TrendingUp,
            badge: siteSettings?.futuresEnabled ? 'LIVE' : 'OFF',
            activeClass:
              'bg-gradient-to-r from-amber-500/20 to-orange-500/10 border-amber-500/50 text-amber-800 dark:text-amber-300',
            iconColor: 'text-orange-500',
          },
        ]
      : []),
    {
      id: 'wallet',
      label: 'Wallet & Cash',
      icon: Wallet,
      activeClass:
        'bg-gradient-to-r from-emerald-500/20 to-teal-500/10 border-emerald-500/50 text-emerald-800 dark:text-emerald-300',
      iconColor: 'text-emerald-500',
    },
    {
      id: 'profile',
      label: 'Profile & VIP',
      icon: Crown,
      activeClass:
        'bg-gradient-to-r from-violet-500/20 to-fuchsia-500/10 border-violet-500/50 text-violet-800 dark:text-violet-300',
      iconColor: 'text-violet-500',
    },
    {
      id: 'security',
      label: 'Security',
      icon: ShieldCheck,
      activeClass:
        'bg-gradient-to-r from-rose-500/20 to-amber-500/10 border-rose-500/50 text-rose-800 dark:text-rose-300',
      iconColor: 'text-rose-500',
    },
    ...(user?.isAdmin
      ? [
          {
            id: 'admin' as const,
            label: 'Admin Console',
            icon: Shield,
            badge: 'OPS',
            activeClass:
              'bg-gradient-to-r from-fuchsia-500/20 to-amber-500/15 border-fuchsia-500/50 text-fuchsia-800 dark:text-fuchsia-300',
            iconColor: 'text-fuchsia-500',
          },
        ]
      : []),
  ];

  const renderContent = (isMobileDrawer: boolean) => {
    const isMini = !isMobileDrawer && collapsed;
    const close = () => {
      if (isMobileDrawer) onCloseMobile();
    };
    const pokerPaused = Boolean(siteSettings?.disabledGames?.includes('poker'));
    const ludoPaused = Boolean(siteSettings?.disabledGames?.includes('ludo'));
    const openConnect = (target: 'app' | 'poker' | 'studio') => {
      if (!user) {
        onRequireAuth();
        return;
      }
      requestPairTarget(target);
      requestProfileTab('app');
      onSelectSection('profile');
      close();
    };
    const navCls = `hd-nav-item ${isMini ? 'justify-center !px-0' : ''}`;
    const navButton = (id: AppSectionId, labelOverride?: string) => {
      const item = mainNav.find((n) => n.id === id);
      if (!item) return null;
      const Icon = item.icon;
      const label = labelOverride ?? item.label;
      return (
        <button
          key={id}
          type="button"
          title={isMini ? label : undefined}
          aria-current={section === id ? 'page' : undefined}
          onClick={() => {
            onSelectSection(id);
            close();
          }}
          className={navCls}
        >
          <Icon aria-hidden="true" />
          {!isMini && <span className="truncate">{label}</span>}
          {!isMini && item.badge && <span className="hd-nav-badge">{item.badge}</span>}
        </button>
      );
    };
    return (
      <div className="relative flex flex-col h-full">
        {/* Brand row */}
        <div className={`flex items-center ${isMini ? 'justify-center px-2' : 'justify-between pl-4 pr-3'} h-16 shrink-0`}>
          {!isMini && (
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="hd-logo-mark !h-9 !w-9">
                <video
                  src="/assets/startup-animation.mp4?v=2"
                  poster="/assets/aistudio/1797083378671_bf045f2e.jpg"
                  autoPlay
                  muted
                  loop
                  playsInline
                  aria-label={`${siteSettings?.siteName || 'HourDrop'} animated logo`}
                  className="h-full w-full object-cover"
                />
              </span>
              <span className="min-w-0">
                <span className="hd-wordmark block truncate text-[1.05rem] leading-tight">{siteSettings?.siteName || 'HourDrop'}</span>
                <span className="block truncate text-[11px] text-stone-500 dark:text-stone-400">Games &amp; controls</span>
              </span>
            </div>
          )}
          {isMobileDrawer ? (
            <button type="button" onClick={onCloseMobile} className="hd-icon-btn !h-9 !min-w-9 !px-0" aria-label="Close sidebar">
              <X className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="hd-icon-btn !h-9 !min-w-9 !px-0"
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
          )}
        </div>

        <div className={`flex-1 overflow-y-auto ${isMini ? 'px-2' : 'px-2.5'} pb-4 space-y-5`}>
          {/* DEGEN loan: shown to everyone; the page explains the badge to players without it. */}
          <button
            type="button"
            title={isMini ? 'DEGEN Loan' : undefined}
            aria-label="DEGEN Loan"
            data-testid="sidebar-loan"
            onClick={() => {
              onSelectSection('home');
              close();
              window.setTimeout(() => window.dispatchEvent(new CustomEvent('hourdrop:open-category', { detail: 'loan' })), 60);
            }}
            className={`flex w-full items-center gap-2.5 rounded-xl border border-amber-500/45 bg-gradient-to-r from-amber-500/20 to-amber-500/5 text-left transition hover:border-amber-400 ${isMini ? 'min-h-11 justify-center' : 'px-3 py-2.5'}`}
          >
            <HandCoins className="h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
            {!isMini && (
              <span className="min-w-0">
                <span className="block text-[13px] font-bold text-stone-900 dark:text-white">DEGEN Loan</span>
                <span className="block truncate text-[11px] text-stone-500 dark:text-stone-400">Borrow up to $500</span>
              </span>
            )}
          </button>

          {/* Casino / Poker switch */}
          <div className={isMini ? 'space-y-1.5' : 'grid grid-cols-2 gap-2'}>
            <button
              type="button"
              title={isMini ? 'Casino' : undefined}
              aria-current={section === 'home' ? 'page' : undefined}
              onClick={() => {
                onSelectSection('home');
                close();
                window.dispatchEvent(new CustomEvent('hourdrop:open-category', { detail: 'lobby' }));
              }}
              className={`hd-mode hd-mode-casino ${isMini ? '!min-h-11 w-full items-center justify-center !p-0' : ''}`}
            >
              <Dices aria-hidden="true" />
              {!isMini && <span>Casino</span>}
            </button>
            <button
              type="button"
              title={isMini ? 'Poker' : undefined}
              onClick={() => {
                onSelectGame('poker');
                close();
              }}
              className={`hd-mode hd-mode-poker ${isMini ? '!min-h-11 w-full items-center justify-center !p-0' : ''} ${pokerPaused ? 'opacity-60' : ''}`}
            >
              <Spade aria-hidden="true" />
              {!isMini && <span>{pokerPaused ? 'Poker (paused)' : 'Poker'}</span>}
            </button>
          </div>

          {/* Connect: link this account to the app, the poker site or the Studio */}
          <nav aria-label="Connect your account" className={isMini ? 'space-y-1.5' : 'hd-connect'}>
            {!isMini && (
              <div className="hd-connect-head">
                <span>Connect your account</span>
                <span className="hd-connect-sub">One-time code, works once</span>
              </div>
            )}
            <div className={isMini ? 'space-y-1.5' : 'grid grid-cols-3 gap-1.5'}>
              {CONNECT_ITEMS.map(({ id, label, short, Icon, tone }) => (
                <button
                  key={id}
                  type="button"
                  title={isMini ? label : undefined}
                  aria-label={label}
                  onClick={() => openConnect(id)}
                  className={`hd-connect-tile hd-connect-${tone} ${isMini ? 'w-full !min-h-11 !flex-row' : ''}`}
                >
                  <Icon aria-hidden="true" />
                  {!isMini && <span>{short}</span>}
                </button>
              ))}
            </div>
          </nav>

          {/* Bonus hub */}
          <nav aria-label="Bonus hub" className="space-y-0.5">
            {!isMini && <div className="hd-side-label">Bonus hub</div>}
            {navButton('rain')}
            <button
              type="button"
              title={isMini ? 'VIP Club' : undefined}
              onClick={() => {
                requestProfileTab('vip');
                onSelectSection('profile');
                close();
              }}
              className={navCls}
            >
              <Crown className="hd-nav-icon !text-violet-300" aria-hidden="true" />
              {!isMini && <span className="truncate">VIP Club</span>}
              {!isMini && <span className="hd-nav-meta">Rakeback</span>}
            </button>
            {siteSettings?.affiliateEnabled && (
              <button
                type="button"
                title={isMini ? 'Refer & Earn' : undefined}
                onClick={() => {
                  onSelectSection('wallet');
                  close();
                  window.setTimeout(() => document.getElementById('affiliate-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250);
                }}
                className={navCls}
              >
                <Gift className="hd-nav-icon !text-pink-300" aria-hidden="true" />
                {!isMini && <span className="truncate">Refer &amp; Earn</span>}
              </button>
            )}
          </nav>

          {/* Games */}
          <nav aria-label="Games" className="space-y-0.5">
            {!isMini && <div className="hd-side-label">Games</div>}
            {navButton('games', 'Originals lobby')}
            <button
              type="button"
              title={isMini ? 'HourDrop Studio' : undefined}
              onClick={() => {
                onSelectSection('home');
                close();
                window.setTimeout(() => window.dispatchEvent(new CustomEvent('hourdrop:open-category', { detail: 'studio' })), 60);
              }}
              className={navCls}
            >
              <Hourglass className="hd-nav-icon !text-amber-300" aria-hidden="true" />
              {!isMini && <span className="truncate">HourDrop Studio</span>}
              {!isMini && <span className="hd-nav-meta">Slots</span>}
            </button>
            <button
              type="button"
              title={isMini ? `PvP Ludo (${ludoPaused ? 'Paused' : '2P–4P'})` : undefined}
              aria-current={activeGame === 'ludo' && section === 'games' ? 'page' : undefined}
              onClick={() => {
                onSelectGame('ludo');
                close();
              }}
              className={`${navCls} ${ludoPaused ? 'opacity-55' : ''}`}
            >
              <Swords className="hd-nav-icon !text-cyan-400" aria-hidden="true" />
              {!isMini && <span className="truncate">PvP Ludo</span>}
              {!isMini && <span className="hd-nav-meta">{ludoPaused ? 'Paused' : '2P–4P'}</span>}
            </button>
            <button
              type="button"
              title={isMini ? `PvP Poker (${pokerPaused ? 'Paused' : 'Hold\x27em'})` : undefined}
              aria-current={activeGame === 'poker' && section === 'games' ? 'page' : undefined}
              onClick={() => {
                onSelectGame('poker');
                close();
              }}
              className={`${navCls} ${pokerPaused ? 'opacity-55' : ''}`}
            >
              <Spade className="hd-nav-icon !text-emerald-400" aria-hidden="true" />
              {!isMini && <span className="truncate">PvP Poker</span>}
              {!isMini && <span className="hd-nav-meta">{pokerPaused ? 'Paused' : "Hold'em"}</span>}
            </button>
            {navButton('futures')}
          </nav>

          {/* HOURGINALS shortcuts */}
          <div className="space-y-0.5">
            {!isMini && (
              <div className="hd-side-label flex items-center justify-between">
                <span>HOURGINALS</span>
                <span className="text-[var(--wallet-accent)]">{GAME_SHORTCUTS.length}</span>
              </div>
            )}
            {(showAllGames ? GAME_SHORTCUTS : GAME_SHORTCUTS.slice(0, 6)).map((game, gameIdx) => {
              const Icon = game.icon;
              const hue = gameIconColor(gameIdx);
              const target = game.appGame;
              const soon = !target;
              const active = Boolean(target) && section === 'games' && activeGame === target;
              const isPaused = Boolean(target && siteSettings?.disabledGames?.includes(target));
              return (
                <button
                  key={game.id}
                  type="button"
                  disabled={soon}
                  aria-current={active ? 'page' : undefined}
                  title={isMini ? `${game.name} (${soon ? 'Coming soon' : isPaused ? 'Paused' : game.rtp + ' RTP'})` : undefined}
                  onClick={() => {
                    if (!target) return;
                    onSelectGame(target);
                    close();
                  }}
                  className={`${navCls} !min-h-9 ${isPaused ? 'opacity-55' : ''}`}
                >
                  <Icon className="hd-nav-icon" style={{ color: hue }} aria-hidden="true" />
                  {!isMini && <span className="truncate">{game.name}</span>}
                  {!isMini && (soon || isPaused) && <span className="hd-nav-meta">{soon ? 'Soon' : 'Paused'}</span>}
                </button>
              );
            })}
            {GAME_SHORTCUTS.length > 6 && (
              <button
                type="button"
                onClick={() => setShowAllGames((v) => !v)}
                aria-expanded={showAllGames}
                title={isMini ? (showAllGames ? 'Show fewer games' : 'View more games') : undefined}
                className={`${navCls} !min-h-9 text-[var(--wallet-accent)]`}
              >
                <ChevronDown className={`transition-transform duration-300 ${showAllGames ? 'rotate-180' : ''}`} aria-hidden="true" />
                {!isMini && <span>{showAllGames ? 'Show less' : `View more (${GAME_SHORTCUTS.length - 6})`}</span>}
              </button>
            )}
          </div>

          {/* Account */}
          <nav aria-label="Account" className="space-y-0.5">
            {!isMini && <div className="hd-side-label">Account</div>}
            {navButton('wallet')}
            {navButton('profile')}
            {navButton('security')}
            {navButton('admin')}
          </nav>

          {/* Help */}
          <div className="space-y-0.5">
            {!isMini && <div className="hd-side-label">Help</div>}
            <button
              type="button"
              title={isMini ? 'Provably Fair' : undefined}
              onClick={() => {
                onOpenFairness();
                close();
              }}
              className={navCls}
            >
              <Scale aria-hidden="true" />
              {!isMini && <span>Provably Fair</span>}
            </button>
            {user && !user.isAdmin && (
              <button
                type="button"
                title={isMini ? 'Admin Support Inbox' : undefined}
                onClick={() => {
                  onOpenSupport();
                  close();
                }}
                className={navCls}
              >
                <MessageSquare aria-hidden="true" />
                {!isMini && <span>Personal Support</span>}
              </button>
            )}
            <a
              href={siteSettings?.telegramUrl?.startsWith('https://') ? siteSettings.telegramUrl : 'https://t.me/Hourdrop'}
              target="_blank"
              rel="noopener noreferrer"
              title={isMini ? 'Live Support (t.me/Hourdrop)' : undefined}
              onClick={close}
              className={navCls}
            >
              <Headphones aria-hidden="true" />
              {!isMini && <span>Live Support</span>}
              {!isMini && <ExternalLink className="!ml-auto !h-3.5 !w-3.5" aria-hidden="true" />}
            </a>
            {apkAvailable && (
              <a href="/api/app/download/player" title="Download Android app" className={`hd-cta mt-2 w-full ${isMini ? 'h-10' : 'h-11 text-sm'}`}>
                <Download className="h-4 w-4 shrink-0" />
                {!isMini && <span>Download Android app</span>}
              </a>
            )}
          </div>
        </div>

        {/* Theme and account summary */}
        <div className={`shrink-0 border-t border-[var(--hd-line)] ${isMini ? 'p-2' : 'p-3'} space-y-3`}>
          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className={`${navCls} !min-h-9`}
            >
              {theme === 'dark' ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
              {!isMini && <span>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>}
            </button>
          )}
          {!isMini &&
            (user ? (
              <div className="space-y-2 px-1 text-xs animate-sidebar-enter">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-stone-500 dark:text-stone-400">Main Wallet</span>
                  <span className="font-mono tabular-nums font-bold text-[var(--wallet-accent)]">{formatUsd(user.totalBalanceUsd)}</span>
                </div>
                <VipSidebarRow user={user} />
                {user.rainBypassRequirements && (
                  <div className="flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                    <Sparkles className="w-3 h-3 shrink-0" />
                    <span className="truncate">VIP Rain Pass Active</span>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onRequireAuth();
                  close();
                }}
                className="hd-cta w-full h-10 text-sm"
              >
                Sign In to Play
              </button>
            ))}
        </div>
      </div>
    );
  };
  return (
    <>
      {/* Desktop docked rail */}
      <aside
        className={`hd-side hidden md:flex flex-col shrink-0 sticky top-0 h-dvh z-30 transition-[width] duration-200 ${
          collapsed ? 'w-[68px]' : 'w-[236px] xl:w-[248px]'
        }`}
      >
        {renderContent(false)}
      </aside>
      {/* Mobile slide-over drawer */}
      {mobileMounted && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className={`fixed inset-0 bg-night-925/70 ${mobileClosing ? 'animate-backdrop-fade-out' : 'animate-backdrop-fade'}`}
            onClick={onCloseMobile}
          />
          <aside
            className={`relative w-[280px] max-w-[86vw] h-full bg-[var(--valence-bg)] border-r border-[var(--hd-line)] shadow-2xl z-10 ${
              mobileClosing ? 'animate-drawer-out-left' : 'animate-drawer-in-left'
            }`}
          >
            {renderContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
