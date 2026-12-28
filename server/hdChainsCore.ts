/**
 * Personal deposit addresses on Solana and Tron, the same idea as the BEP20 HD wallet
 * (hdWalletCore.ts). Pure rules only, so they can be unit-tested with a fake chain.
 *
 *   Solana: SOL, USDT and USDC (SPL) to one address per player, path m/44'/501'/a'/b'.
 *   Tron:   TRX to one address per player, path m/44'/195'/0'/a/b.
 *
 * a and b are the same per-player numbers the BEP20 wallet uses (from sha256 of the user id),
 * and the seed phrase is the same HD_WALLET_MNEMONIC. Nothing is stored: an address can always be
 * derived again from the user id.
 *
 * Env (all optional except the switch):
 *   HD_CHAINS_ENABLED=1         master switch (off by default)
 *   HD_SOL_SWEEP_ENABLED=1      move Solana deposits to HD_SOL_MOTHER_ADDRESS (off by default)
 *   HD_TRON_SWEEP_ENABLED=1     move TRX deposits to HD_TRON_MOTHER_ADDRESS (off by default)
 *   HD_SOL_GAS_PRIVATE_KEY      Solana wallet that pays the fee for USDT/USDC sweeps (base58 or JSON array)
 *   SOLANA_RPC_URL, TRONGRID_API_KEY, HD_CHAINS_WATCH_HOURS (48), HD_CHAINS_POLL_SECONDS (30),
 *   HD_CHAINS_MIN_DEPOSIT_USD (1), HD_CHAINS_MIN_SWEEP_USD (5), HD_CHAINS_IDLE_SCAN_MINUTES (30)
 *
 * SECRETS: the seed phrase and the gas key are read from the environment only, never stored or logged.
 */
import crypto from 'node:crypto';
import { base58Decode, isSolanaAddress, isTronAddress } from './chainAddress.ts';

export type AutoChain = 'SOL' | 'TRC20';
export type AutoCoin = 'SOL' | 'USDT' | 'USDC' | 'TRX';

/** Coins each personal-address chain takes. */
export const AUTO_COINS: Record<AutoChain, AutoCoin[]> = {
  SOL: ['USDT', 'USDC', 'SOL'],
  TRC20: ['TRX'],
};

export const SOLANA_MINTS: Record<'USDT' | 'USDC', string> = {
  USDT: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
  USDC: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
};

export const LAMPORTS_PER_SOL = 1_000_000_000;
export const SUN_PER_TRX = 1_000_000;
/** Solana base fee for a one-signature transaction. */
export const SOL_TX_FEE_LAMPORTS = 5_000;
/** TRX left on a Tron deposit address so a sweep can pay for bandwidth if the free allowance is used up. */
export const TRON_SWEEP_RESERVE_SUN = 400_000;

export interface ChainsConfig {
  enabled: boolean;
  solSweep: boolean;
  tronSweep: boolean;
  solMother: string;
  tronMother: string;
  watchMs: number;
  pollMs: number;
  minDepositUsd: number;
  minSweepUsd: number;
  problems: string[];
}

