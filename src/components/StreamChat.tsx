import { useEffect, useRef, useState } from 'react';
import { MessageCircle, SendHorizontal, Trash2, X } from 'lucide-react';
import {
  clearStreamChatError,
  deleteStreamChat,
  markStreamChatSeen,
  sendStreamChat,
  useLiveStreams,
} from '../lib/liveStreamClient';

function timeLabel(ts: number) {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * The chat of one live stream: only the streamer and the people watching see it, and it is gone
 * when the stream ends. Same rules as public chat (timeouts, a funded wallet, chat switched off).
 */
export function StreamChat({
  canModerate = false,
  className = '',
  compact = false,
  formClassName = '',
}: {
  formClassName?: string;
  /** Admin and moderators can remove lines; the streamer always can. */
  canModerate?: boolean;
  className?: string;
  compact?: boolean;
}) {
  const live = useLiveStreams();
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const stuck = useRef(true);
  const ended = live.watch?.status === 'ended' && !live.host;
  const moderator = canModerate || Boolean(live.host && !live.watch);

  // While the chat is on screen, new lines count as read and the list follows the newest one.
  useEffect(() => {
    markStreamChatSeen();
    const el = listRef.current;
    if (el && stuck.current) el.scrollTop = el.scrollHeight;
  }, [live.chat.length, live.chatUnread]);

  const submit = () => {
    if (sendStreamChat(text)) setText('');
  };

  return (
    <div className={`flex min-h-0 flex-col ${className}`} data-testid="stream-chat">
      <div
        ref={listRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          stuck.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
        className={`min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain ${compact ? 'px-2 py-1.5' : 'px-2.5 py-2'}`}
      >
        {live.chat.length === 0 ? (
          <div className="flex h-full min-h-[64px] flex-col items-center justify-center gap-1 text-center text-[11px] text-slate-500 dark:text-mist-400">
            <MessageCircle className="h-4 w-4 opacity-60" aria-hidden="true" />
            Say hi to the stream.
          </div>
        ) : (
          live.chat.map((m) => (
            <div key={m.id} className="group flex items-start gap-1.5 text-[12px] leading-snug">
              <p className="min-w-0 flex-1 break-words">
                <span
                  className={`mr-1 font-semibold ${
                    m.isAdmin
                      ? 'text-fuchsia-600 dark:text-fuchsia-300'
                      : m.isHost
                        ? 'text-rose-600 dark:text-rose-300'
                        : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {m.username}
                  {m.isHost && (
                    <span className="ml-1 rounded bg-rose-600 px-1 py-px align-middle text-[8.5px] font-bold uppercase text-white">Host</span>
                  )}
                </span>
                <span className="text-slate-800 dark:text-mist-100">{m.text}</span>
                {!compact && <span className="ml-1.5 text-[9.5px] text-slate-400 dark:text-mist-500">{timeLabel(m.createdAt)}</span>}
              </p>
              {moderator && (
                <button
                  type="button"
                  onClick={() => deleteStreamChat(m.id)}
                  className="shrink-0 cursor-pointer rounded p-0.5 text-slate-400 opacity-60 hover:bg-red-500/10 hover:text-red-500 group-hover:opacity-100"
                  aria-label={`Remove ${m.username}'s message`}
                  title="Remove message"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          ))
        )}
      </div>
      {live.chatError && (
        <div className="mx-2 mb-1 flex items-start justify-between gap-2 rounded-md bg-red-500/10 px-2 py-1 text-[10.5px] text-red-700 dark:text-red-300">
          <span>{live.chatError}</span>
          <button type="button" onClick={clearStreamChatError} aria-label="Dismiss" className="cursor-pointer opacity-70 hover:opacity-100">
            <X className="h-3 w-3" />
          </button>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className={`flex shrink-0 items-center gap-1.5 border-t border-[var(--wallet-border)] p-1.5 dark:border-night-850 ${formClassName}`}
      >
        <input
          type="text"
          value={text}
          maxLength={200}
          disabled={ended}
          onChange={(e) => setText(e.target.value)}
          placeholder={ended ? 'The stream ended' : 'Chat with the stream…'}
          aria-label="Stream chat message"
          className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-base text-slate-900 focus:border-rose-400 focus:outline-none sm:text-xs dark:border-[var(--hd-line)] dark:bg-night-950 dark:text-white"
        />
        <button
          type="submit"
          disabled={ended || !text.trim()}
          className="inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg bg-rose-600 p-2 text-white hover:bg-rose-500 disabled:cursor-default disabled:opacity-40"
          aria-label="Send to stream chat"
        >
          <SendHorizontal className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}
