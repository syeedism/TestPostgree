/**
 * HD deposit wallet — pure orchestration (no store / DB / network imports).
 *
 * Every user gets one BSC (BEP20) deposit address derived from a single seed
 * phrase. USDT and USDC sent there are detected from on-chain `Transfer` logs;
 * native BNB is found by watching the balance of addresses whose owner picked
 * BNB in the cashier and reading the blocks in between (BNB transfers leave no
 * logs). Deposits are credited automatically after N confirmations (USDT and
 * USDC 1:1, BNB at the market price) and then swept to one mother wallet. A
 * gas-station wallet tops up BNB on the deposit address before a token sweep.
 *
 * Everything that touches the chain goes through the `HdChain` interface so the
 * logic can be tested with a fake chain. The real implementation is in
 * `hdWalletChain.ts` (ethers v6).
 *
 * SECRETS: the seed phrase and gas-station key are read from environment
 * variables only. They are never written to the database, the store or logs.
 */
import crypto from 'node:crypto';

export const BSC_USDT_CONTRACT = '0x55d398326f99059ff775485246999027b3197955';
/** Binance-Peg USD Coin on BNB Smart Chain (18 decimals, like USDT there). */
export const BSC_USDC_CONTRACT = '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d';
export const USDT_DECIMALS = 18;
export type BscToken = 'USDT' | 'USDC';
export const BSC_TOKENS: Record<BscToken, string> = { USDT: BSC_USDT_CONTRACT, USDC: BSC_USDC_CONTRACT };
/** Gas a plain BNB transfer to a wallet address uses. */
export const BNB_TRANSFER_GAS = 21_000n;
const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

export interface HdConfig {
  /** Master switch: assign per-user addresses and scan for deposits. */
  enabled: boolean;
  /** Second switch: move funds to the mother wallet. Off by default. */
  sweepEnabled: boolean;
  /** Also replace addresses an admin set by hand (default: leave them alone). */
  replaceCustomAddresses: boolean;
  motherAddress: string;
  rpcUrls: string[];
  confirmations: number;
  minDepositUsd: number;
  minSweepUsd: number;
  scanLookbackBlocks: number;
  scanFromBlock?: number;
  scanChunkBlocks: number;
  /** Hard cap on BNB the gas station will send to one address per top-up. */
  maxGasTopUpWei: bigint;
  pollMs: number;
  /** Configuration problems that stop the worker from starting. */
  problems: string[];
}

