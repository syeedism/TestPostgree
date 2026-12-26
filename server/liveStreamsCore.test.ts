import { test } from 'node:test';
import assert from 'node:assert/strict';
import { StreamHub, iceServersFromEnv } from './liveStreamsCore.ts';

function setup(allowed: string[] = ['admin', 'ann'], maxViewers = 2) {
  const sent: Array<{ to: string; event: string; data: any }> = [];
  const broadcasts: any[] = [];
  let n = 0;
  const users: Record<string, { id: string; username: string; suspended?: boolean }> = {
    admin: { id: 'admin', username: 'Admin' },
    ann: { id: 'ann', username: 'Ann' },
    bob: { id: 'bob', username: 'Bob' },
    cat: { id: 'cat', username: 'Cat' },
    dan: { id: 'dan', username: 'Dan' },
  };
  const hub = new StreamHub({
    maxViewers,
    canStream: (id) => allowed.includes(id),
    findUser: (id) => users[id],
    isAdmin: (id) => id === 'admin',
    broadcast: (event, data) => broadcasts.push({ event, data }),
    iceServers: () => [{ urls: 'stun:x' }],
    newId: () => `s${++n}`,
    now: () => 1000,
  });
  const peer = (peerId: string, userId?: string) =>
    hub.addPeer({ peerId, userId, send: (event, data) => sent.push({ to: peerId, event, data }) });
  const last = (to: string, event?: string) => [...sent].reverse().find((m) => m.to === to && (!event || m.event === event));
  return { hub, peer, sent, broadcasts, last, users };
}

test('only permitted signed-in players can go live', () => {
  const { hub, peer, last } = setup();
  peer('p1', 'bob');
  hub.handle('p1', { type: 'stream:start', title: 'hi' });
  assert.match(last('p1')!.data.error, /permission/);
  peer('p2');
  hub.handle('p2', { type: 'stream:start' });
  assert.match(last('p2')!.data.error, /Sign in/);
  peer('p3', 'ann');
  hub.handle('p3', { type: 'stream:start', title: '  Big   spins ', game: 'Dice' });
  assert.equal(last('p3')!.event, 'stream:started');
  assert.deepEqual(hub.list().map((s) => [s.hostUsername, s.title, s.game]), [['Ann', 'Big spins', 'Dice']]);
});

test('viewers join, signals pass only between host and its viewers, and the cap holds', () => {
  const { hub, peer, last, sent } = setup();
  peer('h', 'ann');
  hub.handle('h', { type: 'stream:start' });
  const id = hub.list()[0].id;
  peer('v1', 'bob');
  peer('v2', 'cat');
  peer('v3', 'dan');
  peer('guest');
  hub.handle('guest', { type: 'stream:join', streamId: id });
  assert.match(last('guest')!.data.error, /Sign in/);
  hub.handle('v1', { type: 'stream:join', streamId: id });
  hub.handle('v2', { type: 'stream:join', streamId: id });
  hub.handle('v3', { type: 'stream:join', streamId: id });
  assert.match(last('v3')!.data.error, /full/);
  assert.equal(last('h', 'stream:viewer-joined')!.data.viewerId, 'v2');
  assert.equal(hub.list()[0].viewerCount, 2);

  hub.handle('h', { type: 'stream:signal', streamId: id, to: 'v1', data: { sdp: 'offer' } });
  assert.deepEqual(last('v1', 'stream:signal')!.data, { streamId: id, from: 'host', data: { sdp: 'offer' } });
  hub.handle('v1', { type: 'stream:signal', streamId: id, data: { sdp: 'answer' } });
  assert.deepEqual(last('h', 'stream:signal')!.data, { streamId: id, from: 'v1', data: { sdp: 'answer' } });

  const before = sent.length;
  hub.handle('v3', { type: 'stream:signal', streamId: id, data: { sdp: 'x' } });
  hub.handle('h', { type: 'stream:signal', streamId: id, to: 'v3', data: { sdp: 'x' } });
  hub.handle('h', { type: 'stream:signal', streamId: id, to: 'v1', data: { big: 'x'.repeat(30_000) } });
  assert.equal(sent.length, before);
});

test('host leaving, admin stop and lost permission all end the stream for viewers', () => {
  const { hub, peer, last } = setup();
  peer('h', 'ann');
  peer('v', 'bob');
  peer('a', 'admin');
  hub.handle('h', { type: 'stream:start' });
  let id = hub.list()[0].id;
  hub.handle('v', { type: 'stream:join', streamId: id });
  hub.handle('v', { type: 'stream:stop', streamId: id });
  assert.equal(hub.list().length, 1, 'a viewer cannot stop it');
  hub.handle('a', { type: 'stream:stop', streamId: id });
  assert.equal(hub.list().length, 0);
  assert.equal(last('v', 'stream:ended')!.data.reason, 'Admin ended the stream.');

  hub.handle('h', { type: 'stream:start' });
  id = hub.list()[0].id;
  hub.handle('v', { type: 'stream:join', streamId: id });
  hub.removePeer('h');
  assert.equal(hub.list().length, 0);
  assert.equal(last('v', 'stream:ended')!.data.streamId, id);

  peer('h2', 'ann');
  hub.handle('h2', { type: 'stream:start' });
  hub.endStreamsOfUser('ann', 'Permission removed.');
  assert.equal(hub.list().length, 0);
});

test('a viewer leaving tells the host, and starting again replaces the old stream', () => {
  const { hub, peer, last } = setup();
  peer('h', 'ann');
  peer('v', 'bob');
  hub.handle('h', { type: 'stream:start' });
  const id = hub.list()[0].id;
  hub.handle('v', { type: 'stream:join', streamId: id });
  hub.removePeer('v');
  assert.equal(last('h', 'stream:viewer-left')!.data.viewerId, 'v');
  hub.handle('h', { type: 'stream:start' });
  assert.equal(hub.list().length, 1);
  assert.notEqual(hub.list()[0].id, id);
  assert.equal(hub.handle('h', { type: 'chat' }), false);
});

test('TURN servers come from env when set', () => {
  assert.equal(iceServersFromEnv({}).length, 1);
  const s = iceServersFromEnv({ STREAM_TURN_URL: 'turn:a:3478, turns:a:5349', STREAM_TURN_USERNAME: 'u', STREAM_TURN_CREDENTIAL: 'p' });
  assert.deepEqual(s[1], { urls: ['turn:a:3478', 'turns:a:5349'], username: 'u', credential: 'p' });
});
