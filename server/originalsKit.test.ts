import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ORIGINALS_CATALOG } from '../src/data/originalsCatalog.ts';
import { NEW_ORIGINAL_IDS, originalsGameRoute, type NewOriginalId } from '../src/data/originalsGames.ts';
import { verifyBetInBrowser } from '../src/lib/fairness.ts';
import { binomial } from '../src/utils/payoutMath.ts';
import { originalPaytable, ORIGINAL_ROUNDS, type OriginalOptions } from '../src/utils/originalsRounds.ts';
import { localDb, resetLocalDbCacheForTests } from '../src/db/localStore.ts';
import { playOriginalRound, rotateServerSeed } from './gamesEngine.ts';
import { ALL_GAME_TYPES, createUserRecord, ensureDbLoaded, store } from './store.ts';
import type { UserRecord, WalletType } from './types.ts';

const defaults = (game: NewOriginalId): OriginalOptions =>
  Object.fromEntries(ORIGINAL_ROUNDS[game].fields.map(({ key, initial }) => [key, initial]));
const commitment = ({ fairness: { serverSeedHash, clientSeed, nonce } }: UserRecord) =>
  ({ serverSeedHash, clientSeed, nonce });
const balance = (user: UserRecord, wallet: WalletType) =>
  wallet === 'main' ? user.balances.USDT : wallet === 'rain' ? user.rainBalanceUsdt : user.bonusBalanceUsdt;

test('all 30 Originals cards have unique server game IDs', () => {
  const ids = ORIGINALS_CATALOG.map(({ id }) => originalsGameRoute(id));
  assert.equal(new Set(ids).size, 30);
  assert.equal(NEW_ORIGINAL_IDS.length, 20);
  for (const id of ids) assert.ok(ALL_GAME_TYPES.includes(id), `missing server game: ${id}`);
});

test('Plinko binomial payouts and uniform wheel payouts respect the configured edge', () => {
  for (const edge of [.1, 1, 11, 25]) {
    for (const risk of ['low', 'medium', 'high']) {
      for (const rows of [8, 12, 16]) {
        const expected = originalPaytable('plinko', { rows, risk }, edge)
          .reduce((sum, value, i) => sum + binomial(rows, i) / 2 ** rows * value, 0);
        assert.ok(Math.abs(expected - (1 - edge / 100)) < .0001);
      }
      for (const segments of [10, 20, 30]) {
        const expected = originalPaytable('wheel', { segments, risk }, edge)
          .reduce((sum, value) => sum + value, 0) / segments;
        assert.ok(Math.abs(expected - (1 - edge / 100)) < .0001);
      }
    }
  }
});

test('each newly settled round debits the chosen wallet, journals the result and can be replayed after rotation', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hourdrop-originals-kit-'));
  const previous = process.env.VALENCE_DB_FILE;
  process.env.VALENCE_DB_FILE = path.join(tmp, 'db.json');
  resetLocalDbCacheForTests();
  try {
    await ensureDbLoaded();
    const user = createUserRecord({ username: 'kit_tester', email: 'kit@example.test', authMethod: 'local' });
    user.balances.USDT = 1000;
    user.rainBalanceUsdt = 1000;
    user.bonusBalanceUsdt = 1000;
    store.rainConfig.gameHouseEdges = { ...store.rainConfig.gameHouseEdges, darts: 17.5 };
    const wallets = ['main', 'rain', 'bonus'] as const;
    const records = [];
    for (const [i, game] of NEW_ORIGINAL_IDS.entries()) {
      const wallet = wallets[i % wallets.length];
      const originalBalances = wallets.map((w) => balance(user, w));
      const seedRequest = commitment(user);
      const { bet, outcome } = await playOriginalRound(user, game, 1, wallet, defaults(game), seedRequest);
      assert.equal(bet.serverSeedHash, seedRequest.serverSeedHash);
      assert.equal(bet.nonce, seedRequest.nonce);
      assert.equal(bet.game, game);
      assert.equal(bet.walletType, wallet);
      assert.equal(bet.serverSeedRevealed, undefined);
      assert.equal(bet.multiplier, outcome.multiplier);
      assert.equal(bet.gameData.houseEdge, game === 'darts' ? 17.5 : store.rainConfig.gameHouseEdges?.[game]);
      for (const [j, w] of wallets.entries()) {
        assert.equal(balance(user, w), Number((originalBalances[j] + (w === wallet ? bet.payoutAmount - 1 : 0)).toFixed(4)));
      }
      records.push(bet);
    }
    assert.equal(localDb.getUserById(user.id)?.fairness.nonce, NEW_ORIGINAL_IDS.length);

    const nonce = user.fairness.nonce;
    const preBalance = user.balances.USDT;
    // Round options and stale commitments fail before the wallet or nonce changes.
    await assert.rejects(playOriginalRound(user, 'plinko', 1, 'main', { rows: 18, risk: 'low' }, commitment(user)), /invalid selection/i);
    await assert.rejects(playOriginalRound(user, 'cash-hunt', 1, 'main', { size: 4, tile: 17 }, commitment(user)), /tile on this wall/i);
    await assert.rejects(playOriginalRound(user, 'wheel', 1.00001, 'main', defaults('wheel'), commitment(user)), /four decimal places/i);
    await assert.rejects(playOriginalRound(user, 'wheel', 1, 'main', defaults('wheel'), { ...commitment(user), nonce: nonce - 1 }), /seeds changed/i);
    await assert.rejects(playOriginalRound(user, 'wheel', 2000, 'main', defaults('wheel'), commitment(user)), /insufficient/i);
    store.rainConfig.siteSettings!.disabledGames = ['plinko'];
    await assert.rejects(playOriginalRound(user, 'plinko', 1, 'main', defaults('plinko'), commitment(user)), /paused/i);
    assert.equal(user.fairness.nonce, nonce);
    assert.equal(user.balances.USDT, preBalance);

    const sameProof = commitment(user);
    const duplicate = await Promise.allSettled([
      playOriginalRound(user, 'wheel', 1, 'main', defaults('wheel'), sameProof),
      playOriginalRound(user, 'wheel', 1, 'main', defaults('wheel'), sameProof),
    ]);
    assert.deepEqual(duplicate.map(({ status }) => status), ['fulfilled', 'rejected']);
    assert.equal(user.fairness.nonce, nonce + 1);

    const txs = localDb.fetchAllSnapshot().transactions.filter((entry) => entry.userId === user.id);
    assert.equal(txs.filter((entry) => entry.type === 'bet').length, NEW_ORIGINAL_IDS.length + 1);
    assert.equal(txs.filter((entry) => entry.type === 'bet' && entry.walletType === 'bonus').length, 6);

    const rotation = await rotateServerSeed(user);
    for (const bet of records) {
      assert.equal(bet.serverSeedRevealed, rotation.revealedServerSeed);
      const params = { game: bet.game, serverSeed: rotation.revealedServerSeed, serverSeedHash: bet.serverSeedHash,
        clientSeed: bet.clientSeed, nonce: bet.nonce };
      const replay = await verifyBetInBrowser({ ...params, originalBet: bet });
      assert.equal(replay.roundMatches, true, bet.game);
      const tampered = await verifyBetInBrowser({
        ...params, originalBet: { ...bet, payoutAmount: bet.payoutAmount + 1 },
      });
      assert.equal(tampered.roundMatches, false, bet.game);
    }
  } finally {
    resetLocalDbCacheForTests();
    if (previous === undefined) delete process.env.VALENCE_DB_FILE;
    else process.env.VALENCE_DB_FILE = previous;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
