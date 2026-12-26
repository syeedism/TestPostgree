/**
 * Sends verification photos to AEGT and keeps its answer (never the photos). The admin's own review always remains:
 * when AEGT is unreachable or unsure, nothing changes. Table listed in tablesFilter so db:push never drops it.
 */
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import { aegtBody, aegtLine, mayAutoApprove, parseAegt, playerReasons, type AegtRequest, type AegtResult } from './aegtCore.ts';

const TABLE_SQL = `CREATE TABLE IF NOT EXISTS "aegt_checks" (
  "user_id" text NOT NULL,
  "level" text NOT NULL,
  "ref" text NOT NULL,
  "status" text NOT NULL,
  "risk_score" integer,
  "summary" text NOT NULL,
  "doc_key" text NOT NULL,
  "warned" boolean NOT NULL,
  "checked_at" bigint NOT NULL,
  PRIMARY KEY ("user_id", "level")
)`;
const URL_BASE = 'https://aegtverify.vercel.app/api/v1/kyc';
const MAX_AT_ONCE = 2; // each waiting check holds its photos in memory

export const aegtEnabled = () => Boolean(process.env.AEGT_API_KEY);

/** `docKey` ties an answer to one submission, so it can never approve a later one. */
interface Check { userId: string; level: 'level_1' | 'level_3'; docKey: string; warned: boolean }
type Approve = (check: Check, line: string) => Promise<void>;

let approve: Approve = async () => {};
let ensured = false;
let running = 0;

async function pool() {
  if (!isPostgresConfigured()) return null;
  const p = createPool();
  if (p && !ensured) {
    await p.query(TABLE_SQL);
    await p.query('ALTER TABLE "aegt_checks" ADD COLUMN IF NOT EXISTS "reasons" text');
    ensured = true;
  }
  return p ?? null;
}

async function record(c: Check, r: AegtResult): Promise<void> {
  const p = await pool();
  if (p) {
    await p.query(
      `INSERT INTO aegt_checks (user_id, level, ref, status, risk_score, summary, doc_key, warned, checked_at, reasons) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (user_id, level) DO UPDATE SET ref = $3, status = $4, risk_score = $5, summary = $6, doc_key = $7, warned = $8, checked_at = $9, reasons = $10`,
      [c.userId, c.level, r.ref, r.status, r.riskScore === null ? null : Math.round(r.riskScore), r.summary, c.docKey, c.warned, Date.now(), JSON.stringify(playerReasons(r, c.warned ? ['warning'] : []))]
    );
  }
  if (mayAutoApprove(c.level, r, c.warned ? ['warning'] : [])) await approve(c, aegtLine(r.status, r.riskScore, r.summary, r.ref));
}

async function call(url: string, body?: string): Promise<AegtResult | null> {
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-api-key': process.env.AEGT_API_KEY!, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body,
    signal: AbortSignal.timeout(130_000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`AEGT answered ${res.status}: ${String((json as any)?.error ?? '').slice(0, 120)}`);
  return parseAegt(json);
}

/** Runs in the background; the player never waits for it. */
export function submitToAegt(check: Check, request: AegtRequest): void {
  if (!aegtEnabled()) return;
  if (running >= MAX_AT_ONCE) return console.warn('[aegt] busy, left for the admin');
  const body = aegtBody(request);
  if (!body) return console.warn('[aegt] photos too large, left for the admin');
  running++;
  void call(URL_BASE, body)
    .then(async (r) => (r ? record(check, r) : console.warn('[aegt] unexpected answer')))
    .catch((err) => console.warn('[aegt] check failed:', err instanceof Error ? err.message : err))
    .finally(() => running--);
}

/** The line shown to the admin next to the documents, or null when AEGT has no answer. */
export async function aegtNote(userId: string, level: 'level_1' | 'level_3'): Promise<string | null> {
  try {
    const p = await pool();
    const row = p && (await p.query('SELECT ref, status, risk_score, summary FROM aegt_checks WHERE user_id = $1 AND level = $2', [userId, level])).rows[0];
    return row ? aegtLine(row.status, row.risk_score, row.summary, row.ref) : null;
  } catch {
    return null;
  }
}

/** Why this very submission was not passed automatically. Empty while AEGT is still checking, or if it passed. */
export async function aegtReasons(userId: string, level: 'level_1' | 'level_3', docKey: string): Promise<string[]> {
  try {
    const p = await pool();
    const row = p && (await p.query(`SELECT reasons FROM aegt_checks WHERE user_id = $1 AND level = $2 AND doc_key = $3 AND status <> 'approved' OR user_id = $1 AND level = $2 AND doc_key = $3 AND warned`, [userId, level, docKey])).rows[0];
    return row?.reasons ? JSON.parse(row.reasons) : [];
  } catch {
    return [];
  }
}

/** Cases AEGT sent to its human reviewer are asked about again for a week. */
async function refresh(): Promise<void> {
  const p = await pool();
  if (!p) return;
  const rows = (await p.query(`SELECT user_id, level, ref, doc_key, warned FROM aegt_checks WHERE status = 'manual_review' AND ref <> '' AND checked_at > $1 ORDER BY checked_at DESC LIMIT 20`, [Date.now() - 7 * 86_400_000])).rows;
  for (const row of rows) {
    const r = await call(`${URL_BASE}?ref=${encodeURIComponent(row.ref)}`);
    if (r && r.status !== 'manual_review') await record({ userId: row.user_id, level: row.level, docKey: row.doc_key, warned: row.warned }, { ...r, ref: row.ref });
  }
}

export function startAegt(onApprove: Approve): void {
  approve = onApprove;
  console.log(aegtEnabled() ? '[aegt] identity checks are on' : '[aegt] AEGT_API_KEY is not set; admin review only');
  if (!aegtEnabled()) return;
  setInterval(() => void refresh().catch((err) => console.warn('[aegt] refresh failed:', err instanceof Error ? err.message : err)), 10 * 60_000).unref();
}
