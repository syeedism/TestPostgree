import { FUTURES_MARKETS } from '../src/utils/futuresMath.ts';

/**
 * Server-side mark prices for futures. Clients never supply prices:
 * Binance is tried first, Coinbase is the fallback. Prices are cached for a
 * short time so the watchdog and API calls share one upstream request.
 */
const CACHE_MS = 1500;
const MAX_STALE_MS = 15_000;
const FETCH_TIMEOUT_MS = 4000;

let cache: { at: number; prices: Record<string, number> } | null = null;
let inflight: Promise<Record<string, number>> | null = null;

async function fetchJson(url: string): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fromBinance(): Promise<Record<string, number>> {
  const symbols = encodeURIComponent(JSON.stringify(FUTURES_MARKETS.map((m) => m.symbol)));
  const data = (await fetchJson(`https://api.binance.com/api/v3/ticker/price?symbols=${symbols}`)) as Array<{
    symbol: string;
    price: string;
  }>;
  const out: Record<string, number> = {};
  for (const m of FUTURES_MARKETS) {
    const row = data.find((d) => d.symbol === m.symbol);
    const price = Number(row?.price);
    if (Number.isFinite(price) && price > 0) out[m.id] = price;
  }
  return out;
}

async function fromCoinbase(missing: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  await Promise.all(
    FUTURES_MARKETS.filter((m) => missing.includes(m.id)).map(async (m) => {
      try {
        const data = (await fetchJson(`https://api.coinbase.com/v2/prices/${m.coinbasePair}/spot`)) as {
          data?: { amount?: string };
        };
        const price = Number(data?.data?.amount);
        if (Number.isFinite(price) && price > 0) out[m.id] = price;
      } catch {
        // leave missing
      }
    })
  );
  return out;
}

async function refresh(): Promise<Record<string, number>> {
  let prices: Record<string, number> = {};
  try {
    prices = await fromBinance();
  } catch {
    prices = {};
  }
  const missing = FUTURES_MARKETS.map((m) => m.id).filter((id) => !prices[id]);
  if (missing.length) {
    prices = { ...prices, ...(await fromCoinbase(missing)) };
  }
  // Keep the last known price for a short window if both sources fail for a market.
  if (cache) {
    for (const m of FUTURES_MARKETS) {
      if (!prices[m.id] && Date.now() - cache.at < MAX_STALE_MS && cache.prices[m.id]) {
        prices[m.id] = cache.prices[m.id];
      }
    }
  }
  if (Object.keys(prices).length > 0) cache = { at: Date.now(), prices };
  return prices;
}

export async function getFuturesPrices(): Promise<Record<string, number>> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.prices;
  if (!inflight) {
    inflight = refresh().finally(() => {
      inflight = null;
    });
  }
  const prices = await inflight;
  return prices;
}

export async function getFuturesPrice(marketId: string): Promise<number | null> {
  const prices = await getFuturesPrices();
  const p = prices[marketId];
  return Number.isFinite(p) && p > 0 ? p : null;
}
