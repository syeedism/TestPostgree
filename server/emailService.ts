import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { Resend } from 'resend';
import { insertEmailLogDb } from '../src/db/repository.ts';
import { ADMIN_EMAIL, DEFAULT_SITE_SETTINGS, isDbLoaded, store } from './store.ts';
import { buildEmailLayout as renderEmailLayout, buildInfoTable, escapeHtml, type EmailLayoutParams } from './emailTemplates.ts';
import type {
  EmailLogCategory,
  EmailLogRecord,
  EmailLogStatus,
  PromoBannerConfig,
  TransactionRecord,
  UserRecord,
} from './types.ts';

export interface ResendDomainSummary {
  id: string;
  name: string;
  status: string;
  region?: string;
}

export interface EmailProviderStatus {
  configured: boolean;
  provider: 'smtp' | 'resend' | 'none';
  fromAddress: string;
  resendAccessLevel?: 'full' | 'sending_only' | 'unknown';
  resendDomains?: ResendDomainSummary[];
}

const EMAIL_ADDR_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

function getSafeAppUrl(): string {
  const raw = (process.env.APP_URL || '').trim();
  if (/^https?:\/\//i.test(raw)) {
    return raw.replace(/\/+$/, '');
  }
  return '';
}

function getSiteMeta() {
  const settings = store.rainConfig.siteSettings || DEFAULT_SITE_SETTINGS;
  const siteName = (settings.siteName || 'HourDrop').trim() || 'HourDrop';
  const telegramUrl =
    settings.telegramUrl && /^https:\/\//i.test(settings.telegramUrl)
      ? settings.telegramUrl
      : 'https://t.me/Hourdrop';
  const supportEmail = (settings.supportEmail || 'support@hourdrop.casino').trim();
  const appUrl = getSafeAppUrl();
  return { settings, siteName, telegramUrl, supportEmail, appUrl };
}

export function getEmailProviderStatus(): EmailProviderStatus {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const smtpHost = (process.env.SMTP_HOST || '').trim();
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').trim();
  const envFrom = (process.env.EMAIL_FROM || '').trim();
  const { siteName, supportEmail } = getSiteMeta();

  if (resendKey) {
    const verifiedDomain = cachedDomainsResult?.domains.find(
      (d) => d.status.toLowerCase() === 'verified' && d.name
    );
    const defaultFrom =
      !envFrom &&
      verifiedDomain &&
      (!supportEmail || supportEmail.toLowerCase() === 'support@hourdrop.casino')
        ? `${siteName} <noreply@${verifiedDomain.name}>`
        : envFrom || `${siteName} <${supportEmail || 'noreply@hourdrop.casino'}>`;
    return {
      configured: true,
      provider: 'resend',
      fromAddress: defaultFrom,
    };
  }
  if (smtpHost && smtpUser && smtpPass) {
    return {
      configured: true,
      provider: 'smtp',
      fromAddress: envFrom || `${siteName} <${smtpUser}>`,
    };
  }
  return {
    configured: false,
    provider: 'none',
    fromAddress: envFrom || `${siteName} <${supportEmail || 'noreply@hourdrop.casino'}>`,
  };
}

export async function getDetailedEmailProviderStatus(
  forceRefresh = false
): Promise<EmailProviderStatus> {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  if (!resendKey) {
    return getEmailProviderStatus();
  }
  const domainInfo = await getResendDomainsSummary(forceRefresh);
  const base = getEmailProviderStatus();
  return {
    ...base,
    resendAccessLevel: domainInfo.accessLevel,
    resendDomains: domainInfo.domains,
  };
}

let cachedResendKeyHash = '';
let cachedResendClient: Resend | null = null;

function getResendClient(): Resend | null {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) return null;
  const keyHash = crypto.createHash('sha256').update(apiKey).digest('hex');
  if (!cachedResendClient || cachedResendKeyHash !== keyHash) {
    cachedResendClient = new Resend(apiKey);
    cachedResendKeyHash = keyHash;
  }
  return cachedResendClient;
}

let cachedDomainsFetchedAt = 0;
let cachedDomainsResult: {
  accessLevel: 'full' | 'sending_only' | 'unknown';
  domains: ResendDomainSummary[];
} | null = null;

