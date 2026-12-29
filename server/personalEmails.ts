/**
 * Personal offer emails from the admin panel: saved templates, a preview, a test send to any address,
 * and a send to chosen players. Promo emails respect player choice (see personalEmailsCore.ts):
 * unsubscribed, self-excluded and on-a-break players are skipped, and every email carries an
 * unsubscribe link plus List-Unsubscribe headers.
 *
 * One table the server creates itself (listed in tablesFilter so db:push never drops it):
 *  - email_templates: one row per saved template.
 * Sends are logged in the existing email log (category personal_offer) and the admin log.
 */
import crypto from 'node:crypto';
import type { Request, Response, Router } from 'express';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';
import { DEFAULT_SITE_SETTINGS, store } from './store.ts';
import type { UserRecord } from './types.ts';
import { dispatchEmail, getEmailProviderStatus, getEmailSiteMeta } from './emailService.ts';
import { renderOfferEmail } from './personalEmailRender.ts';
import { escapeHtml } from './emailTemplates.ts';
import { activePause } from './playerLimits.ts';
import {
  LIMITS,
  makeUnsubscribeToken,
  parseDraft,
  parseTemplate,
  readUnsubscribeToken,
  SKIP_LABEL,
  skipReason,
  starterTemplates,
  type EmailDraft,
  type EmailTemplate,
  type SkipReason,
} from './personalEmailsCore.ts';

const SQL = `CREATE TABLE IF NOT EXISTS "email_templates" (
  "id" text PRIMARY KEY NOT NULL,
  "data" jsonb NOT NULL,
  "updated_at_ms" bigint NOT NULL
)`;

/** Senders the admin can pick. hourdrop.online is the verified Resend domain. */
export const SENDERS = ['support@hourdrop.online', 'admin@hourdrop.online'] as const;

function senderFrom(raw: unknown): string {
  const pick = String(raw || '').trim().toLowerCase();
  const addr = (SENDERS as readonly string[]).includes(pick) ? pick : SENDERS[0];
  const { siteName } = getEmailSiteMeta();
  return `${siteName.replace(/[<>"]/g, '')} <${addr}>`;
}

const templates = new Map<string, EmailTemplate>();
let loading: Promise<void> | null = null;
let poolFn: () => ReturnType<typeof createPool> | null = () => (isPostgresConfigured() ? createPool() : null);

/** Tests run without a database. */
export function usePersonalEmailsMemoryOnly(): void {
  poolFn = () => null;
  templates.clear();
  loading = null;
}

async function saveTemplate(t: EmailTemplate): Promise<void> {
  templates.set(t.id, t);
  const p = poolFn();
  if (!p) return;
  await p.query(
    `INSERT INTO email_templates (id, data, updated_at_ms) VALUES ($1, $2, $3)
     ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at_ms = EXCLUDED.updated_at_ms`,
    [t.id, JSON.stringify(t), t.updatedAt]
  );
}

async function deleteTemplate(id: string): Promise<void> {
  templates.delete(id);
  const p = poolFn();
  if (p) await p.query('DELETE FROM email_templates WHERE id = $1', [id]);
}

export function loadPersonalEmails(): Promise<void> {
  loading ??= (async () => {
    const p = poolFn();
    if (p) {
      await p.query(SQL);
      const rows = (await p.query('SELECT data FROM email_templates')).rows;
      templates.clear();
      for (const r of rows) if (r?.data?.id) templates.set(r.data.id, r.data as EmailTemplate);
    }
    if (templates.size === 0) {
      for (const t of starterTemplates()) await saveTemplate(t);
    }
  })().catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}

export function listTemplates(): EmailTemplate[] {
  return [...templates.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}

function unsubscribeSecret(): string {
  const base = process.env.EMAIL_UNSUBSCRIBE_SECRET || process.env.SESSION_SECRET || process.env.DATABASE_URL || 'hourdrop-unsubscribe';
  return crypto.createHash('sha256').update(`unsubscribe:${base}`).digest('hex');
}

export function unsubscribeTokenFor(userId: string): string {
  return makeUnsubscribeToken(userId, unsubscribeSecret());
}

/** APP_URL when set, else the host this request came in on. */
function siteBaseUrl(req: Request): string {
  const { appUrl } = getEmailSiteMeta();
  if (appUrl) return appUrl;
  const host = String(req.get('host') || '').trim();
  if (!host || !/^[a-z0-9.\-:]+$/i.test(host)) return '';
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host);
  return `${local ? 'http' : 'https'}://${host}`;
}

