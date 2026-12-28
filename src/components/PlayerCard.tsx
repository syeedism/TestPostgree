import { useCallback, useEffect, useState } from 'react';
import { EyeOff, Gift, MessageSquare, Shield, UserCheck, UserPlus, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { openAdminThread, openDesk, openFriendChat, socialChanged } from '../lib/social';
import { gameDisplayName } from '../lib/betDisplay';
import type { ClientUser } from '../types';
import { ModalPortal } from './ModalPortal';
import { PlayerAvatar } from './PlayerAvatar';
import { VipBadge } from './VipBadge';
import { BadgeTags } from './BadgeTags';
import { BadgeControls } from './BadgeControls';

interface Card {
  id: string;
  username: string;
  avatarUrl: string | null;
  self: boolean;
  incognito: boolean;
  friend: 'none' | 'sent' | 'received' | 'friends';
  canTip: boolean;
  adminView: boolean;
  supportView: boolean;
  badges: string[];
  canRequest: boolean;
  canMessage: boolean;
  stats?: {
    vipTier: string | null;
    wagerUsd: number;
    pnlUsd: number;
    bets: number;
    kyc: 'verified' | 'pending' | 'unverified';
    bigWins: { game: string; profitUsd: number; multiplier: number; at: number }[];
  };
}

const usd = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const button = 'inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold cursor-pointer disabled:opacity-50';

export function PlayerCard({
  user,
  onRequireAuth,
  onUserUpdate,
  onOpenInAdmin,
  onOpenChat,
}: {
  user: ClientUser | null;
  onRequireAuth: () => void;
  onUserUpdate: (u: ClientUser) => void;
  onOpenInAdmin: (userId: string) => void;
  onOpenChat: () => void;
}) {
  const [key, setKey] = useState<string | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  const [amount, setAmount] = useState('1.00');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const open = (e: Event) => {
      if (!user) return onRequireAuth();
      setCard(null);
      setNote('');
      setError('');
      setAmount('1.00');
      setKey(String((e as CustomEvent).detail));
    };
    window.addEventListener('player:open', open);
    return () => window.removeEventListener('player:open', open);
  }, [user, onRequireAuth]);

  const load = useCallback(async () => {
    if (!key) return;
    try {
      setCard(await apiRequest<Card>(`/api/players/${encodeURIComponent(key)}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open this profile.');
    }
  }, [key]);

  useEffect(() => {
    void load();
    const reload = () => void load();
    window.addEventListener('social:update', reload);
    return () => window.removeEventListener('social:update', reload);
  }, [load]);

  if (!key || !user) return null;
  const close = () => setKey(null);

  const act = async (run: () => Promise<unknown>, done = '') => {
    setBusy(true);
    setError('');
    setNote('');
    try {
      await run();
      setNote(done);
      socialChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };
  const friend = (path: string, method = 'POST') => act(() => apiRequest(`/api/friends/${card!.id}${path}`, { method }));
  const tip = () =>
    act(async () => {
      const res = await apiRequest<{ user?: ClientUser }>(user.isAdmin ? '/api/admin/tip' : '/api/tips/send', {
        method: 'POST',
        body: JSON.stringify(user.isAdmin ? { userId: card!.id, amountUsdt: Number(amount) } : { toUserId: card!.id, amountUsdt: Number(amount) }),
      });
      if (res.user && res.user.id === user.id) onUserUpdate(res.user);
    }, `Sent $${Number(amount).toFixed(2)} to @${card!.username}.`);

  const stats = card?.stats;
  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[80] flex items-center justify-center p-4" data-testid="player-card">
        <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={close} aria-hidden="true" />
        <div role="dialog" aria-modal="true" aria-label="Player profile" className="relative w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-2xl border border-stone-200 dark:border-[var(--hd-line)] bg-white dark:bg-night-900 p-4 space-y-3 text-stone-900 dark:text-white">
          <button type="button" onClick={close} aria-label="Close" className="absolute right-3 top-3 p-1 cursor-pointer text-stone-500">
            <X className="w-4 h-4" />
          </button>
          {!card ? (
            <p className="py-6 text-center text-xs text-stone-500">{error || 'Loading…'}</p>
          ) : (
            <>
              <div className="flex items-center gap-3 pr-6">
                <PlayerAvatar username={card.username} avatarUrl={card.avatarUrl ?? undefined} />
                <div className="min-w-0">
                  <div className="font-bold truncate">@{card.username}</div>
                  <span className="flex flex-wrap gap-1">
                    <VipBadge tier={stats?.vipTier ?? undefined} size="xs" />
                    <BadgeTags userId={card.id} withNames />
                  </span>
                </div>
              </div>

              {card.incognito && (
                <p className="flex items-center gap-1.5 rounded-lg bg-stone-100 dark:bg-night-950 px-3 py-2 text-xs text-stone-600 dark:text-stone-400">
                  <EyeOff className="w-3.5 h-3.5 shrink-0" />
                  {card.adminView ? 'This player is incognito. You see this as admin.' : card.self ? 'You are incognito. Only you and admin see these.' : 'This player is incognito.'}
                </p>
              )}

              {stats && (
                <>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {[
                      ['Total wager', usd(stats.wagerUsd)],
                      ['Profit / loss', usd(stats.pnlUsd)],
                      ['Bets', stats.bets.toLocaleString()],
                      ['KYC', { verified: 'Verified', pending: 'Pending', unverified: 'Not verified' }[stats.kyc]],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-lg border border-stone-200 dark:border-[var(--hd-line)] px-3 py-2">
                        <div className="text-[10px] text-stone-500">{label}</div>
                        <div className="font-mono font-bold">{value}</div>
                      </div>
                    ))}
                  </div>
                  <div className="text-xs">
                    <div className="mb-1 font-semibold">Biggest wins</div>
                    {stats.bigWins.length === 0 ? (
                      <p className="text-stone-500">No wins yet.</p>
                    ) : (
                      stats.bigWins.map((w) => (
                        <div key={w.at} className="flex justify-between gap-2 py-0.5">
                          <span className="truncate">{gameDisplayName(w.game)} · {w.multiplier.toFixed(2)}x</span>
                          <span className="font-mono text-emerald-600 dark:text-emerald-400">+{usd(w.profitUsd)}</span>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}

              {!card.self && (
                <div className="flex flex-wrap gap-2">
                  {card.friend === 'none' && card.canRequest && (
                    <button type="button" disabled={busy} onClick={() => void friend('/request')} className={`${button} flex-1 bg-emerald-600 text-white`}>
                      <UserPlus className="w-3.5 h-3.5" /> Add friend
                    </button>
                  )}
                  {card.friend === 'sent' && (
                    <button type="button" disabled={busy} onClick={() => void friend('', 'DELETE')} className={`${button} flex-1 border border-stone-300 dark:border-[var(--hd-line)]`}>
                      Request sent · Cancel
                    </button>
                  )}
                  {card.friend === 'received' && (
                    <>
                      <button type="button" disabled={busy} onClick={() => void friend('/accept')} className={`${button} flex-1 bg-emerald-600 text-white`}>
                        <UserCheck className="w-3.5 h-3.5" /> Accept request
                      </button>
                      <button type="button" disabled={busy} onClick={() => void friend('', 'DELETE')} className={`${button} border border-stone-300 dark:border-[var(--hd-line)]`}>
                        Decline
                      </button>
                    </>
                  )}
                  {card.canMessage && (
                    <button
                      type="button"
                      onClick={() => {
                        if (card.adminView) openAdminThread(card.id);
                        else openFriendChat({ userId: card.id, username: card.username, avatarUrl: card.avatarUrl, unread: 0 });
                        onOpenChat();
                        close();
                      }}
                      className={`${button} flex-1 bg-emerald-600 text-white`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" /> Message
                    </button>
                  )}
                  {card.friend === 'friends' && (
                    <button type="button" disabled={busy} onClick={() => void friend('', 'DELETE')} className={`${button} border border-stone-300 dark:border-[var(--hd-line)]`}>
                      Unfriend
                    </button>
                  )}
                </div>
              )}

              {card.canTip && (
                <div className="flex gap-2">
                  <input type="number" min="0.1" step="0.1" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Tip amount in USDT" className="w-24 rounded-lg border border-stone-300 dark:border-[var(--hd-line)] bg-white dark:bg-night-950 px-2 py-2 text-xs" />
                  <button type="button" disabled={busy || !(Number(amount) > 0)} onClick={() => void tip()} className={`${button} flex-1 bg-amber-400 text-stone-950`}>
                    <Gift className="w-3.5 h-3.5" /> Tip ${Number(amount || 0).toFixed(2)}
                  </button>
                </div>
              )}

              {card.supportView && !card.self && (
                <button
                  type="button"
                  onClick={() => {
                    openDesk(card.id);
                    close();
                  }}
                  className={`${button} w-full border border-sky-500/50 text-sky-700 dark:text-sky-300`}
                >
                  <Shield className="w-3.5 h-3.5" /> Player details and support chat
                </button>
              )}
              {card.adminView && !card.self && <BadgeControls userId={card.id} />}
              {card.adminView && !card.self && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenInAdmin(card.id);
                    close();
                  }}
                  className={`${button} w-full border border-fuchsia-500/50 text-fuchsia-700 dark:text-fuchsia-300`}
                >
                  <Shield className="w-3.5 h-3.5" /> Open all admin options
                </button>
              )}
              {note && <p className="text-xs text-emerald-600 dark:text-emerald-400">{note}</p>}
              {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
            </>
          )}
        </div>
      </div>
    </ModalPortal>
  );
}
