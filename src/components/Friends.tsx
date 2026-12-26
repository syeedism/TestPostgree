import { useCallback, useEffect, useRef, useState } from 'react';
import { Headphones, Send } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { openPlayer, socialChanged, type FriendRow } from '../lib/social';
import { PlayerAvatar } from './PlayerAvatar';
import { BadgeTags } from './BadgeTags';

/** Friend requests and friends of the signed-in player, kept fresh by live events. */
export function useFriends(userId: string | undefined) {
  const [data, setData] = useState<{ requests: FriendRow[]; friends: FriendRow[] }>({ requests: [], friends: [] });
  const load = useCallback(async () => {
    if (!userId) return setData({ requests: [], friends: [] });
    try {
      setData(await apiRequest('/api/friends'));
    } catch {
      // the next event or minute tries again
    }
  }, [userId]);
  useEffect(() => {
    void load();
    const reload = () => void load();
    window.addEventListener('social:update', reload);
    const timer = window.setInterval(reload, 60_000);
    return () => {
      window.removeEventListener('social:update', reload);
      window.clearInterval(timer);
    };
  }, [load]);
  const waiting = data.requests.length + data.friends.reduce((n, f) => n + f.unread, 0);
  return { ...data, waiting };
}

const badge = 'min-w-[16px] h-4 px-1 rounded bg-red-600 text-white font-mono text-[10px] font-bold flex items-center justify-center';
const row = 'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs';

/** The top of the Personal tab: Support is always first, then requests, then friends. */
export function FriendList({
  requests,
  friends,
  selectedId,
  supportUnread,
  onSelect,
}: {
  requests: FriendRow[];
  friends: FriendRow[];
  selectedId: string | null;
  supportUnread: number;
  onSelect: (peer: FriendRow | null) => void;
}) {
  const answer = async (id: string, accept: boolean) => {
    try {
      await apiRequest(`/api/friends/${id}${accept ? '/accept' : ''}`, { method: accept ? 'POST' : 'DELETE' });
    } finally {
      socialChanged();
    }
  };
  const tone = (on: boolean) => (on ? 'bg-amber-400/15 border border-amber-400/40' : 'border border-transparent hover:bg-slate-100 dark:hover:bg-white/[0.05]');
  return (
    <div className="shrink-0 border-b border-slate-200 dark:border-[var(--hd-line)] p-1.5 space-y-0.5 text-slate-900 dark:text-white" data-testid="friend-list">
      <button type="button" onClick={() => onSelect(null)} className={`${row} cursor-pointer ${tone(!selectedId)}`}>
        <Headphones className="w-4 h-4 text-amber-600 dark:text-amber-400" />
        <span className="font-semibold">Support</span>
        <span className="text-[10px] text-slate-500">Pinned</span>
        {supportUnread > 0 && <span className={`ml-auto ${badge}`}>{supportUnread}</span>}
      </button>
      <div className="max-h-32 overflow-y-auto space-y-0.5">
        {requests.map((r) => (
          <div key={r.userId} className={row}>
            <button type="button" onClick={() => openPlayer(r.userId)} className="truncate font-semibold cursor-pointer">@{r.username}</button>
            <span className="text-[10px] text-slate-500 truncate">wants to be friends</span>
            <button type="button" onClick={() => void answer(r.userId, true)} className="ml-auto rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white cursor-pointer">Accept</button>
            <button type="button" onClick={() => void answer(r.userId, false)} className="rounded border border-slate-300 dark:border-[var(--hd-line)] px-2 py-0.5 text-[10px] cursor-pointer">No</button>
          </div>
        ))}
        {friends.map((f) => (
          <button key={f.userId} type="button" onClick={() => onSelect(f)} className={`${row} cursor-pointer ${tone(selectedId === f.userId)}`}>
            <PlayerAvatar username={f.username} avatarUrl={f.avatarUrl ?? undefined} size="xs" />
            <span className="truncate font-medium">{f.username}</span>
            <BadgeTags userId={f.userId} />
            {f.unread > 0 && selectedId !== f.userId && <span className={`ml-auto ${badge}`}>{f.unread}</span>}
          </button>
        ))}
      </div>
      {requests.length + friends.length === 0 && <p className="px-2 py-1 text-[11px] text-slate-500">Tap any username to add a friend.</p>}
    </div>
  );
}

export function FriendChat({ userId, peer }: { userId: string; peer: FriendRow }) {
  const [messages, setMessages] = useState<{ id: string; fromId: string; text: string; createdAt: number }[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const feed = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<{ messages: typeof messages }>(`/api/friends/${peer.userId}/messages`);
      setMessages(res.messages);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load messages.');
    }
  }, [peer.userId]);

  useEffect(() => {
    setMessages([]);
    void load().then(socialChanged);
    // A new message: read it, then let the badges catch up. load() itself raises no event, so this cannot loop.
    const reload = () => void load();
    window.addEventListener('social:update', reload);
    return () => window.removeEventListener('social:update', reload);
  }, [load]);

  useEffect(() => {
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [messages.length]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    try {
      const res = await apiRequest<{ message: (typeof messages)[number] }>(`/api/friends/${peer.userId}/messages`, { method: 'POST', body: JSON.stringify({ text }) });
      setMessages((prev) => [...prev, res.message]);
      setText('');
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <button type="button" onClick={() => openPlayer(peer.userId)} className="shrink-0 px-3 py-2 text-left text-xs font-semibold border-b border-slate-200 dark:border-[var(--hd-line)] text-slate-900 dark:text-white cursor-pointer">
        @{peer.username} <BadgeTags userId={peer.userId} />
      </button>
      <div ref={feed} className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
        {messages.length === 0 && <p className="py-6 text-center text-xs text-slate-500">Say hello to @{peer.username}.</p>}
        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.fromId === userId ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-xl border px-3 py-2 text-xs break-words text-slate-800 dark:text-slate-100 ${m.fromId === userId ? 'bg-emerald-600/15 border-emerald-500/35' : 'bg-slate-100 dark:bg-white/[0.04] border-slate-200 dark:border-[var(--hd-line)]'}`}>
              {m.text}
            </div>
          </div>
        ))}
      </div>
      <form onSubmit={send} className="shrink-0 p-3 border-t border-slate-200 dark:border-[var(--hd-line)] space-y-1.5">
        {error && <p className="text-[11px] text-red-600 dark:text-red-400">{error}</p>}
        <div className="flex items-center gap-2">
          <input type="text" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder={`Message ${peer.username}...`} className="flex-1 bg-white dark:bg-night-900 border border-slate-300 dark:border-[var(--hd-line)] rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white" />
          <button type="submit" disabled={sending || !text.trim()} aria-label="Send message" className="p-2 rounded-lg bg-emerald-600 text-white disabled:opacity-40 cursor-pointer">
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
