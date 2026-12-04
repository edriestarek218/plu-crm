# PLU test-data provenance

Date: 2026-03-20.
Repository: `C:\Users\Abdallah\Downloads\flower\plu`.

## Environments

| Environment | Database | Organization | Purpose |
| --- | --- | --- | --- |
| Local Docker | `plu` on host port `5433` (`docker-compose.yml`) | Seed tenant `plu-dev` | Development and owner review |
| Playwright | `plu_e2e` (configured in `web/playwright.config.ts` / e2e setup) | Synthetic e2e tenant | Browser regression |
| Vitest integration | Uses `DATABASE_URL` from test env (`web/src/test/env.ts`) | Synthetic sessions | Server integration |

## Synthetic invoice references

`#INV-SAMPLE-*` rows are created by [`web/src/server/db/seed.ts`](../web/src/server/db/seed.ts) and reused in finance/equation tests (`phase07.integration.test.ts`, `exchange.integration.test.ts`, `formula/engine.test.ts`). They are not client production invoices. Gross-profit fixture `#INV-SAMPLE-500` asserts **5783.0920** for EQ-FIN-GP-001.

## Guest / review labels

Customer display names and custom field labels containing "Guest", "Phase Guest", or "Review Guest" that appear in screenshots are synthetic demonstration or e2e fixtures unless a client workbook maps the same string. Do not delete rows from a client-review database without confirming the organization and seed provenance first.

## Repeated conversation / ticket samples

Seeded communications and tickets exist for inbox and Phase 05 acceptance. Repeated samples in screenshots may reflect e2e re-runs or seed re-application. Keep e2e data in `plu_e2e`; keep the client review database free of e2e residue.

## Policy

- Preserve legitimate business data.
- Isolate synthetic demonstration and e2e data by database and organization.
- No automatic merge or purge of ambiguous Guest identities.
- Red development indicators must be fixed at the root cause, not hidden.

## WhatsApp / AI activation

Live Meta WhatsApp and Groq remain disabled by default (`WHATSAPP_ENABLED=false`). Acceptance uses deterministic fake adapters.
