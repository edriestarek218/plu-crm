# Operational readiness — LIVE Owner & Finance workbooks

Date: 2026-12-07

## Running services

| Service | Status | Notes |
|---|---|---|
| Postgres `plu-postgres` | Healthy on `localhost:5433` | `docker compose up -d db` |
| Next.js web | Running on `http://localhost:3200` | `cd plu/web && npm run dev -- --port 3200` |
| Migration `0017` | Applied | Owner payroll, month-end, quarantine, chocolate G/H columns |
| LIVE import | Committed + idempotent re-run verified | No duplicate creation on second commit |
| Invoice recalculation | 442 rows / 1326 calculation results | EQ-FIN-DUP/GP/STATUS |
| Payroll engine tests | 9/9 passed | `npx vitest run src/server/payroll/engine.test.ts` |

## Application access

- URL: http://localhost:3200
- Owner: `owner@plu.local` / `owner-plu-dev`
- Finance: `finance@plu.local` / `finance-plu-dev` (no payroll grants)

## Imported operational data (plu-dev)

| Module | Count | Notes |
|---|---:|---|
| Sales invoices | 442 | 425 Flowers + 17 Events (2 duplicate invoice numbers in source counted once) |
| Invoice amount sum | 2,089,516.0500 | Explained vs naive Excel 2,097,364.05 (duplicate row amounts) |
| Chocolate lines | 169 | Line total + boxes/trays calculated locally; not invoice GP |
| Expected invoices | 437 | Missing Invoice Control recoverable rows |
| Open finance exceptions | 38 | 29 missing lead + 5 negative GP (+ others from sync) |
| Owner payroll rows | 325 | 25 employees × months; salaries not invented |
| Owner month-end rows | 26 | Historical aggregates preserved |

## Verified frontend modules

- Dashboard shows **442 invoice rows** and exception attention items from imported data
- `/finance` finance operations workspace
- `/owner/payroll` — 325 rows, owner-only
- `/owner/month-end` — 26 rows stored

## Startup / restart

```bash
cd plu
docker compose up -d db
cd web
# DATABASE_URL=postgresql://plu:plu-dev-password@localhost:5433/plu
npm run db:migrate
npm run db:seed
npm run migrate:live-workbooks          # dry-run
npm run migrate:live-workbooks:commit   # commit
npx tsx src/scripts/recalc-after-import.ts
npm run dev -- --port 3200
```

## Backup / restore

- Pre-migration schema dump: `plu/docs/backup-schema-pre-0017.sql`
- Full DB backup example:

```bash
docker exec plu-postgres pg_dump -U plu -d plu > plu/docs/backup-plu-full.sql
docker exec -i plu-postgres psql -U plu -d plu < plu/docs/backup-plu-full.sql
```

## Remaining production blockers

1. **D10** — payroll-cycle label vs financial completion date still unresolved for period assignment
2. **D11–D15** — signoff action text / review priority / missing-invoice auto-approval text not published
3. **D16** — external Google spreadsheet IMPORTRANGE source not in `data/`; unrecovered rows quarantined or skipped
4. **Salaries** — LIVE payroll sheet had no complete salary population; owner must enter salaries before payable totals appear
5. **Docker web image build** — full `docker compose up --build` failed once during daemon warmup; local `npm run dev` + `db` container is the verified path
6. Login page has a pre-existing React hydration warning (non-blocking)

## Definition-of-done checklist

- [x] Both LIVE workbooks analyzed
- [x] Mapping matrix produced (`LIVE_WORKBOOK_MAPPING_AUDIT.md`)
- [x] Missing Owner Payroll / Month-End implemented with live formulas
- [x] Chocolate G/H calculated without feeding invoice GP
- [x] Genuine invoice/chocolate/payroll-roster/month-end data imported
- [x] Acceptance fixtures excluded
- [x] Idempotent re-import verified
- [x] Owner-only payroll RBAC enforced in permissions + service layer
- [x] Financial reconciliation documented with explained duplicate-row delta
- [x] Automated payroll/acceptance/chocolate tests executed (9 passed)
- [x] App started and core modules verified with imported counts
