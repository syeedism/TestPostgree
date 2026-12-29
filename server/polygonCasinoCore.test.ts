import test from 'node:test';
import assert from 'node:assert/strict';
import {
  betErrorToCode,
  formatPol,
  handleWalletCall,
  memoryLedger,
  parsePolAmount,
  pcSign,
  pcVerify,
  polStakeToUsdt,
  polWinToUsdt,
  stakeWithinBalance,
  usdtToPolBalance,
  type PcPlayer,
  type PcWalletDeps,
} from './polygonCasinoCore.ts';

type P = PcPlayer & { usdt: number; bets: string[] };

function setup(opts: { usdt?: number; price?: number | null; block?: string; accepts?: boolean } = {}) {
  const player: P = { id: 'usr_1', usdt: opts.usdt ?? 10, bets: [], balanceUsdt: () => player.usdt };
  let price: number | null = opts.price === undefined ? 0.25 : opts.price;
  const deps: PcWalletDeps<P> = {
    ledger: memoryLedger(),
    findPlayer: async (id) => (id === player.id ? player : null),
    polPrice: async () => price,
    checkStake: (p, usdt) => opts.block ?? (p.usdt + 1e-9 < usdt ? 'Insufficient Main Wallet USDT balance.' : null),
    acceptsBets: () => opts.accepts ?? true,
    takeStake: async (p, usdt) => {
      p.usdt = Math.round((p.usdt - usdt) * 1e4) / 1e4;
    },
    payWin: async (p, usdt, round, info) => {
      p.usdt = Math.round((p.usdt + usdt) * 1e4) / 1e4;
      if (info.closesRound && round.stakeUsdt > 0) {
        p.bets.push(`${round.roundId}:${round.stakeUsdt}:${usdt}`);
        return `bet_${round.roundId}`;
      }
      return '';
    },
    refund: async (p, usdt) => {
      p.usdt = Math.round((p.usdt + usdt) * 1e4) / 1e4;
    },
  };
  const call = (body: Record<string, unknown>) => handleWalletCall(deps, { player_id: 'usr_1', currency: 'POL', game: 'banana-splash', ...body });
  return { player, deps, call, setPrice: (p: number | null) => (price = p) };
}

test('signatures: right secret and fresh timestamp only', () => {
  const now = 1_800_000_000_000;
  const ts = String(now / 1000);
  const body = '{"action":"balance"}';
  const sig = pcSign('s3cret', ts, body);
  assert.equal(pcVerify('s3cret', ts, sig, body, now), true);
  assert.equal(pcVerify('s3cret', ts, sig.toUpperCase(), body, now), true);
  assert.equal(pcVerify('other', ts, sig, body, now), false);
  assert.equal(pcVerify('s3cret', ts, sig, body + ' ', now), false);
  assert.equal(pcVerify('s3cret', ts, sig, body, now + 301_000), false);
  assert.equal(pcVerify('', ts, sig, body, now), false);
});

test('POL amounts and conversion', () => {
  assert.equal(parsePolAmount('0.30000000', false), 0.3);
  assert.equal(parsePolAmount(0.3, false), 0.3);
  assert.equal(parsePolAmount('0', false), null);
  assert.equal(parsePolAmount('0', true), 0);
  assert.equal(parsePolAmount('-1', true), null);
  assert.equal(parsePolAmount('1.123456789', true), null);
  assert.equal(parsePolAmount('1e3', true), null);
  assert.equal(formatPol(12.5), '12.50000000');
  assert.equal(usdtToPolBalance(10, 0.25), 40);
  assert.equal(polStakeToUsdt(0.01, 0.2533), 0.0026); // rounded up
  assert.equal(polWinToUsdt(0.01, 0.2533), 0.0025); // rounded down
  // Whole balance as the stake never takes more than the player holds
  assert.equal(stakeWithinBalance(usdtToPolBalance(1.0001, 0.3333), 0.3333, 1.0001), 1.0001);
  assert.equal(stakeWithinBalance(100, 0.25, 1), null);
  assert.equal(betErrorToCode('Insufficient Main Wallet USDT balance.'), 'INSUFFICIENT_FUNDS');
  assert.equal(betErrorToCode('Minimum bet is $0.01 USDT.'), 'BAD_AMOUNT');
  assert.equal(betErrorToCode('Platform maintenance is in progress.'), 'PLAYER_BLOCKED');
});

