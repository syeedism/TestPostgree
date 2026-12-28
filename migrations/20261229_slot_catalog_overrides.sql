CREATE TABLE IF NOT EXISTS public.slot_catalog (
  slug TEXT PRIMARY KEY,
  provider_slug TEXT NOT NULL,
  provider_name TEXT NOT NULL,
  title TEXT NOT NULL,
  grid TEXT,
  release_date DATE,
  hit_frequency NUMERIC(6, 3),
  volatility TEXT CHECK (volatility IN ('low', 'medium', 'high', 'very_high', 'extreme')),
  max_win NUMERIC(14, 2),

  -- RTP provenance (never overwrite site_rtp on re-import unless configured)
  upstream_rtp NUMERIC(5, 2),
  site_rtp NUMERIC(5, 2),
  rtp_source TEXT NOT NULL DEFAULT 'upstream'
    CHECK (rtp_source IN ('upstream', 'provider_sheet', 'lab_cert', 'manual_override')),
  rtp_verified_at TIMESTAMPTZ,
  rtp_drift_flag BOOLEAN NOT NULL DEFAULT FALSE,

  -- Operational metadata
  source_url TEXT,
  upstream_fetched_at TIMESTAMPTZ,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_slot_catalog_provider ON public.slot_catalog (provider_slug);
CREATE INDEX IF NOT EXISTS idx_slot_catalog_drift ON public.slot_catalog (rtp_drift_flag) WHERE rtp_drift_flag = TRUE;

CREATE OR REPLACE VIEW public.slot_catalog_effective AS
SELECT
  slug,
  provider_slug,
  provider_name,
  title,
  grid,
  release_date,
  hit_frequency,
  volatility,
  max_win,
  COALESCE(site_rtp, upstream_rtp) AS effective_rtp,
  CASE
    WHEN site_rtp IS NOT NULL THEN rtp_source
    WHEN upstream_rtp IS NOT NULL THEN 'upstream'
    ELSE 'unverified'
  END AS effective_rtp_source,
  (site_rtp IS NOT NULL AND rtp_verified_at IS NOT NULL) AS is_rtp_verified,
  rtp_drift_flag,
  upstream_rtp,
  site_rtp,
  upstream_fetched_at,
  is_active
FROM public.slot_catalog;
