import { useEffect, useRef, useState } from 'react';
import { Eye, Radio, Square, Tv, Volume2, VolumeX, X } from 'lucide-react';
import type { ClientUser } from '../types';
import { PlayerAvatar } from './PlayerAvatar';
import {
  adminStopStream,
  clearStreamNotice,
  currentGameName,
  goLive,
  leaveStream,
  regionCropSupported,
  stopHosting,
  streamingSupported,
  useLiveStreams,
  watchStream,
  type LiveStreamSummary,
} from '../lib/liveStreamClient';

function sinceLabel(startedAt: number, now: number) {
  const m = Math.max(0, Math.floor((now - startedAt) / 60000));
  if (m < 1) return 'just started';
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

function StreamVideo({ media, muted }: { media: MediaStream | null; muted: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== media) ref.current.srcObject = media;
  }, [media]);
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className="h-full w-full bg-black object-contain"
    />
  );
}

/** The live streams screen of the chat room: who is live, the player, and Go live for permitted users. */
export function LiveStreamsPanel({
  user,
  onRequireAuth,
  className = '',
  showHeader = true,
}: {
  user: ClientUser | null;
  onRequireAuth?: () => void;
  className?: string;
  /** Off when the panel sits under the chat's own tabs. */
  showHeader?: boolean;
}) {
  const live = useLiveStreams();
  const [now, setNow] = useState(Date.now());
  const [muted, setMuted] = useState(true);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  const watching = live.watch;
  const watchingStream = watching ? live.streams.find((s) => s.id === watching.streamId) : undefined;
  const isAdmin = Boolean(user?.isAdmin);
  const canGoLive = Boolean(user && live.canStream);

  const startLive = async () => {
    setError('');
    setBusy(true);
    try {
      await goLive({ title });
      setTitle('');
    } catch (err) {
      const name = (err as { name?: string })?.name;
      setError(name === 'NotAllowedError' ? 'Sharing was cancelled.' : err instanceof Error ? err.message : 'Could not go live.');
    } finally {
      setBusy(false);
    }
  };

  const onWatch = (s: LiveStreamSummary) => {
    if (!user) {
      onRequireAuth?.();
      return;
    }
    setMuted(true);
    watchStream(s.id);
  };

  const stopAsAdmin = async (id: string) => {
    setError('');
    try {
      await adminStopStream(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not end that stream.');
    }
  };

  const gameOpen = Boolean(currentGameName());

  return (
    <section
      aria-label="Live streams"
      className={`flex min-h-0 flex-col bg-[var(--valence-bg)] text-[var(--valence-text)] dark:bg-night-925 dark:text-mist-50 ${className}`}
    >
      {showHeader && (
      <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[var(--wallet-border)] px-3.5 dark:border-night-850">
        <div className="flex items-center gap-2">
          <Tv className="h-4 w-4 text-rose-500" aria-hidden="true" />
          <h2 className="text-sm font-semibold">Live streams</h2>
          {live.streams.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-rose-600 dark:text-rose-300">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-500" aria-hidden="true" />
              {live.streams.length} live
            </span>
          )}
        </div>
        <span className="text-[10px] text-slate-500 dark:text-mist-400">HourDrop streams only</span>
      </div>
      )}

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3">
        {live.notice && (
          <div className="flex items-start justify-between gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11.5px] text-amber-800 dark:text-amber-200">
            <span>{live.notice}</span>
            <button type="button" onClick={clearStreamNotice} aria-label="Dismiss" className="cursor-pointer opacity-70 hover:opacity-100">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        {error && <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11.5px] text-red-700 dark:text-red-300">{error}</p>}

        {watching && (
          <div className="overflow-hidden rounded-xl border border-[var(--wallet-border)] bg-black dark:border-night-850" data-testid="stream-player">
            <div className="relative aspect-video w-full">
              {watching.status === 'playing' ? (
                <StreamVideo media={watching.media} muted={muted} />
              ) : (
                <div className="flex h-full w-full items-center justify-center p-4 text-center text-xs text-mist-300">
                  {watching.status === 'connecting' ? 'Connecting to the stream…' : watching.message || 'The stream ended.'}
                </div>
              )}
              <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                <Radio className="h-3 w-3" aria-hidden="true" /> Live
              </span>
              <div className="absolute right-2 top-2 flex gap-1.5">
                {watching.status === 'playing' && (
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    className="cursor-pointer rounded-md bg-black/60 p-1.5 text-white hover:bg-black/80"
                    aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
                  >
                    {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                  </button>
                )}
                <button
                  type="button"
                  onClick={leaveStream}
                  className="cursor-pointer rounded-md bg-black/60 p-1.5 text-white hover:bg-black/80"
                  aria-label="Close stream"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            {watchingStream && (
              <div className="flex items-center justify-between gap-2 bg-[var(--valence-surface)] px-3 py-2 dark:bg-night-900">
                <div className="min-w-0 leading-tight">
                  <p className="truncate text-xs font-semibold">{watchingStream.title}</p>
                  <p className="truncate text-[10.5px] text-slate-500 dark:text-mist-400">
                    {watchingStream.hostUsername} · {watchingStream.game} · {watchingStream.viewerCount} watching
                  </p>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => void stopAsAdmin(watchingStream.id)}
                    className="shrink-0 cursor-pointer rounded-md border border-red-500/40 px-2 py-1 text-[10.5px] font-semibold text-red-600 hover:bg-red-500/10 dark:text-red-300"
                  >
                    End stream
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {live.host && (
          <div className="space-y-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" aria-hidden="true" />
                {live.host.status === 'live' ? `You are live · ${live.host.viewers} watching` : 'Starting your stream…'}
              </span>
              <button
                type="button"
                onClick={() => stopHosting()}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-500"
              >
                <Square className="h-3 w-3" /> End stream
              </button>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-mist-300">
              {live.host.cropped
                ? 'Viewers see only the game window.'
                : 'Viewers see the whole tab you shared, including anything on screen like balances.'}
            </p>
          </div>
        )}

        {canGoLive && !live.host && (
          <div className="space-y-2 rounded-xl border border-[var(--wallet-border)] bg-[var(--valence-inset)] p-3 dark:border-night-850 dark:bg-night-900">
            <p className="text-xs font-semibold">Go live</p>
            {streamingSupported() ? (
              <>
                <p className="text-[11px] text-slate-600 dark:text-mist-300">
                  {gameOpen
                    ? regionCropSupported()
                      ? 'Your browser will ask to share this tab. Viewers see only the open game.'
                      : 'Your browser will ask to share this tab. This browser shares the whole tab, so balances on screen show too. Chrome or Edge share only the game.'
                    : 'Open a game first, then go live from its window, or go live now to share this tab.'}
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={title}
                    maxLength={60}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Stream title (optional)"
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-rose-400 focus:outline-none dark:border-[var(--hd-line)] dark:bg-night-950 dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void startLive()}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                  >
                    <Radio className="h-3.5 w-3.5" /> Go live
                  </button>
                </div>
              </>
            ) : (
              <p className="text-[11px] text-slate-600 dark:text-mist-300">Going live works in Chrome or Edge on a computer. You can still watch here.</p>
            )}
          </div>
        )}

        {live.streams.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--wallet-border)] px-4 py-8 text-center dark:border-night-800">
            <Tv className="mx-auto h-7 w-7 text-slate-400 dark:text-mist-500" aria-hidden="true" />
            <p className="mt-2 text-xs font-semibold">No one is live right now</p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-mist-400">Game streams from HourDrop show here when they start.</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {live.streams.map((s) => {
              const mine = s.id === live.host?.streamId;
              const active = s.id === watching?.streamId;
              const full = s.viewerCount >= s.maxViewers && !active;
              return (
                <li
                  key={s.id}
                  className={`flex items-center gap-2.5 rounded-xl border p-2.5 ${
                    active ? 'border-rose-500/50 bg-rose-500/10' : 'border-[var(--wallet-border)] bg-[var(--valence-surface)] dark:border-night-850 dark:bg-night-900'
                  }`}
                >
                  <PlayerAvatar username={s.hostUsername} avatarUrl={s.hostAvatarUrl} size="sm" />
                  <div className="min-w-0 flex-1 leading-tight">
                    <p className="truncate text-xs font-semibold">{s.title}</p>
                    <p className="truncate text-[10.5px] text-slate-500 dark:text-mist-400">
                      {s.hostUsername} · {s.game} · {sinceLabel(s.startedAt, now)}
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[10px] text-slate-500 dark:text-mist-400">
                    <Eye className="h-3 w-3" aria-hidden="true" /> {s.viewerCount}
                  </span>
                  {mine ? (
                    <span className="shrink-0 rounded-md bg-rose-600 px-2 py-1 text-[10.5px] font-semibold text-white">Yours</span>
                  ) : (
                    <button
                      type="button"
                      disabled={active || full}
                      onClick={() => onWatch(s)}
                      className="shrink-0 cursor-pointer rounded-md bg-rose-600 px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-rose-500 disabled:cursor-default disabled:opacity-50"
                    >
                      {active ? 'Watching' : full ? 'Full' : 'Watch'}
                    </button>
                  )}
                  {isAdmin && !mine && (
                    <button
                      type="button"
                      onClick={() => void stopAsAdmin(s.id)}
                      className="shrink-0 cursor-pointer rounded-md border border-red-500/40 p-1 text-red-600 hover:bg-red-500/10 dark:text-red-300"
                      aria-label={`End ${s.hostUsername}'s stream`}
                      title="End this stream"
                    >
                      <Square className="h-3 w-3" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Small floating badge while you are streaming, so the stream is never forgotten. */
export function LiveBroadcastPill() {
  const live = useLiveStreams();
  if (!live.host) return null;
  return (
    <div className="fixed bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] left-3 z-[70] flex items-center gap-2 rounded-full border border-rose-500/50 bg-night-950/95 py-1 pl-3 pr-1 text-[11px] font-semibold text-white shadow-lg lg:bottom-4">
      <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" aria-hidden="true" />
      <span>{live.host.status === 'live' ? `LIVE · ${live.host.viewers} watching` : 'Starting…'}</span>
      <button
        type="button"
        onClick={() => stopHosting()}
        className="cursor-pointer rounded-full bg-rose-600 px-2.5 py-1 text-[10.5px] hover:bg-rose-500"
      >
        End
      </button>
    </div>
  );
}

/** Go live button for a game window's header. Shown only to admin and players admin allowed. */
export function GoLiveButton({ game }: { game: string }) {
  const live = useLiveStreams();
  const [error, setError] = useState('');
  if (!live.canStream || !streamingSupported()) return null;
  if (live.host) {
    return (
      <button
        type="button"
        onClick={() => stopHosting()}
        className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-rose-600 px-2.5 text-xs font-semibold text-white hover:bg-rose-500"
        title="End your live stream"
      >
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" aria-hidden="true" />
        <span className="hidden sm:inline">LIVE · {live.host.viewers}</span>
        <span className="sm:hidden">End</span>
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => {
        setError('');
        void goLive({ game }).catch((err) => {
          const name = (err as { name?: string })?.name;
          if (name !== 'NotAllowedError') setError(err instanceof Error ? err.message : 'Could not go live.');
        });
      }}
      className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-rose-500/45 px-2.5 text-xs font-semibold text-rose-600 hover:bg-rose-500/10 dark:text-rose-300"
      title={error || 'Stream this game to the chat room'}
      aria-label="Go live with this game"
    >
      <Radio className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">{error ? 'Try again' : 'Go live'}</span>
    </button>
  );
}
