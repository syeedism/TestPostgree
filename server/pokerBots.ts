// House poker bots: the roster, seating them at cash tables and tournaments, and playing their turns.
// Bot seats have no user account, so the engine never moves wallet money for them. Cash-table bot
// chips are the house's money and are tracked in `ledger`.
import type { Request, RequestHandler, Response, Router } from 'express';
import {
  broadcastPokerLobby,
  broadcastPokerTableUpdated,
  performPokerAction,
  persistPokerTables,
  pokerTables,
  pushLog,
  releaseHostFees,
  roundUsdt,
  startPokerHand,
  type InternalPokerSeat,
  type InternalPokerTable,
} from './pokerEngine.ts';
import { addMttBots, listBotMtts, removeMttBots } from './pokerMtt.ts';
import { loadPokerSnapshot, savePokerSnapshot } from './pokerStore.ts';
import { decideBotAction, type BotStyle } from './pokerBotBrain.ts';

export interface PokerBot {
  id: string;
  username: string;
  avatarUrl: string;
  style: BotStyle;
  styleName: string;
  /** Cash this bot sits down with; 0 means the table's usual amount. */
  chips: number;
  /** Created by the admin, so it can also be deleted. */
  custom?: boolean;
}

const STYLES: Array<[string, BotStyle]> = [
  ['Tight-aggressive pro', { tight: 1.2, aggression: 0.75, bluff: 0.08 }],
  ['Loose-aggressive', { tight: -0.8, aggression: 0.8, bluff: 0.18 }],
  ['Solid grinder', { tight: 0.6, aggression: 0.5, bluff: 0.05 }],
  ['Tricky shark', { tight: 0, aggression: 0.65, bluff: 0.14 }],
];

const NAMES = [
  'RiverRafi', 'LuckyMira', 'AceHunterX', 'NightOwlNabil', 'SilkySanjay', 'QueenOfOuts',
  'ColdDeckCarlos', 'TanvirTilt', 'BluffingBella', 'IronChipImran', 'LunaShoves', 'MidnightMarco',
  'PocketPriya', 'StackedSam', 'ZaraAllIn', 'FelixTheFox', 'DesertKhan', 'VelvetVik',
  'NutsNadia', 'TurboTasnim', 'SlowRollSofi', 'GrinderGabe', 'ChaiAndChips', 'FourBetFarhan',
  'KingsideKira', 'ShadowShuvo', 'ReraiseRita', 'DonkBetDiego', 'MoonlitMaya', 'OldSchoolOmar',
];

const SKIN = ['#f6d3b3', '#e8b88f', '#c98e63', '#a66a43', '#7d4a2d'];
const HAIR = ['#1f1a17', '#4a2f1d', '#8a5a2b', '#c9a227', '#7a1f1f', '#3b4a8c', '#9aa0a6'];
const BACK = ['#0f766e', '#1d4ed8', '#7c3aed', '#be123c', '#b45309', '#15803d', '#0e7490', '#4338ca'];

