import { useCallback, useEffect, useRef, useState } from 'react';
import { supportSenderLabel } from '../lib/badges';
import { ExternalLink, Headphones, ImagePlus, Minimize2, Send, Shield, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useChatImage } from '../lib/chatImage';
import { SupportImage } from './SupportImage';
import type { ClientUser, SupportMessage } from '../types';

interface PersonalChatBoxProps {
  user: ClientUser | null;
  latestSupportMessage: SupportMessage | null;
  liveSupportUrl?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRequireAuth: () => void;
}

export function PersonalChatBox({
  user,
  latestSupportMessage,
  liveSupportUrl = 'https://t.me/Hourdrop',
  open,
  onOpenChange,
  onRequireAuth,
}: PersonalChatBoxProps) {
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);
  const pic = useChatImage();

  const loadMessages = useCallback(async () => {
    if (!user || user.isAdmin) {
      setMessages([]);
      setUnreadCount(0);
      return;
    }
    try {
      const res = await apiRequest<{ messages: SupportMessage[]; unreadCount: number }>(
        '/api/support/messages'
      );
      setMessages(res.messages || []);
      const count = res.unreadCount || 0;
      setUnreadCount(count);
    } catch {
      // Ignore transient poll errors
    }
  }, [user]);

  useEffect(() => {
    void loadMessages();
    const reload = () => void loadMessages();
    window.addEventListener('support:remove', reload);
    return () => window.removeEventListener('support:remove', reload);
  }, [loadMessages]);

  useEffect(() => {
    if (!open || !user || user.isAdmin) return;
    const jump = () => endRef.current?.scrollIntoView({ block: 'end' });
    jump();
    requestAnimationFrame(jump);
    const t = window.setTimeout(jump, 150);
    if (unreadCount > 0) {
      void apiRequest('/api/support/read', { method: 'POST' })
        .then(() => {
          setUnreadCount(0);
        })
        .catch(() => {});
    }
    return () => window.clearTimeout(t);
  }, [open, messages.length, unreadCount, user]);

  useEffect(() => {
    if (!latestSupportMessage || !user || user.isAdmin) return;
    if (latestSupportMessage.userId !== user.id) return;

    setMessages((prev) =>
      prev.some((m) => m.id === latestSupportMessage.id)
        ? prev
        : [...prev, latestSupportMessage]
    );

    if (latestSupportMessage.senderRole === 'admin') {
      if (open) {
        void apiRequest('/api/support/read', { method: 'POST' }).catch(() => {});
        setUnreadCount(0);
      } else {
        setUnreadCount((count) => count + 1);
        onOpenChange(true);
      }
    }
  }, [latestSupportMessage, user, open, onOpenChange]);

  if (!user || user.isAdmin || !open) return null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    const clean = input.trim();
    if ((!clean && !pic.image) || sending) return;
    setError('');
    setSending(true);
    try {
      const res = await apiRequest<{ message: SupportMessage }>('/api/support/send', {
        method: 'POST',
        body: JSON.stringify({ text: clean, image: pic.image || undefined }),
      });
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      setInput('');
      pic.clear();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed bottom-4 left-4 z-40">
      <div className="w-[330px] sm:w-[360px] h-[420px] bg-white dark:bg-night-900 border border-amber-500/45 dark:border-amber-400/45 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-stone-200 dark:border-[var(--hd-line)] bg-stone-50 dark:bg-night-950 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-amber-400/15 dark:bg-amber-400/20 border border-amber-400/40 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Shield className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-stone-900 dark:text-white truncate">
                  Personal Box · @{user.username}
                </div>
                <div className="text-[10px] font-mono text-amber-600 dark:text-amber-400">
                  Direct 1-on-1 with ADMIN
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <a
                href={liveSupportUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Open Telegram Live Support (t.me/Hourdrop)"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 transition-colors"
              >
                <Headphones className="w-3 h-3" />
                <span>Live Support</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/[0.06] cursor-pointer"
                title="Minimize personal chat"
                aria-label="Minimize personal chat"
              >
                <Minimize2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/[0.06] cursor-pointer"
                title="Close personal chat"
                aria-label="Close personal chat"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-stone-50/70 dark:bg-night-950/75">
            {messages.length === 0 ? (
              <div className="text-center text-xs text-slate-500 dark:text-slate-400 py-10 px-4 leading-relaxed">
                This is your private 1-on-1 inbox. Replies from ADMIN and HourDrop Support appear here in real time, and you can reply anytime.
              </div>
            ) : (
              messages.map((m) => {
                const isAdminMsg = m.senderRole === 'admin';
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${isAdminMsg ? 'items-start' : 'items-end'}`}
                  >
                    <div
                      className={`max-w-[86%] px-3 py-2 rounded-xl text-xs leading-relaxed border ${
                        isAdminMsg
                          ? 'bg-red-50 dark:bg-red-500/12 border-red-300 dark:border-red-500/35 text-slate-800 dark:text-slate-100'
                          : 'bg-emerald-50 dark:bg-emerald-600/15 border-emerald-300 dark:border-emerald-500/35 text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <span
                          className={`text-[10px] font-mono font-semibold ${
                            isAdminMsg ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {isAdminMsg ? supportSenderLabel(m) : user.username}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                          {new Date(m.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      {m.mediaId && (
                        <div className={m.text ? 'mb-1.5' : ''}>
                          <SupportImage mediaId={m.mediaId} mime={m.mediaMime} />
                        </div>
                      )}
                      {m.text && <p className={`break-words whitespace-pre-wrap ${isAdminMsg ? 'font-bold italic' : ''}`}>{m.text}</p>}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={endRef} />
          </div>

          <form
            onSubmit={handleSend}
            className="p-3 border-t border-stone-200 dark:border-[var(--hd-line)] bg-white dark:bg-night-900 shrink-0 space-y-1.5"
          >
            {(error || pic.error) && <p className="text-[11px] text-red-600 dark:text-red-400">{error || pic.error}</p>}
            {pic.image && (
              <div className="relative inline-block">
                <img src={pic.image} alt="Selected" className="h-16 rounded-lg border border-amber-400/40 object-cover" />
                <button type="button" onClick={pic.clear} aria-label="Remove picture" className="absolute -right-2 -top-2 rounded-full bg-stone-900 p-0.5 text-white">
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
            <div className="flex items-center gap-2">
              <input ref={pic.inputRef} type="file" accept="image/*" className="hidden" onChange={(e) => void pic.pick(e.target.files?.[0])} />
              <button
                type="button"
                onClick={() => pic.inputRef.current?.click()}
                disabled={pic.busy || sending}
                className="p-2 rounded-lg border border-stone-300 dark:border-[var(--hd-line)] text-stone-600 dark:text-amber-300 hover:bg-stone-100 dark:hover:bg-white/[0.06] disabled:opacity-40 cursor-pointer shrink-0"
                aria-label="Attach a picture"
                title="Attach a picture"
              >
                <ImagePlus className="w-4 h-4" />
              </button>
              <input
                type="text"
                maxLength={500}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Write a personal message to Admin..."
                className="flex-1 bg-stone-50 dark:bg-night-950 border border-stone-300 dark:border-[var(--hd-line)] rounded-lg px-3 py-2 text-xs text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
              />
              <button
                type="submit"
                disabled={sending || pic.busy || (!input.trim() && !pic.image)}
                className="p-2 rounded-lg bg-gradient-to-r from-amber-400 to-amber-500 hover:brightness-105 text-stone-950 disabled:opacity-40 cursor-pointer shrink-0"
                aria-label="Send personal message"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </form>
      </div>
    </div>
  );
}
