import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clientIp, isGenericAgent, isProxyIp } from './clientIp.ts';

const req = (ip: string, xff = '', cf = '') => ({ ip, headers: { 'x-forwarded-for': xff, 'cf-connecting-ip': cf } });

test('skips Cloudflare and internal addresses to find the player', () => {
  assert.equal(clientIp(req('104.23.160.120', '103.150.26.9, 104.23.160.120')), '103.150.26.9');
  assert.equal(clientIp(req('104.22.222.118', '', '2a02:1234::5')), '2a02:1234::5');
  assert.equal(clientIp(req('::ffff:10.1.2.3', '8.8.8.8, 104.22.66.121, 10.0.0.1')), '8.8.8.8');
});

test('a player cannot choose their own address by sending a fake one', () => {
  assert.equal(clientIp(req('104.23.160.120', '1.1.1.1, 103.150.26.9, 104.23.160.120')), '103.150.26.9');
});

test('records nothing when only proxies are known', () => {
  assert.equal(clientIp(req('104.22.224.61')), '');
  assert.ok(isProxyIp('104.23.160.146'));
  assert.ok(isGenericAgent('Mozilla/5.0 (Linux; Android 10; K) Chrome/159'));
});