/** A drawn cartoon face, mixed from the bot's number so it stays the same after restarts. */
function avatarFor(i: number): string {
  const pick = <T,>(list: T[], salt: number) => list[((i + 1) * salt + (i >> 2)) % list.length];
  const hair = pick(HAIR, 3);
  const style = pick(
    [
      `<path d=\"M16 30q2-20 16-19t16 19q-8-10-16-9t-16 9z\" fill=\"${hair}\"/>`,
      `<path d=\"M14 44q-4-34 18-34t18 34l-6-3q2-20-12-20t-12 20z\" fill=\"${hair}\"/>`,
      `<circle cx=\"32\" cy=\"14\" r=\"8\" fill=\"${hair}\"/><path d=\"M17 29q3-15 15-15t15 15q-15-8-30 0z\" fill=\"${hair}\"/>`,
      `<path d=\"M15 27q17-22 34 0z\" fill=\"${hair}\"/><rect x=\"13\" y=\"25\" width=\"38\" height=\"4\" rx=\"2\" fill=\"${hair}\"/>`,
    ],
    5
  );
  const extra = pick(
    [
      '',
      '<g fill=\"none\" stroke=\"#111\" stroke-width=\"1.5\"><circle cx=\"26\" cy=\"32\" r=\"4\"/><circle cx=\"38\" cy=\"32\" r=\"4\"/><path d=\"M30 32h4\"/></g>',
      '<g fill=\"#111\"><rect x=\"21\" y=\"29\" width=\"10\" height=\"6\" rx=\"2\"/><rect x=\"33\" y=\"29\" width=\"10\" height=\"6\" rx=\"2\"/><rect x=\"30\" y=\"31\" width=\"4\" height=\"1.5\"/></g>',
      `<path d=\"M24 41q8 12 16 0-8 4-16 0z\" fill=\"${hair}\"/>`,
    ],
    7
  );
  const svg =
    `<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 64 64\"><rect width=\"64\" height=\"64\" fill=\"${pick(BACK, 5)}\"/>` +
    `<path d=\"M10 64q4-18 22-18t22 18z\" fill=\"${pick(BACK, 3)}\" stroke=\"#fff\" stroke-opacity=\".35\"/>` +
    `<circle cx=\"32\" cy=\"32\" r=\"16\" fill=\"${pick(SKIN, 3)}\"/>${style}` +
    `<g fill=\"#222\"><circle cx=\"26\" cy=\"32\" r=\"1.8\"/><circle cx=\"38\" cy=\"32\" r=\"1.8\"/></g>` +
    `<path d=\"M27 40q5 ${2 + (i % 4)} 10 0\" fill=\"none\" stroke=\"#5a2a20\" stroke-width=\"1.6\" stroke-linecap=\"round\"/>${extra}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const POKER_BOTS: PokerBot[] = NAMES.map((name, i) => ({
  id: `bot:${String(i + 1).padStart(2, '0')}`,
  username: name,
  avatarUrl: avatarFor(i),
  styleName: STYLES[i % STYLES.length][0],
  style: STYLES[i % STYLES.length][1],
  chips: 0,
}));

// ---- roster edits -----------------------------------------------------------------------------

interface Roster {
  edits: Record<string, { username: string; chips: number }>;
  created: Array<{ id: string; username: string; chips: number; styleName: string }>;
}
const roster: Roster = { edits: {}, created: [] };
const saveRoster = () => savePokerSnapshot('bot-roster', roster);

function createdBot(c: Roster['created'][number]): PokerBot {
  const style = STYLES.find((s) => s[0] === c.styleName) ?? STYLES[0];
  return {
    id: c.id,
    username: c.username,
    avatarUrl: avatarFor(Number(c.id.slice(4)) - 1),
    styleName: style[0],
    style: style[1],
    chips: c.chips,
    custom: true,
  };
}

function loadRoster(saved: Roster): void {
  Object.assign(roster.edits, saved.edits || {});
  for (const c of saved.created || []) {
    if (botById.has(c.id)) continue;
    roster.created.push(c);
    const bot = createdBot(c);
    POKER_BOTS.push(bot);
    botById.set(bot.id, bot);
  }
  for (const [id, edit] of Object.entries(roster.edits)) {
    const bot = botById.get(id);
    if (bot) Object.assign(bot, edit);
  }
}

/** Normalises a bot name the admin types. */
function botName(typed: string, ownId?: string): { username?: string; error?: string } {
  // Drop a mark or a trailing "bot" that came with the input.
  const name = String(typed || '').replace(/^\s*🤖/u, '').replace(/(\s|_|-)*bot\s*$/i, '').trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9 _.-]{1,15}$/.test(name)) {
    return { error: 'Use 2 to 16 letters, numbers, spaces, dots, dashes or underscores.' };
  }
  const username = name;
  if (POKER_BOTS.some((b) => b.id !== ownId && b.username.toLowerCase() === username.toLowerCase())) {
    return { error: 'Another bot already has this name.' };
  }
  return { username };
}

const cashAmount = (value: unknown) => Math.min(1_000_000, Math.max(0, Math.round((Number(value) || 0) * 100) / 100));

export function updateBot(id: string, input: { username?: string; chips?: number }): Result {
  const bot = botById.get(id);
  if (!bot) return { ok: false, error: 'Bot not found.' };
  const named = botName(input.username ?? bot.username, id);
  if (!named.username) return { ok: false, error: named.error };
  bot.username = named.username;
  bot.chips = input.chips === undefined ? bot.chips : cashAmount(input.chips);
  const own = roster.created.find((c) => c.id === id);
  if (own) Object.assign(own, { username: bot.username, chips: bot.chips });
  else roster.edits[id] = { username: bot.username, chips: bot.chips };
  saveRoster();
  return { ok: true };
}

export function createBot(input: { username?: string; chips?: number; styleName?: string }): Result {
  if (POKER_BOTS.length >= 200) return { ok: false, error: 'The bot limit is 200.' };
  const named = botName(input.username ?? '');
  if (!named.username) return { ok: false, error: named.error };
  const next = 1 + Math.max(...POKER_BOTS.map((b) => Number(b.id.slice(4))));
  const entry = {
    id: `bot:${String(next).padStart(2, '0')}`,
    username: named.username,
    chips: cashAmount(input.chips),
    styleName: String(input.styleName || STYLES[0][0]),
  };
  roster.created.push(entry);
  const bot = createdBot(entry);
  POKER_BOTS.push(bot);
  botById.set(bot.id, bot);
  saveRoster();
  return { ok: true };
}

export function deleteBot(id: string): Result {
  const bot = botById.get(id);
  if (!bot?.custom) return { ok: false, error: 'Only bots you created can be deleted.' };
  if (busyBotIds().has(id)) return { ok: false, error: 'Remove this bot from its table first.' };
  roster.created = roster.created.filter((c) => c.id !== id);
  POKER_BOTS.splice(POKER_BOTS.indexOf(bot), 1);
  botById.delete(id);
  saveRoster();
  return { ok: true };
}

export const isBotId = (userId: string) => userId.startsWith('bot:');
const botById = new Map(POKER_BOTS.map((b) => [b.id, b]));

interface Ledger {
  boughtIn: number;
  returned: number;
  /** Last seen chips of each bot at a cash table, keyed `tableId|botId`. */
  onTable: Record<string, number>;
}
const ledger: Ledger = { boughtIn: 0, returned: 0, onTable: {} };
const saveLedger = () => savePokerSnapshot('bot-ledger', ledger);

function busyBotIds(): Set<string> {
  const busy = new Set<string>();
  for (const t of pokerTables) {
    if (t.status === 'finished') continue;
    for (const s of t.seats) if (isBotId(s.userId) && !s.eliminated) busy.add(s.userId);
  }
  for (const m of listBotMtts()) if (m.status === 'registering') for (const id of m.botIds) busy.add(id);
  return busy;
}

function freeBots(count: number): PokerBot[] {
  const busy = busyBotIds();
  return POKER_BOTS.filter((b) => !busy.has(b.id)).slice(0, count);
}

function botSeat(bot: PokerBot, seatIndex: number, stack: number, waiting: boolean): InternalPokerSeat {
  return {
    seatIndex,
    userId: bot.id,
    username: bot.username,
    avatarUrl: bot.avatarUrl,
    stack,
    currentBet: 0,
    totalHandContribution: 0,
    folded: waiting,
    allIn: false,
    hasActedThisStreet: waiting,
    isDealer: false,
    isSmallBlind: false,
    isBigBlind: false,
    holeCards: [],
    lastAction: waiting ? 'Sitting next hand' : undefined,
  };
}

type Result = { ok: boolean; added?: number; removed?: number; error?: string };

/** `chips` is the stack each bot gets; leave it out for the table's usual amount. */
export function assignBots(targetId: string, count: number, chips?: number): Result {
  const custom = roundUsdt(Math.max(0, Number(chips) || 0));
  const wanted = Math.floor(Number(count) || 0);
  if (wanted < 1) return { ok: false, error: 'Choose how many bots to add.' };

  const table = pokerTables.find((t) => t.id === targetId);
  if (!table) {
    const bots = freeBots(wanted);
    if (!bots.length) return { ok: false, error: 'Every bot is already playing.' };
    return addMttBots(targetId, bots.map((b) => ({ userId: b.id, username: b.username, avatarUrl: b.avatarUrl })), custom);
  }

  if (table.mttId) return { ok: false, error: 'Add bots to the tournament itself, before it starts.' };
  if (table.kind === 'tournament' && table.status !== 'open') {
    return { ok: false, error: 'Bots can only join a tournament before it starts.' };
  }
  const taken = new Set(table.seats.map((s) => s.seatIndex));
  const open: number[] = [];
  for (let i = 0; i < table.maxSeats; i++) if (!taken.has(i)) open.push(i);
  const bots = freeBots(Math.min(wanted, open.length));
  if (!open.length) return { ok: false, error: 'This table is full.' };
  if (!bots.length) return { ok: false, error: 'Every bot is already playing.' };

  const cash = table.kind === 'cash';
  const midHand = cash && table.stage !== 'waiting' && table.stage !== 'showdown';
  // A chosen amount is free on a bots-only table. With players seated, cash bots keep to the table's
  // buy-in limits and tournament bots start with the same stack as everyone else.
  const humans = table.seats.some((s) => !isBotId(s.userId));
  const usual = Math.min(table.maxBuyIn, Math.max(table.minBuyIn, table.bigBlind * 100));
  const buyIn = roundUsdt(
    !custom ? usual : humans ? Math.min(table.maxBuyIn, Math.max(table.minBuyIn, custom)) : custom
  );
  if (!cash && custom && !table.seats.length) table.startingStack = custom;
  bots.forEach((bot, i) => {
    // An amount typed for this table wins over the bot's own saved amount.
    const own = custom || !bot.chips ? buyIn : humans ? Math.min(table.maxBuyIn, Math.max(table.minBuyIn, bot.chips)) : bot.chips;
    table.seats.push(botSeat(bot, open[i], cash ? own : table.startingStack, midHand));
    if (!table.registeredUserIds.includes(bot.id)) table.registeredUserIds.push(bot.id);
    if (cash) {
      ledger.boughtIn = roundUsdt(ledger.boughtIn + own);
      ledger.onTable[`${table.id}|${bot.id}`] = own;
    }
    pushLog(table, `${bot.username} (house bot) joined.`);
  });
  if (cash) saveLedger();

  // A tournament starts when full, or at once if only bots are in it and no start time is set.
  const botsOnly = !humans && !table.startsAt && table.seats.length >= 2;
  const full = !cash && (table.registeredUserIds.length >= table.maxSeats || botsOnly);
  if (full) {
    table.status = 'running';
    table.blindLevelStartedAtMs = Date.now();
    table.startsAt = undefined;
    pushLog(table, 'Tournament starting!');
    void releaseHostFees(table);
  }
  if (full || (cash && table.stage === 'waiting' && table.seats.filter((s) => s.stack > 0).length >= 2)) {
    startPokerHand(table);
  } else {
    persistPokerTables();
    broadcastPokerTableUpdated(table.id);
    broadcastPokerLobby();
  }
  return { ok: true, added: bots.length };
}

/** Takes every bot off a cash table, or out of a tournament that has not started. */
export function removeBots(targetId: string): Result {
  const table = pokerTables.find((t) => t.id === targetId);
  if (!table) return removeMttBots(targetId);
  if (table.mttId || (table.kind === 'tournament' && table.status !== 'open')) {
    return { ok: false, error: 'Bots cannot leave a running tournament.' };
  }
  const seats = table.seats.filter((s) => isBotId(s.userId));
  if (!seats.length) return { ok: false, error: 'No bots at this table.' };
  if (table.kind === 'cash' && table.stage !== 'waiting' && table.stage !== 'showdown') {
    // Leaving mid-hand would take chips already in the pot out of play, so wait for the hand to end.
    for (const s of seats) leaving.add(`${table.id}|${s.userId}`);
    return { ok: true, removed: seats.length };
  }
  dropSeats(table, seats);
  return { ok: true, removed: seats.length };
}

const leaving = new Set<string>();

function dropSeats(table: InternalPokerTable, seats: InternalPokerSeat[]): void {
  const ids = new Set(seats.map((s) => s.userId));
  for (const s of seats) {
    const key = `${table.id}|${s.userId}`;
    leaving.delete(key);
    if (table.kind === 'cash') {
      ledger.returned = roundUsdt(ledger.returned + s.stack);
      delete ledger.onTable[key];
    }
    pushLog(table, `${s.username} left the table.`);
  }
  table.seats = table.seats.filter((s) => !ids.has(s.userId));
  table.registeredUserIds = table.registeredUserIds.filter((id) => !ids.has(id));
  if (table.kind === 'cash') saveLedger();
  persistPokerTables();
  broadcastPokerTableUpdated(table.id);
  broadcastPokerLobby();
}

/** Keeps the house ledger in step with stacks, including busted bots and deleted tables. */
function syncLedger(): void {
  let changed = false;
  for (const [key, last] of Object.entries(ledger.onTable)) {
    const [tableId, botId] = key.split('|');
    const table = pokerTables.find((t) => t.id === tableId);
    const seat = table?.seats.find((s) => s.userId === botId);
    if (seat) {
      // Chips already bet in the current hand are still in play.
      const betting = table!.stage !== 'showdown' && table!.stage !== 'waiting';
      const chips = roundUsdt(seat.stack + (betting ? seat.totalHandContribution : 0));
      if (chips !== last) {
        ledger.onTable[key] = chips;
        changed = true;
      }
    } else {
      // Table deleted: the chips come back to the house. Seat gone from a live table: busted.
      if (!table) ledger.returned = roundUsdt(ledger.returned + last);
      delete ledger.onTable[key];
      leaving.delete(key);
      changed = true;
    }
  }
  if (changed) saveLedger();
}

const thinking = new Map<string, { key: string; at: number }>();

export function runBotTurns(now = Date.now()): void {
  for (const table of pokerTables) {
    const gone = table.seats.filter((s) => leaving.has(`${table.id}|${s.userId}`));
    if (gone.length && (table.stage === 'waiting' || table.stage === 'showdown')) dropSeats(table, gone);

    if (table.status !== 'running' || table.stage === 'waiting' || table.stage === 'showdown') continue;
    if (table.pendingRunout || table.currentTurnSeat === null) continue;
    const seat = table.seats.find((s) => s.seatIndex === table.currentTurnSeat);
    const bot = seat && botById.get(seat.userId);
    if (!seat || !bot) continue;

    const key = `${table.handNumber}:${table.stage}:${seat.seatIndex}:${table.highestBet}`;
    const pending = thinking.get(table.id);
    if (pending?.key !== key) {
      thinking.set(table.id, { key, at: now + 900 + Math.random() * 2600 });
      continue;
    }
    if (now < pending.at) continue;
    thinking.delete(table.id);
    playTurn(table, seat, bot);
  }
  syncLedger();
}

function playTurn(table: InternalPokerTable, seat: InternalPokerSeat, bot: PokerBot): void {
  const live = table.seats.filter((s) => !s.eliminated && (!s.folded || s.isDealer));
  const order = [...live].sort(
    (a, b) =>
      ((a.seatIndex - table.dealerSeatIndex - 1 + 100) % 100) - ((b.seatIndex - table.dealerSeatIndex - 1 + 100) % 100)
  );
  const decision = decideBotAction(
    {
      hole: seat.holeCards,
      board: table.communityCards,
      pot: table.pot,
      stack: seat.stack,
      currentBet: seat.currentBet,
      highestBet: table.highestBet,
      minRaiseTo: table.minRaiseTo,
      bigBlind: table.bigBlind,
      opponents: table.seats.filter((s) => s !== seat && !s.eliminated && !s.folded).length,
      position: order.length > 1 ? Math.max(0, order.indexOf(seat)) / (order.length - 1) : 1,
      allInOrFold: table.variant === 'all_in_fold',
    },
    bot.style
  );
  const result = performPokerAction(table.id, bot.id, decision.action, decision.raiseTo);
  if (!result.ok) {
    const canCheck = table.variant !== 'all_in_fold' && seat.currentBet >= table.highestBet;
    performPokerAction(table.id, bot.id, canCheck ? 'check' : 'fold');
  }
}

export function botAdminOverview() {
  const tables = pokerTables
    .filter((t) => !t.mttId && t.status !== 'finished')
    .map((t) => ({
      id: t.id,
      name: t.name,
      kind: t.kind as 'cash' | 'tournament' | 'mtt',
      status: t.status as string,
      players: t.seats.filter((s) => !s.eliminated).length,
      maxPlayers: t.maxSeats,
      bots: t.seats.filter((s) => isBotId(s.userId) && !s.eliminated).length,
    }));
  const mtts = listBotMtts()
    .filter((m) => m.status === 'registering' || m.status === 'running')
    .map((m) => ({
      id: m.id,
      name: m.name,
      kind: 'mtt' as const,
      status: m.status as string,
      players: m.players,
      maxPlayers: m.maxPlayers,
      bots: m.botIds.length,
    }));
  const inPlay = Object.values(ledger.onTable).reduce((a, b) => a + b, 0);
  return {
    totalBots: POKER_BOTS.length,
    bots: POKER_BOTS.map((b) => ({
      id: b.id,
      username: b.username,
      avatarUrl: b.avatarUrl,
      chips: b.chips,
      styleName: b.styleName,
      custom: Boolean(b.custom),
      playing: busyBotIds().has(b.id),
    })),
    styles: STYLES.map((s) => s[0]),
    freeBots: POKER_BOTS.length - busyBotIds().size,
    houseCashResult: roundUsdt(ledger.returned + inPlay - ledger.boughtIn),
    tables: [...tables, ...mtts],
  };
}

let started = false;
export function startPokerBots(): void {
  if (started) return;
  started = true;
  let loaded = false;
  const timer = setInterval(() => {
    if (!loaded) {
      loaded = true;
      void loadPokerSnapshot<Ledger>('bot-ledger')
        .then((saved) => {
          if (!saved) return;
          ledger.boughtIn = roundUsdt(ledger.boughtIn + (saved.boughtIn || 0));
          ledger.returned = roundUsdt(ledger.returned + (saved.returned || 0));
          Object.assign(ledger.onTable, saved.onTable || {});
        })
        .catch(() => {
          loaded = false;
        });
      loadPokerSnapshot<Roster>('bot-roster')
        .then((saved) => {
          if (saved) loadRoster(saved);
        })
        .catch(() => {
          /* the roster keeps its built-in names */
        });
    }
    runBotTurns();
  }, 700);
  timer.unref?.();
  console.log('[poker] house bots started');
}

export function registerPokerBotRoutes(router: Router, requireAdmin: RequestHandler): void {
  const handle = (fn: (req: Request) => unknown) => async (req: Request, res: Response) => {
    try {
      res.json(await fn(req));
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Bot action failed.' });
    }
  };

  router.get('/poker/admin/bots', requireAdmin, handle(() => botAdminOverview()));

  router.post(
    '/poker/admin/bots/assign',
    requireAdmin,
    handle((req) => {
      const { targetId, count, chips } = req.body as { targetId?: string; count?: number; chips?: number };
      const result = assignBots(String(targetId || ''), Number(count), chips);
      if (!result.ok) throw new Error(result.error || 'Could not add bots.');
      return { ...botAdminOverview(), added: result.added };
    })
  );

  router.post(
    '/poker/admin/bots/remove',
    requireAdmin,
    handle((req) => {
      const { targetId } = req.body as { targetId?: string };
      const result = removeBots(String(targetId || ''));
      if (!result.ok) throw new Error(result.error || 'Could not remove bots.');
      return { ...botAdminOverview(), removed: result.removed };
    })
  );

  router.post(
    '/poker/admin/bots/:id',
    requireAdmin,
    handle((req) => {
      const result = updateBot(String(req.params.id), req.body as { username?: string; chips?: number });
      if (!result.ok) throw new Error(result.error || 'Could not update the bot.');
      return botAdminOverview();
    })
  );

  router.post(
    '/poker/admin/bots/create',
    requireAdmin,
    handle((req) => {
      const result = createBot(req.body as { username?: string; chips?: number; styleName?: string });
      if (!result.ok) throw new Error(result.error || 'Could not create the bot.');
      return botAdminOverview();
    })
  );

  router.delete('/poker/admin/bots/:id', requireAdmin, handle((req) => {
    const result = deleteBot(String(req.params.id));
    if (!result.ok) throw new Error(result.error || 'Could not delete the bot.');
    return botAdminOverview();
  }));
}
