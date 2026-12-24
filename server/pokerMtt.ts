/**
 * Multi-table poker tournaments (MTT): many players across several 6-max tables.
 * Each table runs on the normal poker engine; this module owns registration, seating,
 * table balancing/breaking, the shared blind clock, finishing places and prize payouts.
 */
import { loadPokerSnapshot, markPokerStoreReady, savePokerSnapshot, retryPokerSnapshots } from './pokerStore.ts';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { computePayouts, defaultPayoutSplits, sanitizePayoutSplits } from '../src/lib/pokerPayouts.ts';
import {
  MTT_MAX_PLAYERS,
  MTT_MIN_PLAYERS,
  MTT_TABLE_SIZE,
  assignBustPlaces,
  mttBlindsForLevel,
  mttLevelAt,
  planInitialSeating,
  planRebalance,
} from '../src/lib/pokerMtt.ts';
import { hashPassword, verifyPassword } from './cryptoUtils.ts';
import { store } from './store.ts';
import {
  DATA_DIR,
  applyUserUsdtDelta,
  broadcastPokerLobby,
  broadcastPokerTableUpdated,
  clearTableTimeout,
  hasScheduledPokerTimeout,
  makeShareCode,
  persistPokerTables,
  replacePokerTables,
  pokerTables,
  pushLog,
  roundUsdt,
  scheduleNextPokerHand,
  setMttHooks,
  startPokerHand,
  uid,
  validateUserCanPlayPoker,
  type InternalPokerSeat,
  type InternalPokerTable,
  checkTournamentRequirements,
} from './pokerEngine.ts';
import type {
  PokerMttDetail,
  PokerMttPlayer,
  PokerMttStatus,
  PokerMttSummary,
  PokerMttTableInfo,
  PokerTournamentPayout,
  UserRecord,
} from './types.ts';

interface Registration {
  userId: string;
  username: string;
  avatarUrl?: string;
}

interface Mtt {
  id: string;
  shareCode: string;
  name: string;
  createdByUserId: string;
  createdByUsername: string;
  buyIn: number;
  startingStack: number;
  guaranteedPrize: number;
  hostFundedPrize: boolean;
  /** User-hosted buy-in: entry fees are held in escrow and paid to the host when the tournament starts. */
  hostEarnsFees?: boolean;
  hostFeeEscrow?: number;
  reqMinDepositUsd?: number;
  reqMinWagerUsd?: number;
  reqWagerWindowHours?: number;
  prizePool: number;
  blindIntervalMinutes: number;
  maxPlayers: number;
  payoutSplits?: number[];
  status: PokerMttStatus;
  passcodeHash?: string;
  startsAt?: string;
  startedAtMs?: number;
  createdAt: string;
  registrations: Registration[];
  totalEntrants: number;
  tableIds: string[];
  nextTableNo: number;
  finish: { userId: string; username: string; place: number }[];
  winnersSummary?: string;
  payouts?: PokerTournamentPayout[];
}

const MTT_FILE = path.join(DATA_DIR, 'poker-mtts.json');
const SCHEDULE_RETRY_MS = 5 * 60_000;
const MAX_OPEN_PER_HOST = 3;

