/**
 * Live game streams in the browser. The streamer captures this tab (cropped to the open game
 * where the browser allows it) and sends video straight to each viewer with WebRTC. Signals go
 * through the site's /ws socket, which App.tsx hands to this module with bindStreamSocket().
 * Kept outside React so a stream keeps running while the player moves between pages.
 */
import { useSyncExternalStore } from 'react';
import { apiRequest } from './api';

export interface LiveStreamSummary {
  id: string;
  hostUserId: string;
  hostUsername: string;
  hostAvatarUrl?: string;
  title: string;
  game: string;
  startedAt: number;
  viewerCount: number;
  maxViewers: number;
}

export interface HostState {
  streamId: string | null;
  status: 'starting' | 'live';
  title: string;
  game: string;
  viewers: number;
  cropped: boolean;
  /** What viewers see: the open game, the whole tab, or an area the streamer drew. */
  area: StreamArea;
  /** This browser can change the streamed area while live (Chrome and Edge, sharing this tab). */
  canCrop: boolean;
  preview: MediaStream;
}

export type StreamArea = 'game' | 'tab' | 'custom';

export interface WatchState {
  streamId: string;
  status: 'connecting' | 'playing' | 'ended' | 'failed';
  message?: string;
  media: MediaStream | null;
}

export interface StreamChatMessage {
  id: string;
  streamId: string;
  userId: string;
  username: string;
  avatarUrl?: string;
  isAdmin: boolean;
  isHost: boolean;
  text: string;
  createdAt: number;
}

export interface LiveStreamState {
  streams: LiveStreamSummary[];
  canStream: boolean;
  userId: string | null;
  host: HostState | null;
  watch: WatchState | null;
  notice: string;
  /** Chat of the stream you are watching or hosting. Lives only as long as the stream. */
  chat: StreamChatMessage[];
  chatError: string;
  /** New chat lines from others since a chat view was last on screen. */
  chatUnread: number;
  /** The stream (or, for the streamer, its chat) shows in a window that floats over the site. */
  floating: boolean;
  /** The streamer is moving or resizing their own stream area on screen. */
  areaEditing: boolean;
}

let state: LiveStreamState = {
  streams: [],
  canStream: false,
  userId: null,
  host: null,
  watch: null,
  notice: '',
  chat: [],
  chatError: '',
  chatUnread: 0,
  floating: false,
  areaEditing: false,
};
const listeners = new Set<() => void>();

function set(patch: Partial<LiveStreamState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function useLiveStreams(): LiveStreamState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
    () => state
  );
}

export function getLiveStreamState() {
  return state;
}

// ---------- socket ----------

let socket: WebSocket | null = null;

function send(msg: Record<string, unknown>): boolean {
  if (!socket || socket.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify(msg));
  return true;
}

export function bindStreamSocket(ws: WebSocket | null) {
  if (socket && socket !== ws) {
    // The old connection is gone, so the server already ended our stream and viewing.
    if (state.host) stopHosting('The connection dropped, so your stream ended. Go live again when you are ready.');
    if (state.watch && state.watch.status !== 'ended') closeViewer('The connection dropped. Press Watch to try again.');
  }
  socket = ws;
}

export function setStreamList(streams: LiveStreamSummary[] | undefined) {
  if (Array.isArray(streams)) set({ streams });
}

export function setStreamUser(userId: string | null) {
  if (state.userId === userId) return;
  if (!userId) {
    if (state.host) stopHosting();
    if (state.watch) leaveStream();
  }
  set({ userId, canStream: false });
  if (userId) void refreshStreamPermission();
}

export async function refreshStreamPermission() {
  if (!state.userId) return;
  try {
    const r = await apiRequest<{ canStream: boolean }>('/api/streams/me');
    set({ canStream: Boolean(r.canStream) });
  } catch {
    // Keep the last known value
  }
}

export function clearStreamNotice() {
  set({ notice: '' });
}

// ---------- host ----------

let hostMedia: MediaStream | null = null;
let hostTrack: MediaStreamTrack | null = null;
let hostIce: RTCIceServer[] = [];
const hostPeers = new Map<string, RTCPeerConnection>();

