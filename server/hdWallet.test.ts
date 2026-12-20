import assert from 'node:assert/strict';
import test from 'node:test';
import {
  derivationPathForUser,
  readHdConfig,
  rawToUsd,
  scanHdDeposits,
  sweepHdDeposits,
  usdToRaw,
  type HdChain,
  type HdScanState,
  type TransferLog,
} from './hdWalletCore.ts';

const MNEMONIC = 'test test test test test test test test test test test junk';
const cfgOf = (extra: Record<string, string> = {}) =>
  readHdConfig({
    HD_WALLET_ENABLED: 'true',
    HD_WALLET_MNEMONIC: MNEMONIC,
    HD_CONFIRMATIONS: '10',
    HD_MIN_DEPOSIT_USD: '1',
    HD_MIN_SWEEP_USD: '5',
    ...extra,
  });
const E18 = 10n ** 18n;

class FakeChain implements HdChain {
  head = 1000;
  logs: TransferLog[] = [];
  usdt = new Map<string, bigint>();
  bnb = new Map<string, bigint>();
  gas = 3_000_000_000n;
  topUps: Array<[string, bigint]> = [];
  sweeps: Array<[string, string, bigint]> = [];
  queried: Array<[number, number]> = [];
  async getBlockNumber() { return this.head; }
  async getTransferLogs(to: string[], from: number, end: number) {
    this.queried.push([from, end]);
    return this.logs.filter((l) => to.includes(l.to) && l.blockNumber >= from && l.blockNumber <= end);
  }
  async usdtBalance(a: string) { return this.usdt.get(a) ?? 0n; }
  async bnbBalance(a: string) { return this.bnb.get(a) ?? 0n; }
  async gasPrice() { return this.gas; }
  async topUpGas(to: string, wei: bigint) {
    this.topUps.push([to, wei]);
    this.bnb.set(to, (this.bnb.get(to) ?? 0n) + wei);
    return '0xtopup';
  }
  async sweep(path: string, to: string, amt: bigint) {
    this.sweeps.push([path, to, amt]);
    return '0xsweep';
  }
}

