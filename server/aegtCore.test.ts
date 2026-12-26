import assert from 'node:assert/strict';
import test from 'node:test';
import { createHmac } from 'node:crypto';
import { mayAutoApprove, openCallback, parseAegt, playerReasons } from './aegtCore.ts';

const ok = { ok: true, ref: 'KYC-1', status: 'approved', decision: 'approve', risk_score: 5, age_ok: true, checks: { name_matches: true }, summary: 'fine' };

test('only a clean pass is approved without the admin', () => {
  assert.equal(mayAutoApprove('level_1', parseAegt(ok)!, []), true);
  assert.equal(mayAutoApprove('level_3', parseAegt(ok)!, []), true);
  assert.equal(mayAutoApprove('level_3', parseAegt({ ...ok, checks: { face_matches: false } })!, []), false);
  assert.equal(mayAutoApprove('level_1', parseAegt(ok)!, ['edited']), false);
  assert.equal(mayAutoApprove('level_1', parseAegt({ ...ok, status: 'manual_review' })!, []), false);
  assert.equal(mayAutoApprove('level_1', parseAegt({ ...ok, checks: { name_matches: false } })!, []), false);
  assert.equal(mayAutoApprove('level_1', parseAegt({ ...ok, age_ok: false })!, []), false);
  assert.equal(parseAegt({ ok: false, error: 'bad key' }), null);
});

test('only AEGT, signing with our key, can report a result', () => {
  const payload = JSON.stringify({ ref: 'r' });
  const signature = createHmac('sha256', 'key').update(payload).digest('hex');
  assert.deepEqual(openCallback({ payload, signature }, 'key'), { ref: 'r' });
  assert.equal(openCallback({ payload, signature }, 'other'), null);
  assert.equal(openCallback({ payload: payload + ' ', signature }, 'key'), null);
  assert.equal(openCallback({ payload, signature: 'x' }, 'key'), null);
  assert.equal(openCallback({ payload, signature }, ''), null);
});

test('any failed check keeps the admin in the loop', () => {
  assert.equal(mayAutoApprove('level_1', parseAegt({ ...ok, checks: { number_matches: false } })!, []), false);
});

test('the player is told in general words why a person has to look', () => {
  const answer = (extra: object) => parseAegt({ ref: 'r', status: 'manual_review', ...extra })!;
  assert.match(playerReasons(answer({ checks: { name_matches: false } }), [])[0], /name you typed/);
  assert.equal(playerReasons(answer({ checks: { name_matches: false } }), []).length, 1);
  assert.match(playerReasons(answer({}), ['edited'])[0], /screenshot or edited/);
  assert.match(playerReasons(answer({}), [])[0], /could not confirm/);
});
