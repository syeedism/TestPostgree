import { useState } from 'react';
import { gameDisplayName } from '../../lib/betDisplay';
import { ALL_KIT_EDGES } from '../../lib/originalsSingleShot';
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
import { HOURGINALS_CATEGORIES, HOURGINALS_GAMES, type HourginalsCategory } from '../../data/hourginals';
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
  ludo: 2,
  poker: 0,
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
  const [category, setCategory] = useState<'all' | HourginalsCategory>('all');
  const [query, setQuery] = useState('');
  const visibleGames = HOURGINALS_GAMES.filter(
    (g) =>
      (category === 'all' || g.category === category) &&
      g.name.toLowerCase().includes(query.trim().toLowerCase())
  );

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
            HOURGINALS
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
            {HOURGINALS_GAMES.length} HOURGINALS.
            <br />
            Provably Fair.
          </h2>
          <p className="text-sm text-[#A39A8C] leading-relaxed">
            Every multiplier, animation and payout is calibrated and server-verified, wrapped in a
            smoked espresso and brushed gold arcade.
          </p>
          <div className="flex flex-wrap gap-2.5">
            {(['crash', 'plinko'] as const).map((id) => {
              const target = HOURGINALS_GAMES.find((g) => g.id === id)?.appGame;
              const label = HOURGINALS_GAMES.find((g) => g.id === id)?.name ?? id;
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

      {/* HOURGINALS lobby */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1 rounded-xl border border-[#302C26] bg-[#1A1815] p-1">
            {HOURGINALS_CATEGORIES.map((c) => {
              const count =
                c.id === 'all'
                  ? HOURGINALS_GAMES.length
                  : HOURGINALS_GAMES.filter((g) => g.category === (c.id as HourginalsCategory)).length;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategory(c.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    category === c.id
                      ? 'bg-[#2C2823] text-white'
                      : 'text-[#A39A8C] hover:text-white'
                  }`}
                >
                  {c.label} {c.id === 'all' ? count : ''}
                </button>
              );
            })}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#787064] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${HOURGINALS_GAMES.length} HOURGINALS...`}
              className="w-full rounded-xl bg-[#1A1815] border border-[#302C26] focus:border-[#E5A93C] pl-9 pr-3 py-2 text-xs text-white placeholder:text-[#787064] outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
          {visibleGames.map((game, index) => {
            const Icon = game.icon;
            const appGame = game.appGame;
            const isPaused = appGame ? Boolean(siteSettings?.disabledGames?.includes(appGame)) : false;
            const locked = !appGame || (isPaused && !user?.isAdmin);
            const rtp = appGame ? `${(100 - getEdge(appGame)).toFixed(1)}%` : game.rtp;
            return (
              <button
                key={game.id}
                type="button"
                disabled={locked}
                onClick={() => appGame && openGame(appGame)}
                style={{ animationDelay: `${index * 25}ms` }}
                className={`group relative overflow-hidden text-left rounded-xl border border-[#302C26] bg-[#1A1815] animate-card-enter transition-colors ${
                  locked ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:border-[#E5A93C]/50'
                }`}
              >
                <div className="relative h-28 sm:h-32 bg-[radial-gradient(circle_at_50%_40%,#2A241B_0%,#1A1815_70%)] flex items-center justify-center overflow-hidden">
                  {game.image ? (
                    <img src={game.image} alt="" className="absolute inset-0 w-full h-full object-cover" />
                  ) : (
                    <Icon className="w-10 h-10 text-[#E5A93C]/80 transition-transform duration-200 group-hover:scale-110" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#1A1815] via-transparent to-transparent" />
                  {!appGame && (
                    <span className="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-[#11100E]/85 border border-[#302C26] text-[10px] font-mono text-[#A39A8C]">
                      Coming soon
                    </span>
                  )}
                  {isPaused && (
                    <span className="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-[#11100E]/85 border border-[#E55B4D]/40 text-[10px] font-mono text-[#E55B4D]">
                      Paused
                    </span>
                  )}
                </div>
                <div className="p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-semibold text-white truncate">{game.name}</span>
                    <span className="font-mono text-[11px] text-[#E5A93C] tabular-nums shrink-0">{rtp}</span>
                  </div>
                  <div className="text-[11px] font-mono text-[#A39A8C] mt-0.5 truncate">
                    Max {game.maxMultiplier}
                  </div>
                </div>
              </button>
            );
          })}
          {visibleGames.length === 0 && (
            <div className="col-span-full py-10 text-center text-sm text-[#A39A8C]">
              No games match your search.
            </div>
          )}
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