function promotionsOffSiteWide(): boolean {
  const settings = store.rainConfig.siteSettings || DEFAULT_SITE_SETTINGS;
  return settings.emailPromotionsEnabled === false;
}

export interface RecipientCheck {
  userId: string;
  username: string;
  email: string;
  canSend: boolean;
  skip?: SkipReason;
  skipLabel?: string;
}

export function checkRecipient(user: UserRecord): RecipientCheck {
  const reason = skipReason(
    { email: user.email, suspended: user.suspended, emailPromosEnabled: user.emailPromosEnabled, pause: activePause(user.id) },
    promotionsOffSiteWide()
  );
  return {
    userId: user.id,
    username: user.username,
    email: user.email || '',
    canSend: !reason,
    ...(reason ? { skip: reason, skipLabel: SKIP_LABEL[reason] } : {}),
  };
}

/** Builds the email for one player. With `unsubscribeUrl` empty (preview or test), the link shows as a sample. */
export function renderPersonalEmail(
  draft: EmailDraft,
  who: { username: string },
  unsubscribeUrl: string,
  siteUrl = ''
): { subject: string; html: string; text: string } {
  const meta = getEmailSiteMeta();
  return renderOfferEmail(draft, who, unsubscribeUrl, { ...meta, appUrl: meta.appUrl || siteUrl });
}

const SAMPLE_PLAYER = { username: 'PlayerName' };

function userById(id: string): UserRecord | undefined {
  return (store.users as Record<string, UserRecord>)[id];
}

function readUserIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.map((v) => String(v || '').trim()).filter(Boolean))].slice(0, LIMITS.recipients);
}

type AuthedRequest = Request & { authUser?: UserRecord };
type Mw = (req: AuthedRequest, res: Response, next: () => void) => unknown;

