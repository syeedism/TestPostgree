import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { test } from 'node:test';
import { createConnector } from './server.mjs';

const listen = (h) => new Promise((r) => { const s = http.createServer(h).listen(0, '127.0.0.1', () => r([s, `http://127.0.0.1:${s.address().port}`])); });

test('sign in, list tools, read and change through the site door', async () => {
  const seen = [];
  const [site, siteUrl] = await listen((req, res) => {
    seen.push([req.method, req.url, req.headers['x-hd-connector']]);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ users: [{ username: 'maxx', passwordHash: 'x', avatarUrl: 'data:image/png;base64,AA' }, { username: 'bob' }] }));
  });
  const env = { CONNECTOR_PASSWORD: 'p'.repeat(20), HD_CONNECTOR_KEY: 'k'.repeat(40), PUBLIC_URL: 'http://127.0.0.1', SITE_URL: siteUrl };
  const [srv, base] = await listen(createConnector(env));
  const post = (path, body, headers = {}, form = false) => fetch(base + path, { method: 'POST', redirect: 'manual', headers: { 'content-type': form ? 'application/x-www-form-urlencoded' : 'application/json', ...headers }, body: form ? String(new URLSearchParams(body)) : JSON.stringify(body) });

  assert.equal((await post('/mcp', { id: 1, method: 'tools/list' })).status, 401);
  assert.equal((await post('/register', { redirect_uris: ['https://evil.example/cb'] })).status, 400);
  const redirect_uri = 'https://claude.ai/api/mcp/auth_callback';
  const { client_id } = await (await post('/register', { redirect_uris: [redirect_uri] })).json();
  const verifier = 'v'.repeat(50);
  const form = { client_id, redirect_uri, state: 's', code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url') };
  assert.equal((await post('/authorize', { ...form, password: 'wrong' }, {}, true)).status, 401);
  const ok = await post('/authorize', { ...form, password: env.CONNECTOR_PASSWORD }, {}, true);
  const code = new URL(ok.headers.get('location')).searchParams.get('code');
  const exchange = { grant_type: 'authorization_code', code, code_verifier: verifier, client_id, redirect_uri };
  const { access_token, refresh_token } = await (await post('/token', exchange, {}, true)).json();
  assert.equal((await post('/token', exchange, {}, true)).status, 400, 'a code works once');
  assert.equal((await post('/mcp', { id: 1, method: 'ping' }, { authorization: `Bearer ${refresh_token}` })).status, 401);

  const rpc = async (method, params) => (await (await post('/mcp', { jsonrpc: '2.0', id: 1, method, params }, { authorization: `Bearer ${access_token}` })).json()).result;
  assert.deepEqual((await rpc('tools/list')).tools.map((t) => t.name), ['list_actions', 'read', 'change']);
  const read = await rpc('tools/call', { name: 'read', arguments: { path: '/admin/overview', search: 'maxx' } });
  assert.deepEqual(JSON.parse(read.content[0].text), { users: [{ username: 'maxx' }] });
  await rpc('tools/call', { name: 'change', arguments: { method: 'POST', path: '/admin/rain/trigger', summary: 'start rain' } });
  assert.equal((await rpc('tools/call', { name: 'read', arguments: { path: '/admin/../wallet' } })).isError, true);
  assert.deepEqual(seen.map((s) => s.slice(0, 2)), [['GET', '/api/admin/overview'], ['POST', '/api/admin/rain/trigger']]);
  assert.equal(seen[0][2], env.HD_CONNECTOR_KEY);
  srv.close(); site.close();
});
