/**
 * Live chat games. A running game lives in memory (players stake nothing, so a restart
 * only cancels it); the finished result is saved on its chat message.
 */
import crypto from 'node:crypto';
import {
  CHAT_GAMES,
  MAX_LIVE_CHAT_GAMES,
  MAX_PLAYERS_PER_IP,
  drawChatGame,
  type ChatGameEntry,
  type ChatGamePlan,
} from './chatGamesCore.ts';
import { addWalletWagerRequirement, getUsdValue, recordTransaction, roundCrypto, saveNow, store } from './store.ts';
import { broadcastChatMessage, broadcastEvent, notifyUserWalletUpdated } from './rainEngine.ts';
import { updateChatMessageMetaDb, upsertTransactionDb, upsertUserDb } from '../src/db/repository.ts';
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

function view(g: LiveGame) {
  return {
    id: g.id,
    game: g.game,
    prizeUsd: g.prizeUsd,
    wagerMultiplier: g.wagerMultiplier,
    minBalanceUsd: g.minBalanceUsd,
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
    text: `${CHAT_GAMES[g.game].name}: free to play, $${g.prizeUsd.toFixed(2)} USDT prize!`,
    meta: { gameId: id, game: g.game, prizeUsd: g.prizeUsd },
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
  if (!user.rainBypassRequirements && balance < g.minBalanceUsd) {
    throw new Error(`You need at least $${g.minBalanceUsd.toFixed(2)} in your wallet to play.`);
  }
  if (ip && (g.ips.get(ip) || 0) >= MAX_PLAYERS_PER_IP) throw new Error('Too many players from your network.');
  const options = CHAT_GAMES[g.game].options;
  const pick = options ? Number(option) : g.entries.length;
  if (options && !(Number.isInteger(pick) && pick >= 0 && pick < options)) throw new Error('Pick one first.');
  g.entries.push({ userId: user.id, username: user.username, option: pick });
  g.ips.set(ip, (g.ips.get(ip) || 0) + 1);
  push();
  return view(g);
}

function saveResult(g: LiveGame, result: Record<string, unknown>) {
  const meta = { gameId: g.id, game: g.game, prizeUsd: g.prizeUsd, result };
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
  }

  saveResult(g, {
    winningOption: draw.winningOption,
    shareUsd: share,
    walletType,
    winners: draw.winners.map((w) => w.username),
    players: eligible.map((e) => ({ username: e.username, option: e.option })),
  });
  const names = draw.winners.map((w) => w.username);
  post({
    type: 'system',
    text: names.length
      ? `${CHAT_GAMES[g.game].name}: ${names.slice(0, 5).join(', ')}${names.length > 5 ? ` and ${names.length - 5} more` : ''} won $${share.toFixed(share < 0.01 ? 4 : 2)}${names.length > 1 ? ' each' : ''}!`
      : `${CHAT_GAMES[g.game].name} ended with no players.`,
    meta: { gameId: g.id },
  });
  saveNow();
  push();
}
