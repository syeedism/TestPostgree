import crypto from 'node:crypto';
import { CurrencyCode, ORIGINALS_BY_SLUG } from '../shared/catalog.ts';
import {
  CHICKEN_MULTIPLIERS,
  RiskLevel,
  SNAKES_BOARD_MULTIPLIERS,
  TOWER_CONFIG,
  TowerDifficulty,
  getDiceMultiplier,
  getMinesMultiplier,
} from '../shared/payouts.ts';
import {
  Card,
  deriveFloats,
  evaluateBaccaratCardValue,
  evaluateBlackjackHand,
  evaluateKeno,
  evaluateVideoPokerHand,
  generateBarsResult,
  generateCasesOpen,
  generateChickenRoad,
  generateCoinFlipSeries,
  generateCrashPoint,
  generateDartsThrow,
  generateDiamondsHand,
  generateDrillMaxDepth,
  generateKenoDraw,
  generateMinesGrid,
  generateMolesBoard,
  generatePacksOpen,
  generatePlinkoPath,
  generatePumpBust,
  generateRouletteNumber,
  generateRpsSeries,
  generateSlideResult,
  generateSlotSpin,
  generateSnakesRolls,
  generateTarotDraw,
  generateTowerRows,
  generateWheelSpin,
  playBaccaratRound,
  rollDiceResult,
  rollLimboResult,
  shuffleDeck,
} from '../shared/provablyFair.ts';
import { getRouletteColor } from '../shared/payouts.ts';
import type { BetRecord, GameSessionRecord, OriginalsHostAdapter, PublicUser } from './types.ts';

export const nodeHmacHex = (key: string, message: string): string =>
  crypto.createHmac('sha256', key).update(message).digest('hex');

function asRisk(v: unknown): RiskLevel {
  return v === 'low' || v === 'high' ? v : 'medium';
}

function asTowerDiff(v: unknown): TowerDifficulty {
  if (v === 'easy' || v === 'medium' || v === 'hard' || v === 'expert' || v === 'master') return v;
  return 'medium';
}

function round4(n: number): number {
  return Math.floor(n * 10000) / 10000;
}

