import { useEffect, useRef, useState } from 'react';
import {
  aggregateTickIntoCandles,
  FUTURES_MARKETS,
  generateSeedCandles,
  TIMEFRAME_MS,
  type Candle,
  type FuturesMarket,
  type FuturesTimeframe,
} from '../utils/futuresMath';

export type FeedSource = 'connecting' | 'binance-live' | 'coinbase-spot' | 'simulated';

export interface MarketTicker {
  price: number;
  prevPrice: number;
  change24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;
}

const DEFAULT_TICKERS: Record<string, MarketTicker> = Object.fromEntries(
  FUTURES_MARKETS.map((m) => [
    m.id,
    {
      price: m.fallbackPrice,
      prevPrice: m.fallbackPrice,
      change24h: m.id === 'btc' ? 2.41 : m.id === 'eth' ? 1.84 : m.id === 'sol' ? 4.12 : m.id === 'doge' ? -1.27 : m.id === 'xrp' ? 3.05 : 0.78,
      high24h: m.fallbackPrice * 1.032,
      low24h: m.fallbackPrice * 0.974,
      volume24h: m.id === 'btc' ? 28_400_000_000 : m.id === 'eth' ? 14_200_000_000 : m.id === 'sol' ? 5_800_000_000 : 2_100_000_000,
    },
  ])
);

function parseBinanceKlines(raw: unknown): Candle[] {
  if (!Array.isArray(raw)) return [];
  const candles: Candle[] = [];
  for (const row of raw) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const time = Number(row[0]);
    const open = Number(row[1]);
    const high = Number(row[2]);
    const low = Number(row[3]);
    const close = Number(row[4]);
    const volume = Number(row[5]);
    if (
      Number.isFinite(time) &&
      Number.isFinite(open) &&
      Number.isFinite(high) &&
      Number.isFinite(low) &&
      Number.isFinite(close) &&
      close > 0
    ) {
      candles.push({ time, open, high, low, close, volume: Number.isFinite(volume) ? volume : 1 });
    }
  }
  return candles;
}

