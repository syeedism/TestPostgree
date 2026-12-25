import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cancelError, decisionError } from './withdrawalFlow.ts';
import type { TransactionRecord } from './types.ts';

const wd = (extra: Partial<TransactionRecord> = {}): TransactionRecord => ({
  id: 't1', userId: 'u1', type: 'withdrawal', currency: 'USDT', amount: -5, usdValue: 5, details: '', status: 'pending', createdAt: 1, ...extra,
});

test('a player can cancel only their own waiting withdrawal', () => {
  assert.equal(cancelError(wd(), 'u1', false), null);
  assert.equal(cancelError(wd(), 'u2', false)?.status, 404);
  assert.equal(cancelError(undefined, 'u1', false)?.status, 404);
  assert.equal(cancelError(wd({ type: 'deposit' }), 'u1', false)?.status, 404);
});

test('no cancel once processing, closed, or suspended', () => {
  assert.equal(cancelError(wd({ processingAt: 5 }), 'u1', false)?.status, 409);
  assert.equal(cancelError(wd({ status: 'approved' }), 'u1', false)?.status, 409);
  assert.equal(cancelError(wd({ status: 'rejected' }), 'u1', false)?.status, 409);
  assert.equal(cancelError(wd(), 'u1', true)?.status, 403);
});

test('admin goes processing first, then processed', () => {
  assert.match(decisionError(wd(), 'approve')!, /processing first/);
  assert.equal(decisionError(wd(), 'processing'), null);
  assert.equal(decisionError(wd({ processingAt: 5 }), 'approve'), null);
  assert.ok(decisionError(wd({ processingAt: 5 }), 'processing'));
  assert.ok(decisionError(wd({ type: 'deposit' }), 'processing'));
  assert.equal(decisionError(wd({ type: 'deposit' }), 'approve'), null);
  assert.equal(decisionError(wd(), 'reject'), null);
});

test('an automatic payment in progress cannot be refunded or paid again by hand', () => {
  const auto = wd({ processingAt: 5, reviewedBy: 'auto-withdraw' });
  assert.ok(decisionError(auto, 'reject'));
  assert.ok(decisionError(auto, 'approve'));
  assert.equal(decisionError(auto, 'reject_no_refund'), null);
});
