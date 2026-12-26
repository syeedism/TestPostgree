import { useCallback, useEffect, useRef, useState } from 'react';
import { Headphones, MessageCircle, Send } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { openPlayer, socialChanged, type FriendRow } from '../lib/social';
import { PlayerAvatar } from './PlayerAvatar';
import { BadgeTags } from './BadgeTags';

type FriendData = { requests: FriendRow[]; friends: FriendRow[]; sent: FriendRow[] };
const EMPTY: FriendData = { requests: [], friends: [], sent: [] };

/**
 * One shared copy of the friend lists for the whole page, so the header badge,
 * the chat banner and the Personal tab all agree and only one request is made.
 */
const shared: { userId: string | undefined; data: FriendData; listeners: Set<(d: FriendData) => void>; loading: Promise<void> | null } = {
  userId: undefined,
  data: EMPTY,
  listeners: new Set(),
  loading: null,
};
function publish(data: FriendData) {
  shared.data = data;
  for (const fn of shared.listeners) fn(data);
}
function loadShared(): Promise<void> {
  const userId = shared.userId;
  if (!userId) {
    publish(EMPTY);
    return Promise.resolve();
  }
  shared.loading ??= apiRequest<Partial<FriendData>>('/api/friends')
    .then((res) => {
      if (shared.userId === userId) publish({ requests: res.requests ?? [], friends: res.friends ?? [], sent: res.sent ?? [] });
    })
    .catch(() => {
      // the next event or minute tries again
    })
    .finally(() => {
      shared.loading = null;
    });
  return shared.loading;
}
let wired = false;
function wire() {
  if (wired || typeof window === 'undefined') return;
  wired = true;
  window.addEventListener('social:update', () => void loadShared());
  window.setInterval(() => {
    if (shared.listeners.size) void loadShared();
  }, 60_000);
}

/** Friend requests, friends and sent requests of the signed-in player, kept fresh by live events. */
export function useFriends(userId: string | undefined) {
  const [data, setData] = useState<FriendData>(() => (shared.userId === userId ? shared.data : EMPTY));
  useEffect(() => {
    wire();
    shared.listeners.add(setData);
    if (shared.userId !== userId) {
      shared.userId = userId;
      shared.data = EMPTY;
      shared.loading = null;
      setData(EMPTY);
      void loadShared();
    } else {
      setData(shared.data);
      if (shared.listeners.size === 1) void loadShared();
    }
    return () => void shared.listeners.delete(setData);
  }, [userId]);
  const waiting = data.requests.length + data.friends.reduce((n, f) => n + f.unread, 0);
  return { ...data, waiting };
}

/** Accept or decline a request. Returns an error message, or '' when it worked. */
export async function answerFriendRequest(id: string, accept: boolean): Promise<string> {
  try {
    await apiRequest(`/api/friends/${id}${accept ? '/accept' : ''}`, { method: accept ? 'POST' : 'DELETE' });
    return '';
  } catch (err) {
    return err instanceof Error && err.message ? err.message : 'That did not work. Please try again.';
  } finally {
    socialChanged();
  }
}

const badge = 'min-w-[16px] h-4 px-1 rounded bg-red-600 text-white font-mono text-[10px] font-bold flex items-center justify-center';
const row = 'flex w-full min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-xs';
const heading = 'px-2 pt-2 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400';
const acceptBtn = 'shrink-0 rounded-md bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer disabled:opacity-50';
const declineBtn = 'shrink-0 rounded-md border border-slate-300 dark:border-[var(--hd-line)] px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer disabled:opacity-50';

