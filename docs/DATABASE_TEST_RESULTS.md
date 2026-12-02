# Database test results

Date: 2026-12-02.

## Commands

```text
npx drizzle-kit migrate
npx vitest run
npx next build
npx playwright test
npx tsx src/scripts/recalculate.ts
docker exec plu-postgres pg_dump -U plu -d plu_test --format=custom -f /tmp/plu_test.dump
docker exec plu-postgres pg_restore -U plu -d plu_test_restore /tmp/plu_test.dump
```

`recalculate.ts` used `DATABASE_URL` for database `plu`. Vitest used database `plu_test` through `src/test/env.ts`.

## Results

| Check | Result |
|---|---|
| Vitest | 18 passed, 3 files. Formula engine 9, column presentation 1, foundation integration 8 |
| Next.js production build | Passed |
| Playwright | 6 passed. Finance save and reload, duplicate filter, events search, sales denial and export 403, owner formula tests, rejected import |
| Live `plu` invoice count after migration | 7 |
| Live current calculations with `input_snapshot` | 21 of 21 |
| `plu_test_restore` after dump and restore | 7 invoices, 3 formulas |

## Foundation cases covered on PostgreSQL

1. Re-import keeps manual delivery when the new cell is blank.
2. Re-import keeps other direct expenses when the new cell is blank.
3. Sales `updateManualCosts` returns Forbidden and leaves the row unchanged.
4. Sales `stageImport` returns Forbidden.
5. Sales `listInvoices` throws.
6. Sales export stays 403 in the browser test. The list function used by the export also throws for Sales.
7. A gross-profit draft leaves the stored result and the published version id unchanged after recalculation.
8. Publish of that draft is refused because the stored test expects 550. A syntax error and a cycle are refused.
9. Finance cannot update, create, or publish configuration. Owner can add a field and rename a label without changing the key.
10. A second import of one invoice updates the row and does not insert another.
11. Two Flowers rows with the same new invoice number are both stored and both labeled `DUPLICATE INVOICE`.
12. The same invoice in Flowers and Events has duplicate count 1 in each department and appears in the cross-department review list.
13. A blank actual delivery stores null gross profit, not zero. Amount `7676.8` is stored as `7676.8000`.
14. A second database connection reads the committed `#INV-RE` rows.
15. The original 9 formula engine tests still pass.

Also covered: foreign key rejection, unique email rejection, transaction rollback of an inserted user, archive and type change refused for `amount`, integer type change refused for a fractional subtotal, and invalid import commit writes no invoice.

## Not claimed

Payroll, chocolate, signoff, and missing-invoice calculations were not executed. Their tables do not exist. Backup and restore was proven on `plu_test`, not by restoring over `plu`.
