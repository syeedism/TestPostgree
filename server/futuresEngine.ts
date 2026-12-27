import crypto from 'node:crypto';
import {
  FUTURES_MARKETS,
  calcLiquidationPrice,
  calcOpenFee,
  calcPositionSize,
  calcSettlement,
  calcUnrealizedPnl,
  checkTpSl,
  clampLeverage,
  shouldLiquidate,
  type FuturesPosition,
} from '../src/utils/futuresMath.ts';
import { upsertFuturesPositionDb, upsertTransactionDb, upsertUserDb } from '../src/db/repository.ts';
import { getFuturesPrice, getFuturesPrices } from './futuresPrices.ts';
import { notifyUserWalletUpdated } from './rainEngine.ts';
import { isDbLoaded, recordTransaction, roundCrypto, saveNow, store } from './store.ts';
import type { FuturesPositionRecord, UserRecord } from './types.ts';
import { hasMaintenancePass } from './maintenancePass.ts';
import { playLimitBlock } from './playerLimits.ts';

export const FUTURES_MIN_MARGIN_USD = 0.5;
export const FUTURES_MAX_OPEN_PER_USER = 10;
const HISTORY_LIMIT_PER_USER = 60;
const MAX_CLOSED_IN_MEMORY = 2500;

export interface FuturesLimits {
  enabled: boolean;
  maxLeverage: number;
  minMarginUsd: number;
  maxMarginUsd: number;
  feeRate: number; // fraction of notional
  /** Market ids admins have switched off (new positions blocked; open ones can still be closed). */
  disabledMarkets: string[];
}

