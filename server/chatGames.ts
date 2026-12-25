/**
 * Live chat games. A running game lives in memory, so a restart cancels it; entry fees of games that
 * never finished are refunded at boot. The finished result is saved on its chat message.
 */
import crypto from 'node:crypto';
import {
  CHAT_GAMES,
  MAX_LIVE_CHAT_GAMES,
  MAX_PLAYERS_PER_IP,
  drawChatGame,
  potShare,
  type ChatGameEntry,
  type ChatGamePlan,
} from './chatGamesCore.ts';
import { addWalletWagerRequirement, getUsdValue, recordTransaction, roundCrypto, saveNow, store } from './store.ts';
import { broadcastChatMessage, broadcastEvent, notifyUserWalletUpdated } from './rainEngine.ts';
import { getUnsettledChatGameFeesDb, updateChatMessageMetaDb, upsertTransactionDb, upsertUserDb } from '../src/db/repository.ts';
import type { ChatMessage, UserRecord } from './types.ts';

interface LiveGame extends ChatGamePlan {
  id: string;
  messageId: string;
  minBalanceUsd: number;
  endsAt: number;
  entries: ChatGameEntry[];
  ips: Map<string, number>;
  timer: ReturnType<typeof setTimeout>;
}

const live = new Map<string, LiveGame>();

/** Moves real money in the main wallet and writes the ledger line. Negative amounts are entry fees. */
function moveMain(userId: string, amount: number, type: 'bet' | 'payout', details: string) {
  const user = store.users[userId];
  if (!user) return;
  user.balances.USDT = roundCrypto('USDT', (user.balances.USDT || 0) + amount);
  const tx = recordTransaction(userId, type, 'USDT', amount, details, { walletType: 'main', status: 'approved' });
  void upsertUserDb(user).catch((err) => console.error('[games] user save failed:', err));
  void upsertTransactionDb(tx).catch((err) => console.error('[games] tx save failed:', err));
  notifyUserWalletUpdated(userId);
}

const refund = (userId: string, fee: number, game: ChatGamePlan['game'], id: string) =>
  moveMain(userId, fee, 'payout', `Chat game refund ${CHAT_GAMES[game].name} (${id})`);

/** A restart drops running games: give their entry fees back. Run once, after data is loaded. */
export async function refundUnfinishedChatGames(): Promise<void> {
  try {
    const fees = await getUnsettledChatGameFeesDb();
    for (const f of fees) moveMain(f.userId, f.fee, 'payout', `Chat game refund after restart (${f.gameId})`);
    if (fees.length) {
      saveNow();
      console.log(`[games] refunded ${fees.length} entry fees from unfinished games`);
    }
  } catch (err) {
    console.error('[games] refund check failed:', err);
  }
}

function view(g: LiveGame) {
  return {
    id: g.id,
    game: g.game,
    prizeUsd: g.prizeUsd,
    wagerMultiplier: g.wagerMultiplier,
    minBalanceUsd: g.minBalanceUsd,
    entryFeeUsd: g.entryFeeUsd,
    endsAt: g.endsAt,
    entries: g.entries.map((e) => ({ userId: e.userId, username: e.username, option: e.option })),
  };
}

export function listChatGames() {
  return { games: [...live.values()].map(view), now: Date.now() };
}

const push = () => broadcastEvent('games:updated', listChatGames());

function post(msg: Omit<ChatMessage, 'userId' | 'username' | 'isAdmin' | 'createdAt' | 'id'> & { id?: string }) {
  broadcastChatMessage({
    ...msg,
    id: msg.id || `msg-${crypto.randomUUID()}`,
    userId: 'rainbot',
    username: 'ADMIN Games',
    isAdmin: true,
    createdAt: Date.now(),
  });
}

