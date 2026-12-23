import { useEffect, useState } from 'react';
import {
  Building2,
  ChevronDown,
  CloudRain,
  Crown,
  Dices,
  ExternalLink,
  Gem,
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
      label: 'Security & KYC',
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
    return (
      <div className="relative isolate flex flex-col h-full">
        <div className="holo-layer holo-iri" aria-hidden="true">
          <div className="holo-grid" />
        </div>
        {/* Top bar inside sidebar */}
        <div
          className={`flex items-center ${
            isMini ? 'justify-center px-2' : 'justify-between px-3.5'
          } py-3 border-b border-[var(--wallet-border)] transition-colors duration-250`}
        >
          {!isMini && (
            <div className="holo-card home-profile-dark relative flex min-w-0 flex-1 items-center gap-3 overflow-hidden rounded-2xl px-3 py-2.5 mr-2 animate-sidebar-enter">
              <span className="relative z-[1] h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-amber-300/60 bg-[#19191B] shadow-[0_0_18px_-2px_rgba(255,190,60,0.6)]">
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
              <div className="relative z-[1] min-w-0">
                <div className="truncate bg-gradient-to-r from-amber-100 via-amber-300 to-amber-100 bg-clip-text font-display text-lg font-extrabold leading-tight tracking-wide text-transparent">
                  {siteSettings?.siteName || 'HourDrop'}
                </div>
                <div className="truncate text-[10.5px] font-medium uppercase tracking-[0.14em] text-amber-200/80">
                  Games &amp; Controls
                </div>
              </div>
            </div>
          )}

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              className="p-1.5 rounded-lg bg-stone-100 dark:bg-[#221F26] text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white cursor-pointer"
              aria-label="Close sidebar"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="p-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-[#23201C] dark:hover:bg-[#2C2823] border border-stone-200 dark:border-amber-500/[0.15] text-stone-600 dark:text-stone-300 cursor-pointer transition-colors"
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5">
          {/* Primary Options */}
          <div className="space-y-1.5">
            {!isMini && (
              <div className="px-2 pb-1 text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Platform
              </div>
            )}
            {mainNav.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={isMini ? item.label : undefined}
                  onClick={() => {
                    onSelectSection(item.id);
                    if (isMobileDrawer) onCloseMobile();
                  }}
                  className={`w-full flex items-center ${
                    isMini ? 'justify-center px-2' : 'justify-between px-3'
                  } py-2 rounded-xl border text-xs font-semibold transition-all duration-150 whitespace-nowrap cursor-pointer side-opt ${
                    active
                      ? 'side-opt-on bg-[#E5A93C]/12 border-[#E5A93C]/45 text-[#F4C364]'
                      : 'border-transparent text-slate-700 dark:text-slate-300 hover:bg-slate-100/90 dark:hover:bg-[#23201C] hover:text-slate-950 dark:hover:text-white hover:translate-x-0.5'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className={`side-chip ${item.iconColor}`}>
                      <Icon className="w-4 h-4 shrink-0" />
                    </span>
                    {!isMini && <span className="truncate">{item.label}</span>}
                  </span>
                  {!isMini && item.badge && (
                    <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-mono text-[9px] font-bold shrink-0">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Big feature tiles */}
          <div className={isMini ? 'space-y-2' : 'space-y-2.5'}>
            {[
              {
                key: 'vip',
                cls: 'side-tile-vip',
                Icon: Crown,
                title: 'VIP Club',
                sub: 'Tiers, rewards & rakeback',
                run: () => {
                  requestProfileTab('vip');
                  onSelectSection('profile');
                },
              },
              {
                key: 'poker',
                cls: 'side-tile-poker',
                Icon: Spade,
                title: 'Poker',
                sub: siteSettings?.disabledGames?.includes('poker') ? 'Paused for now' : "Live PvP Hold'em tables",
                run: () => onSelectGame('poker'),
              },
              {
                key: 'app',
                cls: 'side-tile-app',
                Icon: Smartphone,
                title: 'Connect App',
                sub: 'Pair the Android app',
                run: () => {
                  requestProfileTab('app');
                  onSelectSection('profile');
                },
              },
            ].map((t) => (
              <button
                key={t.key}
                type="button"
                title={isMini ? t.title : undefined}
                onClick={() => {
                  if (t.key === 'app' && !user) {
                    onRequireAuth();
                    return;
                  }
                  t.run();
                  if (isMobileDrawer) onCloseMobile();
                }}
                className={`side-tile ${t.cls} group relative flex w-full cursor-pointer items-center overflow-hidden rounded-2xl text-left ${
                  isMini ? 'justify-center p-2.5' : 'gap-3.5 px-3.5 py-4'
                }`}
              >
                <span className="relative z-[1] flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-black/25 text-white shadow-inner backdrop-blur-[2px] transition-transform duration-200 group-hover:scale-105">
                  <t.Icon className="h-6 w-6" />
                </span>
                {!isMini && (
                  <span className="relative z-[1] min-w-0">
                    <span className="block truncate font-display text-[15px] font-extrabold tracking-wide text-white">{t.title}</span>
                    <span className="block truncate text-[11px] text-white/75">{t.sub}</span>
                  </span>
                )}
              </button>
            ))}
            {apkAvailable && (
              <a
                href="/api/app/download/player"
                title="Download Android app"
                className={`flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 font-bold text-stone-950 shadow-[0_0_18px_rgba(229,177,58,0.35)] transition-transform hover:scale-[1.02] ${
                  isMini ? 'p-3' : 'px-4 py-3.5 text-sm'
                }`}
              >
                <Download className="h-5 w-5 shrink-0" />
                {!isMini && <span>Download Android app</span>}
              </a>
            )}
          </div>

          {/* Direct Game Shortcuts */}
          <div className="space-y-1.5">
            {!isMini && (
              <div className="px-2 pb-1 flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <span>HOURGINALS</span>
                <span className="text-[#E5A93C] font-bold">{GAME_SHORTCUTS.length}</span>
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
                  title={isMini ? `${game.name} (${soon ? 'Coming soon' : isPaused ? 'Paused' : game.rtp + ' RTP'})` : undefined}
                  onClick={() => {
                    if (!target) return;
                    onSelectGame(target);
                    if (isMobileDrawer) onCloseMobile();
                  }}
                  className={`w-full flex items-center ${
                    isMini ? 'justify-center px-2' : 'justify-between px-3'
                  } py-1.5 rounded-xl border text-[13px] font-medium transition-colors duration-150 whitespace-nowrap side-opt ${
                    active
                      ? 'side-opt-on bg-[#E5A93C]/12 border-[#E5A93C]/45 text-[#F4C364]'
                      : 'border-transparent text-slate-300 hover:bg-[#23201C] hover:text-white'
                  } ${soon ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'} ${isPaused ? 'opacity-55' : ''}`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg"
                      style={{ background: `${hue}22`, boxShadow: active ? `0 0 0 1px ${hue}66` : undefined }}
                    >
                      <Icon className="h-3.5 w-3.5" style={{ color: hue }} />
                    </span>
                    {!isMini && <span className="truncate">{game.name}</span>}
                  </span>
                  {!isMini && (soon || isPaused) && (
                    <span className="text-[10px] font-mono shrink-0 text-[#A39A8C]">
                      {soon ? 'Soon' : 'Paused'}
                    </span>
                  )}
                </button>
              );
            })}
            {GAME_SHORTCUTS.length > 6 && (
              <button
                type="button"
                onClick={() => setShowAllGames((v) => !v)}
                aria-expanded={showAllGames}
                title={isMini ? (showAllGames ? 'Show fewer games' : 'View more games') : undefined}
                className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-400/25 bg-amber-500/[0.07] py-2 text-xs font-semibold text-[#F4C364] transition-colors hover:bg-amber-500/15"
              >
                {!isMini && <span>{showAllGames ? 'Show less' : `View more (${GAME_SHORTCUTS.length - 6})`}</span>}
                <ChevronDown className={`h-4 w-4 transition-transform duration-300 ${showAllGames ? 'rotate-180' : ''}`} />
              </button>
            )}
          </div>

          {/* Skill Game Zone */}
          <div className="space-y-1.5 pt-1 border-t border-stone-200/80 dark:border-amber-500/[0.12]">
            {!isMini && (
              <div className="px-2 pb-1 flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <span>Skill Game Zone</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">PVP</span>
              </div>
            )}
            <button
              type="button"
              title={
                isMini
                  ? `PvP Ludo (${siteSettings?.disabledGames?.includes('ludo') ? 'Paused' : '2P–4P'})`
                  : undefined
              }
              onClick={() => {
                onSelectGame('ludo');
                if (isMobileDrawer) onCloseMobile();
              }}
              className={`w-full flex items-center ${
                isMini ? 'justify-center px-2' : 'justify-between px-2.5'
              } py-2 rounded-xl border text-xs font-semibold transition-all duration-150 whitespace-nowrap cursor-pointer side-opt ${
                activeGame === 'ludo' && section === 'games'
                  ? 'side-opt-on bg-gradient-to-r from-cyan-500/20 to-emerald-500/10 border-cyan-500/50 text-cyan-800 dark:text-cyan-300 shadow-xs'
                  : 'border-transparent text-slate-700 dark:text-slate-300 hover:bg-slate-100/90 dark:hover:bg-[#23201C] hover:text-slate-950 dark:hover:text-white hover:translate-x-0.5'
              } ${siteSettings?.disabledGames?.includes('ludo') ? 'opacity-55' : ''}`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 bg-gradient-to-br from-cyan-500 to-emerald-500 text-white shadow-xs">
                  <Swords className="w-3.5 h-3.5" />
                </span>
                {!isMini && <span className="truncate">PvP Ludo</span>}
              </span>
              {!isMini && (
                <span
                  className={`text-[10px] font-mono shrink-0 ${
                    siteSettings?.disabledGames?.includes('ludo')
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-cyan-600 dark:text-cyan-400'
                  }`}
                >
                  {siteSettings?.disabledGames?.includes('ludo') ? 'Paused' : '2P–4P'}
                </span>
              )}
            </button>
            <button
              type="button"
              title={
                isMini
                  ? `PvP Poker (${siteSettings?.disabledGames?.includes('poker') ? 'Paused' : 'Hold\x27em'})`
                  : undefined
              }
              onClick={() => {
                onSelectGame('poker');
                if (isMobileDrawer) onCloseMobile();
              }}
              className={`w-full flex items-center ${
                isMini ? 'justify-center px-2' : 'justify-between px-2.5'
              } py-2 rounded-xl border text-xs font-semibold transition-all duration-150 whitespace-nowrap cursor-pointer side-opt ${
                activeGame === 'poker' && section === 'games'
                  ? 'side-opt-on bg-gradient-to-r from-emerald-500/20 to-amber-500/10 border-emerald-500/50 text-emerald-800 dark:text-emerald-300 shadow-xs'
                  : 'border-transparent text-slate-700 dark:text-slate-300 hover:bg-slate-100/90 dark:hover:bg-[#23201C] hover:text-slate-950 dark:hover:text-white hover:translate-x-0.5'
              } ${siteSettings?.disabledGames?.includes('poker') ? 'opacity-55' : ''}`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 bg-gradient-to-br from-emerald-500 to-amber-500 text-stone-950 shadow-xs">
                  <Spade className="w-3.5 h-3.5" />
                </span>
                {!isMini && <span className="truncate">PvP Poker</span>}
              </span>
              {!isMini && (
                <span
                  className={`text-[10px] font-mono shrink-0 ${
                    siteSettings?.disabledGames?.includes('poker')
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {siteSettings?.disabledGames?.includes('poker') ? 'Paused' : "Hold'em"}
                </span>
              )}
            </button>
          </div>

          {/* Quick Actions */}
          <div className="space-y-1.5 pt-1 border-t border-stone-200/80 dark:border-amber-500/[0.12]">
            {!isMini && (
              <div className="px-2 pb-1 text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Quick Tools
              </div>
            )}
            <button
              type="button"
              title={isMini ? 'Provably Fair' : undefined}
              onClick={() => {
                onOpenFairness();
                if (isMobileDrawer) onCloseMobile();
              }}
              className={`w-full flex items-center ${
                isMini ? 'justify-center px-2' : 'gap-2.5 px-3'
              } py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#23201C] whitespace-nowrap cursor-pointer transition-colors side-opt`}
            >
              <Scale className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
              {!isMini && <span>Provably Fair</span>}
            </button>
            {user && !user.isAdmin && (
              <button
                type="button"
                title={isMini ? 'Admin Support Inbox' : undefined}
                onClick={() => {
                  onOpenSupport();
                  if (isMobileDrawer) onCloseMobile();
                }}
                className={`w-full flex items-center ${
                  isMini ? 'justify-center px-2' : 'gap-2.5 px-3'
                } py-2 rounded-xl text-xs font-medium text-violet-700 dark:text-violet-300 hover:bg-violet-500/10 whitespace-nowrap cursor-pointer transition-colors side-opt`}
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                {!isMini && <span>Personal Support</span>}
              </button>
            )}
            <a
              href={
                siteSettings?.telegramUrl?.startsWith('https://')
                  ? siteSettings.telegramUrl
                  : 'https://t.me/Hourdrop'
              }
              target="_blank"
              rel="noopener noreferrer"
              title={isMini ? 'Live Support (t.me/Hourdrop)' : undefined}
              onClick={() => {
                if (isMobileDrawer) onCloseMobile();
              }}
              className={`w-full flex items-center ${
                isMini ? 'justify-center px-2' : 'justify-between gap-2.5 px-3'
              } py-2 rounded-xl text-xs font-semibold text-sky-700 dark:text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-400/25 whitespace-nowrap transition-colors`}
            >
              <span className="flex items-center gap-2.5">
                <Headphones className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                {!isMini && <span>Live Support</span>}
              </span>
              {!isMini && <ExternalLink className="w-3.5 h-3.5 opacity-75 shrink-0" />}
            </a>
          </div>
        </div>

        {/* Bottom Theme Switcher & Account Summary */}
        <div className="p-3 border-t border-[var(--wallet-border)] bg-[var(--valence-inset)]/60 space-y-2.5 transition-colors duration-250">
          {onToggleTheme && (
            isMini ? (
              <button
                type="button"
                onClick={onToggleTheme}
                title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                className="w-full py-2 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-[#23201C] dark:hover:bg-[#2B2730] border border-[var(--wallet-border)] flex items-center justify-center text-stone-700 dark:text-amber-300 cursor-pointer transition-colors"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-orange-600" />}
              </button>
            ) : (
              <button
                type="button"
                onClick={onToggleTheme}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/80 hover:bg-white dark:bg-[#23201C] dark:hover:bg-[#2B2730] border border-[var(--wallet-border)] text-xs font-semibold text-stone-800 dark:text-stone-200 cursor-pointer transition-colors"
              >
                <span className="flex items-center gap-2">
                  {theme === 'dark' ? (
                    <Moon className="w-3.5 h-3.5 text-amber-400" />
                  ) : (
                    <Sun className="w-3.5 h-3.5 text-orange-500" />
                  )}
                  <span>{theme === 'dark' ? 'Obsidian Ember' : 'Warm Parchment'}</span>
                </span>
                <span className="text-[10px] font-mono text-[var(--wallet-accent)]">
                  Switch
                </span>
              </button>
            )
          )}

          {!isMini && (
            user ? (
              <div className="space-y-1.5 text-xs animate-sidebar-enter">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-stone-500 dark:text-stone-400">Main Wallet</span>
                  <span className="font-mono tabular-nums font-bold text-[var(--wallet-accent)]">
                    {formatUsd(user.totalBalanceUsd)}
                  </span>
                </div>
                <VipSidebarRow user={user} />
                {user.rainBypassRequirements && (
                  <div className="flex items-center gap-1.5 text-[10px] font-mono font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2 py-1">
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
                  if (isMobileDrawer) onCloseMobile();
                }}
                className="w-full py-2 rounded-xl bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 hover:brightness-105 text-stone-950 font-bold text-xs cursor-pointer shadow-sm"
              >
                Sign In to Play
              </button>
            )
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Docked Collapsible Rail */}
      <aside
        className={`panel-animated-bg hidden md:flex flex-col shrink-0 sticky top-[var(--hd-header-h,59px)] h-[calc(100dvh-var(--hd-header-h,59px))] bg-[var(--valence-surface)]/95 backdrop-blur border-r border-[var(--wallet-border)] transition-[width,background-color,border-color] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] animate-sidebar-enter z-30 ${
          collapsed ? 'w-[64px]' : 'w-[216px] xl:w-[232px]'
        }`}
      >
        {renderContent(false)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMounted && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className={`fixed inset-0 bg-stone-950/65 backdrop-blur-xs ${mobileClosing ? 'animate-backdrop-fade-out' : 'animate-backdrop-fade'}`}
            onClick={onCloseMobile}
          />
          <aside className={`relative w-[272px] max-w-[85vw] h-full bg-[var(--valence-surface)] border-r border-[var(--wallet-border)] shadow-2xl z-10 ${mobileClosing ? 'animate-drawer-out-left' : 'animate-drawer-in-left'}`}>
            {renderContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
