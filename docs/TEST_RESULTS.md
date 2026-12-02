# Test results

Date: 2026-12-02.

The current application results are in `DATABASE_TEST_RESULTS.md`. Summary: Vitest 18 passed, Playwright 6 passed, production build passed. The section below is the earlier workbook parity audit. It was not row-counted again on this pass. The anchor formulas were re-read from the files.

## Application

Environment: Next.js 16.4.6, Vitest 3.2.7, Playwright Chromium, Docker Postgres 16 on port 5433. Fixtures are the seven synthetic invoices. The live workbook was not loaded into the application.

| Check | Result |
|---|---|
| Formula engine unit tests (`src/server/formula/engine.test.ts`) | 9 passed |
| Finance reads exact GP 5783.092, saves other direct expenses 15, reload shows GP 535 | Passed |
| Status filter `DUPLICATE INVOICE` returns both `#INV-SAMPLE-300` rows and hides the other invoices | Passed |
| Events search for `#INV-SAMPLE-100` shows `EV-SAMPLE-01` and hides the Flowers lead | Passed |
| Sales session sees the closed workspace and export returns 403 | Passed |
| Owner runs the published equation tests and sees Passed | Passed |
| Import of amount `not-a-number` previews the error and commit saves nothing | Passed |
| Production build | Passed |
| Screenshots | `docs/screenshots/` |

A fresh `next start` still read the saved gross profit, so the figures survive an application restart. The browser test also reloads the page after saving the manual cost.

## Workbook parity

Environment: Python 3.13 and openpyxl 3.1.5, read-only, against the two live workbooks.

## Passed

| Check | Result |
|---|---|
| Flowers duplicate count versus `COUNTIF` on invoice number | 426/426 cached rows |
| Events duplicate count | 16/16 cached rows |
| Flowers and Events GP versus `G - H - N - O`, blank if any input is blank | All cached rows. 41 Flowers rows match only after rejecting binary float residue |
| Flowers and Events status versus the nested priority | All cached rows |
| Flowers distribution | READY 390, MISSING LEAD ID 28, DUPLICATE INVOICE 4, NEGATIVE GP — REVIEW 5, across 427 invoices |
| Events distribution | READY 17, 17 invoices |
| Cross-department invoice overlap | 0 |
| Chocolate line total versus quantity × net sales | 168/168, of which 4 display float residue in Excel |
| Chocolate boxes and trays versus the `box\|tray` rule | 168/168. 27 matches, 142 zeros |
| Chocolate invoices missing from Flowers | 0 of 69 |
| Orders-stack cached status versus Flowers + Events | 444/444 |
| Payroll-cycle label versus day > 25 | 50/50 cached labels |
| Missing-invoice status versus cached match count | 440/440 |
| Signoff notes and reviewed flags | 0 filled, which matches “no approval has been entered” |

Anchor cells that contain the live formula rather than a cached spill were not double-counted as value mismatches.

## Failed or not runnable

| Check | Result |
|---|---|
| Recalculate Finance Exceptions, review priority, or Ossos revenue | Not runnable. Formula is not in the file |
| Recalculate GP ledger match counts | Not runnable. External import |
| Recalculate payroll variable pay and month-end commission | Not runnable. External import, and the local payroll formula conflicts with the acceptance tests |
| Signoff column K date validation versus the notes header | Failed as a workbook consistency check. The rule and the header disagree |
| Missing-invoice counter `F3` versus status formula | Failed as a workbook consistency check. The counter looks for a status that is never produced |
| Browser screenshots | Taken from the running application. See `docs/screenshots/` |

## Still open for this page

These checks are not in the automated suite yet:

- A second import that changes an imported amount and leaves a filled manual delivery cost unchanged.
- A sales session calling the cost-save and import actions directly, beyond the page redirect and the export 403.
- A browser check that saving an equation draft leaves the published gross profit unchanged until publish.

Payroll acceptance scenarios stay on the payroll milestone. They are not fixtures for this page.
