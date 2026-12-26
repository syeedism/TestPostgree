import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { MAX_LIVE_WIN_X, createStudioLiveClient } from './studioLive.ts';

function fakeStudio() {
  const state = {
    up: true,
    calls: 0,
    games: [
      { id: 'duskwind-lanterns', title: 'Duskwind Lanterns', maxWin: 5000 },
      { id: 'neon-drum', title: 'Neon Drum', maxWin: 10000 },
      { id: 'Bad Id', title: 'x', maxWin: 10 },
      { id: 'no-max', title: 'x' },
      { id: 'huge-win', title: 'Huge', maxWin: 1e9 },
    ] as unknown[],
    reply: { gameId: 'duskwind-lanterns', multiplier: 12.5, round: { steps: [1] } } as Record<string, unknown>,
    lastEvaluate: null as null | { body: any; headers: Record<string, string> },
  };
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    state.calls++;
    if (!state.up) throw new Error('down');
    if (url.endsWith('/api/v1/live/games')) return Response.json({ games: state.games });
    if (url.endsWith('/api/v1/live/evaluate')) {
      state.lastEvaluate = { body: JSON.parse(String(init?.body)), headers: init?.headers as Record<string, string> };
      return Response.json(state.reply);
    }
    return new Response('nope', { status: 404 });
  }) as unknown as typeof fetch;
  return { state, fetchImpl };
}

test('lists valid studio games, skips the ones this site plays itself, and caps max win', async () => {
  const { state, fetchImpl } = fakeStudio();
  const c = createStudioLiveClient({ baseUrl: 'https://studio.test/', nativeIds: ['neon-drum'], fetchImpl, now: () => 0 });
  const games = await c.catalog();
  assert.deepEqual(games.map((g) => g.id), ['duskwind-lanterns', 'huge-win']);
  assert.equal(games[1].maxWin, MAX_LIVE_WIN_X);
  await c.catalog();
  assert.equal(state.calls, 1, 'cached');
});

test('keeps the last good list while the studio is down, and refreshes later', async () => {
  const { state, fetchImpl } = fakeStudio();
  let time = 0;
  const c = createStudioLiveClient({ baseUrl: 'https://studio.test', fetchImpl, now: () => time });
  assert.equal((await c.catalog()).length, 3);
  state.up = false;
  time = 10 * 60 * 1000;
  assert.equal((await c.catalog()).length, 3);
  state.up = true;
  state.games = [{ id: 'starfall-spire', title: 'Starfall Spire', maxWin: 5000 }];
  time += 60 * 1000;
  assert.deepEqual((await c.catalog()).map((g) => g.id), ['starfall-spire']);
});

test('no studio address means no extra games', async () => {
  const c = createStudioLiveClient({ baseUrl: '' });
  assert.deepEqual(await c.catalog(), []);
  await assert.rejects(c.evaluate({ id: 'a', title: 'A', maxWin: 1 }, 'ab', 'c', 0), /not connected/);
});

test('evaluate sends only the round HMAC, signs when a secret is set, and checks the answer', async () => {
  const { state, fetchImpl } = fakeStudio();
  const c = createStudioLiveClient({ baseUrl: 'https://studio.test', fetchImpl, secret: 'k', now: () => 1000 });
  const game = { id: 'duskwind-lanterns', title: 'Duskwind Lanterns', maxWin: 10 };
  const out = await c.evaluate(game, 'ff'.repeat(32), 'client', 4);
  assert.equal(out.multiplier, 10, 'capped at max win');
  assert.deepEqual(state.lastEvaluate!.body, { gameId: game.id, roundHex: 'ff'.repeat(32), clientSeed: 'client', nonce: 4 });
  const raw = JSON.stringify(state.lastEvaluate!.body);
  const v1 = crypto.createHmac('sha256', 'k').update(`1000.${raw}`).digest('hex');
  assert.equal(state.lastEvaluate!.headers['X-HourDrop-Signature-V2'], `t=1000,v1=${v1}`);

  state.reply = { gameId: 'other-game', multiplier: 1, round: {} };
  await assert.rejects(c.evaluate(game, 'ff'.repeat(32), 'client', 4), /unusable/);
  state.reply = { gameId: game.id, multiplier: -1, round: {} };
  await assert.rejects(c.evaluate(game, 'ff'.repeat(32), 'client', 4), /unusable/);
  state.up = false;
  await assert.rejects(c.evaluate(game, 'ff'.repeat(32), 'client', 4), /not answering/);
});
