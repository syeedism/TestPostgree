/**
 * Android app downloads hosted on the website itself.
 *
 * The admin uploads an APK from the admin console (in 4 MB pieces, so no request is ever huge). The pieces live in
 * Postgres because Render's disk is wiped on every deploy. Only the newest upload per app is kept. Players download
 * it from hourdrop.online, never from another site.
 */
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import express, { type NextFunction, type Request, type Response, type Router } from 'express';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';

type AppKind = 'player' | 'admin';
const KINDS: AppKind[] = ['player', 'admin'];
const MAX_BYTES = 300 * 1024 * 1024;
const FILE_NAMES: Record<AppKind, string> = { player: 'HourDrop.apk', admin: 'HourDrop-Admin.apk' };

const SQL = [
  `CREATE TABLE IF NOT EXISTS "app_releases" (
    "app" text PRIMARY KEY NOT NULL,
    "upload_id" text NOT NULL,
    "version" text NOT NULL,
    "notes" text NOT NULL DEFAULT '',
    "size" bigint NOT NULL,
    "sha256" text NOT NULL,
    "uploaded_at" timestamp NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS "app_release_chunks" (
    "upload_id" text NOT NULL,
    "idx" integer NOT NULL,
    "data" bytea NOT NULL,
    PRIMARY KEY ("upload_id", "idx")
  )`,
];

let ensured = false;
async function pool() {
  if (!isPostgresConfigured()) return null;
  const p = createPool();
  if (!p) return null;
  if (!ensured) {
    for (const q of SQL) await p.query(q);
    ensured = true;
  }
  return p;
}

/**
 * Optional second source: the APKs that the "Build Android APKs" GitHub workflow attaches to the "apps" release.
 * The repository is private, so the server downloads them with a read-only token (Render env GITHUB_DOWNLOAD_TOKEN) and
 * streams them to players from hourdrop.online. Players never see GitHub.
 */
const GH_REPO = () => process.env.GITHUB_DOWNLOAD_REPO || 'syeedism/hourdrop-online';
const GH_TOKEN = () => process.env.GITHUB_DOWNLOAD_TOKEN || '';
type GhAsset = { id: number; size: number; updatedAt: number; build: number };
let ghCache: { at: number; assets: Partial<Record<AppKind, GhAsset>> } | null = null;

async function githubAssets(): Promise<Partial<Record<AppKind, GhAsset>>> {
  if (!GH_TOKEN()) return {};
  if (ghCache && Date.now() - ghCache.at < 60_000) return ghCache.assets;
  const assets: Partial<Record<AppKind, GhAsset>> = {};
  try {
    const r = await fetch(`https://api.github.com/repos/${GH_REPO()}/releases/tags/apps`, {
      headers: { Authorization: `Bearer ${GH_TOKEN()}`, Accept: 'application/vnd.github+json', 'User-Agent': 'hourdrop-server' },
    });
    if (r.ok) {
      const j = (await r.json()) as { assets?: { id: number; name: string; label?: string | null; size: number; updated_at: string }[] };
      for (const k of KINDS) {
        const a = (j.assets ?? []).find((x) => x.name === FILE_NAMES[k]);
        if (a && a.size > 1_000_000) assets[k] = { id: a.id, size: a.size, updatedAt: Date.parse(a.updated_at), build: Number(/^build-(\d+)$/.exec(a.label ?? '')?.[1] ?? 0) };
      }
    } else {
      console.warn('[app-release] GitHub release lookup failed:', r.status);
    }
  } catch (e) {
    console.warn('[app-release] GitHub release lookup error:', e instanceof Error ? e.message : e);
  }
  ghCache = { at: Date.now(), assets };
  return assets;
}

