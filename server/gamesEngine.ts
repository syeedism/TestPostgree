import { accrueAffiliateWager } from './affiliate.ts';
import { maybePayVipUpgrade } from './vipUpgrade.ts';
import { accrueRakeback } from './rakeback.ts';
import crypto from 'node:crypto';
import { SINGLE_SHOT_BY_KIT_ID } from '../src/lib/originalsSingleShot.ts';
import { resolveSingleShot } from './originalsSingleShot.ts';
import { applyStep, nextStepOdds, startRound, StepError, type StepwiseContext } from './originalsStepwise.ts';
import { STEPWISE_BY_KIT_ID } from '../src/lib/originalsSingleShot.ts';
import {
  fairFloat,
  fairShuffle,
  generateServerSeed,
  hmacSha256Buffer,
  hmacSha256Hex,
  sha256Hex,
} from './cryptoUtils.ts';
import {
  calcDiceMultiplier,
  calcDiceWinChance,
  deriveDiceRoll,
} from '../src/utils/payoutMath.ts';
import {
  currencyToUsd,
  DEFAULT_GAME_HOUSE_EDGES,
  isDbLoaded,
  recordTransaction,
  roundCrypto,
  saveNow,
  store,
} from './store.ts';
import {
  revealBetsServerSeedDb,
  upsertBetDb,
  upsertTransactionDb,
  upsertUserDb,
} from '../src/db/repository.ts';
import { applyWagerProgression } from './rainEngine.ts';
import type { BetRecord, Currency, GameType, UserRecord, WalletType } from './types.ts';

export function getGameHouseEdgePercent(game: GameType): number {
  const configured = store.rainConfig.gameHouseEdges?.[game];
  const fallback = DEFAULT_GAME_HOUSE_EDGES[game] ?? 1;
  const val = typeof configured === 'number' && Number.isFinite(configured) ? configured : fallback;
  return Math.min(25, Math.max(0.1, Math.round(val * 100) / 100));
}

export function getGameRtp(game: GameType): number {
  return (100 - getGameHouseEdgePercent(game)) / 100;
}

async function recordGameTx(
  user: UserRecord,
  type: 'bet' | 'payout',
  currency: Currency,
  amount: number,
  details: string,
  walletType: WalletType
) {
  const tx = recordTransaction(user.id, type, currency, amount, details, {
    walletType,
    status: 'approved',
  });
  if (isDbLoaded()) {
    await upsertTransactionDb(tx);
  }
  return tx;
}

async function saveAndSyncPlayer(user: UserRecord, bet?: BetRecord) {
  saveNow();
  if (isDbLoaded()) {
    await upsertUserDb(user);
    if (bet) {
      await upsertBetDb(bet);
    }
  }
}

export function normalizeWalletType(input?: string): WalletType {
  if (input === 'bonus') return 'bonus';
  if (input === 'rain') return 'rain';
  return 'main';
}

function walletLabel(walletType: WalletType): string {
  if (walletType === 'rain') return 'Rain Wallet';
  if (walletType === 'bonus') return 'Bonus Wallet';
  return 'Main Wallet';
}

function getWalletBalance(user: UserRecord, walletType: WalletType): number {
  if (walletType === 'bonus') return user.bonusBalanceUsdt || 0;
  if (walletType === 'rain') return user.rainBalanceUsdt || 0;
  return user.balances.USDT || 0;
}

function addWalletBalance(user: UserRecord, walletType: WalletType, delta: number): void {
  const current = getWalletBalance(user, walletType);
  const next = roundCrypto('USDT', Math.max(0, current + delta));
  if (walletType === 'bonus') {
    user.bonusBalanceUsdt = next;
  } else if (walletType === 'rain') {
    user.rainBalanceUsdt = next;
  } else {
    user.balances.USDT = next;
  }
}

export function validateBetParams(
  user: UserRecord,
  currency: Currency,
  betAmount: number,
  walletType: WalletType = 'main',
  game?: GameType
): string | null {
  if (user.suspended) return 'Account is suspended.';
  const settings = store.rainConfig.siteSettings;
  if (settings?.maintenanceMode && !user.isAdmin) {
    return settings.maintenanceMessage || 'Platform maintenance is in progress.';
  }
  if (game && settings?.disabledGames?.includes(game)) {
    return `${game.replace('_', ' ').toUpperCase()} is currently paused by Admin.`;
  }
  if (currency !== 'USDT') return 'Only USDT is supported.';
  if (!Number.isFinite(betAmount) || betAmount <= 0) return 'Bet amount must be positive.';
  const usd = currencyToUsd(currency, betAmount);
  const minBet = settings?.minBetUsdt ?? 0.01;
  const maxBet = settings?.maxBetUsdt ?? 10_000;
  if (usd + 1e-12 < minBet) return `Minimum bet is $${minBet.toFixed(2)} USDT.`;
  if (usd - 1e-12 > maxBet) return `Maximum bet is $${maxBet.toFixed(2)} USDT.`;
  const available = getWalletBalance(user, walletType);
  if (available + 1e-12 < betAmount) {
    if (walletType === 'bonus') return 'Insufficient Bonus Wallet balance.';
    if (walletType === 'rain') return 'Insufficient Rain Wallet balance.';
    return 'Insufficient Main Wallet USDT balance.';
  }
  return null;
}