export function registerPersonalEmailRoutes(
  router: Router,
  deps: {
    requireAdmin: Mw;
    log: (admin: UserRecord, action: string, reason: string) => Promise<void>;
    saveUser: (user: UserRecord) => Promise<void>;
  }
): void {
  const admin = [deps.requireAdmin] as never[];
  const fail = (res: Response, err: unknown, fallback: string) =>
    res.status(400).json({ error: err instanceof Error ? err.message : fallback });

  router.get('/admin/personal-emails/templates', ...admin, async (_req: AuthedRequest, res: Response) => {
    await loadPersonalEmails().catch(() => undefined);
    res.json({ templates: listTemplates(), provider: getEmailProviderStatus(), senders: SENDERS });
  });

  router.post('/admin/personal-emails/templates', ...admin, async (req: AuthedRequest, res: Response) => {
    try {
      await loadPersonalEmails();
      const body = (req.body || {}) as Record<string, unknown>;
      const existing = body['id'] ? templates.get(String(body['id'])) : undefined;
      if (body['id'] && !existing) throw new Error('That template was deleted. Save it as a new one.');
      if (!existing && templates.size >= LIMITS.templates) throw new Error(`You can keep up to ${LIMITS.templates} templates. Delete one first.`);
      const t = parseTemplate(body, existing);
      await saveTemplate(t);
      await deps.log(req.authUser!, existing ? 'EMAIL_TEMPLATE_UPDATE' : 'EMAIL_TEMPLATE_CREATE', `"${t.name}"`);
      res.json({ template: t, templates: listTemplates() });
    } catch (err) {
      fail(res, err, 'Could not save the template.');
    }
  });

  router.delete('/admin/personal-emails/templates/:id', ...admin, async (req: AuthedRequest, res: Response) => {
    await loadPersonalEmails().catch(() => undefined);
    const t = templates.get(String(req.params.id || ''));
    if (!t) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }
    await deleteTemplate(t.id);
    await deps.log(req.authUser!, 'EMAIL_TEMPLATE_DELETE', `"${t.name}"`);
    res.json({ templates: listTemplates() });
  });

  /** Player search for the recipient picker: username, email or id. */
  router.get('/admin/personal-emails/players', ...admin, (req: AuthedRequest, res: Response) => {
    const q = String(req.query.q || '').trim().toLowerCase().slice(0, 80);
    if (q.length < 2) {
      res.json({ players: [] });
      return;
    }
    const all = Object.values(store.users as Record<string, UserRecord>);
    const hits = all
      .filter((u) => u && (u.username?.toLowerCase().includes(q) || u.email?.toLowerCase().includes(q) || u.id === q))
      .sort((a, b) => {
        const ax = a.username?.toLowerCase() === q ? 0 : 1;
        const bx = b.username?.toLowerCase() === q ? 0 : 1;
        return ax - bx || (b.lastActiveAt || 0) - (a.lastActiveAt || 0);
      })
      .slice(0, 20)
      .map(checkRecipient);
    res.json({ players: hits });
  });

  router.post('/admin/personal-emails/check', ...admin, (req: AuthedRequest, res: Response) => {
    const ids = readUserIds((req.body || {}).userIds);
    const players = ids.map(userById).filter((u): u is UserRecord => Boolean(u)).map(checkRecipient);
    res.json({ players });
  });

  /** Renders the email as the first chosen player (or a sample player) would see it. Sends nothing. */
  router.post('/admin/personal-emails/preview', ...admin, (req: AuthedRequest, res: Response) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const draft = parseDraft(body['draft']);
      const u = body['userId'] ? userById(String(body['userId'])) : undefined;
      const out = renderPersonalEmail(draft, u || SAMPLE_PLAYER, '', siteBaseUrl(req));
      res.json({ ...out, from: senderFrom(body['sender']) });
    } catch (err) {
      fail(res, err, 'Could not build the preview.');
    }
  });

  /** Sends one copy to an address the admin types (never to a player), as the chosen player would see it. */
  router.post('/admin/personal-emails/test', ...admin, async (req: AuthedRequest, res: Response) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const draft = parseDraft(body['draft']);
      const to = String(body['testTo'] || '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(to)) throw new Error('Enter the email address for the test.');
      const u = body['userId'] ? userById(String(body['userId'])) : undefined;
      const out = renderPersonalEmail(draft, u || SAMPLE_PLAYER, '', siteBaseUrl(req));
      const r = await dispatchEmail({
        to,
        from: senderFrom(body['sender']),
        category: 'test',
        subject: `[TEST] ${out.subject}`,
        html: out.html,
        text: out.text,
      });
      await deps.log(req.authUser!, 'PERSONAL_EMAIL_TEST', `"${out.subject}" -> ${to} (${r.status})`);
      res.json({ status: r.status, error: r.error });
    } catch (err) {
      fail(res, err, 'Could not send the test.');
    }
  });

  /** Sends to the chosen players, skipping anyone who must not get promo mail. */
  router.post('/admin/personal-emails/send', ...admin, async (req: AuthedRequest, res: Response) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      if (body['confirm'] !== true) throw new Error('Please confirm the send first.');
      const draft = parseDraft(body['draft']);
      const ids = readUserIds(body['userIds']);
      if (ids.length === 0) throw new Error('Choose at least one player.');
      const base = siteBaseUrl(req);
      const from = senderFrom(body['sender']);
      const batch = crypto.randomUUID().slice(0, 8);
      const results: Array<RecipientCheck & { status: 'sent' | 'skipped' | 'queued_no_provider' | 'failed'; error?: string }> = [];
      for (const id of ids) {
        const u = userById(id);
        if (!u) {
          results.push({ userId: id, username: id, email: '', canSend: false, status: 'skipped', skipLabel: 'Player not found' });
          continue;
        }
        const check = checkRecipient(u);
        if (!check.canSend) {
          results.push({ ...check, status: 'skipped' });
          continue;
        }
        const unsubUrl = base ? `${base}/api/email/unsubscribe?t=${encodeURIComponent(unsubscribeTokenFor(u.id))}` : '';
        const out = renderPersonalEmail(draft, u, unsubUrl, base);
        const r = await dispatchEmail({
          from,
          userId: u.id,
          to: u.email,
          category: 'personal_offer',
          subject: out.subject,
          html: out.html,
          text: out.text,
          idempotencyKey: `personal-offer/${batch}/${u.id}`,
          ...(unsubUrl
            ? { headers: { 'List-Unsubscribe': `<${unsubUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } }
            : {}),
        });
        results.push({ ...check, status: r.status === 'sent' ? 'sent' : r.status === 'queued_no_provider' ? 'queued_no_provider' : 'failed', error: r.error });
      }
      const count = (s: string) => results.filter((r) => r.status === s).length;
      const summary = { sent: count('sent'), skipped: count('skipped'), queuedNoProvider: count('queued_no_provider'), failed: count('failed') };
      await deps.log(
        req.authUser!,
        'PERSONAL_EMAIL_SEND',
        `"${draft.subject}" from ${from} to ${ids.length} player(s): ${summary.sent} sent, ${summary.skipped} skipped, ${summary.failed} failed`
      );
      res.json({ results, summary, logs: (store.emailLogs || []).slice(0, 150) });
    } catch (err) {
      fail(res, err, 'Could not send the emails.');
    }
  });

  // ---- Unsubscribe (no sign-in; the signed token says which player) ----
  const page = (title: string, body: string, form?: string) => {
    const { siteName } = getEmailSiteMeta();
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${escapeHtml(title)}</title></head>
<body style="margin:0;background:#0D0407;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#E9DCC0;">
<div style="max-width:460px;margin:60px auto;padding:28px;background:#1D0910;border:1px solid #4A1A28;border-radius:18px;text-align:center;">
<div style="font-size:20px;font-weight:800;color:#FFE9A8;">${escapeHtml(siteName)}</div>
<h1 style="font-size:18px;color:#fff;margin:18px 0 10px;">${escapeHtml(title)}</h1>
<p style="font-size:14px;line-height:1.6;margin:0 0 18px;">${body}</p>${form || ''}
</div></body></html>`;
  };

  router.get('/email/unsubscribe', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.query.preview) {
      res.send(page('This is a sample link', 'In a real offer email, this link turns promo emails off for that player.'));
      return;
    }
    const token = String(req.query.t || '');
    const userId = readUnsubscribeToken(token, unsubscribeSecret());
    const u = userId ? userById(userId) : undefined;
    if (!u) {
      res.status(400).send(page('This link does not work', 'The unsubscribe link is broken or out of date. You can turn promo emails off in Profile Settings.'));
      return;
    }
    if (u.emailPromosEnabled === false) {
      res.send(page('You are already unsubscribed', 'You will not get promo emails from us. Account emails, like deposit and withdrawal updates, still arrive.'));
      return;
    }
    // A button, so link scanners in mail apps can't unsubscribe someone by opening the link.
    res.send(
      page(
        'Stop promo emails?',
        `Press the button to stop offers and promo emails to <strong>${escapeHtml(u.username)}</strong>. Account emails, like deposit and withdrawal updates, still arrive.`,
        `<form method="post" action="/api/email/unsubscribe?t=${encodeURIComponent(token)}"><button type="submit" style="padding:12px 26px;border:0;border-radius:12px;background:#F6C445;color:#3B0A16;font-weight:800;font-size:14px;cursor:pointer;">Unsubscribe</button></form>`
      )
    );
  });

  // Also the one-click target of the List-Unsubscribe-Post header (RFC 8058).
  router.post('/email/unsubscribe', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const userId = readUnsubscribeToken(String(req.query.t || ''), unsubscribeSecret());
    const u = userId ? userById(userId) : undefined;
    if (!u) {
      res.status(400).send(page('This link does not work', 'The unsubscribe link is broken or out of date. You can turn promo emails off in Profile Settings.'));
      return;
    }
    if (u.emailPromosEnabled !== false) {
      u.emailPromosEnabled = false;
      await deps.saveUser(u).catch((err) => console.error('[unsubscribe] save failed:', err instanceof Error ? err.message : err));
      console.log(`[unsubscribe] ${u.id} turned promo emails off from an email link`);
    }
    res.send(page('You are unsubscribed', 'You will not get promo emails from us any more. You can turn them back on in Profile Settings.'));
  });
}
