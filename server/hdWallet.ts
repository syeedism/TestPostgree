/**
 * HD deposit wallet runtime: binds `hdWalletCore` to the store, DB and worker loop.
 * See hdWalletCore.ts for the design and the env vars (all HD_*).
 */
import crypto from 'node:crypto';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import { isDepositTxHashUsedDb, upsertUserDb } from '../src/db/repository.ts';
import { getCoinPrices } from './coinPrices.ts';
import { createBscChain, createHdDeriver, type BscBnbReader, type HdDeriver } from './hdWalletChain.ts';
import {
  derivationPathForUser,
  pickBnbDeposits,
  readHdConfig,
  scanHdDeposits,
  sweepHdDeposits,
  weiToBnb,
  type BnbCredit,
  type BscToken,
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
let chainPromise: Promise<HdChain & BscBnbReader> | null = null;
function chain(): Promise<HdChain & BscBnbReader> {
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
  token?: BscToken;
}): boolean {
  const coin = d.token ?? 'USDT';
  // USDT keeps its old network tag; USDC on BEP20 is tagged like the cashier tags it.
  const network = coin === 'USDT' ? 'BEP20' : 'USDC·BEP20';
  const tx = recordTransaction(
    d.userId,
    'deposit',
    'USDT',
    d.amountUsd,
    `${coin} (BEP20) deposit detected on-chain: ${d.amountUsd.toFixed(2)} ${coin}`,
    { status: 'pending', network, walletType: 'main', address: d.address, txHash: d.key }
  );
  const ok = approveDepositTransaction(tx, {
    reviewedBy: HD_REVIEWER,
    txHash: d.key,
    adminNote: coin === 'USDT' ? `HD wallet auto-credit (block #${d.blockNumber})` : `${d.amountUsd.toFixed(2)} ${coin} · HD wallet auto-credit (block #${d.blockNumber})`,
    isAutoOnchain: true,
  });
  if (ok) sweepAddresses.add(d.address.toLowerCase());
  else tx.status = 'rejected';
  return ok;
}

function creditBnb(d: BnbCredit, priceUsd: number): boolean {
  const bnb = weiToBnb(d.wei);
  const native = `${bnb} BNB (≈ ${d.amountUsd.toFixed(2)} USDT @ $${priceUsd.toFixed(2)})`;
  const tx = recordTransaction(d.userId, 'deposit', 'USDT', d.amountUsd, `BNB (BEP20) deposit detected on-chain: ${native}`, {
    status: 'pending',
    network: 'BNB·BEP20',
    walletType: 'main',
    address: d.address,
    txHash: d.key,
  });
  const ok = approveDepositTransaction(tx, {
    reviewedBy: HD_REVIEWER,
    txHash: d.key,
    adminNote: `${native} · HD wallet auto-credit (block #${d.blockNumber})`,
    isAutoOnchain: true,
  });
  if (ok) sweepAddresses.add(d.address.toLowerCase());
  else tx.status = 'rejected';
  return ok;
}

// ---------------------------------------------------------------- native BNB
//
// BNB transfers leave no logs, so they cannot be found with one cheap query like USDT. Instead the
// balance and nonce of each address whose owner picked BNB in the cashier are checked every pass;
// only when one changes are the blocks in between read for the transfer itself. Watches last
// HD_BNB_WATCH_HOURS (48) after the cashier was opened or the last deposit, and every watched
// address is checked again every HD_BNB_IDLE_SCAN_MINUTES (30) after that.

const BNB_TABLE_SQL = `CREATE TABLE IF NOT EXISTS "hd_bnb_watch" (
  "user_id" text PRIMARY KEY,
  "address" text NOT NULL,
  "watch_until_ms" bigint NOT NULL,
  "last_block" bigint,
  "last_balance" text,
  "last_nonce" integer
)`;

interface BnbWatch {
  userId: string;
  address: string;
  watchUntil: number;
  /** Block the balance and nonce below were read at; null until the first read. */
  lastBlock: number | null;
  lastBalance: bigint;
  lastNonce: number;
}