test('derivation path is deterministic, per-user and non-hardened', () => {
  const a = derivationPathForUser('user_1');
  assert.equal(a, derivationPathForUser('user_1'));
  assert.notEqual(a, derivationPathForUser('user_2'));
  assert.match(a, /^m\/44'\/60'\/0'\/\d+\/\d+$/);
  const [, , , , x, y] = a.split('/').map((s) => Number(s.replace("'", '')));
  assert.ok(x < 2 ** 31 && y < 2 ** 31);
});

test('config: problems reported only when enabled / sweeping', () => {
  assert.deepEqual(readHdConfig({}).problems, []);
  assert.equal(cfgOf().problems.length, 0);
  assert.equal(readHdConfig({ HD_WALLET_ENABLED: 'true' }).problems.length, 1);
  const sweepBad = cfgOf({ HD_SWEEP_ENABLED: 'true' });
  assert.equal(sweepBad.problems.length, 2);
  const ok = cfgOf({
    HD_SWEEP_ENABLED: 'true',
    HD_MOTHER_ADDRESS: '0x' + 'ab'.repeat(20),
    HD_GAS_STATION_PRIVATE_KEY: '0x' + '11'.repeat(32),
  });
  assert.equal(ok.problems.length, 0);
});

test('amount conversion floors to 6 decimals', () => {
  assert.equal(rawToUsd(12n * E18 + E18 / 2n), 12.5);
  assert.equal(rawToUsd(1n), 0);
  assert.equal(usdToRaw(5), 5n * E18);
});

function scanSetup(chain: FakeChain, credited: string[], used = new Set<string>()) {
  const state: HdScanState = { lastScannedBlock: null, lastRunAt: null, lastError: null, credited: 0 };
  const watched = new Map([['0xaaaa', 'u1'], ['0xbbbb', 'u2']]);
  return {
    state,
    deps: {
      chain,
      cfg: cfgOf({ HD_SCAN_LOOKBACK_BLOCKS: '500' }),
      state,
      watched: () => watched,
      isUsed: (k: string) => used.has(k) || credited.includes(k),
      credit: (d: { key: string; userId: string; amountUsd: number }) => {
        credited.push(d.key);
        return true;
      },
    },
  };
}

test('scan credits only confirmed, above-minimum deposits once', async () => {
  const chain = new FakeChain();
  chain.logs = [
    { txHash: '0xH1', logIndex: 1, blockNumber: 800, to: '0xaaaa', amountRaw: 25n * E18 },
    { txHash: '0xH2', logIndex: 2, blockNumber: 995, to: '0xaaaa', amountRaw: 25n * E18 }, // unconfirmed (head-10 = 990)
    { txHash: '0xH3', logIndex: 3, blockNumber: 810, to: '0xbbbb', amountRaw: E18 / 2n }, // below $1
    { txHash: '0xH4', logIndex: 4, blockNumber: 820, to: '0xcccc', amountRaw: 25n * E18 }, // not ours
  ];
  const credited: string[] = [];
  const { deps, state } = scanSetup(chain, credited);
  const r1 = await scanHdDeposits(deps);
  assert.equal(r1.credited, 1);
  assert.deepEqual(credited, ['0xh1']);
  assert.equal(state.lastScannedBlock, 990);
  // new blocks arrive: the previously unconfirmed deposit is credited, nothing is repeated
  chain.head = 1010;
  const r2 = await scanHdDeposits(deps);
  assert.equal(r2.credited, 1);
  assert.deepEqual(credited, ['0xh1', '0xh2']);
  assert.ok(chain.queried.every(([a, b]) => b - a < 2000));
});

test('rescan from an earlier block never double-credits', async () => {
  const chain = new FakeChain();
  chain.logs = [{ txHash: '0xH1', logIndex: 1, blockNumber: 800, to: '0xaaaa', amountRaw: 25n * E18 }];
  const credited: string[] = [];
  const { deps } = scanSetup(chain, credited);
  await scanHdDeposits(deps);
  const again = await scanHdDeposits(deps, 700);
  assert.equal(again.credited, 0);
  assert.deepEqual(credited, ['0xh1']);
});

test('two transfers to one address in one tx get distinct keys', async () => {
  const chain = new FakeChain();
  chain.logs = [
    { txHash: '0xH1', logIndex: 5, blockNumber: 800, to: '0xaaaa', amountRaw: 10n * E18 },
    { txHash: '0xH1', logIndex: 9, blockNumber: 800, to: '0xaaaa', amountRaw: 10n * E18 },
  ];
  const credited: string[] = [];
  const { deps } = scanSetup(chain, credited);
  await scanHdDeposits(deps);
  assert.deepEqual(credited, ['0xh1', '0xh1#9']);
});

test('a failing RPC chunk leaves the cursor so nothing is skipped', async () => {
  const chain = new FakeChain();
  chain.logs = [{ txHash: '0xH1', logIndex: 1, blockNumber: 800, to: '0xaaaa', amountRaw: 25n * E18 }];
  const orig = chain.getTransferLogs.bind(chain);
  let fail = true;
  chain.getTransferLogs = async (...a) => {
    if (fail) throw new Error('rpc down');
    return orig(...a);
  };
  const credited: string[] = [];
  const { deps, state } = scanSetup(chain, credited);
  await assert.rejects(scanHdDeposits(deps));
  assert.equal(state.lastScannedBlock, null);
  fail = false;
  const r = await scanHdDeposits(deps);
  assert.equal(r.credited, 1);
});

const sweepCfg = () =>
  cfgOf({
    HD_SWEEP_ENABLED: 'true',
    HD_MOTHER_ADDRESS: '0x' + 'ab'.repeat(20),
    HD_GAS_STATION_PRIVATE_KEY: '11'.repeat(32),
  });

test('sweep tops up gas, then moves the full balance to the mother wallet', async () => {
  const chain = new FakeChain();
  chain.usdt.set('0xaaaa', 40n * E18);
  chain.usdt.set('0xbbbb', 2n * E18); // below min sweep
  const swept: string[] = [];
  const empty: string[] = [];
  const res = await sweepHdDeposits({
    chain,
    cfg: sweepCfg(),
    candidates: () => [
      { address: '0xaaaa', userId: 'u1', path: "m/44'/60'/0'/1/2" },
      { address: '0xbbbb', userId: 'u2', path: "m/44'/60'/0'/3/4" },
      { address: '0xdddd', userId: 'u3', path: "m/44'/60'/0'/5/6" },
    ],
    onSwept: (r) => swept.push(r.address),
    onEmpty: (a) => empty.push(a),
  });
  assert.equal(res.length, 1);
  assert.equal(chain.topUps.length, 1);
  assert.equal(chain.topUps[0][1], (3_000_000_000n * 90_000n * 12n) / 10n);
  assert.deepEqual(chain.sweeps, [["m/44'/60'/0'/1/2", '0x' + 'ab'.repeat(20), 40n * E18]]);
  assert.deepEqual(empty, ['0xdddd']);
  assert.equal(res[0].error, undefined);
});

test('sweep skips the gas top-up when the address already has enough BNB', async () => {
  const chain = new FakeChain();
  chain.usdt.set('0xaaaa', 40n * E18);
  chain.bnb.set('0xaaaa', 10n ** 16n);
  await sweepHdDeposits({
    chain,
    cfg: sweepCfg(),
    candidates: () => [{ address: '0xaaaa', userId: 'u1', path: "m/44'/60'/0'/1/2" }],
    onSwept: () => {},
    onEmpty: () => {},
  });
  assert.equal(chain.topUps.length, 0);
  assert.equal(chain.sweeps.length, 1);
});

test('sweep is a no-op when disabled, and refuses absurd gas top-ups', async () => {
  const chain = new FakeChain();
  chain.usdt.set('0xaaaa', 40n * E18);
  const cand = [{ address: '0xaaaa', userId: 'u1', path: "m/44'/60'/0'/1/2" }];
  const off = await sweepHdDeposits({ chain, cfg: cfgOf(), candidates: () => cand, onSwept: () => {}, onEmpty: () => {} });
  assert.equal(off.length, 0);
  assert.equal(chain.sweeps.length, 0);

  chain.gas = 10n ** 15n; // 0.001 BNB per gas unit => huge top-up
  const res = await sweepHdDeposits({ chain, cfg: sweepCfg(), candidates: () => cand, onSwept: () => {}, onEmpty: () => {} });
  assert.match(res[0].error || '', /HD_MAX_GAS_TOPUP_BNB/);
  assert.equal(chain.topUps.length, 0);
  assert.equal(chain.sweeps.length, 0);
});

test('a failed sweep is reported and does not stop other addresses', async () => {
  const chain = new FakeChain();
  chain.usdt.set('0xaaaa', 40n * E18);
  chain.usdt.set('0xbbbb', 40n * E18);
  chain.bnb.set('0xaaaa', 10n ** 17n);
  chain.bnb.set('0xbbbb', 10n ** 17n);
  const orig = chain.sweep.bind(chain);
  chain.sweep = async (p, t, a) => {
    if (p.endsWith('/2')) throw new Error('nonce too low');
    return orig(p, t, a);
  };
  const res = await sweepHdDeposits({
    chain,
    cfg: sweepCfg(),
    candidates: () => [
      { address: '0xaaaa', userId: 'u1', path: "m/44'/60'/0'/1/2" },
      { address: '0xbbbb', userId: 'u2', path: "m/44'/60'/0'/3/4" },
    ],
    onSwept: () => {},
    onEmpty: () => {},
  });
  assert.equal(res[0].error, 'nonce too low');
  assert.equal(res[1].error, undefined);
  assert.equal(chain.sweeps.length, 1);
});
