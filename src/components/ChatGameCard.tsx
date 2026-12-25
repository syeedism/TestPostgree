import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import type { ChatMessage, ClientUser } from '../types';
import { CHAT_GAMES, type ChatGameKind } from '../../server/chatGamesCore';
import ChatGamePicks, { type PickGame } from './ChatGamePicks';

type Game = ChatGameKind;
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

const FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
const SPOTS = ['Left', 'Middle', 'Right'];
const COLORS = ['#10b981', '#6366f1', '#f59e0b', '#ef4444', '#06b6d4', '#ec4899', '#84cc16', '#8b5cf6'];
const CSS = `
@keyframes cg-bob{0%,100%{transform:translateY(-2px)}50%{transform:translateY(2px)}}
@keyframes cg-shake{0%,80%,100%{transform:rotate(0)}85%{transform:rotate(-8deg)}92%{transform:rotate(8deg)}}
@keyframes cg-flip{from{transform:rotateY(0)}to{transform:rotateY(360deg)}}
@keyframes cg-toss{0%{transform:translateY(0) rotateY(0)}50%{transform:translateY(-26px) rotateY(900deg)}100%{transform:translateY(0) rotateY(1800deg)}}
@keyframes cg-roll{0%{transform:translateX(-70px) rotate(0)}70%{transform:translateX(12px) rotate(680deg)}100%{transform:translateX(0) rotate(720deg)}}
@keyframes cg-drop{0%{top:0;left:50%}20%{left:38%}40%{left:60%}60%{left:42%}80%{left:var(--x)}100%{top:80%;left:var(--x)}}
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
  const meta = (message.meta || {}) as { gameId?: string; game?: Game; prizeUsd?: number; entryFeeUsd?: number; result?: Result };
  const game: Game = meta.game && CHAT_GAMES[meta.game] ? meta.game : 'race';
  const [live, setLive] = useState<LiveGame | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [skew, setSkew] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const result = meta.result || null;
  const fee = Number(meta.entryFeeUsd || 0);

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
    // Real money: one extra tap so nobody pays by accident.
    if (fee && !window.confirm(`Join for $${fee.toFixed(2)} USDT from your main wallet?`)) return;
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

  const revealed = Boolean(result) && !result!.cancelled && (result!.winningOption ?? -1) >= 0;
  const target = revealed ? result!.winningOption! : -1;
  // The keeper always dives the wrong way.
  const keeper = revealed && played ? (target + 1) % 3 : 1;
  const pickRing = (i: number) => `${mine?.option === i ? 'ring-2 ring-emerald-400' : ''} ${revealed && !won(i) ? 'opacity-40' : won(i) ? 'ring-2 ring-amber-400' : ''}`;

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
        <span>{CHAT_GAMES[game].name}</span>
        <span className="text-emerald-400">${(Number(meta.prizeUsd || 0) + fee * entries.length).toFixed(2)} USDT{fee ? ` · entry $${fee.toFixed(2)}` : ' · free'}</span>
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

      {game === 'coin' && (
        <div className="space-y-2">
          <div className="h-20 flex items-end justify-center" style={{ perspective: 400 }}>
            <span className="w-12 h-12 mb-1 rounded-full bg-amber-400 border-4 border-amber-200 text-slate-900 font-black text-lg flex items-center justify-center"
              style={{ animation: revealed ? 'cg-toss 2.4s cubic-bezier(.3,.6,.4,1) both' : open ? 'cg-flip 2.2s linear infinite' : undefined }}>
              {revealed ? (target === 0 ? 'H' : 'T') : '?'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {['Heads', 'Tails'].map((label, i) => (
              <button key={label} type="button" disabled={!canPick} onClick={() => void join(i)}
                className={`py-2 rounded-lg bg-slate-800 text-xs font-bold ${pickRing(i)}`}>
                {label} <span className="text-slate-400">· {count(i)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {game === 'dice' && (
        <div className="space-y-2">
          <div className="h-16 flex items-center justify-center overflow-hidden">
            <span className="text-6xl leading-none inline-block" style={{ animation: revealed ? 'cg-roll 2.2s ease-out both' : open ? 'cg-shake 1.8s ease-in-out infinite' : undefined }}>
              {revealed ? FACES[target] : '🎲'}
            </span>
          </div>
          <div className="grid grid-cols-6 gap-1">
            {FACES.map((face, i) => (
              <button key={face} type="button" disabled={!canPick} onClick={() => void join(i)}
                className={`py-1 rounded-lg bg-slate-800 ${pickRing(i)}`}>
                <span className="block text-2xl leading-none">{face}</span>
                <span className="text-[10px] text-slate-400">{count(i)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {game === 'penalty' && (
        <div className="relative h-28 rounded-lg border-2 border-b-0 border-slate-300 bg-emerald-900/40 overflow-hidden">
          <div className="grid grid-cols-3 h-16">
            {SPOTS.map((label, i) => (
              <button key={label} type="button" disabled={!canPick} onClick={() => void join(i)}
                className={`text-[10px] font-bold pt-1 self-stretch flex justify-center ${pickRing(i)}`}>
                {label} · {count(i)}
              </button>
            ))}
          </div>
          <span className="absolute top-7 text-2xl -translate-x-1/2 pointer-events-none" style={{ left: `${16.5 + keeper * 33.5}%`, transition: 'left .7s ease-out .25s' }}>🧤</span>
          <span className="absolute text-2xl -translate-x-1/2 pointer-events-none" style={{
            left: revealed && played ? `${16.5 + target * 33.5}%` : '50%',
            top: revealed && played ? '18%' : '68%',
            transform: `translateX(-50%) rotate(${revealed && played ? 720 : 0}deg)`,
            transition: 'all .9s cubic-bezier(.3,.7,.4,1) .2s',
          }}>⚽</span>
        </div>
      )}

      {game === 'plinko' && (
        <div className="space-y-1">
          <div className="relative h-28 rounded-lg bg-slate-800 overflow-hidden"
            style={{ backgroundImage: 'radial-gradient(#64748b 2px, transparent 2.5px)', backgroundSize: '20px 22px' }}>
            <span className="absolute w-4 h-4 -ml-2 rounded-full bg-amber-400" style={{
              left: '50%',
              top: 4,
              ['--x' as string]: `${10 + Math.max(0, target) * 20}%`,
              animation: revealed ? 'cg-drop 3s ease-in forwards' : open ? 'cg-bob .7s ease-in-out infinite' : undefined,
            }} />
          </div>
          <div className="grid grid-cols-5 gap-1">
            {[0, 1, 2, 3, 4].map((i) => (
              <button key={i} type="button" disabled={!canPick} onClick={() => void join(i)}
                className={`py-1.5 rounded-b-lg bg-slate-800 text-xs font-bold ${pickRing(i)}`}>
                {i + 1}
                <span className="block text-[10px] font-normal text-slate-400">{count(i)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {!['race', 'chest', 'wheel', 'coin', 'dice', 'penalty', 'plinko'].includes(game) && (
        <ChatGamePicks game={game as PickGame} target={target} played={played} open={open} canPick={canPick}
          mine={mine?.option} count={count} onPick={(i) => void join(i)} />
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
            {mine ? "You're in. Good luck!" : user?.isAdmin ? 'Admins cannot play.' : game === 'wheel' ? (fee ? `Entry $${fee.toFixed(2)}.` : 'Free to join.') : `Tap one to play. ${fee ? `Entry $${fee.toFixed(2)}.` : 'Free.'}`}
            {' '}· {entries.length} playing · {secondsLeft}s left
          </>
        ) : loaded ? (live ? 'Drawing…' : 'This game has ended.') : 'Loading…'}
      </div>
      {error && <div className="text-[11px] text-rose-400">{error}</div>}
    </div>
  );
}
