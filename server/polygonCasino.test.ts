import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { resetLocalDbCacheForTests } from '../src/db/localStore.ts';
import { ensureDbLoaded, store } from './store.ts';
import type { BetRecord, UserRecord } from './types.ts';
import { createPolygonCasinoRouter } from './polygonCasino.ts';
import { memoryLedger, pcSign } from './polygonCasinoCore.ts';

const SECRET = 'test_secret_123';

function makeUser(balance: number): UserRecord {
  const serverSeed = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  return {
    id: 'usr_pc_test',
    username: 'PcTester',
    email: 'pc@example.com',
    authMethod: 'local',
    isAdmin: false,
    suspended: false,
    balances: { USDT: balance },
    rainBalanceUsdt: 0,
    bonusBalanceUsdt: 0,
    depositAddresses: { ERC20: '0x1', BEP20: '0x2' },
    totalDepositedUsd: balance,
    hasDeposited: true,
    depositWagerRemainingUsd: 0,
    rainWagerRemainingUsd: 0,
    rainWagerTargetUsd: 0,
    bonusWagerRemainingUsd: 0,
    bonusWagerTargetUsd: 0,
    wagerCompletedUsd: 0,
    wagerLedger: [],
    rainBypassRequirements: false,
    wagerMilestones: [],
    kyc: { status: 'verified' },
    twoFactor: { enabled: false, recoveryCodeHashes: [] },
    fairness: {
      serverSeed,
      serverSeedHash: crypto.createHash('sha256').update(serverSeed).digest('hex'),
      clientSeed: 'pc_client_seed',
      nonce: 0,
      history: [],
    },
    createdAt: now,
    lastActiveAt: now,
  } as UserRecord;
}

