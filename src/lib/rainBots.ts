/** Admin-controlled bot joiners for Balance Rain and Wager Rain (configured separately). */
export type RainBotKind = 'balance' | 'wager';

export interface RainBotConfigLike {
  botBalanceRainMinCount?: number;
  botBalanceRainMaxCount?: number;
  botBalanceRainShareMinUsd?: number;
  botBalanceRainShareMaxUsd?: number;
  botWagerRainMinCount?: number;
  botWagerRainMaxCount?: number;
  botWagerRainShareMinUsd?: number;
  botWagerRainShareMaxUsd?: number;
}

export interface RainBotSettings {
  minCount: number;
  maxCount: number;
  shareMinUsd: number;
  shareMaxUsd: number;
}

export const RAIN_BOT_DEFAULTS: Record<RainBotKind, RainBotSettings> = {
  balance: { minCount: 10, maxCount: 15, shareMinUsd: 0.2, shareMaxUsd: 0.7 },
  wager: { minCount: 10, maxCount: 15, shareMinUsd: 0.2, shareMaxUsd: 0.7 },
};

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

export function resolveRainBotSettings(cfg: RainBotConfigLike | undefined, kind: RainBotKind): RainBotSettings {
  const d = RAIN_BOT_DEFAULTS[kind];
  const p = kind === 'balance' ? 'botBalanceRain' : 'botWagerRain';
  const c = (cfg || {}) as Record<string, unknown>;
  const minCount = Math.max(0, Math.min(200, Math.round(num(c[`${p}MinCount`], d.minCount))));
  const maxCount = Math.max(minCount, Math.min(200, Math.round(num(c[`${p}MaxCount`], d.maxCount))));
  const shareMinUsd = Math.max(0, Math.min(1000, num(c[`${p}ShareMinUsd`], d.shareMinUsd)));
  const shareMaxUsd = Math.max(shareMinUsd, Math.min(1000, num(c[`${p}ShareMaxUsd`], d.shareMaxUsd)));
  return { minCount, maxCount, shareMinUsd, shareMaxUsd };
}

export function pickRainBotCount(s: RainBotSettings, rand = Math.random): number {
  return s.minCount + Math.floor(rand() * (s.maxCount - s.minCount + 1));
}

export function pickRainBotShareUsd(s: RainBotSettings, rand = Math.random): number {
  return Number((s.shareMinUsd + rand() * (s.shareMaxUsd - s.shareMinUsd)).toFixed(2));
}
