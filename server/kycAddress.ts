/**
 * Level 2 verification: proof of address, reviewed by an admin. Kept in its own table (listed in tablesFilter so
 * db:push never drops it) never loaded with the user. New proofs
 * are held by AEGT (details.aegtRef); older ones are still here, encrypted. It does not block withdrawals.
 */
import type { Request, Response, Router } from 'express';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import { aegtNote, aegtReasons } from './aegt.ts';
import { decryptKycDocument } from './cryptoUtils.ts';
import { imageWarnings } from './imageCheck.ts';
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
     ON CONFLICT (user_id) DO UPDATE SET status = $2, details = $3, submitted_at = $6, reason = NULL, reviewed_at = NULL`,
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

/** AEGT's answer counts only for the very submission it saw, and only while that is still waiting. */
export async function decideAddress(userId: string, submittedAt: number, pass: boolean, why: string): Promise<boolean> {
  const row = await load(userId);
  if (row?.status !== 'pending' || row.submittedAt !== submittedAt) return false;
  return decide(userId, pass ? 'verified' : 'rejected', pass ? null : why.slice(0, 200));
}

export async function addressStatus(userId: string): Promise<Row['status'] | 'unverified'> {
  return (await load(userId))?.status ?? 'unverified';
}

/** A proof of address that AEGT holds: we note that it is waiting, nothing more. */
export async function saveAegtAddress(userId: string, address: string, aegtRef: string, submittedAt: number): Promise<void> {
  await save({ userId, status: 'pending', details: { address, aegtRef }, document: '', mime: '', submittedAt, reason: null });
}

type AuthedReq = Request & { authUser?: UserRecord };
type Middleware = (req: AuthedReq, res: Response, next: () => void) => void;

interface Deps {
  requireAuth: Middleware;
  requireAdmin: Middleware;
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

  router.get('/admin/kyc-address', deps.requireAdmin, run(async (_req, res) => {
    const rows = await pendingRows();
    res.json({ pending: rows.map((r) => ({ userId: r.userId, username: store.users[r.userId]?.username ?? r.userId, fullName: store.users[r.userId]?.kyc.fullName ?? '', submittedAt: r.submittedAt, ...r.details })) });
  }));

  router.get('/admin/kyc-address/:userId', deps.requireAdmin, run(async (req, res) => {
    const row = await load(req.params.userId, true);
    if (!row) return res.status(404).json({ error: 'No proof of address for this player.' });
    const aegt = await aegtNote(req.params.userId, 'level_3');
    const notes = aegt ? [aegt] : [];
    if (row.details.aegtRef) return res.json({ image: null, warnings: notes });
    const file = decryptKycDocument(row.document);
    res.json({ image: `data:${row.mime};base64,${file.toString('base64')}`, warnings: [...notes, ...imageWarnings(file)] });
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