const bool = (raw: string | undefined) => /^(1|true|yes|on)$/i.test((raw || '').trim());
function num(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!raw || !Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** Accepts a Solana secret key as base58 (64 bytes) or a JSON array of 64 numbers. Returns null when invalid. */
export function parseSolanaSecret(raw: string | undefined): Uint8Array | null {
  const v = (raw || '').trim();
  if (!v) return null;
  if (v.startsWith('[')) {
    try {
      const arr = JSON.parse(v) as unknown;
      if (Array.isArray(arr) && arr.length === 64 && arr.every((x) => Number.isInteger(x) && x >= 0 && x < 256)) {
        return Uint8Array.from(arr as number[]);
      }
    } catch {
      return null;
    }
    return null;
  }
  const bytes = base58Decode(v);
  return bytes && bytes.length === 64 ? bytes : null;
}

export function readChainsConfig(env: Record<string, string | undefined>): ChainsConfig {
  const enabled = bool(env.HD_CHAINS_ENABLED);
  const solSweep = bool(env.HD_SOL_SWEEP_ENABLED);
  const tronSweep = bool(env.HD_TRON_SWEEP_ENABLED);
  const solMother = (env.HD_SOL_MOTHER_ADDRESS || '').trim();
  const tronMother = (env.HD_TRON_MOTHER_ADDRESS || '').trim();
  const problems: string[] = [];
  if (enabled) {
    const words = (env.HD_WALLET_MNEMONIC || '').trim().split(/\s+/).filter(Boolean).length;
    if (![12, 15, 18, 21, 24].includes(words)) problems.push('HD_WALLET_MNEMONIC is missing or is not a 12/15/18/21/24-word phrase.');
    if (solSweep) {
      if (!isSolanaAddress(solMother)) problems.push('HD_SOL_MOTHER_ADDRESS must be a Solana address when Solana sweeping is on.');
      if (!parseSolanaSecret(env.HD_SOL_GAS_PRIVATE_KEY)) problems.push('HD_SOL_GAS_PRIVATE_KEY is missing or invalid (it pays the fee for USDT/USDC sweeps).');
    }
    if (tronSweep && !isTronAddress(tronMother)) problems.push('HD_TRON_MOTHER_ADDRESS must be a Tron address (T…) when Tron sweeping is on.');
  }
  return {
    enabled,
    solSweep,
    tronSweep,
    solMother,
    tronMother,
    watchMs: num(env.HD_CHAINS_WATCH_HOURS, 48, 1, 24 * 30) * 3_600_000,
    pollMs: num(env.HD_CHAINS_POLL_SECONDS, 30, 10, 600) * 1000,
    minDepositUsd: num(env.HD_CHAINS_MIN_DEPOSIT_USD, 1, 0.01, 1_000_000),
    minSweepUsd: num(env.HD_CHAINS_MIN_SWEEP_USD, 5, 0.01, 1_000_000),
    problems,
  };
}

/** The same two per-player numbers the BEP20 wallet uses (31 bits each). */
export function userIndexes(userId: string): { a: number; b: number } {
  const h = crypto.createHash('sha256').update(`hd-deposit:v1:${userId}`).digest();
  return { a: h.readUInt32BE(0) & 0x7fffffff, b: h.readUInt32BE(4) & 0x7fffffff };
}

export function tronPathForUser(userId: string): string {
  const { a, b } = userIndexes(userId);
  return `m/44'/195'/0'/${a}/${b}`;
}

/** Solana keys (ed25519, SLIP-0010) only allow hardened steps. */
export function solanaPathForUser(userId: string): string {
  const { a, b } = userIndexes(userId);
  return `m/44'/501'/${a}'/${b}'`;
}

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export function base58Encode(bytes: Uint8Array): string {
  let n = BigInt(`0x${Buffer.from(bytes).toString('hex') || '0'}`);
  let out = '';
  while (n > 0n) {
    out = B58[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    out = `1${out}`;
  }
  return out;
}

/** A Tron address is the Ethereum-style 20-byte address with a 0x41 prefix, in base58 with a checksum. */
export function tronAddressFromEvm(evmAddress: string): string {
  const hex = evmAddress.toLowerCase().replace(/^0x/, '');
  if (!/^[0-9a-f]{40}$/.test(hex)) throw new Error('Not a 20-byte address.');
  const body = Buffer.from(`41${hex}`, 'hex');
  const sha = (b: Buffer) => crypto.createHash('sha256').update(b).digest();
  const check = sha(sha(body)).subarray(0, 4);
  return base58Encode(Buffer.concat([body, check]));
}

/** One incoming transfer seen on a player's address. Amount is in whole coins. */
export interface Incoming {
  key: string;
  txHash: string;
  chain: AutoChain;
  coin: AutoCoin;
  address: string;
  amount: number;
  timestampMs: number;
}

export interface CreditPlan {
  incoming: Incoming;
  userId: string;
  usdAmount: number;
  priceUsd: number;
}

/**
 * Which transfers to credit: not yet used, worth at least the minimum, and with a price for SOL/TRX.
 * A transfer without a price is left for the next pass, never credited at a guess.
 */
export function planCredits(
  seen: Incoming[],
  ownerOf: (address: string) => string | undefined,
  isUsed: (key: string) => boolean,
  prices: Partial<Record<AutoCoin, number>>,
  minDepositUsd: number
): CreditPlan[] {
  const out: CreditPlan[] = [];
  const keys = new Set<string>();
  for (const inc of seen) {
    const k = inc.key.toLowerCase();
    if (keys.has(k) || isUsed(k)) continue;
    const userId = ownerOf(inc.address);
    if (!userId || !(inc.amount > 0)) continue;
    const price = inc.coin === 'USDT' || inc.coin === 'USDC' ? 1 : prices[inc.coin];
    if (!price || !(price > 0)) continue;
    // Floor to the cent so a deposit is never credited above what arrived.
    const usd = Math.floor(inc.amount * price * 100) / 100;
    if (usd + 1e-9 < minDepositUsd) continue;
    keys.add(k);
    out.push({ incoming: inc, userId, usdAmount: usd, priceUsd: price });
  }
  return out;
}

/** How many lamports a SOL sweep sends: all of it minus the fee, or 0 when not worth it. */
export function solSweepLamports(balanceLamports: number, minSweepLamports: number): number {
  const send = balanceLamports - SOL_TX_FEE_LAMPORTS;
  return send >= minSweepLamports && send > 0 ? send : 0;
}

/** How many sun a TRX sweep sends: all of it minus a small reserve for bandwidth, or 0 when not worth it. */
export function trxSweepSun(balanceSun: number, minSweepSun: number): number {
  const send = balanceSun - TRON_SWEEP_RESERVE_SUN;
  return send >= minSweepSun && send > 0 ? send : 0;
}
