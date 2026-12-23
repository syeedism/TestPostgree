/**
 * Universal API Port: lets the admin connect an outside game provider (or any JSON API) from the admin panel
 * without a code change. The admin pastes the key, picks how the key is sent, describes the "game list" and
 * "launch game" requests with {{placeholders}} and says which fields in the answer hold the game id, name, picture
 * and so on. Then Test shows the raw answer, Sync imports the games, and the admin switches games on and marks them
 * Featured. Players see the enabled games in the lobby and open them through the provider's launch link.
 *
 * Safety:
 *  - Keys and secrets are stored encrypted, never sent back to the browser, and hidden in every test preview.
 *  - Requests only go to the https host the admin configured. Private/internal addresses and redirects are refused.
 *  - This module never moves money. A provider that needs a wallet bridge (bets/wins sent to us) needs its own
 *    reviewed connector once the provider's documentation is in hand; until then the inbound hook only records what
 *    the provider sends so the admin can calibrate against the documents.
 */
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import type { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import type { UserRecord } from './types.ts';

// ---------------------------------------------------------------------------
// Config model
// ---------------------------------------------------------------------------

export interface PortEndpoint {
  method: 'GET' | 'POST';
  path: string;
  query: Record<string, string>;
  /** JSON template (placeholders allowed). Sent as JSON, or turned into a form body when bodyType is "form". */
  body: string;
  bodyType: 'json' | 'form';
}

export interface PortConfig {
  baseUrl: string;
  auth: {
    type: 'none' | 'header' | 'bearer' | 'query' | 'basic' | 'hmac';
    /** Header name (header/hmac) or query parameter name (query). */
    name: string;
    prefix: string;
    hmacHeader: string;
    hmacAlgo: 'sha256' | 'sha512';
    hmacEncoding: 'hex' | 'base64';
    hmacInput: 'body' | 'timestamp+body' | 'timestamp.body';
    timestampHeader: string;
  };
  headers: Record<string, string>;
  timeoutMs: number;
  games: PortEndpoint & {
    /** Where the list of games sits in the answer, e.g. data.games ("" = the answer itself is the list). */
    listPath: string;
    imageBase: string;
    map: { id: string; name: string; image: string; category: string; provider: string; rtp: string };
  };
  launch: PortEndpoint & {
    /** Where the game link sits in the answer, e.g. data.url. */
    urlPath: string;
    mode: 'iframe' | 'redirect';
  };
}

const EMPTY_ENDPOINT: PortEndpoint = { method: 'GET', path: '', query: {}, body: '', bodyType: 'json' };

export const DEFAULT_PORT_CONFIG: PortConfig = {
  baseUrl: '',
  auth: { type: 'header', name: 'X-API-Key', prefix: '', hmacHeader: 'X-Signature', hmacAlgo: 'sha256', hmacEncoding: 'hex', hmacInput: 'body', timestampHeader: 'X-Timestamp' },
  headers: {},
  timeoutMs: 15000,
  games: { ...EMPTY_ENDPOINT, path: '/games', listPath: 'games', imageBase: '', map: { id: 'id', name: 'name', image: 'image', category: 'category', provider: 'provider', rtp: 'rtp' } },
  launch: { ...EMPTY_ENDPOINT, method: 'POST', path: '/launch', body: '{"gameId":"{{gameId}}","playerId":"{{userId}}","username":"{{username}}","currency":"{{currency}}","returnUrl":"{{returnUrl}}"}', urlPath: 'url', mode: 'iframe' },
};

function str(v: unknown, max: number, fallback = ''): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : fallback;
}

function strMap(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const [k, val] of Object.entries(v as Record<string, unknown>).slice(0, 30)) {
      if (/^[A-Za-z0-9_.\-[\]]{1,60}$/.test(k) && (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean')) out[k] = String(val).slice(0, 500);
    }
  }
  return out;
}

function pickEnum<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

function endpointOf(raw: unknown, base: PortEndpoint): PortEndpoint {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    method: pickEnum(r.method, ['GET', 'POST'] as const, base.method),
    path: str(r.path, 300, base.path),
    query: strMap(r.query),
    body: str(r.body, 4000, ''),
    bodyType: pickEnum(r.bodyType, ['json', 'form'] as const, 'json'),
  };
}

