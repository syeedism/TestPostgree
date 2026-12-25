import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { avatarReplacer, lookupAvatar, avatarLink, createRateLimiter, packJson } from './slimPayload.ts';

const png = 'data:image/png;base64,' + Buffer.from('x'.repeat(5000)).toString('base64');

test('pictures become short links that resolve to the same bytes', () => {
  const out = JSON.parse(JSON.stringify({ chat: [{ avatarUrl: png }, { avatarUrl: png }] }, avatarReplacer));
  assert.equal(out.chat[0].avatarUrl, avatarLink(png));
  assert.ok(out.chat[0].avatarUrl.length < 60);
  const hit = lookupAvatar(out.chat[0].avatarUrl.split('/').pop()!, () => []);
  assert.equal(hit?.type, 'image/png');
  assert.equal(hit?.body.toString(), 'x'.repeat(5000));
});

test('other values are untouched', () => {
  const v = { avatarUrl: 'https://example.com/a.png', note: png };
  assert.deepEqual(JSON.parse(JSON.stringify(v, avatarReplacer)), v);
});

test('after a restart a link is found again from stored pictures', () => {
  const other = 'data:image/webp;base64,' + Buffer.from('later').toString('base64');
  const id = avatarLink(other).split('/').pop()!;
  assert.equal(lookupAvatar(id, () => [undefined, other])?.body.toString(), 'later');
  assert.equal(lookupAvatar('nope', () => [other]), null);
});

test('rate limiter allows a burst, blocks a flood, then refills', () => {
  let now = 0;
  const allow = createRateLimiter(3, 1, () => now);
  assert.deepEqual([1, 2, 3, 4].map(() => allow('a')), [true, true, true, false]);
  assert.equal(allow('b'), true);
  now = 1000;
  assert.equal(allow('a'), true);
  assert.equal(allow('a'), false);
});

test('large JSON is gzipped only when the client accepts it', async () => {
  const data = { s: 'a'.repeat(5000) };
  const zipped = await packJson(data, 'gzip, br');
  assert.equal(zipped.encoding, 'gzip');
  assert.deepEqual(JSON.parse(gunzipSync(zipped.body).toString()), data);
  assert.equal((await packJson(data, undefined)).encoding, null);
});