function capGamePayout(currency: Currency, payout: number): number {
  const maxPayout = store.rainConfig.siteSettings?.maxPayoutUsdt ?? 250_000;
  return roundCrypto(currency, Math.min(maxPayout, Math.max(0, payout)));
}

function clearDustWagerIfDepleted(user: UserRecord, walletType: WalletType): void {
  if (user.activeOriginals) return;
  if (walletType === 'bonus' && (user.bonusBalanceUsdt || 0) < 0.01) {
    user.bonusWagerRemainingUsd = 0;
    user.bonusWagerTargetUsd = 0;
  } else if (walletType === 'rain' && (user.rainBalanceUsdt || 0) < 0.01) {
    user.rainWagerRemainingUsd = 0;
    user.rainWagerTargetUsd = 0;
  }
}

function applyWagerCredit(user: UserRecord, betUsd: number, walletType: WalletType): void {
  if (!Number.isFinite(betUsd) || betUsd <= 0) return;

  if (walletType === 'bonus') {
    const bonusRem = user.bonusWagerRemainingUsd || 0;
    if (bonusRem > 0) {
      const used = Math.min(bonusRem, betUsd);
      user.bonusWagerRemainingUsd = bonusRem - used < 1e-6 ? 0 : bonusRem - used;
    }
  } else if (walletType === 'rain') {
    const rainRem = user.rainWagerRemainingUsd || 0;
    if (rainRem > 0) {
      const used = Math.min(rainRem, betUsd);
      user.rainWagerRemainingUsd = rainRem - used < 1e-6 ? 0 : rainRem - used;
    }
  }
  // Bonus Wallet play only clears the bonus's own wagering requirement; it never counts
  // toward lifetime/VIP wager, Wager Rain, milestones or races.
  if (walletType === 'bonus') return;
  // Deposited funds in Main Wallet carry 0x wagering requirement
  const wagerBefore = user.wagerCompletedUsd || 0;
  user.wagerCompletedUsd = wagerBefore + betUsd;
  void maybePayVipUpgrade(user, wagerBefore, user.wagerCompletedUsd);
}