export function sanitizeConfig(raw: unknown): { ok: true; config: PortConfig } | { ok: false; error: string } {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const a = (r.auth && typeof r.auth === 'object' ? r.auth : {}) as Record<string, unknown>;
  const g = (r.games && typeof r.games === 'object' ? r.games : {}) as Record<string, unknown>;
  const l = (r.launch && typeof r.launch === 'object' ? r.launch : {}) as Record<string, unknown>;
  const m = (g.map && typeof g.map === 'object' ? g.map : {}) as Record<string, unknown>;
  const d = DEFAULT_PORT_CONFIG;

  let baseUrl = str(r.baseUrl, 300);
  if (baseUrl) {
    try {
      const u = new URL(baseUrl);
      if (u.protocol !== 'https:') return { ok: false, error: 'The base URL must start with https://' };
      if (u.username || u.password) return { ok: false, error: 'Do not put a user name or password inside the URL.' };
      if (u.search || u.hash) return { ok: false, error: 'Leave query strings out of the base URL; add them in the endpoint instead.' };
      baseUrl = `${u.origin}${u.pathname.replace(/\/+$/, '')}`;
    } catch {
      return { ok: false, error: 'The base URL is not a valid address.' };
    }
  }
  for (const [label, p] of [['games', str(g.path, 300)], ['launch', str(l.path, 300)]] as const) {
    if (p && (!p.startsWith('/') || p.includes('://') || p.includes('..'))) return { ok: false, error: `The ${label} path must start with / and stay on the same site.` };
  }
  const timeout = Math.round(Number(r.timeoutMs));
  const config: PortConfig = {
    baseUrl,
    auth: {
      type: pickEnum(a.type, ['none', 'header', 'bearer', 'query', 'basic', 'hmac'] as const, d.auth.type),
      name: str(a.name, 60, d.auth.name).replace(/[^A-Za-z0-9_.\-]/g, ''),
      prefix: str(a.prefix, 40),
      hmacHeader: str(a.hmacHeader, 60, d.auth.hmacHeader).replace(/[^A-Za-z0-9_.\-]/g, ''),
      hmacAlgo: pickEnum(a.hmacAlgo, ['sha256', 'sha512'] as const, 'sha256'),
      hmacEncoding: pickEnum(a.hmacEncoding, ['hex', 'base64'] as const, 'hex'),
      hmacInput: pickEnum(a.hmacInput, ['body', 'timestamp+body', 'timestamp.body'] as const, 'body'),
      timestampHeader: str(a.timestampHeader, 60, d.auth.timestampHeader).replace(/[^A-Za-z0-9_.\-]/g, ''),
    },
    headers: strMap(r.headers),
    timeoutMs: Number.isFinite(timeout) ? Math.min(60000, Math.max(2000, timeout)) : d.timeoutMs,
    games: {
      ...endpointOf(g, d.games),
      listPath: str(g.listPath, 120),
      imageBase: str(g.imageBase, 300),
      map: {
        id: str(m.id, 120, 'id'),
        name: str(m.name, 120, 'name'),
        image: str(m.image, 120),
        category: str(m.category, 120),
        provider: str(m.provider, 120),
        rtp: str(m.rtp, 120),
      },
    },
    launch: {
      ...endpointOf(l, d.launch),
      urlPath: str(l.urlPath, 120, 'url'),
      mode: pickEnum(l.mode, ['iframe', 'redirect'] as const, 'iframe'),
    },
  };
  if (config.launch.body) {
    // The template must still be JSON once the placeholders are filled in with harmless text.
    try {
      JSON.parse(renderTemplate(config.launch.body, SAMPLE_CTX, 'json'));
    } catch {
      return { ok: false, error: 'The launch body is not valid JSON. Example: {"gameId":"{{gameId}}","playerId":"{{userId}}"}' };
    }
  }
  if (config.games.body) {
    try {
      JSON.parse(renderTemplate(config.games.body, SAMPLE_CTX, 'json'));
    } catch {
      return { ok: false, error: 'The games body is not valid JSON.' };
    }
  }
  return { ok: true, config };
}

// ---------------------------------------------------------------------------
// Templates, answers and outbound calls
// ---------------------------------------------------------------------------

type Ctx = Record<string, string>;
const SAMPLE_CTX: Ctx = { apiKey: 'k', apiSecret: 's', timestamp: '1', timestampSec: '1', userId: 'u', username: 'name', currency: 'USDT', gameId: 'g', lang: 'en', returnUrl: 'https://x.test/', sessionId: 'sid', balance: '0' };

function renderTemplate(tpl: string, ctx: Ctx, mode: 'raw' | 'url' | 'json'): string {
  return tpl.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (_m, key: string) => {
    const v = ctx[key] ?? '';
    if (mode === 'url') return encodeURIComponent(v);
    if (mode === 'json') return JSON.stringify(v).slice(1, -1);
    return v;
  });
}

/** Reads a value from an answer: data.games, items[0].id, "a|b" = first one that exists. */
export function getPath(obj: unknown, path: string): unknown {
  for (const alt of path.split('|')) {
    const p = alt.trim().replace(/^\$\.?/, '');
    if (!p) {
      if (alt.trim() === '' || alt.trim() === '$') return obj;
      continue;
    }
    let cur: unknown = obj;
    for (const tok of p.replace(/\[(\d+)\]/g, '.$1').split('.')) {
      if (cur == null || typeof cur !== 'object') {
        cur = undefined;
        break;
      }
      cur = (cur as Record<string, unknown>)[tok];
    }
    if (cur !== undefined && cur !== null && cur !== '') return cur;
  }
  return undefined;
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
  }
  const v = ip.toLowerCase();
  if (v === '::' || v === '::1') return true;
  if (v.startsWith('::ffff:')) return isPrivateIp(v.slice(7));
  return v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe8') || v.startsWith('fe9') || v.startsWith('fea') || v.startsWith('feb');
}