export function getFuturesLimits(): FuturesLimits {
  const s = store.rainConfig.siteSettings;
  return {
    enabled: Boolean(s?.futuresEnabled),
    maxLeverage: Math.min(1000, Math.max(1, Math.round(s?.futuresMaxLeverage ?? 100))),
    minMarginUsd: FUTURES_MIN_MARGIN_USD,
    maxMarginUsd: Math.max(FUTURES_MIN_MARGIN_USD, s?.futuresMaxMarginUsd ?? 1000),
    feeRate: Math.max(0, (s?.futuresFeePercent ?? 0.02) / 100),
    disabledMarkets: Array.isArray(s?.futuresDisabledMarkets) ? s!.futuresDisabledMarkets! : [],
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function gateError(user: UserRecord, limits: FuturesLimits): string | null {
  if (user.suspended) return 'Account is suspended.';
  const limitBlock = playLimitBlock(user, 0);
  if (limitBlock) return limitBlock;
  const settings = store.rainConfig.siteSettings;
  if (settings?.maintenanceMode && !user.isAdmin && !hasMaintenancePass(user.id)) {
    return settings.maintenanceMessage || 'Platform maintenance is in progress.';
  }
  if (!limits.enabled && !user.isAdmin) return 'Futures trading is currently disabled by Admin.';
  return null;
}

async function persistPosition(rec: FuturesPositionRecord) {
  rec.updatedAt = Date.now();
  if (isDbLoaded()) await upsertFuturesPositionDb(rec);
}

function trimClosedHistory() {
  const closed = store.futuresPositions!.filter((p) => p.status === 'closed');
  if (closed.length <= MAX_CLOSED_IN_MEMORY) return;
  closed.sort((a, b) => (b.closedAt || 0) - (a.closedAt || 0));
  const drop = new Set(closed.slice(MAX_CLOSED_IN_MEMORY).map((p) => p.id));
  store.futuresPositions = store.futuresPositions!.filter((p) => !drop.has(p.id));
}

function toMathPosition(rec: FuturesPositionRecord): FuturesPosition {
  return {
    id: rec.id,
    marketId: rec.marketId,
    pairLabel: rec.pairLabel,
    base: rec.base,
    side: rec.side,
    margin: rec.margin,
    leverage: rec.leverage,
    notional: rec.notional,
    size: rec.size,
    entryPrice: rec.entryPrice,
    liquidationPrice: rec.liquidationPrice,
    openFee: rec.openFee,
    takeProfit: rec.takeProfit,
    stopLoss: rec.stopLoss,
    openedAt: rec.openedAt,
    nonce: rec.nonce,
  };
}

function parseLevel(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

export interface OpenFuturesInput {
  marketId: string;
  side: 'long' | 'short';
  margin: number;
  leverage: number;
  takeProfit?: unknown;
  stopLoss?: unknown;
}

export async function openFuturesPosition(
  user: UserRecord,
  input: OpenFuturesInput
): Promise<FuturesPositionRecord> {
  const limits = getFuturesLimits();
  const blocked = gateError(user, limits);
  if (blocked) throw new Error(blocked);

  const market = FUTURES_MARKETS.find((m) => m.id === input.marketId);
  if (!market) throw new Error('Unknown market.');
  if (limits.disabledMarkets.includes(market.id) && !user.isAdmin) {
    throw new Error(`${market.pairLabel} trading is currently disabled by Admin.`);
  }
  if (input.side !== 'long' && input.side !== 'short') throw new Error('Invalid side.');

  const margin = round2(Number(input.margin));
  if (!Number.isFinite(margin) || margin < limits.minMarginUsd) {
    throw new Error(`Minimum margin is $${limits.minMarginUsd.toFixed(2)}.`);
  }
  if (margin > limits.maxMarginUsd) {
    throw new Error(`Maximum margin per position is $${limits.maxMarginUsd.toFixed(2)}.`);
  }
  const leverage = clampLeverage(Number(input.leverage), Math.min(limits.maxLeverage, market.maxLeverage));
  if (!Number.isFinite(Number(input.leverage)) || Number(input.leverage) < 1) {
    throw new Error('Invalid leverage.');
  }
  if (Number(input.leverage) > limits.maxLeverage) {
    throw new Error(`Maximum leverage is ${limits.maxLeverage}x.`);
  }

  const openCount = store.futuresPositions!.filter((p) => p.userId === user.id && p.status === 'open').length;
  if (openCount >= FUTURES_MAX_OPEN_PER_USER) {
    throw new Error(`You can hold at most ${FUTURES_MAX_OPEN_PER_USER} open positions.`);
  }

  const entryPrice = await getFuturesPrice(market.id);
  if (!entryPrice) throw new Error('Live price unavailable right now. Please try again shortly.');

  const fee = round2(calcOpenFee(margin, leverage, limits.feeRate));
  const total = roundCrypto('USDT', margin + fee);
  const balance = user.balances.USDT || 0;
  if (balance + 1e-9 < total) {
    throw new Error(`Insufficient Main Wallet balance (need $${total.toFixed(2)} incl. $${fee.toFixed(2)} fee).`);
  }

  const liquidationPrice = calcLiquidationPrice(input.side, entryPrice, leverage);
  let takeProfit = parseLevel(input.takeProfit);
  let stopLoss = parseLevel(input.stopLoss);
  if (takeProfit !== null) {
    const ok = input.side === 'long' ? takeProfit > entryPrice : takeProfit < entryPrice;
    if (!ok) throw new Error('Take profit must be on the profit side of the entry price.');
  }
  if (stopLoss !== null) {
    const ok =
      input.side === 'long'
        ? stopLoss < entryPrice && stopLoss > liquidationPrice
        : stopLoss > entryPrice && stopLoss < liquidationPrice;
    if (!ok) throw new Error('Stop loss must be between the entry and liquidation price.');
  }
  takeProfit = takeProfit === null ? null : Number(takeProfit.toFixed(market.priceDecimals));
  stopLoss = stopLoss === null ? null : Number(stopLoss.toFixed(market.priceDecimals));

  const now = Date.now();
  const rec: FuturesPositionRecord = {
    id: `fp_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
    userId: user.id,
    status: 'open',
    marketId: market.id,
    pairLabel: market.pairLabel,
    base: market.base,
    side: input.side,
    margin,
    leverage,
    notional: round2(margin * leverage),
    size: calcPositionSize(margin, leverage, entryPrice),
    entryPrice,
    liquidationPrice,
    openFee: fee,
    takeProfit,
    stopLoss,
    openedAt: now,
    nonce: store.futuresPositions!.length + 1,
    updatedAt: now,
  };

  // Debit synchronously (no await between the balance check and the debit).
  user.balances.USDT = roundCrypto('USDT', Math.max(0, balance - total));
  store.futuresPositions!.unshift(rec);
  const tx = recordTransaction(
    user.id,
    'bet',
    'USDT',
    -total,
    `Futures ${rec.side.toUpperCase()} ${rec.pairLabel} ${leverage}x · margin $${margin.toFixed(2)} + fee $${fee.toFixed(2)} (Main Wallet)`,
    { walletType: 'main', status: 'approved' }
  );
  saveNow();
  if (isDbLoaded()) {
    await Promise.all([persistPosition(rec), upsertTransactionDb(tx), upsertUserDb(user)]);
  }
  notifyUserWalletUpdated(user.id);
  return rec;
}

const settling = new Set<string>();

export async function settleFuturesPosition(
  rec: FuturesPositionRecord,
  exitPrice: number,
  reason: 'manual' | 'tp' | 'sl' | 'liquidated'
): Promise<FuturesPositionRecord | null> {
  if (rec.status !== 'open' || settling.has(rec.id)) return null;
  settling.add(rec.id);
  try {
    const user = store.users[rec.userId];
    const result = calcSettlement(toMathPosition(rec), exitPrice, reason);
    // Flip state synchronously so a concurrent close cannot double-pay.
    rec.status = 'closed';
    rec.exitPrice = exitPrice;
    rec.reason = reason;
    rec.realizedPnl = result.realizedPnl;
    rec.roePercent = result.roePercent;
    rec.payout = result.payout;
    rec.closedAt = Date.now();

    let tx = null;
    if (user && result.payout > 0) {
      user.balances.USDT = roundCrypto('USDT', (user.balances.USDT || 0) + result.payout);
    }
    if (user) {
      const label =
        reason === 'liquidated' ? 'LIQUIDATED' : reason === 'tp' ? 'Take profit' : reason === 'sl' ? 'Stop loss' : 'Closed';
      tx = recordTransaction(
        user.id,
        'payout',
        'USDT',
        result.payout,
        `Futures ${rec.side.toUpperCase()} ${rec.pairLabel} ${rec.leverage}x ${label} · PnL ${result.realizedPnl >= 0 ? '+' : ''}$${result.realizedPnl.toFixed(2)} (Main Wallet)`,
        { walletType: 'main', status: 'approved' }
      );
    }
    trimClosedHistory();
    saveNow();
    if (isDbLoaded()) {
      await persistPosition(rec);
      if (tx) await upsertTransactionDb(tx);
      if (user) await upsertUserDb(user);
    }
    if (user) notifyUserWalletUpdated(user.id);
    return rec;
  } finally {
    settling.delete(rec.id);
  }
}

export async function closeFuturesPosition(
  user: UserRecord,
  positionId: string
): Promise<FuturesPositionRecord> {
  if (user.suspended) throw new Error('Account is suspended.');
  const rec = store.futuresPositions!.find((p) => p.id === positionId && p.userId === user.id);
  if (!rec) throw new Error('Position not found.');
  if (rec.status !== 'open') throw new Error('Position already closed.');
  const price = await getFuturesPrice(rec.marketId);
  if (!price) throw new Error('Live price unavailable right now. Please try again shortly.');
  // Re-check automatic triggers first so a late manual close cannot escape a liquidation.
  let reason: 'manual' | 'tp' | 'sl' | 'liquidated' = 'manual';
  let exit = price;
  if (shouldLiquidate(rec.side, price, rec.liquidationPrice)) {
    reason = 'liquidated';
  } else {
    const hit = checkTpSl(rec.side, price, rec.takeProfit, rec.stopLoss);
    if (hit) reason = hit;
  }
  const settled = await settleFuturesPosition(rec, exit, reason);
  if (!settled) throw new Error('Position already closed.');
  return settled;
}

export async function updateFuturesTpSl(
  user: UserRecord,
  positionId: string,
  takeProfit: unknown,
  stopLoss: unknown
): Promise<FuturesPositionRecord> {
  const rec = store.futuresPositions!.find((p) => p.id === positionId && p.userId === user.id);
  if (!rec || rec.status !== 'open') throw new Error('Open position not found.');
  const price = await getFuturesPrice(rec.marketId);
  if (!price) throw new Error('Live price unavailable right now. Please try again shortly.');
  const tp = parseLevel(takeProfit);
  const sl = parseLevel(stopLoss);
  if (tp !== null && !(rec.side === 'long' ? tp > price : tp < price)) {
    throw new Error('Take profit must be on the profit side of the current price.');
  }
  if (
    sl !== null &&
    !(rec.side === 'long'
      ? sl < price && sl > rec.liquidationPrice
      : sl > price && sl < rec.liquidationPrice)
  ) {
    throw new Error('Stop loss must be between the current and liquidation price.');
  }
  rec.takeProfit = tp;
  rec.stopLoss = sl;
  saveNow();
  await persistPosition(rec);
  return rec;
}

let watchdogRunning = false;

/** One pass over all open positions: liquidate / TP / SL against live server prices. */
export async function runFuturesWatchdogOnce(): Promise<number> {
  if (watchdogRunning) return 0;
  const open = store.futuresPositions!.filter((p) => p.status === 'open');
  if (open.length === 0) return 0;
  watchdogRunning = true;
  let settled = 0;
  try {
    const prices = await getFuturesPrices();
    for (const rec of open) {
      const price = prices[rec.marketId];
      if (!price) continue;
      let reason: 'tp' | 'sl' | 'liquidated' | null = null;
      if (shouldLiquidate(rec.side, price, rec.liquidationPrice)) reason = 'liquidated';
      else reason = checkTpSl(rec.side, price, rec.takeProfit, rec.stopLoss);
      if (!reason) continue;
      try {
        // TP/SL fill at the trigger level (no negative slippage); liquidations at the liquidation price.
        const exit =
          reason === 'liquidated' ? rec.liquidationPrice : reason === 'tp' ? (rec.takeProfit as number) : (rec.stopLoss as number);
        const done = await settleFuturesPosition(rec, exit, reason);
        if (done) settled += 1;
      } catch (err) {
        console.error('[futures] settle failed', rec.id, err);
      }
    }
  } finally {
    watchdogRunning = false;
  }
  return settled;
}

export function startFuturesWatchdog(intervalMs = 2000): void {
  setInterval(() => {
    void runFuturesWatchdogOnce().catch((err) => console.error('[futures] watchdog error', err));
  }, intervalMs);
}

export function sanitizePositionForClient(rec: FuturesPositionRecord) {
  return { ...rec, userId: undefined };
}

export async function getFuturesStateForUser(user: UserRecord) {
  const limits = getFuturesLimits();
  const mine = store.futuresPositions!.filter((p) => p.userId === user.id);
  const open = mine.filter((p) => p.status === 'open');
  const history = mine
    .filter((p) => p.status === 'closed')
    .sort((a, b) => (b.closedAt || 0) - (a.closedAt || 0))
    .slice(0, HISTORY_LIMIT_PER_USER);
  const prices = await getFuturesPrices();
  return {
    limits,
    balance: user.balances.USDT || 0,
    prices,
    openPositions: open.map(sanitizePositionForClient),
    history: history.map(sanitizePositionForClient),
    unrealizedPnl: round2(
      open.reduce((sum, p) => sum + (prices[p.marketId] ? calcUnrealizedPnl(p.side, p.entryPrice, prices[p.marketId], p.size) : 0), 0)
    ),
  };
}


/** Admin overview: every open position, recent closed ones and per-user totals. */
export async function getFuturesAdminOverview() {
  const limits = getFuturesLimits();
  const prices = await getFuturesPrices();
  const all = store.futuresPositions!;
  const view = (p: FuturesPositionRecord) => {
    const u = store.users[p.userId];
    const mark = prices[p.marketId];
    return {
      ...p,
      username: u?.username ?? 'unknown',
      email: u?.email ?? '',
      markPrice: mark ?? null,
      unrealizedPnl:
        p.status === 'open' && mark ? round2(calcUnrealizedPnl(p.side, p.entryPrice, mark, p.size)) : null,
    };
  };
  const open = all.filter((p) => p.status === 'open').map(view);
  const recentClosed = all
    .filter((p) => p.status === 'closed')
    .sort((a, b) => (b.closedAt || 0) - (a.closedAt || 0))
    .slice(0, 50)
    .map(view);

  const byUser = new Map<string, { userId: string; username: string; balance: number; openCount: number; openMargin: number; openNotional: number; realizedPnl: number; trades: number; unrealizedPnl: number }>();
  for (const p of all) {
    const u = store.users[p.userId];
    const row =
      byUser.get(p.userId) ??
      { userId: p.userId, username: u?.username ?? 'unknown', balance: u?.balances.USDT || 0, openCount: 0, openMargin: 0, openNotional: 0, realizedPnl: 0, trades: 0, unrealizedPnl: 0 };
    row.trades += 1;
    if (p.status === 'open') {
      row.openCount += 1;
      row.openMargin = round2(row.openMargin + p.margin);
      row.openNotional = round2(row.openNotional + p.notional);
      const mark = prices[p.marketId];
      if (mark) row.unrealizedPnl = round2(row.unrealizedPnl + calcUnrealizedPnl(p.side, p.entryPrice, mark, p.size));
    } else {
      row.realizedPnl = round2(row.realizedPnl + (p.realizedPnl || 0));
    }
    byUser.set(p.userId, row);
  }
  const wallets = [...byUser.values()].sort((a, b) => b.openNotional - a.openNotional || b.trades - a.trades);

  return {
    limits,
    markets: FUTURES_MARKETS.map((m) => ({
      id: m.id,
      pairLabel: m.pairLabel,
      maxLeverage: m.maxLeverage,
      price: prices[m.id] ?? null,
      enabled: !limits.disabledMarkets.includes(m.id),
      openCount: open.filter((p) => p.marketId === m.id).length,
    })),
    totals: {
      openCount: open.length,
      openMargin: round2(open.reduce((a, p) => a + p.margin, 0)),
      openNotional: round2(open.reduce((a, p) => a + p.notional, 0)),
      unrealizedPnl: round2(open.reduce((a, p) => a + (p.unrealizedPnl || 0), 0)),
    },
    openPositions: open,
    recentClosed,
    wallets,
  };
}

/** Admin force-close: settles at the live price (or liquidation if it already crossed). */
export async function adminCloseFuturesPosition(positionId: string): Promise<FuturesPositionRecord> {
  const rec = store.futuresPositions!.find((p) => p.id === positionId);
  if (!rec) throw new Error('Position not found.');
  if (rec.status !== 'open') throw new Error('Position already closed.');
  const price = await getFuturesPrice(rec.marketId);
  if (!price) throw new Error('Live price unavailable right now. Please try again shortly.');
  const reason = shouldLiquidate(rec.side, price, rec.liquidationPrice) ? 'liquidated' : 'manual';
  const settled = await settleFuturesPosition(rec, price, reason);
  if (!settled) throw new Error('Position already closed.');
  return settled;
}
