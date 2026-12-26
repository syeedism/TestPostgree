/**
 * Level 2 verification: proof of address, reviewed by an admin. Kept in its own table (listed in tablesFilter so
 * db:push never drops it) with the image encrypted, and never loaded with the user. It does not block withdrawals.
 */
import type { Request, Response, Router } from 'express';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import { aegtEnabled, aegtNote, aegtReasons, submitToAegt } from './aegt.ts';
import { decryptKycDocument, encryptKycDocument } from './cryptoUtils.ts';
import { imageWarnings } from './imageCheck.ts';
import { checkAddressForm } from './kycAddressCore.ts';
import type { UserRecord } from './types.ts';
import { store } from './store.ts';

const TABLE_SQL = `CREATE TABLE IF NOT EXISTS "kyc_address" (
  "user_id" text PRIMARY KEY NOT NULL,
  "status" text NOT NULL,
  "details" jsonb NOT NULL,
  "document" text NOT NULL,
  "mime" text NOT NULL,
  "submitted_at" bigint NOT NULL,
  "reviewed_at" bigint,
  "reason" text
)`;

interface Row { userId: string; status: 'pending' | 'verified' | 'rejected'; details: Record<string, string>; document: string; mime: string; submittedAt: number; reason: string | null }

const memory = new Map<string, Row>();
let ensured = false;

async function pool() {
  if (!isPostgresConfigured()) return null;
  const p = createPool();
  if (!p) return null;
  if (!ensured) {
    await p.query(TABLE_SQL);
    ensured = true;
  }
  return p;
}

const fromDb = (r: Record<string, any>): Row => ({ userId: r.user_id, status: r.status, details: r.details, document: r.document ?? '', mime: r.mime ?? '', submittedAt: Number(r.submitted_at), reason: r.reason });

/** The photo itself is read only when the admin opens it (`withDocument`). */
async function load(userId: string, withDocument = false): Promise<Row | null> {
  const p = await pool();
  if (!p) return memory.get(userId) ?? null;
  const r = (await p.query(`SELECT user_id, status, details, submitted_at, reason${withDocument ? ', document, mime' : ''} FROM kyc_address WHERE user_id = $1`, [userId])).rows[0];
  return r ? fromDb(r) : null;
}

async function pendingRows(): Promise<Row[]> {
  const p = await pool();
  if (!p) return [...memory.values()].filter((r) => r.status === 'pending');
  return (await p.query(`SELECT user_id, status, details, submitted_at, reason FROM kyc_address WHERE status = 'pending' ORDER BY submitted_at LIMIT 100`)).rows.map(fromDb);
}

async function save(row: Row): Promise<void> {
  const p = await pool();
  if (!p) {
    memory.set(row.userId, row);
    return;
  }
  await p.query(
    `INSERT INTO kyc_address (user_id, status, details, document, mime, submitted_at, reason) VALUES ($1,$2,$3,$4,$5,$6,NULL)
     ON CONFLICT (user_id) DO UPDATE SET status = $2, details = $3, document = $4, mime = $5, submitted_at = $6, reason = NULL, reviewed_at = NULL`,
    [row.userId, row.status, JSON.stringify(row.details), row.document, row.mime, row.submittedAt]
  );
}

/** Returns false when there was nothing waiting for review. */
async function decide(userId: string, status: 'verified' | 'rejected', reason: string | null): Promise<boolean> {
  const p = await pool();
  if (!p) {
    const row = memory.get(userId);
    if (row?.status !== 'pending') return false;
    memory.set(userId, { ...row, status, reason });
    return true;
  }
  const r = await p.query(`UPDATE kyc_address SET status = $2, reason = $3, reviewed_at = $4 WHERE user_id = $1 AND status = 'pending'`, [userId, status, reason, Date.now()]);
  return (r.rowCount ?? 0) > 0;
}

/** AEGT's pass counts only for the very document it saw, and only while that is still waiting. */
export async function approveAddress(userId: string, submittedAt: number): Promise<boolean> {
  const row = await load(userId);
  if (row?.status !== 'pending' || row.submittedAt !== submittedAt) return false;
  return decide(userId, 'verified', null);
}

type AuthedReq = Request & { authUser?: UserRecord };
type Middleware = (req: AuthedReq, res: Response, next: () => void) => void;

interface Deps {
  requireAuth: Middleware;
  requireAdmin: Middleware;
  parseImage: (dataUrl: unknown) => { buffer: Buffer; mimeType: string } | null;
  onSubmitted: (username: string) => void;
  loadIdFront: (userId: string) => Promise<{ mime: string; data: Buffer } | null>;
  onReviewed: (admin: UserRecord, target: UserRecord, status: string, reason: string | null) => Promise<void>;
}