export async function getResendDomainsSummary(forceRefresh = false): Promise<{
  accessLevel: 'full' | 'sending_only' | 'unknown';
  domains: ResendDomainSummary[];
}> {
  const resend = getResendClient();
  if (!resend) {
    return { accessLevel: 'unknown', domains: [] };
  }
  if (!forceRefresh && cachedDomainsResult && Date.now() - cachedDomainsFetchedAt < 30_000) {
    return cachedDomainsResult;
  }
  try {
    const { data, error } = await resend.domains.list();
    if (error) {
      const msg = (error.message || '').toLowerCase();
      const accessLevel =
        msg.includes('restricted') || msg.includes('sending') || msg.includes('permission')
          ? 'sending_only'
          : 'unknown';
      cachedDomainsResult = { accessLevel, domains: [] };
      cachedDomainsFetchedAt = Date.now();
      return cachedDomainsResult;
    }
    const domains: ResendDomainSummary[] = Array.isArray(data?.data)
      ? data.data.map((d) => ({
          id: String(d.id || ''),
          name: String(d.name || ''),
          status: String(d.status || 'unknown'),
          region: d.region ? String(d.region) : undefined,
        }))
      : [];
    cachedDomainsResult = { accessLevel: 'full', domains };
    cachedDomainsFetchedAt = Date.now();
    return cachedDomainsResult;
  } catch {
    return { accessLevel: 'unknown', domains: [] };
  }
}

let cachedSmtpKey = '';
let cachedTransporter: Transporter | null = null;

function getSmtpTransporter(): Transporter | null {
  const host = (process.env.SMTP_HOST || '').trim();
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  if (!host || !user || !pass) return null;

  const portNum = Number(process.env.SMTP_PORT || '587');
  const port = Number.isFinite(portNum) && portNum > 0 ? portNum : 587;
  const secure =
    String(process.env.SMTP_SECURE || '').toLowerCase() === 'true' || port === 465;

  const key = `${host}|${port}|${secure}|${user}|${pass.length}`;
  if (!cachedTransporter || cachedSmtpKey !== key) {
    cachedSmtpKey = key;
    cachedTransporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
    });
  }
  return cachedTransporter;
}

function pushEmailLog(entry: EmailLogRecord): void {
  if (!Array.isArray(store.emailLogs)) {
    store.emailLogs = [];
  }
  store.emailLogs.unshift(entry);
  if (store.emailLogs.length > 250) {
    store.emailLogs.length = 250;
  }
  if (isDbLoaded()) {
    void insertEmailLogDb(entry).catch((err) => {
      console.warn('[EMAIL] Failed to persist email log:', err instanceof Error ? err.message : String(err));
    });
  }
}

function buildEmailLayout(params: EmailLayoutParams): string {
  return renderEmailLayout(params, getSiteMeta());
}

