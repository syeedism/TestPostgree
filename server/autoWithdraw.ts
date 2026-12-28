/**
 * Automatic withdrawal worker. Off until an admin switches it on, and it needs AUTO_WD_PRIVATE_KEY.
 *
 * No double payment: a request is marked processing and saved (the player can no longer cancel) and
 * the signed transaction's hash is saved BEFORE it is broadcast. A payment is never sent twice; when
 * the outcome is unclear it is checked on chain and otherwise left for the admin.
 */
import type { Request, Response, Router } from 'express';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import { getWalletRequestsDb, upsertTransactionDb } from '../src/db/repository.ts';
import { AUTO_NETWORKS, AUTO_REVIEWER, manualReason, quotedBnb, readAutoConfig, type AutoCoin } from './autoWithdrawCore.ts';
import { BSC_TOKENS, BSC_USDT_CONTRACT, readHdConfig, usdToRaw } from './hdWalletCore.ts';
import { analyzeMultiAccount } from './multiAccount.ts';
import { badgeSendsWithdrawalsToReview, loadSocial } from './social.ts';
import { isDbLoaded, store } from './store.ts';
import type { TransactionRecord } from './types.ts';

const cfg = readAutoConfig(process.env);
const MIN_BNB = 500_000_000_000_000n; // 0.0005 BNB, enough for several transfers
/** How long an unconfirmed payment is left alone before it can be handed back to the admin. */
const GIVE_UP_AFTER_MS = 10 * 60_000;

let enabledSince = 0;
let loaded = false;
let lastProblem: string | null = null;
/** Requests left to the admin because the account looks like a second account. */
const suspects = new Set<string>();

async function db() {
  if (!isPostgresConfigured()) return null;
  const p = createPool();
  if (p) await p.query('CREATE TABLE IF NOT EXISTS "auto_withdraw_state" ("id" int PRIMARY KEY, "enabled_since" bigint NOT NULL)');
  return p;
}
async function loadState() {
  if (loaded) return;
  const p = await db();
  if (p) enabledSince = Number((await p.query('SELECT enabled_since FROM auto_withdraw_state WHERE id = 1')).rows[0]?.enabled_since ?? 0);
  loaded = true;
}
async function saveState(since: number) {
  const p = await db();
  if (p) await p.query('INSERT INTO auto_withdraw_state (id, enabled_since) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET enabled_since = $1', [since]);
  enabledSince = since;
  loaded = true;
}

async function chain() {
  const ethers = await import('ethers');
  const network = ethers.Network.from(56);
  const provider = new ethers.JsonRpcProvider(readHdConfig(process.env).rpcUrls[0], network, { staticNetwork: network, batchMaxCount: 1 });
  const wallet = new ethers.Wallet(cfg.privateKey, provider);
  const abi = ['function balanceOf(address) view returns (uint256)', 'function transfer(address to, uint256 amount) returns (bool)'];
  const token = new ethers.Contract(BSC_USDT_CONTRACT, abi, wallet);
  const usdc = new ethers.Contract(BSC_TOKENS.USDC, abi, wallet);
  return { ethers, provider, wallet, token, usdc };
}

async function history(): Promise<TransactionRecord[]> {
  const rows = (await getWalletRequestsDb({ limit: 1000, types: ['withdrawal'] })) ?? [];
  const all = new Map(rows.map((t) => [t.id, t]));
  for (const t of store.transactions) if (t.type === 'withdrawal') all.set(t.id, t);
  return [...all.values()];
}

export interface AutoHooks {
  /** Mark the request processed and tell the player. */
  onPaid: (tx: TransactionRecord) => Promise<void>;
  /** The queue changed (processing started, or handed back to the admin). */
  onChanged: (tx: TransactionRecord) => void;
}

/** Hand a request back to the admin. It stays "processing", so the player cannot cancel it. */
async function release(tx: TransactionRecord, why: string, hooks: AutoHooks) {
  tx.reviewedBy = undefined;
  tx.txHash = undefined;
  tx.adminNote = `Auto payment failed: ${why}`.slice(0, 140);
  await upsertTransactionDb(tx);
  hooks.onChanged(tx);
}

