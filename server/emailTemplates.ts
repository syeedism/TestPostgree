/**
 * HourDrop email layout (pure HTML builders, no I/O).
 * Email-safe: table layout, inline styles, 600px max width, works in dark and light mail apps.
 */
export interface EmailMeta {
  siteName: string;
  telegramUrl: string;
  supportEmail: string;
  /** Absolute site URL without trailing slash, or '' when APP_URL is not set. */
  appUrl: string;
}

export type EmailStatus = 'success' | 'danger' | 'info';

export interface EmailLayoutParams {
  badge: string;
  accentHex: string;
  headline: string;
  greeting: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
  /** Promo emails: link that turns promo email off for this player. */
  unsubscribeUrl?: string;
  /** Big status block under the header (used by deposit / withdrawal emails). */
  status?: EmailStatus;
  heroLabel?: string;
  heroAmount?: string;
  heroSub?: string;
}

export function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const TONES: Record<EmailStatus, { color: string; soft: string; icon: string }> = {
  success: { color: '#34D399', soft: 'rgba(52,211,153,0.14)', icon: '&#10003;' },
  danger: { color: '#FB7185', soft: 'rgba(251,113,133,0.14)', icon: '&#10005;' },
  info: { color: '#F6C445', soft: 'rgba(246,196,69,0.14)', icon: '&#9203;' },
};

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export function buildInfoTable(rows: Array<[string, string]>): string {
  const trs = rows
    .map(
      ([label, val], i) => `<tr>
        <td style="padding:11px 14px;${i ? 'border-top:1px solid #3A1722;' : ''}color:#B9A27A;font-size:12px;font-family:${FONT};" align="left" valign="top">${escapeHtml(label)}</td>
        <td style="padding:11px 14px;${i ? 'border-top:1px solid #3A1722;' : ''}color:#FFF4D6;font-size:12px;font-weight:600;font-family:ui-monospace,Menlo,Consolas,monospace;word-break:break-all;" align="right" valign="top">${escapeHtml(val)}</td>
      </tr>`
    )
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:separate;background:#150608;border:1px solid #3A1722;border-radius:12px;margin:18px 0;">${trs}</table>`;
}

export function buildEmailLayout(params: EmailLayoutParams, meta: EmailMeta): string {
  const { siteName, telegramUrl, supportEmail, appUrl } = meta;
  const accent = escapeHtml(params.accentHex);
  const tone = params.status ? TONES[params.status] : null;

  const logo = appUrl
    ? `<img src="${escapeHtml(appUrl)}/pwa-192x192.png" width="40" height="40" alt="" style="display:block;border:0;border-radius:10px;" />`
    : '';

  const hero = tone
    ? `<tr><td align="center" style="padding:30px 28px 6px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr>
          <td align="center" valign="middle" width="64" height="64" style="width:64px;height:64px;border-radius:32px;background:${tone.soft};border:2px solid ${tone.color};color:${tone.color};font-size:30px;font-weight:700;line-height:64px;font-family:${FONT};">${tone.icon}</td>
        </tr></table>
        ${params.heroLabel ? `<div style="margin-top:16px;font-size:11px;letter-spacing:2.4px;text-transform:uppercase;color:${tone.color};font-weight:800;font-family:${FONT};">${escapeHtml(params.heroLabel)}</div>` : ''}
        ${params.heroAmount ? `<div style="margin-top:8px;font-size:38px;line-height:1.1;font-weight:800;color:#FFF4D6;font-family:${FONT};">${escapeHtml(params.heroAmount)}</div>` : ''}
        ${params.heroSub ? `<div style="margin-top:6px;font-size:12px;color:#B9A27A;font-family:${FONT};">${escapeHtml(params.heroSub)}</div>` : ''}
      </td></tr>`
    : '';

  const cta =
    params.ctaLabel && params.ctaUrl && /^https?:\/\//i.test(params.ctaUrl)
      ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px auto 4px;"><tr>
          <td align="center" bgcolor="#F6C445" style="border-radius:12px;background:linear-gradient(180deg,#FFE08A,#F6C445 50%,#D98A14);">
            <a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;padding:14px 30px;font-size:14px;font-weight:800;color:#3B0A16;text-decoration:none;border-radius:12px;font-family:${FONT};">${escapeHtml(params.ctaLabel)}</a>
          </td></tr></table>`
      : '';

  const site = appUrl ? `<a href="${escapeHtml(appUrl)}" style="color:#F6C445;text-decoration:none;">${escapeHtml(appUrl.replace(/^https?:\/\//, ''))}</a> &nbsp;·&nbsp; ` : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta name="color-scheme" content="dark light" />
<meta name="supported-color-schemes" content="dark light" />
<title>${escapeHtml(params.headline)}</title>
</head>
<body style="margin:0;padding:0;background:#0D0407;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(params.headline)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0D0407" style="background:#0D0407;">
<tr><td align="center" style="padding:26px 12px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background:#1D0910;border:1px solid #4A1A28;border-radius:20px;overflow:hidden;">
    <tr><td height="5" style="height:5px;line-height:5px;font-size:0;background:#F6C445;background:linear-gradient(90deg,#7A1530,#F6C445,#7A1530);">&nbsp;</td></tr>
    <tr><td style="padding:22px 28px 0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        ${logo ? `<td width="52" valign="middle">${logo}</td>` : ''}
        <td valign="middle" style="font-family:${FONT};font-size:20px;font-weight:800;letter-spacing:.5px;color:#FFE9A8;">${escapeHtml(siteName)}</td>
        <td align="right" valign="middle"><span style="display:inline-block;padding:5px 11px;border-radius:999px;border:1px solid ${accent};color:${accent};font-family:${FONT};font-size:10px;font-weight:800;letter-spacing:1.2px;text-transform:uppercase;">${escapeHtml(params.badge)}</span></td>
      </tr></table>
    </td></tr>
    ${hero}
    <tr><td style="padding:${tone ? '22px' : '26px'} 28px 6px;font-family:${FONT};">
      <h1 style="margin:0 0 8px;font-size:19px;line-height:1.35;color:#FFFFFF;font-weight:800;">${escapeHtml(params.headline)}</h1>
      <p style="margin:0 0 14px;font-size:13px;color:#B9A27A;">${escapeHtml(params.greeting)}</p>
      <div style="font-size:14px;line-height:1.65;color:#E9DCC0;">${params.bodyHtml}</div>
      ${cta}
    </td></tr>
    <tr><td style="padding:20px 28px 26px;font-family:${FONT};">
      <div style="border-top:1px solid #3A1722;padding-top:16px;font-size:11px;line-height:1.7;color:#8F7B5A;">
        ${escapeHtml(params.footerNote || `This is an automatic message from ${siteName}.`)}<br />
        Need help? <a href="${escapeHtml(telegramUrl)}" style="color:#F6C445;text-decoration:none;">Live Support on Telegram</a>${supportEmail ? ` &nbsp;·&nbsp; <a href="mailto:${escapeHtml(supportEmail)}" style="color:#F6C445;text-decoration:none;">${escapeHtml(supportEmail)}</a>` : ''}<br />
        ${site}Never share your password or recovery codes. ${escapeHtml(siteName)} staff will never ask for them.${
          params.unsubscribeUrl && /^https?:\/\//i.test(params.unsubscribeUrl)
            ? `<br />Don't want offers like this? <a href="${escapeHtml(params.unsubscribeUrl)}" style="color:#F6C445;text-decoration:underline;">Unsubscribe from promo emails</a>.`
            : ''
        }
      </div>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}
