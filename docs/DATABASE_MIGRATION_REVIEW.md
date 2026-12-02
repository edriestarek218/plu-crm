# Database migration review

## Applied to database `plu`

| Order | File | Hash prefix | Effect |
|---|---|---|---|
| 1 | `drizzle/0000_init.sql` | `b113cf097312` | Created the 17 tables |
| 2 | `drizzle/0001_foundation_provenance.sql` | `3c48b613e9b0` | Added nullable `input_snapshot` on `current_calculations` and `calculation_snapshots`. Added non-unique index `sales_invoices_department_invoice` |

Command:

```text
npx drizzle-kit migrate
```

Database URL was the Docker database `plu` on port 5433. After the migration, `sales_invoices` still had 7 rows.

`0001` is additive. It does not rewrite money columns, drop tables, or add a unique constraint that would reject the two `#INV-SAMPLE-300` rows.

## Isolated test database

`foundation.integration.test.ts` refuses to run unless `DATABASE_URL` ends with `/plu_test`. The Vitest setup file points tests there. `beforeAll` creates `plu_test` if needed, runs the same migrations, and truncates that database only.

Checked after the test run:

```text
docker exec plu-postgres psql -U plu -d plu -c "SELECT count(*) FROM sales_invoices;"
```

Result: 7. The development ledger was not truncated.

## Not migrated

No payroll, chocolate, signoff, period, or custom-value tables. See `DATABASE_AUDIT.md`.

## Rollback

There is no down migration. Rolling back `0001` would be `DROP INDEX` and `DROP COLUMN` for the two snapshot columns. That was not run. The columns are nullable, so old readers that ignore them still see the previous rows.
