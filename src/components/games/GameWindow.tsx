import type { LucideIcon } from 'lucide-react';
import { HOURGINALS_BY_APP_GAME } from '../../data/hourginals';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ALL_KIT_EDGES, SINGLE_SHOT_APP_GAMES, STEPWISE_GAMES, SINGLE_SHOT_GAMES, type OriginalsAppGame, type SingleShotAppGame } from '../../lib/originalsSingleShot';
import {
  ArrowLeft,
  Building2,
  CloudRain,
  Crown,
  Dices,
  Trophy,
  Gem,
  Gift,
  Grid3X3,
  Coins,
  Crosshair,
  Hourglass,
  Palette,
  Rocket,
  ShieldCheck,
  SlidersHorizontal,
  Spade,
  Sun,
  Swords,
  TrendingUp,
  Volume2,
  VolumeX,
  Wallet,
  X,
} from 'lucide-react';
import { soundFX } from '../../lib/sound';
import { gameMusic, musicThemeForGame } from '../../lib/gameMusic';
import type {
  BetRecord,
  ClientLudoMatch,
  ClientUser,
  GameHouseEdges,
  GameType,
  LudoLobbySummary,
  RainConfig,
  SiteSettings,
  WalletType,
} from '../../types';
import { formatCryptoAmount } from '../CryptoIcon';
import { OriginalsDiceGame } from './originals/OriginalsDiceGame';
import { OriginalsSingleShotGame } from './originals/OriginalsSingleShotGame';
import { OriginalsStepwiseGame } from './originals/OriginalsStepwiseGame';
import { LudoGame } from './LudoGame';
import { PokerGame } from './poker/PokerGame';
import { AutoBetPanel } from './AutoBetPanel';
import { GameSpeedBar } from './GameSpeedBar';
import { WagerMiniStrip } from '../WagerProgress';
import { BrandIntro } from '../BrandIntro';
import { GoLiveButton } from '../LiveStreamsPanel';
import {
  accumulateGameSessionStats,
  createEmptyGameSessionStats,
} from './gameSession';

const DEFAULT_GAME_HOUSE_EDGES: Record<GameType, number> = {
  ludo: 2,
  poker: 0,
  originals_dice: 1,
  originals_ox: 1,
  pc_casino: 3.5,
  pc_sports: 5,
  hd_sports: 5,
  ...ALL_KIT_EDGES,
};

const GOLD_ICON_BG = 'bg-amber-500/15 text-amber-300 border border-amber-500/25';

export const GAME_META: Record<GameType, { label: string; icon: LucideIcon; iconBg: string }> = {
  ludo: { label: 'PvP Ludo', icon: Swords, iconBg: 'bg-gradient-to-br from-cyan-500 to-emerald-500 text-stone-950' },
  poker: {
    label: 'PvP Poker',
    icon: Spade,
    iconBg: 'bg-gradient-to-br from-emerald-500 via-teal-500 to-amber-400 text-stone-950',
  },
  originals_dice: { label: 'Dice', icon: Dices, iconBg: GOLD_ICON_BG },
  originals_ox: { label: 'Ox Originals', icon: Dices, iconBg: GOLD_ICON_BG },
  pc_casino: { label: 'SUPERGINALS', icon: Dices, iconBg: GOLD_ICON_BG },
  pc_sports: { label: 'Sportsbook', icon: Trophy, iconBg: GOLD_ICON_BG },
  hd_sports: { label: 'HourDrop Sportsbook', icon: Trophy, iconBg: GOLD_ICON_BG },
  ...(Object.fromEntries(
    [...SINGLE_SHOT_GAMES, ...STEPWISE_GAMES].map((g) => [
      g.appGame,
      {
        label: g.label,
        icon: HOURGINALS_BY_APP_GAME[g.appGame]?.icon ?? Dices,
        iconBg: GOLD_ICON_BG,
      },
    ])
  ) as Record<OriginalsAppGame, { label: string; icon: LucideIcon; iconBg: string }>),
};

