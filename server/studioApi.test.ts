import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerStudioRoutes } from './studioApi.ts';

function setup(origin = 'https://studio.example', live = [{ id: 'duskwind-lanterns', title: 'Duskwind Lanterns', maxWin: 5000 }]) {
  const routes: Record<string, any[]> = {};
  const router: any = {};
  for (const m of ['get', 'post', 'options']) router[m] = (p: string, ...h: any[]) => (routes[`${m} ${p}`] = h);
  const user = { id: 'u1', username: 'p1', balances: { USDT: 50 }, rainBalanceUsdt: 3, rainWagerRemainingUsd: 7, bonusBalanceUsdt: 9, fairness: { serverSeedHash: 'h', clientSeed: 'c', nonce: 0 } } as any;
  const state = { loggedIn: true, time: 0, plays: [] as unknown[][] };
  registerStudioRoutes(router, {
    origin,
    now: () => state.time,
    requireAuth: ((_req: any, _res: any, next: any) => next()) as any,
    resolveUser: async (t) => (state.loggedIn && t === 'sess' ? user : null),
    play: async (_u, gameId, amount, params) => {
      state.plays.push([gameId, amount, params]);
      return { payout: 0 };
    },
    playFromWallet: async (_u, gameId, amount, params, wallet) => {
      state.plays.push([gameId, amount, params, wallet]);
      return { payout: 0 };
    },
    liveCatalog: async () => live,
    playLive: async (_u, game, amount, wallet) => {
      state.plays.push(['live', game.id, amount, wallet]);
      return { payout: 2, data: { round: { steps: [] } } };
    },
  });
  const call = (route: string, req: any = {}) =>
    new Promise<any>((done) => {
      const headers: Record<string, string> = {};
      let status = 200;
      const res: any = {
        setHeader: (k: string, v: string) => (headers[k] = v),
        status: (s: number) => ((status = s), res),
        json: (body: any) => done({ status, headers, body }),
        end: () => done({ status, headers }),
      };
      const hs = routes[route];
      let i = 0;
      const request = { headers: {}, ...req };
      const next = () => hs[i++](request, res, next);
      next();
    });
  const launch = async () => (await call('post /studio/launch', { sessionToken: 'sess' })).body.url.split('#hd=')[1] as string;
  const bearer = (t: string) => ({ headers: { authorization: `Bearer ${t}` } });
  return { routes, state, call, launch, bearer };
}

test('stays off when no studio origin is configured', () => {
  assert.deepEqual(Object.keys(setup('').routes), []);
});

