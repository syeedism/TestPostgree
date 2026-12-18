// Promo banner button targets.
//
// A banner button either opens an internal page ('wallet' | 'rain' | 'games') or an external
// http(s) link chosen by an admin. Both are stored in the existing text `cta_target` column, so no
// database change is needed.

export const PROMO_INTERNAL_TARGETS = ['wallet', 'rain', 'games'] as const;
export type PromoInternalTarget = (typeof PROMO_INTERNAL_TARGETS)[number];
export type PromoAnimation = 'slide' | 'flip';

export const MAX_PROMO_URL_LENGTH = 500;

export function isPromoInternalTarget(value: unknown): value is PromoInternalTarget {
  return typeof value === 'string' && (PROMO_INTERNAL_TARGETS as readonly string[]).includes(value);
}

/** Returns a normalised absolute http(s) URL, or null when the input is not a safe web link. */
export function normalizePromoUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_PROMO_URL_LENGTH) return null;
  // Allow "example.com/offer" by assuming https.
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (!url.hostname || !url.hostname.includes('.') && url.hostname !== 'localhost') return null;
    if (url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function isPromoExternalTarget(target: unknown): target is string {
  return typeof target === 'string' && normalizePromoUrl(target) !== null && !isPromoInternalTarget(target);
}

/** Coerces any stored/submitted value into a valid target (falls back to the wallet page). */
export function sanitizePromoTarget(raw: unknown): string {
  if (isPromoInternalTarget(raw)) return raw;
  return normalizePromoUrl(raw) ?? 'wallet';
}

export function sanitizePromoAnimation(raw: unknown, fallback: PromoAnimation = 'slide'): PromoAnimation {
  return raw === 'flip' || raw === 'slide' ? raw : fallback;
}