async function assertPublicHost(hostname: string): Promise<void> {
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) throw new Error('That address is not allowed.');
  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) throw new Error('Internal addresses are not allowed.');
    return;
  }
  const found = await dns.lookup(hostname, { all: true }).catch(() => []);
  if (!found.length) throw new Error(`Could not find the server "${hostname}". Check the base URL.`);
  if (found.some((f) => isPrivateIp(f.address))) throw new Error('That address points to an internal network and is not allowed.');
}

interface Secrets {
  apiKey: string;
  apiSecret: string;
}

function redact(text: string, s: Secrets): string {
  let out = text;
  for (const v of [s.apiKey, s.apiSecret]) if (v && v.length >= 4) out = out.split(v).join('••••');
  return out;
}

interface CallResult {
  status: number;
  ms: number;
  text: string;
  json: unknown;
  url: string;
}

async function callPort(cfg: PortConfig, secrets: Secrets, ep: PortEndpoint, ctxIn: Ctx): Promise<CallResult> {
  if (!cfg.baseUrl) throw new Error('Set the base URL first.');
  if (!ep.path) throw new Error('This endpoint has no path yet.');
  const ts = Date.now();
  const ctx: Ctx = { ...ctxIn, apiKey: secrets.apiKey, apiSecret: secrets.apiSecret, timestamp: String(ts), timestampSec: String(Math.floor(ts / 1000)) };
  const base = new URL(cfg.baseUrl);
  const url = new URL(`${base.origin}${base.pathname.replace(/\/$/, '')}${renderTemplate(ep.path, ctx, 'url')}`);
  if (url.origin !== base.origin) throw new Error('The path points to a different site.');
  for (const [k, v] of Object.entries(ep.query)) url.searchParams.set(k, renderTemplate(v, ctx, 'raw'));

  const headers: Record<string, string> = { Accept: 'application/json', 'User-Agent': 'HourDrop-ApiPort/1' };
  for (const [k, v] of Object.entries(cfg.headers)) headers[k] = renderTemplate(v, ctx, 'raw');

  let body: string | undefined;
  if (ep.method === 'POST') {
    const filled = ep.body ? renderTemplate(ep.body, ctx, 'json') : '{}';
    if (ep.bodyType === 'form') {
      const obj = JSON.parse(filled) as Record<string, unknown>;
      body = new URLSearchParams(Object.entries(obj).map(([k, v]) => [k, String(v)])).toString();
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
    } else {
      JSON.parse(filled);
      body = filled;
      headers['Content-Type'] = 'application/json';
    }
  }

  const a = cfg.auth;
  const keyed = a.prefix ? `${a.prefix}${secrets.apiKey}` : secrets.apiKey;
  if (a.type === 'header' && secrets.apiKey) headers[a.name || 'X-API-Key'] = keyed;
  else if (a.type === 'bearer' && secrets.apiKey) headers.Authorization = `Bearer ${secrets.apiKey}`;
  else if (a.type === 'query' && secrets.apiKey) url.searchParams.set(a.name || 'api_key', keyed);
  else if (a.type === 'basic') headers.Authorization = `Basic ${Buffer.from(`${secrets.apiKey}:${secrets.apiSecret}`).toString('base64')}`;
  else if (a.type === 'hmac') {
    if (secrets.apiKey) headers[a.name || 'X-API-Key'] = keyed;
    const raw = body ?? '';
    const input = a.hmacInput === 'timestamp+body' ? `${ctx.timestamp}${raw}` : a.hmacInput === 'timestamp.body' ? `${ctx.timestamp}.${raw}` : raw;
    headers[a.hmacHeader || 'X-Signature'] = crypto.createHmac(a.hmacAlgo, secrets.apiSecret).update(input).digest(a.hmacEncoding);
    if (a.hmacInput !== 'body') headers[a.timestampHeader || 'X-Timestamp'] = ctx.timestamp;
  }

  await assertPublicHost(url.hostname);
  const started = Date.now();
  const res = await fetch(url, { method: ep.method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(cfg.timeoutMs) });
  if (res.status >= 300 && res.status < 400) {
    throw new Error(`The provider redirected the request (${res.status}) to ${redact(String(res.headers.get('location') || 'another address'), secrets)}. Use that address as the base URL.`);
  }
  const text = await res.text();
  if (text.length > 3_000_000) throw new Error('The answer is too large (over 3 MB).');
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: res.status, ms: Date.now() - started, text, json, url: redact(url.toString(), secrets) };
}

