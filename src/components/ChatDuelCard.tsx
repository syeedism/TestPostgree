import { useEffect, useState } from 'react';
import { Swords } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ChatMessage, ClientUser } from '../types';
import { DUEL_GAMES, type DuelGame } from '../../server/chatDuelsCore';

/** What the server sends for one duel. */
export interface ClientDuel {
  id: string;
  messageId: string;
  game: DuelGame;
  gameName: string;
  stakeUsd: number;
  potUsd: number;
  creatorId: string;
  creatorName: string;
  creatorPick: string | null;
  targetName: string | null;
  opponentName: string | null;
  status: 'open' | 'done' | 'cancelled' | 'expired';
  result: { winner: 'creator' | 'opponent' | 'tie'; creatorShows: string; opponentShows: string } | null;
  expiresAt: number;
}

// One shared copy of the duel list for every card in the chat.
const cache = new Map<string, ClientDuel>();
const listeners = new Set<() => void>();
let loaded: Promise<void> | null = null;
let skew = 0;
const emit = () => listeners.forEach((fn) => fn());
export function rememberDuel(d: ClientDuel) {
  cache.set(d.id, d);
  emit();
}
function loadOnce() {
  loaded ??= apiRequest<{ duels: ClientDuel[]; now: number }>('/api/chat/duels')
    .then((r) => {
      skew = r.now - Date.now();
      r.duels.forEach((d) => cache.set(d.id, d));
      emit();
    })
    .catch(() => {
      loaded = null;
    });
  return loaded;
}
if (typeof window !== 'undefined') {
  window.addEventListener('duels:update', (e) => rememberDuel((e as CustomEvent<ClientDuel>).detail));
}

const usd = (n: number) => `$${n.toFixed(2)}`;

export default function ChatDuelCard({
  message,
  user,
  onRequireAuth,
  onUserUpdate,
}: {
  message: ChatMessage;
  user: ClientUser | null | undefined;
  onRequireAuth: () => void;
  onUserUpdate: (u: ClientUser) => void;
}) {
  const duelId = String((message.meta as { duelId?: string } | undefined)?.duelId || '');
  const [duel, setDuel] = useState<ClientDuel | null>(cache.get(duelId) ?? null);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const sync = () => setDuel(cache.get(duelId) ?? null);
    listeners.add(sync);
    void loadOnce().then(sync);
    return () => {
      listeners.delete(sync);
    };
  }, [duelId]);

  useEffect(() => {
    if (duel?.status !== 'open') return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [duel?.status]);

  if (!duel) {
    return (
      <div className="rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2 text-[11px] text-slate-500" data-testid="chat-duel-card">
        {message.text}
      </div>
    );
  }

  const game = DUEL_GAMES.find((g) => g.id === duel.game)!;
  const left = Math.max(0, Math.ceil((duel.expiresAt - (now + skew)) / 1000));
  const open = duel.status === 'open' && left > 0;
  const mine = Boolean(user && user.id === duel.creatorId);
  const forSomeoneElse = Boolean(duel.targetName && user && user.username.toLowerCase() !== duel.targetName.toLowerCase());

  const act = async (path: string, body?: unknown) => {
    if (!user) return onRequireAuth();
    setBusy(true);
    setError('');
    try {
      const r = await apiRequest<{ duel: ClientDuel; user?: ClientUser }>(path, { method: 'POST', body: body ? JSON.stringify(body) : undefined });
      rememberDuel(r.duel);
      if (r.user) onUserUpdate(r.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const winnerName = duel.result
    ? duel.result.winner === 'tie'
      ? null
      : duel.result.winner === 'creator'
        ? duel.creatorName
        : duel.opponentName
    : null;

  return (
    <div className="rounded-xl border border-indigo-500/35 bg-indigo-500/[0.06] p-3 space-y-2 text-[11px]" data-testid="chat-duel-card">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
          <Swords className="w-3.5 h-3.5 text-indigo-500" /> {duel.gameName}
        </span>
        <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">Pot {usd(duel.potUsd)}</span>
      </div>
      <p className="text-slate-700 dark:text-slate-300">
        <b>@{duel.creatorName}</b>
        {duel.targetName ? <> challenges <b>@{duel.targetName}</b></> : ' wants a duel'} for {usd(duel.stakeUsd)} each.
        {duel.creatorPick && duel.game === 'coin' && ` They picked ${duel.creatorPick}.`}
      </p>

      {duel.status === 'done' && duel.result && (
        <div className="rounded-lg bg-white/70 dark:bg-night-950 px-2 py-1.5 space-y-0.5">
          <div className="text-slate-700 dark:text-slate-300">@{duel.creatorName}: {duel.result.creatorShows}</div>
          <div className="text-slate-700 dark:text-slate-300">@{duel.opponentName}: {duel.result.opponentShows}</div>
          <div className="font-bold text-slate-900 dark:text-white">
            {winnerName ? `@${winnerName} wins ${usd(duel.potUsd)}` : "It's a tie. Both stakes went back."}
          </div>
        </div>
      )}
      {duel.status === 'cancelled' && <div className="text-slate-500">Cancelled. The stake went back.</div>}
      {(duel.status === 'expired' || (duel.status === 'open' && left === 0)) && <div className="text-slate-500">Nobody accepted in time. The stake went back.</div>}

      {open && (
        <div className="space-y-1.5">
          <div className="text-slate-500">{game.text} {left}s left.</div>
          {mine ? (
            <button type="button" disabled={busy} onClick={() => void act(`/api/chat/duels/${duel.id}/cancel`)} className="w-full rounded-lg border border-slate-300 dark:border-white/15 py-1.5 font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50 cursor-pointer">
              Cancel and get my stake back
            </button>
          ) : forSomeoneElse ? (
            <div className="text-slate-500">Only @{duel.targetName} can accept.</div>
          ) : duel.game === 'rps' ? (
            <div className="grid grid-cols-3 gap-1.5">
              {game.picks.map((p, i) => (
                <button key={p} type="button" disabled={busy} onClick={() => void act(`/api/chat/duels/${duel.id}/accept`, { pick: i })} className="rounded-lg bg-indigo-500 hover:bg-indigo-400 py-1.5 font-bold text-white disabled:opacity-50 cursor-pointer">
                  {p}
                </button>
              ))}
            </div>
          ) : (
            <button type="button" disabled={busy} onClick={() => void act(`/api/chat/duels/${duel.id}/accept`)} className="w-full rounded-lg bg-indigo-500 hover:bg-indigo-400 py-1.5 font-bold text-white disabled:opacity-50 cursor-pointer">
              Accept for {usd(duel.stakeUsd)}
              {duel.game === 'coin' && duel.creatorPick ? ` (you get ${duel.creatorPick === 'Heads' ? 'Tails' : 'Heads'})` : ''}
            </button>
          )}
        </div>
      )}
      {error && <div className="text-red-600 dark:text-red-400">{error}</div>}
    </div>
  );
}
