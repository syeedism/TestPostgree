import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import type { ChatMessage, ClientUser } from '../types';

type Game = 'race' | 'chest' | 'wheel';
interface LiveGame {
  id: string;
  endsAt: number;
  entries: { userId: string; username: string; option: number }[];
}
interface Result {
  cancelled?: boolean;
  winningOption?: number;
  shareUsd?: number;
  winners: string[];
  players: { username: string; option: number }[];
}

const NAMES: Record<Game, string> = { race: 'Rocket Race', chest: 'Treasure Chests', wheel: 'Lucky Wheel' };
const COLORS = ['#10b981', '#6366f1', '#f59e0b', '#ef4444', '#06b6d4', '#ec4899', '#84cc16', '#8b5cf6'];
const CSS = `
@keyframes cg-bob{0%,100%{transform:translateY(-2px)}50%{transform:translateY(2px)}}
@keyframes cg-shake{0%,80%,100%{transform:rotate(0)}85%{transform:rotate(-8deg)}92%{transform:rotate(8deg)}}
@keyframes cg-pop{0%{transform:translateY(8px) scale(.3);opacity:0}100%{transform:translateY(-6px) scale(1.2);opacity:1}}
`;

export default function ChatGameCard({
  message,
  user,
  onRequireAuth,
}: {
  message: ChatMessage;
  user: ClientUser | null | undefined;
  onRequireAuth: () => void;
}) {
  const meta = (message.meta || {}) as { gameId?: string; game?: Game; prizeUsd?: number; result?: Result };
  const game: Game = meta.game && NAMES[meta.game] ? meta.game : 'race';
  const [live, setLive] = useState<LiveGame | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [skew, setSkew] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const result = meta.result || null;

  useEffect(() => {
    const take = (data: { games: LiveGame[]; now: number }) => {
      setLive(data.games.find((g) => g.id === meta.gameId) || null);
      setSkew(data.now - Date.now());
      setLoaded(true);
    };
    const onList = (e: Event) => take((e as CustomEvent).detail);
    window.addEventListener('chatgames:list', onList);
    if (!meta.result) {
      apiRequest<{ games: LiveGame[]; now: number }>('/api/chat/games').then(take).catch(() => {});
    }
    return () => {
      window.removeEventListener('chatgames:list', onList);
    };
  }, [meta.gameId, meta.result]);

  useEffect(() => {
    if (result || !live) return;
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [result, live]);

  // The animation plays from the start position once the result is known.
  const [played, setPlayed] = useState(false);
  useEffect(() => {
    if (!result) return;
    const t = window.setTimeout(() => setPlayed(true), 80);
    return () => window.clearTimeout(t);
  }, [result]);

  const entries = result ? result.players : live?.entries || [];
  const mine = user && live ? live.entries.find((e) => e.userId === user.id) : undefined;
  const secondsLeft = live ? Math.max(0, Math.ceil((live.endsAt - now - skew) / 1000)) : 0;
  const open = !result && Boolean(live) && secondsLeft > 0;

  const join = async (option: number) => {
    if (!user) return onRequireAuth();
    setBusy(true);
    setError('');
    try {
      await apiRequest(`/api/chat/games/${meta.gameId}/join`, { method: 'POST', body: JSON.stringify({ option }) });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not join.');
    } finally {
      setBusy(false);
    }
  };

  const canPick = open && !mine && !busy && !user?.isAdmin;
  const count = (option: number) => entries.filter((e) => e.option === option).length;
  const won = (option: number) => Boolean(result) && result!.winningOption === option;

  // Wheel: one slice per player (at most 24 drawn; the winner is always among them).
  const winnerIndex = result?.winningOption ?? -1;
  const shown = Math.min(entries.length, 24);
  const slot = winnerIndex >= 0 ? winnerIndex % Math.max(1, shown) : 0;
  const slice = 360 / Math.max(1, shown);
  const spin = result && played ? 360 * 6 - (slot + 0.5) * slice : 0;

  return (
    <div className="rounded-2xl border border-emerald-500/40 bg-slate-900 text-white p-3 space-y-2">
      <style>{CSS}</style>
      <div className="flex items-center justify-between text-xs font-bold">
        <span>{NAMES[game]}</span>
        <span className="text-emerald-400">${Number(meta.prizeUsd || 0).toFixed(2)} USDT</span>
      </div>

      {game === 'race' && (
        <div className="space-y-1">
          {[0, 1, 2, 3].map((i) => (
            <button key={i} type="button" disabled={!canPick} onClick={() => void join(i)}
              className={`relative block w-full h-8 rounded-lg bg-slate-800 overflow-hidden text-left ${mine?.option === i ? 'ring-2 ring-emerald-400' : ''}`}>
              <span className="absolute right-2 top-1.5 text-sm">🏁</span>
              <span className="absolute top-1" style={{
                left: result && !result.cancelled && played ? (won(i) ? '82%' : `${45 + ((i * 17) % 25)}%`) : '4%',
                transition: `left ${won(i) ? 3.2 : 3.6 + i * 0.2}s cubic-bezier(.45,.05,.3,1)`,
              }}>
                <span className="inline-block" style={{ animation: 'cg-bob .6s ease-in-out infinite', animationDelay: `${i * 0.13}s` }}>
                  <span className="inline-block rotate-45">🚀</span>
                </span>
              </span>
              <span className="absolute right-8 top-2 text-[10px] font-bold" style={{ color: COLORS[i] }}>{count(i)}</span>
            </button>
          ))}
        </div>
      )}

      {game === 'chest' && (
        <div className="grid grid-cols-3 gap-1.5">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <button key={i} type="button" disabled={!canPick} onClick={() => void join(i)}
              className={`h-16 rounded-lg bg-slate-800 flex flex-col items-center justify-center ${mine?.option === i ? 'ring-2 ring-emerald-400' : ''} ${result && !won(i) ? 'opacity-40' : ''}`}>
              <span className="text-2xl inline-block" style={{
                animation: won(i) ? 'cg-pop .8s ease-out both' : open ? 'cg-shake 2.4s ease-in-out infinite' : undefined,
                animationDelay: won(i) ? '0s' : `${i * 0.3}s`,
              }}>{won(i) ? '💰' : '🧰'}</span>
              <span className="text-[10px] text-slate-400">{count(i)} picked</span>
            </button>
          ))}
        </div>
      )}

      {game === 'wheel' && (
        <div className="flex flex-col items-center gap-1.5">
          <div className="relative w-32 h-32">
            <span className="absolute left-1/2 -translate-x-1/2 -top-2 z-10 text-amber-400">▼</span>
            <div className="w-full h-full rounded-full border-4 border-slate-700" style={{
              background: shown
                ? `conic-gradient(${Array.from({ length: shown }, (_, i) => `${COLORS[i % COLORS.length]} ${i * slice}deg ${(i + 1) * slice}deg`).join(',')})`
                : '#1e293b',
              transform: `rotate(${spin}deg)`,
              transition: 'transform 4s cubic-bezier(.15,.7,.15,1)',
            }} />
          </div>
          {canPick && (
            <button type="button" onClick={() => void join(0)} className="px-5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold">
              Join spin
            </button>
          )}
        </div>
      )}

      <div className="text-[11px] text-slate-300">
        {result ? (
          result.cancelled ? 'This game was cancelled.'
            : result.winners.length ? (
              <span className="text-emerald-400 font-bold">
                🏆 {result.winners.slice(0, 6).join(', ')}{result.winners.length > 6 ? ` +${result.winners.length - 6}` : ''} won ${Number(result.shareUsd || 0).toFixed(2)}{result.winners.length > 1 ? ' each' : ''}
              </span>
            ) : 'Nobody played this time.'
        ) : open ? (
          <>
            {mine ? "You're in. Good luck!" : user?.isAdmin ? 'Admins cannot play.' : game === 'wheel' ? 'Free to join.' : 'Tap one to play. Free.'}
            {' '}· {entries.length} playing · {secondsLeft}s left
          </>
        ) : loaded ? (live ? 'Drawing…' : 'This game has ended.') : 'Loading…'}
      </div>
      {error && <div className="text-[11px] text-rose-400">{error}</div>}
    </div>
  );
}
