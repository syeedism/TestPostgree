// Keeps replies small: profile pictures are stored as data: URLs, so sending them inline in every chat
// message and bet made /api/bootstrap about 730 KB and ran the server out of memory.
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

const gzipAsync = promisify(gzip);
const DATA_URL_RE = /^data:(image\/(?:png|jpeg|jpg|webp));base64,(.*)$/s;
const MAX_CACHED = 2000;

const byId = new Map<string, string>();
const idByUrl = new Map<string, string>();

export function avatarLink(dataUrl: string): string {
  let id = idByUrl.get(dataUrl);
  if (!id) {
    id = createHash('sha256').update(dataUrl).digest('hex').slice(0, 24);
    if (idByUrl.size >= MAX_CACHED) {
      idByUrl.clear();
      byId.clear();
    }
    idByUrl.set(dataUrl, id);
    byId.set(id, dataUrl);
  }
  return `/api/avatar/${id}`;
}

/** JSON.stringify replacer: swaps inline avatar pictures for links. */
export function avatarReplacer(key: string, value: unknown): unknown {
  if (key === 'avatarUrl' && typeof value === 'string' && DATA_URL_RE.test(value)) return avatarLink(value);
  return value;
}

export function lookupAvatar(
  id: string,
  stored: () => Iterable<string | undefined>
): { type: string; body: Buffer } | null {
  let url = byId.get(id);
  if (!url) {
    for (const candidate of stored()) {
      if (candidate && DATA_URL_RE.test(candidate) && avatarLink(candidate).endsWith(`/${id}`)) {
        url = candidate;
        break;
      }
    }
  }
  const match = url ? DATA_URL_RE.exec(url) : null;
  return match ? { type: match[1], body: Buffer.from(match[2], 'base64') } : null;
}

/** Token bucket per key: `burst` requests at once, then `perSecond`. */
export function createRateLimiter(burst: number, perSecond: number, clock: () => number = Date.now) {
  const buckets = new Map<string, { tokens: number; at: number }>();
  return (key: string): boolean => {
    const now = clock();
    if (buckets.size > 10_000) buckets.clear();
    const b = buckets.get(key) || { tokens: burst, at: now };
    b.tokens = Math.min(burst, b.tokens + ((now - b.at) / 1000) * perSecond);
    b.at = now;
    buckets.set(key, b);
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  };
}

export async function packJson(
  data: unknown,
  acceptEncoding: string | undefined
): Promise<{ body: Buffer; encoding: 'gzip' | null }> {
  const raw = Buffer.from(JSON.stringify(data, avatarReplacer));
  if (raw.length < 1024 || !/\bgzip\b/.test(acceptEncoding || '')) return { body: raw, encoding: null };
  return { body: await gzipAsync(raw, { level: 5 }), encoding: 'gzip' };
}
