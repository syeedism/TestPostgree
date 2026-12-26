/**
 * Players give their photos to AEGT on AEGT's own page; we only keep its answer. When AEGT is unsure a person
 * decides (in AEGT's admin, or here), and we ask again until it is decided. Table listed in tablesFilter so db:push never drops it.
 */
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import { aegtLine, mayAutoApprove, parseAegt, playerReasons, type AegtResult } from './aegtCore.ts';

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

export const aegtEnabled = () => Boolean(process.env.AEGT_API_KEY);

/** `docKey` ties an answer to one submission, so it can never decide a later one. */
export interface Check { userId: string; level: 'level_1' | 'level_3'; docKey: string }
type Decide = (check: Check, pass: boolean, line: string, why: string) => Promise<void>;

let decide: Decide = async () => {};
let ensured = false;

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

export async function recordAegt(c: Check, r: AegtResult): Promise<void> {
  const reasons = playerReasons(r, []);
  const p = await pool();
  if (p) {
    await p.query(
      `INSERT INTO aegt_checks (user_id, level, ref, status, risk_score, summary, doc_key, warned, checked_at, reasons) VALUES ($1,$2,$3,$4,$5,$6,$7,false,$8,$9)
       ON CONFLICT (user_id, level) DO UPDATE SET ref = $3, status = $4, risk_score = $5, summary = CASE WHEN $6 = '' THEN aegt_checks.summary ELSE $6 END, doc_key = $7, warned = false, checked_at = $8,
       reasons = CASE WHEN aegt_checks.ref = $3 AND $6 = '' THEN aegt_checks.reasons ELSE $9 END`,
      [c.userId, c.level, r.ref, r.status, r.riskScore === null ? null : Math.round(r.riskScore), r.summary, c.docKey, Date.now(), JSON.stringify(reasons)]
    );
  }
  const line = aegtLine(r.status, r.riskScore, r.summary, r.ref);
  if (mayAutoApprove(c.level, r, [])) await decide(c, true, line, '');
  else if (r.status === 'rejected') await decide(c, false, line, r.note || reasons.join(' '));
}

async function call(url: string, body?: unknown): Promise<any> {
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-api-key': process.env.AEGT_API_KEY!, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`AEGT answered ${res.status}: ${String((json as any)?.error ?? '').slice(0, 120)}`);
  return json;
}

/** A one-time link to AEGT's page for one player. */
export async function createAegtSession(request: { level: 'level_1' | 'level_3'; client_reference: string; callback_url: string; prefill?: Record<string, string>; lock_details?: boolean }): Promise<string> {
  const url = String((await call(`${URL_BASE}/session`, request))?.url ?? '');
  if (!url.startsWith(`${new URL(URL_BASE).origin}/`)) throw new Error('AEGT gave no link');
  return url;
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
    const row = p && (await p.query(`SELECT reasons FROM aegt_checks WHERE user_id = $1 AND level = $2 AND doc_key = $3 AND status <> 'approved'`, [userId, level, docKey])).rows[0];
    return row?.reasons ? JSON.parse(row.reasons) : [];
  } catch {
    return [];
  }
}

/** Cases AEGT sent to its human reviewer are asked about again for a week. */
async function refresh(): Promise<void> {
  const p = await pool();
  if (!p) return;
  const rows = (await p.query(`SELECT user_id, level, ref, doc_key FROM aegt_checks WHERE status = 'manual_review' AND ref <> '' AND checked_at > $1 ORDER BY checked_at DESC LIMIT 20`, [Date.now() - 7 * 86_400_000])).rows;
  for (const row of rows) {
    const r = parseAegt(await call(`${URL_BASE}?ref=${encodeURIComponent(row.ref)}`));
    if (r && r.status !== 'manual_review') await recordAegt({ userId: row.user_id, level: row.level, docKey: row.doc_key }, { ...r, ref: row.ref });
  }
}

export function startAegt(onDecision: Decide): void {
  decide = onDecision;
  console.log(aegtEnabled() ? '[aegt] identity checks are on' : '[aegt] AEGT_API_KEY is not set; admin review only');
  if (!aegtEnabled()) return;
  setInterval(() => void refresh().catch((err) => console.warn('[aegt] refresh failed:', err instanceof Error ? err.message : err)), 10 * 60_000).unref();
}