export async function settleInstantBet(
  adapter: OriginalsHostAdapter,
  user: PublicUser,
  input: {
    game: string;
    currency: CurrencyCode;
    amount: number;
    params: Record<string, unknown>;
  }
): Promise<{ bet: BetRecord; balance: number }> {
  const meta = ORIGINALS_BY_SLUG[input.game];
  if (!meta) throw new Error('Unknown game.');
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('Bet amount must be greater than zero.');
  }

  await adapter.debit(user.id, input.currency, input.amount, { game: input.game });
  const seed = await adapter.incrementNonce(user.id);
  const { serverSeed, serverSeedHash, clientSeed, nonce } = seed;
  const p = input.params ?? {};

  let multiplier = 0;
  let result: Record<string, unknown> = {};

  switch (input.game) {
    case 'dice':
    case 'primedice': {
      const target = Math.max(2, Math.min(98, Number(p.target ?? 50)));
      const direction = p.direction === 'under' ? 'under' : 'over';
      const rolled = rollDiceResult(nodeHmacHex, serverSeed, clientSeed, nonce);
      const win = direction === 'over' ? rolled > target : rolled < target;
      const winChance = direction === 'over' ? 100 - target : target;
      multiplier = win ? getDiceMultiplier(winChance, meta.houseEdge / 100) : 0;
      result = { rolled, target, direction, winChance, win };
      break;
    }

    case 'limbo': {
      const target = Math.max(1.01, Math.min(1000000, Number(p.target ?? 2)));
      const rolled = rollLimboResult(nodeHmacHex, serverSeed, clientSeed, nonce, meta.houseEdge / 100);
      const win = rolled >= target;
      multiplier = win ? round4(target) : 0;
      result = { rolled, target, win };
      break;
    }

    case 'slide': {
      const target = Math.max(1.01, Math.min(10000, Number(p.target ?? 2)));
      const crashPoint = generateSlideResult(nodeHmacHex, serverSeed, clientSeed, nonce);
      const win = crashPoint >= target;
      multiplier = win ? round4(target) : 0;
      result = { crashPoint, target, win };
      break;
    }

    case 'plinko': {
      const rows = Math.max(8, Math.min(16, Math.round(Number(p.rows ?? 12))));
      const risk = asRisk(p.risk);
      const out = generatePlinkoPath(nodeHmacHex, serverSeed, clientSeed, nonce, rows, risk);
      multiplier = out.multiplier;
      result = out;
      break;
    }

    case 'keno': {
      const rawPicks = Array.isArray(p.picks) ? p.picks : [];
      const picks = Array.from(
        new Set(rawPicks.map((n) => Math.round(Number(n))).filter((n) => n >= 1 && n <= 40))
      ).slice(0, 10);
      if (picks.length === 0) throw new Error('Select at least 1 Keno number.');
      const risk = p.risk === 'classic' || p.risk === 'low' || p.risk === 'high' ? p.risk : 'medium';
      const drawn = generateKenoDraw(nodeHmacHex, serverSeed, clientSeed, nonce);
      const ev = evaluateKeno(picks, drawn, risk);
      multiplier = ev.multiplier;
      result = { picks, drawn, matches: ev.matches, risk, multiplier };
      break;
    }

    case 'wheel': {
      const allowedSegments = [10, 20, 30, 40, 50];
      const seg = allowedSegments.includes(Number(p.segments)) ? Number(p.segments) : 20;
      const risk = asRisk(p.risk);
      const out = generateWheelSpin(nodeHmacHex, serverSeed, clientSeed, nonce, seg, risk);
      multiplier = out.multiplier;
      result = { ...out, segments: seg, risk };
      break;
    }

    case 'darts': {
      const risk = asRisk(p.risk);
      const out = generateDartsThrow(nodeHmacHex, serverSeed, clientSeed, nonce, risk);
      multiplier = out.multiplier;
      result = { ...out, risk };
      break;
    }

    case 'diamonds': {
      const out = generateDiamondsHand(nodeHmacHex, serverSeed, clientSeed, nonce);
      multiplier = out.multiplier;
      result = out;
      break;
    }

    case 'cases': {
      const risk = asRisk(p.risk);
      const out = generateCasesOpen(nodeHmacHex, serverSeed, clientSeed, nonce, risk);
      multiplier = out.item.mult;
      result = { ...out, risk };
      break;
    }

    case 'tarot': {
      const out = generateTarotDraw(nodeHmacHex, serverSeed, clientSeed, nonce);
      multiplier = out.multiplier;
      result = out;
      break;
    }

    case 'packs': {
      const out = generatePacksOpen(nodeHmacHex, serverSeed, clientSeed, nonce);
      multiplier = out.multiplier;
      result = out;
      break;
    }

    case 'bars': {
      const risk = asRisk(p.risk);
      const rawPicks = Array.isArray(p.picks) ? p.picks : [0];
      const picks = Array.from(
        new Set(rawPicks.map((x) => Math.round(Number(x))).filter((x) => x >= 0 && x < 30))
      ).slice(0, 6);
      if (picks.length === 0) throw new Error('Pick at least 1 bar tile.');
      const out = generateBarsResult(nodeHmacHex, serverSeed, clientSeed, nonce, picks, risk);
      multiplier = out.multiplier;
      result = { ...out, picks, risk };
      break;
    }

    case 'roulette': {
      // bets: [{ type: 'number'|'red'|'black'|'even'|'odd'|'low'|'high'|'dozen1'|'dozen2'|'dozen3', value?: number, weight: number }]
      const rolled = generateRouletteNumber(nodeHmacHex, serverSeed, clientSeed, nonce);
      const color = getRouletteColor(rolled);
      const bets = Array.isArray(p.bets) ? p.bets : [{ type: 'red', weight: 1 }];
      const totalWeight = bets.reduce((s, b) => s + Math.max(0.01, Number(b?.weight ?? 1)), 0);
      let weightedReturn = 0;

      for (const b of bets) {
        const w = Math.max(0.01, Number(b?.weight ?? 1)) / totalWeight;
        const type = String(b?.type ?? 'red');
        let mult = 0;
        if (type === 'number' && Number(b?.value) === rolled) mult = 36;
        else if (type === 'red' && color === 'red') mult = 2;
        else if (type === 'black' && color === 'black') mult = 2;
        else if (type === 'even' && rolled !== 0 && rolled % 2 === 0) mult = 2;
        else if (type === 'odd' && rolled % 2 === 1) mult = 2;
        else if (type === 'low' && rolled >= 1 && rolled <= 18) mult = 2;
        else if (type === 'high' && rolled >= 19 && rolled <= 36) mult = 2;
        else if (type === 'dozen1' && rolled >= 1 && rolled <= 12) mult = 3;
        else if (type === 'dozen2' && rolled >= 13 && rolled <= 24) mult = 3;
        else if (type === 'dozen3' && rolled >= 25 && rolled <= 36) mult = 3;
        weightedReturn += w * mult;
      }

      multiplier = round4(weightedReturn);
      result = { rolled, color, bets };
      break;
    }

    case 'baccarat': {
      const choice = p.choice === 'banker' || p.choice === 'tie' ? p.choice : 'player';
      const round = playBaccaratRound(nodeHmacHex, serverSeed, clientSeed, nonce);
      if (choice === 'player' && round.winner === 'player') multiplier = 2;
      else if (choice === 'banker' && round.winner === 'banker') multiplier = 1.95;
      else if (choice === 'tie' && round.winner === 'tie') multiplier = 9;
      else if (round.winner === 'tie' && choice !== 'tie') multiplier = 1; // push on tie
      result = { ...round, choice };
      break;
    }

    case 'tome-of-life':
    case 'scarab-spin':
    case 'blue-samurai': {
      const out = generateSlotSpin(nodeHmacHex, serverSeed, clientSeed, nonce, input.game);
      multiplier = out.multiplier;
      result = out;
      break;
    }

    default:
      throw new Error(`Game '${input.game}' uses interactive session endpoints.`);
  }

  const payout = round4(input.amount * multiplier);
  const balance = await adapter.credit(user.id, input.currency, payout, 'win', { game: input.game, multiplier });
  const bet = await adapter.recordBet({
    userId: user.id,
    username: user.username,
    game: input.game,
    currency: input.currency,
    amount: input.amount,
    multiplier,
    payout,
    profit: round4(payout - input.amount),
    win: payout > input.amount || (payout === input.amount && multiplier >= 1),
    serverSeedHash,
    clientSeed,
    nonce,
    payload: p,
    result,
  });

  return { bet, balance };
}

