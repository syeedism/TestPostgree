/**
 * Live game streams: who is live, who is watching, and passing WebRTC signals between them.
 * Video never touches the server: the streamer's browser sends it straight to each viewer
 * (peer to peer). The server only relays the small offer/answer/candidate messages over /ws.
 * Pure logic (no sockets, no database) so it can be tested.
 */

export interface StreamPeer {
  /** Random id for this socket connection, used as the viewer id in signals. */
  peerId: string;
  userId?: string;
  send: (event: string, data: unknown) => void;
}

export interface LiveStream {
  id: string;
  hostPeerId: string;
  hostUserId: string;
  hostUsername: string;
  hostAvatarUrl?: string;
  title: string;
  game: string;
  startedAt: number;
  viewers: Set<string>;
  chat: StreamChatMessage[];
}

/** One line of a stream's own chat. Kept in memory only, and gone when the stream ends. */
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

export interface StreamUser {
  id: string;
  username: string;
  avatarUrl?: string;
  suspended?: boolean;
}

export interface HubOptions {
  maxViewers: number;
  canStream: (userId: string) => boolean;
  findUser: (userId: string) => StreamUser | undefined;
  isAdmin: (userId: string) => boolean;
  broadcast: (event: string, data: unknown) => void;
  iceServers: () => unknown[];
  newId: () => string;
  now: () => number;
  /** Why this player may not write in stream chat right now (timeout, chat off, no funded wallet), or null. */
  chatBlock?: (userId: string) => string | null;
  /** Chat moderators may remove stream chat lines too (admin and the streamer always can). */
  isModerator?: (userId: string) => boolean;
}

export const STREAM_CHAT_MAX_TEXT = 200;
export const STREAM_CHAT_HISTORY = 60;
export const STREAM_CHAT_GAP_MS = 1200;

const MAX_SIGNAL_BYTES = 24_000;
const MAX_TEXT = 60;

function cleanText(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const t = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
  return t || fallback;
}

export class StreamHub {
  private peers = new Map<string, StreamPeer>();
  private streams = new Map<string, LiveStream>();
  private lastChatAt = new Map<string, number>();
  private opts: HubOptions;
  constructor(opts: HubOptions) {
    this.opts = opts;
  }

  addPeer(peer: StreamPeer) {
    this.peers.set(peer.peerId, peer);
  }

  /** The socket signed in or out. Signing out (or switching user) ends their stream. */
  setPeerUser(peerId: string, userId?: string) {
    const peer = this.peers.get(peerId);
    if (!peer) return;
    if (peer.userId && peer.userId !== userId) {
      for (const s of this.streams.values()) {
        if (s.hostPeerId === peerId) this.endStream(s.id, 'The streamer signed out.');
        if (s.viewers.has(peerId)) this.leave(peerId, s.id);
      }
    }
    peer.userId = userId;
  }

  removePeer(peerId: string) {
    for (const s of [...this.streams.values()]) {
      if (s.hostPeerId === peerId) this.endStream(s.id, 'The stream ended.');
      else if (s.viewers.has(peerId)) this.leave(peerId, s.id);
    }
    this.peers.delete(peerId);
  }

  list(): LiveStreamSummary[] {
    return [...this.streams.values()]
      .sort((a, b) => b.startedAt - a.startedAt)
      .map((s) => ({
        id: s.id,
        hostUserId: s.hostUserId,
        hostUsername: s.hostUsername,
        hostAvatarUrl: s.hostAvatarUrl,
        title: s.title,
        game: s.game,
        startedAt: s.startedAt,
        viewerCount: s.viewers.size,
        maxViewers: this.opts.maxViewers,
      }));
  }

  private publish() {
    this.opts.broadcast('streams:list', { streams: this.list() });
  }

  private reply(peerId: string, event: string, data: unknown) {
    this.peers.get(peerId)?.send(event, data);
  }

  private fail(peerId: string, error: string, streamId?: string) {
    this.reply(peerId, 'stream:error', { error, streamId });
  }

