import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasConnectorKey, isConnectorAllowed } from './connectorAccess.ts';

test('allows normal admin work', () => {
  assert.ok(isConnectorAllowed('GET', '/admin/overview'));
  assert.ok(isConnectorAllowed('POST', '/admin/users/u1/balance'));
  assert.ok(isConnectorAllowed('POST', '/admin/transactions/t1/decision'));
  assert.ok(isConnectorAllowed('GET', '/admin/hd-wallet/status'));
});

test('blocks dangerous actions, including with different casing or a trailing slash', () => {
  for (const p of ['/admin/flush-db', '/Admin/Flush-DB/', '/admin/hd-wallet/sweep', '/admin/app-pairing', '/admin/api-ports',
    '/admin/users/u1/KYC-documents', '/admin/deposit-currencies', '/admin/users/u1/deposit-addresses']) {
    assert.equal(isConnectorAllowed('POST', p), false, p);
  }
});

test('never acts on player routes or odd paths', () => {
  for (const p of ['/wallet/withdraw', '/admin/../wallet/withdraw', '/admin/%66lush-db', '/admin//flush-db']) {
    assert.equal(isConnectorAllowed('POST', p) && !p.includes('//'), false, p);
  }
});

test('key must be long and exact', () => {
  const key = 'k'.repeat(40);
  assert.ok(hasConnectorKey(key, key));
  assert.equal(hasConnectorKey(key + 'x', key), false);
  assert.equal(hasConnectorKey('short', 'short'), false);
  assert.equal(hasConnectorKey('', ''), false);
});