export async function startInteractiveSession(
  adapter: OriginalsHostAdapter,
  user: PublicUser,
  input: {
    game: string;
    currency: CurrencyCode;
    amount: number;
    params: Record<string, unknown>;
  }
): Promise<{ session: GameSessionRecord; balance: number; bet?: BetRecord }> {
  const existing = await adapter.getActiveGameSession(user.id, input.game);
  if (existing) {
    const wallet = await adapter.getWallet(user.id);
    return {
      session: sanitizeSession(existing),
      balance: wallet.balances[existing.currency] ?? 0,
    };
  }

  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('Bet amount must be positive.');
  }

  const balanceAfterDebit = await adapter.debit(user.id, input.currency, input.amount, { game: input.game });
  const seed = await adapter.incrementNonce(user.id);
  const { serverSeed, serverSeedHash, clientSeed, nonce, id: seedPairId } = seed;
  const p = input.params ?? {};
  const now = new Date().toISOString();

  let secretState: Record<string, unknown> = {};
  let publicState: Record<string, unknown> = {};
  let multiplier = 1;

  switch (input.game) {
    case 'mines': {
      const minesCount = Math.max(1, Math.min(24, Math.round(Number(p.mines ?? 3))));
      const mines = generateMinesGrid(nodeHmacHex, serverSeed, clientSeed, nonce, minesCount);
      secretState = { mines };
      publicState = { minesCount, revealed: [], hitMine: null };
      break;
    }

    case 'tower': {
      const difficulty = asTowerDiff(p.difficulty);
      const rows = generateTowerRows(nodeHmacHex, serverSeed, clientSeed, nonce, difficulty);
      secretState = { rows };
      publicState = { difficulty, currentRow: 0, pickedCols: [], config: TOWER_CONFIG[difficulty], failedAt: null };
      break;
    }

    case 'crash': {
      const crashPoint = generateCrashPoint(nodeHmacHex, serverSeed, clientSeed, nonce, 0.01);
      const autoCashout = p.autoCashout ? Math.max(1.01, Number(p.autoCashout)) : null;
      secretState = { crashPoint };
      publicState = { autoCashout, startedAt: Date.now(), crashPoint: null };
      break;
    }

    case 'chicken': {
      const risk = asRisk(p.risk);
      const lanes = generateChickenRoad(nodeHmacHex, serverSeed, clientSeed, nonce, risk);
      secretState = { lanes };
      publicState = { risk, step: 0, maxSteps: lanes.length, crashed: false };
      break;
    }

    case 'moles': {
      const trapsCount = Math.max(1, Math.min(7, Math.round(Number(p.traps ?? 3))));
      const traps = generateMolesBoard(nodeHmacHex, serverSeed, clientSeed, nonce, trapsCount);
      secretState = { traps };
      publicState = { trapsCount, whacked: [], hitTrap: null };
      break;
    }

    case 'pump': {
      const risk = asRisk(p.risk);
      const maxPumps = generatePumpBust(nodeHmacHex, serverSeed, clientSeed, nonce, risk);
      secretState = { maxPumps };
      publicState = { risk, pumps: 0, popped: false };
      break;
    }

    case 'flip': {
      const series = generateCoinFlipSeries(nodeHmacHex, serverSeed, clientSeed, nonce, 25);
      secretState = { series };
      publicState = { history: [], streak: 0, busted: false };
      break;
    }

    case 'rock-paper-scissors': {
      const series = generateRpsSeries(nodeHmacHex, serverSeed, clientSeed, nonce, 20);
      secretState = { series };
      publicState = { history: [], streak: 0, busted: false };
      break;
    }

    case 'drill': {
      const maxDepth = generateDrillMaxDepth(nodeHmacHex, serverSeed, clientSeed, nonce);
      secretState = { maxDepth };
      publicState = { depth: 1.0, overheated: false };
      break;
    }

    case 'snakes': {
      const rolls = generateSnakesRolls(nodeHmacHex, serverSeed, clientSeed, nonce, 25);
      const snakeFloats = deriveFloats(nodeHmacHex, serverSeed, clientSeed, nonce + 999, 4);
      const snakeTiles = Array.from(new Set(snakeFloats.map((f) => 3 + Math.floor(f * 8))));
      secretState = { rolls, snakeTiles };
      publicState = { position: 0, rollIndex: 0, lastDice: null, snakeTiles, bitten: false };
      break;
    }

    case 'hilo': {
      const deck = shuffleDeck(nodeHmacHex, serverSeed, clientSeed, nonce, 1);
      const firstCard = deck[0];
      secretState = { deck, cursor: 1 };
      publicState = { currentCard: firstCard, history: [firstCard], skips: 0, busted: false };
      break;
    }

    case 'blackjack': {
      const deck = shuffleDeck(nodeHmacHex, serverSeed, clientSeed, nonce, 6);
      const playerHand: Card[] = [deck[0], deck[2]];
      const dealerHand: Card[] = [deck[1], deck[3]];
      const pEval = evaluateBlackjackHand(playerHand);
      const dEval = evaluateBlackjackHand(dealerHand);
      secretState = { deck, cursor: 4, dealerHand };
      publicState = {
        playerHand,
        dealerVisible: [dealerHand[0]],
        dealerRevealed: false,
        playerEval: pEval,
        doubled: false,
      };
      if (pEval.isBlackjack || dEval.isBlackjack) {
        const mult = pEval.isBlackjack && !dEval.isBlackjack ? 2.5 : pEval.isBlackjack && dEval.isBlackjack ? 1 : 0;
        const payout = round4(input.amount * mult);
        const bal = await adapter.credit(user.id, input.currency, payout, 'win', { game: 'blackjack' });
        const session: GameSessionRecord = {
          id: `ses_${crypto.randomBytes(6).toString('hex')}`,
          userId: user.id,
          game: 'blackjack',
          currency: input.currency,
          betAmount: input.amount,
          status: mult > 1 ? 'won' : mult === 1 ? 'cashed_out' : 'lost',
          multiplier: mult,
          payout,
          nonce,
          seedPairId,
          serverSeedHash,
          clientSeed,
          secretState,
          publicState: { ...publicState, dealerVisible: dealerHand, dealerRevealed: true, dealerEval: dEval, outcome: mult > 1 ? 'blackjack' : mult === 1 ? 'push' : 'dealer_blackjack' },
          createdAt: now,
          updatedAt: now,
        };
        await adapter.saveGameSession(session);
        const bet = await adapter.recordBet({
          userId: user.id,
          username: user.username,
          game: 'blackjack',
          currency: input.currency,
          amount: input.amount,
          multiplier: mult,
          payout,
          profit: round4(payout - input.amount),
          win: mult >= 1,
          serverSeedHash,
          clientSeed,
          nonce,
          payload: p,
          result: { playerValue: pEval.value, dealerValue: dEval.value, outcome: session.publicState.outcome },
        });
        return { session: sanitizeSession(session), balance: bal, bet };
      }
      break;
    }

    case 'video-poker': {
      const deck = shuffleDeck(nodeHmacHex, serverSeed, clientSeed, nonce, 1);
      const hand = deck.slice(0, 5);
      secretState = { deck, cursor: 5 };
      publicState = { hand, evaluation: evaluateVideoPokerHand(hand), drawn: false };
      break;
    }

    default:
      throw new Error(`Game '${input.game}' does not support interactive sessions.`);
  }

  const session: GameSessionRecord = {
    id: `ses_${crypto.randomBytes(6).toString('hex')}`,
    userId: user.id,
    game: input.game,
    currency: input.currency,
    betAmount: input.amount,
    status: 'active',
    multiplier,
    payout: 0,
    nonce,
    seedPairId,
    serverSeedHash,
    clientSeed,
    secretState,
    publicState,
    createdAt: now,
    updatedAt: now,
  };
  await adapter.saveGameSession(session);
  return { session: sanitizeSession(session), balance: balanceAfterDebit };
}