const bnbWatches = new Map<string, BnbWatch>(); // userId -> watch
let bnbLoaded: Promise<void> | null = null;
const bnbState = { lastRunAt: 0, lastError: null as string | null, credited: 0, lastAllAt: 0 };
const BNB_WATCH_MS = Math.min(24 * 30, Math.max(1, Number(process.env.HD_BNB_WATCH_HOURS) || 48)) * 3_600_000;
const BNB_IDLE_MS = Math.min(24 * 60, Math.max(5, Number(process.env.HD_BNB_IDLE_SCAN_MINUTES) || 30)) * 60_000;
/** Blocks read per address per pass when catching up (BNB Chain makes more than one a second). */
const BNB_MAX_BLOCKS_PER_PASS = 150;

const bnbPool = () => (isPostgresConfigured() ? createPool() : null);

async function loadBnbWatches(): Promise<void> {
  if (!bnbLoaded) {
    bnbLoaded = (async () => {
      const p = bnbPool();
      if (!p) return;
      await p.query(BNB_TABLE_SQL);
      const res = await p.query(`SELECT user_id, address, watch_until_ms, last_block, last_balance, last_nonce FROM hd_bnb_watch`);
      for (const r of res.rows as Array<Record<string, unknown>>) {
        let bal = 0n;
        try {
          bal = BigInt(String(r.last_balance ?? '0'));
        } catch {
          bal = 0n;
        }
        bnbWatches.set(String(r.user_id), {
          userId: String(r.user_id),
          address: String(r.address).toLowerCase(),
          watchUntil: Number(r.watch_until_ms) || 0,
          lastBlock: r.last_block === null || r.last_block === undefined ? null : Number(r.last_block),
          lastBalance: bal,
          lastNonce: Number(r.last_nonce) || 0,
        });
      }
    })().catch((err) => {
      bnbLoaded = null;
      throw err;
    });
  }
  return bnbLoaded;
}

async function saveBnbWatch(w: BnbWatch): Promise<void> {
  bnbWatches.set(w.userId, w);
  const p = bnbPool();
  if (!p) return;
  await p.query(
    `INSERT INTO hd_bnb_watch (user_id, address, watch_until_ms, last_block, last_balance, last_nonce) VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (user_id) DO UPDATE SET address = EXCLUDED.address, watch_until_ms = EXCLUDED.watch_until_ms,
       last_block = EXCLUDED.last_block, last_balance = EXCLUDED.last_balance, last_nonce = EXCLUDED.last_nonce`,
    [w.userId, w.address, w.watchUntil, w.lastBlock, w.lastBalance.toString(), w.lastNonce]
  );
}

/** Coins on BNB Smart Chain that go to the player's own address, besides USDT (for the cashier). */
export function bep20AutoCoins(): Array<{ coin: 'USDC' | 'BNB'; chain: 'BEP20' }> {
  if (!isHdWalletActive()) return [];
  return [
    { coin: 'USDC', chain: 'BEP20' },
    { coin: 'BNB', chain: 'BEP20' },
  ];
}

/** Start (or extend) watching the player's BEP20 address for native BNB. */
export async function watchBnbDeposits(user: UserRecord): Promise<void> {
  const address = await ensureUserHdAddress(user);
  if (!address) return;
  await loadBnbWatches();
  const prev = bnbWatches.get(user.id);
  const w: BnbWatch = prev && prev.address === address
    ? { ...prev, watchUntil: Date.now() + BNB_WATCH_MS }
    : { userId: user.id, address, watchUntil: Date.now() + BNB_WATCH_MS, lastBlock: null, lastBalance: 0n, lastNonce: 0 };
  if (w.lastBlock === null) {
    // Read the starting point now, so a deposit sent right after opening the cashier is not taken as the baseline.
    try {
      const c = await chain();
      const safe = (await c.getBlockNumber()) - getHdConfig().confirmations;
      w.lastBalance = await c.balanceAt(address, safe);
      w.lastNonce = await c.nonceAt(address, safe);
      w.lastBlock = safe;
    } catch (err) {
      console.warn('[HD] BNB watch start failed:', err instanceof Error ? err.message.slice(0, 200) : err);
    }
  }
  await saveBnbWatch(w);
}