function rollupCandles(source: Candle[], intervalMs: number): Candle[] {
  const buckets = new Map<number, Candle>();
  for (const c of source) {
    const bucketTime = Math.floor(c.time / intervalMs) * intervalMs;
    const existing = buckets.get(bucketTime);
    if (!existing) {
      buckets.set(bucketTime, { ...c, time: bucketTime });
    } else {
      existing.high = Math.max(existing.high, c.high);
      existing.low = Math.min(existing.low, c.low);
      existing.close = c.close;
      existing.volume += c.volume;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

export function useLiveCryptoFeed(
  market: FuturesMarket,
  timeframe: FuturesTimeframe
) {
  const [tickers, setTickers] = useState<Record<string, MarketTicker>>(DEFAULT_TICKERS);
  const [candles, setCandles] = useState<Candle[]>(() =>
    generateSeedCandles(market.fallbackPrice, TIMEFRAME_MS[timeframe], market.volatility, 84)
  );
  const [source, setSource] = useState<FeedSource>('connecting');
  const [lastTickAt, setLastTickAt] = useState<number>(() => Date.now());
  const wsRef = useRef<WebSocket | null>(null);
  const marketPricesRef = useRef<Record<string, number>>(
    Object.fromEntries(FUTURES_MARKETS.map((m) => [m.id, m.fallbackPrice]))
  );

  // Periodically hydrate all market strip 24h tickers from Binance REST (with silent fallback)
  useEffect(() => {
    let cancelled = false;
    async function loadAllTickers() {
      try {
        const symbols = encodeURIComponent(JSON.stringify(FUTURES_MARKETS.map((m) => m.symbol)));
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 4500);
        const res = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbols=${symbols}`, {
          signal: controller.signal,
        });
        window.clearTimeout(timeout);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as Array<Record<string, string>>;
        if (cancelled || !Array.isArray(data)) return;

        setTickers((prev) => {
          const next = { ...prev };
          for (const item of data) {
            const m = FUTURES_MARKETS.find((x) => x.symbol === item.symbol);
            if (!m) continue;
            const price = Number(item.lastPrice);
            if (!Number.isFinite(price) || price <= 0) continue;
            marketPricesRef.current[m.id] = price;
            next[m.id] = {
              price,
              prevPrice: prev[m.id]?.price ?? price,
              change24h: Number(item.priceChangePercent) || 0,
              high24h: Number(item.highPrice) || price,
              low24h: Number(item.lowPrice) || price,
              volume24h: Number(item.quoteVolume) || 0,
            };
          }
          return next;
        });
      } catch {
        // Silent fallback: keep active prices flowing smoothly via micro-ticks
      }
    }

    loadAllTickers();
    const id = window.setInterval(loadAllTickers, 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  // Load historical candles + connect live WebSocket for the active market & timeframe
  useEffect(() => {
    let cancelled = false;
    let fallbackTimer: number | null = null;
    let liveWsReceived = false;

    const currentPrice = marketPricesRef.current[market.id] || market.fallbackPrice;
    const intervalMs = TIMEFRAME_MS[timeframe];

    setSource('connecting');
    setCandles(generateSeedCandles(currentPrice, intervalMs, market.volatility, 84));

    const startSimulatedFallback = (seedSource: FeedSource) => {
      if (cancelled || fallbackTimer !== null) return;
      setSource(seedSource);
      fallbackTimer = window.setInterval(() => {
        if (cancelled) return;
        const now = Date.now();
        // Gently tick ALL markets so open positions on background pairs also update live
        setTickers((prev) => {
          const next = { ...prev };
          for (const m of FUTURES_MARKETS) {
            const cur = prev[m.id]?.price || m.fallbackPrice;
            const step = (Math.random() - 0.498) * m.volatility * 1.9;
            const updatedPrice = Math.max(m.fallbackPrice * 0.4, cur * (1 + step));
            marketPricesRef.current[m.id] = updatedPrice;
            next[m.id] = {
              ...prev[m.id],
              prevPrice: cur,
              price: updatedPrice,
              high24h: Math.max(prev[m.id]?.high24h ?? updatedPrice, updatedPrice),
              low24h: Math.min(prev[m.id]?.low24h ?? updatedPrice, updatedPrice),
            };
          }
          return next;
        });

        const activePrice = marketPricesRef.current[market.id] || market.fallbackPrice;
        setCandles((prev) =>
          aggregateTickIntoCandles(prev, activePrice, now, intervalMs, 0.4 + Math.random() * 1.4, 96)
        );
        setLastTickAt(now);
      }, 650);
    };

    const hydrate = async () => {
      // 1) Try Binance historical klines (roll up 1s klines into real 15s candles for '15s')
      try {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 4500);
        const klineInterval = timeframe === '15s' ? '1s' : timeframe;
        const klineLimit = timeframe === '15s' ? 1000 : 84;
        const res = await fetch(
          `https://api.binance.com/api/v3/klines?symbol=${market.symbol}&interval=${klineInterval}&limit=${klineLimit}`,
          { signal: controller.signal }
        );
        window.clearTimeout(timeout);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const rawParsed = parseBinanceKlines(data);
        const parsed = timeframe === '15s' ? rollupCandles(rawParsed, intervalMs) : rawParsed;
        if (!cancelled && parsed.length > 10) {
          const lastClose = parsed[parsed.length - 1].close;
          marketPricesRef.current[market.id] = lastClose;
          setCandles(parsed);
          setTickers((prev) => ({
            ...prev,
            [market.id]: {
              ...prev[market.id],
              prevPrice: prev[market.id]?.price ?? lastClose,
              price: lastClose,
            },
          }));
          setLastTickAt(Date.now());
        }
      } catch {
        // 2) Try Coinbase spot price if Binance REST is unreachable
        try {
          const controller = new AbortController();
          const timeout = window.setTimeout(() => controller.abort(), 3500);
          const cbRes = await fetch(
            `https://api.coinbase.com/v2/prices/${market.coinbasePair}/spot`,
            { signal: controller.signal }
          );
          window.clearTimeout(timeout);
          if (cbRes.ok) {
            const cbJson = (await cbRes.json()) as { data?: { amount?: string } };
            const spot = Number(cbJson?.data?.amount);
            if (!cancelled && Number.isFinite(spot) && spot > 0) {
              marketPricesRef.current[market.id] = spot;
              setCandles(generateSeedCandles(spot, intervalMs, market.volatility, 84));
              setTickers((prev) => ({
                ...prev,
                [market.id]: {
                  ...prev[market.id],
                  prevPrice: prev[market.id]?.price ?? spot,
                  price: spot,
                },
              }));
              startSimulatedFallback('coinbase-spot');
              return;
            }
          }
        } catch {
          // Fall through to simulated live stream
        }
      }

      // 3) Connect Binance live WebSocket trade stream
      if (cancelled) return;
      try {
        const ws = new WebSocket(
          `wss://stream.binance.com:9443/ws/${market.symbol.toLowerCase()}@aggTrade`
        );
        wsRef.current = ws;

        const connectWatchdog = window.setTimeout(() => {
          if (!liveWsReceived && !cancelled) {
            try {
              ws.close();
            } catch {
              // Ignore close error
            }
            startSimulatedFallback('simulated');
          }
        }, 4200);

        ws.onmessage = (event) => {
          if (cancelled) return;
          try {
            const msg = JSON.parse(event.data as string) as { p?: string; q?: string; T?: number };
            const price = Number(msg.p);
            const qty = Number(msg.q) || 0.05;
            const ts = Number(msg.T) || Date.now();
            if (!Number.isFinite(price) || price <= 0) return;

            if (!liveWsReceived) {
              liveWsReceived = true;
              window.clearTimeout(connectWatchdog);
              setSource('binance-live');
            }

            const prevPrice = marketPricesRef.current[market.id] ?? price;
            marketPricesRef.current[market.id] = price;
            setTickers((prev) => ({
              ...prev,
              [market.id]: {
                ...prev[market.id],
                prevPrice,
                price,
                high24h: Math.max(prev[market.id]?.high24h ?? price, price),
                low24h: Math.min(prev[market.id]?.low24h ?? price, price),
              },
            }));
            setCandles((prev) => aggregateTickIntoCandles(prev, price, ts, intervalMs, qty, 96));
            setLastTickAt(ts);
          } catch {
            // Ignore malformed trade packets
          }
        };

        ws.onerror = () => {
          window.clearTimeout(connectWatchdog);
          startSimulatedFallback('simulated');
        };

        ws.onclose = () => {
          window.clearTimeout(connectWatchdog);
          if (!cancelled && !liveWsReceived) {
            startSimulatedFallback('simulated');
          }
        };
      } catch {
        startSimulatedFallback('simulated');
      }
    };

    hydrate();

    return () => {
      cancelled = true;
      if (fallbackTimer !== null) window.clearInterval(fallbackTimer);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // Ignore close error
        }
        wsRef.current = null;
      }
    };
  }, [market.coinbasePair, market.fallbackPrice, market.id, market.symbol, market.volatility, timeframe]);

  return {
    tickers,
    activeTicker: tickers[market.id] ?? DEFAULT_TICKERS[market.id],
    candles,
    source,
    lastTickAt,
  };
}