export function createChatGame(plan: ChatGamePlan) {
  if (live.size >= MAX_LIVE_CHAT_GAMES) throw new Error(`Only ${MAX_LIVE_CHAT_GAMES} games can run at once.`);
  const id = `GAME-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const g: LiveGame = {
    ...plan,
    id,
    messageId: `msg-${crypto.randomUUID()}`,
    // Same balance rule as rain, so empty throwaway accounts cannot farm prizes.
    minBalanceUsd: Math.max(0, Number(store.rainConfig.minBalanceUsd) || 0),
    endsAt: Date.now() + plan.seconds * 1000,
    entries: [],
    ips: new Map(),
    timer: setTimeout(() => settle(id), plan.seconds * 1000),
  };
  live.set(id, g);
  post({
    id: g.messageId,
    type: 'chat_game',
    text: `${CHAT_GAMES[g.game].name}: ${g.entryFeeUsd ? `entry $${g.entryFeeUsd.toFixed(2)}` : 'free to play'}, $${g.prizeUsd.toFixed(2)} USDT prize${g.entryFeeUsd ? ' + the entry pot' : ''}!`,
    meta: { gameId: id, game: g.game, prizeUsd: g.prizeUsd, entryFeeUsd: g.entryFeeUsd },
  });
  push();
  return view(g);
}

export function joinChatGame(user: UserRecord, id: string, option: unknown, ip: string) {
  if (user.suspended) throw new Error('Suspended accounts cannot play.');
  if (user.isAdmin) throw new Error('Admins cannot play for prizes.');
  const g = live.get(id);
  if (!g || Date.now() >= g.endsAt) throw new Error('This game has ended.');
  if (g.entries.some((e) => e.userId === user.id)) throw new Error('You are already in this game.');
  const balance = getUsdValue(user.balances);
  // Paid games only need the fee itself; the minimum balance rule is for free prizes.
  if (!g.entryFeeUsd && !user.rainBypassRequirements && balance < g.minBalanceUsd) {
    throw new Error(`You need at least $${g.minBalanceUsd.toFixed(2)} in your wallet to play.`);
  }
  if (ip && (g.ips.get(ip) || 0) >= MAX_PLAYERS_PER_IP) throw new Error('Too many players from your network.');
  const options = CHAT_GAMES[g.game].options;
  const pick = options ? Number(option) : g.entries.length;
  if (options && !(Number.isInteger(pick) && pick >= 0 && pick < options)) throw new Error('Pick one first.');
  if (g.entryFeeUsd) {
    if ((user.balances.USDT || 0) < g.entryFeeUsd) {
      throw new Error(`You need $${g.entryFeeUsd.toFixed(2)} USDT in your main wallet to join.`);
    }
    moveMain(user.id, -g.entryFeeUsd, 'bet', `Chat game entry ${CHAT_GAMES[g.game].name} (${g.id})`);
    saveNow();
  }
  g.entries.push({ userId: user.id, username: user.username, option: pick });
  g.ips.set(ip, (g.ips.get(ip) || 0) + 1);
  push();
  return view(g);
}

function saveResult(g: LiveGame, result: Record<string, unknown>) {
  const meta = { gameId: g.id, game: g.game, prizeUsd: g.prizeUsd, entryFeeUsd: g.entryFeeUsd, result };
  const msg = store.chatMessages.find((m) => m.id === g.messageId);
  if (msg) msg.meta = meta;
  void updateChatMessageMetaDb(g.messageId, meta).catch((err) => console.error('[games] result save failed:', err));
  // Screens update the card from this; the message itself is not sent again.
  broadcastEvent('games:result', { messageId: g.messageId, meta });
}

export function cancelChatGame(id: string): boolean {
  const g = live.get(id);
  if (!g) return false;
  clearTimeout(g.timer);
  live.delete(id);
  if (g.entryFeeUsd) {
    for (const e of g.entries) refund(e.userId, g.entryFeeUsd, g.game, g.id);
    saveNow();
  }
  saveResult(g, { cancelled: true, winners: [], players: [] });
  push();
  return true;
}

function settle(id: string) {
  const g = live.get(id);
  if (!g) return;
  // Removed first: a game can only ever pay once.
  live.delete(id);
  const eligible = g.entries.filter((e) => store.users[e.userId] && !store.users[e.userId].suspended);
  const draw = drawChatGame(g.game, eligible, g.prizeUsd, (n) => crypto.randomInt(n));
  const walletType: 'main' | 'bonus' = g.wagerMultiplier > 0 ? 'bonus' : 'main';
  const share = roundCrypto('USDT', draw.shareUsd);
  const fromPot = roundCrypto('USDT', potShare(g.entryFeeUsd, eligible.length, draw.winners.length));
  if (g.entryFeeUsd) {
    // Anyone who may no longer play gets their fee back.
    for (const e of g.entries) if (!eligible.includes(e)) refund(e.userId, g.entryFeeUsd, g.game, g.id);
  }

  for (const w of draw.winners) {
    const user = store.users[w.userId];
    if (walletType === 'bonus') {
      user.bonusBalanceUsdt = roundCrypto('USDT', (user.bonusBalanceUsdt || 0) + share);
      addWalletWagerRequirement(user, 'bonus', share * g.wagerMultiplier);
    } else {
      user.balances.USDT = roundCrypto('USDT', (user.balances.USDT || 0) + share);
    }
    const tx = recordTransaction(user.id, 'airdrop', 'USDT', share, `Chat game ${CHAT_GAMES[g.game].name} (${g.id})`, {
      walletType,
      status: 'approved',
    });
    void upsertUserDb(user).catch((err) => console.error('[games] user save failed:', err));
    void upsertTransactionDb(tx).catch((err) => console.error('[games] tx save failed:', err));
    notifyUserWalletUpdated(user.id);
    // Entry money is players' own money: it goes back to the main wallet with no wager.
    if (fromPot) moveMain(w.userId, fromPot, 'payout', `Chat game pot ${CHAT_GAMES[g.game].name} (${g.id})`);
  }
  const total = roundCrypto('USDT', share + fromPot);

  saveResult(g, {
    winningOption: draw.winningOption,
    shareUsd: total,
    walletType,
    winners: draw.winners.map((w) => w.username),
    players: eligible.map((e) => ({ username: e.username, option: e.option })),
  });
  const names = draw.winners.map((w) => w.username);
  post({
    type: 'system',
    text: names.length
      ? `${CHAT_GAMES[g.game].name}: ${names.slice(0, 5).join(', ')}${names.length > 5 ? ` and ${names.length - 5} more` : ''} won $${total.toFixed(total < 0.01 ? 4 : 2)}${names.length > 1 ? ' each' : ''}!`
      : `${CHAT_GAMES[g.game].name} ended with no players.`,
    meta: { gameId: g.id },
  });
  saveNow();
  push();
}