test('Polygon Casinos wallet callback settles against the HourDrop Main Wallet', async () => {
  delete process.env['SQL_HOST'];
  delete process.env['DATABASE_URL'];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-test-'));
  process.env['VALENCE_DB_FILE'] = path.join(dir, 'db.json');
  resetLocalDbCacheForTests();
  await ensureDbLoaded();
  store.rainConfig.siteSettings!.maintenanceMode = false;
  store.rainConfig.siteSettings!.disabledGames = [];

  const user = makeUser(10);
  store.users[user.id] = user;
  const broadcast: BetRecord[] = [];
  const sessions: Array<Record<string, unknown>> = [];
  const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    const h = init?.headers as Record<string, string>;
    assert.equal(h['X-API-Key'], 'pk_test');
    assert.equal(h['X-Signature'], pcSign(SECRET, h['X-Timestamp'], String(init?.body ?? '')));
    if (u.endsWith('/sessions')) {
      sessions.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ ok: true, launch_url: 'https://polygoncasinos.net/embed.php?token=abc', expires_at: 'x' }), { status: 201 });
    }
    if (u.endsWith('/games')) {
      return new Response(JSON.stringify({ ok: true, games: [{ slug: 'banana-splash', name: 'Banana Splash', group: 'slots', rtp: 96.5, thumbnail: 'https://polygoncasinos.net/c.svg' }] }));
    }
    return new Response('{}', { status: 404 });
  }) as typeof fetch;

  const app = express();
  app.use(
    express.json({
      verify: (req, _res, buf) => {
        if ((req as { url?: string }).url?.includes('/polygon/wallet')) (req as { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );
  app.use(
    '/api/polygon',
    createPolygonCasinoRouter({
      requireAuth: (req, _res, next) => {
        (req as unknown as { authUser: UserRecord }).authUser = user;
        next();
      },
      requireAdmin: (_req, res) => {
        res.status(403).end();
      },
      broadcastBet: (b) => broadcast.push(b),
      sanitizeUser: (u) => ({ id: u.id, balances: u.balances }),
      findUser: async (id) => store.users[id] ?? null,
      config: () => ({ apiUrl: 'https://polygoncasinos.net/api/v1', apiKey: 'pk_test', apiSecret: SECRET }),
      ledger: memoryLedger(),
      polPrice: async () => 0.25,
      fetchImpl: fakeFetch,
    })
  );
  const server = app.listen(0);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/polygon`;
  const wallet = async (body: Record<string, unknown>, secret = SECRET) => {
    const raw = JSON.stringify({ player_id: user.id, currency: 'POL', game: 'banana-splash', ...body });
    const ts = String(Math.floor(Date.now() / 1000));
    const res = await fetch(base + '/wallet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-PC-Timestamp': ts, 'X-PC-Signature': pcSign(secret, ts, raw) },
      body: raw,
    });
    return (await res.json()) as Record<string, unknown>;
  };

  try {
    assert.deepEqual(await wallet({ action: 'balance' }), { ok: true, balance: '40.00000000' });
    assert.deepEqual(await wallet({ action: 'balance' }, 'wrong'), { ok: false, error: 'INVALID_SIGNATURE' });

    // 8 POL at $0.25 = $2 stake
    assert.deepEqual(await wallet({ action: 'debit', amount: '8', transaction_id: 'd1', round_id: 'r1' }), { ok: true, balance: '32.00000000' });
    assert.equal(user.balances.USDT, 8);
    await wallet({ action: 'debit', amount: '8', transaction_id: 'd1', round_id: 'r1' });
    assert.equal(user.balances.USDT, 8);

    // Win 20 POL = $5, one bet record, wager counted
    assert.equal((await wallet({ action: 'credit', amount: '20', transaction_id: 'c1', round_id: 'r1' })).ok, true);
    assert.equal(user.balances.USDT, 13);
    assert.equal(store.bets[0].game, 'pc_casino');
    assert.equal(store.bets[0].betAmount, 2);
    assert.equal(store.bets[0].payoutAmount, 5);
    assert.equal(store.bets[0].gameData.pcGame, 'banana-splash');
    assert.equal(broadcast.length, 1);
    assert.ok((user.wagerCompletedUsd || 0) >= 2);

    // Maintenance: new stakes are refused, an open sports coupon still settles
    await wallet({ action: 'debit', amount: '4', transaction_id: 'sb1', round_id: 'SB1', game: 'sportsbook' });
    assert.equal(user.balances.USDT, 12);
    store.rainConfig.siteSettings!.maintenanceMode = true;
    const blocked = await wallet({ action: 'debit', amount: '4', transaction_id: 'd2', round_id: 'r2' });
    assert.equal(blocked.error, 'PLAYER_BLOCKED');
    assert.equal((await wallet({ action: 'credit', amount: '8', transaction_id: 'sb2', round_id: 'SB1', game: 'sportsbook' })).ok, true);
    assert.equal(user.balances.USDT, 14);
    assert.equal(store.bets[0].game, 'pc_sports');
    store.rainConfig.siteSettings!.maintenanceMode = false;

    // Paused by admin
    store.rainConfig.siteSettings!.disabledGames = ['pc_casino'];
    assert.equal((await wallet({ action: 'debit', amount: '4', transaction_id: 'd3', round_id: 'r3' })).error, 'PLAYER_BLOCKED');
    store.rainConfig.siteSettings!.disabledGames = [];

    // A cancelled stake comes back whole
    await wallet({ action: 'debit', amount: '4', transaction_id: 'd4', round_id: 'r4' });
    assert.equal(user.balances.USDT, 13);
    assert.equal((await wallet({ action: 'rollback', amount: '4', transaction_id: 'rb4', ref_transaction_id: 'd4', round_id: 'r4' })).ok, true);
    assert.equal(user.balances.USDT, 14);

    // Too much
    assert.equal((await wallet({ action: 'debit', amount: '1000', transaction_id: 'd5', round_id: 'r5' })).error, 'INSUFFICIENT_FUNDS');

    // Launch: the provider gets this player and the return page; only its own https address comes back
    const launch = await fetch(base + '/launch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ game: 'sportsbook', lang: 'en' }) });
    const ld = (await launch.json()) as Record<string, unknown>;
    assert.equal(launch.status, 200, JSON.stringify(ld));
    assert.equal(ld.url, 'https://polygoncasinos.net/embed.php?token=abc');
    assert.equal(sessions[0].player_id, user.id);
    assert.equal(sessions[0].game, 'sportsbook');
    assert.match(String(sessions[0].return_url), /\/pc-return\.html\?open=sports$/);

    const games = (await (await fetch(base + '/games')).json()) as { games: Array<{ slug: string }> };
    assert.equal(games.games[0].slug, 'banana-splash');

    store.rainConfig.siteSettings!.maintenanceMode = true;
    assert.equal((await fetch(base + '/launch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"game":"banana-splash"}' })).status, 403);
    store.rainConfig.siteSettings!.maintenanceMode = false;
  } finally {
    server.close();
  }
});