export function streamingSupported(): boolean {
  return typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia) && typeof RTCPeerConnection !== 'undefined';
}

export function regionCropSupported(): boolean {
  return typeof window !== 'undefined' && 'CropTarget' in window;
}

/** The open game on screen, if any: the area a stream is cropped to. */
export function findStreamTarget(): HTMLElement | null {
  const list = document.querySelectorAll<HTMLElement>('[data-live-stream-target]');
  return list.length ? list[list.length - 1] : null;
}

export function currentGameName(): string {
  return findStreamTarget()?.dataset.liveStreamTarget || '';
}

export async function goLive(opts: { title?: string; game?: string } = {}) {
  if (state.host) return;
  if (!state.canStream) throw new Error('You do not have permission to stream. Ask the admin.');
  if (!streamingSupported()) throw new Error('This browser cannot stream. Use Chrome or Edge on a computer.');
  if (!socket || socket.readyState !== WebSocket.OPEN) throw new Error('Live connection is not ready. Try again in a moment.');
  const target = findStreamTarget();
  const game = (opts.game || target?.dataset.liveStreamTarget || 'HourDrop').slice(0, 60);
  const media = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: { ideal: 30, max: 30 }, displaySurface: 'browser' },
    audio: true,
    preferCurrentTab: true,
    selfBrowserSurface: 'include',
    surfaceSwitching: 'exclude',
    monitorTypeSurfaces: 'exclude',
  } as DisplayMediaStreamOptions);
  const [track] = media.getVideoTracks();
  let cropped = false;
  const cropTo = (track as MediaStreamTrack & { cropTo?: (t: unknown) => Promise<void> }).cropTo;
  const CropTargetCtor = (window as unknown as { CropTarget?: { fromElement: (el: Element) => Promise<unknown> } }).CropTarget;
  if (target && track && typeof cropTo === 'function' && CropTargetCtor) {
    try {
      await cropTo.call(track, await CropTargetCtor.fromElement(target));
      cropped = true;
    } catch {
      // A different tab was picked, or cropping failed; the whole picked surface is shared.
    }
  }
  if (track) {
    track.contentHint = 'motion';
    track.addEventListener('ended', () => stopHosting());
  }
  hostMedia = media;
  const title = (opts.title || '').trim() || `${game} live`;
  hostTrack = track || null;
  const canCrop = Boolean(cropTo && CropTargetCtor) && (cropped || !target);
  set({
    host: { streamId: null, status: 'starting', title, game, viewers: 0, cropped, area: cropped ? 'game' : 'tab', canCrop, preview: media },
    notice: '',
    ...emptyChat(),
  });
  if (!send({ type: 'stream:start', title, game })) {
    stopHosting('Live connection is not ready. Try again in a moment.');
  }
}

export function stopHosting(notice = '') {
  const id = state.host?.streamId;
  if (id) send({ type: 'stream:stop', streamId: id });
  for (const pc of hostPeers.values()) pc.close();
  hostPeers.clear();
  hostMedia?.getTracks().forEach((t) => t.stop());
  hostMedia = null;
  hostTrack = null;
  removeAreaTarget();
  set({ host: null, notice, areaEditing: false, ...(state.watch ? {} : { ...emptyChat(), floating: false }) });
}

async function offerTo(viewerId: string) {
  const id = state.host?.streamId;
  if (!hostMedia || !id) return;
  hostPeers.get(viewerId)?.close();
  const pc = new RTCPeerConnection({ iceServers: hostIce });
  hostPeers.set(viewerId, pc);
  for (const t of hostMedia.getTracks()) pc.addTrack(t, hostMedia);
  pc.onicecandidate = (e) => {
    if (e.candidate) send({ type: 'stream:signal', streamId: id, to: viewerId, data: { candidate: e.candidate.toJSON() } });
  };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
      if (hostPeers.get(viewerId) === pc) hostPeers.delete(viewerId);
    }
  };
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  send({ type: 'stream:signal', streamId: id, to: viewerId, data: { sdp: pc.localDescription?.toJSON() } });
  // Keep each viewer's copy light: the streamer uploads one per viewer.
  for (const sender of pc.getSenders()) {
    if (sender.track?.kind !== 'video') continue;
    const p = sender.getParameters();
    if (!p.encodings?.length) p.encodings = [{}];
    p.encodings[0].maxBitrate = 1_500_000;
    void sender.setParameters(p).catch(() => null);
  }
}

