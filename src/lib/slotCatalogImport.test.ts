import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeSlotFeed } from './slotCatalogImport';

test('normalizes catalog data, deduplicates slugs, and calculates override drift', () => {
  const rows = normalizeSlotFeed([
    { name: 'Example Slot', provider: 'Provider Name', rtp: '96%', volatility: 'medium-high' },
    { title: 'Duplicate', slug: 'example-slot' },
    { name: '' },
    { name: 'Another', volatility: 'very-high' },
  ], {
    'example-slot': { site_rtp: 94.5, rtp_source: 'provider_sheet', rtp_verified_at: '2025-01-01T00:00:00Z' },
  }, '2025-02-01T00:00:00Z');

  assert.equal(rows.length, 2);
  assert.equal(rows[0].provider_slug, 'provider-name');
  assert.equal(rows[0].volatility, 'medium_high');
  assert.equal(rows[0].upstream_rtp, 96);
  assert.equal(rows[0].rtp_source, 'provider_sheet');
  assert.equal(rows[0].rtp_drift_flag, true);
  assert.equal(rows[1].volatility, 'very_high');
  assert.equal(rows[1].rtp_drift_flag, false);
});
