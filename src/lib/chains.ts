/**
 * Chains and coins the cashier knows, shared by the site and the server.
 *   ERC20 = Ethereum, BEP20 = BNB Smart Chain, TRC20 = Tron, SOL = Solana.
 */
export type ChainCode = 'ERC20' | 'BEP20' | 'TRC20' | 'SOL';
export type PayoutCoin = 'USDT' | 'USDC' | 'BNB' | 'SOL' | 'TRX';

export const CHAIN_LABELS: Record<ChainCode, string> = {
  ERC20: 'Ethereum (ERC20)',
  BEP20: 'BNB Smart Chain (BEP20)',
  TRC20: 'Tron (TRC20)',
  SOL: 'Solana',
};

export const CHAIN_SHORT: Record<ChainCode, string> = {
  ERC20: 'Ethereum',
  BEP20: 'BNB Chain',
  TRC20: 'Tron',
  SOL: 'Solana',
};

/** Order the network list shows. */
export const CHAIN_ORDER: ChainCode[] = ['BEP20', 'SOL', 'ERC20', 'TRC20'];

/** Order the coin grid shows. */
export const COIN_ORDER: PayoutCoin[] = ['USDT', 'USDC', 'BNB', 'SOL', 'TRX'];

export const COIN_NAMES: Record<string, string> = {
  USDT: 'Tether',
  USDC: 'USD Coin',
  BNB: 'BNB',
  SOL: 'Solana',
  TRX: 'Tron',
};

/** Maps the many labels admins type ("Tron", "TRC-20", "Solana", "BSC"…) to one network code. */
export function normalizeChain(network: string | undefined | null): ChainCode | null {
  const n = String(network || '').trim().toUpperCase().replace(/[\s_-]/g, '');
  if (['ERC20', 'ETH', 'ETHEREUM'].includes(n)) return 'ERC20';
  if (['BEP20', 'BSC', 'BNB', 'BNBCHAIN', 'BNBSMARTCHAIN'].includes(n)) return 'BEP20';
  if (['TRC20', 'TRON', 'TRX'].includes(n)) return 'TRC20';
  if (['SOL', 'SOLANA', 'SPL'].includes(n)) return 'SOL';
  return null;
}

/** Stablecoins (USDT, USDC) on BNB Chain, Solana and Ethereum; BNB only on BNB Chain; SOL only on Solana; TRX only on Tron. */
export function coinAllowedOnChain(coin: string, chain: ChainCode): boolean {
  const c = coin.toUpperCase();
  if (c === 'USDT' || c === 'USDC') return chain === 'BEP20' || chain === 'SOL' || chain === 'ERC20';
  if (c === 'BNB') return chain === 'BEP20';
  if (c === 'SOL') return chain === 'SOL';
  if (c === 'TRX') return chain === 'TRC20';
  return false;
}

/** The network tag stored on a transaction (unchanged for USDT on ERC20 and BEP20). */
export function txNetworkTagFor(coin: string, chain: ChainCode): string {
  const c = coin.toUpperCase();
  if (c === 'USDT' && (chain === 'ERC20' || chain === 'BEP20')) return chain;
  if (c === 'SOL' && chain === 'SOL') return 'SOL';
  return `${c}·${chain}`;
}

export interface WithdrawOption {
  coin: PayoutCoin;
  chain: ChainCode;
}

/** A stablecoin pays out 1 USD = 1 coin; BNB, SOL and TRX use the market price. */
export function isStablecoin(coin: string): boolean {
  const c = coin.toUpperCase();
  return c === 'USDT' || c === 'USDC';
}

/**
 * What players may withdraw: USDT on BEP20 and ERC20 always (as before), and any other coin and
 * chain the cashier supports once the admin has an enabled deposit currency for it.
 */
export function withdrawOptionsFrom(
  currencies: Array<{ symbol: string; network: string; enabled: boolean }>
): WithdrawOption[] {
  const out: WithdrawOption[] = [
    { coin: 'USDT', chain: 'BEP20' },
    { coin: 'USDT', chain: 'ERC20' },
  ];
  for (const c of currencies) {
    if (!c.enabled) continue;
    const chain = normalizeChain(c.network);
    const coin = c.symbol.toUpperCase();
    if (!chain || !(COIN_ORDER as string[]).includes(coin) || !coinAllowedOnChain(coin, chain)) continue;
    if (!out.some((o) => o.coin === coin && o.chain === chain)) out.push({ coin: coin as PayoutCoin, chain });
  }
  return out;
}

/** Quick format check before sending to the server (the server also checks the Tron checksum). */
export function looksLikeAddress(chain: ChainCode, address: string): boolean {
  const a = address.trim();
  if (chain === 'TRC20') return /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a);
  if (chain === 'SOL') return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a);
  return /^0x[0-9a-fA-F]{40}$/.test(a);
}