// ---------- changing what the stream shows, while live ----------

export interface AreaRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const AREA_KEY = 'hd.stream.area';
const AREA_ID = 'hd-stream-area-target';

/** The streamer's own area, as shares of the window so it survives resizing. */
export function readStreamArea(): AreaRect {
  try {
    const v = JSON.parse(window.localStorage.getItem(AREA_KEY) || 'null') as AreaRect | null;
    if (v && [v.x, v.y, v.w, v.h].every((n) => typeof n === 'number' && n >= 0 && n <= 1) && v.w > 0.05 && v.h > 0.05) return v;
  } catch {
    // fall through to the default
  }
  return { x: 0.2, y: 0.15, w: 0.6, h: 0.6 };
}

function areaTarget(): HTMLDivElement {
  let el = document.getElementById(AREA_ID) as HTMLDivElement | null;
  if (!el) {
    el = document.createElement('div');
    el.id = AREA_ID;
    el.setAttribute('aria-hidden', 'true');
    // Invisible and never in the way: it only marks the part of the tab that is streamed.
    Object.assign(el.style, { position: 'fixed', pointerEvents: 'none', zIndex: '-1', background: 'transparent' });
    document.body.appendChild(el);
  }
  return el;
}

function removeAreaTarget() {
  document.getElementById(AREA_ID)?.remove();
}

/** Moves the invisible streamed area (and saves it), while the streamer drags or resizes its frame. */
export function placeStreamArea(r: AreaRect, saveIt = false) {
  const el = areaTarget();
  Object.assign(el.style, {
    left: `${r.x * 100}vw`,
    top: `${r.y * 100}vh`,
    width: `${r.w * 100}vw`,
    height: `${r.h * 100}vh`,
  });
  if (saveIt) {
    try {
      window.localStorage.setItem(AREA_KEY, JSON.stringify(r));
    } catch {
      // Private mode: lasts for this visit only
    }
  }
}

/** Switches what viewers see without ending the stream. */
export async function setStreamArea(area: StreamArea): Promise<void> {
  const host = state.host;
  const track = hostTrack as (MediaStreamTrack & { cropTo?: (t: unknown) => Promise<void> }) | null;
  const CropTargetCtor = (window as unknown as { CropTarget?: { fromElement: (el: Element) => Promise<unknown> } }).CropTarget;
  if (!host || !track || typeof track.cropTo !== 'function' || !CropTargetCtor) {
    throw new Error('Changing the streamed area works in Chrome or Edge when you share this tab.');
  }
  if (area === 'tab') {
    await track.cropTo(null);
    if (document.getElementById(AREA_ID)) removeAreaTarget();
    set({ host: { ...host, area, cropped: false }, areaEditing: false });
    return;
  }
  let el: Element | null;
  if (area === 'game') {
    el = findStreamTarget();
    if (!el) throw new Error('Open a game first, then pick Game.');
  } else {
    placeStreamArea(readStreamArea());
    el = areaTarget();
  }
  await track.cropTo(await CropTargetCtor.fromElement(el));
  if (area === 'game') removeAreaTarget();
  set({ host: { ...host, area, cropped: true }, areaEditing: area === 'custom' });
}

export function setStreamAreaEditing(on: boolean) {
  if (!state.host || state.host.area !== 'custom') on = false;
  if (state.areaEditing !== on) set({ areaEditing: on });
}

// ---------- stream chat and floating window ----------

function emptyChat() {
  return { chat: [] as StreamChatMessage[], chatError: '', chatUnread: 0 };
}

/** The stream whose chat you are in: the one you watch, else the one you host. */
export function chatStreamId(): string | null {
  return state.watch?.streamId || state.host?.streamId || null;
}