export interface MappedGame {
  id: string;
  name: string;
  image: string;
  category: string;
  provider: string;
  rtp: string;
}

function safeImage(v: unknown, imageBase: string): string {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) return '';
  try {
    const u = new URL(s, imageBase || undefined);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString().slice(0, 500) : '';
  } catch {
    return '';
  }
}

export function mapGames(json: unknown, cfg: PortConfig['games'], fallbackProvider: string): { total: number; games: MappedGame[] } {
  let list = cfg.listPath ? getPath(json, cfg.listPath) : json;
  if (list && !Array.isArray(list) && typeof list === 'object') list = Object.values(list as Record<string, unknown>);
  if (!Array.isArray(list)) return { total: 0, games: [] };
  const seen = new Set<string>();
  const games: MappedGame[] = [];
  for (const item of list.slice(0, 3000)) {
    const id = getPath(item, cfg.map.id);
    if (id === undefined || id === null || typeof id === 'object') continue;
    const gid = String(id).slice(0, 120);
    if (!gid || seen.has(gid)) continue;
    seen.add(gid);
    const pick = (path: string) => (path ? getPath(item, path) : undefined);
    const name = pick(cfg.map.name);
    const cat = pick(cfg.map.category);
    const prov = pick(cfg.map.provider);
    const rtp = pick(cfg.map.rtp);
    games.push({
      id: gid,
      name: (typeof name === 'string' || typeof name === 'number' ? String(name) : gid).slice(0, 120),
      image: safeImage(pick(cfg.map.image), cfg.imageBase),
      category: (typeof cat === 'string' ? cat : 'Games').slice(0, 60) || 'Games',
      provider: (typeof prov === 'string' ? prov : fallbackProvider).slice(0, 60),
      rtp: typeof rtp === 'string' || typeof rtp === 'number' ? String(rtp).slice(0, 12) : '',
    });
  }
  return { total: list.length, games };
}

// ---------------------------------------------------------------------------
// Storage (own tables, created on demand)
// ---------------------------------------------------------------------------

const SQL = [
  `CREATE TABLE IF NOT EXISTS "api_ports" (
    "id" text PRIMARY KEY NOT NULL,
    "name" text NOT NULL,
    "enabled" boolean NOT NULL DEFAULT false,
    "config" jsonb NOT NULL,
    "secrets" text NOT NULL DEFAULT '',
    "last_sync_at" timestamp,
    "updated_at" timestamp NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS "api_port_games" (
    "port_id" text NOT NULL,
    "game_id" text NOT NULL,
    "name" text NOT NULL,
    "image" text NOT NULL DEFAULT '',
    "category" text NOT NULL DEFAULT 'Games',
    "provider" text NOT NULL DEFAULT '',
    "rtp" text NOT NULL DEFAULT '',
    "enabled" boolean NOT NULL DEFAULT false,
    "featured" boolean NOT NULL DEFAULT false,
    "sort" integer NOT NULL DEFAULT 0,
    "updated_at" timestamp NOT NULL DEFAULT now(),
    PRIMARY KEY ("port_id", "game_id")
  )`,
  `CREATE TABLE IF NOT EXISTS "api_port_hooks" (
    "id" bigserial PRIMARY KEY,
    "port_id" text NOT NULL,
    "at" timestamp NOT NULL DEFAULT now(),
    "method" text NOT NULL,
    "headers" text NOT NULL,
    "query" text NOT NULL,
    "body" text NOT NULL,
    "verified" text NOT NULL DEFAULT 'n/a'
  )`,
];
let ensured: Promise<void> | null = null;

async function db() {
  if (!isPostgresConfigured()) throw new Error('The database is not configured.');
  const p = createPool();
  if (!ensured) {
    ensured = (async () => {
      for (const s of SQL) await p.query(s);
    })().catch((e) => {
      ensured = null;
      throw e;
    });
  }
  await ensured;
  return p;
}

function keyBytes(): Buffer {
  return crypto.createHash('sha256').update(process.env.API_PORT_SECRET || process.env.DATABASE_URL || 'hourdrop-api-port').digest();
}

