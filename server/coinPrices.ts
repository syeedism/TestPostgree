/**
 * Market prices in USD for the native coins the cashier takes (BNB, SOL, TRX).
 * Binance first, Coinbase as the fallback, cached for 30 seconds. USDT is always 1.
 */
const CACHE_MS = 30_000;
const MAX_STALE_MS = 10 * 60_000;
const TIMEOUT_MS = 4000;

export const PRICED_COINS = ['BNB', 'SOL', 'TRX'] as const;
export type PricedCoin = (typeof PRICED_COINS)[number];

let cache: { at: number; prices: Partial<Record<PricedCoin, number>> } | null = null;
let inflight: Promise<Partial<Record<PricedCoin, number>>> | null = null;

async function getJson(url: string): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function refresh(): Promise<Partial<Record<PricedCoin, number>>> {
  const out: Partial<Record<PricedCoin, number>> = {};
  try {
    const symbols = encodeURIComponent(JSON.stringify(PRICED_COINS.map((c) => `${c}USDT`)));
    const rows = (await getJson(`https://api.binance.com/api/v3/ticker/price?symbols=${symbols}`)) as Array<{
      symbol: string;
      price: string;
    }>;
    for (const c of PRICED_COINS) {
      const p = Number(rows.find((r) => r.symbol === `${c}USDT`)?.price);
      if (Number.isFinite(p) && p > 0) out[c] = p;
    }
  } catch {
    // fall through to Coinbase
  }
  await Promise.all(
    PRICED_COINS.filter((c) => !out[c]).map(async (c) => {
      try {
        const d = (await getJson(`https://api.coinbase.com/v2/prices/${c}-USD/spot`)) as { data?: { amount?: string } };
        const p = Number(d?.data?.amount);
        if (Number.isFinite(p) && p > 0) out[c] = p;
      } catch {
        // leave missing
      }
    })
  );
  if (cache && Date.now() - cache.at < MAX_STALE_MS) {
    for (const c of PRICED_COINS) if (!out[c] && cache.prices[c]) out[c] = cache.prices[c];
  }
  if (Object.keys(out).length) cache = { at: Date.now(), prices: out };
  return out;
}

export async function getCoinPrices(): Promise<Partial<Record<PricedCoin, number>>> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.prices;
  if (!inflight) inflight = refresh().finally(() => (inflight = null));
  return inflight;
}

/** USD price of one coin, or null when no source answered. USDT is 1. */
export async function getCoinUsdPrice(symbol: string): Promise<number | null> {
  const s = symbol.toUpperCase();
  if (s === 'USDT' || s === 'USDC') return 1;
  if (!(PRICED_COINS as readonly string[]).includes(s)) return null;
  const prices = await getCoinPrices();
  const p = prices[s as PricedCoin];
  return Number.isFinite(p) && (p as number) > 0 ? (p as number) : null;
}
