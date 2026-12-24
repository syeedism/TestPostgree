import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';

interface BotTable {
  id: string;
  name: string;
  kind: 'cash' | 'tournament' | 'mtt';
  status: string;
  players: number;
  maxPlayers: number;
  bots: number;
}

interface Bot {
  id: string;
  username: string;
  avatarUrl: string;
  chips: number;
  styleName: string;
  custom: boolean;
  playing: boolean;
}

interface Overview {
  bots: Bot[];
  styles: string[];
  totalBots: number;
  freeBots: number;
  houseCashResult: number;
  tables: BotTable[];
}

const KIND = { cash: 'Cash', tournament: 'Sit & Go', mtt: 'Tournament' };

export function AdminPokerBots() {
  const [data, setData] = useState<Overview | null>(null);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [chips, setChips] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, { username?: string; chips?: string }>>({});
  const [fresh, setFresh] = useState({ username: '', chips: '', styleName: '' });

  const load = useCallback(async () => {
    try {
      setData(await apiRequest<Overview>('/api/poker/admin/bots'));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not load bots.');
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(timer);
  }, [load]);

  const act = async (action: 'assign' | 'remove', targetId: string, count?: number) => {
    setBusy(true);
    setMessage('');
    try {
      const res = await apiRequest<Overview & { added?: number; removed?: number }>(`/api/poker/admin/bots/${action}`, {
        method: 'POST',
        body: JSON.stringify({ targetId, count, chips: Number(chips[targetId]) || undefined }),
      });
      setData(res);
      setMessage(action === 'assign' ? `${res.added} bot(s) added.` : `${res.removed} bot(s) leaving.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const change = async (action: 'update' | 'create' | 'delete', body: object, done: () => void) => {
    setBusy(true);
    setMessage('');
    try {
      setData(await apiRequest<Overview>(`/api/poker/admin/bots/${action}`, { method: 'POST', body: JSON.stringify(body) }));
      setMessage(action === 'create' ? 'Bot created.' : action === 'delete' ? 'Bot deleted.' : 'Bot saved.');
      done();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };
  const field = 'rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1 text-xs';

  if (!data) return <p className="text-xs text-slate-500">{message || 'Loading poker bots…'}</p>;

  return (
    <div className="bg-white dark:bg-[#1A1815] border border-slate-200 dark:border-slate-800/80 rounded-xl p-4 space-y-3">
      <div>
        <h3 className="text-sm font-bold">Poker Bots</h3>
        <p className="text-xs text-slate-500">
          {data.freeBots} of {data.totalBots} free. Players see BOT after every bot name. Cash-table result for the house:{' '}
          <span className={data.houseCashResult < 0 ? 'text-rose-500' : 'text-emerald-500'}>
            {data.houseCashResult.toFixed(2)} USDT
          </span>
        </p>
      </div>
      {message && <p className="text-xs text-amber-600 dark:text-amber-400">{message}</p>}
      {data.tables.length === 0 && <p className="text-xs text-slate-500">No open tables or tournaments.</p>}
      {data.tables.map((t) => (
        <div key={t.id} className="flex flex-wrap items-center gap-2 border-t border-slate-100 dark:border-slate-800 pt-2">
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold">{t.name}</div>
            <div className="text-[11px] text-slate-500">
              {KIND[t.kind]} · {t.status} · {t.players}/{t.maxPlayers} players · {t.bots} bots
            </div>
          </div>
          <input
            type="number"
            min={1}
            max={data.totalBots}
            value={counts[t.id] ?? '3'}
            onChange={(e) => setCounts({ ...counts, [t.id]: e.target.value })}
            aria-label={`Bots for ${t.name}`}
            className="w-16 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1 text-xs"
          />
          <input
            type="number"
            min={0}
            value={chips[t.id] ?? ''}
            placeholder="Chips each"
            onChange={(e) => setChips({ ...chips, [t.id]: e.target.value })}
            aria-label={`Chips per bot for ${t.name}`}
            className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1 text-xs"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void act('assign', t.id, Number(counts[t.id] ?? '3'))}
            className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
          >
            Add
          </button>
          <button
            type="button"
            disabled={busy || t.bots === 0}
            onClick={() => void act('remove', t.id)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1 text-xs disabled:opacity-40"
          >
            Remove bots
          </button>
        </div>
      ))}

      <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2">
        <h4 className="text-sm font-bold">Bot players</h4>
        <p className="text-xs text-slate-500">
          Cash is what a bot sits down with at a cash table (0 = the table's usual amount). With real players seated it
          stays within the table's buy-in limits. Every name ends in BOT. Changes apply the next time a bot sits down.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={fresh.username}
            onChange={(e) => setFresh({ ...fresh, username: e.target.value })}
            placeholder="New bot username"
            maxLength={20}
            className={`${field} flex-1 min-w-[9rem]`}
          />
          <input
            type="number"
            min={0}
            value={fresh.chips}
            onChange={(e) => setFresh({ ...fresh, chips: e.target.value })}
            placeholder="Cash"
            className={`${field} w-24`}
          />
          <select
            value={fresh.styleName || data.styles[0]}
            onChange={(e) => setFresh({ ...fresh, styleName: e.target.value })}
            aria-label="Playing style"
            className={field}
          >
            {data.styles.map((s) => (
              <option key={s} value={s} className="text-black">
                {s}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy || !fresh.username.trim()}
            onClick={() =>
              void change(
                'create',
                { username: fresh.username, chips: Number(fresh.chips) || 0, styleName: fresh.styleName },
                () => setFresh({ username: '', chips: '', styleName: fresh.styleName })
              )
            }
            className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
          >
            Create bot
          </button>
        </div>
        {data.bots.map((b) => {
          const draft = drafts[b.id];
          const clear = () => setDrafts((d) => ({ ...d, [b.id]: {} }));
          return (
            <div key={b.id} className="flex flex-wrap items-center gap-2">
              <img src={b.avatarUrl} alt="" className="w-7 h-7 rounded-full" />
              <input
                value={draft?.username ?? b.username.replace(/ BOT$/, '')}
                onChange={(e) => setDrafts((d) => ({ ...d, [b.id]: { ...d[b.id], username: e.target.value } }))}
                aria-label={`Username of ${b.username}`}
                maxLength={20}
                className={`${field} flex-1 min-w-[8rem]`}
              />
              <span className="text-[10px] font-bold text-slate-500">BOT</span>
              <input
                type="number"
                min={0}
                value={draft?.chips ?? String(b.chips)}
                onChange={(e) => setDrafts((d) => ({ ...d, [b.id]: { ...d[b.id], chips: e.target.value } }))}
                aria-label={`Cash of ${b.username}`}
                className={`${field} w-24`}
              />
              <span className="w-14 text-[11px] text-slate-500">{b.playing ? 'playing' : 'free'}</span>
              <button
                type="button"
                disabled={busy || (draft?.username === undefined && draft?.chips === undefined)}
                onClick={() =>
                  void change(
                    'update',
                    { id: b.id, username: draft?.username, chips: draft?.chips === undefined ? undefined : Number(draft.chips) },
                    clear
                  )
                }
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1 text-xs disabled:opacity-40"
              >
                Save
              </button>
              {b.custom && (
                <button
                  type="button"
                  disabled={busy || b.playing}
                  onClick={() => void change('delete', { id: b.id }, clear)}
                  className="text-xs text-rose-500 disabled:opacity-40"
                >
                  Delete
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
