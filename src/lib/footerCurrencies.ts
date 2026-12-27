import type { DepositCurrencyConfig } from '../types';

/** Footer coin list: each enabled deposit coin once, with its networks. Falls back to USDT while loading. */
export function footerCurrencies(list: Pick<DepositCurrencyConfig, 'symbol' | 'network' | 'enabled'>[]): { symbol: string; networks: string[] }[] {
  const bySymbol = new Map<string, string[]>();
  for (const c of list) {
    if (!c.enabled) continue;
    const symbol = c.symbol.toUpperCase();
    const nets = bySymbol.get(symbol) || [];
    if (c.network && !nets.includes(c.network)) nets.push(c.network);
    bySymbol.set(symbol, nets);
  }
  if (bySymbol.size === 0) return [{ symbol: 'USDT', networks: ['BEP20'] }];
  return [...bySymbol.entries()].map(([symbol, networks]) => ({ symbol, networks }));
}