function seal(s: Secrets): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', keyBytes(), iv);
  const enc = Buffer.concat([c.update(JSON.stringify(s), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
}

function unseal(blob: string): Secrets {
  try {
    const [iv, tag, enc] = blob.split('.').map((x) => Buffer.from(x, 'base64'));
    const d = crypto.createDecipheriv('aes-256-gcm', keyBytes(), iv);
    d.setAuthTag(tag);
    const o = JSON.parse(Buffer.concat([d.update(enc), d.final()]).toString('utf8')) as Partial<Secrets>;
    return { apiKey: String(o.apiKey || ''), apiSecret: String(o.apiSecret || '') };
  } catch {
    return { apiKey: '', apiSecret: '' };
  }
}

interface PortRow {
  id: string;
  name: string;
  enabled: boolean;
  config: PortConfig;
  secrets: Secrets;
  lastSyncAt: number | null;
}

function toPort(r: Record<string, unknown>): PortRow {
  const cfg = sanitizeConfig(r.config);
  return {
    id: String(r.id),
    name: String(r.name),
    enabled: !!r.enabled,
    config: cfg.ok ? cfg.config : DEFAULT_PORT_CONFIG,
    secrets: unseal(String(r.secrets || '')),
    lastSyncAt: r.last_sync_at ? new Date(r.last_sync_at as string).getTime() : null,
  };
}

async function getPort(id: string): Promise<PortRow | null> {
  const p = await db();
  const res = await p.query('SELECT * FROM api_ports WHERE id = $1', [id]);
  return res.rows[0] ? toPort(res.rows[0]) : null;
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

type Mw = (req: never, res: Response, next: NextFunction) => unknown;

export interface ApiPortDeps {
  requireAuth: Mw;
  requireAdmin: Mw;
  logAdmin: (adminEmail: string, action: string, reason: string) => Promise<unknown>;
}

const ID_RE = /^[a-z0-9][a-z0-9_-]{1,31}$/;
const launchHits = new Map<string, number[]>();
const hookHits = new Map<string, number[]>();
let publicCache: { at: number; body: unknown } | null = null;

function rateOk(map: Map<string, number[]>, key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const arr = (map.get(key) || []).filter((t) => now - t < windowMs);
  if (arr.length >= max) {
    map.set(key, arr);
    return false;
  }
  arr.push(now);
  map.set(key, arr);
  return true;
}

function errMsg(e: unknown): string {
  if (e instanceof Error) {
    if (e.name === 'TimeoutError' || e.name === 'AbortError') return 'The provider did not answer in time.';
    const cause = (e as { cause?: { code?: string; message?: string } }).cause;
    return cause?.code ? `${e.message} (${cause.code})` : e.message;
  }
  return 'Request failed.';
}

export function mountApiPort(router: Router, deps: ApiPortDeps): void {
  const auth = deps.requireAuth as unknown as RequestHandler;
  const admin = deps.requireAdmin as unknown as RequestHandler;
  const adminEmail = (req: Request) => String((req as Request & { authUser?: UserRecord }).authUser?.email || '');

  // ---- admin ----
  router.get('/admin/api-ports', admin, async (_req: Request, res: Response) => {
    const p = await db();
    const ports = await p.query('SELECT * FROM api_ports ORDER BY updated_at DESC');
    const counts = await p.query('SELECT port_id, COUNT(*) AS total, COUNT(*) FILTER (WHERE enabled) AS on_count FROM api_port_games GROUP BY port_id');
    const byPort = new Map<string, { total: number; on: number }>(
      counts.rows.map((r): [string, { total: number; on: number }] => [String(r.port_id), { total: Number(r.total), on: Number(r.on_count) }])
    );
    res.json({
      ports: ports.rows.map((r) => {
        const x = toPort(r);
        const c = byPort.get(x.id) || { total: 0, on: 0 };
        return { id: x.id, name: x.name, enabled: x.enabled, config: x.config, hasKey: !!x.secrets.apiKey, hasSecret: !!x.secrets.apiSecret, gameCount: c.total, enabledCount: c.on, lastSyncAt: x.lastSyncAt };
      }),
    });
  });

  router.post('/admin/api-ports', admin, async (req: Request, res: Response) => {
    const body = (req.body || {}) as { id?: string; name?: string; enabled?: boolean; config?: unknown; apiKey?: string; apiSecret?: string };
    const name = str(body.name, 60);
    if (!name) {
      res.status(400).json({ error: 'Give the connection a name.' });
      return;
    }
    const cfg = sanitizeConfig(body.config);
    if (!cfg.ok) {
      res.status(400).json({ error: cfg.error });
      return;
    }
    const p = await db();
    const wantedId = str(body.id, 32).toLowerCase();
    let id = wantedId;
    let existing: PortRow | null = null;
    if (id) {
      if (!ID_RE.test(id)) {
        res.status(400).json({ error: 'Invalid connection id.' });
        return;
      }
      existing = await getPort(id);
    } else {
      id = (name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'port') + '-' + crypto.randomBytes(2).toString('hex');
    }
    const secrets: Secrets = {
      apiKey: typeof body.apiKey === 'string' ? body.apiKey.trim().slice(0, 500) : existing?.secrets.apiKey || '',
      apiSecret: typeof body.apiSecret === 'string' ? body.apiSecret.trim().slice(0, 500) : existing?.secrets.apiSecret || '',
    };
    await p.query(
      `INSERT INTO api_ports (id, name, enabled, config, secrets, updated_at) VALUES ($1, $2, $3, $4::jsonb, $5, now())
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, enabled = EXCLUDED.enabled, config = EXCLUDED.config, secrets = EXCLUDED.secrets, updated_at = now()`,
      [id, name, !!body.enabled, JSON.stringify(cfg.config), seal(secrets)]
    );
    publicCache = null;
    await deps.logAdmin(adminEmail(req), `API PORT SAVED: ${name}`, existing ? 'Updated API connection' : 'Created API connection');
    res.json({ ok: true, id });
  });

  router.delete('/admin/api-ports/:id', admin, async (req: Request, res: Response) => {
    const p = await db();
    const id = String(req.params.id);
    await p.query('DELETE FROM api_port_games WHERE port_id = $1', [id]);
    await p.query('DELETE FROM api_port_hooks WHERE port_id = $1', [id]);
    await p.query('DELETE FROM api_ports WHERE id = $1', [id]);
    publicCache = null;
    await deps.logAdmin(adminEmail(req), `API PORT DELETED: ${id}`, 'Removed API connection and its games');
    res.json({ ok: true });
  });

  router.post('/admin/api-ports/:id/test', admin, async (req: Request, res: Response) => {
    const port = await getPort(String(req.params.id));
    if (!port) {
      res.status(404).json({ error: 'Connection not found. Save it first.' });
      return;
    }
    const target = (req.body as { target?: string } | undefined)?.target === 'launch' ? 'launch' : 'games';
    try {
      if (target === 'games') {
        const out = await callPort(port.config, port.secrets, port.config.games, { lang: 'en', currency: 'USDT' });
        const mapped = mapGames(out.json, port.config.games, port.name);
        res.json({
          ok: out.status < 400,
          status: out.status,
          ms: out.ms,
          url: out.url,
          preview: redact(out.text.slice(0, 5000), port.secrets),
          isJson: out.json !== undefined,
          itemsFound: mapped.total,
          gamesMapped: mapped.games.length,
          sample: mapped.games.slice(0, 4),
          hint: out.json === undefined ? 'The answer is not JSON. Check the path and the key.' : mapped.total === 0 ? 'No list found. Set "Where the list sits" to the field that holds the games (see the raw answer below).' : mapped.games.length === 0 ? 'The list was found but the Game ID field did not match. Fix the field names in "Which field is what".' : undefined,
        });
        return;
      }
      const user = (req as Request & { authUser?: UserRecord }).authUser;
      const gameId = str((req.body as { gameId?: string } | undefined)?.gameId, 120);
      let id = gameId;
      if (!id) {
        const p = await db();
        const g = await p.query('SELECT game_id FROM api_port_games WHERE port_id = $1 ORDER BY enabled DESC, sort ASC LIMIT 1', [port.id]);
        id = g.rows[0] ? String(g.rows[0].game_id) : '';
      }
      if (!id) {
        res.json({ ok: false, error: 'Sync the games first, or type a game id to test with.' });
        return;
      }
      const out = await callPort(port.config, port.secrets, port.config.launch, launchCtx(req, user, id));
      const found = out.json !== undefined ? getPath(out.json, port.config.launch.urlPath) : undefined;
      res.json({
        ok: out.status < 400 && typeof found === 'string',
        status: out.status,
        ms: out.ms,
        url: out.url,
        preview: redact(out.text.slice(0, 5000), port.secrets),
        isJson: out.json !== undefined,
        launchUrl: typeof found === 'string' ? redact(found, port.secrets).slice(0, 400) : null,
        hint: typeof found === 'string' ? undefined : 'No game link found. Set "Where the link sits" to the field that holds the game URL (see the raw answer below).',
      });
    } catch (e) {
      res.json({ ok: false, error: redact(errMsg(e), port.secrets) });
    }
  });

  router.post('/admin/api-ports/:id/sync', admin, async (req: Request, res: Response) => {
    const port = await getPort(String(req.params.id));
    if (!port) {
      res.status(404).json({ error: 'Connection not found. Save it first.' });
      return;
    }
    try {
      const out = await callPort(port.config, port.secrets, port.config.games, { lang: 'en', currency: 'USDT' });
      if (out.status >= 400) {
        res.json({ ok: false, error: `The provider answered ${out.status}. ${redact(out.text.slice(0, 200), port.secrets)}` });
        return;
      }
      const mapped = mapGames(out.json, port.config.games, port.name);
      if (!mapped.games.length) {
        res.json({ ok: false, error: 'No games could be read from the answer. Use Test to see the raw answer and fix the field names.' });
        return;
      }
      const p = await db();
      const before = await p.query('SELECT COUNT(*) AS c FROM api_port_games WHERE port_id = $1', [port.id]);
      const g = mapped.games;
      await p.query(
        `INSERT INTO api_port_games (port_id, game_id, name, image, category, provider, rtp, sort)
         SELECT $1, t.game_id, t.name, t.image, t.category, t.provider, t.rtp, t.ord
         FROM unnest($2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[]) WITH ORDINALITY AS t(game_id, name, image, category, provider, rtp, ord)
         ON CONFLICT (port_id, game_id) DO UPDATE SET name = EXCLUDED.name, image = EXCLUDED.image, category = EXCLUDED.category, provider = EXCLUDED.provider, rtp = EXCLUDED.rtp, updated_at = now()`,
        [port.id, g.map((x) => x.id), g.map((x) => x.name), g.map((x) => x.image), g.map((x) => x.category), g.map((x) => x.provider), g.map((x) => x.rtp)]
      );
      await p.query('UPDATE api_ports SET last_sync_at = now() WHERE id = $1', [port.id]);
      const after = await p.query('SELECT COUNT(*) AS c FROM api_port_games WHERE port_id = $1', [port.id]);
      publicCache = null;
      await deps.logAdmin(adminEmail(req), `API PORT SYNC: ${port.name}`, `Imported ${g.length} games`);
      res.json({ ok: true, read: g.length, added: Number(after.rows[0].c) - Number(before.rows[0].c), total: Number(after.rows[0].c), note: 'New games start switched OFF. Switch on the ones you want players to see.' });
    } catch (e) {
      res.json({ ok: false, error: redact(errMsg(e), port.secrets) });
    }
  });

  router.get('/admin/api-ports/:id/games', admin, async (req: Request, res: Response) => {
    const p = await db();
    const q = str(req.query.q, 60).toLowerCase();
    const rows = await p.query(
      `SELECT game_id, name, image, category, provider, rtp, enabled, featured, sort FROM api_port_games
       WHERE port_id = $1 AND ($2 = '' OR lower(name) LIKE '%' || $2 || '%' OR lower(game_id) LIKE '%' || $2 || '%')
       ORDER BY featured DESC, enabled DESC, sort ASC, name ASC LIMIT 400`,
      [String(req.params.id), q]
    );
    res.json({ games: rows.rows.map((r) => ({ gameId: String(r.game_id), name: String(r.name), image: String(r.image), category: String(r.category), provider: String(r.provider), rtp: String(r.rtp), enabled: !!r.enabled, featured: !!r.featured, sort: Number(r.sort) })) });
  });

  router.post('/admin/api-ports/:id/games', admin, async (req: Request, res: Response) => {
    const p = await db();
    const id = String(req.params.id);
    const body = (req.body || {}) as { updates?: { gameId?: string; enabled?: boolean; featured?: boolean; name?: string; category?: string }[]; all?: { enabled?: boolean } };
    if (body.all && typeof body.all.enabled === 'boolean') {
      await p.query('UPDATE api_port_games SET enabled = $2, updated_at = now() WHERE port_id = $1', [id, body.all.enabled]);
    }
    for (const u of (body.updates || []).slice(0, 200)) {
      const gid = str(u.gameId, 120);
      if (!gid) continue;
      await p.query(
        `UPDATE api_port_games SET enabled = COALESCE($3, enabled), featured = COALESCE($4, featured), name = COALESCE($5, name), category = COALESCE($6, category), updated_at = now() WHERE port_id = $1 AND game_id = $2`,
        [id, gid, typeof u.enabled === 'boolean' ? u.enabled : null, typeof u.featured === 'boolean' ? u.featured : null, str(u.name, 120) || null, str(u.category, 60) || null]
      );
    }
    publicCache = null;
    res.json({ ok: true });
  });

  router.get('/admin/api-ports/:id/hooks', admin, async (req: Request, res: Response) => {
    const p = await db();
    const rows = await p.query('SELECT id, at, method, headers, query, body, verified FROM api_port_hooks WHERE port_id = $1 ORDER BY id DESC LIMIT 30', [String(req.params.id)]);
    res.json({ hooks: rows.rows.map((r) => ({ id: String(r.id), at: new Date(r.at as string).getTime(), method: String(r.method), headers: String(r.headers), query: String(r.query), body: String(r.body), verified: String(r.verified) })) });
  });

  // ---- players ----
  router.get('/partner-games', async (_req: Request, res: Response) => {
    if (publicCache && Date.now() - publicCache.at < 20000) {
      res.json(publicCache.body);
      return;
    }
    const p = await db();
    const rows = await p.query(
      `SELECT g.port_id, g.game_id, g.name, g.image, g.category, g.provider, g.rtp, g.featured
       FROM api_port_games g JOIN api_ports a ON a.id = g.port_id
       WHERE a.enabled AND g.enabled ORDER BY g.featured DESC, g.sort ASC, g.name ASC LIMIT 600`
    );
    const body = { games: rows.rows.map((r) => ({ portId: String(r.port_id), gameId: String(r.game_id), name: String(r.name), image: String(r.image), category: String(r.category), provider: String(r.provider), rtp: String(r.rtp), featured: !!r.featured })) };
    publicCache = { at: Date.now(), body };
    res.json(body);
  });

  router.post('/partner-games/:portId/:gameId/launch', auth, async (req: Request, res: Response) => {
    const user = (req as Request & { authUser?: UserRecord }).authUser;
    if (!user) {
      res.status(401).json({ error: 'Log in to play.' });
      return;
    }
    if (user.suspended) {
      res.status(403).json({ error: 'Your account cannot play right now.' });
      return;
    }
    if (!rateOk(launchHits, user.id, 12, 60_000)) {
      res.status(429).json({ error: 'Too many launches. Wait a moment.' });
      return;
    }
    const p = await db();
    const row = await p.query('SELECT 1 FROM api_port_games WHERE port_id = $1 AND game_id = $2 AND enabled', [String(req.params.portId), String(req.params.gameId)]);
    const port = row.rowCount ? await getPort(String(req.params.portId)) : null;
    if (!port || !port.enabled) {
      res.status(404).json({ error: 'This game is not available.' });
      return;
    }
    try {
      const out = await callPort(port.config, port.secrets, port.config.launch, launchCtx(req, user, String(req.params.gameId)));
      const link = out.json !== undefined ? getPath(out.json, port.config.launch.urlPath) : undefined;
      if (out.status >= 400 || typeof link !== 'string') {
        console.warn(`[api-port] launch failed for ${port.id}: status ${out.status}`);
        res.status(502).json({ error: 'The game could not be started. Please try again later.' });
        return;
      }
      let target: URL;
      try {
        target = new URL(link);
      } catch {
        res.status(502).json({ error: 'The game could not be started. Please try again later.' });
        return;
      }
      if (target.protocol !== 'https:') {
        res.status(502).json({ error: 'The game could not be started securely.' });
        return;
      }
      res.json({ url: target.toString(), mode: port.config.launch.mode });
    } catch (e) {
      console.warn(`[api-port] launch error for ${port.id}: ${redact(errMsg(e), port.secrets)}`);
      res.status(502).json({ error: 'The game could not be started. Please try again later.' });
    }
  });

  // ---- inbound hook: only RECORDS what the provider sends (no balances are touched) ----
  const hookHandler = async (req: Request, res: Response) => {
    const ip = String(req.ip || 'x');
    if (!rateOk(hookHits, ip, 60, 60_000)) {
      res.status(429).json({ error: 'slow down' });
      return;
    }
    const port = await getPort(String(req.params.portId)).catch(() => null);
    if (!port) {
      res.status(404).json({ error: 'unknown' });
      return;
    }
    const bodyText = JSON.stringify(req.body ?? {});
    let verified = 'n/a';
    const sigName = (port.config.auth.hmacHeader || 'X-Signature').toLowerCase();
    const sig = req.headers[sigName];
    if (port.config.auth.type === 'hmac' && port.secrets.apiSecret && typeof sig === 'string') {
      const want = crypto.createHmac(port.config.auth.hmacAlgo, port.secrets.apiSecret).update(bodyText).digest(port.config.auth.hmacEncoding);
      const a = Buffer.from(want);
      const b = Buffer.from(sig);
      verified = a.length === b.length && crypto.timingSafeEqual(a, b) ? 'yes' : 'no';
    }
    const safeHeaders = Object.fromEntries(Object.entries(req.headers).filter(([k]) => !['authorization', 'cookie', 'x-api-key'].includes(k.toLowerCase())).map(([k, v]) => [k, String(v).slice(0, 200)]));
    const p = await db();
    await p.query('INSERT INTO api_port_hooks (port_id, method, headers, query, body, verified) VALUES ($1, $2, $3, $4, $5, $6)', [port.id, req.method, JSON.stringify(safeHeaders).slice(0, 3000), JSON.stringify(req.query).slice(0, 1000), bodyText.slice(0, 4000), verified]);
    await p.query('DELETE FROM api_port_hooks WHERE port_id = $1 AND id NOT IN (SELECT id FROM api_port_hooks WHERE port_id = $1 ORDER BY id DESC LIMIT 50)', [port.id]);
    res.json({ ok: true, recorded: true });
  };
  router.post('/port/:portId/hook', hookHandler);
  router.get('/port/:portId/hook', hookHandler);
}

function launchCtx(req: Request, user: UserRecord | undefined, gameId: string): Ctx {
  const origin = `${req.protocol}://${req.get('host') || ''}`;
  return {
    userId: user?.id || '',
    username: user?.username || '',
    currency: 'USDT',
    gameId,
    lang: 'en',
    returnUrl: `${origin}/`,
    sessionId: crypto.randomUUID(),
    balance: String(Math.round((user?.balances?.USDT || 0) * 100) / 100),
  };
}
