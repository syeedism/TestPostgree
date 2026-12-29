/**
 * Personal offer emails: rules only, no storage or sending, so they can be tested on their own.
 *
 * - Templates: saved offers the admin can reuse (subject, headline, message, optional code and button).
 * - Placeholders: {username}, {site} and {code} are filled in for each player.
 * - Who gets skipped: no valid email, suspended, unsubscribed from promotions, promotions switched off
 *   site-wide, or on a break / self-exclusion they set under self-service limits.
 * - Unsubscribe: a signed token per player, so the link in a promo email turns promo mail off for that
 *   player only, without signing in.
 */
import crypto from 'node:crypto';

export interface EmailTemplate {
  id: string;
  name: string;
  badge: string;
  subject: string;
  headline: string;
  message: string;
  promoCode?: string;
  ctaLabel?: string;
  createdAt: number;
  updatedAt: number;
}

export type EmailDraft = Pick<EmailTemplate, 'badge' | 'subject' | 'headline' | 'message' | 'promoCode' | 'ctaLabel'>;

export const LIMITS = {
  name: 60,
  badge: 40,
  subject: 140,
  headline: 140,
  message: 3000,
  promoCode: 32,
  ctaLabel: 40,
  /** Players per send. */
  recipients: 50,
  templates: 60,
} as const;

const clean = (v: unknown, max: number) => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);

/** Reads a draft from a request body. Throws an admin-facing message when a required field is missing. */
export function parseDraft(raw: unknown): EmailDraft {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const draft: EmailDraft = {
    badge: clean(o['badge'], LIMITS.badge) || 'PERSONAL OFFER',
    subject: clean(o['subject'], LIMITS.subject),
    headline: clean(o['headline'], LIMITS.headline),
    message: clean(o['message'], LIMITS.message),
    promoCode: clean(o['promoCode'], LIMITS.promoCode).toUpperCase() || undefined,
    ctaLabel: clean(o['ctaLabel'], LIMITS.ctaLabel) || undefined,
  };
  if (!draft.subject) throw new Error('Add a subject line.');
  if (!draft.headline) throw new Error('Add a headline.');
  if (!draft.message) throw new Error('Add a message.');
  return draft;
}

/** Reads a template (draft plus a name). Keeps id and createdAt from `existing` when updating. */
export function parseTemplate(raw: unknown, existing: EmailTemplate | undefined, now = Date.now()): EmailTemplate {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const name = clean(o['name'], LIMITS.name);
  if (!name) throw new Error('Give the template a name.');
  const draft = parseDraft(o);
  return {
    id: existing?.id || newTemplateId(),
    name,
    ...draft,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
}

export function newTemplateId(): string {
  return `etpl_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

export { fillPlaceholders, type PlaceholderValues } from './personalEmailRender.ts';

export type SkipReason = 'no_email' | 'suspended' | 'unsubscribed' | 'promotions_off' | 'self_exclusion' | 'break';

export const SKIP_LABEL: Record<SkipReason, string> = {
  no_email: 'No valid email address',
  suspended: 'Account is suspended',
  unsubscribed: 'Unsubscribed from promo emails',
  promotions_off: 'Promo emails are switched off site-wide',
  self_exclusion: 'On self-exclusion',
  break: 'Taking a break',
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

export interface RecipientFacts {
  email?: string;
  suspended?: boolean;
  emailPromosEnabled?: boolean;
  /** From self-service limits: an active self-exclusion or break, if any. */
  pause: 'self_exclusion' | 'break' | null;
}

/** Why this player must not get a promo email now, or null when they can. Self-exclusion wins over the rest. */
export function skipReason(p: RecipientFacts, promotionsOffSiteWide: boolean): SkipReason | null {
  if (p.pause === 'self_exclusion') return 'self_exclusion';
  if (p.pause === 'break') return 'break';
  if (!EMAIL_RE.test(String(p.email || '').trim())) return 'no_email';
  if (p.suspended) return 'suspended';
  if (p.emailPromosEnabled === false) return 'unsubscribed';
  if (promotionsOffSiteWide) return 'promotions_off';
  return null;
}

const b64url = (s: string) => Buffer.from(s, 'utf8').toString('base64url');
const sign = (userId: string, secret: string) =>
  crypto.createHmac('sha256', secret).update(`unsubscribe:${userId}`).digest('base64url').slice(0, 22);

/** Token for the unsubscribe link: the player id plus a signature. */
export function makeUnsubscribeToken(userId: string, secret: string): string {
  return `${b64url(userId)}.${sign(userId, secret)}`;
}

/** The player id when the token is genuine, else null. */
export function readUnsubscribeToken(token: unknown, secret: string): string | null {
  const t = String(token || '');
  const dot = t.indexOf('.');
  if (dot <= 0 || t.length > 300) return null;
  let userId: string;
  try {
    userId = Buffer.from(t.slice(0, dot), 'base64url').toString('utf8');
  } catch {
    return null;
  }
  if (!userId) return null;
  const want = Buffer.from(sign(userId, secret));
  const got = Buffer.from(t.slice(dot + 1));
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  return userId;
}

/** Ready-made offers that are saved the first time the template list is empty. The admin can edit or delete them. */
export function starterTemplates(now = Date.now()): EmailTemplate[] {
  const base = { createdAt: now, updatedAt: now };
  return [
    {
      id: newTemplateId(),
      name: 'Welcome back offer',
      badge: 'PERSONAL OFFER',
      subject: '{username}, we saved something for you',
      headline: 'A welcome back gift, just for you',
      message:
        'Hi {username}, we miss seeing you on {site}.\n\nUse the code below in your wallet to claim your personal welcome back bonus. It is made for your account only.',
      promoCode: '',
      ctaLabel: 'Claim my bonus',
      ...base,
    },
    {
      id: newTemplateId(),
      name: 'VIP personal reload',
      badge: 'VIP OFFER',
      subject: 'Your VIP reload is ready, {username}',
      headline: 'A personal reload from the VIP team',
      message:
        'Thank you for playing with us, {username}. As one of our valued players, we have prepared a personal reload for you.\n\nOpen {site} and use your code to collect it.',
      promoCode: '',
      ctaLabel: 'Open my reload',
      ...base,
    },
    {
      id: newTemplateId(),
      name: 'Birthday surprise',
      badge: 'HAPPY BIRTHDAY',
      subject: 'Happy birthday, {username}!',
      headline: 'A birthday surprise from {site}',
      message: 'Happy birthday, {username}! We have a small gift waiting for you. Use the code below to unwrap it.',
      promoCode: '',
      ctaLabel: 'Get my gift',
      ...base,
    },
  ].map((t) => ({ ...t, promoCode: t.promoCode || undefined }));
}