test('balance shows USDT as POL at the live price', async () => {
  const { call } = setup({ usdt: 10, price: 0.25 });
  assert.deepEqual(await call({ action: 'balance' }), { ok: true, balance: '40.00000000' });
  assert.equal((await call({ action: 'balance', currency: 'USDT' })).ok, false);
  assert.deepEqual(await call({ action: 'balance', player_id: 'nobody' }), { ok: false, error: 'PLAYER_NOT_FOUND' });
});

test('debit then credit: money moves once, the bet is recorded when the round closes', async () => {
  const { call, player } = setup({ usdt: 10, price: 0.25 });
  const d = await call({ action: 'debit', amount: '4', transaction_id: 't1', round_id: 'r1' });
  assert.deepEqual(d, { ok: true, balance: '36.00000000' });
  assert.equal(player.usdt, 9);
  // The same debit again changes nothing
  assert.deepEqual(await call({ action: 'debit', amount: '4', transaction_id: 't1', round_id: 'r1' }), d);
  assert.equal(player.usdt, 9);
  // Same id, other amount
  assert.equal((await call({ action: 'debit', amount: '5', transaction_id: 't1', round_id: 'r1' })).ok, false);
  const c = await call({ action: 'credit', amount: '8', transaction_id: 't2', round_id: 'r1' });
  assert.deepEqual(c, { ok: true, balance: '44.00000000' });
  assert.equal(player.usdt, 11);
  await call({ action: 'credit', amount: '8', transaction_id: 't2', round_id: 'r1' });
  assert.equal(player.usdt, 11);
  assert.deepEqual(player.bets, ['r1:1:2']);
});

test('a sports coupon settles at the price of the day it settles', async () => {
  const { call, player, setPrice } = setup({ usdt: 10, price: 0.25 });
  await call({ action: 'debit', amount: '4', transaction_id: 's1', round_id: 'SB1', game: 'sportsbook' });
  assert.equal(player.usdt, 9);
  setPrice(0.5);
  await call({ action: 'credit', amount: '8', transaction_id: 's2', round_id: 'SB1', game: 'sportsbook' });
  assert.equal(player.usdt, 13);
  // No live price: the win still pays, at the price the coupon was placed at
  await call({ action: 'debit', amount: '2', transaction_id: 's3', round_id: 'SB2', game: 'sportsbook' });
  setPrice(null);
  assert.equal((await call({ action: 'credit', amount: '2', transaction_id: 's4', round_id: 'SB2', game: 'sportsbook' })).ok, true);
  assert.equal(player.usdt, 13); // staked 1 USDT at 0.5, paid back 1 USDT at 0.5
});

test('losing round: credit 0 closes it and records the loss', async () => {
  const { call, player } = setup();
  await call({ action: 'debit', amount: '4', transaction_id: 'a', round_id: 'r' });
  assert.equal((await call({ action: 'credit', amount: '0', transaction_id: 'b', round_id: 'r' })).ok, true);
  assert.equal(player.usdt, 9);
  assert.deepEqual(player.bets, ['r:1:0']);
});

