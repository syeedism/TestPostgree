/**
 * HD deposit wallet runtime: binds `hdWalletCore` to the store, DB and worker loop.
 * See hdWalletCore.ts for the design and the env vars (all HD_*).
 */
import crypto from 'node:crypto';
import { isDepositTxHashUsedDb, upsertUserDb } from '../src/db/repository.ts';
import { createBscChain, createHdDeriver, type HdDeriver } from './hdWalletChain.ts';
import {
  derivationPathForUser,
  readHdConfig,
  scanHdDeposits,
  sweepHdDeposits,
  type HdChain,
  type HdConfig,
  type HdScanState,
  type SweepRecord,
} from './hdWalletCore.ts';
import { DEFAULT_USDT_DEPOSIT_ADDRESS } from './cryptoUtils.ts';
import { approveDepositTransaction } from './onchainVerifier.ts';
import { isDbLoaded, recordTransaction, saveNow, store } from './store.ts';
import type { UserRecord } from './types.ts';

const LEGACY_SHARED_ADDRESSES = new Set([
  DEFAULT_USDT_DEPOSIT_ADDRESS.toLowerCase(),
  '0xb4699ce31109b39dc5c90c1e14d85dbaaeeefe87',
]);
export const HD_REVIEWER = 'hd-wallet-auto';

let cfg: HdConfig | null = null;
export function getHdConfig(): HdConfig {
  if (!cfg) cfg = readHdConfig(process.env);
  return cfg;
}
export function isHdWalletActive(): boolean {
  const c = getHdConfig();
  return c.enabled && c.problems.length === 0;
}

let deriverPromise: Promise<HdDeriver> | null = null;
function deriver(): Promise<HdDeriver> {
  if (!deriverPromise) deriverPromise = createHdDeriver();
  return deriverPromise;
}
let chainPromise: Promise<HdChain> | null = null;
function chain(): Promise<HdChain> {
  if (!chainPromise) chainPromise = createBscChain(getHdConfig());
  return chainPromise;
}

/** lower-case deposit address → userId, only for addresses this module derived. */
const watched = new Map<string, string>();
const pathByUser = new Map<string, string>();
const sweepAddresses = new Set<string>();
const recentSweeps: SweepRecord[] = [];
const scanState: HdScanState = { lastScannedBlock: null, lastRunAt: null, lastError: null, credited: 0 };

function isReplaceableAddress(addr: string | undefined): boolean {
  const a = (addr || '').trim().toLowerCase();
  if (!a || LEGACY_SHARED_ADDRESSES.has(a)) return true;
  // an address that is simply the shared admin address of a deposit currency
  return store.depositCurrencies.some((c) => (c.address || '').trim().toLowerCase() === a);
}

/**
 * Give the user their unique BEP20 deposit address (idempotent). Returns the HD
 * address, or null when the feature is off or the user has an admin-set custom address.
 */
export async function ensureUserHdAddress(user: UserRecord): Promise<string | null> {
  if (!isHdWalletActive()) return null;
  const path = derivationPathForUser(user.id);
  const addr = await (await deriver()).addressForPath(path);
  const owner = watched.get(addr);
  if (owner && owner !== user.id) {
    console.error('[HD] address collision between two users; skipped.');
    return null;
  }
  const current = (user.depositAddresses?.BEP20 || '').trim().toLowerCase();
  if (current === addr) {
    watched.set(addr, user.id);
    pathByUser.set(user.id, path);
    return addr;
  }
  if (!isReplaceableAddress(current) && !getHdConfig().replaceCustomAddresses) return null; // admin custom address: leave alone
  user.depositAddresses = { ...user.depositAddresses, BEP20: addr };
  watched.set(addr, user.id);
  pathByUser.set(user.id, path);
  saveNow();
  if (isDbLoaded()) {
    void upsertUserDb(user).catch((e) => console.error('[HD] saving user address failed:', e));
  }
  return addr;
}

async function assignAll(): Promise<void> {
  for (const u of Object.values(store.users)) {
    try {
      await ensureUserHdAddress(u);
    } catch (err) {
      console.error('[HD] address assignment failed:', err instanceof Error ? err.message : err);
    }
  }
}

function usedInMemory(key: string): boolean {
  const k = key.toLowerCase();
  return store.transactions.some(
    (t) => t.type === 'deposit' && t.status === 'approved' && (t.txHash || '').toLowerCase() === k
  );
}

function creditDeposit(d: {
  userId: string;
  address: string;
  key: string;
  txHash: string;
  amountUsd: number;
  blockNumber: number;
}): boolean {
  const tx = recordTransaction(
    d.userId,
    'deposit',
    'USDT',
    d.amountUsd,
    `USDT (BEP20) deposit detected on-chain: ${d.amountUsd.toFixed(2)} USDT`,
    { status: 'pending', network: 'BEP20', walletType: 'main', address: d.address, txHash: d.key }
  );
  const ok = approveDepositTransaction(tx, {
    reviewedBy: HD_REVIEWER,
    txHash: d.key,
    adminNote: `HD wallet auto-credit (block #${d.blockNumber})`,
    isAutoOnchain: true,
  });
  if (ok) sweepAddresses.add(d.address.toLowerCase());
  else tx.status = 'rejected';
  return ok;
}

