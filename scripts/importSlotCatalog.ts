import fs from 'node:fs';
import path from 'node:path';
import { Pool, type PoolClient } from 'pg';
import {
  normalizeSlotFeed,
  type NormalizedSlotRow,
  type SiteRtpOverride,
  type UpstreamSlotItem,
} from '../src/lib/slotCatalogImport';

const FEED_URL = process.env.SLOT_FEED_URL ?? 'https://slot.report/api/v1/slots.json';
const OVERRIDES_PATH = process.env.SLOT_RTP_OVERRIDES_FILE ?? 'config/hourdrop-rtp-overrides.json';
const MIN_EXPECTED_COUNT = Number(process.env.SLOT_MIN_COUNT ?? 500);
const PRESERVE_DB_OVERRIDES = process.env.PRESERVE_DB_OVERRIDES !== 'false';

async function upsertBatch(client: PoolClient, rows: NormalizedSlotRow[]) {
  const cols = [
    'slug', 'provider_slug', 'provider_name', 'title', 'grid', 'release_date',
    'hit_frequency', 'volatility', 'max_win', 'upstream_rtp', 'site_rtp',
    'rtp_source', 'rtp_verified_at', 'rtp_drift_flag', 'source_url',
    'upstream_fetched_at', 'raw_payload', 'is_active',
  ];

  const values: unknown[] = [];
  const tuples = rows.map((r, rowIdx) => {
    const base = rowIdx * cols.length;
    values.push(
      r.slug, r.provider_slug, r.provider_name, r.title, r.grid, r.release_date,
      r.hit_frequency, r.volatility, r.max_win, r.upstream_rtp, r.site_rtp,
      r.rtp_source, r.rtp_verified_at, r.rtp_drift_flag, r.source_url,
      r.upstream_fetched_at, JSON.stringify(r.raw_payload), r.is_active
    );
    return `(${cols.map((_, i) => `$${base + i + 1}`).join(', ')})`;
  });

  const siteRtpUpdate = PRESERVE_DB_OVERRIDES
    ? 'COALESCE(slot_catalog.site_rtp, EXCLUDED.site_rtp)'
    : 'EXCLUDED.site_rtp';

  const sql = `
    INSERT INTO slot_catalog (${cols.join(', ')})
    VALUES ${tuples.join(', ')}
    ON CONFLICT (slug) DO UPDATE SET
      provider_slug = EXCLUDED.provider_slug,
      provider_name = EXCLUDED.provider_name,
      title = EXCLUDED.title,
      grid = EXCLUDED.grid,
      release_date = EXCLUDED.release_date,
      hit_frequency = EXCLUDED.hit_frequency,
      volatility = EXCLUDED.volatility,
      max_win = EXCLUDED.max_win,
      upstream_rtp = EXCLUDED.upstream_rtp,
      site_rtp = ${siteRtpUpdate},
      rtp_source = CASE
        WHEN ${PRESERVE_DB_OVERRIDES ? 'slot_catalog.site_rtp IS NOT NULL' : 'FALSE'} THEN slot_catalog.rtp_source
        ELSE EXCLUDED.rtp_source
      END,
      rtp_verified_at = CASE
        WHEN ${PRESERVE_DB_OVERRIDES ? 'slot_catalog.site_rtp IS NOT NULL' : 'FALSE'} THEN slot_catalog.rtp_verified_at
        ELSE EXCLUDED.rtp_verified_at
      END,
      rtp_drift_flag = COALESCE(ABS((${siteRtpUpdate}) - EXCLUDED.upstream_rtp) > 0.5, FALSE),
      source_url = EXCLUDED.source_url,
      upstream_fetched_at = EXCLUDED.upstream_fetched_at,
      raw_payload = EXCLUDED.raw_payload,
      is_active = EXCLUDED.is_active,
      updated_at = NOW()
  `;

  await client.query(sql, values);
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('Missing DATABASE_URL');

  if (!Number.isInteger(MIN_EXPECTED_COUNT) || MIN_EXPECTED_COUNT < 1) {
    throw new Error('SLOT_MIN_COUNT must be a positive integer');
  }
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (process.env.SLOT_API_KEY) headers['X-API-Key'] = process.env.SLOT_API_KEY;
  const res = await fetch(FEED_URL, { headers, redirect: process.env.SLOT_API_KEY ? 'error' : 'follow' });
  if (!res.ok) throw new Error(`Upstream fetch failed: ${res.status} ${res.statusText}`);

  const payload = (await res.json()) as { results?: UpstreamSlotItem[] } | UpstreamSlotItem[];
  const rawList = Array.isArray(payload) ? payload : payload.results ?? [];
  if (rawList.length < MIN_EXPECTED_COUNT) {
    throw new Error(`Aborting ingest: received ${rawList.length} slots (< ${MIN_EXPECTED_COUNT})`);
  }

  let overrides: Record<string, SiteRtpOverride> = {};
  const resolvedOverrides = path.resolve(OVERRIDES_PATH);
  if (fs.existsSync(resolvedOverrides)) {
    overrides = JSON.parse(fs.readFileSync(resolvedOverrides, 'utf8')) as Record<string, SiteRtpOverride>;
  }

  const rows = normalizeSlotFeed(rawList, overrides);
  if (rows.length < MIN_EXPECTED_COUNT) {
    throw new Error(`Aborting ingest: normalized ${rows.length} slots (< ${MIN_EXPECTED_COUNT})`);
  }
  const pool = new Pool({
    connectionString,
    ssl: process.env.PGSSLMODE === 'disable' ? false : true,
  });

  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const chunkSize = 200;
      for (let i = 0; i < rows.length; i += chunkSize) {
        await upsertBatch(client, rows.slice(i, i + chunkSize));
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    console.log(`Imported ${rows.length} slots into Postgres.`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