  /** Handles one `stream:*` message from a socket. Returns false if the type is not a stream message. */
  handle(peerId: string, msg: { type?: string; [k: string]: unknown }): boolean {
    switch (msg.type) {
      case 'stream:start':
        this.start(peerId, msg);
        return true;
      case 'stream:stop':
        this.stop(peerId, String(msg.streamId || ''));
        return true;
      case 'stream:join':
        this.join(peerId, String(msg.streamId || ''));
        return true;
      case 'stream:leave':
        this.leave(peerId, String(msg.streamId || ''));
        return true;
      case 'stream:signal':
        this.signal(peerId, msg);
        return true;
      case 'stream:list':
        this.reply(peerId, 'streams:list', { streams: this.list() });
        return true;
      case 'stream:chat':
        this.chat(peerId, String(msg.streamId || ''), msg.text);
        return true;
      case 'stream:chat-delete':
        this.deleteChat(peerId, String(msg.streamId || ''), String(msg.messageId || ''));
        return true;
      default:
        return false;
    }
  }

  private start(peerId: string, msg: Record<string, unknown>) {
    const peer = this.peers.get(peerId);
    const user = peer?.userId ? this.opts.findUser(peer.userId) : undefined;
    if (!peer || !user) return this.fail(peerId, 'Sign in to go live.');
    if (user.suspended || !this.opts.canStream(user.id)) {
      return this.fail(peerId, 'You do not have permission to stream. Ask the admin.');
    }
    for (const s of this.streams.values()) {
      if (s.hostUserId === user.id) this.endStream(s.id, 'The streamer started a new stream.');
    }
    const stream: LiveStream = {
      id: this.opts.newId(),
      hostPeerId: peerId,
      hostUserId: user.id,
      hostUsername: user.username,
      hostAvatarUrl: user.avatarUrl,
      title: cleanText(msg.title, `${user.username} is live`),
      game: cleanText(msg.game, 'Game'),
      startedAt: this.opts.now(),
      viewers: new Set(),
      chat: [],
    };
    this.streams.set(stream.id, stream);
    this.reply(peerId, 'stream:started', { streamId: stream.id, iceServers: this.opts.iceServers(), maxViewers: this.opts.maxViewers });
    this.publish();
  }

  private stop(peerId: string, streamId: string) {
    const s = this.streams.get(streamId);
    if (!s) return;
    const peer = this.peers.get(peerId);
    const isHost = s.hostPeerId === peerId;
    const isAdmin = Boolean(peer?.userId && this.opts.isAdmin(peer.userId));
    if (!isHost && !isAdmin) return this.fail(peerId, 'Only the streamer or admin can end this stream.', streamId);
    this.endStream(streamId, isHost ? 'The streamer ended the stream.' : 'Admin ended the stream.');
  }

  /** Ends a stream (host left, admin stopped it, or permission was taken away). */
  endStream(streamId: string, reason: string): boolean {
    const s = this.streams.get(streamId);
    if (!s) return false;
    this.streams.delete(streamId);
    for (const v of s.viewers) this.reply(v, 'stream:ended', { streamId, reason });
    this.reply(s.hostPeerId, 'stream:ended', { streamId, reason, host: true });
    this.publish();
    return true;
  }

  endStreamsOfUser(userId: string, reason: string) {
    for (const s of [...this.streams.values()]) {
      if (s.hostUserId === userId) this.endStream(s.id, reason);
    }
  }

  private join(peerId: string, streamId: string) {
    const s = this.streams.get(streamId);
    const peer = this.peers.get(peerId);
    if (!peer) return;
    if (!s) return this.fail(peerId, 'This stream has ended.', streamId);
    if (!peer.userId) return this.fail(peerId, 'Sign in to watch live streams.', streamId);
    if (s.hostPeerId === peerId) return this.fail(peerId, 'You are the streamer.', streamId);
    for (const other of this.streams.values()) {
      if (other.id !== streamId && other.viewers.has(peerId)) this.leave(peerId, other.id);
    }
    if (!s.viewers.has(peerId)) {
      if (s.viewers.size >= this.opts.maxViewers) return this.fail(peerId, 'This stream is full right now. Try again soon.', streamId);
      s.viewers.add(peerId);
    }
    this.reply(peerId, 'stream:joined', { streamId, iceServers: this.opts.iceServers(), chat: s.chat });
    this.reply(s.hostPeerId, 'stream:viewer-joined', { streamId, viewerId: peerId });
    this.publish();
  }

  private leave(peerId: string, streamId: string) {
    const s = this.streams.get(streamId);
    if (!s || !s.viewers.delete(peerId)) return;
    this.reply(s.hostPeerId, 'stream:viewer-left', { streamId, viewerId: peerId });
    this.publish();
  }

