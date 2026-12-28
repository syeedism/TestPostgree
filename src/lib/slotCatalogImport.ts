export type RtpSource = 'upstream' | 'provider_sheet' | 'lab_cert' | 'manual_override';
export type VolatilityBucket = 'low' | 'medium_low' | 'medium' | 'medium_high' | 'high' | 'very_high' | 'extreme';

export interface UpstreamSlotItem {
  slug?: string;
  id?: string;
  name?: string;
  title?: string;
  provider?: string;
  provider_slug?: string;
  rtp?: number | string | null;
  volatility?: string | null;
  max_win?: number | string | null;
  grid?: string | null;
  release_date?: string | null;
  hit_frequency?: number | string | null;
}

export interface SiteRtpOverride {
  site_rtp: number;
  rtp_source: Exclude<RtpSource, 'upstream'>;
  rtp_verified_at?: string;
}

export interface NormalizedSlotRow {
  slug: string;
  provider_slug: string;
  provider_name: string;
  title: string;
  grid: string | null;
  release_date: string | null;
  hit_frequency: number | null;
  volatility: VolatilityBucket | null;
  max_win: number | null;
  upstream_rtp: number | null;
  site_rtp: number | null;
  rtp_source: RtpSource;
  rtp_verified_at: string | null;
  rtp_drift_flag: boolean;
  source_url: string;
  upstream_fetched_at: string;
  raw_payload: UpstreamSlotItem;
  is_active: boolean;
}

const DRIFT_THRESHOLD = 0.5;

function toSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function toNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val.replace('%', '').trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function normalizeVolatility(val: unknown): VolatilityBucket | null {
  if (typeof val !== 'string') return null;
  const v = val.toLowerCase().trim().replace(/[\s-]+/g, '_');
  if (v === 'low' || v === 'medium_low' || v === 'medium' || v === 'medium_high' || v === 'high' || v === 'very_high' || v === 'extreme') {
    return v;
  }
  return null;
}

export function normalizeSlotFeed(
  items: UpstreamSlotItem[],
  overridesBySlug: Record<string, SiteRtpOverride> = {},
  fetchedAt = new Date().toISOString()
): NormalizedSlotRow[] {
  const seen = new Set<string>();
  const rows: NormalizedSlotRow[] = [];

  for (const item of items) {
    const title = (item.title ?? item.name ?? '').trim();
    const rawSlug = (item.slug ?? item.id ?? title).trim();
    const slug = toSlug(rawSlug);
    if (!slug || !title || seen.has(slug)) continue;
    seen.add(slug);

    const providerName = (item.provider ?? item.provider_slug ?? 'unknown').trim();
    const providerSlug = toSlug(item.provider_slug ?? providerName);
    const upstreamRtp = toNumber(item.rtp);
    const override = overridesBySlug[slug];

    const siteRtp = override ? override.site_rtp : null;
    const driftFlag =
      siteRtp !== null && upstreamRtp !== null
        ? Math.abs(siteRtp - upstreamRtp) > DRIFT_THRESHOLD
        : false;

    rows.push({
      slug,
      provider_slug: providerSlug,
      provider_name: providerName,
      title,
      grid: item.grid ? String(item.grid) : null,
      release_date: item.release_date ? String(item.release_date).slice(0, 10) : null,
      hit_frequency: toNumber(item.hit_frequency),
      volatility: normalizeVolatility(item.volatility),
      max_win: toNumber(item.max_win),
      upstream_rtp: upstreamRtp,
      site_rtp: siteRtp,
      rtp_source: override ? override.rtp_source : 'upstream',
      rtp_verified_at: override?.rtp_verified_at ?? null,
      rtp_drift_flag: driftFlag,
      source_url: `https://slot.report/api/v1/slots/${slug}.json`,
      upstream_fetched_at: fetchedAt,
      raw_payload: item,
      is_active: true,
    });
  }

  return rows;
}
