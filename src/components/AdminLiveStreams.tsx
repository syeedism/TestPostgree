import { useCallback, useEffect, useState } from 'react';
import { Radio, Square, Trash2, Tv, UserPlus } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { LiveStreamSummary } from '../lib/liveStreamClient';

interface Streamer {
  userId: string;
  username: string;
  grantedBy: string;
  grantedAt: number;
}

interface Overview {
  streamers: Streamer[];
  streams: LiveStreamSummary[];
  maxViewers: number;
}

/** Admin: who may go live in the chat room, and every stream that is live now. */
export function AdminLiveStreams() {
  const [data, setData] = useState<Overview | null>(null);
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await apiRequest<Overview>('/api/admin/streamers'));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not load live streams.');
    }
  }, []);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 8000);
    return () => window.clearInterval(t);
  }, [load]);

  const setPermission = async (body: { username?: string; userId?: string; allow: boolean }) => {
    setBusy(true);
    setMessage('');
    try {
      const r = await apiRequest<{ username: string; canStream: boolean }>('/api/admin/streamers', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setMessage(r.canStream ? `${r.username} can now go live.` : `${r.username} can no longer go live.`);
      if (body.allow) setUsername('');
      await load();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not change the permission.');
    } finally {
      setBusy(false);
    }
  };

  const stop = async (id: string) => {
    setBusy(true);
    setMessage('');
    try {
      await apiRequest(`/api/admin/streams/${encodeURIComponent(id)}/stop`, { method: 'POST' });
      await load();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not end that stream.');
    } finally {
      setBusy(false);
    }
  };

  const box = 'rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-night-900 p-4 space-y-3';

  return (
    <div className="space-y-4">
      <div className={box}>
        <div className="flex items-center gap-2">
          <Tv className="h-4 w-4 text-rose-500" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Live streams now</h3>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Streams play only on this site, in the chat room&apos;s Live screen. You can always go live from any game window.
          Each stream holds up to {data?.maxViewers ?? 20} viewers, because the streamer&apos;s own internet sends the video to each one.
        </p>
        {!data || data.streams.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">No one is live right now.</p>
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-white/[0.06]">
            {data.streams.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                    <Radio className="h-3.5 w-3.5 text-rose-500" /> {s.hostUsername}
                    <span className="truncate font-normal text-slate-500 dark:text-slate-400">· {s.title}</span>
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {s.game} · {s.viewerCount} watching · since {new Date(s.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void stop(s.id)}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-red-500/40 px-2.5 py-1.5 text-[11px] font-semibold text-red-600 hover:bg-red-500/10 disabled:opacity-50 dark:text-red-300"
                >
                  <Square className="h-3 w-3" /> End stream
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={box}>
        <div className="flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-amber-500" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Who can go live</h3>
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (username.trim()) void setPermission({ username: username.trim(), allow: true });
          }}
        >
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Player username"
            className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-amber-400 focus:outline-none dark:border-white/[0.1] dark:bg-night-950 dark:text-white"
          />
          <button
            type="submit"
            disabled={busy || !username.trim()}
            className="shrink-0 cursor-pointer rounded-lg bg-amber-400 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
          >
            Allow streaming
          </button>
        </form>
        {message && <p className="text-xs text-slate-600 dark:text-slate-300">{message}</p>}
        {!data || data.streamers.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">Only you can stream right now.</p>
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-white/[0.06]">
            {data.streamers.map((g) => (
              <li key={g.userId} className="flex items-center justify-between gap-3 py-2 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 dark:text-white">{g.username}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Allowed {new Date(g.grantedAt).toLocaleDateString()}</p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void setPermission({ userId: g.userId, allow: false })}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-white/[0.1] dark:text-slate-300 dark:hover:bg-white/[0.06]"
                >
                  <Trash2 className="h-3 w-3" /> Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
