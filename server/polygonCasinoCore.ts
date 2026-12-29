/**
 * Polygon Casinos (polygoncasinos.net) partner integration: the parts that need no network or database, so they
 * can be tested on their own.
 *
 * The provider counts everything in POL with 8 decimals. HourDrop wallets are USDT, so every wallet call is
 * converted at the live POL price at that moment (the user's choice, Dec 29 2026):
 *  - balance: the player's USDT Main Wallet divided by the price, rounded down to 8 decimals;
 *  - debit:   POL x price, rounded UP to the cent's hundredth (4 decimals), taken from the Main Wallet;
 *  - credit:  POL x price, rounded DOWN to 4 decimals, paid into the Main Wallet;
 *  - rollback: gives back exactly the USDT that debit took, whatever the price is now.
 */
import crypto from 'node:crypto';

export const PC_CURRENCY = 'POL';
export const PC_DECIMALS = 8;
export const PC_SIGNATURE_WINDOW_S = 300;
export const PC_CASINO_GAME = 'pc_casino' as const;
export const PC_SPORTS_GAME = 'pc_sports' as const;
export const PC_SPORTSBOOK_SLUG = 'sportsbook';

export type PcErrorCode =
  | 'INSUFFICIENT_FUNDS'
  | 'PLAYER_NOT_FOUND'
  | 'INVALID_SIGNATURE'
  | 'PLAYER_BLOCKED'
  | 'TRANSACTION_CONFLICT'
  | 'TRANSACTION_ROLLED_BACK'
  | 'BAD_AMOUNT'
  | 'UNSUPPORTED_CURRENCY';

export type PcAction = 'balance' | 'debit' | 'credit' | 'rollback';

// ---------------------------------------------------------------------------
// Signatures: hex(HMAC_SHA256(secret, timestamp + "." + raw_body)) both ways
// ---------------------------------------------------------------------------

export function pcSign(secret: string, timestamp: string, rawBody: string): string {
  return crypto.createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
}

/** True when the timestamp is fresh and the signature matches. Accepts seconds or milliseconds. */
export function pcVerify(secret: string, timestamp: string, signature: string, rawBody: string, nowMs = Date.now()): boolean {
  if (!secret || !timestamp || !signature) return false;
  const t = Number(timestamp);
  if (!Number.isFinite(t) || t <= 0) return false;
  const ms = t > 1e12 ? t : t * 1000;
  if (Math.abs(nowMs - ms) > PC_SIGNATURE_WINDOW_S * 1000) return false;
  const want = Buffer.from(pcSign(secret, timestamp, rawBody), 'utf8');
  const got = Buffer.from(String(signature).trim().toLowerCase(), 'utf8');
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

// ---------------------------------------------------------------------------
// Amounts
// ---------------------------------------------------------------------------

const POL_FACTOR = 10 ** PC_DECIMALS;
const USDT_FACTOR = 10_000;

/** A POL amount from the provider: a number or a decimal string, at most 8 decimals, never negative. */
export function parsePolAmount(raw: unknown, allowZero: boolean): number | null {
  let n: number;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0 || raw >= 1e12) return null;
    // More than 8 decimals is not a POL amount
    if (Math.abs(raw * POL_FACTOR - Math.round(raw * POL_FACTOR)) > 1e-4) return null;
    n = raw;
  } else {
    const s = String(raw ?? '').trim();
    if (!/^\d{1,12}(\.\d{1,8})?$/.test(s)) return null;
    n = Number(s);
  }
  if (!Number.isFinite(n) || n < 0) return null;
  if (n === 0 && !allowZero) return null;
  return Math.round(n * POL_FACTOR) / POL_FACTOR;
}

export function formatPol(n: number): string {
  const v = Math.max(0, Math.floor(n * POL_FACTOR + 1e-6) / POL_FACTOR);
  return v.toFixed(PC_DECIMALS);
}

/** The player's USDT shown as POL, rounded down. */
export function usdtToPolBalance(usdt: number, polPrice: number): number {
  if (!(polPrice > 0) || !(usdt > 0)) return 0;
  return Math.floor((usdt / polPrice) * POL_FACTOR + 1e-6) / POL_FACTOR;
}

/** What a POL stake costs in USDT: rounded up, so the house never pays for rounding. */
export function polStakeToUsdt(pol: number, polPrice: number): number {
  return Math.ceil(pol * polPrice * USDT_FACTOR - 1e-6) / USDT_FACTOR;
}

/** What a POL win pays in USDT: rounded down, like every other HourDrop payout. */
export function polWinToUsdt(pol: number, polPrice: number): number {
  return Math.floor(pol * polPrice * USDT_FACTOR + 1e-6) / USDT_FACTOR;
}

