import { useState } from 'react';
import { gameDisplayName } from '../../lib/betDisplay';
import { ALL_KIT_EDGES, SINGLE_SHOT_GAMES, STEPWISE_GAMES } from '../../lib/originalsSingleShot';
import {
  ArrowRight,
  Dices,
  Gem,
  Grid3X3,
  Rocket,
  Search,
  ShieldCheck,
  Spade,
  TrendingUp,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { soundFX } from '../../lib/sound';
import aurumHeroImg from '../../assets/images/aurum_hero_banner_1797763246171.jpg';
import { ORIGINALS_CATALOG, type GameCategory } from '../../data/originalsCatalog';
import type {
  BetRecord,
  ClientUser,
  GameHouseEdges,
  GameType,
  PromoBannerConfig,
  RainConfig,
  SiteSettings,
  WalletType,
} from '../../types';
import { CurrencyBadge, formatCryptoAmount } from '../CryptoIcon';
import { PlayerAvatar } from '../PlayerAvatar';

const DEFAULT_GAME_HOUSE_EDGES: Record<GameType, number> = {
  mines: 1,
  dice: 1,
  tower: 1,
  blackjack: 0.5,
  baccarat: 1,
  limbo: 1,
  keno: 1,
  crash: 1,
  slide: 1,
  color_game: 1,
  sands_of_amun: 1,
  ludo: 2,
  poker: 0,
  aurelia_keno: 1.5,
  aurelia_tower: 1,
  chrono_drop: 1,
  coin_flip: 1,
  target_drop: 2,
  originals_dice: 1,
  ...ALL_KIT_EDGES,
};

interface GamesHubProps {
  user: ClientUser | null;
  siteSettings?: SiteSettings;
  rates?: RainConfig['rates'];
  gameHouseEdges?: GameHouseEdges;
  promoBanners?: PromoBannerConfig[];
  recentBets: BetRecord[];
  activeGame?: GameType;
  walletType?: WalletType;
  onWalletTypeChange?: (w: WalletType) => void;
  onSelectGame?: (game: GameType) => void;
  onLaunchGame?: (game: GameType) => void;
  onUserUpdate?: (u: ClientUser) => void;
  onBetCompleted?: (b: BetRecord) => void;
  onRequireAuth?: () => void;
  onNavigateSection?: (s: 'home' | 'games' | 'rain' | 'wallet' | 'security') => void;
  onOpenFairness: (bet: BetRecord | null) => void;
}

const KIT_CATEGORY_STYLES: Record<
  GameCategory,
  { icon: typeof Gem; iconWrap: string }
> = {
  Instant: {
    icon: Rocket,
    iconWrap: 'bg-gradient-to-br from-orange-400 to-amber-500 text-slate-950',
  },
  'Grid & Board': {
    icon: Grid3X3,
    iconWrap: 'bg-gradient-to-br from-emerald-400 to-teal-500 text-slate-950',
  },
  'Table & Cards': {
    icon: Spade,
    iconWrap: 'bg-gradient-to-br from-violet-500 to-fuchsia-600 text-white',
  },
  'Crash & Curve': {
    icon: TrendingUp,
    iconWrap: 'bg-gradient-to-br from-orange-500 to-red-600 text-white',
  },
  Arcade: {
    icon: Dices,
    iconWrap: 'bg-gradient-to-br from-cyan-400 to-sky-500 text-slate-950',
  },
};

const KIT_DICE_STYLE = {
  icon: Dices,
  iconWrap: 'bg-gradient-to-br from-amber-400 via-orange-500 to-red-600 text-stone-950',
};

/** Originals Kit games wired to the server bet flow, keyed by kit game id. */
const KIT_GAME_ROUTES: Record<string, GameType> = {
  dice: 'originals_dice',
  ...Object.fromEntries([...SINGLE_SHOT_GAMES, ...STEPWISE_GAMES].map((g) => [g.kitId, g.appGame])),
};

export function GamesHub({
  user,
  siteSettings,
  gameHouseEdges,
  recentBets,
  onSelectGame,
  onLaunchGame,
  onOpenFairness,
}: GamesHubProps) {
  const [muted, setMuted] = useState(soundFX.muted);

  const getEdge = (game: GameType) =>
    gameHouseEdges?.[game] ?? DEFAULT_GAME_HOUSE_EDGES[game];

  const toggleMute = () => {
    soundFX.muted = !soundFX.muted;
    setMuted(soundFX.muted);
  };

  const openGame = (id: GameType) => {
    if (onLaunchGame) {
      onLaunchGame(id);
    } else if (onSelectGame) {
      onSelectGame(id);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up max-w-6xl mx-auto pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-mono text-amber-600 dark:text-amber-400 font-semibold">
            Provably Fair Originals
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-stone-950 dark:text-white tracking-tight">
            Casino
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleMute}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-stone-100 dark:bg-[#1A1815] dark:hover:bg-[#23201C] border border-stone-200 dark:border-amber-500/[0.14] text-xs font-medium text-stone-700 dark:text-stone-300 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            {muted ? (
              <VolumeX className="w-3.5 h-3.5 text-rose-500" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
            )}
            <span>{muted ? 'Muted' : 'Sound On'}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenFairness(null)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-stone-100 dark:bg-[#1A1815] dark:hover:bg-[#23201C] border border-stone-200 dark:border-amber-500/[0.14] text-xs font-medium text-stone-800 dark:text-stone-200 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>Provably Fair</span>
          </button>
        </div>
      </div>

      {/* Aurum hero banner */}
      <div className="relative overflow-hidden rounded-2xl border border-[#302C26] bg-[#1A1815] min-h-[220px]">
        <img
          src={aurumHeroImg}
          alt=""
          aria-hidden="true"
          className="absolute inset-y-0 right-0 h-full w-full sm:w-3/5 object-cover object-center opacity-70 sm:opacity-100"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#1A1815] via-[#1A1815]/85 to-transparent"
        />
        <div className="relative z-10 p-6 sm:p-9 max-w-xl space-y-4">
          <h2 className="font-display text-3xl sm:text-4xl font-semibold leading-[1.05] tracking-tight text-[#F4F0E8]">
            {ORIGINALS_CATALOG.length} Originals.
            <br />
            Provably Fair.
          </h2>
          <p className="text-sm text-[#A39A8C] leading-relaxed">
            Every multiplier, animation and payout is calibrated and server-verified, wrapped in a
            smoked espresso and brushed gold arcade.
          </p>
          <div className="flex flex-wrap gap-2.5">
            {(['crash', 'plinko'] as const).map((id) => {
              const target = KIT_GAME_ROUTES[id];
              const label = ORIGINALS_CATALOG.find((g) => g.id === id)?.name ?? id;
              if (!target) return null;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => openGame(target)}
                  className={`px-4 py-2.5 rounded-lg text-sm font-semibold cursor-pointer transition-colors ${
                    id === 'crash'
                      ? 'bg-[#E5A93C] hover:bg-[#F4C364] text-[#11100E]'
                      : 'bg-[#23201C] hover:bg-[#2C2823] border border-[#302C26] text-[#F4F0E8]'
                  }`}
                >
                  {id === 'crash' ? `Play ${label}` : `Open ${label}`}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Originals catalog */}
      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-stone-950 dark:text-white">
            Originals
          </h2>
          <span className="text-[11px] font-mono text-stone-500 dark:text-stone-400">
            {ORIGINALS_CATALOG.length} games
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
          {ORIGINALS_CATALOG.map((game, index) => {
            const appGame = KIT_GAME_ROUTES[game.id];
            const style =
              appGame === 'originals_dice'
                ? KIT_DICE_STYLE
                : KIT_CATEGORY_STYLES[game.category];
            const Icon = style.icon;
            const isPaused = appGame ? Boolean(siteSettings?.disabledGames?.includes(appGame)) : false;
            const rtp = appGame ? (100 - getEdge(appGame)).toFixed(1) : game.rtp.toFixed(1);
            const locked = !appGame || (isPaused && !user?.isAdmin);
            return (
              <button
                key={game.id}
                type="button"
                disabled={locked}
                onClick={() => appGame && openGame(appGame)}
                style={{ animationDelay: `${index * 30}ms` }}
                className={`group text-left rounded-xl border border-stone-200 dark:border-amber-500/[0.14] bg-white dark:bg-[#1A1815] p-4 flex flex-col justify-between gap-4 valence-card-hover animate-card-enter transition-colors ${
                  appGame ? 'hover:border-amber-500/50 dark:hover:border-amber-400/50' : 'opacity-60'
                } ${locked ? 'cursor-not-allowed' : 'cursor-pointer'}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-3 group-focus-visible:scale-110 shadow-xs ${style.iconWrap}`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <span
                    className={`font-mono tabular-nums text-[11px] font-medium ${
                      isPaused
                        ? 'text-red-600 dark:text-red-400'
                        : appGame
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-stone-500 dark:text-stone-400'
                    }`}
                  >
                    {isPaused ? 'Paused' : appGame ? `${rtp}% RTP` : 'Soon'}
                  </span>
                </div>

                <div>
                  <div className="font-display text-sm font-bold text-stone-950 dark:text-white flex items-center justify-between gap-2">
                    <span className="truncate">{game.name}</span>
                    {appGame ? (
                      <ArrowRight className="w-3.5 h-3.5 text-stone-400 group-hover:text-amber-500 group-hover:translate-x-0.5 transition-all shrink-0" />
                    ) : null}
                  </div>
                  <div className="text-xs font-mono text-stone-500 dark:text-stone-400 mt-0.5 truncate">
                    {game.category} · {game.volatility}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Provably Fair Bets Verifier */}
      <div className="bg-white dark:bg-[#1A1815] border border-stone-200 dark:border-amber-500/[0.14] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-stone-200 dark:border-amber-500/[0.12] flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-stone-950 dark:text-white">
            Live Provably Fair Bets
          </h2>
          <span className="text-xs text-stone-500 dark:text-stone-400">
            Click any bet to verify cryptographic proof
          </span>
        </div>

        {recentBets.length === 0 ? (
          <div className="p-8 text-center text-sm text-stone-500 dark:text-stone-400">
            No bets recorded yet. Open any game above to place a wager.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-stone-200 dark:border-amber-500/[0.12] text-[11px] font-medium text-stone-500 dark:text-stone-400 bg-stone-50/70 dark:bg-[#11100E]">
                  <th className="py-2.5 px-4">Game</th>
                  <th className="py-2.5 px-4">Player</th>
                  <th className="py-2.5 px-4 text-right">Wager</th>
                  <th className="py-2.5 px-4 text-right">Multiplier</th>
                  <th className="py-2.5 px-4 text-right">Payout</th>
                  <th className="py-2.5 px-4">Outcome</th>
                  <th className="py-2.5 px-4 text-right">Proof</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200 dark:divide-amber-500/[0.08] text-xs">
                {recentBets.slice(0, 20).map((b) => (
                  <tr
                    key={b.id}
                    className="hover:bg-stone-50 dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="py-2.5 px-4 font-medium capitalize text-stone-900 dark:text-stone-200">
                      {gameDisplayName(b.game)}
                      {b.walletType === 'rain' && (
                        <span className="ml-1.5 text-[10px] font-mono text-cyan-600 dark:text-cyan-400">
                          · Rain
                        </span>
                      )}
                      {b.walletType === 'bonus' && (
                        <span className="ml-1.5 text-[10px] font-mono text-violet-600 dark:text-violet-400">
                          · Bonus
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-stone-700 dark:text-stone-300">
                      <span className="inline-flex items-center gap-2">
                        <PlayerAvatar username={b.username} avatarUrl={b.avatarUrl} size="xs" />
                        <span className="truncate max-w-[140px]">{b.username}</span>
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-stone-800 dark:text-stone-200">
                      <span className="inline-flex items-center justify-end gap-1.5">
                        <CurrencyBadge currency="USDT" size="sm" />
                        {formatCryptoAmount(b.betAmount, 'USDT')} USDT
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-stone-700 dark:text-stone-300">
                      {b.multiplier.toFixed(2)}x
                      {b.qualifiesForWager && (
                        <span
                          className="ml-1 text-[10px] text-emerald-600 dark:text-emerald-400"
                          title="Counted toward wager playthrough"
                        >
                          ✓
                        </span>
                      )}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono tabular-nums font-medium ${
                        b.won
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : b.multiplier === 1
                            ? 'text-cyan-600 dark:text-cyan-300'
                            : 'text-stone-500 dark:text-stone-400'
                      }`}
                    >
                      {formatCryptoAmount(b.payoutAmount, 'USDT')} USDT
                    </td>
                    <td className="py-2.5 px-4 text-stone-600 dark:text-stone-400 max-w-[220px] truncate">
                      {b.summary}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenFairness(b)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-stone-100 hover:bg-amber-400 hover:text-stone-950 dark:bg-[#23201C] dark:hover:bg-amber-400 border border-stone-200 dark:border-amber-500/[0.14] text-[11px] font-medium text-amber-700 dark:text-amber-300 dark:hover:text-stone-950 cursor-pointer transition-colors"
                      >
                        <Search className="w-3 h-3" />
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