function num(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!raw || !Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function bool(raw: string | undefined): boolean {
  return /^(1|true|yes|on)$/i.test((raw || '').trim());
}

export function readHdConfig(env: Record<string, string | undefined>): HdConfig {
  const enabled = bool(env.HD_WALLET_ENABLED);
  const sweepEnabled = bool(env.HD_SWEEP_ENABLED);
  const motherAddress = (env.HD_MOTHER_ADDRESS || '').trim();
  const problems: string[] = [];
  if (enabled) {
    const words = (env.HD_WALLET_MNEMONIC || '').trim().split(/\s+/).filter(Boolean).length;
    if (![12, 15, 18, 21, 24].includes(words)) {
      problems.push('HD_WALLET_MNEMONIC is missing or is not a 12/15/18/21/24-word phrase.');
    }
    if (sweepEnabled) {
      if (!ADDRESS_RE.test(motherAddress)) {
        problems.push('HD_MOTHER_ADDRESS must be a 0x… address when sweeping is enabled.');
      }
      if (!/^(0x)?[0-9a-fA-F]{64}$/.test((env.HD_GAS_STATION_PRIVATE_KEY || '').trim())) {
        problems.push('HD_GAS_STATION_PRIVATE_KEY is missing or invalid (needed to top up BNB for sweeps).');
      }
    }
  }
  const rpcList = (env.HD_BSC_RPC_URL || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const fromBlock = Number(env.HD_SCAN_FROM_BLOCK);
  return {
    enabled,
    sweepEnabled,
    replaceCustomAddresses: bool(env.HD_REPLACE_CUSTOM_ADDRESSES),
    motherAddress,
    rpcUrls: rpcList.length
      ? rpcList
      : ['https://bsc-rpc.publicnode.com', 'https://bsc-dataseed.binance.org', 'https://1rpc.io/bsc'],
    confirmations: num(env.HD_CONFIRMATIONS, 15, 1, 200),
    minDepositUsd: num(env.HD_MIN_DEPOSIT_USD, 1, 0.000001, 1_000_000),
    minSweepUsd: num(env.HD_MIN_SWEEP_USD, 5, 0.000001, 1_000_000),
    scanLookbackBlocks: num(env.HD_SCAN_LOOKBACK_BLOCKS, 20_000, 100, 2_000_000),
    scanFromBlock: Number.isFinite(fromBlock) && fromBlock > 0 ? Math.floor(fromBlock) : undefined,
    scanChunkBlocks: num(env.HD_SCAN_CHUNK_BLOCKS, 1000, 50, 10_000),
    maxGasTopUpWei: BigInt(Math.round(num(env.HD_MAX_GAS_TOPUP_BNB, 0.005, 0.0001, 0.1) * 1e9)) * 10n ** 9n,
    pollMs: num(env.HD_POLL_SECONDS, 20, 5, 600) * 1000,
    problems,
  };
}

/**
 * Deterministic two-level path per user: m/44'/60'/0'/a/b where a and b are
 * 31-bit non-hardened indexes taken from sha256(userId). That is 62 bits of
 * address space, so no counter has to be stored and a collision is
 * astronomically unlikely (the caller still checks for one).
 */
export function derivationPathForUser(userId: string): string {
  const h = crypto.createHash('sha256').update(`hd-deposit:v1:${userId}`).digest();
  const a = h.readUInt32BE(0) & 0x7fffffff;
  const b = h.readUInt32BE(4) & 0x7fffffff;
  return `m/44'/60'/0'/${a}/${b}`;
}

export interface TransferLog {
  txHash: string;
  logIndex: number;
  blockNumber: number;
  /** lower-case recipient address */
  to: string;
  amountRaw: bigint;
  /** Which token the log is for (USDT when left out). */
  token?: BscToken;
}

/** A plain BNB transfer found in a block. */
export interface BnbTransfer {
  txHash: string;
  blockNumber: number;
  /** lower-case */
  from: string;
  /** lower-case */
  to: string;
  valueWei: bigint;
}

export interface HdChain {
  getBlockNumber(): Promise<number>;
  getTransferLogs(toAddresses: string[], fromBlock: number, toBlock: number): Promise<TransferLog[]>;
  usdtBalance(address: string): Promise<bigint>;
  bnbBalance(address: string): Promise<bigint>;
  gasPrice(): Promise<bigint>;
  /** Send BNB from the gas-station wallet and wait for 1 confirmation. */
  topUpGas(to: string, wei: bigint): Promise<string>;
  /** Send all `amountRaw` USDT from the deposit wallet at `path` to `to`; wait for 1 confirmation. */
  sweep(path: string, to: string, amountRaw: bigint): Promise<string>;
  /** USDC (or USDT) balance. Left out by test chains that only know USDT. */
  tokenBalance?(token: BscToken, address: string): Promise<bigint>;
  /** Send `amountRaw` of a token from the deposit wallet at `path`; wait for 1 confirmation. */
  sweepToken?(path: string, token: BscToken, to: string, amountRaw: bigint): Promise<string>;
  /** Send `wei` BNB from the deposit wallet at `path` at exactly `gasPrice`; wait for 1 confirmation. */
  sweepBnb?(path: string, to: string, wei: bigint, gasPrice: bigint): Promise<string>;
}

export interface HdScanState {
  lastScannedBlock: number | null;
  lastRunAt: number | null;
  lastError: string | null;
  credited: number;
}

export function rawToUsd(raw: bigint): number {
  // 6 decimals of precision, floored (never credit more than was received).
  return Number(raw / 10n ** BigInt(USDT_DECIMALS - 6)) / 1e6;
}

export function usdToRaw(usd: number): bigint {
  return BigInt(Math.round(usd * 1e6)) * 10n ** BigInt(USDT_DECIMALS - 6);
}

/** USD value of `wei` BNB at `priceUsd`, floored to the cent (never credit more than arrived). */
export function bnbWeiToUsd(wei: bigint, priceUsd: number): number {
  if (!(priceUsd > 0) || wei <= 0n) return 0;
  const bnb = Number(wei / 10n ** 12n) / 1e6; // 6 decimals of BNB is plenty for a USD value
  return Math.floor(bnb * priceUsd * 100) / 100;
}

export function weiToBnb(wei: bigint): number {
  return Number(wei / 10n ** 12n) / 1e6;
}

export interface BnbCredit {
  userId: string;
  address: string;
  key: string;
  txHash: string;
  wei: bigint;
  amountUsd: number;
  blockNumber: number;
}

/**
 * Which BNB transfers to credit: sent to a watched address, not from one of our own wallets (gas
 * top-ups, sweeps, the mother wallet), not credited yet, and worth at least the minimum.
 */
export async function pickBnbDeposits(
  transfers: BnbTransfer[],
  watched: Map<string, string>,
  ownWallets: Set<string>,
  isUsed: (key: string) => boolean | Promise<boolean>,
  priceUsd: number,
  minDepositUsd: number
): Promise<BnbCredit[]> {
  const out: BnbCredit[] = [];
  const keys = new Set<string>();
  for (const t of transfers) {
    const to = t.to.toLowerCase();
    const userId = watched.get(to);
    if (!userId || t.valueWei <= 0n) continue;
    if (ownWallets.has(t.from.toLowerCase())) continue;
    const key = `${t.txHash.toLowerCase()}#bnb`;
    if (keys.has(key) || (await isUsed(key))) continue;
    const amountUsd = bnbWeiToUsd(t.valueWei, priceUsd);
    if (amountUsd + 1e-9 < minDepositUsd) continue;
    keys.add(key);
    out.push({ userId, address: to, key, txHash: t.txHash.toLowerCase(), wei: t.valueWei, amountUsd, blockNumber: t.blockNumber });
  }
  return out;
}

export interface ScanDeps {
  chain: HdChain;
  cfg: HdConfig;
  state: HdScanState;
  /** lower-case deposit address → userId for every HD-managed address */
  watched: () => Map<string, string>;
  /** true if this deposit key has already been credited */
  isUsed: (key: string) => boolean | Promise<boolean>;
  /** Credit the deposit. Return true if it was credited. */
  credit: (d: {
    userId: string;
    address: string;
    key: string;
    txHash: string;
    amountUsd: number;
    blockNumber: number;
    token: BscToken;
  }) => boolean;
  now?: () => number;
}

const ADDRESS_CHUNK = 20;

/** Scan new blocks (up to head − confirmations) and credit new deposits. */
export async function scanHdDeposits(
  deps: ScanDeps,
  overrideFromBlock?: number
): Promise<{ credited: number; fromBlock: number; toBlock: number }> {
  const { chain, cfg, state } = deps;
  const watched = deps.watched();
  const empty = { credited: 0, fromBlock: 0, toBlock: 0 };
  if (watched.size === 0) return empty;

  const head = await chain.getBlockNumber();
  const safe = head - cfg.confirmations;
  let start: number;
  if (overrideFromBlock !== undefined) start = Math.max(0, Math.floor(overrideFromBlock));
  else if (state.lastScannedBlock !== null) start = state.lastScannedBlock + 1;
  else if (cfg.scanFromBlock !== undefined) start = cfg.scanFromBlock;
  else start = Math.max(0, safe - cfg.scanLookbackBlocks);
  if (start > safe) return { credited: 0, fromBlock: start, toBlock: safe };

  const addresses = [...watched.keys()];
  let credited = 0;
  let cursor = start;
  while (cursor <= safe) {
    const end = Math.min(safe, cursor + cfg.scanChunkBlocks - 1);
    const logs: TransferLog[] = [];
    for (let i = 0; i < addresses.length; i += ADDRESS_CHUNK) {
      logs.push(...(await chain.getTransferLogs(addresses.slice(i, i + ADDRESS_CHUNK), cursor, end)));
    }
    logs.sort((x, y) => x.blockNumber - y.blockNumber || x.logIndex - y.logIndex);
    const firstSeen = new Set<string>();
    for (const log of logs) {
      const to = log.to.toLowerCase();
      const userId = watched.get(to);
      if (!userId) continue;
      const hash = log.txHash.toLowerCase();
      // First transfer to an address inside a tx keeps the bare hash; further ones get a suffix.
      const pair = `${hash}|${to}`;
      const key = firstSeen.has(pair) ? `${hash}#${log.logIndex}` : hash;
      firstSeen.add(pair);
      if (await deps.isUsed(key)) continue;
      const amountUsd = rawToUsd(log.amountRaw);
      if (amountUsd + 1e-9 < cfg.minDepositUsd) continue;
      const ok = deps.credit({
        userId,
        address: to,
        key,
        txHash: hash,
        amountUsd,
        blockNumber: log.blockNumber,
        token: log.token ?? 'USDT',
      });
      if (ok) credited += 1;
    }
    if (overrideFromBlock === undefined) state.lastScannedBlock = end;
    cursor = end + 1;
  }
  state.credited += credited;
  return { credited, fromBlock: start, toBlock: safe };
}

export interface SweepRecord {
  at: number;
  address: string;
  userId?: string;
  /** USD value moved (for BNB at the price used). */
  amountUsd: number;
  /** Which coin moved (USDT when left out). */
  coin?: BscToken | 'BNB';
  /** Native amount, for BNB. */
  amount?: number;
  txHash?: string;
  topUpTxHash?: string;
  error?: string;
}

export interface SweepDeps {
  chain: HdChain;
  cfg: HdConfig;
  /** address (lower-case) → { userId, path } */
  candidates: () => Array<{ address: string; userId: string; path: string }>;
  onSwept: (rec: SweepRecord) => void;
  /** called once an address holds nothing left to sweep so it can stop being polled */
  onEmpty: (address: string) => void;
  /** BNB market price; BNB is swept only when it is known. */
  bnbPriceUsd?: number;
}

/** Gas limit used for a BEP20 transfer, with headroom. */
export const SWEEP_GAS_LIMIT = 90_000n;

/** How much BNB a sweep may send: everything except the fee at `gasPrice`, or 0. */
export function bnbSweepWei(balanceWei: bigint, gasPrice: bigint): bigint {
  const send = balanceWei - BNB_TRANSFER_GAS * gasPrice;
  return send > 0n ? send : 0n;
}

export async function sweepHdDeposits(deps: SweepDeps): Promise<SweepRecord[]> {
  const { chain, cfg } = deps;
  const out: SweepRecord[] = [];
  if (!cfg.sweepEnabled || !ADDRESS_RE.test(cfg.motherAddress)) return out;
  const minRaw = usdToRaw(cfg.minSweepUsd);
  const mother = cfg.motherAddress.toLowerCase();

  for (const c of deps.candidates()) {
    if (c.address.toLowerCase() === mother) continue; // never sweep the mother onto itself
    let holding = false; // something is still on the address that may need sweeping later
    let unknown = false; // a balance could not be read: keep the address
    const tokens: BscToken[] = chain.tokenBalance && chain.sweepToken ? ['USDT', 'USDC'] : ['USDT'];
    for (const token of tokens) {
      let bal: bigint;
      try {
        bal = token === 'USDT' ? await chain.usdtBalance(c.address) : await chain.tokenBalance!(token, c.address);
      } catch {
        unknown = true;
        continue;
      }
      if (bal === 0n) continue;
      holding = true;
      if (bal < minRaw) continue;
      const rec: SweepRecord = {
        at: Date.now(),
        address: c.address,
        userId: c.userId,
        amountUsd: rawToUsd(bal),
        coin: token,
      };
      try {
        const gasPrice = await chain.gasPrice();
        const need = (gasPrice * SWEEP_GAS_LIMIT * 12n) / 10n;
        const have = await chain.bnbBalance(c.address);
        if (have < need) {
          const topUp = need - have;
          if (topUp > cfg.maxGasTopUpWei) {
            throw new Error('Gas top-up exceeds HD_MAX_GAS_TOPUP_BNB; skipped.');
          }
          rec.topUpTxHash = await chain.topUpGas(c.address, topUp);
        }
        rec.txHash =
          token === 'USDT'
            ? await chain.sweep(c.path, cfg.motherAddress, bal)
            : await chain.sweepToken!(c.path, token, cfg.motherAddress, bal);
      } catch (err) {
        rec.error = err instanceof Error ? err.message.slice(0, 200) : 'sweep failed';
      }
      out.push(rec);
      deps.onSwept(rec);
    }

    // Native BNB, after the tokens (their gas comes out of this balance first).
    if (chain.sweepBnb) {
      try {
        const bal = await chain.bnbBalance(c.address);
        const price = deps.bnbPriceUsd;
        if (!(price && price > 0)) {
          // Without a price we cannot tell a deposit from leftover gas: keep anything above gas dust.
          if (bal > cfg.maxGasTopUpWei) holding = true;
        } else {
          const gasPrice = await chain.gasPrice();
          const send = bnbSweepWei(bal, gasPrice);
          const usd = bnbWeiToUsd(send, price);
          if (send > 0n && usd + 1e-9 >= cfg.minSweepUsd) {
            holding = true;
            const rec: SweepRecord = {
              at: Date.now(),
              address: c.address,
              userId: c.userId,
              amountUsd: usd,
              coin: 'BNB',
              amount: weiToBnb(send),
            };
            try {
              rec.txHash = await chain.sweepBnb(c.path, cfg.motherAddress, send, gasPrice);
            } catch (err) {
              rec.error = err instanceof Error ? err.message.slice(0, 200) : 'sweep failed';
            }
            out.push(rec);
            deps.onSwept(rec);
          }
          // Less than the minimum is leftover gas: not worth a sweep.
        }
      } catch {
        unknown = true;
      }
    }

    if (!holding && !unknown) deps.onEmpty(c.address);
  }
  return out;
}