interface GameWindowProps {
  game: GameType;
  user: ClientUser | null;
  siteSettings?: SiteSettings;
  rates: RainConfig['rates'];
  gameHouseEdges?: GameHouseEdges;
  walletType: WalletType;
  ludoLobbies?: LudoLobbySummary[];
  latestLudoMatch?: ClientLudoMatch | null;
  pokerRefreshTick?: number;
  initialPokerJoinCode?: string | null;
  disableEscapeClose?: boolean;
  onWalletTypeChange: (w: WalletType) => void;
  onLobbiesUpdated?: (lobbies: LudoLobbySummary[]) => void;
  onUserUpdate: (u: ClientUser) => void;
  onBetCompleted: (b: BetRecord) => void;
  onRequireAuth: () => void;
  onOpenProvablyFair?: (bet?: BetRecord | null) => void;
  onClose: () => void;
  /** Rendered inside a floating frame: fills the frame, no body scroll lock, no Back/Close. */
  embedded?: boolean;
}

export function GameWindow({
  game,
  user,
  siteSettings,
  rates,
  gameHouseEdges,
  walletType,
  ludoLobbies = [],
  latestLudoMatch = null,
  pokerRefreshTick = 0,
  initialPokerJoinCode = null,
  disableEscapeClose = false,
  onWalletTypeChange,
  onLobbiesUpdated,
  onUserUpdate,
  onBetCompleted,
  onRequireAuth,
  onOpenProvablyFair,
  onClose,
  embedded = false,
}: GameWindowProps) {
  const [muted, setMuted] = useState(soundFX.muted);
  const [sessionStats, setSessionStats] = useState(createEmptyGameSessionStats);
  const seenBetIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    seenBetIdsRef.current = new Set();
    setSessionStats(createEmptyGameSessionStats());
  }, [game]);

  const handleBetCompleted = useCallback(
    (bet: BetRecord) => {
      if (bet.id && seenBetIdsRef.current.has(bet.id)) return;
      if (bet.id) seenBetIdsRef.current.add(bet.id);
      setSessionStats((previous) => accumulateGameSessionStats(previous, bet));
      onBetCompleted(bet);
    },
    [onBetCompleted]
  );

  useEffect(() => {
    if (embedded) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [embedded]);

  useEffect(() => {
    if (disableEscapeClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [disableEscapeClose, onClose]);

  // Background music for the open game (starts after the first tap if the browser blocks autoplay).
  useEffect(() => {
    gameMusic.play(musicThemeForGame(game));
    return () => gameMusic.stop();
  }, [game]);

  const toggleMute = () => {
    soundFX.muted = !soundFX.muted;
    setMuted(soundFX.muted);
  };

  const meta = GAME_META[game];
  const GameIcon = meta.icon;
  const edge = gameHouseEdges?.[game] ?? DEFAULT_GAME_HOUSE_EDGES[game];
  const isDisabled = Boolean(siteSettings?.disabledGames?.includes(game));
  const isAutoBetUnsupported =
    game === 'ludo' || game === 'poker';
  const autoBetUnsupportedReason =
    game === 'ludo'
      ? 'PvP Ludo needs manual rolls and moves. Live session stats track completed matches.'
      : game === 'poker'
        ? 'PvP Poker is live multiplayer at real tables and tournaments.'
        : undefined;

  const selectedBalance = user
    ? walletType === 'bonus'
      ? user.bonusBalanceUsdt || 0
      : walletType === 'rain'
        ? user.rainBalanceUsdt || 0
        : user.balances.USDT || 0
    : 0;

  const walletConfig =
    walletType === 'rain'
      ? {
          label: 'Rain Wallet',
          Icon: CloudRain,
          className:
            'bg-cyan-500/10 border-cyan-500/40 text-cyan-800 dark:text-cyan-200',
          iconClass: 'text-cyan-600 dark:text-cyan-400',
        }
      : walletType === 'bonus'
        ? {
            label: 'Bonus Wallet',
            Icon: Gift,
            className:
              'bg-violet-500/10 border-violet-500/40 text-violet-800 dark:text-violet-200',
            iconClass: 'text-violet-600 dark:text-violet-400',
          }
        : {
            label: 'Main Wallet',
            Icon: Wallet,
            className:
              'bg-emerald-500/10 border-emerald-500/40 text-emerald-800 dark:text-emerald-200',
            iconClass: 'text-emerald-600 dark:text-emerald-400',
          };

  const SelectedWalletIcon = walletConfig.Icon;

  return (
    <div
      className={`game-engine-shell ${
        embedded ? 'absolute inset-0 overflow-auto overscroll-contain [overflow-anchor:none]' : 'fixed inset-0 z-[45] overflow-y-auto animate-fade-up'
      } bg-[var(--valence-bg)] dark:bg-night-950 flex flex-col`}
      role="dialog"
      aria-modal={embedded ? undefined : true}
      aria-label={`${meta.label} game window`}
      data-live-stream-target={meta.label}
    >
      {!embedded && <BrandIntro key={`intro-${game}`} variant="cover" seenKey={`game:${game}`} label={meta.label} />}
      <div className="game-engine-atmosphere" aria-hidden="true">
        <div className={`game-engine-orb game-engine-orb-a ${meta.iconBg}`} />
        <div className={`game-engine-orb game-engine-orb-b ${meta.iconBg}`} />
        <div className="game-engine-grid" />
      </div>
      <div className="game-engine-scanline" aria-hidden="true" />

      {/* Minimal Dedicated Window Header */}
      <header className="sticky top-0 z-20 h-14 px-3 sm:px-6 border-b border-stone-200 dark:border-[var(--hd-line)] bg-white/90 dark:bg-night-925/90 backdrop-blur-md flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          {!embedded && (
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-night-850 dark:hover:bg-night-750 border border-stone-200 dark:border-[var(--hd-line)] text-xs font-semibold text-stone-800 dark:text-stone-200 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
          )}

          <div className="flex items-center gap-2 min-w-0">
            <div
              className={`w-7 h-7 rounded-lg ${meta.iconBg} flex items-center justify-center shrink-0 shadow-xs animate-scale-breathe`}
            >
              <GameIcon className="w-3.5 h-3.5" />
            </div>
            <h1 className="font-display text-sm sm:text-base font-bold text-stone-950 dark:text-white truncate">
              {meta.label}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {user ? (
            <div
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium whitespace-nowrap shrink-0 ${walletConfig.className}`}
              title="Active selected wallet balance"
            >
              <SelectedWalletIcon className={`w-3.5 h-3.5 shrink-0 ${walletConfig.iconClass}`} />
              <span className="hidden sm:inline">{walletConfig.label}</span>
              <span className="font-mono tabular-nums font-bold">
                {formatCryptoAmount(selectedBalance, 'USDT')} USDT
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={onRequireAuth}
              className="px-3.5 py-1.5 rounded-lg bg-gradient-to-b from-amber-300 to-amber-500 hover:brightness-105 text-stone-950 font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer transition-all"
            >
              Sign In to Play
            </button>
          )}

          {user && <GoLiveButton game={meta.label} />}

          {onOpenProvablyFair && (
            <button
              type="button"
              onClick={() => onOpenProvablyFair(null)}
              className="hidden p-2 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-night-850 dark:hover:bg-night-750 border border-stone-200 dark:border-[var(--hd-line)] text-stone-700 dark:text-stone-300 cursor-pointer transition-colors sm:inline-flex items-center gap-1.5"
              title="Provably Fair & Seed Verification"
              aria-label="Open provably fair verification"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
              <span className="hidden lg:inline text-xs font-semibold">Provably Fair</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleMute}
            className="p-2 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-night-850 dark:hover:bg-night-750 border border-stone-200 dark:border-[var(--hd-line)] text-stone-700 dark:text-stone-300 cursor-pointer transition-colors"
            title={muted ? 'Unmute sounds' : 'Mute sounds'}
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-rose-500" />
            ) : (
              <Volume2 className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
            )}
          </button>

          {!embedded && (
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-night-850 dark:hover:bg-night-750 border border-stone-200 dark:border-[var(--hd-line)] text-stone-600 dark:text-stone-400 hover:text-stone-950 dark:hover:text-white cursor-pointer transition-colors"
            title="Close game window"
            aria-label="Close game window"
          >
            <X className="w-4 h-4" />
          </button>
          )}
        </div>
      </header>

      {game !== 'poker' && game !== 'ludo' && (
        <div className="px-3 pt-2 sm:px-6">
          <GameSpeedBar />
        </div>
      )}

      {/* Focused Game Panel Container */}
      <main
        className={`relative z-10 flex-1 flex flex-col justify-center ${
          game === 'poker' ? 'p-2.5 sm:p-4' : 'p-3 sm:p-6'
        }`}
      >
        <div className="w-full max-w-6xl mx-auto space-y-3">
          {isDisabled && (
            <div className="rounded-xl border border-amber-500/45 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
              {user?.isAdmin
                ? `This game (${meta.label}) is paused for players. Admin preview active.`
                : `This game (${meta.label}) is temporarily paused by site administrators.`}
            </div>
          )}

          <WagerMiniStrip user={user} />

          {game !== 'poker' && (
            <AutoBetPanel
              gameLabel={meta.label}
              balance={selectedBalance}
              userSignedIn={Boolean(user)}
              onRequireAuth={onRequireAuth}
              unsupported={isAutoBetUnsupported}
              unsupportedReason={autoBetUnsupportedReason}
              sessionStats={sessionStats}
              completedRounds={sessionStats.rounds}
            />
          )}

          <div key={game} className="animate-game-pop game-engine-content">
            {game === 'originals_dice' && (
              <OriginalsDiceGame
                user={user}
                rates={rates}
                houseEdge={edge}
                walletType={walletType}
                onWalletTypeChange={onWalletTypeChange}
                onUserUpdate={onUserUpdate}
                onBetCompleted={handleBetCompleted}
                onRequireAuth={onRequireAuth}
              />
            )}
            {SINGLE_SHOT_APP_GAMES.includes(game as SingleShotAppGame) && (
              <OriginalsSingleShotGame
                kitId={SINGLE_SHOT_GAMES.find((g) => g.appGame === game)!.kitId}
                user={user}
                rates={rates}
                houseEdge={edge}
                walletType={walletType}
                onWalletTypeChange={onWalletTypeChange}
                onUserUpdate={onUserUpdate}
                onBetCompleted={handleBetCompleted}
                onRequireAuth={onRequireAuth}
                onExit={onClose}
              />
            )}
            {STEPWISE_GAMES.some((g) => g.appGame === game) && (
              <OriginalsStepwiseGame
                kitId={STEPWISE_GAMES.find((g) => g.appGame === game)!.kitId}
                user={user}
                rates={rates}
                houseEdge={edge}
                walletType={walletType}
                onWalletTypeChange={onWalletTypeChange}
                onUserUpdate={onUserUpdate}
                onBetCompleted={handleBetCompleted}
                onRequireAuth={onRequireAuth}
                onExit={onClose}
              />
            )}
            {game === 'poker' && (
              <PokerGame
                user={user}
                pokerRefreshTick={pokerRefreshTick}
                initialJoinCode={initialPokerJoinCode}
                onUserUpdate={onUserUpdate}
                onRequireAuth={onRequireAuth}
              />
            )}
            {game === 'ludo' && (
              <LudoGame
                user={user}
                houseEdge={edge}
                walletType={walletType}
                ludoLobbies={ludoLobbies}
                latestLudoMatch={latestLudoMatch}
                onWalletTypeChange={onWalletTypeChange}
                onLobbiesUpdated={onLobbiesUpdated || (() => undefined)}
                onUserUpdate={onUserUpdate}
                onBetCompleted={handleBetCompleted}
                onRequireAuth={onRequireAuth}
                onExit={onClose}
              />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
