/**
 * Builds a personal offer email in the HourDrop layout. Pure (no I/O, no Node APIs), so the admin
 * preview and the real send use exactly the same HTML.
 */
import { buildEmailLayout, escapeHtml, type EmailMeta } from './emailTemplates.ts';

export interface OfferDraft {
  badge: string;
  subject: string;
  headline: string;
  message: string;
  promoCode?: string;
  ctaLabel?: string;
}

export interface PlaceholderValues {
  username: string;
  site: string;
  code?: string;
}

/** Fills {username}, {site} and {code} (case-insensitive). Unknown braces stay as they are. */
export function fillPlaceholders(text: string, v: PlaceholderValues): string {
  return text.replace(/\{(username|site|code)\}/gi, (_m, key: string) => {
    const k = key.toLowerCase();
    if (k === 'username') return v.username;
    if (k === 'site') return v.site;
    return v.code || '';
  });
}

/**
 * `unsubscribeUrl` empty means a preview or test: the footer then links to a sample page instead.
 * `meta.appUrl` is the site address used for the logo, the button and the unsubscribe page.
 */
export function renderOfferEmail(
  draft: OfferDraft,
  who: { username: string },
  unsubscribeUrl: string,
  meta: EmailMeta
): { subject: string; html: string; text: string } {
  const { siteName, appUrl } = meta;
  const vals = { username: who.username, site: siteName, code: draft.promoCode };
  const subject = fillPlaceholders(draft.subject, vals);
  const headline = fillPlaceholders(draft.headline, vals);
  const message = fillPlaceholders(draft.message, vals);
  const paragraphs = message
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px;">${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`)
    .join('');
  const codeBlock = draft.promoCode
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0;"><tr>
        <td align="center" style="padding:14px 16px;border-radius:12px;background:#150608;border:1px dashed #F6C445;">
          <div style="font-size:11px;color:#B9A27A;text-transform:uppercase;letter-spacing:1.6px;">Your personal code</div>
          <div style="margin-top:6px;font-size:22px;font-weight:800;font-family:ui-monospace,Menlo,Consolas,monospace;color:#FFE08A;letter-spacing:2px;">${escapeHtml(draft.promoCode)}</div>
        </td></tr></table>`
    : '';
  const html = buildEmailLayout(
    {
      badge: draft.badge,
      accentHex: '#F6C445',
      headline,
      greeting: `Hi ${who.username},`,
      bodyHtml: `${paragraphs}${codeBlock}`,
      ctaLabel: appUrl ? draft.ctaLabel || `Open ${siteName}` : undefined,
      ctaUrl: appUrl || undefined,
      footerNote: `You are getting this personal offer because you have a ${siteName} account with promo emails switched on. You can also turn them off any time in Profile Settings.`,
      unsubscribeUrl: unsubscribeUrl || (appUrl ? `${appUrl}/api/email/unsubscribe?preview=1` : undefined),
    },
    meta
  );
  const text = [
    `Hi ${who.username},`,
    '',
    headline,
    '',
    message,
    draft.promoCode ? `\nYour personal code: ${draft.promoCode}` : '',
    appUrl ? `\n${appUrl}` : '',
    unsubscribeUrl ? `\nUnsubscribe from promo emails: ${unsubscribeUrl}` : '',
  ]
    .filter((l) => l !== '')
    .join('\n');
  return { subject, html, text };
}