function finalizeBetRecord(params: {
  user: UserRecord;
  game: BetRecord['game'];
  currency: Currency;
  walletType: WalletType;
  betAmount: number;
  multiplier: number;
  effectiveOdd?: number;
  payoutAmount: number;
  won: boolean;
  qualifiesForWager: boolean;
  summary: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  gameData: Record<string, unknown>;
}): BetRecord {
  const now = Date.now();
  const betRounded = roundCrypto(params.currency, params.betAmount);
  const payoutRounded = roundCrypto(params.currency, params.payoutAmount);
  const betUsd = currencyToUsd(params.currency, betRounded);
  const betOdd = Number(
    (
      typeof params.effectiveOdd === 'number' && params.effectiveOdd > 0
        ? params.effectiveOdd
        : params.multiplier
    ).toFixed(4)
  );

  if (params.qualifiesForWager) {
    applyWagerCredit(params.user, betUsd, params.walletType);
  }
  accrueRakeback(params.user, betUsd, params.walletType, now);
  accrueAffiliateWager(params.user, betUsd, params.walletType);
  if (betUsd > 0 && betOdd > 0 && params.walletType !== 'bonus') {
    if (!Array.isArray(params.user.wagerLedger)) {
      params.user.wagerLedger = [];
    }
    const cutoff = now - 31 * 86_400_000;
    params.user.wagerLedger.push({
      amountUsd: betUsd,
      odd: betOdd,
      at: now,
    });
    if (params.user.wagerLedger.length > 5000) {
      params.user.wagerLedger = params.user.wagerLedger.filter((e) => e.at >= cutoff);
    }
    applyWagerProgression(params.user, betUsd, betOdd, now);
  }
  if (params.walletType === 'bonus' || params.walletType === 'rain') {
    clearDustWagerIfDepleted(params.user, params.walletType);
  }

  const record: BetRecord = {
    id: `bet_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
    userId: params.user.id,
    username: params.user.username,
    avatarUrl: params.user.avatarUrl,
    game: params.game,
    currency: params.currency,
    walletType: params.walletType,
    betAmount: betRounded,
    betUsd,
    multiplier: Number(params.multiplier.toFixed(4)),
    payoutAmount: payoutRounded,
    payoutUsd: currencyToUsd(params.currency, payoutRounded),
    profitAmount: roundCrypto(params.currency, payoutRounded - betRounded),
    won: params.won,
    qualifiesForWager: params.qualifiesForWager,
    wagerCreditedUsd: params.qualifiesForWager ? betUsd : 0,
    summary: params.summary,
    serverSeedHash: params.serverSeedHash,
    clientSeed: params.clientSeed,
    nonce: params.nonce,
    gameData: params.gameData,
    createdAt: now,
  };

  store.bets.unshift(record);
  if (store.bets.length > 200) {
    store.bets.length = 200;
  }
  return record;
}

// =======================
// 1. MINES (5x5, 1-24 mines)
// =======================
export async function playOriginalsDice(
  user: UserRecord,
  currency: Currency,
  betAmount: number,
  mode: 'over' | 'under',
  target: number,
  walletType: WalletType = 'main'
) {
  const err = validateBetParams(user, currency, betAmount, walletType, 'originals_dice');
  if (err) throw new Error(err);
  if (mode !== 'over' && mode !== 'under') throw new Error('Mode must be over or under.');
  if (!Number.isFinite(target) || target < 2 || target > 98) {
    throw new Error('Target must be between 2.00 and 98.00.');
  }

  const cleanTarget = Math.round(target * 100) / 100;
  const houseEdge = getGameHouseEdgePercent('originals_dice');
  const winChance = calcDiceWinChance(cleanTarget, mode);
  const multiplier = calcDiceMultiplier(winChance, houseEdge);

  const nonce = user.fairness.nonce++;
  const { serverSeed, serverSeedHash, clientSeed } = user.fairness;

  const rollHex = hmacSha256Hex(serverSeed, `${clientSeed}:${nonce}:0`);
  const roll = deriveDiceRoll(rollHex);
  const won = mode === 'under' ? roll < cleanTarget : roll > cleanTarget;

  addWalletBalance(user, walletType, -betAmount);
  await recordGameTx(
    user,
    'bet',
    currency,
    -betAmount,
    `Dice ${mode.toUpperCase()} ${cleanTarget.toFixed(2)} (${walletLabel(walletType)})`,
    walletType
  );

  const payout = won ? capGamePayout(currency, betAmount * multiplier) : 0;
  if (won && payout > 0) {
    addWalletBalance(user, walletType, payout);
    await recordGameTx(
      user,
      'payout',
      currency,
      payout,
      `Dice win @ ${multiplier.toFixed(2)}x (rolled ${roll.toFixed(2)})`,
      walletType
    );
  }

  const bet = finalizeBetRecord({
    user,
    game: 'originals_dice',
    currency,
    walletType,
    betAmount,
    multiplier: won ? multiplier : 0,
    effectiveOdd: multiplier,
    payoutAmount: payout,
    won,
    qualifiesForWager: multiplier >= 1.2,
    summary: `Rolled ${roll.toFixed(2)} (${mode === 'under' ? '<' : '>'} ${cleanTarget.toFixed(2)})`,
    serverSeedHash,
    clientSeed,
    nonce,
    gameData: {
      mode,
      target: cleanTarget,
      roll,
      winChance,
      houseEdge,
    },
  });

  await saveAndSyncPlayer(user, bet);
  return { roll, won, multiplier: won ? multiplier : 0, payout, winChance, houseEdge, bet };
}

// ===================================================
// 2c. ORIGINALS KIT — single-shot games (one bet, one outcome)
// ===================================================
export async function playOriginalsSingleShot(
  user: UserRecord,
  kitId: string,
  betAmount: number,
  params: unknown,
  walletType: WalletType = 'main'
) {
  const def = SINGLE_SHOT_BY_KIT_ID[kitId];
  if (!def) throw new Error('Unknown originals game.');
  const game = def.appGame as GameType;
  const currency: Currency = 'USDT';
  const err = validateBetParams(user, currency, betAmount, walletType, game);
  if (err) throw new Error(err);

  const houseEdge = getGameHouseEdgePercent(game);
  const nonce = user.fairness.nonce;
  const { serverSeed, serverSeedHash, clientSeed } = user.fairness;
  const hex = hmacSha256Hex(serverSeed, `${clientSeed}:${nonce}:0`);

  // Validates params and resolves before any money moves or the nonce is consumed.
  const outcome = resolveSingleShot(kitId, hex, params, houseEdge);
  user.fairness.nonce = nonce + 1;

  addWalletBalance(user, walletType, -betAmount);
  await recordGameTx(user, 'bet', currency, -betAmount, `${def.label} (${walletLabel(walletType)})`, walletType);

  const multiplier = outcome.multiplier;
  const payout = multiplier > 0 ? capGamePayout(currency, betAmount * multiplier) : 0;
  if (payout > 0) {
    addWalletBalance(user, walletType, payout);
    await recordGameTx(
      user,
      'payout',
      currency,
      payout,
      multiplier >= 1 ? `${def.label} @ ${multiplier.toFixed(2)}x` : `${def.label} partial refund @ ${multiplier.toFixed(2)}x`,
      walletType
    );
  }
  const won = multiplier > 1;

  const bet = finalizeBetRecord({
    user,
    game,
    currency,
    walletType,
    betAmount,
    multiplier: won ? multiplier : 0,
    effectiveOdd: outcome.odds,
    payoutAmount: payout,
    won,
    qualifiesForWager: outcome.odds >= 1.2,
    summary: outcome.summary,
    serverSeedHash,
    clientSeed,
    nonce,
    gameData: { ...outcome.data, params, houseEdge },
  });

  await saveAndSyncPlayer(user, bet);
  return {
    won,
    multiplier,
    payout,
    houseEdge,
    summary: outcome.summary,
    data: outcome.replay ? { ...outcome.data, replay: outcome.replay } : outcome.data,
    bet,
  };
}

// ===================================================
// 2d. ORIGINALS KIT — stepwise games (start -> step... -> cash out)
// ===================================================
function originalsContext(user: UserRecord, nonce: number): StepwiseContext {
  const { serverSeed, clientSeed } = user.fairness;
  return {
    hex: (label) => hmacSha256Hex(serverSeed, `${clientSeed}:${nonce}:${label}`),
    shuffle: (items, label) => fairShuffle(items, serverSeed, clientSeed, nonce, label),
  };
}

function stepwiseDef(kitId: string) {
  const def = STEPWISE_BY_KIT_ID[kitId];
  if (!def) throw new Error('Unknown originals game.');
  return def;
}

function requireActiveRound(user: UserRecord, kitId: string) {
  const session = user.activeOriginals;
  if (!session) throw new Error('No active round. Place a bet to start.');
  if (session.kitId !== kitId) throw new Error(`Finish your active ${stepwiseDef(session.kitId).label} round first.`);
  return session;
}

async function settleOriginalsRound(
  user: UserRecord,
  kitId: string,
  outcome: 'cashout' | 'complete' | 'bust',
  extra: { summary: string; reveal?: Record<string, unknown> }
) {
  const session = user.activeOriginals!;
  const def = stepwiseDef(kitId);
  const game = def.appGame as GameType;
  const edge = getGameHouseEdgePercent(game);
  const multiplier = outcome === 'bust' ? 0 : session.state.multiplier;
  const payout = multiplier > 0 ? capGamePayout(session.currency, session.betAmount * multiplier) : 0;
  user.activeOriginals = undefined;

  if (payout > 0) {
    addWalletBalance(user, session.walletType, payout);
    await recordGameTx(
      user,
      'payout',
      session.currency,
      payout,
      `${def.label} ${outcome === 'cashout' ? 'cash out' : 'win'} @ ${multiplier.toFixed(2)}x`,
      session.walletType
    );
  }
  const won = multiplier > 1;
  const odds = outcome === 'bust' ? nextStepOdds(kitId, session.state, edge) : multiplier;
  const bet = finalizeBetRecord({
    user,
    game,
    currency: session.currency,
    walletType: session.walletType,
    betAmount: session.betAmount,
    multiplier: won ? multiplier : 0,
    effectiveOdd: odds,
    payoutAmount: payout,
    won,
    qualifiesForWager: odds >= 1.2,
    summary: extra.summary,
    serverSeedHash: session.serverSeedHash,
    clientSeed: session.clientSeed,
    nonce: session.nonce,
    gameData: { ...session.params, state: session.state, reveal: extra.reveal ?? null, outcome, houseEdge: edge },
  });
  await saveAndSyncPlayer(user, bet);
  return { won, multiplier, payout, bet };
}

export async function startOriginalsRound(
  user: UserRecord,
  kitId: string,
  betAmount: number,
  params: unknown,
  walletType: WalletType = 'main'
) {
  const def = stepwiseDef(kitId);
  const game = def.appGame as GameType;
  if (user.activeOriginals) {
    throw new Error(`Finish your active ${stepwiseDef(user.activeOriginals.kitId).label} round first.`);
  }
  const err = validateBetParams(user, 'USDT', betAmount, walletType, game);
  if (err) throw new Error(err);

  const nonce = user.fairness.nonce;
  const ctx = originalsContext(user, nonce);
  let started;
  try {
    started = startRound(kitId, params && typeof params === 'object' ? (params as Record<string, unknown>) : {}, ctx);
  } catch (e) {
    if (e instanceof StepError) throw new Error(e.message);
    throw e;
  }
  user.fairness.nonce = nonce + 1;

  addWalletBalance(user, walletType, -betAmount);
  await recordGameTx(user, 'bet', 'USDT', -betAmount, `${def.label} stake (${walletLabel(walletType)})`, walletType);
  user.activeOriginals = {
    id: `og_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
    kitId,
    currency: 'USDT',
    walletType,
    betAmount,
    params: started.params,
    state: started.state,
    serverSeedHash: user.fairness.serverSeedHash,
    clientSeed: user.fairness.clientSeed,
    nonce,
    createdAt: Date.now(),
  };
  await saveAndSyncPlayer(user);
  return { session: user.activeOriginals };
}

