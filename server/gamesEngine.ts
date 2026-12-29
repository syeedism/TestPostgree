import { accrueAffiliateWager } from './affiliate.ts';
import { noteGamePlayer } from './gamePlayers.ts';
import { maybePayVipUpgrade } from './vipUpgrade.ts';
import { accrueRakeback } from './rakeback.ts';
import crypto from 'node:crypto';
import { SINGLE_SHOT_BY_KIT_ID } from '../src/lib/originalsSingleShot.ts';
import { resolveSingleShot } from './originalsSingleShot.ts';
import type { StudioLiveClient, StudioLiveGame } from './studioLive.ts';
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
import { hasMaintenancePass } from './maintenancePass.ts';
import { playLimitBlock } from './playerLimits.ts';
import { hasActiveOxSession } from './oxSessions.ts';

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
  {
    const rate = Number(store.rainConfig.rates?.[currency]) || 1;
    const limitBlock = playLimitBlock(user, walletType === 'main' ? betAmount * rate : 0);
    if (limitBlock) return limitBlock;
  }
  const settings = store.rainConfig.siteSettings;
  if (settings?.maintenanceMode && !user.isAdmin && !hasMaintenancePass(user.id)) {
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
  /** Batch bets: do not push each round into the live bet list (a summary record is added instead). */
  silent?: boolean;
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

  noteGamePlayer(String(params.game), params.user.id, now);
  if (!params.silent) {
    store.bets.unshift(record);
    if (store.bets.length > 200) {
      store.bets.length = 200;
    }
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
// 2c-bis. HOURDROP STUDIO LIVE SLOTS — the studio plays the round from this site's seeds
// ===================================================
/**
 * One round of a studio slot this site has no maths for. The wallet, limits, pauses and seeds stay here: the studio
 * only gets the round HMAC (which never reveals the server seed) and returns the round, so anyone can replay it
 * once the seed is revealed. The nonce is taken before the studio is asked, so no other bet can reuse it.
 */
export async function playStudioLiveRound(
  user: UserRecord,
  liveGame: StudioLiveGame,
  betAmount: number,
  walletType: WalletType,
  evaluate: StudioLiveClient['evaluate']
) {
  const def = SINGLE_SHOT_BY_KIT_ID['studio-live'];
  const game = def.appGame as GameType;
  const currency: Currency = 'USDT';
  const err = validateBetParams(user, currency, betAmount, walletType, game);
  if (err) throw new Error(err);

  const houseEdge = def.defaultEdge;
  const nonce = user.fairness.nonce;
  const { serverSeed, serverSeedHash, clientSeed } = user.fairness;
  const hex = hmacSha256Hex(serverSeed, `${clientSeed}:${nonce}:0`);
  user.fairness.nonce = nonce + 1;

  let played: Awaited<ReturnType<StudioLiveClient['evaluate']>>;
  try {
    played = await evaluate(liveGame, hex, clientSeed, nonce);
    // Anything could have changed while the studio was playing the round
    const later = user.fairness.serverSeed === serverSeed ? validateBetParams(user, currency, betAmount, walletType, game) : 'Your seed changed. Please spin again.';
    if (later) throw new Error(later);
  } catch (e) {
    // Nobody saw this round, so the nonce can be handed back if no other bet took the next one
    if (user.fairness.nonce === nonce + 1 && user.fairness.serverSeed === serverSeed) user.fairness.nonce = nonce;
    throw e;
  }

  addWalletBalance(user, walletType, -betAmount);
  await recordGameTx(user, 'bet', currency, -betAmount, `${liveGame.title} (${walletLabel(walletType)})`, walletType);

  const multiplier = Math.round(played.multiplier * 10000) / 10000;
  const payout = multiplier > 0 ? capGamePayout(currency, betAmount * multiplier) : 0;
  if (payout > 0) {
    addWalletBalance(user, walletType, payout);
    await recordGameTx(
      user,
      'payout',
      currency,
      payout,
      multiplier >= 1 ? `${liveGame.title} @ ${multiplier.toFixed(2)}x` : `${liveGame.title} partial refund @ ${multiplier.toFixed(2)}x`,
      walletType
    );
  }
  const won = multiplier > 1;
  const summary = `${liveGame.title} ${multiplier.toFixed(2)}x`;

  const bet = finalizeBetRecord({
    user,
    game,
    currency,
    walletType,
    betAmount,
    multiplier: won ? multiplier : 0,
    effectiveOdd: 2,
    payoutAmount: payout,
    won,
    qualifiesForWager: true,
    summary,
    serverSeedHash,
    clientSeed,
    nonce,
    // The round itself is large and can be replayed from the seeds, so only the result is stored
    gameData: { studioGameId: liveGame.id, title: liveGame.title, totalX: multiplier, maxWin: liveGame.maxWin, houseEdge },
  });

  await saveAndSyncPlayer(user, bet);
  return {
    won,
    multiplier,
    payout,
    houseEdge,
    summary,
    data: { studioGameId: liveGame.id, totalX: multiplier, round: played.round },
    bet,
  };
}

// ===================================================
// 2c-ter. OX ORIGINALS — rounds worked out by the Ox engine, settled here
// ===================================================
export interface ExternalRoundMoves {
  game: GameType;
  /** Shown on the wallet transactions, e.g. "Ox Mines" */
  label: string;
  /** Money taken from the wallet in this step (a round start, a Blackjack double) */
  stakes: number[];
  /** Money paid back in this step (a win, a push, a partial refund) */
  payouts: number[];
  /** Stakes given back whole because the provider cancelled them (no payout cap, no bet) */
  refunds?: number[];
  /** The finished round, when this step ends it */
  bet?: {
    betAmount: number;
    multiplier: number;
    effectiveOdd: number;
    summary: string;
    serverSeedHash: string;
    clientSeed: string;
    nonce: number;
    gameData: Record<string, unknown>;
  };
}

/**
 * Moves the money and records the bet for an Ox Originals step (server/oxOriginals.ts). The Ox engine has already
 * worked out the round without touching money, and validateBetParams has already checked each stake, so here the
 * wallet, the transactions, the payout cap, wager, rakeback and the bet record work exactly like HourDrop's own
 * originals. Everything up to saveAndSyncPlayer runs without waiting, so no other bet can slip in between.
 */
export async function commitExternalRound(user: UserRecord, moves: ExternalRoundMoves) {
  const currency: Currency = 'USDT';
  const walletType: WalletType = 'main';
  const txs: Array<Parameters<typeof recordGameTx>> = [];
  for (const stake of moves.stakes) {
    const amount = roundCrypto(currency, stake);
    if (!(amount > 0)) continue;
    addWalletBalance(user, walletType, -amount);
    txs.push([user, 'bet', currency, -amount, `${moves.label} (${walletLabel(walletType)})`, walletType]);
  }
  let paid = 0;
  for (const raw of moves.payouts) {
    const payout = raw > 0 ? capGamePayout(currency, raw) : 0;
    if (!(payout > 0)) continue;
    paid += payout;
    addWalletBalance(user, walletType, payout);
    txs.push([user, 'payout', currency, payout, `${moves.label} payout`, walletType]);
  }
  paid = roundCrypto(currency, paid);
  for (const raw of moves.refunds ?? []) {
    const amount = roundCrypto(currency, raw);
    if (!(amount > 0)) continue;
    addWalletBalance(user, walletType, amount);
    txs.push([user, 'payout', currency, amount, `${moves.label} refund`, walletType]);
  }

  let bet: BetRecord | undefined;
  if (moves.bet) {
    const b = moves.bet;
    const multiplier = b.betAmount > 0 ? paid / b.betAmount : 0;
    const won = paid > b.betAmount + 1e-9;
    bet = finalizeBetRecord({
      user,
      game: moves.game,
      currency,
      walletType,
      betAmount: b.betAmount,
      multiplier: won ? multiplier : 0,
      effectiveOdd: b.effectiveOdd,
      payoutAmount: paid,
      won,
      // Like HourDrop's own originals: small safe wins (under 1.20x) do not count toward wager; every loss does.
      qualifiesForWager: !(paid >= b.betAmount && multiplier < 1.2),
      summary: b.summary,
      serverSeedHash: b.serverSeedHash,
      clientSeed: b.clientSeed,
      nonce: b.nonce,
      gameData: b.gameData,
    });
  }

  for (const tx of txs) await recordGameTx(...tx);
  await saveAndSyncPlayer(user, bet);
  return { bet, paid };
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

// ===================================================
// 2d. BATCH BETS — many bets of one game in a single request (100 up to 100,000)
// ===================================================
export const BATCH_MIN = 2;
export const BATCH_MAX = 100_000;
const batchRunning = new Set<string>();

export interface BatchResult {
  requested: number;
  played: number;
  wins: number;
  losses: number;
  pushes: number;
  totalStake: number;
  totalPayout: number;
  profit: number;
  biggestMultiplier: number;
  stoppedReason: 'done' | 'balance' | 'stop_loss' | 'stop_profit' | 'suspended';
  firstNonce: number;
  lastNonce: number;
  bet: BetRecord;
}

/**
 * Plays `count` identical bets one after another on the server, each with its own provably fair nonce, wager credit,
 * rakeback and balance change exactly like single bets. Only two wallet transactions and one summary bet record are
 * stored (instead of up to 200,000 rows). `kitId` is a single-shot game id or "dice" (params: { mode, target }).
 */
export async function playOriginalsBatch(
  user: UserRecord,
  kitId: string,
  betAmount: number,
  params: unknown,
  walletType: WalletType,
  count: number,
  opts: { stopLossUsd?: number; stopProfitUsd?: number } = {}
): Promise<BatchResult> {
  const isDice = kitId === 'dice';
  const def = isDice ? null : SINGLE_SHOT_BY_KIT_ID[kitId];
  if (!isDice && !def) throw new Error('Batch bets are not available for this game.');
  if (!Number.isInteger(count) || count < BATCH_MIN || count > BATCH_MAX) {
    throw new Error(`Batch size must be a whole number from ${BATCH_MIN} to ${BATCH_MAX.toLocaleString('en-US')}.`);
  }
  const game = (isDice ? 'originals_dice' : def!.appGame) as GameType;
  const label = isDice ? 'Dice' : def!.label;
  const currency: Currency = 'USDT';
  const err = validateBetParams(user, currency, betAmount, walletType, game);
  if (err) throw new Error(err);
  if (batchRunning.has(user.id)) throw new Error('A batch is already running. Wait for it to finish.');

  const houseEdge = getGameHouseEdgePercent(game);
  const { serverSeed, serverSeedHash, clientSeed } = user.fairness;
  const stopLoss = opts.stopLossUsd && opts.stopLossUsd > 0 ? opts.stopLossUsd : 0;
  const stopProfit = opts.stopProfitUsd && opts.stopProfitUsd > 0 ? opts.stopProfitUsd : 0;

  // One round, resolved from the nonce. Throws on bad params before any money moves.
  let diceCfg: { mode: 'over' | 'under'; target: number; multiplier: number } | null = null;
  if (isDice) {
    const p = (params && typeof params === 'object' ? params : {}) as { mode?: string; target?: number };
    const target = Math.round(Number(p.target) * 100) / 100;
    if (p.mode !== 'over' && p.mode !== 'under') throw new Error('Mode must be over or under.');
    if (!Number.isFinite(target) || target < 2 || target > 98) throw new Error('Target must be between 2.00 and 98.00.');
    diceCfg = { mode: p.mode, target, multiplier: calcDiceMultiplier(calcDiceWinChance(target, p.mode), houseEdge) };
  }
  const resolve = (nonce: number): { multiplier: number; odds: number } => {
    const hex = hmacSha256Hex(serverSeed, `${clientSeed}:${nonce}:0`);
    if (diceCfg) {
      const roll = deriveDiceRoll(hex);
      const won = diceCfg.mode === 'under' ? roll < diceCfg.target : roll > diceCfg.target;
      return { multiplier: won ? diceCfg.multiplier : 0, odds: diceCfg.multiplier };
    }
    const o = resolveSingleShot(kitId, hex, params, houseEdge);
    return { multiplier: o.multiplier, odds: o.odds };
  };
  resolve(user.fairness.nonce); // validates the params (throws) without consuming the nonce

  batchRunning.add(user.id);
  const firstNonce = user.fairness.nonce;
  let played = 0, wins = 0, losses = 0, pushes = 0;
  let stake = 0, paid = 0, biggest = 0, credited = 0, stakeUsd = 0;
  let stopped: BatchResult['stoppedReason'] = 'done';
  try {
    for (let i = 0; i < count; i++) {
      if (i > 0 && i % 2000 === 0) {
        await new Promise<void>((r) => setTimeout(r, 0)); // let other requests through during long batches
        if (user.suspended) { stopped = 'suspended'; break; }
      }
      if (getWalletBalance(user, walletType) + 1e-12 < betAmount) { stopped = 'balance'; break; }
      const nonce = user.fairness.nonce;
      const r = resolve(nonce);
      user.fairness.nonce = nonce + 1;
      addWalletBalance(user, walletType, -betAmount);
      const payout = r.multiplier > 0 ? capGamePayout(currency, betAmount * r.multiplier) : 0;
      if (payout > 0) addWalletBalance(user, walletType, payout);
      const won = r.multiplier > 1;
      const rec = finalizeBetRecord({
        user, game, currency, walletType, betAmount,
        multiplier: won ? r.multiplier : 0,
        effectiveOdd: r.odds,
        payoutAmount: payout,
        won,
        qualifiesForWager: r.odds >= 1.2,
        summary: label,
        serverSeedHash, clientSeed, nonce,
        gameData: {},
        silent: true,
      });
      played++;
      stake += betAmount;
      paid += payout;
      stakeUsd += rec.betUsd;
      credited += rec.wagerCreditedUsd ?? 0;
      if (r.multiplier > biggest) biggest = r.multiplier;
      if (won) wins++; else if (payout >= betAmount) pushes++; else losses++;
      const netUsd = currencyToUsd(currency, paid - stake);
      if (stopLoss && -netUsd >= stopLoss) { stopped = 'stop_loss'; break; }
      if (stopProfit && netUsd >= stopProfit) { stopped = 'stop_profit'; break; }
    }
  } finally {
    batchRunning.delete(user.id);
  }
  if (played === 0) throw new Error('Not enough balance for even one bet.');

  stake = roundCrypto(currency, stake);
  paid = roundCrypto(currency, paid);
  const lastNonce = firstNonce + played - 1;
  const walletTag = walletLabel(walletType);
  await recordGameTx(user, 'bet', currency, -stake, `${label} batch x${played} (${walletTag})`, walletType);
  if (paid > 0) await recordGameTx(user, 'payout', currency, paid, `${label} batch x${played} payouts (${walletTag})`, walletType);

  const now = Date.now();
  const profit = roundCrypto(currency, paid - stake);
  const record: BetRecord = {
    id: `bet_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
    userId: user.id,
    username: user.username,
    avatarUrl: user.avatarUrl,
    game,
    currency,
    walletType,
    betAmount: stake,
    betUsd: currencyToUsd(currency, stake),
    multiplier: Number((stake > 0 ? paid / stake : 0).toFixed(4)),
    payoutAmount: paid,
    payoutUsd: currencyToUsd(currency, paid),
    profitAmount: profit,
    won: profit > 0,
    qualifiesForWager: credited > 0,
    wagerCreditedUsd: roundCrypto(currency, credited),
    summary: `${label} batch x${played}: ${wins} wins, ${losses} losses${pushes ? `, ${pushes} pushes` : ''}`,
    serverSeedHash,
    clientSeed,
    nonce: firstNonce,
    gameData: { batch: true, count: played, wins, losses, pushes, perBet: betAmount, firstNonce, lastNonce, params, houseEdge, biggestMultiplier: biggest },
    createdAt: now,
  };
  noteGamePlayer(String(record.game), user.id, now);
  store.bets.unshift(record);
  if (store.bets.length > 200) store.bets.length = 200;
  await saveAndSyncPlayer(user, record);
  return { requested: count, played, wins, losses, pushes, totalStake: stake, totalPayout: paid, profit, biggestMultiplier: biggest, stoppedReason: stopped, firstNonce, lastNonce, bet: record };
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
  // An open Ox round was dealt from this seed; showing the seed now would give its answer away.
  if (hasActiveOxSession(user.id)) throw new Error('Finish your open Ox Originals round before rotating your server seed.');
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
