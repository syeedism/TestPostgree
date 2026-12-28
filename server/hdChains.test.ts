import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  base58Encode,
  parseSolanaSecret,
  planCredits,
  readChainsConfig,
  solSweepLamports,
  solanaPathForUser,
  tronAddressFromEvm,
  tronPathForUser,
  trxSweepSun,
  type Incoming,
} from './hdChainsCore.ts';
import { base58Decode, isSolanaAddress, isTronAddress } from './chainAddress.ts';

// The public BIP-39 test phrase. It holds no funds and is only used to check derivation.
const TEST_PHRASE = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';

test('paths share the BEP20 per-player numbers; Solana steps are all hardened', () => {
  const t = tronPathForUser('usr_a');
  const s = solanaPathForUser('usr_a');
  assert.match(t, /^m\/44'\/195'\/0'\/\d+\/\d+$/);
  assert.match(s, /^m\/44'\/501'\/\d+'\/\d+'$/);
  assert.equal(t.split('/').slice(-2).join('/'), s.split('/').slice(-2).join('/').replace(/'/g, ''));
  assert.notEqual(tronPathForUser('usr_a'), tronPathForUser('usr_b'));
});

test('tron address from an EVM address round-trips through base58check', () => {
  const t = tronAddressFromEvm('0xa614f803b6fd780986a42c78ec9c7f77e6ded13c');
  assert.equal(t, 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t');
  assert.equal(isTronAddress(t), true);
  const raw = base58Decode('So11111111111111111111111111111111111111112')!;
  assert.equal(base58Encode(raw), 'So11111111111111111111111111111111111111112');
});

test('derivation matches the known wallet addresses for the public test phrase', async () => {
  process.env.HD_WALLET_MNEMONIC = TEST_PHRASE;
  const { addressAt, addressFor, resetDerivationCache } = await import('./hdChainsNet.ts');
  resetDerivationCache();
  // Same addresses common wallets (Phantom, TronLink) show for this phrase at account 0.
  assert.equal(await addressAt('SOL', 0, 0), 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk');
  assert.equal(await addressAt('TRC20', 0, 0), 'TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH');
  const a = await addressFor('SOL', 'usr_a');
  const b = await addressFor('SOL', 'usr_b');
  assert.equal(isSolanaAddress(a), true);
  assert.notEqual(a, b);
  assert.equal(await addressFor('SOL', 'usr_a'), a);
  assert.equal(isTronAddress(await addressFor('TRC20', 'usr_a')), true);
  delete process.env.HD_WALLET_MNEMONIC;
  resetDerivationCache();
});

test('config: off by default; problems only when on', () => {
  assert.equal(readChainsConfig({}).enabled, false);
  assert.deepEqual(readChainsConfig({}).problems, []);
  const c = readChainsConfig({ HD_CHAINS_ENABLED: '1', HD_SOL_SWEEP_ENABLED: '1', HD_TRON_SWEEP_ENABLED: '1' });
  assert.equal(c.problems.length, 4);
  const ok = readChainsConfig({
    HD_CHAINS_ENABLED: '1',
    HD_WALLET_MNEMONIC: TEST_PHRASE,
    HD_TRON_SWEEP_ENABLED: '1',
    HD_TRON_MOTHER_ADDRESS: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
  });
  assert.deepEqual(ok.problems, []);
  assert.equal(ok.watchMs, 48 * 3_600_000);
});

test('solana secret parsing accepts base58 or a JSON array of 64 bytes', () => {
  const bytes = Uint8Array.from({ length: 64 }, (_, i) => (i * 7 + 1) % 256);
  assert.deepEqual(parseSolanaSecret(base58Encode(bytes)), bytes);
  assert.deepEqual(parseSolanaSecret(JSON.stringify([...bytes])), bytes);
  assert.equal(parseSolanaSecret('[1,2,3]'), null);
  assert.equal(parseSolanaSecret(''), null);
});

const inc = (x: Partial<Incoming>): Incoming => ({
  key: 'k1', txHash: 'k1', chain: 'SOL', coin: 'SOL', address: 'ADDR', amount: 1, timestampMs: 0, ...x,
});

test('credits: once per key, priced, above the minimum, only for the watched owner', () => {
  const owner = (a: string) => (a === 'ADDR' ? 'u1' : undefined);
  const plans = planCredits(
    [
      inc({ key: 'a', coin: 'SOL', amount: 0.5 }),
      inc({ key: 'A' }), // same key, other case
      inc({ key: 'b', coin: 'USDC', amount: 20 }),
      inc({ key: 'c', coin: 'TRX', chain: 'TRC20', amount: 100 }), // no TRX price
      inc({ key: 'd', coin: 'USDT', amount: 0.5 }), // below minimum
      inc({ key: 'e', address: 'OTHER', coin: 'USDT', amount: 50 }),
      inc({ key: 'f', coin: 'USDT', amount: 30 }),
    ],
    owner,
    (k) => k === 'f',
    { SOL: 190.123 },
    1
  );
  assert.deepEqual(plans.map((p) => [p.incoming.key, p.usdAmount]), [['a', 95.06], ['b', 20]]);
});

test('sweep amounts keep the fee or bandwidth reserve and skip dust', () => {
  assert.equal(solSweepLamports(1_000_000_000, 10_000_000), 999_995_000);
  assert.equal(solSweepLamports(9_000_000, 10_000_000), 0);
  assert.equal(trxSweepSun(100_000_000, 10_000_000), 99_600_000);
  assert.equal(trxSweepSun(300_000, 1), 0);
});
