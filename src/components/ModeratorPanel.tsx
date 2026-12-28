import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { MovableButton } from './MovableButton';
import { Shield, X } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface Msg { id: string; userId: string; username: string; text: string; staff: boolean; pinned: boolean; timedOut: boolean }
interface Thread { userId: string; username: string; unread: number; messages: { id: string; fromPlayer: boolean; name: string; text: string; attachment: boolean }[] }

const small = 'rounded-lg border border-slate-400/40 px-2.5 py-1 text-[11px] font-semibold cursor-pointer disabled:opacity-40';

interface Detail {
  username: string; email: string; joinedAt: number; lastActiveAt: number; suspended: boolean; suspensionReason: string; vipTier: string | null;
  kyc: string; kycReason: string; mainUsdt: number; bonusUsdt: number; rainUsdt: number; depositedUsd: number; withdrawnUsd: number;
  wagerUsd: number; bonusWagerLeftUsd: number; rainWagerLeftUsd: number;
  transactions: { id: string; type: string; amount: number; currency: string; status: string; createdAt: number }[];
}

/** The staff desk: public chat for moderators; personal chats for moderators and support; player details for support. */
export function ModeratorPanel({ moderator, support }: { moderator: boolean; support: boolean }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'chat' | 'inbox'>(moderator ? 'chat' : 'inbox');
  const [detail, setDetail] = useState<Detail | null>(null);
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

  // A player card can send support staff straight to that player.
  useEffect(() => {
    const show = (e: Event) => {
      setOpen(true);
      setTab('inbox');
      setDetail(null);
      setError('');
      setOpenThread(String((e as CustomEvent).detail));
    };
    window.addEventListener('desk:open', show);
    return () => window.removeEventListener('desk:open', show);
  }, []);

  const showDetail = async (userId: string) => {
    setError('');
    try {
      setDetail((await apiRequest<{ player: Detail }>(`/api/mod/players/${userId}`)).player);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the player.');
    }
  };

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

  // A player with no messages yet still has a chat that staff can start.
  const thread = threads.find((t) => t.userId === openThread) ?? (openThread ? { userId: openThread, username: 'player', unread: 0, messages: [] } : undefined);
  return createPortal(
    <>
      <MovableButton storageKey="mod" onClick={() => setOpen(true)} title={moderator ? 'Moderator tools' : 'Support tools'} className="fixed bottom-24 left-3 z-[60] flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-lg cursor-pointer lg:bottom-4">
        <Shield className="h-4 w-4" /> {moderator ? 'Mod' : 'Support'}
      </MovableButton>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/75 sm:items-center sm:p-4" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <section role="dialog" aria-modal="true" aria-label="Moderator" className="wallet-themed-surface flex h-[88dvh] w-full max-w-[640px] flex-col overflow-hidden rounded-t-3xl border sm:rounded-3xl text-slate-900 dark:text-white">
            <div className="flex items-center gap-2 border-b border-slate-400/30 p-3">
              {(moderator ? (['chat', 'inbox'] as const) : (['inbox'] as const)).map((t) => (
                <button key={t} type="button" onClick={() => { setTab(t); setOpenThread(''); setDetail(null); setError(''); }} className={`${small} ${tab === t ? 'bg-emerald-600 text-white' : ''}`}>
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
                  <div className="flex gap-1.5">
                    <button type="button" className={small} onClick={() => { setOpenThread(''); setDetail(null); }}>← All chats</button>
                    {support && <button type="button" className={small} onClick={() => (detail ? setDetail(null) : void showDetail(thread.userId))}>{detail ? 'Hide details' : 'Player details'}</button>}
                  </div>
                  {detail && (
                    <div className="space-y-1 rounded-lg border border-slate-400/25 p-2">
                      <p><strong>{detail.username}</strong> · {detail.email}</p>
                      <p>Joined {new Date(detail.joinedAt).toLocaleDateString()} · last active {new Date(detail.lastActiveAt).toLocaleString()}</p>
                      <p>VIP {detail.vipTier ?? 'none'} · KYC {detail.kyc}{detail.kycReason ? ` (${detail.kycReason})` : ''}{detail.suspended ? ` · SUSPENDED ${detail.suspensionReason}` : ''}</p>
                      <p>Main ${detail.mainUsdt.toFixed(2)} · Bonus ${detail.bonusUsdt.toFixed(2)} · Rain ${detail.rainUsdt.toFixed(2)}</p>
                      <p>Deposited ${detail.depositedUsd.toFixed(2)} · Withdrawn ${detail.withdrawnUsd.toFixed(2)} · Wagered ${detail.wagerUsd.toFixed(2)}</p>
                      <p>Wager left: bonus ${detail.bonusWagerLeftUsd.toFixed(2)} · rain ${detail.rainWagerLeftUsd.toFixed(2)}</p>
                      {detail.transactions.map((t) => (
                        <p key={t.id} className="opacity-70">{new Date(t.createdAt).toLocaleString()} · {t.type} · {t.amount} {t.currency} · {t.status}</p>
                      ))}
                    </div>
                  )}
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
