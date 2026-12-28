import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Check, ChevronDown, ChevronUp, Crop, Eye, Gamepad2, Maximize, MessageCircle, PictureInPicture2, Radio, Square, Tv, Volume2, VolumeX, X } from 'lucide-react';
import type { ClientUser } from '../types';
import { PlayerAvatar } from './PlayerAvatar';
import {
  adminStopStream,
  clearStreamNotice,
  currentGameName,
  goLive,
  leaveStream,
  placeStreamArea,
  readStreamArea,
  regionCropSupported,
  setStreamArea,
  setStreamAreaEditing,
  setStreamFloating,
  stopHosting,
  streamPanelMounted,
  streamingSupported,
  useLiveStreams,
  watchStream,
  type AreaRect,
  type LiveStreamSummary,
  type StreamArea,
} from '../lib/liveStreamClient';
import { useDragPosition } from '../lib/useDragPosition';
import { StreamChat } from './StreamChat';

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

  // Closing the chat room (or leaving the Live tab) while watching moves the stream to the floating window.
  useEffect(() => streamPanelMounted(), []);

  const watching = live.watch;
  const watchingStream = watching ? live.streams.find((s) => s.id === watching.streamId) : undefined;
  const isAdmin = Boolean(user?.isAdmin);
  const canModerate = isAdmin || Boolean(user?.moderator);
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

        {watching && live.floating && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3" data-testid="stream-floating-note">
            <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
              <PictureInPicture2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Playing in the floating window{watchingStream ? ` · ${watchingStream.hostUsername}` : ''}</span>
            </span>
            <button
              type="button"
              onClick={() => setStreamFloating(false)}
              className="shrink-0 cursor-pointer rounded-md bg-rose-600 px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-rose-500"
            >
              Bring back here
            </button>
          </div>
        )}

        {watching && !live.floating && (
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
                  onClick={() => setStreamFloating(true)}
                  className="cursor-pointer rounded-md bg-black/60 p-1.5 text-white hover:bg-black/80"
                  aria-label="Float the stream over the site"
                  title="Float: keep watching while you browse"
                >
                  <PictureInPicture2 className="h-3.5 w-3.5" />
                </button>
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
            <StreamChat canModerate={canModerate} className="h-60 border-t border-[var(--wallet-border)] bg-[var(--valence-bg)] text-[var(--valence-text)] dark:border-night-850 dark:bg-night-925 dark:text-mist-50" />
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
              {live.host.area === 'custom'
                ? 'Viewers see only the area you marked.'
                : live.host.cropped
                  ? 'Viewers see only the game window.'
                  : 'Viewers see the whole tab you shared, including anything on screen like balances.'}
            </p>
            {live.host.status === 'live' && <StreamAreaPicker />}
            {live.host.status === 'live' && !watching && (
              live.floating ? (
                <button
                  type="button"
                  onClick={() => setStreamFloating(false)}
                  className="w-full cursor-pointer rounded-md border border-rose-500/40 px-2 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-500/10 dark:text-rose-300"
                >
                  Your stream chat is floating. Bring it back here
                </button>
              ) : (
                <div className="overflow-hidden rounded-lg border border-[var(--wallet-border)] bg-[var(--valence-bg)] dark:border-night-850 dark:bg-night-925">
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--wallet-border)] px-2.5 py-1.5 dark:border-night-850">
                    <span className="text-[11px] font-semibold">Stream chat</span>
                    <button
                      type="button"
                      onClick={() => setStreamFloating(true)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-semibold text-rose-700 hover:bg-rose-500/10 dark:text-rose-300"
                    >
                      <PictureInPicture2 className="h-3 w-3" aria-hidden="true" /> Float while you play
                    </button>
                  </div>
                  <StreamChat canModerate className="h-56" />
                </div>
              )
            )}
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

/** Small floating badge while you are streaming, so the stream is never forgotten. Drag it anywhere. */
export function LiveBroadcastPill() {
  const live = useLiveStreams();
  const { targetRef, handleProps } = useDragPosition('live-pill');
  if (!live.host) return null;
  return (
    <div
      ref={targetRef}
      {...handleProps}
      title="Drag to move"
      className="fixed bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] left-3 z-[70] flex cursor-grab select-none items-center gap-2 rounded-full border border-rose-500/50 bg-night-950/95 py-1 pl-3 pr-1 text-[11px] font-semibold text-white shadow-lg data-[dragging]:cursor-grabbing lg:bottom-4"
    >
      <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" aria-hidden="true" />
      <span>{live.host.status === 'live' ? `LIVE · ${live.host.viewers} watching` : 'Starting…'}</span>
      {live.host.status === 'live' && !live.watch && (
        <button
          type="button"
          data-no-drag
          onClick={() => setStreamFloating(!live.floating)}
          className="relative cursor-pointer rounded-full bg-white/10 p-1.5 hover:bg-white/20"
          aria-label={live.floating ? 'Hide stream chat' : 'Show stream chat'}
          title="Stream chat"
        >
          <MessageCircle className="h-3.5 w-3.5" />
          {live.chatUnread > 0 && !live.floating && (
            <span className="absolute -right-1 -top-1 min-w-[16px] rounded-full bg-rose-500 px-1 text-center text-[9px] leading-4">
              {live.chatUnread > 9 ? '9+' : live.chatUnread}
            </span>
          )}
        </button>
      )}
      <button
        type="button"
        data-no-drag
        onClick={() => stopHosting()}
        className="cursor-pointer rounded-full bg-rose-600 px-2.5 py-1 text-[10.5px] hover:bg-rose-500"
      >
        End
      </button>
    </div>
  );
}

const AREA_CHOICES: Array<{ id: StreamArea; label: string; icon: typeof Gamepad2 }> = [
  { id: 'game', label: 'Game', icon: Gamepad2 },
  { id: 'custom', label: 'My area', icon: Crop },
  { id: 'tab', label: 'Whole tab', icon: Maximize },
];

/** Lets the streamer change what viewers see while live: the open game, their own area, or the whole tab. */
export function StreamAreaPicker({ compact = false }: { compact?: boolean }) {
  const live = useLiveStreams();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const host = live.host;
  if (!host) return null;
  if (!host.canCrop) {
    return compact ? null : (
      <p className="text-[10.5px] text-slate-500 dark:text-mist-400">
        To change what viewers see while live, stream from Chrome or Edge and share this tab.
      </p>
    );
  }
  const pick = async (id: StreamArea) => {
    setError('');
    if (id === 'custom' && host.area === 'custom') {
      setStreamAreaEditing(!live.areaEditing);
      return;
    }
    setBusy(true);
    try {
      await setStreamArea(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change the streamed area.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-1" data-testid="stream-area-picker">
      {!compact && <p className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500 dark:text-mist-400">Viewers see</p>}
      <div className="flex gap-1">
        {AREA_CHOICES.map(({ id, label, icon: Icon }) => {
          const on = host.area === id;
          return (
            <button
              key={id}
              type="button"
              data-no-drag
              disabled={busy}
              onClick={() => void pick(id)}
              aria-pressed={on}
              className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-md border px-1.5 py-1 text-[10.5px] font-semibold disabled:opacity-60 ${
                on
                  ? 'border-rose-500 bg-rose-600 text-white'
                  : 'border-[var(--wallet-border)] bg-[var(--valence-surface)] text-slate-700 hover:border-rose-400 dark:border-night-800 dark:bg-night-900 dark:text-mist-200'
              }`}
            >
              <Icon className="h-3 w-3" aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>
      {host.area === 'custom' && (
        <button
          type="button"
          data-no-drag
          onClick={() => setStreamAreaEditing(!live.areaEditing)}
          className="w-full cursor-pointer rounded-md px-1.5 py-1 text-[10.5px] font-semibold text-rose-700 hover:bg-rose-500/10 dark:text-rose-300"
        >
          {live.areaEditing ? 'Done adjusting' : 'Move or resize my area'}
        </button>
      )}
      {error && <p className="text-[10.5px] text-red-600 dark:text-red-300">{error}</p>}
    </div>
  );
}

const MIN_AREA = 0.12;
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * The frame the streamer drags and resizes to choose their own stream area. Everything inside the
 * frame is what viewers see; the frame's border and buttons sit just outside it, so they stay off stream.
 */
export function StreamAreaFrame() {
  const live = useLiveStreams();
  const [rect, setRect] = useState<AreaRect>(() => readStreamArea());
  const show = Boolean(live.host && live.host.area === 'custom' && live.areaEditing);

  useEffect(() => {
    if (show) setRect(readStreamArea());
  }, [show]);

  if (!show) return null;

  const start = (e: ReactPointerEvent<HTMLElement>, mode: 'move' | 'nw' | 'ne' | 'sw' | 'se') => {
    e.preventDefault();
    e.stopPropagation();
    const sx = e.clientX;
    const sy = e.clientY;
    const r0 = rect;
    let last = r0;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - sx) / window.innerWidth;
      const dy = (ev.clientY - sy) / window.innerHeight;
      let { x, y, w, h } = r0;
      if (mode === 'move') {
        x = clamp01(Math.min(1 - w, x + dx));
        y = clamp01(Math.min(1 - h, y + dy));
      } else {
        if (mode === 'nw' || mode === 'sw') {
          const nx = clamp01(Math.min(r0.x + r0.w - MIN_AREA, r0.x + dx));
          w = r0.w + (r0.x - nx);
          x = nx;
        } else {
          w = Math.max(MIN_AREA, Math.min(1 - r0.x, r0.w + dx));
        }
        if (mode === 'nw' || mode === 'ne') {
          const ny = clamp01(Math.min(r0.y + r0.h - MIN_AREA, r0.y + dy));
          h = r0.h + (r0.y - ny);
          y = ny;
        } else {
          h = Math.max(MIN_AREA, Math.min(1 - r0.y, r0.h + dy));
        }
      }
      last = { x, y, w, h };
      setRect(last);
      placeStreamArea(last);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      placeStreamArea(last, true);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const handle = 'absolute h-4 w-4 rounded-full border-2 border-white bg-rose-600 shadow touch-none';
  return (
    <div
      className="fixed z-[90] touch-none"
      data-testid="stream-area-frame"
      style={{ left: `${rect.x * 100}vw`, top: `${rect.y * 100}vh`, width: `${rect.w * 100}vw`, height: `${rect.h * 100}vh` }}
    >
      {/* Drag anywhere inside to move. The inside stays clear so viewers see the page, not the frame. */}
      <div onPointerDown={(e) => start(e, 'move')} className="absolute inset-0 cursor-move" title="Drag to move your stream area" />
      <div className="pointer-events-none absolute -inset-[3px] rounded-[3px] border-[3px] border-dashed border-rose-500" aria-hidden="true" />
      <span onPointerDown={(e) => start(e, 'nw')} className={`${handle} -left-3 -top-3 cursor-nwse-resize`} />
      <span onPointerDown={(e) => start(e, 'ne')} className={`${handle} -right-3 -top-3 cursor-nesw-resize`} />
      <span onPointerDown={(e) => start(e, 'sw')} className={`${handle} -bottom-3 -left-3 cursor-nesw-resize`} />
      <span onPointerDown={(e) => start(e, 'se')} className={`${handle} -bottom-3 -right-3 cursor-nwse-resize`} />
      <div className={`absolute left-1/2 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full bg-night-950/95 py-1 pl-3 pr-1 text-[11px] font-semibold text-white shadow-lg ${rect.y > 0.08 ? '-top-11' : '-bottom-11'}`}>
        <Crop className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
        Your stream area
        <button
          type="button"
          onClick={() => setStreamAreaEditing(false)}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-rose-600 px-2.5 py-1 text-[10.5px] hover:bg-rose-500"
        >
          <Check className="h-3 w-3" /> Done
        </button>
      </div>
    </div>
  );
}

const FLOAT_WIDTH_KEY = 'hd.float.streamWidth';
const FLOAT_CHAT_KEY = 'hd.float.streamChat';
const FLOAT_MIN_KEY = 'hd.float.streamMin';

function readNum(key: string, fallback: number) {
  try {
    const v = Number(window.localStorage.getItem(key));
    return Number.isFinite(v) && v > 0 ? v : fallback;
  } catch {
    return fallback;
  }
}
function readFlag(key: string, fallback: boolean) {
  try {
    const v = window.localStorage.getItem(key);
    return v === null ? fallback : v === '1';
  } catch {
    return fallback;
  }
}
function save(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode: lasts for this visit only
  }
}

const maxFloatWidth = () => Math.max(220, Math.min(720, window.innerWidth - 12));
const defaultFloatWidth = () => Math.min(340, window.innerWidth - 24);

/**
 * The stream in a small window over the site, so players keep watching (and chatting) while they
 * browse or play. Drag it by its top bar, resize it from the corner, minimise it to a pill.
 * For the streamer it holds their stream chat instead of the video.
 */
export function FloatingLiveStream({ user }: { user: ClientUser | null }) {
  const live = useLiveStreams();
  if (!live.floating || (!live.watch && !live.host)) return null;
  return <FloatingLiveStreamWindow user={user} />;
}

function FloatingLiveStreamWindow({ user }: { user: ClientUser | null }) {
  const live = useLiveStreams();
  const { targetRef, handleProps, remember } = useDragPosition('live-stream-window');
  const [width, setWidth] = useState(() => Math.min(readNum(FLOAT_WIDTH_KEY, defaultFloatWidth()), maxFloatWidth()));
  const [chatOpen, setChatOpen] = useState(() => readFlag(FLOAT_CHAT_KEY, true));
  const [minimized, setMinimized] = useState(() => readFlag(FLOAT_MIN_KEY, false));
  const [muted, setMuted] = useState(true);

  useEffect(() => {
    const fit = () => setWidth((w) => Math.min(w, maxFloatWidth()));
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  const watching = live.watch;
  const hostOnly = !watching && Boolean(live.host);
  const stream = watching ? live.streams.find((s) => s.id === watching.streamId) : undefined;
  const canModerate = Boolean(user?.isAdmin || user?.moderator);
  const showChat = hostOnly || chatOpen;

  const setMin = (v: boolean) => {
    setMinimized(v);
    save(FLOAT_MIN_KEY, v ? '1' : '0');
  };
  const toggleChat = () => {
    setChatOpen((v) => {
      save(FLOAT_CHAT_KEY, v ? '0' : '1');
      return !v;
    });
  };
  const close = () => {
    if (watching) leaveStream();
    else setStreamFloating(false);
  };

  const startResize = (e: ReactPointerEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const sx = e.clientX;
    const sw = width;
    const move = (ev: PointerEvent) => {
      const w = Math.round(Math.min(maxFloatWidth(), Math.max(220, sw + (ev.clientX - sx))));
      setWidth(w);
      requestAnimationFrame(remember);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      setWidth((w) => {
        save(FLOAT_WIDTH_KEY, String(w));
        return w;
      });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const title = hostOnly
    ? `Your stream chat · ${live.host?.viewers ?? 0} watching`
    : stream
      ? `${stream.hostUsername} · ${stream.game}`
      : 'Live stream';

  return (
    <div
      ref={targetRef}
      role="dialog"
      aria-label={hostOnly ? 'Your stream chat' : 'Floating live stream'}
      data-testid="floating-stream"
      style={minimized ? undefined : { width }}
      className={`fixed bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] right-3 z-[65] overflow-hidden border border-rose-500/40 bg-[var(--valence-bg)] text-[var(--valence-text)] shadow-2xl animate-fade-up data-[dragging]:opacity-95 dark:bg-night-925 dark:text-mist-50 lg:bottom-4 ${
        minimized ? 'rounded-full' : 'rounded-2xl'
      }`}
    >
      <div
        {...handleProps}
        className={`flex cursor-grab select-none items-center gap-1.5 data-[dragging]:cursor-grabbing ${
          minimized ? 'py-1 pl-3 pr-1' : 'border-b border-[var(--wallet-border)] bg-[var(--valence-surface)] px-2.5 py-1.5 dark:border-night-850 dark:bg-night-900'
        }`}
        title="Drag to move"
      >
        <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-rose-500" aria-hidden="true" />
        <span className={`min-w-0 truncate text-[11px] font-semibold ${minimized ? 'max-w-[150px]' : 'flex-1'}`}>{title}</span>
        {minimized && live.chatUnread > 0 && (
          <span className="shrink-0 rounded-full bg-rose-500 px-1.5 text-[9px] font-bold leading-4 text-white">{live.chatUnread > 9 ? '9+' : live.chatUnread}</span>
        )}
        {!minimized && !hostOnly && (
          <button
            type="button"
            data-no-drag
            onClick={toggleChat}
            className={`relative shrink-0 cursor-pointer rounded-md p-1.5 hover:bg-slate-200/70 dark:hover:bg-white/[0.08] ${chatOpen ? 'text-rose-600 dark:text-rose-300' : ''}`}
            aria-label={chatOpen ? 'Hide chat' : 'Show chat'}
            aria-pressed={chatOpen}
            title="Chat"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            {!chatOpen && live.chatUnread > 0 && (
              <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-rose-500" aria-hidden="true" />
            )}
          </button>
        )}
        <button
          type="button"
          data-no-drag
          onClick={() => setMin(!minimized)}
          className="shrink-0 cursor-pointer rounded-md p-1.5 hover:bg-slate-200/70 dark:hover:bg-white/[0.08]"
          aria-label={minimized ? 'Open the stream window' : 'Minimise the stream window'}
          title={minimized ? 'Open' : 'Minimise'}
        >
          {minimized ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          data-no-drag
          onClick={close}
          className="shrink-0 cursor-pointer rounded-md p-1.5 hover:bg-slate-200/70 dark:hover:bg-white/[0.08]"
          aria-label={watching ? 'Stop watching' : 'Close stream chat'}
          title={watching ? 'Stop watching' : 'Close'}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className={minimized ? 'hidden' : ''}>
        {watching && (
          <div className="relative aspect-video w-full bg-black">
            {watching.status === 'playing' ? (
              <StreamVideo media={watching.media} muted={muted} />
            ) : (
              <div className="flex h-full w-full items-center justify-center p-3 text-center text-[11px] text-mist-300">
                {watching.status === 'connecting' ? 'Connecting to the stream…' : watching.message || 'The stream ended.'}
              </div>
            )}
            {watching.status === 'playing' && (
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                className="absolute right-2 top-2 cursor-pointer rounded-md bg-black/60 p-1.5 text-white hover:bg-black/80"
                aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
              >
                {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>
            )}
          </div>
        )}
        {hostOnly && (
          <div className="space-y-1 border-b border-[var(--wallet-border)] px-2.5 py-1.5 dark:border-night-850">
            <StreamAreaPicker compact />
            <p className="text-[10px] text-slate-500 dark:text-mist-400">Viewers can see this window if it sits inside what you stream.</p>
          </div>
        )}
        {/* Not mounted while minimised, so new lines count as unread on the pill */}
        {showChat && !minimized && <StreamChat canModerate={canModerate} compact className="h-48 sm:h-56" formClassName="pr-6" />}
        <div
          onPointerDown={startResize}
          className="absolute bottom-0 right-0 h-5 w-5 cursor-nwse-resize touch-none"
          aria-hidden="true"
          title="Drag to resize"
        >
          <svg viewBox="0 0 10 10" className="absolute bottom-1 right-1 h-2.5 w-2.5 text-slate-400 dark:text-mist-500">
            <path d="M9 1 1 9M9 5 5 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </div>
      </div>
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