let bnbBusy = false;
export async function runBnbScan(opts: { all?: boolean } = {}): Promise<{ checked: number; credited: number }> {
  if (!isHdWalletActive() || bnbBusy) return { checked: 0, credited: 0 };
  bnbBusy = true;
  let checked = 0;
  let credited = 0;
  try {
    await loadBnbWatches();
    const now = Date.now();
    const list = [...bnbWatches.values()].filter((w) => opts.all || w.watchUntil > now);
    if (!list.length) return { checked, credited };
    const price = (await getCoinPrices().catch(() => ({} as Record<string, number>))).BNB;
    if (!price || !(price > 0)) {
      // Never credit at a guess: wait for a price, and leave every cursor where it is.
      bnbState.lastError = 'No BNB price right now; BNB deposits wait for the next check.';
      return { checked, credited };
    }
    const c = await chain();
    const cfg = getHdConfig();
    const safe = (await c.getBlockNumber()) - cfg.confirmations;
    const own = new Set<string>([...watched.keys()]);
    if (cfg.motherAddress) own.add(cfg.motherAddress.toLowerCase());
    const gas = c.gasStationAddress();
    if (gas) own.add(gas);
    let error: string | null = null;
    for (const w of list) {
      try {
        const bal = await c.balanceAt(w.address, safe);
        const nonce = await c.nonceAt(w.address, safe);
        checked += 1;
        if (w.lastBlock === null) {
          await saveBnbWatch({ ...w, lastBlock: safe, lastBalance: bal, lastNonce: nonce });
          continue;
        }
        if (bal === w.lastBalance && nonce === w.lastNonce) {
          if (safe > w.lastBlock) await saveBnbWatch({ ...w, lastBlock: safe });
          continue;
        }
        // Something moved: read the blocks since the last check, a slice at a time.
        const from = w.lastBlock + 1;
        const to = Math.min(safe, w.lastBlock + BNB_MAX_BLOCKS_PER_PASS);
        let next: BnbWatch = { ...w };
        if (to >= from) {
          const transfers = await c.bnbTransfersTo(new Set([w.address]), from, to);
          const picks = await pickBnbDeposits(
            transfers,
            new Map([[w.address, w.userId]]),
            own,
            async (key) => usedInMemory(key) || (await isDepositTxHashUsedDb(key)) === true,
            price,
            cfg.minDepositUsd
          );
          for (const d of picks) {
            if (creditBnb(d, price)) {
              credited += 1;
              next.watchUntil = Date.now() + BNB_WATCH_MS;
            }
          }
          next.lastBlock = to;
        }
        // Only once the reading has caught up does the new balance become the baseline.
        if (to >= safe) next = { ...next, lastBlock: safe, lastBalance: bal, lastNonce: nonce };
        await saveBnbWatch(next);
      } catch (err) {
        error = `BNB: ${err instanceof Error ? err.message.slice(0, 300) : 'check failed'}`;
      }
    }
    bnbState.credited += credited;
    if (error) bnbState.lastError = error;
    else if (checked) bnbState.lastError = null;
    if (credited) console.log(`[HD] credited ${credited} BNB deposit(s).`);
    return { checked, credited };
  } finally {
    bnbState.lastRunAt = Date.now();
    bnbBusy = false;
  }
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
    scanState.lastError = err instanceof Error ? err.message.slice(0, 700) : 'scan failed';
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
    const bnbPriceUsd = (await getCoinPrices().catch(() => ({} as Record<string, number>))).BNB;
    return await sweepHdDeposits({
      chain: await chain(),
      cfg: c,
      bnbPriceUsd,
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
            ? `${rec.coin ?? 'USDT'} ${rec.address}: ${rec.error}`
            : rec.coin === 'BNB'
              ? `${rec.amount ?? 0} BNB (≈ ${rec.amountUsd.toFixed(2)} USD) ${rec.address} -> mother (${rec.txHash})`
              : `${rec.amountUsd.toFixed(2)} ${rec.coin ?? 'USDT'} ${rec.address} -> mother (${rec.txHash})`,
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
    bnb: {
      watched: bnbWatches.size,
      watchingNow: [...bnbWatches.values()].filter((w) => w.watchUntil > Date.now()).length,
      lastRunAt: bnbState.lastRunAt,
      lastError: bnbState.lastError,
      credited: bnbState.credited,
    },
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
      const all = Date.now() - bnbState.lastAllAt >= BNB_IDLE_MS;
      await runBnbScan({ all });
      if (all) bnbState.lastAllAt = Date.now();
      await runHdSweep();
    })().catch((err) => console.warn('[HD] worker error:', err instanceof Error ? err.message : err));
  }, c.pollMs);
  console.log(`[HD] wallet worker started (sweeping ${c.sweepEnabled ? 'ON' : 'OFF'}).`);
}
