/** Fixed "zyp ..." commands any player can use. No AI: player text never reaches the assistant. */
export type PublicChatCommand = 'lb' | 'race' | 'rain' | 'games' | 'duels' | 'help';
/** Answered only to the player who asks, never in public chat. */
export type PersonalChatCommand = 'balance' | 'kyc' | 'wager' | 'vip';
export type ChatCommand = PublicChatCommand | PersonalChatCommand;

const WORDS: Record<string, ChatCommand> = {
  lb: 'lb', leaderboard: 'lb',
  race: 'race',
  rain: 'rain',
  games: 'games', game: 'games',
  duels: 'duels', duel: 'duels', pvp: 'duels',
  help: 'help', commands: 'help',
  balance: 'balance', bal: 'balance',
  kyc: 'kyc',
  wager: 'wager', wagered: 'wager',
  vip: 'vip', level: 'vip',
};

const PERSONAL = new Set<ChatCommand>(['balance', 'kyc', 'wager', 'vip']);
export const isPersonalCommand = (c: ChatCommand): c is PersonalChatCommand => PERSONAL.has(c);

/** Only a whole message like "zyp lb" or "@zyp rain?" counts. */
export function parseChatCommand(text: string): ChatCommand | null {
  const m = /^@?zyp[\s,:]+([a-z]+)[\s?!.]*$/i.exec(text.trim());
  return (m && WORDS[m[1].toLowerCase()]) || null;
}

export interface ChatCounterRow {
  username: string;
  count: number;
}

/** Top chatters from real players' messages: no bots, staff or commands. */
export function topChatters(
  messages: { userId: string; username: string; type: string; text: string; isAdmin?: boolean; createdAt: number }[],
  since: number
): ChatCounterRow[] {
  const rows = new Map<string, ChatCounterRow>();
  for (const m of messages) {
    if (m.createdAt < since || m.type !== 'user' || m.isAdmin || !m.userId.startsWith('usr_')) continue;
    if (parseChatCommand(m.text)) continue;
    const row = rows.get(m.userId) || { username: m.username, count: 0 };
    row.count += 1;
    rows.set(m.userId, row);
  }
  return [...rows.values()].sort((a, b) => b.count - a.count).slice(0, 5);
}

export interface ChatCommandData {
  now: number;
  /** Top chatters of the last 24 hours. */
  chatters: ChatCounterRow[];
  race: { title: string; endsAt: number; top: { username: string; wagerUsd: number }[] } | null;
  /** The most recent finished race, shown when none is running. */
  lastRace?: { title: string; top: { username: string; wagerUsd: number }[] } | null;
  rainOn: boolean;
  nextRainAt: number;
  games: string[];
  /** Open player duels, already written as short lines. */
  duels?: string[];
}

const mins = (ms: number) => Math.max(1, Math.ceil(ms / 60_000));

export function chatCommandReply(cmd: PublicChatCommand, d: ChatCommandData): string {
  if (cmd === 'help') {
    return 'Commands: zyp lb (top chatters, 24h), zyp race (wager race), zyp rain (next rain), zyp games (open games), zyp duels (open duels). Only you see: zyp balance, zyp wager, zyp vip, zyp kyc. Or just ask: zyp tell me a joke.';
  }
  if (cmd === 'duels') {
    const list = d.duels || [];
    return list.length ? `⚔️ Open duels: ${list.join(' | ')}. Accept one in the chat!` : 'No open duels. Start one from the chat menu.';
  }
  if (cmd === 'rain') {
    if (!d.rainOn) return 'No rain is scheduled right now.';
    return d.nextRainAt > d.now ? `🌧 Next rain in about ${mins(d.nextRainAt - d.now)} min.` : '🌧 Rain is due now.';
  }
  if (cmd === 'games') {
    return d.games.length ? `🎮 Open now: ${d.games.join(', ')}. Join in the chat!` : 'No chat game is open right now.';
  }
  const list = (rows: { username: string; wagerUsd: number }[]) =>
    rows.slice(0, 5).map((e, i) => `${i + 1}. ${e.username} $${e.wagerUsd.toFixed(2)}`);
  if (cmd === 'lb') {
    const top = d.chatters.map((r, i) => `${i + 1}. ${r.username} (${r.count})`);
    return top.length ? `💬 Top chatters, last 24h: ${top.join(' | ')}` : 'No chat messages in the last 24 hours.';
  }
  if (!d.race) {
    const last = d.lastRace && list(d.lastRace.top);
    return last?.length
      ? `No wager race is running. Last race (${d.lastRace!.title}): ${last.join(' | ')}`
      : 'No wager race is running right now.';
  }
  const top = list(d.race.top);
  return `🏁 ${d.race.title} (${mins(d.race.endsAt - d.now)} min left): ${top.join(' | ') || 'no wagers yet'}`;
}

export interface PersonalCommandData {
  mainUsd: number;
  bonusUsd: number;
  rainUsd: number;
  kycStatus: 'unverified' | 'pending' | 'verified' | 'rejected';
  wagerCompletedUsd: number;
  bonusWagerRemainingUsd: number;
  vipTier: string | null;
  nextVipTier: string | null;
  usdToNextVip: number;
}

const usd = (n: number) => `$${(Number.isFinite(n) ? n : 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Replies that show a player's own account. Sent only to that player. */
export function personalCommandReply(cmd: PersonalChatCommand, d: PersonalCommandData): string {
  if (cmd === 'balance') return `Your balance: Main ${usd(d.mainUsd)}, Bonus ${usd(d.bonusUsd)}, Rain ${usd(d.rainUsd)}. Only you can see this.`;
  if (cmd === 'kyc') {
    const s = {
      unverified: 'not verified yet. You can verify in your Profile.',
      pending: 'under review.',
      verified: 'verified.',
      rejected: 'rejected. You can send new documents in your Profile.',
    }[d.kycStatus];
    return `Your KYC is ${s} Only you can see this.`;
  }
  if (cmd === 'wager') {
    const bonus = d.bonusWagerRemainingUsd > 0 ? ` ${usd(d.bonusWagerRemainingUsd)} wager is left on your Bonus Wallet.` : '';
    return `You have wagered ${usd(d.wagerCompletedUsd)} in total.${bonus} Only you can see this.`;
  }
  const now = d.vipTier ? `You are ${d.vipTier}.` : 'You have no VIP level yet.';
  const next = d.nextVipTier ? ` Wager ${usd(d.usdToNextVip)} more to reach ${d.nextVipTier}.` : '';
  return `${now}${next} Only you can see this.`;
}
