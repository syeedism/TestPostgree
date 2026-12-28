<!-- coderabbit-ai-generated:v1 -->

# Slot catalog import

The catalog importer is a manual operation; it does not run during application deployment. The repository already includes `pg`, its TypeScript types, and `tsx`.

1. Obtain access to the [slot.report API](https://slot.report/api/) and configure `SLOT_API_KEY` in the environment for the importer. The API requires access authorization.
2. Review `config/hourdrop-rtp-overrides.json` against the actual provider documentation before use. The bundled Gates of Olympus entry is supplied as an example and its source and verification timestamp have not been independently checked. Remove or correct it if it is not verified.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:72b2060c7000569431553d2fdde52a486c74fa7cb689023c43d59a03c8f315f0 -->

3. Back up and review the target database. For a new catalog, run `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/20261229_slot_catalog_overrides.sql`. Then, for both new and existing catalogs, run `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/20261230_slot_catalog_volatility.sql`. The first migration creates a table and view; it does not upgrade an existing table of the same name.
4. Run `npx tsx scripts/importSlotCatalog.ts` with `DATABASE_URL` and `SLOT_API_KEY` set. Existing database overrides take precedence over file overrides by default. Set `PRESERVE_DB_OVERRIDES=false` to replace them with the file values. The import commits all batches together.

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:b5f17789a1f6d0a0087ca58f1ed697f359578d49627d7e57b46e5290a8525bff -->

`SLOT_FEED_URL`, `SLOT_RTP_OVERRIDES_FILE`, and `SLOT_MIN_COUNT` can be set for a different compatible feed, override file, or minimum normalized row count. The default minimum is 500. API keys are not forwarded through redirects. `PGSSLMODE=disable` disables TLS for a local database; otherwise the connection must present a trusted TLS certificate. Keep database credentials and API keys outside the repository.

<!-- /coderabbit-ai-generated:v1 -->

The importer stores the catalog but does not connect it to the application UI. Slot data remains subject to the provider's access and attribution terms.