test('a launch token plays studio games and nothing else', async () => {
  const s = setup();
  const auth = s.bearer(await s.launch());
  const ok = await s.call('post /studio/play', { ...auth, body: { gameId: 'neon-drum', betAmount: 1, params: {}, payout: 999 } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.balance, 50);
  assert.deepEqual(ok.body.rain, { balance: 3, wagerLeft: 7 });
  assert.deepEqual(ok.body.bonus, { balance: 9, wagerLeft: 0 });
  assert.equal(ok.headers['Access-Control-Allow-Origin'], 'https://studio.example');
  assert.equal((await s.call('post /studio/play', { ...auth, body: { gameId: 'crash', betAmount: 1 } })).status, 400);
  assert.equal(s.state.plays.length, 1);
});

test('bad, expired and logged-out tokens are refused', async () => {
  const s = setup();
  const body = { gameId: 'neon-drum', betAmount: 1 };
  assert.equal((await s.call('post /studio/play', { body })).status, 401);
  assert.equal((await s.call('post /studio/play', { ...s.bearer('sess'), body })).status, 401);
  const auth = s.bearer(await s.launch());
  s.state.loggedIn = false;
  assert.equal((await s.call('post /studio/play', { ...auth, body })).status, 401);
  s.state.loggedIn = true;
  s.state.time = 3 * 60 * 60 * 1000;
  assert.equal((await s.call('get /studio/session', auth)).status, 401);
  assert.equal(s.state.plays.length, 0);
});

test('a studio code connects once, then plays', async () => {
  const s = setup();
  const { code } = (await s.call('post /studio/code', { sessionToken: 'sess' })).body;
  assert.match(code, /^[A-Z2-9]{8}$/);
  const first = await s.call('post /studio/connect', { body: { code: code.toLowerCase() } });
  assert.equal(first.status, 200);
  assert.equal(first.headers['Access-Control-Allow-Origin'], 'https://studio.example');
  assert.equal((await s.call('get /studio/session', s.bearer(first.body.token))).status, 200);
  assert.equal((await s.call('post /studio/connect', { body: { code } })).status, 401);
});

test('old, replaced and logged-out codes are refused, and guessing is limited', async () => {
  const s = setup();
  const get = async () => (await s.call('post /studio/code', { sessionToken: 'sess' })).body.code as string;
  const use = async (code: string) => (await s.call('post /studio/connect', { body: { code } })).status;
  const replaced = await get();
  const expired = await get();
  assert.equal(await use(replaced), 401);
  s.state.time = 6 * 60 * 1000;
  assert.equal(await use(expired), 401);
  const loggedOut = await get();
  s.state.loggedIn = false;
  assert.equal(await use(loggedOut), 401);
  for (let i = 0; i < 20; i++) await use('AAAAAAAA');
  assert.equal(await use('AAAAAAAA'), 429);
});

test('the wallet chosen with the code is the one that plays', async () => {
  const s = setup();
  const { code } = (await s.call('post /studio/code', { sessionToken: 'sess', body: { wallet: 'bonus' } })).body;
  const auth = s.bearer((await s.call('post /studio/connect', { body: { code } })).body.token);
  const res = await s.call('post /studio/play', { ...auth, body: { gameId: 'neon-drum', betAmount: 1, wallet: 'main' } });
  assert.equal(res.body.wallet, 'bonus');
  assert.equal(res.body.balance, 9);
  assert.equal(s.state.plays[0][3], 'bonus');
});

test('switching from bonus to main moves later bets to the main wallet', async () => {
  const s = setup();
  const { code } = (await s.call('post /studio/code', { sessionToken: 'sess', body: { wallet: 'bonus' } })).body;
  const auth = s.bearer((await s.call('post /studio/connect', { body: { code } })).body.token);
  const bet = { ...auth, body: { gameId: 'neon-drum', betAmount: 1 } };
  await s.call('post /studio/play', bet);
  const switched = await s.call('post /studio/wallet', { ...auth, body: { wallet: 'main' } });
  assert.equal(switched.body.wallet, 'main');
  assert.equal(switched.body.balance, 50);
  await s.call('post /studio/play', bet);
  assert.deepEqual(s.state.plays.map((p) => p[3]), ['bonus', undefined]);
});

test('slots the studio lists are offered and played through the live engine', async () => {
  const s = setup();
  const auth = s.bearer(await s.launch());
  const session = await s.call('get /studio/session', auth);
  assert.deepEqual(session.body.liveGames, ['duskwind-lanterns']);
  const res = await s.call('post /studio/play', { ...auth, body: { gameId: 'duskwind-lanterns', betAmount: 2 } });
  assert.equal(res.status, 200);
  assert.equal(res.body.payout, 2);
  assert.equal(res.body.balance, 50);
  assert.deepEqual(s.state.plays, [['live', 'duskwind-lanterns', 2, 'main']]);
  // Older studio games still use this site's own maths
  await s.call('post /studio/play', { ...auth, body: { gameId: 'neon-drum', betAmount: 1 } });
  assert.equal(s.state.plays[1][0], 'neon-drum');
  assert.equal((await s.call('post /studio/play', { ...auth, body: { gameId: 'reefline-rush', betAmount: 1 } })).status, 400);
});

test('a studio that lists nothing offers nothing extra', async () => {
  const s = setup('https://studio.example', []);
  const auth = s.bearer(await s.launch());
  assert.deepEqual((await s.call('get /studio/session', auth)).body.liveGames, []);
  assert.equal((await s.call('post /studio/play', { ...auth, body: { gameId: 'duskwind-lanterns', betAmount: 1 } })).status, 400);
  assert.equal(s.state.plays.length, 0);
});