export async function stepOriginalsRound(user: UserRecord, kitId: string, action: unknown) {
  if (user.suspended) throw new Error('Account is suspended.');
  const session = requireActiveRound(user, kitId);
  const def = stepwiseDef(kitId);
  const edge = getGameHouseEdgePercent(def.appGame as GameType);
  const ctx = originalsContext(user, session.nonce);
  let result;
  try {
    result = applyStep(kitId, session.state, action && typeof action === 'object' ? (action as Record<string, unknown>) : {}, edge, ctx);
  } catch (e) {
    if (e instanceof StepError) throw new Error(e.message);
    throw e;
  }
  session.state = result.state;
  if (result.kind === 'continue') {
    await saveAndSyncPlayer(user);
    return { finished: false as const, note: result.note, session };
  }
  const settled = await settleOriginalsRound(user, kitId, result.kind === 'bust' ? 'bust' : 'complete', {
    summary: result.note,
    reveal: result.reveal,
  });
  return { finished: true as const, note: result.note, state: result.state, reveal: result.reveal ?? null, ...settled };
}

export async function cashOutOriginalsRound(user: UserRecord, kitId: string) {
  if (user.suspended) throw new Error('Account is suspended.');
  const session = requireActiveRound(user, kitId);
  if (session.state.step < 1) throw new Error('Make at least one move before cashing out.');
  const def = stepwiseDef(kitId);
  const summary = `${def.label} cashed out at ${session.state.multiplier.toFixed(2)}x after ${session.state.step} step(s)`;
  const settled = await settleOriginalsRound(user, kitId, 'cashout', { summary });
  return { finished: true as const, note: summary, state: session.state, reveal: null, ...settled };
}