function loadMtts(): Mtt[] {
  try {
    if (!fs.existsSync(MTT_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(MTT_FILE, 'utf8')) as Mtt[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const mtts: Mtt[] = loadMtts();

let savePending = false;
function persistMtts(): void {
  if (savePending) return;
  savePending = true;
  setTimeout(() => {
    savePending = false;
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${MTT_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(mtts, null, 2), 'utf8');
      fs.renameSync(tmp, MTT_FILE);
    } catch {
      // file copy is only a local fallback
    }
    savePokerSnapshot('mtts', mtts);
  }, 80);
}

function rand(): number {
  return crypto.randomInt(0, 1_000_000) / 1_000_000;
}

function changed(): void {
  persistMtts();
  broadcastPokerLobby();
}

export function findMtt(idOrCode: string): Mtt | undefined {
  const p = idOrCode.trim().toUpperCase();
  return mtts.find((m) => m.id.toUpperCase() === p || m.shareCode.toUpperCase() === p);
}

function mttTables(m: Mtt): InternalPokerTable[] {
  return m.tableIds.map((id) => pokerTables.find((t) => t.id === id)).filter((t): t is InternalPokerTable => Boolean(t));
}

function aliveSeats(t: InternalPokerTable): InternalPokerSeat[] {
  return t.seats.filter((s) => !s.eliminated && s.stack > 0);
}

function aliveCount(m: Mtt): number {
  if (m.status !== 'running') return m.status === 'registering' ? m.registrations.length : 0;
  return mttTables(m).reduce((n, t) => n + aliveSeats(t).length, 0);
}

function currentBlinds(m: Mtt, now = Date.now()) {
  const level = m.status === 'running' && m.startedAtMs ? mttLevelAt(m.startedAtMs, m.blindIntervalMinutes, now) : 1;
  return { level, ...mttBlindsForLevel(level, m.startingStack) };
}

export function summarizeMtt(m: Mtt): PokerMttSummary {
  const b = currentBlinds(m);
  const running = m.status === 'running' && m.startedAtMs;
  return {
    id: m.id,
    shareCode: m.shareCode,
    name: m.name,
    createdByUserId: m.createdByUserId,
    createdByUsername: m.createdByUsername,
    buyIn: m.buyIn,
    startingStack: m.startingStack,
    guaranteedPrize: m.guaranteedPrize,
    hostFundedPrize: m.hostFundedPrize,
    hostEarnsFees: Boolean(m.hostEarnsFees),
    reqMinDepositUsd: m.reqMinDepositUsd || undefined,
    reqMinWagerUsd: m.reqMinWagerUsd || undefined,
    reqWagerWindowHours: m.reqMinWagerUsd ? m.reqWagerWindowHours || 24 : undefined,
    prizePool: m.prizePool,
    blindIntervalMinutes: m.blindIntervalMinutes,
    blindLevel: b.level,
    smallBlind: b.sb,
    bigBlind: b.bb,
    maxPlayers: m.maxPlayers,
    registeredCount: m.status === 'registering' ? m.registrations.length : m.totalEntrants,
    aliveCount: aliveCount(m),
    tablesCount: m.status === 'running' ? m.tableIds.length : 0,
    payoutSplits: m.payoutSplits,
    status: m.status,
    isPasscodeProtected: Boolean(m.passcodeHash),
    startsAt: m.startsAt,
    startedAt: m.startedAtMs ? new Date(m.startedAtMs).toISOString() : undefined,
    nextLevelAt: running
      ? new Date(m.startedAtMs! + b.level * m.blindIntervalMinutes * 60_000).toISOString()
      : undefined,
    createdAt: m.createdAt,
    winnersSummary: m.winnersSummary,
    payouts: m.payouts,
  };
}

export function listMttSummaries(): PokerMttSummary[] {
  return mtts
    .filter((m) => m.status !== 'cancelled')
    .map(summarizeMtt)
    .sort((a, b) => {
      const rank = (s: PokerMttStatus) => (s === 'running' ? 0 : s === 'registering' ? 1 : 2);
      return rank(a.status) - rank(b.status) || b.createdAt.localeCompare(a.createdAt);
    })
    .slice(0, 60);
}

export function getMttDetail(m: Mtt, viewerId: string | null): PokerMttDetail {
  const players: PokerMttPlayer[] = [];
  const tables: PokerMttTableInfo[] = [];
  let myTableId: string | null = null;

  if (m.status === 'registering') {
    for (const r of m.registrations) {
      players.push({ ...r, stack: m.startingStack, eliminated: false });
    }
  } else {
    for (const t of mttTables(m)) {
      const alive = aliveSeats(t);
      tables.push({
        id: t.id,
        tableNo: t.mttTableNo ?? 0,
        players: alive.length,
        chips: alive.reduce((n, s) => n + s.stack, 0),
        stage: t.stage,
        handNumber: t.handNumber,
      });
      for (const s of alive) {
        players.push({
          userId: s.userId,
          username: s.username,
          avatarUrl: s.avatarUrl,
          stack: s.stack,
          tableId: t.id,
          tableNo: t.mttTableNo,
          eliminated: false,
        });
        if (s.userId === viewerId) myTableId = t.id;
      }
    }
    for (const f of m.finish) {
      const reg = m.registrations.find((r) => r.userId === f.userId);
      if (!players.some((p) => p.userId === f.userId)) {
        players.push({
          userId: f.userId,
          username: f.username,
          avatarUrl: reg?.avatarUrl,
          stack: 0,
          eliminated: true,
          place: f.place,
        });
      }
    }
    // champion keeps place 1 once the tournament is over
    players.sort((a, b) => {
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
      if (a.eliminated) return (a.place ?? 999) - (b.place ?? 999);
      return b.stack - a.stack;
    });
    tables.sort((a, b) => a.tableNo - b.tableNo);
  }

  const mine = viewerId ? m.finish.find((f) => f.userId === viewerId) : undefined;
  return {
    ...summarizeMtt(m),
    players,
    tables,
    myTableId,
    myPlace: mine ? mine.place : null,
    amRegistered: Boolean(viewerId && m.registrations.some((r) => r.userId === viewerId)),
  };
}

// ---------------------------------------------------------------------------------------------
// Create / register / unregister / start / cancel
// ---------------------------------------------------------------------------------------------

export interface CreateMttInput {
  name: string;
  buyIn?: number;
  /** Admin only: entry requirements for a freeroll. */
  reqMinDepositUsd?: number;
  reqMinWagerUsd?: number;
  reqWagerWindowHours?: number;
  startingStack?: number;
  guaranteedPrize?: number;
  blindIntervalMinutes?: number;
  maxPlayers?: number;
  payoutSplits?: unknown;
  passcode?: string;
  startsAt?: string | null;
}

export async function createMtt(host: UserRecord, input: CreateMttInput): Promise<{ ok: boolean; mtt?: Mtt; error?: string }> {
  const gate = validateUserCanPlayPoker(host);
  if (gate) return { ok: false, error: gate };

  const name = String(input.name ?? '').trim();
  if (name.length < 3 || name.length > 56) return { ok: false, error: 'Name must be 3–56 characters.' };

  const openByHost = mtts.filter((m) => m.createdByUserId === host.id && m.status === 'registering').length;
  if (!host.isAdmin && openByHost >= MAX_OPEN_PER_HOST) {
    return { ok: false, error: `You can have at most ${MAX_OPEN_PER_HOST} tournaments open for registration.` };
  }

  const buyIn = roundUsdt(Math.min(1000, Math.max(0, Number(input.buyIn ?? 0))));
  const startingStack = Math.min(100_000, Math.max(1000, Math.floor(Number(input.startingStack ?? 5000))));
  const interval = Math.min(60, Math.max(2, Math.floor(Number(input.blindIntervalMinutes ?? 8))));
  const maxPlayers = Math.min(MTT_MAX_PLAYERS, Math.max(MTT_TABLE_SIZE + 1, Math.floor(Number(input.maxPlayers ?? 30))));
  const guaranteed = roundUsdt(Math.min(100_000, Math.max(0, Number(input.guaranteedPrize ?? 0))));

  let startsAt: string | undefined;
  if (input.startsAt) {
    const ms = Date.parse(String(input.startsAt));
    if (!Number.isFinite(ms)) return { ok: false, error: 'Invalid start time.' };
    if (ms < Date.now() + 60_000) return { ok: false, error: 'Start time must be at least 1 minute in the future.' };
    if (ms > Date.now() + 60 * 24 * 3600_000) return { ok: false, error: 'Start time must be within 60 days.' };
    startsAt = new Date(ms).toISOString();
  }

  const rawPass = String(input.passcode ?? '').trim();
  if (rawPass && (rawPass.length < 3 || rawPass.length > 32)) {
    return { ok: false, error: 'Passcode must be 3–32 characters (or leave blank).' };
  }

  let payoutSplits: number[] | undefined;
  if (input.payoutSplits !== undefined && input.payoutSplits !== null) {
    const clean = sanitizePayoutSplits(input.payoutSplits);
    if (!clean) {
      return { ok: false, error: 'Prize split must list 1–6 places, each paying no more than the place above it, adding up to exactly 100%.' };
    }
    payoutSplits = clean;
  }

  if (!host.isAdmin && buyIn > 0 && guaranteed < 1) {
    return { ok: false, error: 'A buy-in tournament needs a prize pot of at least $1.00 funded from your Main Wallet. Entry fees are paid to you when it starts.' };
  }

  if (guaranteed > 0) {
    if ((host.balances.USDT || 0) + 1e-9 < guaranteed) {
      return {
        ok: false,
        error: `Insufficient Main Wallet balance ($${(host.balances.USDT || 0).toFixed(2)} USDT) to fund a $${guaranteed.toFixed(2)} USDT guaranteed prize.`,
      };
    }
    await applyUserUsdtDelta(host, -guaranteed, 'bet', `Hosted MTT prize pot escrow: ${name}`);
  }

  const mtt: Mtt = {
    id: uid('mtt'),
    shareCode: makeShareCode(),
    name,
    createdByUserId: host.id,
    createdByUsername: host.username,
    buyIn,
    startingStack,
    guaranteedPrize: guaranteed,
    hostFundedPrize: guaranteed > 0,
    hostEarnsFees: !host.isAdmin && buyIn > 0 && guaranteed > 0,
    hostFeeEscrow: 0,
    reqMinDepositUsd: host.isAdmin ? roundUsdt(Math.max(0, Number(input.reqMinDepositUsd) || 0)) : 0,
    reqMinWagerUsd: host.isAdmin ? roundUsdt(Math.max(0, Number(input.reqMinWagerUsd) || 0)) : 0,
    reqWagerWindowHours: Math.min(720, Math.max(1, Math.floor(Number(input.reqWagerWindowHours) || 24))),
    prizePool: guaranteed,
    blindIntervalMinutes: interval,
    maxPlayers,
    payoutSplits,
    status: 'registering',
    passcodeHash: rawPass ? hashPassword(rawPass) : undefined,
    startsAt,
    createdAt: new Date().toISOString(),
    registrations: [],
    totalEntrants: 0,
    tableIds: [],
    nextTableNo: 1,
    finish: [],
  };
  mtts.unshift(mtt);
  changed();
  return { ok: true, mtt };
}

export async function registerMtt(m: Mtt, user: UserRecord, passcode?: string): Promise<{ ok: boolean; error?: string }> {
  const gate = validateUserCanPlayPoker(user);
  if (gate) return { ok: false, error: gate };
  if (m.registrations.some((r) => r.userId === user.id)) return { ok: true };
  if (m.status !== 'registering') return { ok: false, error: 'Registration is closed.' };
  if (m.registrations.length >= m.maxPlayers) return { ok: false, error: 'Tournament is full.' };
  if (m.passcodeHash) {
    const cand = String(passcode ?? '').trim();
    if (!cand || !verifyPassword(cand, m.passcodeHash)) return { ok: false, error: 'Incorrect tournament passcode.' };
  }
  const reqErr = checkTournamentRequirements(user, m);
  if (reqErr) return { ok: false, error: reqErr };
  if (m.buyIn > 0 && (user.balances.USDT || 0) + 1e-9 < m.buyIn) {
    return { ok: false, error: 'Insufficient Main Wallet USDT balance for tournament entry.' };
  }
  // Reserve the seat first so two quick clicks cannot both register.
  m.registrations.push({ userId: user.id, username: user.username, avatarUrl: user.avatarUrl });
  if (m.buyIn > 0) {
    try {
      await applyUserUsdtDelta(user, -m.buyIn, 'bet', `Poker MTT entry: ${m.name}`);
    } catch (err) {
      m.registrations = m.registrations.filter((r) => r.userId !== user.id);
      throw err;
    }
    if (m.hostEarnsFees) m.hostFeeEscrow = roundUsdt((m.hostFeeEscrow || 0) + m.buyIn);
    else m.prizePool = roundUsdt(m.prizePool + m.buyIn);
  }
  if (m.registrations.length >= m.maxPlayers) {
    changed();
    startMtt(m, 'Tournament is full: starting now!');
    return { ok: true };
  }
  changed();
  return { ok: true };
}

/** Admin seats a player in a freeroll. Skips the passcode and entry requirements, never charges anyone. */
export function addMttPlayer(m: Mtt, actor: UserRecord, username: string): { ok: boolean; error?: string } {
  if (!actor.isAdmin) return { ok: false, error: 'Only admin can add players.' };
  if (m.buyIn > 0) return { ok: false, error: 'Players can only be added to a freeroll.' };
  if (m.status !== 'registering') return { ok: false, error: 'Registration is closed.' };
  const wanted = username.trim().replace(/^@/, '').toLowerCase();
  const user = wanted ? Object.values(store.users).find((u) => u.username.toLowerCase() === wanted) : undefined;
  if (!user) return { ok: false, error: 'No player with that username.' };
  if (m.registrations.some((r) => r.userId === user.id)) return { ok: false, error: `${user.username} is already registered.` };
  if (m.registrations.length >= m.maxPlayers) return { ok: false, error: 'Tournament is full.' };
  const gate = validateUserCanPlayPoker(user);
  if (gate) return { ok: false, error: `${user.username} cannot play poker: ${gate}` };
  m.registrations.push({ userId: user.id, username: user.username, avatarUrl: user.avatarUrl });
  changed();
  if (m.registrations.length >= m.maxPlayers) startMtt(m, 'Tournament is full: starting now!');
  return { ok: true };
}

export async function unregisterMtt(m: Mtt, user: UserRecord): Promise<{ ok: boolean; error?: string }> {
  if (m.status !== 'registering') return { ok: false, error: 'Cannot unregister once the tournament has started.' };
  if (!m.registrations.some((r) => r.userId === user.id)) return { ok: false, error: 'You are not registered.' };
  m.registrations = m.registrations.filter((r) => r.userId !== user.id);
  if (m.buyIn > 0) {
    if (m.hostEarnsFees) m.hostFeeEscrow = roundUsdt(Math.max(0, (m.hostFeeEscrow || 0) - m.buyIn));
    else m.prizePool = roundUsdt(Math.max(m.guaranteedPrize, m.prizePool - m.buyIn));
    await applyUserUsdtDelta(user, m.buyIn, 'payout', `Poker MTT unregister refund: ${m.name}`);
  }
  changed();
  return { ok: true };
}

export function startMttNow(m: Mtt, actor: UserRecord): { ok: boolean; error?: string } {
  if (m.status !== 'registering') return { ok: false, error: 'Tournament already started.' };
  if (!actor.isAdmin && m.createdByUserId !== actor.id) {
    return { ok: false, error: 'Only the tournament host or admin can start early.' };
  }
  if (m.registrations.length < MTT_MIN_PLAYERS) {
    return { ok: false, error: `At least ${MTT_MIN_PLAYERS} registered players are required to start.` };
  }
  startMtt(m, `Tournament started by ${actor.username}!`);
  return { ok: true };
}

/** Host or admin cancels before the start: every entry fee and the host's guarantee are refunded. */
export async function cancelMtt(m: Mtt, actor: UserRecord): Promise<{ ok: boolean; error?: string }> {
  if (!actor.isAdmin && m.createdByUserId !== actor.id) return { ok: false, error: 'Only the host or admin can cancel.' };
  if (m.status !== 'registering') return { ok: false, error: 'Only tournaments that have not started can be cancelled.' };
  m.status = 'cancelled';
  for (const r of m.registrations) {
    const u = store.users[r.userId];
    if (u && m.buyIn > 0) await applyUserUsdtDelta(u, m.buyIn, 'payout', `Poker MTT cancelled refund: ${m.name}`);
  }
  if (m.hostFundedPrize && m.guaranteedPrize > 0) {
    const host = store.users[m.createdByUserId];
    if (host) await applyUserUsdtDelta(host, m.guaranteedPrize, 'payout', `Poker MTT prize refund: ${m.name}`);
  }
  m.registrations = [];
  changed();
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// Starting and running
// ---------------------------------------------------------------------------------------------

function newSeat(reg: Registration, seatIndex: number, stack: number): InternalPokerSeat {
  return {
    seatIndex,
    userId: reg.userId,
    username: reg.username,
    avatarUrl: reg.avatarUrl,
    stack,
    currentBet: 0,
    totalHandContribution: 0,
    folded: false,
    allIn: false,
    hasActedThisStreet: false,
    isDealer: false,
    isSmallBlind: false,
    isBigBlind: false,
    holeCards: [],
  };
}

function createChildTable(m: Mtt, regs: Registration[], now: number): InternalPokerTable {
  const b = mttBlindsForLevel(1, m.startingStack);
  const tableNo = m.nextTableNo++;
  const table: InternalPokerTable = {
    id: uid('pkr'),
    name: `${m.name} · Table ${tableNo}`,
    kind: 'tournament',
    variant: 'texas_holdem',
    isOfficial: false,
    isPromotional: false,
    shareCode: makeShareCode(),
    createdByUserId: m.createdByUserId,
    createdByUsername: m.createdByUsername,
    smallBlind: b.sb,
    bigBlind: b.bb,
    minBuyIn: 0,
    maxBuyIn: 0,
    startingStack: m.startingStack,
    tournamentBuyIn: m.buyIn,
    guaranteedPrize: m.guaranteedPrize,
    prizePool: m.prizePool,
    blindIntervalMinutes: m.blindIntervalMinutes,
    blindLevel: 1,
    maxSeats: MTT_TABLE_SIZE,
    seatedCount: regs.length,
    registeredCount: regs.length,
    isPasscodeProtected: false,
    hostFundedPrize: m.hostFundedPrize,
    payoutSplits: m.payoutSplits,
    mttId: m.id,
    mttTableNo: tableNo,
    status: 'running',
    stage: 'waiting',
    pot: 0,
    createdAt: new Date(now).toISOString(),
    seats: regs.map((r, i) => newSeat(r, i, m.startingStack)),
    communityCards: [],
    currentTurnSeat: null,
    turnDeadlineMs: null,
    minRaiseTo: b.bb * 2,
    highestBet: 0,
    handNumber: 0,
    actionLog: [`Table ${tableNo} of ${m.name} is seated. Good luck!`],
    registeredUserIds: regs.map((r) => r.userId),
    deck: [],
    dealerSeatIndex: 0,
    blindLevelStartedAtMs: now,
    pendingRunout: false,
  };
  pokerTables.unshift(table);
  m.tableIds.push(table.id);
  return table;
}

/** Pays the held entry fees to the host when the tournament starts. */
async function releaseMttHostFees(m: Mtt): Promise<void> {
  const amount = roundUsdt(m.hostFeeEscrow || 0);
  if (!m.hostEarnsFees || amount <= 0) return;
  m.hostFeeEscrow = 0;
  const host = store.users[m.createdByUserId];
  if (!host) return;
  try {
    await applyUserUsdtDelta(host, amount, 'payout', `Tournament entry fees: ${m.name}`);
  } catch (err) {
    m.hostFeeEscrow = amount;
    console.error('[poker] MTT host fee payout failed', err);
  }
  changed();
}

function startMtt(m: Mtt, note: string): void {
  const now = Date.now();
  void releaseMttHostFees(m);
  m.status = 'running';
  m.startedAtMs = now;
  m.startsAt = undefined;
  m.totalEntrants = m.registrations.length;
  const groups = planInitialSeating(m.registrations, MTT_TABLE_SIZE, rand);
  const created = groups.map((g) => createChildTable(m, g, now));
  for (const t of created) pushLog(t, note);
  persistPokerTables();
  changed();
  for (const t of created) startPokerHand(t);
}

function freeSeatIndex(t: InternalPokerTable): number {
  const taken = new Set(t.seats.map((s) => s.seatIndex));
  for (let i = 0; i < MTT_TABLE_SIZE; i++) if (!taken.has(i)) return i;
  return -1;
}

function moveSeat(from: InternalPokerTable, seat: InternalPokerSeat, dest: InternalPokerTable): boolean {
  const idx = freeSeatIndex(dest);
  if (idx === -1) return false;
  from.seats = from.seats.filter((s) => s !== seat);
  from.registeredUserIds = from.registeredUserIds.filter((id) => id !== seat.userId);
  const midHand = dest.stage !== 'waiting' && dest.stage !== 'showdown';
  dest.seats.push({
    ...seat,
    seatIndex: idx,
    currentBet: 0,
    totalHandContribution: 0,
    folded: midHand,
    allIn: false,
    hasActedThisStreet: true,
    isDealer: false,
    isSmallBlind: false,
    isBigBlind: false,
    holeCards: [],
    lastAction: `Moved from table ${from.mttTableNo}`,
  });
  dest.registeredUserIds.push(seat.userId);
  pushLog(from, `${seat.username} moved to table ${dest.mttTableNo}.`);
  pushLog(dest, `${seat.username} joined from table ${from.mttTableNo}.`);
  return true;
}

function removeChildTable(m: Mtt, t: InternalPokerTable): void {
  clearTableTimeout(t.id);
  const i = pokerTables.findIndex((x) => x.id === t.id);
  if (i !== -1) pokerTables.splice(i, 1);
  m.tableIds = m.tableIds.filter((id) => id !== t.id);
}

function resumeIfReady(t: InternalPokerTable): void {
  if (t.status === 'finished') return;
  if (aliveSeats(t).length >= 2 && (t.stage === 'waiting' || t.stage === 'showdown') && !hasScheduledPokerTimeout(t.id)) {
    scheduleNextPokerHand(t);
  }
}

function onHandComplete(table: InternalPokerTable): void {
  const m = mtts.find((x) => x.id === table.mttId);
  if (!m || m.status !== 'running') {
    persistPokerTables();
    broadcastPokerTableUpdated(table.id);
    return;
  }

  // 1. Eliminations (finishing place counts every player still alive across all tables).
  const busted = table.seats.filter((s) => s.stack <= 0);
  const aliveBefore = aliveCount(m) + busted.length;
  if (busted.length > 0) {
    const places = assignBustPlaces(
      busted.map((b) => ({ id: b.userId, contribution: b.totalHandContribution })),
      aliveBefore
    );
    for (const b of busted) {
      const place = places[b.userId];
      m.finish.push({ userId: b.userId, username: b.username, place });
      pushLog(table, `${b.username} was eliminated in #${place} place.`);
    }
    table.seats = table.seats.filter((s) => s.stack > 0);
    table.registeredUserIds = table.seats.map((s) => s.userId);
  }

  // 2. Champion?
  const remaining = aliveCount(m);
  if (remaining <= 1) {
    void finishMtt(m, table);
    return;
  }

  // 3. Balance tables (this table is between hands, so its players can be moved safely).
  const counts: Record<string, number> = {};
  for (const t of mttTables(m)) counts[t.id] = aliveSeats(t).length;
  const plan = planRebalance(counts, table.id, MTT_TABLE_SIZE);
  if (plan.moves.length > 0) {
    const movers = [...aliveSeats(table)].sort((a, b) => b.seatIndex - a.seatIndex).slice(0, plan.moves.length);
    movers.forEach((seat, i) => {
      const dest = pokerTables.find((t) => t.id === plan.moves[i]);
      if (!dest) return;
      if (moveSeat(table, seat, dest)) {
        persistPokerTables();
        broadcastPokerTableUpdated(dest.id);
        resumeIfReady(dest);
      }
    });
  }
  if (plan.breakCurrent && aliveSeats(table).length === 0) {
    removeChildTable(m, table);
  } else if (aliveSeats(table).length >= 2) {
    // keep the finished board on screen for the usual pause, then deal the next hand
    scheduleNextPokerHand(table);
  } else {
    // only one player left here: wait until another table sends players over
    table.stage = 'waiting';
    table.currentTurnSeat = null;
    table.turnDeadlineMs = null;
    table.pot = 0;
    table.communityCards = [];
  }

  persistPokerTables();
  broadcastPokerTableUpdated(table.id);
  changed();
}

async function finishMtt(m: Mtt, lastTable: InternalPokerTable): Promise<void> {
  const champSeat = mttTables(m).flatMap((t) => aliveSeats(t))[0];
  m.status = 'finished';
  if (champSeat) {
    m.finish.push({ userId: champSeat.userId, username: champSeat.username, place: 1 });
  }
  const entrants = Math.max(m.totalEntrants, m.finish.length);
  const splits = m.payoutSplits?.length ? m.payoutSplits : defaultPayoutSplits(entrants);
  const amounts = m.prizePool > 0 ? computePayouts(m.prizePool, splits, entrants) : [0];
  const payouts: PokerTournamentPayout[] = [];
  amounts.forEach((amount, idx) => {
    const place = idx + 1;
    const f = m.finish.find((x) => x.place === place);
    if (!f) return;
    payouts.push({ userId: f.userId, username: f.username, place, amount });
  });
  if (payouts.length === 0 && champSeat) {
    payouts.push({ userId: champSeat.userId, username: champSeat.username, place: 1, amount: roundUsdt(m.prizePool) });
  }
  m.payouts = payouts;
  m.winnersSummary = champSeat
    ? `Tournament Champion: ${champSeat.username} won $${(payouts[0]?.amount ?? 0).toFixed(2)} USDT!`
    : 'Tournament finished.';

  for (const t of mttTables(m)) {
    t.status = 'finished';
    t.stage = 'waiting';
    t.currentTurnSeat = null;
    t.turnDeadlineMs = null;
    t.winnersSummary = m.winnersSummary;
    t.payouts = payouts;
    clearTableTimeout(t.id);
    pushLog(t, m.winnersSummary);
  }
  persistPokerTables();
  changed();
  for (const t of mttTables(m)) broadcastPokerTableUpdated(t.id);

  for (const p of payouts) {
    const u = store.users[p.userId];
    if (u && p.amount > 0) {
      try {
        await applyUserUsdtDelta(u, p.amount, 'payout', `Poker MTT #${p.place} payout: ${m.name}`);
      } catch (err) {
        console.error('[poker-mtt] payout failed', m.id, p.userId, err);
      }
    }
  }
  // Keep the finished tables visible briefly, then drop them.
  setTimeout(() => {
    for (const t of mttTables(m)) removeChildTable(m, t);
    persistPokerTables();
    persistMtts();
  }, 10 * 60_000);
  void lastTable;
}

// ---------------------------------------------------------------------------------------------
// Scheduler
// ---------------------------------------------------------------------------------------------

let watchdogStarted = false;
export function startPokerMttWatchdog(): void {
  if (watchdogStarted) return;
  watchdogStarted = true;
  setMttHooks({
    onHandComplete,
    blindsFor(table) {
      const m = mtts.find((x) => x.id === table.mttId);
      return m && m.status === 'running' ? currentBlinds(m) : null;
    },
  });
  setInterval(() => {
    retryPokerSnapshots();
    const now = Date.now();
    for (const m of mtts) {
      if (m.status === 'registering' && m.startsAt && now >= Date.parse(m.startsAt)) {
        if (m.registrations.length >= MTT_MIN_PLAYERS) {
          startMtt(m, 'Scheduled start time reached: tournament starting!');
        } else {
          m.startsAt = new Date(now + SCHEDULE_RETRY_MS).toISOString();
          changed();
        }
      } else if (m.status === 'running') {
        // After a restart, tables waiting between hands have lost their timers.
        for (const t of mttTables(m)) resumeIfReady(t);
      }
    }
  }, 2000);
}

/**
 * Restore poker tables and tournaments from Postgres before the server starts serving.
 * First run after this feature ships: the database is empty, so whatever the local files hold is
 * uploaded instead. Throws if the database is configured but unreachable (boot is retried by Render).
 */
export async function hydratePokerState(): Promise<void> {
  const tables = await loadPokerSnapshot<InternalPokerTable[]>('tables');
  if (Array.isArray(tables)) replacePokerTables(tables);
  const saved = await loadPokerSnapshot<Mtt[]>('mtts');
  if (Array.isArray(saved)) mtts.splice(0, mtts.length, ...saved);
  markPokerStoreReady();
  savePokerSnapshot('tables', pokerTables);
  savePokerSnapshot('mtts', mtts);
  console.log(`[poker] state restored: ${pokerTables.length} tables, ${mtts.length} tournaments`);
}

// ---------------------------------------------------------------------------------------------
// House bots (see pokerBots.ts). Bots pay no entry fee and add nothing to the prize pool.
// ---------------------------------------------------------------------------------------------

const isBotEntry = (userId: string) => userId.startsWith('bot:');

export function listBotMtts() {
  return mtts.map((m) => ({
    id: m.id,
    name: m.name,
    status: m.status,
    players: m.status === 'registering' ? m.registrations.length : aliveCount(m),
    maxPlayers: m.maxPlayers,
    botIds:
      m.status === 'registering'
        ? m.registrations.filter((r) => isBotEntry(r.userId)).map((r) => r.userId)
        : mttTables(m).flatMap((t) => aliveSeats(t)).filter((s) => isBotEntry(s.userId)).map((s) => s.userId),
  }));
}

export function addMttBots(
  id: string,
  bots: Array<{ userId: string; username: string; avatarUrl?: string }>,
  chips = 0
): { ok: boolean; added?: number; error?: string } {
  const m = mtts.find((x) => x.id === id);
  if (!m) return { ok: false, error: 'Table or tournament not found.' };
  if (m.status !== 'registering') return { ok: false, error: 'Bots can only join a tournament before it starts.' };
  const joining = bots.slice(0, Math.max(0, m.maxPlayers - m.registrations.length));
  if (!joining.length) return { ok: false, error: 'Tournament is full.' };
  if (chips > 0 && !m.registrations.length) m.startingStack = chips;
  m.registrations.push(...joining.map((b) => ({ userId: b.userId, username: b.username, avatarUrl: b.avatarUrl })));
  changed();
  const botsOnly = !m.startsAt && m.registrations.every((r) => isBotEntry(r.userId));
  if (m.registrations.length >= m.maxPlayers || (botsOnly && m.registrations.length >= MTT_MIN_PLAYERS)) {
    startMtt(m, 'Tournament starting!');
  }
  return { ok: true, added: joining.length };
}

export function removeMttBots(id: string): { ok: boolean; removed?: number; error?: string } {
  const m = mtts.find((x) => x.id === id);
  if (!m) return { ok: false, error: 'Table or tournament not found.' };
  if (m.status !== 'registering') return { ok: false, error: 'Bots cannot leave a running tournament.' };
  const before = m.registrations.length;
  m.registrations = m.registrations.filter((r) => !isBotEntry(r.userId));
  if (before === m.registrations.length) return { ok: false, error: 'No bots in this tournament.' };
  changed();
  return { ok: true, removed: before - m.registrations.length };
}
