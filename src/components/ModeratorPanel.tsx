import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Shield, X } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface Msg { id: string; userId: string; username: string; text: string; staff: boolean; pinned: boolean; timedOut: boolean }
interface Thread { userId: string; username: string; unread: number; messages: { id: string; fromPlayer: boolean; name: string; text: string; attachment: boolean }[] }

const small = 'rounded-lg border border-slate-400/40 px-2.5 py-1 text-[11px] font-semibold cursor-pointer disabled:opacity-40';

/** The moderator's desk: public chat on one tab, players' personal chats on the other. */
export function ModeratorPanel() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'chat' | 'inbox'>('chat');
  const [messages, setMessages] = useState<Msg[]>([]);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [openThread, setOpenThread] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      if (tab === 'chat') setMessages((await apiRequest<{ messages: Msg[] }>('/api/mod/chat')).messages);
      else setThreads((await apiRequest<{ threads: Thread[] }>('/api/mod/inbox')).threads);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load.');
    }
  }, [tab]);

  useEffect(() => {
    if (!open) return;
    void load();
    const timer = window.setInterval(() => void load(), 8000);
    return () => window.clearInterval(timer);
  }, [open, load]);

  const post = async (path: string, body: unknown = {}) => {
    setBusy(true);
    setError('');
    try {
      await apiRequest(`/api/mod/${path}`, { method: 'POST', body: JSON.stringify(body) });
      await load();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not work.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const thread = threads.find((t) => t.userId === openThread);
  return createPortal(
    <>
      <button type="button" onClick={() => setOpen(true)} className="fixed bottom-24 left-3 z-[60] flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-lg cursor-pointer">
        <Shield className="h-4 w-4" /> Mod
      </button>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/75 sm:items-center sm:p-4" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <section role="dialog" aria-modal="true" aria-label="Moderator" className="wallet-themed-surface flex h-[88dvh] w-full max-w-[640px] flex-col overflow-hidden rounded-t-3xl border sm:rounded-3xl text-slate-900 dark:text-white">
            <div className="flex items-center gap-2 border-b border-slate-400/30 p-3">
              {(['chat', 'inbox'] as const).map((t) => (
                <button key={t} type="button" onClick={() => { setTab(t); setOpenThread(''); setError(''); }} className={`${small} ${tab === t ? 'bg-emerald-600 text-white' : ''}`}>
                  {t === 'chat' ? 'Public chat' : 'Personal chats'}
                </button>
              ))}
              <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="ml-auto p-1 cursor-pointer"><X className="h-5 w-5" /></button>
            </div>
            {error && <p className="px-3 pt-2 text-xs text-rose-500">{error}</p>}
            <div className="flex-1 space-y-2 overflow-y-auto p-3 text-xs">
              {tab === 'chat' && messages.map((m) => (
                <div key={m.id} className="space-y-1 rounded-lg border border-slate-400/25 p-2">
                  <p className="break-words"><strong>{m.pinned ? '📌 ' : ''}{m.username}</strong> {m.text}</p>
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" className={small} disabled={busy} onClick={() => void post(`chat/${m.id}/pin`)}>{m.pinned ? 'Unpin' : 'Pin'}</button>
                    {!m.staff && (
                      <>
                        <button type="button" className={small} disabled={busy} onClick={() => window.confirm('Delete this message?') && void post(`chat/${m.id}/delete`)}>Delete</button>
                        {m.timedOut ? (
                          <button type="button" className={small} disabled={busy} onClick={() => void post(`users/${m.userId}/timeout`, { minutes: 0 })}>Lift timeout</button>
                        ) : (
                          [[10, 'Mute 10m'], [60, '1h'], [1440, '24h']].map(([minutes, label]) => (
                            <button key={minutes} type="button" className={small} disabled={busy} onClick={() => window.confirm(`Mute ${m.username} (${label})?`) && void post(`users/${m.userId}/timeout`, { minutes })}>{label}</button>
                          ))
                        )}
                      </>
                    )}
                  </div>
                </div>
              ))}
              {tab === 'inbox' && !thread && threads.map((t) => (
                <button key={t.userId} type="button" onClick={() => { setOpenThread(t.userId); if (t.unread) void post(`inbox/${t.userId}/read`); }} className="block w-full rounded-lg border border-slate-400/25 p-2 text-left cursor-pointer">
                  <strong>{t.username}</strong>{t.unread ? <span className="ml-2 rounded-full bg-rose-500 px-1.5 text-white">{t.unread}</span> : null}
                  <span className="block truncate opacity-70">{t.messages[t.messages.length - 1].text || 'Sent an attachment'}</span>
                </button>
              ))}
              {tab === 'inbox' && thread && (
                <>
                  <button type="button" className={small} onClick={() => setOpenThread('')}>← All chats</button>
                  {thread.messages.map((m) => (
                    <p key={m.id} className={`break-words rounded-lg p-2 ${m.fromPlayer ? 'bg-slate-500/15 mr-8' : 'bg-emerald-500/15 ml-8'}`}>
                      <strong>{m.name}:</strong> {m.text}{m.attachment ? ' [picture or file: only the admin can open it]' : ''}
                    </p>
                  ))}
                </>
              )}
            </div>
            {tab === 'inbox' && thread && (
              <form className="flex gap-2 border-t border-slate-400/30 p-3" onSubmit={(e) => { e.preventDefault(); void post(`inbox/${thread.userId}/reply`, { text }).then((ok) => ok && setText('')); }}>
                <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder={`Reply to ${thread.username}`} className="flex-1 rounded-lg border border-slate-400/40 bg-transparent px-3 py-2 text-sm" />
                <button type="submit" disabled={busy || !text.trim()} className={`${small} bg-emerald-600 text-white`}>Send</button>
              </form>
            )}
          </section>
        </div>
      )}
    </>,
    document.body
  );
}
