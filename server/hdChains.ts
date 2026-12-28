/**
 * Runtime for the Solana and Tron personal deposit addresses (see hdChainsCore.ts for the rules
 * and env vars). A player's address is watched for HD_CHAINS_WATCH_HOURS after they last open it
 * in the cashier, and after every deposit. Deposits are credited to the Main wallet automatically.
 * Sweeping to the mother wallets is off until HD_SOL_SWEEP_ENABLED / HD_TRON_SWEEP_ENABLED is set.
 */
import crypto from 'node:crypto';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import { isDepositTxHashUsedDb } from '../src/db/repository.ts';
import { txNetworkTagFor } from '../src/lib/chains.ts';
import { getCoinPrices } from './coinPrices.ts';
import {
  AUTO_COINS,
  LAMPORTS_PER_SOL,
  SUN_PER_TRX,
  parseSolanaSecret,
  planCredits,
  readChainsConfig,
  solSweepLamports,
  trxSweepSun,
  type AutoChain,
  type AutoCoin,
  type ChainsConfig,
  type Incoming,
} from './hdChainsCore.ts';
import {
  addressFor,
  solanaBalances,
  solanaIncoming,
  solanaSweepSol,
  solanaSweepToken,
  tronBalanceSun,
  tronIncoming,
  tronSweepTrx,
} from './hdChainsNet.ts';
import { approveDepositTransaction } from './onchainVerifier.ts';
import { isDbLoaded, recordTransaction, store } from './store.ts';

export const HD_CHAINS_REVIEWER = 'hd-chains-auto';

const TABLE_SQL = `CREATE TABLE IF NOT EXISTS "hd_chain_watch" (
  "user_id" text NOT NULL,
  "chain" text NOT NULL,
  "address" text NOT NULL,
  "watch_until_ms" bigint NOT NULL,
  "needs_sweep" boolean NOT NULL DEFAULT false,
  PRIMARY KEY ("user_id", "chain")
)`;

interface WatchRow {
  userId: string;
  chain: AutoChain;
  address: string;
  watchUntil: number;
  needsSweep: boolean;
}

let cfg: ChainsConfig | null = null;
export function getChainsConfig(): ChainsConfig {
  if (!cfg) cfg = readChainsConfig(process.env);
  return cfg;
}
export function isChainsActive(): boolean {
  const c = getChainsConfig();
  return c.enabled && c.problems.length === 0;
}

const rows = new Map<string, WatchRow>(); // `${chain}:${userId}`
const byAddress = new Map<string, string>(); // address -> userId
let loaded: Promise<void> | null = null;
const pool = () => (isPostgresConfigured() ? createPool() : null);

async function ensureLoaded(): Promise<void> {
  if (!loaded) {
    loaded = (async () => {
      const p = pool();
      if (!p) return;
      await p.query(TABLE_SQL);
      const res = await p.query(`SELECT user_id, chain, address, watch_until_ms, needs_sweep FROM hd_chain_watch`);
      for (const r of res.rows as Array<Record<string, unknown>>) {
        const row: WatchRow = {
          userId: String(r.user_id),
          chain: r.chain === 'SOL' ? 'SOL' : 'TRC20',
          address: String(r.address),
          watchUntil: Number(r.watch_until_ms) || 0,
          needsSweep: Boolean(r.needs_sweep),
        };
        rows.set(`${row.chain}:${row.userId}`, row);
        byAddress.set(row.address, row.userId);
      }
    })().catch((err) => {
      loaded = null;
      throw err;
    });
  }
  return loaded;
}

async function saveRow(row: WatchRow): Promise<void> {
  rows.set(`${row.chain}:${row.userId}`, row);
  byAddress.set(row.address, row.userId);
  const p = pool();
  if (!p) return;
  await p.query(
    `INSERT INTO hd_chain_watch (user_id, chain, address, watch_until_ms, needs_sweep) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (user_id, chain) DO UPDATE SET address = EXCLUDED.address, watch_until_ms = EXCLUDED.watch_until_ms, needs_sweep = EXCLUDED.needs_sweep`,
    [row.userId, row.chain, row.address, row.watchUntil, row.needsSweep]
  );
}