export function registerKycAddressRoutes(router: Router, deps: Deps): void {
  const run = (fn: (req: AuthedReq, res: Response) => Promise<unknown>) => async (req: AuthedReq, res: Response) => {
    try {
      await fn(req, res);
    } catch (err) {
      console.error('[kyc-address]', err);
      if (!res.headersSent) res.status(500).json({ error: 'Something went wrong. Please try again.' });
    }
  };
  const summary = async (user: UserRecord) => {
    const row = await load(user.id);
    const checks = row?.status === 'pending' ? await aegtReasons(user.id, 'level_3', String(row.submittedAt)) : [];
    return { level1: user.kyc.status === 'verified', status: row?.status ?? 'unverified', reason: row?.reason ?? null, checks };
  };

  router.get('/kyc/address', deps.requireAuth, run(async (req, res) => res.json(await summary(req.authUser!))));

  router.post('/kyc/address', deps.requireAuth, run(async (req, res) => {
    const user = req.authUser!;
    if (user.kyc.status !== 'verified') return res.status(400).json({ error: 'Finish Level 1 (identity) first.' });
    const current = await load(user.id);
    if (current && current.status !== 'rejected') {
      return res.status(409).json({ error: current.status === 'verified' ? 'Your address is already verified.' : 'Your document is already awaiting review.' });
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const checked = checkAddressForm(body, Date.now());
    if ('error' in checked) return res.status(400).json({ error: checked.error });
    const image = deps.parseImage(body.documentDataUrl);
    if (!image) return res.status(400).json({ error: 'Upload a clear photo of the document (PNG, JPEG or WebP, max 2.5 MB).' });
    // The selfie only goes to AEGT for the face match; we do not keep it.
    const selfie = body.selfieDataUrl ? deps.parseImage(body.selfieDataUrl) : null;
    if (body.selfieDataUrl && !selfie) return res.status(400).json({ error: 'The selfie must be a PNG, JPEG or WebP photo, max 2.5 MB.' });
    const submittedAt = Date.now();
    await save({ userId: user.id, status: 'pending', details: { ...checked.form }, document: encryptKycDocument(image.buffer), mime: image.mimeType, submittedAt, reason: null });
    if (selfie && aegtEnabled()) {
      const idFront = await deps.loadIdFront(user.id).catch(() => null);
      if (idFront) {
        const f = checked.form;
        submitToAegt(
          { userId: user.id, level: 'level_3', docKey: String(submittedAt), warned: imageWarnings(image.buffer).length + imageWarnings(selfie.buffer).length > 0 },
          {
            level: 'level_3',
            fields: { full_name: user.kyc.fullName, dob: user.kyc.dateOfBirth, nationality: user.kyc.country, document_type: user.kyc.documentType, address: `${f.address}, ${f.city} ${f.postcode}, ${f.country}`, min_age: 18, client_reference: user.id },
            images: { id_front: idFront, selfie: { mime: selfie.mimeType, data: selfie.buffer }, proof_of_address: { mime: image.mimeType, data: image.buffer } },
          }
        );
      }
    }
    deps.onSubmitted(user.username);
    res.json(await summary(user));
  }));

  router.get('/admin/kyc-address', deps.requireAdmin, run(async (_req, res) => {
    const rows = await pendingRows();
    res.json({ pending: rows.map((r) => ({ userId: r.userId, username: store.users[r.userId]?.username ?? r.userId, fullName: store.users[r.userId]?.kyc.fullName ?? '', submittedAt: r.submittedAt, ...r.details })) });
  }));

  router.get('/admin/kyc-address/:userId', deps.requireAdmin, run(async (req, res) => {
    const row = await load(req.params.userId, true);
    if (!row) return res.status(404).json({ error: 'No proof of address for this player.' });
    const file = decryptKycDocument(row.document);
    const aegt = await aegtNote(req.params.userId, 'level_3');
    res.json({ image: `data:${row.mime};base64,${file.toString('base64')}`, warnings: [...(aegt ? [aegt] : []), ...imageWarnings(file)] });
  }));

  router.post('/admin/kyc-address/:userId', deps.requireAdmin, run(async (req, res) => {
    const target = store.users[req.params.userId];
    const { status, reason } = (req.body || {}) as { status?: string; reason?: string };
    if (!target) return res.status(404).json({ error: 'User not found.' });
    if (status !== 'verified' && status !== 'rejected') return res.status(400).json({ error: 'Choose approve or reject.' });
    const note = status === 'rejected' ? String(reason ?? '').trim().slice(0, 200) || 'The document could not be accepted.' : null;
    if (!(await decide(target.id, status, note))) return res.status(409).json({ error: 'Nothing is waiting for review.' });
    await deps.onReviewed(req.authUser!, target, status, note);
    res.json({ ok: true });
  }));
}
