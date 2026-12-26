import test from 'node:test';
import assert from 'node:assert/strict';
import { isVipReloadNotification, reloadState } from './vipReload.ts';

const base = { id: 'vr_1', amountUsd: 5, wagerMult: 0, note: '', grantedAt: 0, expiresAt: null, claimedAt: null };

test('reload notifications are told apart by id', () => {
  assert.equal(isVipReloadNotification('ntf_vipreload_abc_123'), true);
  assert.equal(isVipReloadNotification('ntf_social_abc'), false);
  assert.equal(isVipReloadNotification('ntf_123'), false);
});

test('reload state: ready, claimed, expired', () => {
  assert.equal(reloadState(base, 1000), 'ready');
  assert.equal(reloadState({ ...base, expiresAt: 2000 }, 1000), 'ready');
  assert.equal(reloadState({ ...base, expiresAt: 1000 }, 1000), 'expired');
  assert.equal(reloadState({ ...base, claimedAt: 500, expiresAt: 100 }, 1000), 'claimed');
});