export async function dispatchEmail(params: {
  userId?: string;
  to: string;
  category: EmailLogCategory;
  subject: string;
  html: string;
  text: string;
  idempotencyKey?: string;
  /** Extra mail headers, e.g. List-Unsubscribe on promo emails. */
  headers?: Record<string, string>;
  /** Sender for this email (also used as reply-to), e.g. "HourDrop <admin@hourdrop.online>". */
  from?: string;
}): Promise<{ status: EmailLogStatus; emailId?: string; error?: string }> {
  const recipient = (params.to || '').trim();
  const providerStatus = getEmailProviderStatus();
  const statusInfo = params.from ? { ...providerStatus, fromAddress: params.from } : providerStatus;
  const { supportEmail } = getSiteMeta();
  const fromBare = params.from ? (params.from.match(/<([^>]+)>/)?.[1] || params.from).trim() : '';
  const replyToAddress = fromBare && EMAIL_ADDR_RE.test(fromBare) ? fromBare : EMAIL_ADDR_RE.test(supportEmail) ? supportEmail : undefined;
  const baseLog: Omit<EmailLogRecord, 'status' | 'errorMessage'> = {
    id: `eml_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
    userId: params.userId,
    recipientEmail: recipient || 'invalid',
    category: params.category,
    subject: params.subject.slice(0, 180),
    provider: statusInfo.provider,
    createdAt: Date.now(),
  };

  if (!EMAIL_ADDR_RE.test(recipient)) {
    pushEmailLog({
      ...baseLog,
      status: 'failed',
      errorMessage: 'Recipient email address is invalid or missing.',
    });
    return { status: 'failed', error: 'Recipient email address is invalid.' };
  }

  if (!statusInfo.configured) {
    pushEmailLog({
      ...baseLog,
      status: 'queued_no_provider',
      errorMessage: 'Configure RESEND_API_KEY or SMTP_* secrets to deliver outbound emails.',
    });
    return { status: 'queued_no_provider' };
  }

  if (statusInfo.provider === 'resend') {
    const resend = getResendClient();
    if (!resend) {
      pushEmailLog({
        ...baseLog,
        status: 'queued_no_provider',
        errorMessage: 'RESEND_API_KEY secret is missing.',
      });
      return { status: 'queued_no_provider' };
    }

    try {
      const sendOptions = params.idempotencyKey
        ? { idempotencyKey: params.idempotencyKey.slice(0, 256) }
        : undefined;
      const { data, error } = await resend.emails.send(
        {
          from: statusInfo.fromAddress,
          to: [recipient],
          subject: params.subject,
          html: params.html,
          text: params.text,
          ...(replyToAddress ? { replyTo: replyToAddress } : {}),
          ...(params.headers ? { headers: params.headers } : {}),
          tags: [{ name: 'category', value: params.category }],
        },
        sendOptions
      );

      if (error) {
        const errMsg = error.message || error.name || 'Resend API error';
        console.warn(`[EMAIL] Resend error (${params.category} -> ${recipient}):`, errMsg);
        pushEmailLog({
          ...baseLog,
          status: 'failed',
          errorMessage: errMsg.slice(0, 220),
        });
        return { status: 'failed', error: errMsg };
      }

      if (data?.id) {
        console.log(`[EMAIL] Resend sent ${params.category} to ${recipient} (id=${data.id})`);
      }
      pushEmailLog({ ...baseLog, status: 'sent' });
      return { status: 'sent', emailId: data?.id };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      console.warn(`[EMAIL] Resend network error (${params.category} -> ${recipient}):`, errMsg);
      pushEmailLog({
        ...baseLog,
        status: 'failed',
        errorMessage: errMsg.slice(0, 220),
      });
      return { status: 'failed', error: errMsg };
    }
  }

  try {
    const transporter = getSmtpTransporter();
    if (!transporter) {
      throw new Error('SMTP transporter unavailable.');
    }
    await transporter.sendMail({
      from: statusInfo.fromAddress,
      to: recipient,
      ...(replyToAddress ? { replyTo: replyToAddress } : {}),
      ...(params.headers ? { headers: params.headers } : {}),
      subject: params.subject,
      html: params.html,
      text: params.text,
    });

    pushEmailLog({ ...baseLog, status: 'sent' });
    return { status: 'sent' };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    console.warn(`[EMAIL] Failed sending ${params.category} to ${recipient}:`, errMsg);
    pushEmailLog({
      ...baseLog,
      status: 'failed',
      errorMessage: errMsg.slice(0, 220),
    });
    return { status: 'failed', error: errMsg };
  }
}

export async function sendDepositRequestedEmail(
  user: UserRecord,
  tx: TransactionRecord
): Promise<void> {
  const { settings, siteName, appUrl } = getSiteMeta();
  if (settings.emailDepositAlertsEnabled === false) return;

  const amt = Math.abs(tx.amount);
  const net = tx.network || 'USDT';
  const subject = `${siteName}: Deposit Request Received (${amt.toFixed(2)} USDT · ${net})`;
  const rows: Array<[string, string]> = [
    ['Amount', `${amt.toFixed(2)} USDT`],
    ['Network', net],
    ['Status', 'Pending On-Chain Verification'],
    ['Transaction ID', tx.id],
  ];
  if (tx.address) rows.push(['Deposit Address', tx.address]);
  if (tx.txHash) rows.push(['Submitted TX Hash', tx.txHash]);

  const html = buildEmailLayout({
    badge: 'Deposit Requested',
    accentHex: '#06B6D4',
    headline: `Deposit Request Received (+${amt.toFixed(2)} USDT)`,
    greeting: `Hi ${user.username},`,
    bodyHtml: `<p>We received your deposit request and are scanning the blockchain automatically. You will receive another confirmation email as soon as your funds are credited to your Main Wallet.</p>${buildInfoTable(rows)}`,
    ctaLabel: appUrl ? 'View Wallet Status' : undefined,
    ctaUrl: appUrl || undefined,
  });

  const text = `Hi ${user.username},\n\nWe received your ${amt.toFixed(2)} USDT (${net}) deposit request (ID: ${tx.id}).\nStatus: Pending Verification.\nYou will be emailed automatically once credited.`;

  await dispatchEmail({
    userId: user.id,
    to: user.email,
    category: 'deposit_requested',
    subject,
    html,
    text,
    idempotencyKey: `deposit-requested/${tx.id}`,
  });
}

export async function sendDepositApprovedEmail(
  user: UserRecord,
  tx: TransactionRecord,
  isAutoOnchain = false
): Promise<void> {
  const { settings, siteName, appUrl } = getSiteMeta();
  if (settings.emailDepositAlertsEnabled === false) return;

  const amt = Math.abs(tx.amount);
  const net = tx.network || 'USDT';
  const subject = `${siteName}: Deposit Approved (+${amt.toFixed(2)} USDT Credited)`;
  const rows: Array<[string, string]> = [
    ['Credited Amount', `+${amt.toFixed(2)} USDT`],
    ['Network', net],
    ['Verification', isAutoOnchain ? 'Auto-Verified On-Chain' : 'Approved by Cashier'],
    ['New Main Balance', `$${(user.balances?.USDT || 0).toFixed(2)} USDT`],
    ['Transaction ID', tx.id],
  ];
  if (tx.txHash) rows.push(['Blockchain TX Hash', tx.txHash]);
  if (tx.adminNote) rows.push(['Note', tx.adminNote]);

  const html = buildEmailLayout({
    badge: 'Deposit Approved',
    accentHex: '#34D399',
    status: 'success',
    heroLabel: 'Deposit approved',
    heroAmount: `+${amt.toFixed(2)} USDT`,
    heroSub: `${net} · credited to your Main Wallet`,
    headline: 'Your deposit has arrived',
    greeting: `Hi ${user.username},`,
    bodyHtml: `<p>Great news! Your deposit has been ${isAutoOnchain ? 'automatically verified on-chain and' : ''} credited to your Main Wallet with 0x wagering requirement.</p>${buildInfoTable(rows)}`,
    ctaLabel: appUrl ? 'Play or Open Wallet' : undefined,
    ctaUrl: appUrl || undefined,
  });

  const text = `Hi ${user.username},\n\nYour deposit of +${amt.toFixed(2)} USDT (${net}) has been approved and credited to your Main Wallet.\nNew Main Balance: $${(user.balances?.USDT || 0).toFixed(2)} USDT.\nTransaction ID: ${tx.id}`;

  await dispatchEmail({
    userId: user.id,
    to: user.email,
    category: 'deposit_approved',
    subject,
    html,
    text,
    idempotencyKey: `deposit-approved/${tx.id}`,
  });
}

export async function sendDepositRejectedEmail(
  user: UserRecord,
  tx: TransactionRecord
): Promise<void> {
  const { settings, siteName, telegramUrl } = getSiteMeta();
  if (settings.emailDepositAlertsEnabled === false) return;

  const amt = Math.abs(tx.amount);
  const net = tx.network || 'USDT';
  const subject = `${siteName}: Deposit Request Update (${amt.toFixed(2)} USDT)`;
  const rows: Array<[string, string]> = [
    ['Requested Amount', `${amt.toFixed(2)} USDT`],
    ['Network', net],
    ['Status', 'Rejected'],
    ['Transaction ID', tx.id],
  ];
  if (tx.adminNote) rows.push(['Reason / Note', tx.adminNote]);

  const html = buildEmailLayout({
    badge: 'Deposit Update',
    accentHex: '#FB7185',
    status: 'danger',
    heroLabel: 'Deposit not approved',
    heroAmount: `${amt.toFixed(2)} USDT`,
    heroSub: `${net} · request could not be verified`,
    headline: 'We could not approve your deposit',
    greeting: `Hi ${user.username},`,
    bodyHtml: `<p>Your recent deposit request could not be verified or approved.${tx.adminNote ? ` Reason: <strong>${escapeHtml(tx.adminNote)}</strong>.` : ''} If you already sent funds on-chain, please contact our Live Support desk with your TX hash.</p>${buildInfoTable(rows)}`,
    ctaLabel: 'Contact Live Support',
    ctaUrl: telegramUrl,
  });

  const text = `Hi ${user.username},\n\nYour ${amt.toFixed(2)} USDT (${net}) deposit request (ID: ${tx.id}) was rejected.${tx.adminNote ? ` Reason: ${tx.adminNote}` : ''}\nSupport: ${telegramUrl}`;

  await dispatchEmail({
    userId: user.id,
    to: user.email,
    category: 'deposit_rejected',
    subject,
    html,
    text,
    idempotencyKey: `deposit-rejected/${tx.id}`,
  });
}

export async function sendWithdrawRequestedEmail(
  user: UserRecord,
  tx: TransactionRecord
): Promise<void> {
  const { settings, siteName, appUrl } = getSiteMeta();
  if (settings.emailWithdrawAlertsEnabled === false) return;

  const amt = Math.abs(tx.amount);
  const net = tx.network || 'USDT';
  const subject = `${siteName}: Withdrawal Request Received (${amt.toFixed(2)} USDT · ${net})`;
  const rows: Array<[string, string]> = [
    ['Withdrawal Amount', `${amt.toFixed(2)} USDT`],
    ['Network', net],
    ['Destination Address', tx.address || '—'],
    ['Status', 'Pending Admin Approval (5–20 mins)'],
    ['Transaction ID', tx.id],
  ];

  const html = buildEmailLayout({
    badge: 'Withdrawal Requested',
    accentHex: '#F59E0B',
    headline: `Withdrawal Request Submitted (${amt.toFixed(2)} USDT)`,
    greeting: `Hi ${user.username},`,
    bodyHtml: `<p>Your withdrawal request has been queued for processing. You will receive another email with your transaction confirmation as soon as it is approved and sent.</p>${buildInfoTable(rows)}`,
    ctaLabel: appUrl ? 'Track in Wallet' : undefined,
    ctaUrl: appUrl || undefined,
  });

  const text = `Hi ${user.username},\n\nYour withdrawal request for ${amt.toFixed(2)} USDT (${net}) to ${tx.address || 'your address'} is pending admin approval (ID: ${tx.id}).`;

  await dispatchEmail({
    userId: user.id,
    to: user.email,
    category: 'withdraw_requested',
    subject,
    html,
    text,
    idempotencyKey: `withdraw-requested/${tx.id}`,
  });
}

export async function sendWithdrawApprovedEmail(
  user: UserRecord,
  tx: TransactionRecord
): Promise<void> {
  const { settings, siteName, appUrl } = getSiteMeta();
  if (settings.emailWithdrawAlertsEnabled === false) return;

  const amt = Math.abs(tx.amount);
  const net = tx.network || 'USDT';
  const subject = `${siteName}: Withdrawal Approved & Paid (${amt.toFixed(2)} USDT · ${net})`;
  const rows: Array<[string, string]> = [
    ['Sent Amount', `${amt.toFixed(2)} USDT`],
    ['Network', net],
    ['Destination Address', tx.address || '—'],
    ['Status', 'Approved & Paid'],
    ['Transaction ID', tx.id],
  ];
  if (tx.txHash) rows.push(['Blockchain TX Hash', tx.txHash]);
  if (tx.adminNote) rows.push(['Note', tx.adminNote]);

  const html = buildEmailLayout({
    badge: 'Withdrawal Paid',
    accentHex: '#34D399',
    status: 'success',
    heroLabel: 'Withdrawal approved',
    heroAmount: `${amt.toFixed(2)} USDT`,
    heroSub: `${net} · sent to your wallet address`,
    headline: 'Your withdrawal has been paid',
    greeting: `Hi ${user.username},`,
    bodyHtml: `<p>Your withdrawal request has been approved and processed to your wallet address.</p>${buildInfoTable(rows)}`,
    ctaLabel: appUrl ? 'Open Platform' : undefined,
    ctaUrl: appUrl || undefined,
  });

  const text = `Hi ${user.username},\n\nYour withdrawal of ${amt.toFixed(2)} USDT (${net}) to ${tx.address || 'your address'} has been approved and paid.${tx.txHash ? `\nTX Hash: ${tx.txHash}` : ''}\nTransaction ID: ${tx.id}`;

  await dispatchEmail({
    userId: user.id,
    to: user.email,
    category: 'withdraw_approved',
    subject,
    html,
    text,
    idempotencyKey: `withdraw-approved/${tx.id}`,
  });
}

export async function sendWithdrawRejectedEmail(
  user: UserRecord,
  tx: TransactionRecord
): Promise<void> {
  const { settings, siteName, telegramUrl } = getSiteMeta();
  if (settings.emailWithdrawAlertsEnabled === false) return;

  const amt = Math.abs(tx.amount);
  const net = tx.network || 'USDT';
  const subject = `${siteName}: Withdrawal Refunded (+${amt.toFixed(2)} USDT Returned)`;
  const rows: Array<[string, string]> = [
    ['Refunded Amount', `+${amt.toFixed(2)} USDT`],
    ['Network', net],
    ['Status', 'Rejected & Refunded to Main Wallet'],
    ['New Main Balance', `$${(user.balances?.USDT || 0).toFixed(2)} USDT`],
    ['Transaction ID', tx.id],
  ];
  if (tx.adminNote) rows.push(['Reason / Note', tx.adminNote]);

  const html = buildEmailLayout({
    badge: 'Withdrawal Refunded',
    accentHex: '#FB7185',
    status: 'danger',
    heroLabel: 'Withdrawal declined',
    heroAmount: `+${amt.toFixed(2)} USDT`,
    heroSub: 'Returned in full to your Main Wallet',
    headline: 'Your withdrawal was declined',
    greeting: `Hi ${user.username},`,
    bodyHtml: `<p>Your withdrawal request was declined and the full amount has been returned to your Main Wallet balance.${tx.adminNote ? ` Reason: <strong>${escapeHtml(tx.adminNote)}</strong>.` : ''}</p>${buildInfoTable(rows)}`,
    ctaLabel: 'Contact Live Support',
    ctaUrl: telegramUrl,
  });

  const text = `Hi ${user.username},\n\nYour withdrawal of ${amt.toFixed(2)} USDT (${net}) was declined and refunded to your Main Wallet.${tx.adminNote ? ` Reason: ${tx.adminNote}` : ''}\nNew Main Balance: $${(user.balances?.USDT || 0).toFixed(2)} USDT.`;

  await dispatchEmail({
    userId: user.id,
    to: user.email,
    category: 'withdraw_rejected',
    subject,
    html,
    text,
    idempotencyKey: `withdraw-rejected/${tx.id}`,
  });
}

// ---------------------------------------------------------------------------
// VIP transfer emails (player confirmation + admin alert)
// ---------------------------------------------------------------------------
export interface VipTransferEmailInfo {
  id: string;
  platformName?: string;
  platformUsername?: string;
  claimedWagerUsd?: number;
  tierWagerUsd?: number;
  tierRewardUsd?: number;
  minOdd?: number;
  adminNote?: string;
}

export async function sendVipTransferEmail(
  user: UserRecord,
  kind: 'submitted' | 'approved' | 'rejected',
  info: VipTransferEmailInfo
): Promise<void> {
  const { siteName, appUrl, telegramUrl } = getSiteMeta();
  const platform = [info.platformName, info.platformUsername].filter(Boolean).join(' / ') || '—';
  const rows: Array<[string, string]> = [
    ['Old platform account', platform],
    ['Wager you reported', info.claimedWagerUsd != null ? `$${info.claimedWagerUsd.toLocaleString('en-US')}` : '—'],
    ['Request ID', info.id],
  ];
  if (kind === 'approved' && info.tierWagerUsd != null && info.tierRewardUsd != null) {
    rows.push(['Your goal', `Wager $${info.tierWagerUsd.toLocaleString('en-US')} (bets at ${info.minOdd ?? 1.2}x or higher)`]);
    rows.push(['Cash reward', `$${info.tierRewardUsd} USDT, paid to your Main Wallet automatically`]);
  }
  if (info.adminNote) rows.push([kind === 'rejected' ? 'Reason' : 'Note', info.adminNote]);

  const cfg =
    kind === 'submitted'
      ? {
          badge: 'VIP Transfer',
          accent: '#F6C445',
          status: 'info' as const,
          heroLabel: 'Request received',
          heroAmount: 'Under review',
          heroSub: 'Our team usually replies within 24 hours',
          headline: 'We got your VIP transfer request',
          body: 'Thank you! Your VIP transfer form and betslip screenshot were received. A team member will check them and you will get another email as soon as there is a decision.',
          subject: `${siteName}: VIP transfer request received`,
          cta: appUrl ? { label: 'Open HourDrop', url: appUrl } : undefined,
        }
      : kind === 'approved'
        ? {
            badge: 'VIP Transfer',
            accent: '#34D399',
            status: 'success' as const,
            heroLabel: 'Transfer approved',
            heroAmount: info.tierRewardUsd != null ? `$${info.tierRewardUsd} reward unlocked` : 'Approved',
            heroSub: 'Complete your wager goal to receive the cash',
            headline: 'Your VIP transfer was approved',
            body: 'Great news! Your VIP transfer was approved. Play on HourDrop to complete your wager goal, and the cash reward is paid to your Main Wallet automatically. You can follow your progress in Wager Progress.',
            subject: `${siteName}: VIP transfer approved`,
            cta: appUrl ? { label: 'Open Wager Progress', url: appUrl } : undefined,
          }
        : {
            badge: 'VIP Transfer',
            accent: '#FB7185',
            status: 'danger' as const,
            heroLabel: 'Transfer not approved',
            heroAmount: 'Request declined',
            heroSub: 'You can read the reason below',
            headline: 'We could not approve your VIP transfer',
            body: `Your VIP transfer request could not be approved.${info.adminNote ? ` Reason: <strong>${escapeHtml(info.adminNote)}</strong>.` : ''} If something was missing or unclear, contact Live Support and we will help you resubmit.`,
            subject: `${siteName}: VIP transfer update`,
            cta: { label: 'Contact Live Support', url: telegramUrl },
          };

  const html = buildEmailLayout({
    badge: cfg.badge,
    accentHex: cfg.accent,
    status: cfg.status,
    heroLabel: cfg.heroLabel,
    heroAmount: cfg.heroAmount,
    heroSub: cfg.heroSub,
    headline: cfg.headline,
    greeting: `Hi ${user.username},`,
    bodyHtml: `<p>${cfg.body}</p>${buildInfoTable(rows)}`,
    ctaLabel: cfg.cta?.label,
    ctaUrl: cfg.cta?.url,
  });
  const text = `Hi ${user.username},\n\n${cfg.headline}.\nOld platform account: ${platform}\nRequest ID: ${info.id}${info.adminNote ? `\nNote: ${info.adminNote}` : ''}`;

  await dispatchEmail({
    userId: user.id,
    to: user.email,
    category: 'vip_transfer',
    subject: cfg.subject,
    html,
    text,
    idempotencyKey: `vip-transfer-${kind}/${info.id}`,
  });
}

/** Tells the admin that a new VIP transfer form is waiting in Admin Console, VIP tab. */
export async function sendVipTransferAdminAlert(username: string, info: VipTransferEmailInfo): Promise<void> {
  const { siteName, appUrl } = getSiteMeta();
  const rows: Array<[string, string]> = [
    ['Player', username],
    ['Old platform account', [info.platformName, info.platformUsername].filter(Boolean).join(' / ') || '—'],
    ['Wager reported', info.claimedWagerUsd != null ? `$${info.claimedWagerUsd.toLocaleString('en-US')}` : '—'],
    ['Request ID', info.id],
  ];
  const html = buildEmailLayout({
    badge: 'Admin alert',
    accentHex: '#F6C445',
    status: 'info',
    heroLabel: 'New VIP transfer form',
    heroAmount: username,
    heroSub: 'Waiting for your review',
    headline: 'A player submitted a VIP transfer',
    greeting: 'Hi Admin,',
    bodyHtml: `<p>Open <strong>Admin Console → VIP</strong> to see the betslip screenshot and approve or reject it.</p>${buildInfoTable(rows)}`,
    ctaLabel: appUrl ? 'Open Admin Console' : undefined,
    ctaUrl: appUrl || undefined,
  });
  await dispatchEmail({
    to: ADMIN_EMAIL,
    category: 'vip_transfer',
    subject: `${siteName} admin: new VIP transfer from ${username}`,
    html,
    text: `New VIP transfer from ${username} (${info.id}). Open Admin Console > VIP to review.`,
    idempotencyKey: `vip-transfer-admin/${info.id}`,
  });
}

export async function sendPromotionEmailBroadcast(params: {
  badge: string;
  subject: string;
  headline: string;
  message: string;
  promoCode?: string;
  ctaLabel?: string;
  audience?: 'all' | 'deposited' | 'no_deposit';
}): Promise<{
  totalMatched: number;
  sent: number;
  queuedNoProvider: number;
  failed: number;
  skippedOptOut: number;
}> {
  const { settings, siteName, appUrl } = getSiteMeta();
  const audience = params.audience || 'all';
  const allUsers = Object.values(store.users).filter((u) => {
    if (u.suspended) return false;
    if (!EMAIL_ADDR_RE.test(u.email || '')) return false;
    if (audience === 'deposited') return u.hasDeposited || (u.totalDepositedUsd || 0) > 0;
    if (audience === 'no_deposit') return !u.hasDeposited && (u.totalDepositedUsd || 0) <= 0;
    return true;
  });

  if (settings.emailPromotionsEnabled === false) {
    return {
      totalMatched: allUsers.length,
      sent: 0,
      queuedNoProvider: 0,
      failed: 0,
      skippedOptOut: allUsers.length,
    };
  }

  let sent = 0;
  let queuedNoProvider = 0;
  let failed = 0;
  let skippedOptOut = 0;

  for (const user of allUsers) {
    if (user.emailPromosEnabled === false) {
      skippedOptOut += 1;
      continue;
    }

    const codeBlock = params.promoCode
      ? `<div style="margin:16px 0;padding:12px 16px;border-radius:10px;background:#070914;border:1px dashed #F59E0B;text-align:center;">
          <div style="font-size:11px;color:#94A3B8;text-transform:uppercase;letter-spacing:0.6px;">Promo Cash Code</div>
          <div style="margin-top:4px;font-size:18px;font-weight:800;font-family:ui-monospace,Menlo,monospace;color:#FBBF24;letter-spacing:1.5px;">
            ${escapeHtml(params.promoCode)}
          </div>
        </div>`
      : '';

    const safeMessageHtml = escapeHtml(params.message).replace(/\n/g, '<br/>');
    const html = buildEmailLayout({
      badge: params.badge || 'Promotion',
      accentHex: '#10B981',
      headline: params.headline,
      greeting: `Hi ${user.username},`,
      bodyHtml: `<p>${safeMessageHtml}</p>${codeBlock}`,
      ctaLabel: params.ctaLabel || (appUrl ? `Claim on ${siteName}` : undefined),
      ctaUrl: appUrl || undefined,
      footerNote: `You are receiving this promotional update from ${siteName}. You can manage promo email preferences anytime in Profile Settings. Support: `,
    });

    const text = `Hi ${user.username},\n\n${params.headline}\n\n${params.message}${params.promoCode ? `\n\nPromo Code: ${params.promoCode}` : ''}${appUrl ? `\n\nVisit: ${appUrl}` : ''}`;

    const res = await dispatchEmail({
      userId: user.id,
      to: user.email,
      category: 'promotion',
      subject: params.subject,
      html,
      text,
    });

    if (res.status === 'sent') sent += 1;
    else if (res.status === 'queued_no_provider') queuedNoProvider += 1;
    else failed += 1;
  }

  return {
    totalMatched: allUsers.length,
    sent,
    queuedNoProvider,
    failed,
    skippedOptOut,
  };
}

export async function sendBannerPromoEmail(banner: PromoBannerConfig): Promise<void> {
  const { settings, siteName } = getSiteMeta();
  if (settings.emailPromotionsEnabled === false || settings.emailAutoPromoOnBanner === false) {
    return;
  }
  await sendPromotionEmailBroadcast({
    badge: banner.badge || 'PROMOTION',
    subject: `${siteName} Promo: ${banner.title}`,
    headline: banner.title,
    message: banner.subtitle || `New promotion now live on ${siteName}: ${banner.title}!`,
    ctaLabel: banner.ctaText || 'Claim Now',
    audience: 'all',
  });
}

export async function sendTestEmail(recipientEmail: string): Promise<{
  status: EmailLogStatus;
  provider: 'smtp' | 'resend' | 'none';
  emailId?: string;
  error?: string;
}> {
  const { siteName, appUrl } = getSiteMeta();
  const providerInfo = getEmailProviderStatus();
  const html = buildEmailLayout({
    badge: 'Email Test',
    accentHex: '#38BDF8',
    headline: `${siteName} Email Delivery Test`,
    greeting: 'Hello Admin,',
    bodyHtml: `<p>Your automated email system is wired and working via <strong>${escapeHtml(providerInfo.provider.toUpperCase())}</strong>.</p>`,
    ctaLabel: appUrl ? `Open ${siteName}` : undefined,
    ctaUrl: appUrl || undefined,
  });

  const res = await dispatchEmail({
    to: recipientEmail,
    category: 'test',
    subject: `${siteName}: Automated Email System Test`,
    html,
    text: `Your ${siteName} automated email system is active (${providerInfo.provider}).`,
  });

  return {
    status: res.status,
    provider: providerInfo.provider,
    emailId: res.emailId,
    error: res.error,
  };
}

/** "Forgot password" email: a 30 minute reset link, or a Google sign-in hint for Google accounts. */
export async function sendPasswordResetEmail(
  user: UserRecord,
  resetUrl: string | null,
  ttlMinutes = 30
): Promise<void> {
  const { siteName, appUrl, telegramUrl } = getSiteMeta();
  const isLink = Boolean(resetUrl);
  const html = buildEmailLayout({
    badge: 'Account Security',
    accentHex: '#F6C445',
    status: 'info',
    heroLabel: isLink ? 'Password reset' : 'Sign in with Google',
    heroAmount: isLink ? `Link valid for ${ttlMinutes} minutes` : 'No password needed',
    heroSub: isLink ? 'Use it once, then choose a new password' : 'Your account signs in with Google',
    headline: isLink ? 'Reset your password' : 'How to get back into your account',
    greeting: `Hi ${user.username},`,
    bodyHtml: isLink
      ? `<p>We got a request to reset the password for your ${escapeHtml(siteName)} account. Tap the button below to choose a new password. The link works once and expires in <strong>${ttlMinutes} minutes</strong>.</p>
         <p>If you did not ask for this, you can ignore this email. Your password stays the same and nobody can change it without this link. Never share this email with anyone, and ${escapeHtml(siteName)} staff will never ask you for your password.</p>`
      : `<p>Someone asked to reset the password for this ${escapeHtml(siteName)} account, but it was created with <strong>Google sign-in</strong>, so it has no password. Open the site and press <strong>Continue with Google</strong>, using this same Google account.</p>
         <p>If you did not ask for this, you can ignore this email.</p>`,
    ctaLabel: isLink ? 'Choose a new password' : appUrl ? `Open ${siteName}` : undefined,
    ctaUrl: isLink ? resetUrl! : appUrl || undefined,
  });
  const text = isLink
    ? `Hi ${user.username},\n\nReset your ${siteName} password (valid ${ttlMinutes} minutes, one use):\n${resetUrl}\n\nIf you did not ask for this, ignore this email.\nNeed help? ${telegramUrl}`
    : `Hi ${user.username},\n\nThis ${siteName} account signs in with Google. Use "Continue with Google" on the sign-in screen.\nIf you did not ask for this, ignore this email.`;

  await dispatchEmail({
    userId: user.id,
    to: user.email,
    category: 'password_reset',
    subject: isLink ? `${siteName}: reset your password` : `${siteName}: sign in with Google`,
    html,
    text,
    idempotencyKey: `password-reset/${user.id}/${Date.now()}`,
  });
}

/** Site name, support links and APP_URL, for emails built outside this file. */
export function getEmailSiteMeta() {
  return getSiteMeta();
}

export function getPasswordResetAppUrl(): string {
  return getSafeAppUrl();
}
