/**
 * HD deposit wallet — pure orchestration (no store / DB / network imports).
 *
 * Every user gets one BSC (BEP20) USDT deposit address derived from a single
 * seed phrase. Deposits to those addresses are detected from on-chain
 * `Transfer` logs, credited automatically after N confirmations, and then
 * swept to one mother wallet. A gas-station wallet tops up BNB on the deposit
 * address before each sweep.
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
export const USDT_DECIMALS = 18;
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
    scanLookbackBlocks: num(env.HD_SCAN_LOOKBACK_BLOCKS, 50_000, 100, 2_000_000),
    scanFromBlock: Number.isFinite(fromBlock) && fromBlock > 0 ? Math.floor(fromBlock) : undefined,
    scanChunkBlocks: num(env.HD_SCAN_CHUNK_BLOCKS, 2000, 50, 10_000),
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
  }) => boolean;
  now?: () => number;
}

const ADDRESS_CHUNK = 50;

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
  amountUsd: number;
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
  /** called once an address holds no more USDT so it can stop being polled */
  onEmpty: (address: string) => void;
}

/** Gas limit used for a BEP20 transfer, with headroom. */
export const SWEEP_GAS_LIMIT = 90_000n;

export async function sweepHdDeposits(deps: SweepDeps): Promise<SweepRecord[]> {
  const { chain, cfg } = deps;
  const out: SweepRecord[] = [];
  if (!cfg.sweepEnabled || !ADDRESS_RE.test(cfg.motherAddress)) return out;
  const minRaw = usdToRaw(cfg.minSweepUsd);
  const mother = cfg.motherAddress.toLowerCase();

  for (const c of deps.candidates()) {
    if (c.address.toLowerCase() === mother) continue; // never sweep the mother onto itself
    let bal: bigint;
    try {
      bal = await chain.usdtBalance(c.address);
    } catch {
      continue;
    }
    if (bal === 0n) {
      deps.onEmpty(c.address);
      continue;
    }
    if (bal < minRaw) continue;
    const rec: SweepRecord = {
      at: Date.now(),
      address: c.address,
      userId: c.userId,
      amountUsd: rawToUsd(bal),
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
      rec.txHash = await chain.sweep(c.path, cfg.motherAddress, bal);
    } catch (err) {
      rec.error = err instanceof Error ? err.message.slice(0, 200) : 'sweep failed';
    }
    out.push(rec);
    deps.onSwept(rec);
  }
  return out;
}