/**
 * A stake of the player's whole POL balance can come to a hair more USDT than they hold after rounding up.
 * Take what they hold then, never more.
 */
export function stakeWithinBalance(pol: number, polPrice: number, usdtBalance: number): number | null {
  const usdt = polStakeToUsdt(pol, polPrice);
  if (usdt <= usdtBalance + 1e-9) return usdt;
  if (pol <= usdtToPolBalance(usdtBalance, polPrice) + 1e-9 && usdt - usdtBalance <= 0.0001 + 1e-9) return usdtBalance;
  return null;
}

/** HourDrop's own bet checks speak in sentences; the provider wants one of its codes. */
export function betErrorToCode(message: string): PcErrorCode {
  if (/insufficient/i.test(message)) return 'INSUFFICIENT_FUNDS';
  if (/minimum bet|maximum bet|must be positive/i.test(message)) return 'BAD_AMOUNT';
  return 'PLAYER_BLOCKED';
}

export const PLAYER_ID_RE = /^[A-Za-z0-9_\-.@:]{1,64}$/;

export function gameTypeForSlug(slug: string): typeof PC_CASINO_GAME | typeof PC_SPORTS_GAME {
  return slug === PC_SPORTSBOOK_SLUG ? PC_SPORTS_GAME : PC_CASINO_GAME;
}

export function prettySlug(slug: string): string {
  if (slug === PC_SPORTSBOOK_SLUG) return 'Sportsbook';
  return String(slug || 'Casino')
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}

// ---------------------------------------------------------------------------
// The ledger: every wallet transaction and round the provider has sent
// ---------------------------------------------------------------------------

export interface PcTxRow {
  txId: string;
  action: 'debit' | 'credit' | 'rollback';
  userId: string;
  roundId: string;
  game: string;
  amountPol: number;
  amountUsdt: number;
  polPrice: number;
  /** debit: rolled back later. rollback: what it refunded ('' when the debit was unknown). */
  refTxId: string;
  status: 'applied' | 'rolled_back' | 'ignored' | 'tombstone';
  createdAt: number;
}

export interface PcRoundRow {
  roundId: string;
  userId: string;
  game: string;
  stakeUsdt: number;
  stakePol: number;
  payoutUsdt: number;
  payoutPol: number;
  polPrice: number;
  status: 'open' | 'closed' | 'cancelled';
  betId: string;
  createdAt: number;
  updatedAt: number;
}

export interface PcLedger {
  getTx(txId: string): Promise<PcTxRow | null>;
  /** Writes the row unless that id exists. False when it already did (another request got there first). */
  insertTx(row: PcTxRow): Promise<boolean>;
  updateTxStatus(txId: string, status: PcTxRow['status'], refTxId?: string): Promise<void>;
  deleteTx(txId: string): Promise<void>;
  getRound(roundId: string): Promise<PcRoundRow | null>;
  saveRound(row: PcRoundRow): Promise<void>;
  recentRounds(limit: number): Promise<PcRoundRow[]>;
  /** The player's latest round, for the USD values shown above the game. */
  lastRoundFor(userId: string): Promise<PcRoundRow | null>;
  openRoundCount(): Promise<number>;
}

export function memoryLedger(): PcLedger {
  const txs = new Map<string, PcTxRow>();
  const rounds = new Map<string, PcRoundRow>();
  return {
    getTx: async (id) => (txs.has(id) ? { ...txs.get(id)! } : null),
    insertTx: async (row) => {
      if (txs.has(row.txId)) return false;
      txs.set(row.txId, { ...row });
      return true;
    },
    updateTxStatus: async (id, status, refTxId) => {
      const r = txs.get(id);
      if (r) txs.set(id, { ...r, status, refTxId: refTxId ?? r.refTxId });
    },
    deleteTx: async (id) => {
      txs.delete(id);
    },
    getRound: async (id) => (rounds.has(id) ? { ...rounds.get(id)! } : null),
    saveRound: async (row) => {
      rounds.set(row.roundId, { ...row });
    },
    recentRounds: async (limit) => [...rounds.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit),
    openRoundCount: async () => [...rounds.values()].filter((r) => r.status === 'open').length,
    lastRoundFor: async (userId) =>
      [...rounds.values()].filter((r) => r.userId === userId).sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null,
  };
}

// ---------------------------------------------------------------------------
// The wallet callback
// ---------------------------------------------------------------------------

export interface PcPlayer {
  id: string;
  /** USDT in the Main Wallet right now */
  balanceUsdt: () => number;
}

