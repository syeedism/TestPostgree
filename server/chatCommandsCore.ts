/** Fixed "zyp ..." commands any player can use. No AI: player text never reaches the assistant. */
export type ChatCommand = 'lb' | 'race' | 'rain' | 'games' | 'help';

const WORDS: Record<string, ChatCommand> = {
  lb: 'lb', leaderboard: 'lb',
  race: 'race',
  rain: 'rain',
  games: 'games', game: 'games',
  help: 'help', commands: 'help',
};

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
}

const mins = (ms: number) => Math.max(1, Math.ceil(ms / 60_000));

export function chatCommandReply(cmd: ChatCommand, d: ChatCommandData): string {
  if (cmd === 'help') return 'Commands: zyp lb (top chatters, 24h), zyp race (wager race), zyp rain (next rain), zyp games (open games).';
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
