import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  coinAllowedOnChain,
  isAddressForChain,
  isSolanaAddress,
  isTronAddress,
  normalizeChain,
  tronAddressToHex,
  txNetworkTagFor,
  withdrawOptionsFrom,
} from './chainAddress.ts';

test('tron addresses: checksum and hex form', () => {
  assert.equal(tronAddressToHex('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'), '41a614f803b6fd780986a42c78ec9c7f77e6ded13c');
  assert.equal(isTronAddress('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6u'), false); // bad checksum
  assert.equal(isTronAddress('0x9b2ebB098CF9dD0Cf0C461Ed50145864D960550c'), false);
});

test('solana addresses are 32 bytes', () => {
  assert.equal(isSolanaAddress('Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'), true);
  assert.equal(isSolanaAddress('So11111111111111111111111111111111111111112'), true);
  assert.equal(isSolanaAddress('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'), false);
  assert.equal(isSolanaAddress('0OIl'), false);
});

test('chain names and per-chain address check', () => {
  assert.equal(normalizeChain('Tron'), 'TRC20');
  assert.equal(normalizeChain('trc-20'), 'TRC20');
  assert.equal(normalizeChain('Solana'), 'SOL');
  assert.equal(normalizeChain('BSC'), 'BEP20');
  assert.equal(normalizeChain('Bitcoin'), null);
  assert.equal(isAddressForChain('ERC20', `0x${'a'.repeat(40)}`), true);
  assert.equal(isAddressForChain('ERC20', `0x${'0'.repeat(40)}`), false);
  assert.equal(isAddressForChain('TRC20', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'), true);
  assert.equal(isAddressForChain('SOL', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'), false);
});

test('coins, tags and withdraw options', () => {
  assert.equal(coinAllowedOnChain('SOL', 'TRC20'), false);
  assert.equal(coinAllowedOnChain('TRX', 'TRC20'), true);
  assert.equal(coinAllowedOnChain('USDT', 'TRC20'), false);
  assert.equal(coinAllowedOnChain('USDC', 'SOL'), true);
  assert.equal(coinAllowedOnChain('USDC', 'BEP20'), true);
  assert.equal(txNetworkTagFor('USDT', 'BEP20'), 'BEP20');
  assert.equal(txNetworkTagFor('USDT', 'SOL'), 'USDT·SOL');
  assert.equal(txNetworkTagFor('USDC', 'BEP20'), 'USDC·BEP20');
  assert.equal(txNetworkTagFor('SOL', 'SOL'), 'SOL');
  assert.equal(txNetworkTagFor('TRX', 'TRC20'), 'TRX·TRC20');
  const opts = withdrawOptionsFrom([
    { symbol: 'USDT', network: 'TRC20', enabled: true },
    { symbol: 'USDC', network: 'BEP20', enabled: true },
    { symbol: 'USDT', network: 'Solana', enabled: true },
    { symbol: 'SOL', network: 'Solana', enabled: true },
    { symbol: 'TRX', network: 'TRC20', enabled: false },
    { symbol: 'BTC', network: 'Bitcoin', enabled: true },
  ]);
  assert.deepEqual(opts.map((o) => `${o.coin}/${o.chain}`), ['USDT/BEP20', 'USDT/ERC20', 'USDC/BEP20', 'USDT/SOL', 'SOL/SOL']);
});
