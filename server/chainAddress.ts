/**
 * Address checks and network names for the Tron and Solana chains. Pure, so they can be unit-tested.
 *
 * Network codes used across the wallet:
 *   ERC20 = Ethereum, BEP20 = BNB Smart Chain, TRC20 = Tron, SOL = Solana.
 */
import crypto from 'node:crypto';

import {
  CHAIN_LABELS,
  coinAllowedOnChain,
  normalizeChain,
  txNetworkTagFor,
  withdrawOptionsFrom,
  type ChainCode,
  type PayoutCoin,
  type WithdrawOption,
} from '../src/lib/chains.ts';

export { CHAIN_LABELS, coinAllowedOnChain, normalizeChain, txNetworkTagFor, withdrawOptionsFrom };
export type { ChainCode, PayoutCoin, WithdrawOption };

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function base58Decode(input: string): Uint8Array | null {
  if (!input || input.length > 100) return null;
  let n = 0n;
  for (const ch of input) {
    const v = B58.indexOf(ch);
    if (v < 0) return null;
    n = n * 58n + BigInt(v);
  }
  const bytes: number[] = [];
  while (n > 0n) {
    bytes.unshift(Number(n & 0xffn));
    n >>= 8n;
  }
  for (const ch of input) {
    if (ch !== '1') break;
    bytes.unshift(0);
  }
  return Uint8Array.from(bytes);
}

const sha256 = (b: Uint8Array) => crypto.createHash('sha256').update(b).digest();

/** Tron address in base58 (starts with T). Returns its 21-byte hex form ("41…") or null. */
export function tronAddressToHex(address: string): string | null {
  const a = (address || '').trim();
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a)) return null;
  const raw = base58Decode(a);
  if (!raw || raw.length !== 25 || raw[0] !== 0x41) return null;
  const body = raw.slice(0, 21);
  const check = sha256(sha256(body)).subarray(0, 4);
  for (let i = 0; i < 4; i++) if (check[i] !== raw[21 + i]) return null;
  return Buffer.from(body).toString('hex');
}

export function isTronAddress(address: string): boolean {
  return tronAddressToHex(address) !== null;
}

/** Solana address: base58 of a 32-byte public key. */
export function isSolanaAddress(address: string): boolean {
  const a = (address || '').trim();
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a)) return false;
  const raw = base58Decode(a);
  return Boolean(raw && raw.length === 32);
}

export function isEvmAddress(address: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test((address || '').trim()) && !/^0x0{40}$/i.test((address || '').trim());
}

export function isAddressForChain(chain: ChainCode, address: string): boolean {
  if (chain === 'TRC20') return isTronAddress(address);
  if (chain === 'SOL') return isSolanaAddress(address);
  return isEvmAddress(address);
}
