import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AUTO_REVIEWER, manualReason, quotedBnb, readAutoConfig, type Candidate } from './autoWithdrawCore.ts';
import type { TransactionRecord } from './types.ts';

const NOW = 10 * 86_400_000;
const addr = `0x${'a'.repeat(40)}`;
const cfg = readAutoConfig({});
const tx = (extra: Partial<TransactionRecord> = {}): TransactionRecord => ({
  id: 't1', userId: 'u1', type: 'withdrawal', currency: 'USDT', amount: -5, usdValue: 5, details: '',
  status: 'pending', network: 'BEP20', address: addr, createdAt: NOW - 600_000, ...extra,
});
const c = (extra: Partial<Candidate> = {}): Candidate => ({
  tx: tx(), user: { suspended: false, hasDeposited: true, createdAt: 0 }, history: [],
  depositAddresses: new Set(), enabledSince: NOW - 3_600_000, now: NOW, ...extra,
});

test('a small request from an established player is paid', () => {
  assert.equal(manualReason(c(), cfg), null);
});

test('risky requests stay manual', () => {
  const cases: Partial<Candidate>[] = [
    { tx: tx({ amount: -10.01 }) },
    { tx: tx({ network: 'ERC20' }) },
    { tx: tx({ address: '8mCwSolanaLooking111111' }) },
    { tx: tx({ processingAt: 1 }) },
    { tx: tx({ createdAt: NOW - 1000 }) },
    { enabledSince: NOW },
    { user: { suspended: true, hasDeposited: true, createdAt: 0 } },
    { user: { suspended: false, hasDeposited: false, createdAt: 0 } },
    { user: { suspended: false, hasDeposited: true, createdAt: NOW - 86_400_000 } },
    { depositAddresses: new Set([addr]) },
    { history: [tx({ id: 'x', userId: 'u2' })] },
    { badgeReview: true },
  ];
  for (const x of cases) assert.ok(manualReason(c(x), cfg), JSON.stringify(x, (_k, v) => (v instanceof Set ? [...v] : v)));
});

test('daily limits count only automatic payments of the last 24 hours', () => {
  const paid = (amount: number, userId: string, processingAt = NOW - 1000) =>
    tx({ id: `p${amount}${userId}`, userId, amount: -amount, status: 'approved', reviewedBy: AUTO_REVIEWER, processingAt, address: userId === 'u1' ? addr : `0x${'b'.repeat(40)}` });
  assert.equal(manualReason(c({ history: [paid(16, 'u1')] }), cfg), 'player daily limit');
  assert.equal(manualReason(c({ history: [paid(96, 'u9')] }), cfg), 'site daily limit');
  assert.equal(manualReason(c({ history: [paid(96, 'u9', NOW - 90_000_000)] }), cfg), null);
});

test('a bad or missing key gives no key', () => {
  assert.equal(readAutoConfig({ AUTO_WD_PRIVATE_KEY: 'abc' }).privateKey, '');
  assert.equal(readAutoConfig({ AUTO_WD_PRIVATE_KEY: 'f'.repeat(64) }).privateKey, `0x${'f'.repeat(64)}`);
});


test('BNB quote is read back from the request text and must add up', () => {
  const text = 'BNB (BNB·BEP20) withdrawal pending admin approval (5–20 mins · KYC Verified): 0.012345 BNB (≈ 7.5 USDT @ $607.5300) to 0xabc...';
  assert.deepEqual(quotedBnb(text, 7.5), { bnb: '0.012345', priceUsd: 607.53 });
  assert.equal(quotedBnb(text, 9), null); // amount taken from the balance differs
  assert.equal(quotedBnb('0.5 BNB (≈ 7.5 USDT @ $607.5300)', 7.5), null); // BNB × price does not match
  assert.equal(quotedBnb('7.5 USDT', 7.5), null);
});

test('USDC and BNB on BNB Chain may be paid automatically; other networks wait', () => {
  const okBnb = 'x: 0.012345 BNB (≈ 7.5 USDT @ $607.5300) to 0x';
  assert.equal(manualReason(c({ tx: tx({ network: 'USDC·BEP20' }) }), cfg), null);
  assert.equal(manualReason(c({ tx: tx({ network: 'BNB·BEP20', amount: -7.5, details: okBnb }) }), cfg), null);
  assert.equal(manualReason(c({ tx: tx({ network: 'BNB·BEP20', amount: -7.5, details: 'no quote' }) }), cfg), 'BNB amount could not be read from the request');
  assert.equal(manualReason(c({ tx: tx({ network: 'SOL' }) }), cfg), 'not BEP20');
  assert.equal(manualReason(c({ tx: tx({ network: 'USDC·BEP20', address: '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d' }) }), cfg), 'bad address');
});
