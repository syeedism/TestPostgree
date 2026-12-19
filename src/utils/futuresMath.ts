export type FuturesSide = 'long' | 'short';
export type FuturesTimeframe = '15s' | '1m' | '5m' | '15m' | '1h';

export interface FuturesMarket {
  id: string;
  symbol: string; // e.g. BTCUSDT
  base: string; // e.g. BTC
  quote: string; // e.g. USDT
  name: string;
  pairLabel: string; // e.g. BTC/USDT
  maxLeverage: number;
  priceDecimals: number;
  qtyDecimals: number;
  fallbackPrice: number;
  volatility: number; // micro-tick volatility for offline fallback
  coinbasePair: string;
}

export const FUTURES_MAX_LEVERAGE = 1000;

export const FUTURES_TAKER_FEE_RATE = 0.0002; // 0.02% per side on notional

export const FUTURES_MARKETS: FuturesMarket[] = [
  {
    id: 'btc',
    symbol: 'BTCUSDT',
    base: 'BTC',
    quote: 'USDT',
    name: 'Bitcoin',
    pairLabel: 'BTC/USDT',
    maxLeverage: 1000,
    priceDecimals: 2,
    qtyDecimals: 5,
    fallbackPrice: 97420.5,
    volatility: 0.00038,
    coinbasePair: 'BTC-USD',
  },
  {
    id: 'eth',
    symbol: 'ETHUSDT',
    base: 'ETH',
    quote: 'USDT',
    name: 'Ethereum',
    pairLabel: 'ETH/USDT',
    maxLeverage: 1000,
    priceDecimals: 2,
    qtyDecimals: 4,
    fallbackPrice: 3482.4,
    volatility: 0.00048,
    coinbasePair: 'ETH-USD',
  },
  {
    id: 'sol',
    symbol: 'SOLUSDT',
    base: 'SOL',
    quote: 'USDT',
    name: 'Solana',
    pairLabel: 'SOL/USDT',
    maxLeverage: 1000,
    priceDecimals: 2,
    qtyDecimals: 3,
    fallbackPrice: 214.65,
    volatility: 0.00062,
    coinbasePair: 'SOL-USD',
  },
  {
    id: 'bnb',
    symbol: 'BNBUSDT',
    base: 'BNB',
    quote: 'USDT',
    name: 'BNB',
    pairLabel: 'BNB/USDT',
    maxLeverage: 1000,
    priceDecimals: 2,
    qtyDecimals: 3,
    fallbackPrice: 698.3,
    volatility: 0.00044,
    coinbasePair: 'BNB-USD',
  },
  {
    id: 'doge',
    symbol: 'DOGEUSDT',
    base: 'DOGE',
    quote: 'USDT',
    name: 'Dogecoin',
    pairLabel: 'DOGE/USDT',
    maxLeverage: 1000,
    priceDecimals: 5,
    qtyDecimals: 0,
    fallbackPrice: 0.3642,
    volatility: 0.00075,
    coinbasePair: 'DOGE-USD',
  },
  {
    id: 'xrp',
    symbol: 'XRPUSDT',
    base: 'XRP',
    quote: 'USDT',
    name: 'XRP',
    pairLabel: 'XRP/USDT',
    maxLeverage: 1000,
    priceDecimals: 4,
    qtyDecimals: 1,
    fallbackPrice: 2.418,
    volatility: 0.00068,
    coinbasePair: 'XRP-USD',
  },
];

export const TIMEFRAME_MS: Record<FuturesTimeframe, number> = {
  '15s': 15_000,
  '1m': 60_000,
  '5m': 300_000,
  '15m': 900_000,
  '1h': 3_600_000,
};