/** One incoming request with its Accept and Decline buttons. Accepting opens the chat with the new friend. */
function RequestRow({ peer, onAccepted }: { peer: FriendRow; onAccepted: (peer: FriendRow) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const answer = async (accept: boolean) => {
    setBusy(true);
    const problem = await answerFriendRequest(peer.userId, accept);
    setBusy(false);
    setError(problem);
    if (!problem && accept) onAccepted({ ...peer, unread: 0 });
  };
  return (
    <div className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-2 py-1.5" data-testid="friend-request">
      <div className="flex min-w-0 items-center gap-2 text-xs">
        <button type="button" onClick={() => openPlayer(peer.userId)} className="flex min-w-0 items-center gap-2 text-left cursor-pointer">
          <PlayerAvatar username={peer.username} avatarUrl={peer.avatarUrl ?? undefined} size="xs" />
          <span className="min-w-0">
            <span className="block truncate font-semibold">@{peer.username}</span>
            <span className="block truncate text-[10px] text-slate-500 dark:text-slate-400">wants to be your friend</span>
          </span>
        </button>
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          <button type="button" disabled={busy} onClick={() => void answer(true)} className={acceptBtn}>Accept</button>
          <button type="button" disabled={busy} onClick={() => void answer(false)} className={declineBtn}>Decline</button>
        </span>
      </div>
      {error && <p className="pt-1 text-[11px] text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}

/** The top of the Personal tab: Support is always first, then requests, friends and requests I sent. */
export function FriendList({
  requests,
  friends,
  sent = [],
  selectedId,
  supportUnread,
  onSelect,
}: {
  requests: FriendRow[];
  friends: FriendRow[];
  sent?: FriendRow[];
  selectedId: string | null;
  supportUnread: number;
  onSelect: (peer: FriendRow | null) => void;
}) {
  const [cancelling, setCancelling] = useState<string | null>(null);
  const cancel = async (id: string) => {
    setCancelling(id);
    await answerFriendRequest(id, false);
    setCancelling(null);
  };
  const tone = (on: boolean) => (on ? 'bg-amber-400/15 border border-amber-400/40' : 'border border-transparent hover:bg-slate-100 dark:hover:bg-white/[0.05]');
  return (
    <div className="shrink-0 border-b border-slate-200 dark:border-[var(--hd-line)] p-1.5 text-slate-900 dark:text-white" data-testid="friend-list">
      <button type="button" onClick={() => onSelect(null)} className={`${row} cursor-pointer ${tone(!selectedId)}`}>
        <Headphones className="w-4 h-4 text-amber-600 dark:text-amber-400" />
        <span className="font-semibold">Support</span>
        <span className="text-[10px] text-slate-500">Pinned</span>
        {supportUnread > 0 && <span className={`ml-auto ${badge}`}>{supportUnread}</span>}
      </button>
      <div className="max-h-[38dvh] overflow-y-auto">
        {requests.length > 0 && (
          <>
            <p className={heading}>Friend requests ({requests.length})</p>
            <div className="space-y-1">
              {requests.map((r) => (
                <RequestRow key={r.userId} peer={r} onAccepted={onSelect} />
              ))}
            </div>
          </>
        )}
        {friends.length > 0 && (
          <>
            <p className={heading}>Friends ({friends.length})</p>
            <div className="space-y-0.5">
              {friends.map((f) => (
                <button key={f.userId} type="button" onClick={() => onSelect(f)} className={`${row} cursor-pointer ${tone(selectedId === f.userId)}`} data-testid="friend-row">
                  <PlayerAvatar username={f.username} avatarUrl={f.avatarUrl ?? undefined} size="xs" />
                  <span className="truncate font-medium">{f.username}</span>
                  <BadgeTags userId={f.userId} />
                  <span className="ml-auto flex shrink-0 items-center gap-1.5">
                    {f.unread > 0 && selectedId !== f.userId && <span className={badge}>{f.unread}</span>}
                    <MessageCircle className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  </span>
                </button>
              ))}
            </div>
          </>
        )}
        {sent.length > 0 && (
          <>
            <p className={heading}>Sent requests ({sent.length})</p>
            <div className="space-y-0.5">
              {sent.map((s) => (
                <div key={s.userId} className={row}>
                  <PlayerAvatar username={s.username} avatarUrl={s.avatarUrl ?? undefined} size="xs" />
                  <button type="button" onClick={() => openPlayer(s.userId)} className="truncate font-medium cursor-pointer">@{s.username}</button>
                  <span className="truncate text-[10px] text-slate-500">waiting</span>
                  <button type="button" disabled={cancelling === s.userId} onClick={() => void cancel(s.userId)} className={`ml-auto ${declineBtn}`}>Cancel</button>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
      {requests.length + friends.length + sent.length === 0 && <p className="px-2 py-1 text-[11px] text-slate-500">Tap any username in the chat to add a friend.</p>}
    </div>
  );
}

/** Shown at the top of the public chat so a new friend request is seen without opening the Personal tab. */
export function FriendRequestBanner({ requests, onAccepted, onShowAll }: { requests: FriendRow[]; onAccepted: (peer: FriendRow) => void; onShowAll: () => void }) {
  if (!requests.length) return null;
  return (
    <div className="shrink-0 border-b border-slate-200 dark:border-[var(--hd-line)] p-1.5 space-y-1 text-slate-900 dark:text-white" data-testid="friend-request-banner">
      {requests.slice(0, 2).map((r) => (
        <RequestRow key={r.userId} peer={r} onAccepted={onAccepted} />
      ))}
      {requests.length > 2 && (
        <button type="button" onClick={onShowAll} className="w-full text-center text-[11px] font-semibold text-amber-700 dark:text-amber-300 cursor-pointer">
          See all {requests.length} requests
        </button>
      )}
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
