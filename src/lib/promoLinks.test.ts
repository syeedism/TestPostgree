import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isPromoExternalTarget,
  normalizePromoUrl,
  sanitizePromoAnimation,
  sanitizePromoTarget,
} from './promoLinks.ts';

test('accepts http(s) links and assumes https for bare domains', () => {
  assert.equal(normalizePromoUrl('https://example.com/offer?x=1'), 'https://example.com/offer?x=1');
  assert.equal(normalizePromoUrl('http://example.com'), 'http://example.com/');
  assert.equal(normalizePromoUrl('t.me/Hourdrop'), 'https://t.me/Hourdrop');
  assert.equal(normalizePromoUrl('  https://example.com  '), 'https://example.com/');
});

test('rejects dangerous or malformed links', () => {
  for (const bad of ['javascript:alert(1)', 'data:text/html,hi', 'file:///etc/passwd', 'ftp://example.com',
    'https://user:pass@example.com', 'https://', '', '   ', 'nodot', 'https://' + 'a'.repeat(600) + '.com', 42, null, undefined]) {
    assert.equal(normalizePromoUrl(bad), null, String(bad));
  }
});

test('sanitizePromoTarget keeps internal targets, valid links, and falls back to wallet', () => {
  assert.equal(sanitizePromoTarget('rain'), 'rain');
  assert.equal(sanitizePromoTarget('games'), 'games');
  assert.equal(sanitizePromoTarget('https://example.com/x'), 'https://example.com/x');
  assert.equal(sanitizePromoTarget('javascript:alert(1)'), 'wallet');
  assert.equal(sanitizePromoTarget(undefined), 'wallet');
  assert.equal(isPromoExternalTarget('rain'), false);
  assert.equal(isPromoExternalTarget('https://example.com'), true);
});

test('animation defaults to slide and only accepts slide or flip', () => {
  assert.equal(sanitizePromoAnimation('flip'), 'flip');
  assert.equal(sanitizePromoAnimation('slide'), 'slide');
  assert.equal(sanitizePromoAnimation('spin'), 'slide');
  assert.equal(sanitizePromoAnimation(undefined, 'flip'), 'flip');
});