/** The player's personal address on Solana or Tron, and start watching it. Null when the feature is off. */
export async function ensureChainAddress(userId: string, chain: AutoChain): Promise<string | null> {
  if (!isChainsActive()) return null;
  await ensureLoaded();
  const address = await addressFor(chain, userId);
  const owner = byAddress.get(address);
  if (owner && owner !== userId) {
    console.error('[HD chains] address collision between two users; skipped.');
    return null;
  }
  const prev = rows.get(`${chain}:${userId}`);
  await saveRow({
    userId,
    chain,
    address,
    watchUntil: Date.now() + getChainsConfig().watchMs,
    needsSweep: prev?.needsSweep ?? false,
  });
  return address;
}

/** Coins and chains that currently have personal addresses (for the cashier and withdraw options). */
export function activeAutoCoins(): Array<{ coin: AutoCoin; chain: AutoChain }> {
  if (!isChainsActive()) return [];
  return (Object.keys(AUTO_COINS) as AutoChain[]).flatMap((chain) => AUTO_COINS[chain].map((coin) => ({ coin, chain })));
}

function usedInMemory(key: string): boolean {
  const k = key.toLowerCase();
  return store.transactions.some((t) => t.type === 'deposit' && t.status === 'approved' && (t.txHash || '').toLowerCase() === k);
}

const status = {
  lastRunAt: 0 as number,
  lastError: null as string | null,
  lastErrorAt: 0 as number,
  credited: 0,
  recentSweeps: [] as Array<{ at: number; chain: AutoChain; coin: AutoCoin; address: string; amount: number; txHash?: string; error?: string }>,
};

function creditOne(plan: ReturnType<typeof planCredits>[number]): boolean {
  const { incoming: inc, userId, usdAmount, priceUsd } = plan;
  const tag = txNetworkTagFor(inc.coin, inc.chain);
  const native = inc.coin === 'USDT' || inc.coin === 'USDC' ? `${inc.amount.toFixed(2)} ${inc.coin}` : `${Number(inc.amount.toFixed(6))} ${inc.coin} (≈ ${usdAmount.toFixed(2)} USDT @ $${priceUsd.toFixed(4)})`;
  const tx = recordTransaction(userId, 'deposit', 'USDT', usdAmount, `${inc.coin} (${tag}) deposit detected on-chain: ${native}`, {
    status: 'pending',
    network: tag,
    walletType: 'main',
    address: inc.address,
    txHash: inc.key,
  });
  const ok = approveDepositTransaction(tx, {
    reviewedBy: HD_CHAINS_REVIEWER,
    txHash: inc.key,
    // Keep what actually arrived on the record; the credited amount is always in USDT.
    adminNote: `${native} · personal ${inc.chain === 'SOL' ? 'Solana' : 'Tron'} address`,
    isAutoOnchain: true,
  });
  if (!ok) tx.status = 'rejected';
  return ok;
}