async function streamGithubApk(kind: AppKind, asset: GhAsset, res: Response): Promise<boolean> {
  const r = await fetch(`https://api.github.com/repos/${GH_REPO()}/releases/assets/${asset.id}`, {
    headers: { Authorization: `Bearer ${GH_TOKEN()}`, Accept: 'application/octet-stream', 'User-Agent': 'hourdrop-server' },
    redirect: 'follow',
  });
  if (!r.ok || !r.body) {
    console.warn('[app-release] GitHub download failed:', r.status);
    return false;
  }
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Length', String(asset.size));
  res.setHeader('Content-Disposition', `attachment; filename="${FILE_NAMES[kind]}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const body = Readable.fromWeb(r.body as never);
  res.on('close', () => body.destroy());
  body.on('error', () => res.destroy());
  body.pipe(res);
  return true;
}

type Mw = (req: any, res: Response, next: NextFunction) => void;
type Pending = { app: AppKind; version: string; notes: string; size: number; next: number; bytes: number; hash: crypto.Hash; startedAt: number };
const pending = new Map<string, Pending>();

const wrap = (fn: (req: Request, res: Response) => Promise<void>) => async (req: Request, res: Response) => {
  try {
    await fn(req, res);
  } catch (e) {
    console.error('[app-release]', e);
    if (!res.headersSent) res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
};

const asKind = (v: unknown): AppKind | null => (KINDS.includes(v as AppKind) ? (v as AppKind) : null);

export function registerAppReleaseRoutes(router: Router, requireAdmin: Mw) {
  // Public: what is available to download (player app only; the admin app is not advertised).
  router.get(
    '/app/release',
    wrap(async (_req, res) => {
      const gh = (await githubAssets()).player;
      if (gh) {
        res.json({ available: true, release: { version: `build ${new Date(gh.updatedAt).toISOString().slice(0, 10)}`, notes: '', size: gh.size, uploadedAt: gh.updatedAt, build: gh.build } });
        return;
      }
      const p = await pool();
      const row = p ? (await p.query(`SELECT version, notes, size, uploaded_at FROM app_releases WHERE app = 'player'`)).rows[0] : null;
      res.json({
        available: !!row,
        release: row ? { version: row.version, notes: row.notes, size: Number(row.size), uploadedAt: new Date(row.uploaded_at).getTime() } : null,
      });
    })
  );

  // Public download, streamed straight from the database.
  router.get(
    '/app/download/:app',
    wrap(async (req, res) => {
      const kind = asKind(req.params.app);
      if (!kind) {
        res.status(404).json({ error: 'Not available.' });
        return;
      }
      const gh = (await githubAssets())[kind];
      if (gh && (await streamGithubApk(kind, gh, res))) return;
      const p = await pool();
      if (!p) {
        res.status(404).json({ error: 'Not available.' });
        return;
      }
      const meta = (await p.query('SELECT upload_id, version, size FROM app_releases WHERE app = $1', [kind])).rows[0];
      if (!meta) {
        res.status(404).json({ error: 'The app has not been published yet.' });
        return;
      }
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Length', String(meta.size));
      res.setHeader('Content-Disposition', `attachment; filename="${FILE_NAMES[kind]}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      let aborted = false;
      res.on('close', () => {
        aborted = true;
      });
      for (let i = 0; ; i++) {
        if (aborted) return;
        const r = await p.query('SELECT data FROM app_release_chunks WHERE upload_id = $1 AND idx = $2', [meta.upload_id, i]);
        if (!r.rows[0]) break;
        const ok = res.write(r.rows[0].data as Buffer);
        if (!ok) await new Promise<void>((resolve) => res.once('drain', () => resolve()));
      }
      res.end();
    })
  );

  // Admin: list what is published (both apps).
  router.get(
    '/admin/app-release',
    requireAdmin,
    wrap(async (_req, res) => {
      const p = await pool();
      if (!p) {
        res.json({ configured: false, releases: [] });
        return;
      }
      const rows = (await p.query('SELECT app, version, notes, size, sha256, uploaded_at FROM app_releases')).rows;
      res.json({
        configured: true,
        releases: rows.map((r) => ({ app: r.app, version: r.version, notes: r.notes, size: Number(r.size), sha256: r.sha256, uploadedAt: new Date(r.uploaded_at).getTime() })),
      });
    })
  );

  router.post(
    '/admin/app-release/start',
    requireAdmin,
    wrap(async (req, res) => {
      const b = (req.body ?? {}) as { app?: unknown; version?: unknown; notes?: unknown; size?: unknown };
      const app = asKind(b.app);
      const size = Number(b.size);
      const version = String(b.version ?? '').trim().slice(0, 40);
      if (!(await pool())) {
        res.status(503).json({ error: 'Uploads need the database. Add your DATABASE_URL on Render.' });
        return;
      }
      if (!app || !version || !Number.isFinite(size) || size < 1_000_000 || size > MAX_BYTES) {
        res.status(400).json({ error: `Pick the app, write a version, and choose an APK between 1 MB and ${MAX_BYTES / 1024 / 1024} MB.` });
        return;
      }
      for (const [id, u] of pending) if (Date.now() - u.startedAt > 60 * 60_000) pending.delete(id);
      const uploadId = `up_${crypto.randomUUID()}`;
      pending.set(uploadId, { app, version, notes: String(b.notes ?? '').slice(0, 500), size, next: 0, bytes: 0, hash: crypto.createHash('sha256'), startedAt: Date.now() });
      res.json({ uploadId, chunkBytes: 4 * 1024 * 1024 });
    })
  );

  router.put(
    '/admin/app-release/chunk',
    requireAdmin,
    express.raw({ type: 'application/octet-stream', limit: '6mb' }),
    wrap(async (req, res) => {
      const uploadId = String(req.query.uploadId ?? '');
      const index = Number(req.query.index);
      const up = pending.get(uploadId);
      const p = await pool();
      if (!up || !p) {
        res.status(404).json({ error: 'This upload expired. Start again.' });
        return;
      }
      const data = req.body as Buffer;
      if (!Buffer.isBuffer(data) || data.length === 0) {
        res.status(400).json({ error: 'Empty piece.' });
        return;
      }
      if (index === up.next - 1) {
        res.json({ ok: true, repeated: true }); // a retried piece that already arrived
        return;
      }
      if (index !== up.next || up.bytes + data.length > up.size) {
        res.status(409).json({ error: 'Pieces arrived out of order. Start again.' });
        return;
      }
      await p.query('INSERT INTO app_release_chunks (upload_id, idx, data) VALUES ($1, $2, $3) ON CONFLICT (upload_id, idx) DO UPDATE SET data = EXCLUDED.data', [uploadId, index, data]);
      up.hash.update(data);
      up.bytes += data.length;
      up.next += 1;
      res.json({ ok: true });
    })
  );

  router.post(
    '/admin/app-release/finish',
    requireAdmin,
    wrap(async (req, res) => {
      const uploadId = String((req.body as { uploadId?: unknown })?.uploadId ?? '');
      const up = pending.get(uploadId);
      const p = await pool();
      if (!up || !p) {
        res.status(404).json({ error: 'This upload expired. Start again.' });
        return;
      }
      if (up.bytes !== up.size) {
        res.status(400).json({ error: `Only ${up.bytes} of ${up.size} bytes arrived. Start again.` });
        return;
      }
      // An APK is a zip file: it must start with "PK".
      const first = (await p.query('SELECT substring(data from 1 for 2) AS head FROM app_release_chunks WHERE upload_id = $1 AND idx = 0', [uploadId])).rows[0];
      if (!first || (first.head as Buffer).toString('latin1') !== 'PK') {
        await p.query('DELETE FROM app_release_chunks WHERE upload_id = $1', [uploadId]);
        pending.delete(uploadId);
        res.status(400).json({ error: 'That file is not an APK.' });
        return;
      }
      const old = (await p.query('SELECT upload_id FROM app_releases WHERE app = $1', [up.app])).rows[0];
      await p.query(
        `INSERT INTO app_releases (app, upload_id, version, notes, size, sha256, uploaded_at) VALUES ($1,$2,$3,$4,$5,$6, now())
         ON CONFLICT (app) DO UPDATE SET upload_id = EXCLUDED.upload_id, version = EXCLUDED.version, notes = EXCLUDED.notes, size = EXCLUDED.size, sha256 = EXCLUDED.sha256, uploaded_at = now()`,
        [up.app, uploadId, up.version, up.notes, up.size, up.hash.digest('hex')]
      );
      if (old?.upload_id) await p.query('DELETE FROM app_release_chunks WHERE upload_id = $1', [old.upload_id]);
      pending.delete(uploadId);
      res.json({ ok: true, version: up.version });
    })
  );

  router.delete(
    '/admin/app-release/:app',
    requireAdmin,
    wrap(async (req, res) => {
      const kind = asKind(req.params.app);
      const p = await pool();
      if (!kind || !p) {
        res.status(404).json({ error: 'Not found.' });
        return;
      }
      const old = (await p.query('DELETE FROM app_releases WHERE app = $1 RETURNING upload_id', [kind])).rows[0];
      if (old?.upload_id) await p.query('DELETE FROM app_release_chunks WHERE upload_id = $1', [old.upload_id]);
      res.json({ ok: true });
    })
  );
}