export interface PcWalletDeps<P extends PcPlayer> {
  ledger: PcLedger;
  findPlayer: (playerId: string) => Promise<P | null>;
  polPrice: () => Promise<number | null>;
  /** null when the stake may be taken; otherwise HourDrop's reason (limits, maintenance, paused, min/max bet...) */
  checkStake: (player: P, usdt: number, game: string) => string | null;
  /** Whether new bets are taken for this game (keys set, switched on). Credits and rollbacks always go through. */
  acceptsBets: (game: string) => boolean;
  takeStake: (player: P, usdt: number, info: { game: string; roundId: string; txId: string }) => Promise<void>;
  /** Pays a win and, when the round closes for the first time, records the bet. Returns the bet id if one was made. */
  payWin: (
    player: P,
    usdt: number,
    round: PcRoundRow,
    info: { game: string; txId: string; closesRound: boolean }
  ) => Promise<string>;
  refund: (player: P, usdt: number, info: { game: string; roundId: string; txId: string }) => Promise<void>;
  now?: () => number;
}

export type PcWalletResult = { ok: true; balance: string } | { ok: false; error: PcErrorCode; message?: string };

const fail = (error: PcErrorCode, message?: string): PcWalletResult => (message ? { ok: false, error, message } : { ok: false, error });

