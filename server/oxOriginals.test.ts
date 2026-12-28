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
import { createOxOriginalsRouter } from './oxOriginals.ts';
import { rotateServerSeed } from './gamesEngine.ts';
import { hasActiveOxSession } from './oxSessions.ts';

function makeUser(balance: number): UserRecord {
  const serverSeed = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  return {
    id: 'usr_ox_test',
    username: 'OxTester',
    email: 'ox@example.com',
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
      clientSeed: 'ox_client_seed',
      nonce: 0,
      history: [],
    },
    createdAt: now,
    lastActiveAt: now,
  } as UserRecord;
}

test('Ox Originals settle through the HourDrop wallet, and a bad request costs nothing', async () => {
  delete process.env['SQL_HOST'];
  delete process.env['DATABASE_URL'];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ox-originals-test-'));
  process.env['VALENCE_DB_FILE'] = path.join(dir, 'db.json');
  resetLocalDbCacheForTests();
  await ensureDbLoaded();

  const user = makeUser(100);
  store.users[user.id] = user;
  const broadcast: BetRecord[] = [];
  const app = express();
  app.use(
    '/api/originals',
    createOxOriginalsRouter({
      requireAuth: (req, _res, next) => {
        (req as unknown as { authUser: UserRecord }).authUser = user;
        next();
      },
      broadcastBet: (b) => broadcast.push(b),
      sanitizeUser: (u) => ({ id: u.id, balances: u.balances }),
    })
  );
  const server = app.listen(0);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/originals`;
  const post = async (p: string, body: unknown) => {
    const res = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: res.status, data: (await res.json()) as Record<string, any> };
  };

  try {
    // State shows the Main Wallet as USDT
    const state = (await (await fetch(base + '/state')).json()) as Record<string, any>;
    assert.equal(state.wallet.activeCurrency, 'USDT');
    assert.equal(state.wallet.balances.USDT, 100);
    assert.equal(state.seeds.serverSeedHash, user.fairness.serverSeedHash);
    assert.equal(state.seeds.serverSeed, undefined);

    // An instant bet: $1 out, the payout in, one HourDrop bet record, one nonce used
    const dice = await post('/games/bet', { game: 'dice', currency: 'USDT', amount: 1, params: { target: 50, direction: 'over' } });
    assert.equal(dice.status, 200, JSON.stringify(dice.data));
    const payout = dice.data.bet.payout as number;
    assert.equal(user.balances.USDT, Math.floor((100 - 1 + payout) * 10000 + 1e-9) / 10000);
    assert.equal(dice.data.wallet.balances.USDT, user.balances.USDT);
    assert.equal(user.fairness.nonce, 1);
    assert.equal(store.bets[0].game, 'originals_ox');
    assert.equal(store.bets[0].gameData.oxGame, 'dice');
    assert.equal(store.bets[0].id, dice.data.bet.id);
    assert.equal(broadcast.length, 1);

    // Keno with nothing picked fails after the Ox engine took the stake: here nothing moves
    const before = user.balances.USDT;
    const keno = await post('/games/bet', { game: 'keno', currency: 'USDT', amount: 1, params: { picks: [] } });
    assert.equal(keno.status, 400);
    assert.equal(user.balances.USDT, before);
    assert.equal(user.fairness.nonce, 1);

    // More than the balance, another coin, or more than the max bet: refused, nothing moves
    assert.equal((await post('/games/bet', { game: 'limbo', currency: 'USDT', amount: 5000, params: { target: 2 } })).status, 400);
    assert.equal((await post('/games/bet', { game: 'limbo', currency: 'BTC', amount: 1, params: { target: 2 } })).status, 400);
    assert.equal(user.balances.USDT, before);

    // Mines: the stake leaves when the round starts, seeds are locked while it is open
    const start = await post('/games/session/start', { game: 'mines', currency: 'USDT', amount: 2, params: { mines: 3 } });
    assert.equal(start.status, 200, JSON.stringify(start.data));
    assert.equal(user.balances.USDT, Math.floor((before - 2) * 10000 + 1e-9) / 10000);
    assert.deepEqual(start.data.session.secretState, {});
    assert.equal(hasActiveOxSession(user.id), true);
    await assert.rejects(() => rotateServerSeed(user), /Ox Originals/);

    // Reveal tiles until the round ends or we cash out
    let session = start.data.session;
    let ended = false;
    for (let tile = 0; tile < 25 && !ended; tile++) {
      const step = await post('/games/session/action', { game: 'mines', action: 'reveal', payload: { tile } });
      assert.equal(step.status, 200, JSON.stringify(step.data));
      session = step.data.session;
      if (session.status !== 'active') ended = true;
      else if (tile === 1) {
        const out = await post('/games/session/action', { game: 'mines', action: 'cashout', payload: {} });
        assert.equal(out.status, 200, JSON.stringify(out.data));
        assert.ok(out.data.bet.payout > 2);
        ended = true;
      }
    }
    assert.equal(hasActiveOxSession(user.id), false);
    assert.equal(store.bets[0].gameData.oxGame, 'mines');
    assert.equal(store.bets[0].betAmount, 2);

    // Admin pause and maintenance stop new bets
    store.rainConfig.siteSettings = { ...store.rainConfig.siteSettings, disabledGames: ['originals_ox'] } as typeof store.rainConfig.siteSettings;
    assert.equal((await post('/games/bet', { game: 'dice', currency: 'USDT', amount: 1, params: { target: 50 } })).status, 400);
    store.rainConfig.siteSettings = { ...store.rainConfig.siteSettings, disabledGames: [], maintenanceMode: true } as typeof store.rainConfig.siteSettings;
    assert.equal((await post('/games/bet', { game: 'dice', currency: 'USDT', amount: 1, params: { target: 50 } })).status, 400);
  } finally {
    server.close();
  }
});