  /** Everyone in a stream: the streamer and its viewers. */
  private audience(s: LiveStream): string[] {
    return [s.hostPeerId, ...s.viewers];
  }

  private chat(peerId: string, streamId: string, rawText: unknown) {
    const s = this.streams.get(streamId);
    const peer = this.peers.get(peerId);
    if (!peer) return;
    if (!s) return this.fail(peerId, 'This stream has ended.', streamId);
    const inStream = s.hostPeerId === peerId || s.viewers.has(peerId);
    if (!inStream) return this.fail(peerId, 'Watch the stream to chat in it.', streamId);
    const user = peer.userId ? this.opts.findUser(peer.userId) : undefined;
    if (!user) return this.fail(peerId, 'Sign in to chat.', streamId);
    const admin = this.opts.isAdmin(user.id);
    if (!admin) {
      if (user.suspended) return this.chatFail(peerId, streamId, 'Suspended accounts cannot chat.');
      const block = this.opts.chatBlock?.(user.id);
      if (block) return this.chatFail(peerId, streamId, block);
    }
    const text = typeof rawText === 'string' ? rawText.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '';
    if (!text) return;
    if (text.length > STREAM_CHAT_MAX_TEXT) return this.chatFail(peerId, streamId, `Keep it under ${STREAM_CHAT_MAX_TEXT} characters.`);
    const now = this.opts.now();
    const last = this.lastChatAt.get(user.id) ?? 0;
    if (!admin && now - last < STREAM_CHAT_GAP_MS) return this.chatFail(peerId, streamId, 'Slow down a little.');
    this.lastChatAt.set(user.id, now);
    const line: StreamChatMessage = {
      id: this.opts.newId(),
      streamId,
      userId: user.id,
      username: admin ? 'ADMIN' : user.username,
      avatarUrl: user.avatarUrl,
      isAdmin: admin,
      isHost: user.id === s.hostUserId,
      text,
      createdAt: now,
    };
    s.chat.push(line);
    if (s.chat.length > STREAM_CHAT_HISTORY) s.chat.splice(0, s.chat.length - STREAM_CHAT_HISTORY);
    for (const to of this.audience(s)) this.reply(to, 'stream:chat', line);
  }

  private chatFail(peerId: string, streamId: string, error: string) {
    this.reply(peerId, 'stream:chat-error', { streamId, error });
  }

  private deleteChat(peerId: string, streamId: string, messageId: string) {
    const s = this.streams.get(streamId);
    const peer = this.peers.get(peerId);
    if (!s || !peer?.userId) return;
    const allowed =
      s.hostPeerId === peerId || this.opts.isAdmin(peer.userId) || Boolean(this.opts.isModerator?.(peer.userId));
    if (!allowed) return this.chatFail(peerId, streamId, 'Only the streamer, moderators or admin can remove messages.');
    const i = s.chat.findIndex((m) => m.id === messageId);
    if (i < 0) return;
    s.chat.splice(i, 1);
    for (const to of this.audience(s)) this.reply(to, 'stream:chat-deleted', { streamId, messageId });
  }

  private signal(peerId: string, msg: Record<string, unknown>) {
    const s = this.streams.get(String(msg.streamId || ''));
    if (!s) return;
    const data = msg.data;
    if (!data || typeof data !== 'object') return;
    let size = 0;
    try {
      size = JSON.stringify(data).length;
    } catch {
      return;
    }
    if (size > MAX_SIGNAL_BYTES) return;
    if (s.hostPeerId === peerId) {
      const to = String(msg.to || '');
      if (!s.viewers.has(to)) return;
      this.reply(to, 'stream:signal', { streamId: s.id, from: 'host', data });
    } else if (s.viewers.has(peerId)) {
      this.reply(s.hostPeerId, 'stream:signal', { streamId: s.id, from: peerId, data });
    }
  }
}

export function iceServersFromEnv(env: Record<string, string | undefined>): unknown[] {
  const servers: unknown[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  const turn = env['STREAM_TURN_URL']?.trim();
  if (turn) {
    servers.push({
      urls: turn.split(',').map((u) => u.trim()).filter(Boolean),
      username: env['STREAM_TURN_USERNAME'] || undefined,
      credential: env['STREAM_TURN_CREDENTIAL'] || undefined,
    });
  }
  return servers;
}
