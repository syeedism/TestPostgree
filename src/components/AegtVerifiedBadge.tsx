// AEGT Verified badge, from the embed code on HourDrop's AEGT Verify certificate page.
// The image and the link are served by aegtcheck.site, so the badge always shows the live status.
const AEGT_CERTIFICATE_ID = 'AEGT-2026-B574-E605';
const AEGT_VERIFY_URL = `https://aegtcheck.site/verify?id=${AEGT_CERTIFICATE_ID}`;
const AEGT_BADGE_URL = `https://aegtcheck.site/badge/${AEGT_CERTIFICATE_ID}`;

type AegtVerifiedBadgeProps = {
  /** "full" is the 260x84 badge from the embed code; "compact" fits the 64px header (smaller on phones). */
  size?: 'full' | 'compact' | 'small';
  className?: string;
};

export function AegtVerifiedBadge({ size = 'full', className = '' }: AegtVerifiedBadgeProps) {
  const imgClass =
    size === 'compact'
      ? 'block h-8 w-auto sm:h-10'
      : size === 'small'
        ? 'block h-[46px] w-auto max-w-full'
        : 'block h-auto w-[260px] max-w-full';
  return (
    <a
      href={AEGT_VERIFY_URL}
      target="_blank"
      rel="noopener"
      title={`AEGT Verified: check certificate ${AEGT_CERTIFICATE_ID}`}
      className={`inline-flex shrink-0 rounded-xl transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wallet-accent)] ${className}`}
      data-testid={size === 'compact' ? 'aegt-badge-header' : size === 'small' ? 'aegt-badge-sidebar' : 'aegt-badge-footer'}
    >
      <img
        src={AEGT_BADGE_URL}
        alt={`AEGT Verified ${AEGT_CERTIFICATE_ID}`}
        width={260}
        height={84}
        loading={size === 'full' ? 'lazy' : 'eager'}
        decoding="async"
        className={imgClass}
      />
    </a>
  );
}
