import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import { CHAT_GAMES } from '../../server/chatGamesCore';

const NAMES: Record<string, string> = Object.fromEntries(Object.entries(CHAT_GAMES).map(([k, g]) => [k, g.name]));
interface Live {
  id: string;
  game: string;
  prizeUsd: number;
  entries: unknown[];
}

export default function AdminChatGames() {
  const [game, setGame] = useState('race');
  const [prize, setPrize] = useState('1');
  const [wager, setWager] = useState('1');
  const [fee, setFee] = useState('0');
  const [seconds, setSeconds] = useState('60');
  const [games, setGames] = useState<Live[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    const onList = (e: Event) => setGames((e as CustomEvent).detail.games);
    window.addEventListener('chatgames:list', onList);
    apiRequest<{ games: Live[] }>('/api/chat/games').then((d) => setGames(d.games)).catch(() => {});
    return () => window.removeEventListener('chatgames:list', onList);
  }, []);

  const run = async (path: string, body: unknown, ok: string) => {
    setBusy(true);
    setNote('');
    try {
      await apiRequest(path, { method: 'POST', body: JSON.stringify(body) });
      setNote(ok);
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Failed.');
    } finally {
      setBusy(false);
    }
  };

  const box = 'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white px-2 py-1.5 text-xs';

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-slate-900 dark:text-white">
      <h4 className="text-sm font-bold">Chat Room Games</h4>
      <form
        className="grid grid-cols-2 gap-2 text-[11px] font-semibold"
        onSubmit={(e) => {
          e.preventDefault();
          void run('/api/admin/chat/games', { game, prize_usd: Number(prize), wager_multiplier: Number(wager), seconds: Number(seconds), entry_fee_usd: Number(fee) }, 'Game posted in chat.');
        }}
      >
        <label>Game
          <select className={box} value={game} onChange={(e) => setGame(e.target.value)}>
            {Object.entries(NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label>Prize (USDT)
          <input className={box} type="number" min="0.05" step="0.01" value={prize} onChange={(e) => setPrize(e.target.value)} />
        </label>
        <label>Entry fee (USDT, 0 = free)
          <input className={box} type="number" min="0" step="0.01" value={fee} onChange={(e) => setFee(e.target.value)} />
        </label>
        <label>Wager (x, 0 = main wallet)
          <input className={box} type="number" min="0" step="1" value={wager} onChange={(e) => setWager(e.target.value)} />
        </label>
        <label>Time (seconds)
          <input className={box} type="number" min="20" max="600" value={seconds} onChange={(e) => setSeconds(e.target.value)} />
        </label>
        <button type="submit" disabled={busy} className="col-span-2 rounded-lg bg-emerald-500 text-slate-950 font-bold py-2 text-xs">
          Post game
        </button>
      </form>
      {games.map((g) => (
        <div key={g.id} className="flex items-center justify-between text-xs">
          <span>{NAMES[g.game]} · ${g.prizeUsd.toFixed(2)} · {g.entries.length} playing</span>
          <button type="button" disabled={busy} className="text-rose-500 font-bold"
            onClick={() => void run(`/api/admin/chat/games/${g.id}/cancel`, {}, 'Game cancelled.')}>
            Cancel
          </button>
        </div>
      ))}
      {note && <p className="text-xs">{note}</p>}
    </div>
  );
}