export function sendStreamChat(text: string): boolean {
  const streamId = chatStreamId();
  const clean = text.trim();
  if (!streamId || !clean) return false;
  if (state.watch && state.watch.status === 'ended') {
    set({ chatError: 'This stream has ended.' });
    return false;
  }
  if (!send({ type: 'stream:chat', streamId, text: clean })) {
    set({ chatError: 'Live connection is not ready. Try again in a moment.' });
    return false;
  }
  if (state.chatError) set({ chatError: '' });
  return true;
}

export function deleteStreamChat(messageId: string) {
  const streamId = chatStreamId();
  if (streamId) send({ type: 'stream:chat-delete', streamId, messageId });
}

export function markStreamChatSeen() {
  if (state.chatUnread) set({ chatUnread: 0 });
}

export function clearStreamChatError() {
  if (state.chatError) set({ chatError: '' });
}

export function setStreamFloating(floating: boolean) {
  if (floating && !state.watch && !state.host) return;
  if (state.floating !== floating) set({ floating });
}

// The live streams panel can be on screen in more than one place (chat room, Live tab). When the
// last one closes while a stream is playing, the stream moves to the floating window and keeps going.
let panelsOpen = 0;
export function streamPanelMounted(): () => void {
  panelsOpen += 1;
  return () => {
    panelsOpen -= 1;
    window.setTimeout(() => {
      if (panelsOpen === 0 && state.watch && state.watch.status !== 'ended' && !state.floating) set({ floating: true });
    }, 0);
  };
}

function onChatLine(line: StreamChatMessage) {
  if (!line || line.streamId !== chatStreamId()) return;
  if (state.chat.some((m) => m.id === line.id)) return;
  const chat = [...state.chat, line].slice(-80);
  set({ chat, chatUnread: line.userId === state.userId ? state.chatUnread : state.chatUnread + 1 });
}

// ---------- viewer ----------

let viewerPc: RTCPeerConnection | null = null;
let viewerIce: RTCIceServer[] = [];
let viewerChain: Promise<unknown> = Promise.resolve();

export function watchStream(streamId: string) {
  if (state.host?.streamId === streamId) return;
  closeViewer();
  set({ watch: { streamId, status: 'connecting', media: null }, ...emptyChat() });
  if (!send({ type: 'stream:join', streamId })) closeViewer('Live connection is not ready. Try again in a moment.', streamId);
}

export function leaveStream() {
  const id = state.watch?.streamId;
  if (id) send({ type: 'stream:leave', streamId: id });
  closeViewer();
  set({ watch: null, ...(state.host ? {} : { ...emptyChat(), floating: false }) });
}

function closeViewer(message?: string, streamId?: string) {
  viewerPc?.close();
  viewerPc = null;
  const id = streamId || state.watch?.streamId;
  if (message && id) set({ watch: { streamId: id, status: 'ended', message, media: null } });
}

function handleViewerSignal(streamId: string, data: { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }) {
  viewerChain = viewerChain
    .then(async () => {
      if (state.watch?.streamId !== streamId) return;
      if (data.sdp?.type === 'offer') {
        viewerPc?.close();
        const pc = new RTCPeerConnection({ iceServers: viewerIce });
        viewerPc = pc;
        pc.ontrack = (e) => {
          const media = e.streams[0] || new MediaStream([e.track]);
          if (state.watch?.streamId === streamId) set({ watch: { streamId, status: 'playing', media } });
        };
        pc.onicecandidate = (e) => {
          if (e.candidate) send({ type: 'stream:signal', streamId, data: { candidate: e.candidate.toJSON() } });
        };
        pc.onconnectionstatechange = () => {
          if (viewerPc !== pc) return;
          if (pc.connectionState === 'failed') {
            set({
              watch: {
                streamId,
                status: 'failed',
                media: null,
                message: 'The video could not reach you on this network. Try again, or try another network.',
              },
            });
          }
        };
        await pc.setRemoteDescription(data.sdp);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        send({ type: 'stream:signal', streamId, data: { sdp: pc.localDescription?.toJSON() } });
      } else if (data.candidate && viewerPc) {
        await viewerPc.addIceCandidate(data.candidate).catch(() => null);
      }
    })
    .catch(() => null);
}

