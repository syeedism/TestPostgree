import { useEffect, useState, type CSSProperties } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronRight,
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
  Gamepad2,
  Medal,
  MessageSquare,
  Moon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Rocket,
  Scale,
  Shield,
  ShieldCheck,
  ArrowLeftRight,
  SlidersHorizontal,
  Spade,
  Smartphone,
  Sparkles,
  Sun,
  Swords,
  TrendingUp,
  Trophy,
  Radio,
  Goal,
  Dribbble,
  CircleDot,
  Wallet,
  X,
} from 'lucide-react';
import type { ClientUser, GameType, SiteSettings } from '../types';
import { AegtVerifiedBadge } from './AegtVerifiedBadge';
import { setOxWindowEnabled, useOxWindowEnabled } from '../lib/oxWindowPref';
import { formatUsd } from './CryptoIcon';
import { VipSidebarRow } from './VipBadge';
import { HOURGINALS_GAMES } from '../data/hourginals';
import { OriginalArtSvg, thumbTheme } from './OriginalThumb';
import { resolveVipStatus } from '../lib/vip';
import { VIP_TIER_STYLES } from './VipBadge';
import { PlayerAvatar } from './PlayerAvatar';
import { requestProfileTab } from './ProfileView';
import { requestPairTarget } from './AppPairCard';
import { openSportsbook, usePcStatus, type SportKey } from './PolygonCasino';
import { useHdSportsStatus } from '../lib/hdSportsStatus';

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
  | 'badges'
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
  onOpenVipTransfer?: () => void;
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
  onOpenVipTransfer,
  onRequireAuth,
}: AppSidebarProps) {
  const pcStatus = usePcStatus();
  const hdSports = useHdSportsStatus();
  const [showAllGames, setShowAllGames] = useState(false);
  const oxWindowOn = useOxWindowEnabled();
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
    const pcCasinoOn = Boolean(pcStatus?.configured && (pcStatus.casino || user?.isAdmin));
    // Either sportsbook: HourDrop's own, or Polygon Casinos'
    const pcSportsOn = Boolean(hdSports?.enabled || (pcStatus?.configured && (pcStatus.sports || user?.isAdmin)));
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
    /** One square tile: icon over a short label, used by the grid layout. */
    const tile = (
      key: string,
      label: string,
      Icon: typeof Home,
      onClick: () => void,
      opts: { current?: boolean; badge?: string; color?: string; disabled?: boolean; dim?: boolean; art?: string; iconOnly?: boolean } = {}
    ) => (
      <button
        key={key}
        type="button"
        onClick={() => {
          onClick();
          close();
        }}
        disabled={opts.disabled}
        aria-current={opts.current ? 'page' : undefined}
        aria-label={opts.iconOnly ? `${label}${opts.badge ? ` (${opts.badge === 'SOON' ? 'coming soon' : 'paused'})` : ''}` : undefined}
        title={opts.iconOnly ? label : undefined}
        className={`hd-nav-tile ${opts.art ? 'hd-nav-tile-art' : ''} ${opts.dim ? 'opacity-55' : ''}`}
        style={opts.color ? ({ '--tile-c': opts.color } as CSSProperties) : undefined}
      >
        {opts.art ? <OriginalArtSvg id={opts.art} className="hd-tile-art" crop /> : <Icon aria-hidden="true" />}
        {opts.iconOnly ? null : <span className="line-clamp-2">{label}</span>}
        {opts.badge && <span className="hd-tile-badge">{opts.badge}</span>}
      </button>
    );
    const sectionTile = (id: AppSectionId, label: string) => {
      const item = mainNav.find((n) => n.id === id);
      if (!item) return null;
      const color = item.iconColor.includes('amber') ? '#F4C364' : item.iconColor.includes('cyan') ? '#5EE0E0' : item.iconColor.includes('sky') ? '#7CC4FF' : item.iconColor.includes('orange') ? '#FFB454' : item.iconColor.includes('emerald') ? '#4FD6A0' : item.iconColor.includes('violet') ? '#B7A3FF' : item.iconColor.includes('rose') ? '#FF7A66' : '#FF8FD0';
      return tile(id, label, item.icon, () => onSelectSection(id), { current: section === id, badge: item.badge, color });
    };
    const openCategory = (detail: string) => {
      onSelectSection('home');
      window.setTimeout(() => window.dispatchEvent(new CustomEvent('hourdrop:open-category', { detail })), 60);
    };
    const openSports = (sport: SportKey) => {
      onSelectSection('home');
      window.setTimeout(() => openSportsbook(sport), 60);
    };
    const supportHref = siteSettings?.telegramUrl?.startsWith('https://') ? siteSettings.telegramUrl : 'https://t.me/Hourdrop';
    const tileGrid = (
      <div className="space-y-4" data-testid="sidebar-tile-grid">
        <nav aria-label="Casino">
          <div className="hd-tile-head">Casino</div>
          <div className="grid grid-cols-3 gap-1.5">
            {tile('lobby', 'Lobby', Home, () => openCategory('lobby'), { current: section === 'home', color: '#F4C364' })}
            {sectionTile('games', 'Originals')}
            {tile('studio', 'Studio slots', Hourglass, () => openCategory('studio'), { color: '#FFB454' })}
            {pcCasinoOn && tile('pc-casino', 'SUPERGINALS', Dices, () => openCategory('casino'), { color: '#FF8FD0' })}
            {tile('ludo', ludoPaused ? 'PvP Ludo (paused)' : 'PvP Ludo', Swords, () => onSelectGame('ludo'), { current: activeGame === 'ludo' && section === 'games', color: '#5EE0E0', dim: ludoPaused })}
            {tile('pvp-poker', pokerPaused ? 'Poker (paused)' : 'PvP Poker', Spade, () => onSelectGame('poker'), { current: activeGame === 'poker' && section === 'games', color: '#4FD6A0', dim: pokerPaused })}
            {sectionTile('futures', 'Futures')}
          </div>
        </nav>
        {pcSportsOn && (
          <nav aria-label="Sports">
            <div className="hd-tile-head">Sports</div>
            <div className="grid grid-cols-3 gap-1.5">
              {tile('sb-all', 'Sportsbook', Trophy, () => openSports(''), { color: '#4FD6A0' })}
              {tile('sb-live', 'Live now', Radio, () => openSports('live'), { color: '#FF7A66' })}
              {tile('sb-soccer', 'Football', Goal, () => openSports('soccer'), { color: '#5EE0E0' })}
              {tile('sb-basketball', 'Basketball', Dribbble, () => openSports('basketball'), { color: '#FFB454' })}
              {tile('sb-tennis', 'Tennis', CircleDot, () => openSports('tennis'), { color: '#B7F36B' })}
            </div>
          </nav>
        )}
        <nav aria-label="Bonus hub">
          <div className="hd-tile-head">Bonus hub</div>
          <div className="grid grid-cols-3 gap-1.5">
            {sectionTile('rain', 'Rain & Race')}
            {tile('vip', 'VIP Club', Crown, () => {
              requestProfileTab('vip');
              onSelectSection('profile');
            }, { color: '#B7A3FF' })}
            {onOpenVipTransfer && tile('vip-transfer', 'VIP Transfer', ArrowLeftRight, onOpenVipTransfer, { color: '#7CC4FF' })}
            {siteSettings?.affiliateEnabled &&
              tile('refer', 'Refer & Earn', Gift, () => {
                onSelectSection('wallet');
                window.setTimeout(() => document.getElementById('affiliate-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250);
              }, { color: '#FF8FD0' })}
          </div>
        </nav>
        <nav aria-label="HOURGINALS">
          <div className="hd-tile-head flex items-center justify-between">
            <span>Hourginals</span>
            <span className="text-[var(--wallet-accent)]">{GAME_SHORTCUTS.length}</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(showAllGames ? GAME_SHORTCUTS : GAME_SHORTCUTS.slice(0, 9)).map((game) => {
              const target = game.appGame;
              const isPaused = Boolean(target && siteSettings?.disabledGames?.includes(target));
              return tile(`g-${game.id}`, game.name, game.icon, () => {
                if (target) onSelectGame(target);
              }, {
                current: Boolean(target) && section === 'games' && activeGame === target,
                color: thumbTheme(game.id).from,
                art: game.id,
                iconOnly: true,
                disabled: !target,
                badge: !target ? 'SOON' : isPaused ? 'OFF' : undefined,
                dim: isPaused,
              });
            })}
          </div>
          {GAME_SHORTCUTS.length > 9 && (
            <button
              type="button"
              onClick={() => setShowAllGames((v) => !v)}
              aria-expanded={showAllGames}
              className="mt-1.5 flex w-full items-center justify-center gap-1 rounded-xl py-1.5 text-[11.5px] font-semibold text-[var(--wallet-accent)]"
            >
              <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-300 ${showAllGames ? 'rotate-180' : ''}`} aria-hidden="true" />
              {showAllGames ? 'Show less' : `View all ${GAME_SHORTCUTS.length}`}
            </button>
          )}
        </nav>
        <nav aria-label="Account">
          <div className="hd-tile-head">Account</div>
          <div className="grid grid-cols-3 gap-1.5">
            {sectionTile('wallet', 'Wallet')}
            {sectionTile('profile', 'Profile & VIP')}
            {sectionTile('security', 'Security')}
            {sectionTile('admin', 'Admin')}
          </div>
        </nav>
        <nav aria-label="Help">
          <div className="hd-tile-head">Help</div>
          <div className="grid grid-cols-3 gap-1.5">
            {tile('fair', 'Provably Fair', Scale, onOpenFairness, { color: '#C9E265' })}
            {user && !user.isAdmin && tile('support', 'Personal support', MessageSquare, onOpenSupport, { color: '#7CC4FF' })}
            <a href={supportHref} target="_blank" rel="noopener noreferrer" onClick={close} className="hd-nav-tile" style={{ '--tile-c': '#4FD6A0' } as CSSProperties}>
              <Headphones aria-hidden="true" />
              <span>Live support</span>
            </a>
            {onToggleTheme && tile('theme', theme === 'dark' ? 'Light theme' : 'Dark theme', theme === 'dark' ? Sun : Moon, onToggleTheme, { color: '#F4C364' })}
          </div>
          {apkAvailable && (
            <a href="/api/app/download/player" title="Download Android app" className="hd-cta mt-2.5 h-11 w-full text-sm">
              <Download className="h-4 w-4 shrink-0" />
              <span>Download Android app</span>
            </a>
          )}
        </nav>
      </div>
    );
    return (
      <div className="relative isolate flex flex-col h-full overflow-hidden">
        {/* A large half HourDrop logo, faded into the background. */}
        <img src="/assets/hourdrop-logo-cutout.webp" alt="" aria-hidden="true" className="hd-side-logo" decoding="async" />
        {/* Brand row */}
        <div className={`flex items-center ${isMini ? 'justify-center px-2' : 'justify-between pl-4 pr-3'} h-16 shrink-0`}>
          {isMobileDrawer && <h2 className="font-display text-xl font-extrabold text-[var(--valence-text)]">Navigation</h2>}
          {!isMini && !isMobileDrawer && (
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
          {/* Who is signed in, with a thin VIP progress line. Opens Profile > VIP. */}
          {user && !isMini && (() => {
            const vip = resolveVipStatus(user.wagerCompletedUsd, user.vipBadgeOverride);
            const style = vip.tier ? VIP_TIER_STYLES[vip.tier.id] : null;
            const nextStyle = vip.nextTier ? VIP_TIER_STYLES[vip.nextTier.id] : null;
            const pct = vip.nextTier ? Math.round(vip.progressPct) : 100;
            return (
              <button
                type="button"
                data-testid="sidebar-user-vip"
                aria-label={`${user.username}, ${vip.tier ? vip.tier.label : 'Unranked'}${vip.nextTier ? `, ${pct}% to ${vip.nextTier.label}` : ''}. Open VIP`}
                onClick={() => {
                  requestProfileTab('vip');
                  onSelectSection('profile');
                  close();
                }}
                className="hd-side-user"
              >
                <PlayerAvatar username={user.username} avatarUrl={user.avatarUrl} size="sm" isAdmin={user.isAdmin} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[13px] font-extrabold text-[var(--valence-text)]">{user.username}</span>
                    <span className={`shrink-0 text-[10.5px] font-bold ${style?.text ?? 'text-stone-500 dark:text-stone-400'}`}>
                      {vip.tier ? vip.tier.label : 'Unranked'}
                    </span>
                  </span>
                  <span className="mt-1 block h-1 overflow-hidden rounded-full bg-stone-200 dark:bg-white/10">
                    <span className={`block h-full rounded-full ${(nextStyle ?? style)?.solid ?? 'bg-amber-500'}`} style={{ width: `${pct}%` }} />
                  </span>
                  <span className="mt-0.5 block truncate text-[10px] text-stone-500 dark:text-stone-400">
                    {vip.nextTier ? `${pct}% to ${vip.nextTier.label}` : 'Top tier reached'}
                  </span>
                </span>
              </button>
            );
          })()}
          {/* My badges: every badge with its logo, perks and how to get it. */}
          <button
            type="button"
            title={isMini ? 'My badges' : undefined}
            aria-label="My badges"
            aria-current={section === 'badges' ? 'page' : undefined}
            data-testid="sidebar-badges"
            onClick={() => {
              onSelectSection('badges');
              close();
            }}
            className={`hd-badges-entry ${isMini ? 'min-h-11 justify-center' : 'px-3 py-2.5'}`}
          >
            <span className="hd-badges-entry-icon">
              <Medal className="h-[1.15rem] w-[1.15rem]" aria-hidden="true" />
            </span>
            {!isMini && (
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-bold text-stone-900 dark:text-white">My badges</span>
                <span className="block truncate text-[11px] text-stone-500 dark:text-stone-400">Your badges, perks and how to earn more</span>
              </span>
            )}
            {!isMini && <ChevronRight className="h-4 w-4 shrink-0 text-fuchsia-300" aria-hidden="true" />}
          </button>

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

          {isMini ? (
            <>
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
            {onOpenVipTransfer && (
              <button
                type="button"
                title={isMini ? 'VIP Transfer' : undefined}
                onClick={() => {
                  close();
                  onOpenVipTransfer();
                }}
                className={navCls}
              >
                <ArrowLeftRight className="hd-nav-icon !text-sky-300" aria-hidden="true" />
                {!isMini && <span className="truncate">VIP Transfer</span>}
              </button>
            )}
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

          {/* Sports */}
          {pcSportsOn && (
            <nav aria-label="Sports" className="space-y-0.5">
              {!isMini && <div className="hd-side-label">Sports</div>}
              {(
                [
                  ['', 'Sportsbook', Trophy, '!text-emerald-300', 'All'],
                  ['live', 'Live now', Radio, '!text-rose-300', 'In play'],
                  ['soccer', 'Football', Goal, '!text-cyan-300', ''],
                  ['basketball', 'Basketball', Dribbble, '!text-orange-300', ''],
                  ['tennis', 'Tennis', CircleDot, '!text-lime-300', ''],
                ] as const
              ).map(([key, label, Icon, tone, meta]) => (
                <button
                  key={label}
                  type="button"
                  title={isMini ? label : undefined}
                  onClick={() => {
                    close();
                    openSports(key);
                  }}
                  className={navCls}
                >
                  <Icon className={`hd-nav-icon ${tone}`} aria-hidden="true" />
                  {!isMini && <span className="truncate">{label}</span>}
                  {!isMini && meta ? <span className="hd-nav-meta">{meta}</span> : null}
                </button>
              ))}
            </nav>
          )}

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
            {pcCasinoOn && (
              <button
                type="button"
                title={isMini ? 'SUPERGINALS' : undefined}
                onClick={() => {
                  onSelectSection('home');
                  close();
                  window.setTimeout(() => window.dispatchEvent(new CustomEvent('hourdrop:open-category', { detail: 'casino' })), 60);
                }}
                className={navCls}
              >
                <Dices className="hd-nav-icon !text-pink-300" aria-hidden="true" />
                {!isMini && <span className="truncate">SUPERGINALS</span>}
                {!isMini && <span className="hd-nav-meta">Casino</span>}
              </button>
            )}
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
                  className={`${navCls} !min-h-9 relative isolate overflow-hidden ${isPaused ? 'opacity-55' : ''}`}
                >
                  {!isMini && <OriginalArtSvg id={game.id} className="hd-row-art" crop />}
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
            </>
          ) : (
            tileGrid
          )}
        </div>

        {/* Theme and account summary */}
        <div className={`shrink-0 border-t border-[var(--hd-line)] ${isMini ? 'p-2' : 'p-3'} space-y-3`}>
          {!siteSettings?.disabledGames?.includes('originals_ox') && (
            <button
              type="button"
              role="switch"
              aria-checked={oxWindowOn}
              data-testid="sidebar-ox-switch"
              onClick={() => setOxWindowEnabled(!oxWindowOn)}
              title={oxWindowOn ? 'Hide the floating games window' : 'Show the floating games window'}
              className={`${navCls} !min-h-9`}
            >
              <Gamepad2 aria-hidden="true" />
              {!isMini && <span>Floating games</span>}
              {!isMini && (
                <span
                  aria-hidden="true"
                  className={`!ml-auto relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    oxWindowOn ? 'bg-amber-500' : 'bg-stone-400/50 dark:bg-white/15'
                  }`}
                >
                  <span
                    className={`absolute h-4 w-4 rounded-full bg-white shadow transition-transform ${oxWindowOn ? 'translate-x-[18px]' : 'translate-x-0.5'}`}
                  />
                </span>
              )}
            </button>
          )}
          {onToggleTheme && isMini && (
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
          {!isMini && (
            <div className="flex justify-center pt-0.5" data-testid="sidebar-aegt">
              <AegtVerifiedBadge size="small" />
            </div>
          )}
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
            className={`fixed inset-0 bg-night-925/70 backdrop-blur-md ${mobileClosing ? 'animate-backdrop-fade-out' : 'animate-backdrop-fade'}`}
            onClick={onCloseMobile}
          />
          <aside
            className={`relative w-[min(26rem,100vw)] h-full bg-[color-mix(in_srgb,var(--valence-bg)_92%,transparent)] border-r border-[var(--hd-line)] shadow-2xl z-10 ${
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