export interface Candle {
  time: number; // unix ms open time
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface FuturesPosition {
  id: string;
  marketId: string;
  pairLabel: string;
  base: string;
  side: FuturesSide;
  margin: number; // USD collateral locked
  leverage: number; // 1..1000
  notional: number; // margin * leverage
  size: number; // base asset quantity
  entryPrice: number;
  liquidationPrice: number;
  openFee: number;
  takeProfit: number | null;
  stopLoss: number | null;
  openedAt: number;
  nonce: number;
}

export interface FuturesTradeRecord {
  id: string;
  marketId: string;
  pairLabel: string;
  base: string;
  side: FuturesSide;
  margin: number;
  leverage: number;
  notional: number;
  size: number;
  entryPrice: number;
  exitPrice: number;
  realizedPnl: number;
  roePercent: number;
  payout: number;
  reason: 'manual' | 'tp' | 'sl' | 'liquidated';
  closedAt: string;
  nonce: number;
}

export function clampLeverage(leverage: number, maxLeverage = FUTURES_MAX_LEVERAGE): number {
  if (!Number.isFinite(leverage)) return 1;
  return Math.min(maxLeverage, Math.max(1, Math.round(leverage)));
}

export function calcNotional(margin: number, leverage: number): number {
  return Math.max(0, margin) * clampLeverage(leverage);
}

export function calcPositionSize(margin: number, leverage: number, entryPrice: number): number {
  if (entryPrice <= 0 || margin <= 0) return 0;
  return calcNotional(margin, leverage) / entryPrice;
}

export function calcOpenFee(margin: number, leverage: number, feeRate = FUTURES_TAKER_FEE_RATE): number {
  return calcNotional(margin, leverage) * feeRate;
}

/**
 * Tiered maintenance margin rate: tightens smoothly for ultra-high leverage
 * so 1000x positions remain genuinely tradable (~0.075% move to liquidation)
 * rather than instantly liquidating on entry.
 */
export function calcMaintenanceMarginRate(leverage: number): number {
  const lev = clampLeverage(leverage);
  if (lev >= 500) return 0.00025;
  if (lev >= 200) return 0.0008;
  if (lev >= 100) return 0.002;
  if (lev >= 50) return 0.004;
  return 0.005;
}

export function calcLiquidationPrice(
  side: FuturesSide,
  entryPrice: number,
  leverage: number
): number {
  if (entryPrice <= 0) return 0;
  const lev = clampLeverage(leverage);
  const mmr = calcMaintenanceMarginRate(lev);
  const moveFraction = Math.max(0.0002, 1 / lev - mmr);
  const raw =
    side === 'long'
      ? entryPrice * (1 - moveFraction)
      : entryPrice * (1 + moveFraction);
  return Math.max(0, raw);
}

export function calcBustDistancePercent(
  side: FuturesSide,
  entryPrice: number,
  liquidationPrice: number
): number {
  if (entryPrice <= 0) return 0;
  const dist =
    side === 'long'
      ? ((entryPrice - liquidationPrice) / entryPrice) * 100
      : ((liquidationPrice - entryPrice) / entryPrice) * 100;
  return Math.max(0, dist);
}

export function calcUnrealizedPnl(
  side: FuturesSide,
  entryPrice: number,
  markPrice: number,
  size: number
): number {
  if (entryPrice <= 0 || markPrice <= 0 || size <= 0) return 0;
  return side === 'long'
    ? (markPrice - entryPrice) * size
    : (entryPrice - markPrice) * size;
}

export function calcRoePercent(pnl: number, margin: number): number {
  if (margin <= 0) return 0;
  return (pnl / margin) * 100;
}

export function shouldLiquidate(
  side: FuturesSide,
  markPrice: number,
  liquidationPrice: number
): boolean {
  if (markPrice <= 0 || liquidationPrice <= 0) return false;
  return side === 'long'
    ? markPrice <= liquidationPrice
    : markPrice >= liquidationPrice;
}

export function checkTpSl(
  side: FuturesSide,
  markPrice: number,
  takeProfit: number | null,
  stopLoss: number | null
): 'tp' | 'sl' | null {
  if (markPrice <= 0) return null;
  if (takeProfit !== null && takeProfit > 0) {
    if (side === 'long' && markPrice >= takeProfit) return 'tp';
    if (side === 'short' && markPrice <= takeProfit) return 'tp';
  }
  if (stopLoss !== null && stopLoss > 0) {
    if (side === 'long' && markPrice <= stopLoss) return 'sl';
    if (side === 'short' && markPrice >= stopLoss) return 'sl';
  }
  return null;
}

export function calcSettlement(
  position: FuturesPosition,
  exitPrice: number,
  reason: FuturesTradeRecord['reason']
): { realizedPnl: number; roePercent: number; payout: number; multiplier: number; won: boolean } {
  if (reason === 'liquidated') {
    return {
      realizedPnl: -position.margin,
      roePercent: -100,
      payout: 0,
      multiplier: 0,
      won: false,
    };
  }
  const rawPnl = calcUnrealizedPnl(position.side, position.entryPrice, exitPrice, position.size);
  const clampedPnl = Math.max(-position.margin, rawPnl);
  const payout = Math.max(0, Math.round((position.margin + clampedPnl) * 100) / 100);
  const realizedPnl = Math.round((payout - position.margin) * 100) / 100;
  const roePercent = Math.round(calcRoePercent(realizedPnl, position.margin) * 100) / 100;
  const multiplier = position.margin > 0 ? Math.round((payout / position.margin) * 100) / 100 : 0;
  return {
    realizedPnl,
    roePercent,
    payout,
    multiplier,
    won: realizedPnl >= 0,
  };
}

export function aggregateTickIntoCandles(
  candles: Candle[],
  price: number,
  timestampMs: number,
  intervalMs: number,
  volumeDelta = 0.25,
  maxCandles = 96
): Candle[] {
  const bucketTime = Math.floor(timestampMs / intervalMs) * intervalMs;
  if (candles.length === 0) {
    return [
      {
        time: bucketTime,
        open: price,
        high: price,
        low: price,
        close: price,
        volume: Math.max(0.01, volumeDelta),
      },
    ];
  }

  const last = candles[candles.length - 1];
  if (last.time === bucketTime) {
    const updated: Candle = {
      ...last,
      high: Math.max(last.high, price),
      low: Math.min(last.low, price),
      close: price,
      volume: last.volume + Math.max(0, volumeDelta),
    };
    return [...candles.slice(0, -1), updated];
  }

  const next: Candle = {
    time: bucketTime,
    open: last.close,
    high: Math.max(last.close, price),
    low: Math.min(last.close, price),
    close: price,
    volume: Math.max(0.01, volumeDelta),
  };
  const combined = [...candles, next];
  return combined.length > maxCandles ? combined.slice(combined.length - maxCandles) : combined;
}

export function generateSeedCandles(
  basePrice: number,
  intervalMs: number,
  volatility: number,
  count = 80
): Candle[] {
  const now = Date.now();
  const currentBucket = Math.floor(now / intervalMs) * intervalMs;
  const candles: Candle[] = [];
  let price = basePrice * (1 - volatility * 8 * Math.sin(basePrice));

  for (let i = count - 1; i >= 0; i--) {
    const time = currentBucket - i * intervalMs;
    const open = price;
    // Smooth deterministic-feeling random walk pulling gently toward basePrice
    const drift = ((basePrice - open) / basePrice) * 0.08;
    const deltaPct = drift + (Math.random() - 0.5) * volatility * 6;
    const close = Math.max(basePrice * 0.5, open * (1 + deltaPct));
    const wickSpread = Math.abs(close - open) + open * volatility * (1.2 + Math.random() * 2.2);
    const high = Math.max(open, close) + wickSpread * Math.random() * 0.65;
    const low = Math.max(0.00001, Math.min(open, close) - wickSpread * Math.random() * 0.65);
    const volume = Math.max(1, (Math.abs(deltaPct) * 8000 + 20) * (0.6 + Math.random()));
    candles.push({ time, open, high, low, close, volume });
    price = close;
  }

  // Anchor the last close cleanly to basePrice
  if (candles.length > 0) {
    const last = candles[candles.length - 1];
    candles[candles.length - 1] = {
      ...last,
      close: basePrice,
      high: Math.max(last.high, basePrice),
      low: Math.min(last.low, basePrice),
    };
  }
  return candles;
}

export function formatPrice(price: number, decimals = 2): string {
  if (!Number.isFinite(price)) return '0.00';
  return price.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatSignedUsd(value: number): string {
  const abs = Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return value >= 0 ? `+$${abs}` : `-$${abs}`;
}

export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(2)}K`;
  return value.toFixed(2);
}