let lastHeartbeat = 0;
let lastErrorLog = 0;
let scanBusy = false;
let sweepBusy = false;

export async function runHdScan(fromBlock?: number) {
  if (!isHdWalletActive() || scanBusy) return null;
  scanBusy = true;
  try {
    const result = await scanHdDeposits(
      {
        chain: await chain(),
        cfg: getHdConfig(),
        state: scanState,
        watched: () => watched,
        isUsed: async (key) => {
          if (usedInMemory(key)) return true;
          return (await isDepositTxHashUsedDb(key)) === true;
        },
        credit: creditDeposit,
      },
      fromBlock
    );
    scanState.lastError = null;
    const now = Date.now();
    if (result.credited > 0 || now - lastHeartbeat > 5 * 60_000) {
      lastHeartbeat = now;
      console.log(
        `[HD] scan ok: blocks ${result.fromBlock}-${result.toBlock}, watching ${watched.size} addresses, credited ${result.credited}`
      );
    }
    return result;
  } catch (err) {
    scanState.lastError = err instanceof Error ? err.message.slice(0, 200) : 'scan failed';
    const now = Date.now();
    if (now - lastErrorLog > 60_000) {
      lastErrorLog = now;
      console.error(`[HD] scan error: ${scanState.lastError}`);
    }
    return null;
  } finally {
    scanState.lastRunAt = Date.now();
    scanBusy = false;
  }
}

export async function runHdSweep(): Promise<SweepRecord[]> {
  const c = getHdConfig();
  if (!isHdWalletActive() || !c.sweepEnabled || sweepBusy) return [];
  sweepBusy = true;
  try {
    const addrToUser = (a: string) => watched.get(a);
    return await sweepHdDeposits({
      chain: await chain(),
      cfg: c,
      candidates: () =>
        [...sweepAddresses].flatMap((address) => {
          const userId = addrToUser(address);
          const path = userId ? pathByUser.get(userId) : undefined;
          return userId && path ? [{ address, userId, path }] : [];
        }),
      onEmpty: (a) => sweepAddresses.delete(a.toLowerCase()),
      onSwept: (rec) => {
        recentSweeps.unshift(rec);
        if (recentSweeps.length > 50) recentSweeps.length = 50;
        store.adminLogs.unshift({
          id: `adm_${crypto.randomUUID().slice(0, 12)}`,
          adminEmail: HD_REVIEWER,
          action: rec.error ? 'HD_SWEEP_FAILED' : 'HD_SWEEP',
          targetUserId: rec.userId,
          reason: rec.error
            ? `${rec.address}: ${rec.error}`
            : `${rec.amountUsd.toFixed(2)} USDT ${rec.address} -> mother (${rec.txHash})`,
          createdAt: rec.at,
        });
        if (store.adminLogs.length > 200) store.adminLogs.length = 200;
      },
    });
  } finally {
    sweepBusy = false;
  }
}

export function getHdStatus() {
  const c = getHdConfig();
  return {
    enabled: c.enabled,
    active: isHdWalletActive(),
    sweepEnabled: c.sweepEnabled,
    problems: c.problems,
    motherAddress: c.motherAddress || null,
    confirmations: c.confirmations,
    minDepositUsd: c.minDepositUsd,
    minSweepUsd: c.minSweepUsd,
    addressesAssigned: watched.size,
    awaitingSweep: sweepAddresses.size,
    scan: { ...scanState },
    recentSweeps: recentSweeps.slice(0, 20),
  };
}

let timer: ReturnType<typeof setInterval> | null = null;
export function startHdWalletWorker(): void {
  const c = getHdConfig();
  if (!c.enabled) return;
  if (c.problems.length) {
    console.error('[HD] wallet disabled, configuration problems:', c.problems.join(' | '));
    return;
  }
  if (timer) return;
  // Re-arm sweeping for earlier auto-credited deposits that may not be swept yet.
  void assignAll().then(() => {
    console.log(`[HD] ${watched.size} user deposit addresses assigned.`);
    for (const t of store.transactions) {
      if (t.type === 'deposit' && t.status === 'approved' && t.reviewedBy === HD_REVIEWER && t.address) {
        sweepAddresses.add(t.address.toLowerCase());
      }
    }
  });
  let tick = 0;
  timer = setInterval(() => {
    if (!isDbLoaded()) return;
    tick += 1;
    void (async () => {
      if (tick % 3 === 0) await assignAll(); // pick up newly registered users
      await runHdScan();
      await runHdSweep();
    })().catch((err) => console.warn('[HD] worker error:', err instanceof Error ? err.message : err));
  }, c.pollMs);
  console.log(`[HD] wallet worker started (sweeping ${c.sweepEnabled ? 'ON' : 'OFF'}).`);
}