test('debit refusals', async () => {
  assert.deepEqual(await setup({ usdt: 0.5 }).call({ action: 'debit', amount: '4', transaction_id: 'x', round_id: 'r' }), {
    ok: false,
    error: 'INSUFFICIENT_FUNDS',
  });
  const blocked = await setup({ block: 'Platform maintenance is in progress.' }).call({ action: 'debit', amount: '1', transaction_id: 'x', round_id: 'r' });
  assert.equal(blocked.ok === false && blocked.error, 'PLAYER_BLOCKED');
  const off = await setup({ accepts: false }).call({ action: 'debit', amount: '1', transaction_id: 'x', round_id: 'r' });
  assert.equal(off.ok === false && off.error, 'PLAYER_BLOCKED');
  const noPrice = await setup({ price: null }).call({ action: 'debit', amount: '1', transaction_id: 'x', round_id: 'r' });
  assert.equal(noPrice.ok, false);
  const bad = await setup().call({ action: 'debit', amount: 'abc', transaction_id: 'x', round_id: 'r' });
  assert.equal(bad.ok === false && bad.error, 'BAD_AMOUNT');
});

test('wins and refunds still go through while new bets are blocked', async () => {
  const s = setup({ usdt: 10 });
  await s.call({ action: 'debit', amount: '4', transaction_id: 'd', round_id: 'r' });
  s.deps.acceptsBets = () => false;
  s.deps.checkStake = () => 'Platform maintenance is in progress.';
  assert.equal((await s.call({ action: 'credit', amount: '4', transaction_id: 'c', round_id: 'r' })).ok, true);
  assert.equal(s.player.usdt, 10);
});

test('rollback refunds exactly what the debit took, once', async () => {
  const { call, player, setPrice } = setup({ usdt: 10, price: 0.25 });
  await call({ action: 'debit', amount: '4', transaction_id: 'd1', round_id: 'r1' });
  setPrice(1);
  const r = await call({ action: 'rollback', amount: '4', transaction_id: 'rb1', ref_transaction_id: 'd1', round_id: 'r1' });
  assert.equal(r.ok, true);
  assert.equal(player.usdt, 10);
  await call({ action: 'rollback', amount: '4', transaction_id: 'rb1', ref_transaction_id: 'd1', round_id: 'r1' });
  await call({ action: 'rollback', amount: '4', transaction_id: 'rb2', ref_transaction_id: 'd1', round_id: 'r1' });
  assert.equal(player.usdt, 10);
  // The rolled back debit sent again is refused, and the cancelled round pays no win
  assert.deepEqual(await call({ action: 'debit', amount: '4', transaction_id: 'd1', round_id: 'r1' }), { ok: false, error: 'TRANSACTION_ROLLED_BACK' });
  assert.deepEqual(await call({ action: 'credit', amount: '8', transaction_id: 'c1', round_id: 'r1' }), { ok: false, error: 'TRANSACTION_ROLLED_BACK' });
  assert.equal(player.usdt, 10);
  assert.deepEqual(player.bets, []);
});

test('rollback before its debit: ignored, and that debit can never apply later', async () => {
  const { call, player } = setup({ usdt: 10 });
  assert.equal((await call({ action: 'rollback', amount: '4', transaction_id: 'rb', ref_transaction_id: 'late', round_id: 'r' })).ok, true);
  assert.equal(player.usdt, 10);
  assert.deepEqual(await call({ action: 'debit', amount: '4', transaction_id: 'late', round_id: 'r' }), { ok: false, error: 'TRANSACTION_ROLLED_BACK' });
  assert.equal(player.usdt, 10);
});

test('a failed money move leaves no transaction behind, so the retry applies it', async () => {
  const s = setup({ usdt: 10 });
  const real = s.deps.takeStake;
  s.deps.takeStake = async () => {
    throw new Error('db down');
  };
  await assert.rejects(s.call({ action: 'debit', amount: '4', transaction_id: 'd', round_id: 'r' }));
  assert.equal(s.player.usdt, 10);
  s.deps.takeStake = real;
  assert.equal((await s.call({ action: 'debit', amount: '4', transaction_id: 'd', round_id: 'r' })).ok, true);
  assert.equal(s.player.usdt, 9);
});