export async function rotateServerSeed(user: UserRecord) {
  if (user.suspended) throw new Error('Account is suspended.');
  if (
    user.activeOriginals
  ) {
    throw new Error('Complete your active game before rotating your server seed.');
  }
  const oldSeed = user.fairness.serverSeed;
  const oldHash = user.fairness.serverSeedHash;
  const oldClient = user.fairness.clientSeed;
  const maxNonce = user.fairness.nonce;

  for (const b of store.bets) {
    if (b.userId === user.id && b.serverSeedHash === oldHash) {
      b.serverSeedRevealed = oldSeed;
    }
  }

  user.fairness.history.unshift({
    serverSeed: oldSeed,
    serverSeedHash: oldHash,
    clientSeed: oldClient,
    maxNonce,
    rotatedAt: Date.now(),
  });
  if (user.fairness.history.length > 30) {
    user.fairness.history.length = 30;
  }

  const newSeed = generateServerSeed();
  user.fairness.serverSeed = newSeed;
  user.fairness.serverSeedHash = sha256Hex(newSeed);
  user.fairness.nonce = 0;

  if (isDbLoaded()) {
    await revealBetsServerSeedDb(user.id, oldHash, oldSeed);
  }
  await saveAndSyncPlayer(user);
  return {
    revealedServerSeed: oldSeed,
    revealedServerSeedHash: oldHash,
    newServerSeedHash: user.fairness.serverSeedHash,
    clientSeed: user.fairness.clientSeed,
    nonce: user.fairness.nonce,
  };
}

// =======================
// 13. CHRONODROP (8/12/16 hex rows + 2x Golden Hourglass Prism)
// =======================