export async function actInteractiveSession(
  adapter: OriginalsHostAdapter,
  user: PublicUser,
  input: { game: string; action: string; payload?: Record<string, unknown> }
): Promise<{ session: GameSessionRecord; balance: number; bet?: BetRecord }> {
  const session = await adapter.getActiveGameSession(user.id, input.game);
  if (!session) throw new Error('No active game session. Place a bet first.');
  const payload = input.payload ?? {};

  const finalize = async (status: GameSessionRecord['status'], mult: number, revealExtras: Record<string, unknown> = {}) => {
    const payout = round4(session.betAmount * mult);
    session.status = status;
    session.multiplier = mult;
    session.payout = payout;
    session.publicState = { ...session.publicState, ...revealExtras };
    await adapter.saveGameSession(session);
    const bal = await adapter.credit(user.id, session.currency, payout, 'win', { game: session.game, multiplier: mult });
    const bet = await adapter.recordBet({
      userId: user.id,
      username: user.username,
      game: session.game,
      currency: session.currency,
      amount: session.betAmount,
      multiplier: mult,
      payout,
      profit: round4(payout - session.betAmount),
      win: payout > session.betAmount || (mult === 1 && status === 'cashed_out'),
      serverSeedHash: session.serverSeedHash,
      clientSeed: session.clientSeed,
      nonce: session.nonce,
      payload: { betAmount: session.betAmount },
      result: revealExtras,
    });
    return { session: sanitizeSession(session), balance: bal, bet };
  };

  if (input.action === 'cashout') {
    if (session.game === 'crash') {
      const targetMult = Math.max(1.01, Number(payload.multiplier ?? 1.01));
      const crashPoint = Number(session.secretState.crashPoint);
      if (targetMult > crashPoint) {
        return finalize('lost', 0, { crashPoint, bustedAt: targetMult });
      }
      return finalize('cashed_out', round4(targetMult), { crashPoint, cashedOutAt: round4(targetMult) });
    }
    if (session.multiplier < 1) {
      throw new Error('Make at least one winning move before cashing out.');
    }
    const secretReveal: Record<string, unknown> = {};
    if (session.game === 'mines') secretReveal.mines = session.secretState.mines;
    if (session.game === 'tower') secretReveal.rows = session.secretState.rows;
    if (session.game === 'moles') secretReveal.traps = session.secretState.traps;
    if (session.game === 'pump') secretReveal.maxPumps = session.secretState.maxPumps;
    if (session.game === 'drill') secretReveal.maxDepth = session.secretState.maxDepth;
    return finalize('cashed_out', session.multiplier, secretReveal);
  }

  switch (session.game) {
    case 'mines': {
      const tile = Math.round(Number(payload.tile));
      if (!Number.isInteger(tile) || tile < 0 || tile >= 25) throw new Error('Invalid tile.');
      const revealed = (session.publicState.revealed as number[]) ?? [];
      if (revealed.includes(tile)) return { session: sanitizeSession(session), balance: (await adapter.getWallet(user.id)).balances[session.currency] };
      const mines = session.secretState.mines as number[];
      if (mines.includes(tile)) {
        return finalize('lost', 0, { revealed: [...revealed, tile], hitMine: tile, mines });
      }
      const nextRevealed = [...revealed, tile];
      const mult = getMinesMultiplier(mines.length, nextRevealed.length, 0.01);
      if (nextRevealed.length >= 25 - mines.length) {
        return finalize('won', mult, { revealed: nextRevealed, mines });
      }
      session.multiplier = mult;
      session.publicState = { ...session.publicState, revealed: nextRevealed };
      await adapter.saveGameSession(session);
      return { session: sanitizeSession(session), balance: (await adapter.getWallet(user.id)).balances[session.currency] };
    }

    case 'tower': {
      const col = Math.round(Number(payload.col));
      const difficulty = asTowerDiff(session.publicState.difficulty);
      const cfg = TOWER_CONFIG[difficulty];
      const rows = session.secretState.rows as number[][];
      const currentRow = Number(session.publicState.currentRow ?? 0);
      const pickedCols = (session.publicState.pickedCols as number[]) ?? [];
      if (col < 0 || col >= cfg.cols) throw new Error('Invalid column.');
      if (rows[currentRow].includes(col)) {
        return finalize('lost', 0, { failedAt: { row: currentRow, col }, pickedCols: [...pickedCols, col], rows });
      }
      const mult = cfg.multipliers[currentRow];
      const nextPicked = [...pickedCols, col];
      if (currentRow + 1 >= cfg.rows) {
        return finalize('won', mult, { currentRow: currentRow + 1, pickedCols: nextPicked, rows });
      }
      session.multiplier = mult;
      session.publicState = { ...session.publicState, currentRow: currentRow + 1, pickedCols: nextPicked };
      await adapter.saveGameSession(session);
      return { session: sanitizeSession(session), balance: (await adapter.getWallet(user.id)).balances[session.currency] };
    }

    case 'crash': {
      const crashPoint = Number(session.secretState.crashPoint);
      return finalize('lost', 0, { crashPoint });
    }

    case 'chicken': {
      const lanes = session.secretState.lanes as boolean[];
      const step = Number(session.publicState.step ?? 0);
      const risk = asRisk(session.publicState.risk);
      if (!lanes[step]) {
        return finalize('lost', 0, { step: step + 1, crashed: true, lanes });
      }
      const mult = CHICKEN_MULTIPLIERS[risk][step];
      if (step + 1 >= lanes.length) {
        return finalize('won', mult, { step: step + 1, lanes });
      }
      session.multiplier = mult;
      session.publicState = { ...session.publicState, step: step + 1 };
      await adapter.saveGameSession(session);
      return { session: sanitizeSession(session), balance: (await adapter.getWallet(user.id)).balances[session.currency] };
    }

    case 'moles': {
      const tile = Math.round(Number(payload.tile));
      if (tile < 0 || tile >= 9) throw new Error('Invalid mole hole.');
      const traps = session.secretState.traps as number[];
      const whacked = (session.publicState.whacked as number[]) ?? [];
      if (whacked.includes(tile)) return { session: sanitizeSession(session), balance: (await adapter.getWallet(user.id)).balances[session.currency] };
      if (traps.includes(tile)) {
        return finalize('lost', 0, { whacked: [...whacked, tile], hitTrap: tile, traps });
      }
      const next = [...whacked, tile];
      let prob = 1;
      for (let i = 0; i < next.length; i++) prob *= (9 - traps.length - i) / (9 - i);
      const mult = Math.floor((0.98 / prob) * 100) / 100;
      if (next.length >= 9 - traps.length) {
        return finalize('won', mult, { whacked: next, traps });
      }
      session.multiplier = mult;
      session.publicState = { ...session.publicState, whacked: next };
      await adapter.saveGameSession(session);
      return { session: sanitizeSession(session), balance: (await adapter.getWallet(user.id)).balances[session.currency] };
    }

    case 'pump': {
      const maxPumps = Number(session.secretState.maxPumps);
      const pumps = Number(session.publicState.pumps ?? 0);
      const risk = asRisk(session.publicState.risk);
      const stepFactor = risk === 'low' ? 1.04 : risk === 'medium' ? 1.11 : 1.28;
      if (pumps >= maxPumps) {
        return finalize('lost', 0, { pumps: pumps + 1, popped: true, maxPumps });
      }
      const nextPumps = pumps + 1;
      const mult = Math.floor(Math.pow(stepFactor, nextPumps) * 100) / 100;
      session.multiplier = mult;
      session.publicState = { ...session.publicState, pumps: nextPumps };
      await adapter.saveGameSession(session);
      return { session: sanitizeSession(session), balance: (await adapter.getWallet(user.id)).balances[session.currency] };
    }

    case 'drill': {
      const targetMult = Math.max(session.multiplier + 0.1, Number(payload.target ?? session.multiplier + 0.25));
      const maxDepth = Number(session.secretState.maxDepth);
      if (targetMult > maxDepth) {
        return finalize('lost', 0, { depth: maxDepth, overheated: true, maxDepth });
      }
      session.multiplier = round4(targetMult);
      session.publicState = { ...session.publicState, depth: round4(targetMult) };
      await adapter.saveGameSession(session);
      return { session: sanitizeSession(session), balance: (await adapter.getWallet(user.id)).balances[session.currency] };
    }

    case 'flip': {
      const pick = payload.side === 'tails' ? 'tails' : 'heads';
      const series = session.secretState.series as ('heads' | 'tails')[];
      const history = (session.publicState.history as { pick: string; outcome: string; win: boolean }[]) ?? [];
      const outcome = series[history.length % series.length];
      const win = pick === outcome;
      const nextHistory = [...history, { pick, outcome, win }];
      if (!win) {
        return finalize('lost', 0, { history: nextHistory, streak: history.length, busted: true });
      }
      const mult = Math.floor(Math.pow(2, nextHistory.length) * 0.98 * 100) / 100;
      session.multiplier = mult;
      session.publicState = { ...session.publicState, history: nextHistory, streak: nextHistory.length };
      await adapter.saveGameSession(session);
      return { session: sanitizeSession(session), balance: (await adapter.getWallet(user.id)).balances[session.currency] };
    }

    case 'rock-paper-scissors': {
      const pick = payload.move === 'paper' || payload.move === 'scissors' ? payload.move : 'rock';
      const series = session.secretState.series as ('rock' | 'paper' | 'scissors')[];
      const history = (session.publicState.history as { pick: string; house: string; outcome: string }[]) ?? [];
      const house = series[history.length % series.length];
      const beats = { rock: 'scissors', paper: 'rock', scissors: 'paper' } as const;
      const outcome = pick === house ? 'draw' : beats[pick] === house ? 'win' : 'lose';
      const nextHistory = [...history, { pick, house, outcome }];
      if (outcome === 'lose') {
        return finalize('lost', 0, { history: nextHistory, busted: true });
      }
      const wins = nextHistory.filter((h) => h.outcome === 'win').length;
      const mult = wins === 0 ? 1 : Math.floor(Math.pow(2, wins) * 0.98 * 100) / 100;
      session.multiplier = mult;
      session.publicState = { ...session.publicState, history: nextHistory, streak: wins };
      await adapter.saveGameSession(session);
      return { session: sanitizeSession(session), balance: (await adapter.getWallet(user.id)).balances[session.currency] };
    }

    case 'snakes': {
      const rolls = session.secretState.rolls as [number, number][];
      const snakeTiles = session.secretState.snakeTiles as number[];
      const rollIndex = Number(session.publicState.rollIndex ?? 0);
      const pos = Number(session.publicState.position ?? 0);
      const dice = rolls[rollIndex % rolls.length];
      const nextPos = Math.min(11, (pos + dice[0] + dice[1]) % 12);
      if (snakeTiles.includes(nextPos) && rollIndex > 0) {
        return finalize('lost', 0, { position: nextPos, rollIndex: rollIndex + 1, lastDice: dice, bitten: true, snakeTiles });
      }
      const mult = SNAKES_BOARD_MULTIPLIERS[nextPos];
      session.multiplier = mult;
      session.publicState = { ...session.publicState, position: nextPos, rollIndex: rollIndex + 1, lastDice: dice };
      await adapter.saveGameSession(session);
      return { session: sanitizeSession(session), balance: (await adapter.getWallet(user.id)).balances[session.currency] };
    }

    case 'hilo': {
      const deck = session.secretState.deck as Card[];
      let cursor = Number(session.secretState.cursor ?? 1);
      const currentCard = session.publicState.currentCard as Card;
      const history = (session.publicState.history as Card[]) ?? [];
      if (cursor >= deck.length) cursor = 0;
      const nextCard = deck[cursor++];
      session.secretState.cursor = cursor;

      if (input.action === 'skip') {
        session.publicState = {
          ...session.publicState,
          currentCard: nextCard,
          history: [...history, nextCard],
          skips: Number(session.publicState.skips ?? 0) + 1,
        };
        await adapter.saveGameSession(session);
        return { session: sanitizeSession(session), balance: (await adapter.getWallet(user.id)).balances[session.currency] };
      }

      const direction = payload.direction === 'lower' ? 'lower' : 'higher';
      const win = direction === 'higher' ? nextCard.rank >= currentCard.rank : nextCard.rank <= currentCard.rank;
      if (!win) {
        return finalize('lost', 0, { currentCard: nextCard, history: [...history, nextCard], busted: true });
      }
      const winningOutcomes = direction === 'higher' ? 15 - currentCard.rank : currentCard.rank - 1;
      const stepProb = Math.max(1 / 13, Math.min(12 / 13, winningOutcomes / 13));
      const nextMult = round4(session.multiplier * (0.99 / stepProb));
      session.multiplier = nextMult;
      session.publicState = { ...session.publicState, currentCard: nextCard, history: [...history, nextCard] };
      await adapter.saveGameSession(session);
      return { session: sanitizeSession(session), balance: (await adapter.getWallet(user.id)).balances[session.currency] };
    }

    case 'blackjack': {
      const deck = session.secretState.deck as Card[];
      let cursor = Number(session.secretState.cursor ?? 4);
      const playerHand = [...(session.publicState.playerHand as Card[])];
      const dealerHand = [...(session.secretState.dealerHand as Card[])];

      const finishDealer = async (doubleStake: boolean) => {
        const dHand = [...dealerHand];
        while (evaluateBlackjackHand(dHand).value < 17) {
          dHand.push(deck[cursor++]);
        }
        const pEval = evaluateBlackjackHand(playerHand);
        const dEval = evaluateBlackjackHand(dHand);
        let outcome = 'loss';
        let mult = 0;
        if (pEval.isBust) {
          outcome = 'bust';
          mult = 0;
        } else if (dEval.isBust || pEval.value > dEval.value) {
          outcome = 'win';
          mult = doubleStake ? 4 : 2;
        } else if (pEval.value === dEval.value) {
          outcome = 'push';
          mult = doubleStake ? 2 : 1;
        }
        const status = mult > (doubleStake ? 2 : 1) ? 'won' : mult > 0 ? 'cashed_out' : 'lost';
        return finalize(status, mult, {
          playerHand,
          playerEval: pEval,
          dealerVisible: dHand,
          dealerRevealed: true,
          dealerEval: dEval,
          outcome,
          doubled: doubleStake,
        });
      };

      if (input.action === 'hit') {
        playerHand.push(deck[cursor++]);
        session.secretState.cursor = cursor;
        const pEval = evaluateBlackjackHand(playerHand);
        if (pEval.isBust) {
          return finalize('lost', 0, {
            playerHand,
            playerEval: pEval,
            dealerVisible: dealerHand,
            dealerRevealed: true,
            dealerEval: evaluateBlackjackHand(dealerHand),
            outcome: 'bust',
          });
        }
        session.publicState = { ...session.publicState, playerHand, playerEval: pEval };
        await adapter.saveGameSession(session);
        return { session: sanitizeSession(session), balance: (await adapter.getWallet(user.id)).balances[session.currency] };
      }

      if (input.action === 'double') {
        if (playerHand.length !== 2) throw new Error('Double is only allowed on the opening two cards.');
        await adapter.debit(user.id, session.currency, session.betAmount, { game: 'blackjack', double: true });
        session.betAmount = round4(session.betAmount * 2);
        playerHand.push(deck[cursor++]);
        session.secretState.cursor = cursor;
        const res = await finishDealer(false);
        return res;
      }

      if (input.action === 'stand') {
        return finishDealer(false);
      }

      throw new Error('Invalid blackjack action.');
    }

    case 'video-poker': {
      const deck = session.secretState.deck as Card[];
      let cursor = Number(session.secretState.cursor ?? 5);
      const heldIndices = new Set(
        (Array.isArray(payload.held) ? payload.held : []).map((i) => Number(i))
      );
      const hand = (session.publicState.hand as Card[]).map((card, idx) =>
        heldIndices.has(idx) ? card : deck[cursor++]
      );
      const ev = evaluateVideoPokerHand(hand);
      return finalize(ev.multiplier > 0 ? 'won' : 'lost', ev.multiplier, {
        hand,
        evaluation: ev,
        drawn: true,
      });
    }

    default:
      throw new Error('Unsupported interactive action.');
  }
}