/** Settle payments whose result was not seen (slow network, restart). */
async function resolveUnfinished(hooks: AutoHooks) {
  const open = store.transactions.filter((t) => t.type === 'withdrawal' && t.status === 'pending' && t.reviewedBy === AUTO_REVIEWER);
  if (!open.length) return;
  const { provider, wallet } = await chain();
  for (const tx of open) {
    // No hash saved means nothing was ever broadcast.
    if (!tx.txHash) {
      await release(tx, 'stopped before sending; nothing was sent', hooks);
      continue;
    }
    const receipt = await provider.getTransactionReceipt(tx.txHash);
    if (receipt?.status === 1) await hooks.onPaid(tx);
    else if (receipt) await release(tx, 'the transaction failed on chain; nothing was sent', hooks);
    else {
      const nonce = Number(/nonce (\d+)/.exec(tx.adminNote || '')?.[1] ?? NaN);
      if (Date.now() - (tx.processingAt ?? 0) < GIVE_UP_AFTER_MS || !Number.isFinite(nonce)) continue;
      // Another transaction used this nonce, so this one can never be mined.
      if ((await provider.getTransactionCount(wallet.address, 'latest')) > nonce
        // Look again: it may have been mined between the two calls.
        && !(await provider.getTransactionReceipt(tx.txHash))) {
        await release(tx, `not confirmed, check BscScan before paying: ${tx.txHash}`, hooks);
      }
    }
  }
}

/** What the player receives, in words ("7.5 USDC", "0.012 BNB (≈ 7.5 USDT @ $607.53)"). */
export function payoutWords(tx: TransactionRecord): { coin: AutoCoin; words: string } {
  const coin = AUTO_NETWORKS[tx.network || ''] ?? 'USDT';
  const usd = Math.abs(tx.amount);
  if (coin !== 'BNB') return { coin, words: `${usd} ${coin}` };
  const q = quotedBnb(tx.details, usd);
  return { coin, words: q ? `${q.bnb} BNB (≈ ${usd} USDT @ $${q.priceUsd.toFixed(4)})` : `≈ ${usd} USD in BNB` };
}

async function pay(tx: TransactionRecord, hooks: AutoHooks) {
  const { ethers, provider, wallet, token, usdc } = await chain();
  const { coin, words } = payoutWords(tx);
  const bnbBalance = await provider.getBalance(wallet.address);
  let request: { to?: string | null; data?: string; value?: bigint };
  const to = ethers.getAddress(tx.address!.toLowerCase());
  if (coin === 'BNB') {
    const q = quotedBnb(tx.details, Math.abs(tx.amount));
    if (!q) throw new Error('BNB amount could not be read from the request.');
    const value = ethers.parseEther(q.bnb);
    if (bnbBalance < value + MIN_BNB) throw new Error('Payout wallet has too little BNB.');
    request = { to, value };
  } else {
    const amount = usdToRaw(Math.abs(tx.amount));
    const contract = coin === 'USDC' ? usdc : token;
    if (((await contract.balanceOf(wallet.address)) as bigint) < amount) throw new Error(`Payout wallet has too little ${coin}.`);
    if (bnbBalance < MIN_BNB) throw new Error('Payout wallet has too little BNB for gas.');
    request = await contract.transfer.populateTransaction(to, amount);
  }
  // Check again: the player may have cancelled, or the admin acted, while we were looking.
  if (tx.status !== 'pending' || tx.processingAt) return;
  tx.processingAt = Date.now();
  tx.reviewedBy = AUTO_REVIEWER;
  // Keeps the quoted BNB amount in the text, so a payment handed back to the admin still shows it.
  tx.details = `${coin} (BEP20) withdrawal processing: ${words}`;
  try {
    await upsertTransactionDb(tx);
  } catch (e) {
    tx.processingAt = undefined;
    tx.reviewedBy = undefined;
    throw e;
  }
  hooks.onChanged(tx);

  let signed: string;
  try {
    const full = await wallet.populateTransaction(request);
    signed = await wallet.signTransaction(full);
    tx.txHash = ethers.Transaction.from(signed).hash!;
    tx.adminNote = `Auto payment (nonce ${full.nonce})`;
    await upsertTransactionDb(tx);
  } catch (e) {
    await release(tx, `not sent: ${(e as Error).message}`, hooks);
    throw e;
  }
  // From here the payment may be on its way: never release on an error, resolveUnfinished checks it.
  await provider.broadcastTransaction(signed);
  const receipt = await provider.waitForTransaction(tx.txHash, 1, 90_000);
  if (receipt?.status === 1) await hooks.onPaid(tx);
}