/** Error text for the admin panel: web addresses shortened to their host, so an RPC key in a URL never shows. */
function cleanError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  return raw.replace(/https?:\/\/([^/\s?#]+)[^\s]*/gi, '$1').slice(0, 300);
}

let busy = false;
/**
 * Look for new deposits. Normally only addresses opened in the cashier in the last
 * HD_CHAINS_WATCH_HOURS are checked; `all` also checks every older address, so a player who saved
 * their address and sends days later is still credited (the worker does this every
 * HD_CHAINS_IDLE_SCAN_MINUTES, 30 by default).
 */
export async function runChainsScan(opts: { all?: boolean } = {}): Promise<{ checked: number; credited: number }> {
  if (!isChainsActive() || busy) return { checked: 0, credited: 0 };
  busy = true;
  let checked = 0;
  let credited = 0;
  let scanError: string | null = null;
  try {
    await ensureLoaded();
    const now = Date.now();
    const active = [...rows.values()].filter((r) => opts.all || r.watchUntil > now);
    if (!active.length) return { checked: 0, credited: 0 };
    const prices = await getCoinPrices().catch(() => ({}));
    for (const row of active) {
      let seen: Incoming[] = [];
      try {
        seen = row.chain === 'SOL' ? await solanaIncoming(row.address) : await tronIncoming(row.address);
      } catch (err) {
        scanError = `${row.chain === 'SOL' ? 'Solana' : 'Tron'}: ${cleanError(err, 'scan failed')}`;
        continue;
      } finally {
        // A short pause between addresses keeps the free public RPCs from rate-limiting the scan.
        if (active.length > 1) await new Promise((r) => setTimeout(r, 200));
      }
      checked += 1;
      const dbUsed = new Set<string>();
      for (const s of seen) {
        if (!usedInMemory(s.key) && (await isDepositTxHashUsedDb(s.key)) === true) dbUsed.add(s.key.toLowerCase());
      }
      const plans = planCredits(
        seen,
        (a) => (a === row.address ? row.userId : undefined),
        (k) => usedInMemory(k) || dbUsed.has(k),
        prices,
        getChainsConfig().minDepositUsd
      );
      for (const plan of plans) {
        if (creditOne(plan)) {
          credited += 1;
          await saveRow({ ...row, watchUntil: Date.now() + getChainsConfig().watchMs, needsSweep: true });
        }
      }
    }
    status.credited += credited;
    // The last error stays visible only while it keeps happening.
    if (scanError) {
      status.lastError = scanError;
      status.lastErrorAt = Date.now();
    } else if (checked > 0) {
      status.lastError = null;
    }
    return { checked, credited };
  } finally {
    status.lastRunAt = Date.now();
    busy = false;
  }
}

function logSweep(rec: (typeof status.recentSweeps)[number], userId: string) {
  status.recentSweeps.unshift(rec);
  if (status.recentSweeps.length > 50) status.recentSweeps.length = 50;
  store.adminLogs.unshift({
    id: `adm_${crypto.randomUUID().slice(0, 12)}`,
    adminEmail: HD_CHAINS_REVIEWER,
    action: rec.error ? 'HD_CHAIN_SWEEP_FAILED' : 'HD_CHAIN_SWEEP',
    targetUserId: userId,
    reason: rec.error ? `${rec.coin} ${rec.address}: ${rec.error}` : `${rec.amount} ${rec.coin} ${rec.address} -> mother (${rec.txHash})`,
    createdAt: rec.at,
  });
  if (store.adminLogs.length > 200) store.adminLogs.length = 200;
}

let sweepBusy = false;
/** Move swept-ready balances to the mother wallets. Does nothing unless the sweep switches are on. */
export async function runChainsSweep(): Promise<number> {
  const c = getChainsConfig();
  if (!isChainsActive() || sweepBusy || (!c.solSweep && !c.tronSweep)) return 0;
  sweepBusy = true;
  let moved = 0;
  try {
    await ensureLoaded();
    const prices = await getCoinPrices().catch(() => ({} as Record<string, number>));
    for (const row of [...rows.values()].filter((r) => r.needsSweep)) {
      let leftover = false;
      try {
        if (row.chain === 'SOL' && c.solSweep && row.address !== c.solMother) {
          const gas = parseSolanaSecret(process.env.HD_SOL_GAS_PRIVATE_KEY);
          const bal = await solanaBalances(row.address);
          for (const coin of ['USDT', 'USDC'] as const) {
            const raw = bal[coin];
            if (raw <= 0n) continue;
            const usd = Number(raw) / 1e6;
            if (usd < c.minSweepUsd || !gas) {
              leftover = true;
              continue;
            }
            const rec = { at: Date.now(), chain: 'SOL' as const, coin, address: row.address, amount: usd } as (typeof status.recentSweeps)[number];
            try {
              rec.txHash = await solanaSweepToken(row.userId, coin, c.solMother, raw, gas);
              moved += 1;
            } catch (err) {
              rec.error = cleanError(err, 'sweep failed').slice(0, 200);
              leftover = true;
            }
            logSweep(rec, row.userId);
          }
          const solPrice = prices.SOL;
          // Re-read after token sweeps; the token sweeps are paid by the gas wallet, not this balance.
          const lamports = (await solanaBalances(row.address)).SOL;
          const minLamports = solPrice ? Math.ceil((c.minSweepUsd / solPrice) * LAMPORTS_PER_SOL) : Number.MAX_SAFE_INTEGER;
          const send = solSweepLamports(lamports, minLamports);
          if (send > 0) {
            const rec = { at: Date.now(), chain: 'SOL' as const, coin: 'SOL' as const, address: row.address, amount: send / LAMPORTS_PER_SOL } as (typeof status.recentSweeps)[number];
            try {
              rec.txHash = await solanaSweepSol(row.userId, c.solMother, send);
              moved += 1;
            } catch (err) {
              rec.error = cleanError(err, 'sweep failed').slice(0, 200);
              leftover = true;
            }
            logSweep(rec, row.userId);
          } else if (lamports > 0 && !solPrice) {
            leftover = true;
          }
        } else if (row.chain === 'TRC20' && c.tronSweep && row.address !== c.tronMother) {
          const sun = await tronBalanceSun(row.address);
          const trxPrice = prices.TRX;
          const minSun = trxPrice ? Math.ceil((c.minSweepUsd / trxPrice) * SUN_PER_TRX) : Number.MAX_SAFE_INTEGER;
          const send = trxSweepSun(sun, minSun);
          if (send > 0) {
            const rec = { at: Date.now(), chain: 'TRC20' as const, coin: 'TRX' as const, address: row.address, amount: send / SUN_PER_TRX } as (typeof status.recentSweeps)[number];
            try {
              rec.txHash = await tronSweepTrx(row.userId, c.tronMother, send);
              moved += 1;
            } catch (err) {
              rec.error = cleanError(err, 'sweep failed').slice(0, 200);
              leftover = true;
            }
            logSweep(rec, row.userId);
          } else if (sun > 0 && !trxPrice) {
            leftover = true;
          }
        } else {
          leftover = true; // this chain's sweeping is off
        }
      } catch (err) {
        status.lastError = cleanError(err, 'sweep failed');
        status.lastErrorAt = Date.now();
        leftover = true;
      }
      if (!leftover) await saveRow({ ...row, needsSweep: false });
    }
    return moved;
  } finally {
    sweepBusy = false;
  }
}

export function getChainsStatus() {
  const c = getChainsConfig();
  const now = Date.now();
  const all = [...rows.values()];
  return {
    enabled: c.enabled,
    active: isChainsActive(),
    problems: c.problems,
    solSweep: c.solSweep,
    tronSweep: c.tronSweep,
    solMother: c.solMother || null,
    tronMother: c.tronMother || null,
    addresses: { SOL: all.filter((r) => r.chain === 'SOL').length, TRC20: all.filter((r) => r.chain === 'TRC20').length },
    watchingNow: all.filter((r) => r.watchUntil > now).length,
    awaitingSweep: all.filter((r) => r.needsSweep).length,
    lastRunAt: status.lastRunAt,
    lastError: status.lastError,
    lastErrorAt: status.lastErrorAt,
    hasSolRpc: Boolean((process.env.SOLANA_RPC_URL || '').trim()),
    hasTronKey: Boolean((process.env.TRONGRID_API_KEY || '').trim()),
    hasSolGasKey: Boolean((process.env.HD_SOL_GAS_PRIVATE_KEY || '').trim()),
    credited: status.credited,
    recentSweeps: status.recentSweeps.slice(0, 20),
  };
}

let timer: ReturnType<typeof setInterval> | null = null;
export function startChainsWorker(): void {
  const c = getChainsConfig();
  if (!c.enabled) return;
  if (c.problems.length) {
    console.error('[HD chains] disabled, configuration problems:', c.problems.join(' | '));
    return;
  }
  if (timer) return;
  const idleMs = Math.min(24 * 60, Math.max(5, Number(process.env.HD_CHAINS_IDLE_SCAN_MINUTES) || 30)) * 60_000;
  let lastAllAt = 0;
  timer = setInterval(() => {
    if (!isDbLoaded()) return;
    void (async () => {
      const all = Date.now() - lastAllAt >= idleMs;
      const r = await runChainsScan({ all });
      if (all) lastAllAt = Date.now();
      if (r.credited) console.log(`[HD chains] credited ${r.credited} deposit(s) on ${r.checked} address(es).`);
      await runChainsSweep();
    })().catch((err) => console.warn('[HD chains] worker error:', cleanError(err, 'worker error')));
  }, c.pollMs);
  console.log(`[HD chains] Solana/Tron personal addresses on (sweeping: Solana ${c.solSweep ? 'ON' : 'OFF'}, Tron ${c.tronSweep ? 'ON' : 'OFF'}).`);
}