export function sanitizeSession(session: GameSessionRecord): GameSessionRecord {
  return {
    ...session,
    secretState: {}, // NEVER leak unrevealed mines, crashPoint, deck, traps to client!
  };
}

export function verifyBetOutcome(input: {
  game: string;
  serverSeed: string;
  clientSeed: string;
  nonce: number;
  params?: Record<string, unknown>;
}): Record<string, unknown> {
  const p = input.params ?? {};
  switch (input.game) {
    case 'dice':
    case 'primedice':
      return { rolled: rollDiceResult(nodeHmacHex, input.serverSeed, input.clientSeed, input.nonce) };
    case 'limbo':
      return { rolled: rollLimboResult(nodeHmacHex, input.serverSeed, input.clientSeed, input.nonce) };
    case 'crash':
    case 'slide':
      return { crashPoint: generateCrashPoint(nodeHmacHex, input.serverSeed, input.clientSeed, input.nonce, input.game === 'slide' ? 0.02 : 0.01) };
    case 'mines':
      return { mines: generateMinesGrid(nodeHmacHex, input.serverSeed, input.clientSeed, input.nonce, Number(p.mines ?? 3)) };
    case 'plinko':
      return generatePlinkoPath(nodeHmacHex, input.serverSeed, input.clientSeed, input.nonce, Number(p.rows ?? 12), asRisk(p.risk));
    case 'keno':
      return { drawn: generateKenoDraw(nodeHmacHex, input.serverSeed, input.clientSeed, input.nonce) };
    case 'wheel':
      return generateWheelSpin(nodeHmacHex, input.serverSeed, input.clientSeed, input.nonce, Number(p.segments ?? 20), asRisk(p.risk));
    case 'roulette': {
      const rolled = generateRouletteNumber(nodeHmacHex, input.serverSeed, input.clientSeed, input.nonce);
      return { rolled, color: getRouletteColor(rolled) };
    }
    case 'diamonds':
      return generateDiamondsHand(nodeHmacHex, input.serverSeed, input.clientSeed, input.nonce);
    case 'baccarat': {
      const b = playBaccaratRound(nodeHmacHex, input.serverSeed, input.clientSeed, input.nonce);
      return { playerTotal: b.playerTotal, bankerTotal: b.bankerTotal, winner: b.winner };
    }
    case 'tome-of-life':
    case 'scarab-spin':
    case 'blue-samurai':
      return generateSlotSpin(nodeHmacHex, input.serverSeed, input.clientSeed, input.nonce, input.game);
    default: {
      const [float0] = deriveFloats(nodeHmacHex, input.serverSeed, input.clientSeed, input.nonce, 1);
      return { float0, hmacHash: nodeHmacHex(input.serverSeed, `${input.clientSeed}:${input.nonce}:0`) };
    }
  }
}

export { evaluateBaccaratCardValue };