let busy = false;
async function tick(hooks: AutoHooks) {
  if (busy || !cfg.privateKey || !isDbLoaded()) return;
  busy = true;
  try {
    await loadState();
    await loadSocial();
    // Unfinished payments are settled even after the switch is turned off.
    await resolveUnfinished(hooks);
    if (!enabledSince) return;
    // One payment at a time: wait until the earlier one is settled.
    if (store.transactions.some((t) => t.status === 'pending' && t.reviewedBy === AUTO_REVIEWER)) return;
    const all = await history();
    const depositAddresses = new Set(
      Object.values(store.users).map((u) => (u.depositAddresses?.BEP20 || '').toLowerCase()).filter(Boolean)
    );
    // Oldest first, one per tick.
    const next = store.transactions
      .filter((t) => t.type === 'withdrawal' && t.status === 'pending' && !t.processingAt && !suspects.has(t.id))
      .sort((a, b) => a.createdAt - b.createdAt)
      .find((t) => !manualReason({ tx: t, user: store.users[t.userId], history: all, depositAddresses, enabledSince, now: Date.now(), badgeReview: badgeSendsWithdrawalsToReview(t.userId) }, cfg));
    if (next) {
      const report = await analyzeMultiAccount(store.users[next.userId]);
      if (report.candidates.some((x) => x.verdict === 'likely' || x.verdict === 'very_likely')) suspects.add(next.id);
      else await pay(next, hooks);
    }
    lastProblem = null;
  } catch (e) {
    lastProblem = ((e as Error)?.message || 'error').slice(0, 200);
    console.error('[auto-wd]', lastProblem);
  } finally {
    busy = false;
  }
}

type Guard = (req: any, res: Response, next: any) => void;

export function registerAutoWithdraw(
  router: Router,
  requireAdmin: Guard,
  audit: (adminEmail: string, action: string, reason: string) => Promise<void>,
  hooks: AutoHooks
) {
  const status = async () => {
    await loadState();
    let address: string | null = null;
    let usdt: number | null = null;
    let usdcBal: number | null = null;
    let bnb: number | null = null;
    if (cfg.privateKey) {
      try {
        const { ethers, provider, wallet, token, usdc } = await chain();
        address = wallet.address;
        usdt = Number(ethers.formatUnits((await token.balanceOf(wallet.address)) as bigint, 18));
        usdcBal = Number(ethers.formatUnits((await usdc.balanceOf(wallet.address)) as bigint, 18));
        bnb = Number(ethers.formatEther(await provider.getBalance(wallet.address)));
      } catch (e) {
        lastProblem = ((e as Error)?.message || 'error').slice(0, 200);
      }
    }
    return {
      enabled: enabledSince > 0,
      hasKey: Boolean(cfg.privateKey),
      address,
      usdt,
      usdc: usdcBal,
      bnb,
      maxUsd: cfg.maxUsd,
      userDailyUsd: cfg.userDailyUsd,
      totalDailyUsd: cfg.totalDailyUsd,
      minAccountDays: cfg.minAccountDays,
      lastProblem,
    };
  };

  router.get('/admin/auto-withdraw', requireAdmin, async (_req: Request, res: Response) => {
    try {
      res.json(await status());
    } catch (e) {
      console.error('[auto-wd] status failed:', (e as Error)?.message);
      res.status(500).json({ error: 'Could not read auto withdrawal status.' });
    }
  });

  router.post('/admin/auto-withdraw', requireAdmin, async (req: Request & { authUser?: { email: string } }, res: Response) => {
    const enabled = req.body?.enabled === true;
    if (enabled && !cfg.privateKey) {
      res.status(400).json({ error: 'Add AUTO_WD_PRIVATE_KEY in Render first.' });
      return;
    }
    try {
      await saveState(enabled ? Date.now() : 0);
      await audit(req.authUser!.email, enabled ? 'AUTO_WITHDRAW_ON' : 'AUTO_WITHDRAW_OFF', 'Automatic withdrawal switch');
      res.json(await status());
    } catch (e) {
      console.error('[auto-wd] switch failed:', (e as Error)?.message);
      res.status(500).json({ error: 'Could not change the switch. Try again.' });
    }
  });

  setInterval(() => void tick(hooks), 20_000).unref();
}
