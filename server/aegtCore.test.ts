import assert from 'node:assert/strict';
import test from 'node:test';
import { aegtBody, mayAutoApprove, parseAegt, playerReasons } from './aegtCore.ts';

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

test('oversized photos are not sent', () => {
  const image = (bytes: number) => ({ mime: 'image/jpeg', data: Buffer.alloc(bytes) });
  assert.ok(aegtBody({ level: 'level_1', fields: {}, images: { id_front: image(1000) } }));
  assert.equal(aegtBody({ level: 'level_1', fields: {}, images: { id_front: image(3_000_000) } }), null);
});

test('the player is told in general words why a person has to look', () => {
  const answer = (extra: object) => parseAegt({ ref: 'r', status: 'manual_review', ...extra })!;
  assert.match(playerReasons(answer({ checks: { name_matches: false } }), [])[0], /name you typed/);
  assert.equal(playerReasons(answer({ checks: { name_matches: false } }), []).length, 1);
  assert.match(playerReasons(answer({}), ['edited'])[0], /screenshot or edited/);
  assert.match(playerReasons(answer({}), [])[0], /could not confirm/);
});
