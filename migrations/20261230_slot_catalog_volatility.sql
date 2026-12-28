BEGIN;

ALTER TABLE public.slot_catalog
  DROP CONSTRAINT IF EXISTS slot_catalog_volatility_check;
ALTER TABLE public.slot_catalog
  ADD CONSTRAINT slot_catalog_volatility_check
  CHECK (volatility IN ('low', 'medium_low', 'medium', 'medium_high', 'high', 'very_high', 'extreme'));

COMMIT;