/** One wallet call, already signature-checked. Callers run calls for one player one at a time. */
export async function handleWalletCall<P extends PcPlayer>(deps: PcWalletDeps<P>, body: Record<string, unknown>): Promise<PcWalletResult> {
  const now = deps.now ?? Date.now;
  const action = String(body.action ?? '') as PcAction;
  if (!['balance', 'debit', 'credit', 'rollback'].includes(action)) return fail('BAD_AMOUNT', 'Unknown action.');

  const playerId = String(body.player_id ?? '');
  if (!PLAYER_ID_RE.test(playerId)) return fail('PLAYER_NOT_FOUND');
  const currency = String(body.currency ?? PC_CURRENCY).toUpperCase();
  if (currency !== PC_CURRENCY) return fail('UNSUPPORTED_CURRENCY');
  const player = await deps.findPlayer(playerId);
  if (!player) return fail('PLAYER_NOT_FOUND');

  const livePrice = await deps.polPrice();
  const balanceAt = (price: number | null): PcWalletResult =>
    price && price > 0 ? { ok: true, balance: formatPol(usdtToPolBalance(player.balanceUsdt(), price)) } : fail('UNSUPPORTED_CURRENCY', 'POL price unavailable.');

  if (action === 'balance') return balanceAt(livePrice);

  const txId = String(body.transaction_id ?? '').slice(0, 128);
  if (!txId) return fail('BAD_AMOUNT', 'Missing transaction_id.');
  const roundId = String(body.round_id ?? '').slice(0, 128);
  const game = String(body.game ?? '').slice(0, 64);

  // The same transaction again: answer the same, change nothing
  const seen = await deps.ledger.getTx(txId);
  if (seen) {
    if (seen.status === 'tombstone') return action === 'debit' ? fail('TRANSACTION_ROLLED_BACK') : fail('TRANSACTION_CONFLICT');
    if (seen.action !== action || seen.userId !== player.id) return fail('TRANSACTION_CONFLICT');
    if (action !== 'rollback') {
      const amount = parsePolAmount(body.amount, action === 'credit');
      if (amount === null || Math.abs(amount - seen.amountPol) > 1e-9) return fail('TRANSACTION_CONFLICT');
    }
    if (action === 'debit' && seen.status === 'rolled_back') return fail('TRANSACTION_ROLLED_BACK');
    return balanceAt(livePrice ?? seen.polPrice);
  }

  if (action === 'debit') {
    const pol = parsePolAmount(body.amount, false);
    if (pol === null) return fail('BAD_AMOUNT');
    if (!deps.acceptsBets(game)) return fail('PLAYER_BLOCKED', 'Not available right now.');
    if (!livePrice) return fail('UNSUPPORTED_CURRENCY', 'POL price unavailable.');
    const usdt = stakeWithinBalance(pol, livePrice, player.balanceUsdt());
    if (usdt === null) return fail('INSUFFICIENT_FUNDS');
    const why = deps.checkStake(player, usdt, game);
    if (why) return fail(betErrorToCode(why), why);
    const row: PcTxRow = {
      txId, action, userId: player.id, roundId, game, amountPol: pol, amountUsdt: usdt, polPrice: livePrice,
      refTxId: '', status: 'applied', createdAt: now(),
    };
    if (!(await deps.ledger.insertTx(row))) return fail('TRANSACTION_CONFLICT');
    try {
      await deps.takeStake(player, usdt, { game, roundId, txId });
    } catch (err) {
      await deps.ledger.deleteTx(txId).catch(() => undefined);
      throw err;
    }
    const round = (await deps.ledger.getRound(roundId)) ?? newRound(roundId, player.id, game, livePrice, now());
    round.stakeUsdt = round4(round.stakeUsdt + usdt);
    round.stakePol = round8(round.stakePol + pol);
    if (round.status === 'cancelled') round.status = 'open';
    round.updatedAt = now();
    await deps.ledger.saveRound(round);
    return balanceAt(livePrice);
  }

  if (action === 'credit') {
    const pol = parsePolAmount(body.amount, true);
    if (pol === null) return fail('BAD_AMOUNT');
    const known = await deps.ledger.getRound(roundId);
    if (known && known.status === 'cancelled' && known.stakeUsdt <= 0) return fail('TRANSACTION_ROLLED_BACK');
    // A win settled while no price source answers: the price the round started at, so a win is never stuck
    const price = livePrice ?? known?.polPrice ?? null;
    if (!price) return fail('UNSUPPORTED_CURRENCY', 'POL price unavailable.');
    const usdt = polWinToUsdt(pol, price);
    const row: PcTxRow = {
      txId, action, userId: player.id, roundId, game, amountPol: pol, amountUsdt: usdt, polPrice: price,
      refTxId: '', status: 'applied', createdAt: now(),
    };
    if (!(await deps.ledger.insertTx(row))) return fail('TRANSACTION_CONFLICT');
    const round = known ?? newRound(roundId, player.id, game, price, now());
    const closesRound = round.status === 'open' && !round.betId;
    round.payoutUsdt = round4(round.payoutUsdt + usdt);
    round.payoutPol = round8(round.payoutPol + pol);
    let betId = '';
    try {
      betId = await deps.payWin(player, usdt, round, { game: round.game || game, txId, closesRound });
    } catch (err) {
      await deps.ledger.deleteTx(txId).catch(() => undefined);
      throw err;
    }
    round.status = 'closed';
    if (betId) round.betId = betId;
    round.updatedAt = now();
    await deps.ledger.saveRound(round);
    return balanceAt(price);
  }

  // rollback: give back the debit it names, once. An unknown debit is remembered so it can never be applied later.
  const refId = String(body.ref_transaction_id ?? '').slice(0, 128);
  const ref = refId ? await deps.ledger.getTx(refId) : null;
  const base: PcTxRow = {
    txId, action: 'rollback', userId: player.id, roundId, game, amountPol: 0, amountUsdt: 0, polPrice: livePrice ?? 0,
    refTxId: refId, status: 'ignored', createdAt: now(),
  };
  if (!ref || ref.action !== 'debit' || ref.userId !== player.id || ref.status !== 'applied') {
    if (!(await deps.ledger.insertTx(base))) return fail('TRANSACTION_CONFLICT');
    if (refId && !ref) {
      await deps.ledger.insertTx({ ...base, txId: refId, action: 'debit', refTxId: txId, status: 'tombstone' });
    }
    return balanceAt(livePrice ?? ref?.polPrice ?? null);
  }
  const row: PcTxRow = { ...base, amountPol: ref.amountPol, amountUsdt: ref.amountUsdt, polPrice: ref.polPrice, status: 'applied' };
  if (!(await deps.ledger.insertTx(row))) return fail('TRANSACTION_CONFLICT');
  try {
    await deps.refund(player, ref.amountUsdt, { game: ref.game || game, roundId: ref.roundId, txId });
  } catch (err) {
    await deps.ledger.deleteTx(txId).catch(() => undefined);
    throw err;
  }
  await deps.ledger.updateTxStatus(refId, 'rolled_back', txId);
  const round = await deps.ledger.getRound(ref.roundId);
  if (round) {
    round.stakeUsdt = Math.max(0, round4(round.stakeUsdt - ref.amountUsdt));
    round.stakePol = Math.max(0, round8(round.stakePol - ref.amountPol));
    if (round.status === 'open' && round.stakeUsdt <= 0 && round.payoutUsdt <= 0) round.status = 'cancelled';
    round.updatedAt = now();
    await deps.ledger.saveRound(round);
  }
  return balanceAt(livePrice ?? ref.polPrice);
}

function newRound(roundId: string, userId: string, game: string, price: number, at: number): PcRoundRow {
  return {
    roundId, userId, game, stakeUsdt: 0, stakePol: 0, payoutUsdt: 0, payoutPol: 0, polPrice: price,
    status: 'open', betId: '', createdAt: at, updatedAt: at,
  };
}

const round4 = (n: number) => Math.round(n * USDT_FACTOR) / USDT_FACTOR;
const round8 = (n: number) => Math.round(n * POL_FACTOR) / POL_FACTOR;