// ---------- events from /ws ----------

export function handleStreamEvent(event: string, data: any): boolean {
  switch (event) {
    case 'streams:list':
      setStreamList(data?.streams);
      if (state.host?.streamId) {
        const mine = (data?.streams as LiveStreamSummary[] | undefined)?.find((s) => s.id === state.host?.streamId);
        if (mine && state.host) set({ host: { ...state.host, viewers: mine.viewerCount } });
      }
      return true;
    case 'streams:permission':
      if (data?.userId && data.userId === state.userId) {
        set({ canStream: Boolean(data.canStream) });
        if (!data.canStream && state.host) stopHosting('Admin removed your stream permission.');
      }
      return true;
    case 'stream:started':
      if (state.host && state.host.status === 'starting') {
        hostIce = Array.isArray(data?.iceServers) ? data.iceServers : [];
        set({ host: { ...state.host, streamId: String(data.streamId), status: 'live' } });
      }
      return true;
    case 'stream:viewer-joined':
      if (data?.streamId === state.host?.streamId) void offerTo(String(data.viewerId)).catch(() => null);
      return true;
    case 'stream:viewer-left':
      if (data?.streamId === state.host?.streamId) {
        hostPeers.get(String(data.viewerId))?.close();
        hostPeers.delete(String(data.viewerId));
      }
      return true;
    case 'stream:joined':
      if (data?.streamId === state.watch?.streamId) {
        viewerIce = Array.isArray(data?.iceServers) ? data.iceServers : [];
        if (Array.isArray(data?.chat)) set({ chat: data.chat.slice(-80), chatUnread: 0 });
      }
      return true;
    case 'stream:chat':
      onChatLine(data as StreamChatMessage);
      return true;
    case 'stream:chat-deleted':
      if (data?.streamId === chatStreamId()) set({ chat: state.chat.filter((m) => m.id !== data.messageId) });
      return true;
    case 'stream:chat-error':
      if (!data?.streamId || data.streamId === chatStreamId()) set({ chatError: String(data?.error || 'Message not sent.') });
      return true;
    case 'stream:signal': {
      if (!data?.streamId || !data?.data) return true;
      if (data.from === 'host') {
        handleViewerSignal(data.streamId, data.data);
      } else if (data.streamId === state.host?.streamId) {
        const pc = hostPeers.get(String(data.from));
        if (!pc) return true;
        if (data.data.sdp?.type === 'answer') void pc.setRemoteDescription(data.data.sdp).catch(() => null);
        else if (data.data.candidate) void pc.addIceCandidate(data.data.candidate).catch(() => null);
      }
      return true;
    }
    case 'stream:ended':
      if (data?.host && data.streamId === state.host?.streamId) {
        hostMedia?.getTracks().forEach((t) => t.stop());
        for (const pc of hostPeers.values()) pc.close();
        hostPeers.clear();
        hostMedia = null;
        hostTrack = null;
        removeAreaTarget();
        set({
          areaEditing: false,
          host: null,
          notice: data.reason && data.reason !== 'The streamer ended the stream.' ? String(data.reason) : '',
          ...(state.watch ? {} : { ...emptyChat(), floating: false }),
        });
      } else if (data?.streamId === state.watch?.streamId) {
        closeViewer(String(data.reason || 'The stream ended.'));
      }
      return true;
    case 'stream:error':
      if (state.host?.status === 'starting' && !data?.streamId) {
        stopHosting(String(data.error || 'Could not start the stream.'));
      } else if (data?.streamId && data.streamId === state.watch?.streamId) {
        closeViewer(String(data.error || 'Could not open this stream.'));
      } else {
        set({ notice: String(data?.error || 'Something went wrong with live streams.') });
      }
      return true;
    default:
      return event.startsWith('stream');
  }
}

/** Admin: end any live stream. */
export async function adminStopStream(streamId: string) {
  await apiRequest(`/api/admin/streams/${encodeURIComponent(streamId)}/stop`, { method: 'POST' });
}
