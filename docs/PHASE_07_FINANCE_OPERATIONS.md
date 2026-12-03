# Phase 07 — Finance operations

Date: 2026-12-03. Continues from local checkpoint `c8e9167`. This phase adds finance operations on the existing modular monolith. It does not start payroll, commissions, month-end closing, an ERP connector, WhatsApp, or an external AI service.

## What is in the product

Navigation under Finance:

| Route | What it shows |
| --- | --- |
| `/finance` | Counts of invoices, open exceptions, expected invoices, open reconciliation, approved invoices, and chocolate lines |
| `/finance/invoices` | The shared sales invoice ledger, with Flowers and Events as department filters |
| `/finance/chocolate` | Chocolate product lines. Quantity and net sales are stored and are not multiplied into invoice revenue |
| `/finance/exceptions` | One row per open rule. Several can exist on one invoice |
| `/finance/missing-invoices` | Expected invoices that were imported. A missing row is not invented from an absent invoice |
| `/finance/reconciliation` | Match, missing, ambiguous, amount mismatch, and resolved cases |
| `/finance/signoff` | Explicit review and approval. A ready calculation does not approve the row |
| `/finance/reports` | Event-dated exception and approval counts, plus the current calculation snapshot labeled as not a trend |

Data exchange templates exist for sales invoices, chocolate lines, and expected invoices. Imports above 250 rows are queued. The write stays one database transaction.

## Calculation inventory

Published and unchanged:

| Key | Output | Expression |
| --- | --- | --- |
| EQ-FIN-DUP-001 | duplicate_count | count of the invoice number inside the department |
| EQ-FIN-GP-001 | calculated_gp | amount minus material and packaging, actual delivery expense, and other direct expenses. Any blank input leaves the result blank |
| EQ-FIN-STATUS-001 | exception_status | duplicate, then missing lead, then incomplete costs, then negative gross profit, then ready |

The isolated gross profit assertion remains `5783.0920`.

Unpublished:

| Key | Why |
| --- | --- |
| Chocolate line total | The sheet formula multiplies quantity by net sales. It is evidence of unit semantics and is not published |
| Chocolate boxes and trays | The live formula is mostly an unavailable spreadsheet function. Decision D19 |
| Signoff action text and day-25 payroll cycle | Decisions D10 and D13 |
| Missing-invoice auto approval | Decision D15. A match count of one is not approval |

## Approval

Explicit approval is refused when the invoice number or lead id is blank, any gross-profit input is null, calculated gross profit is null, or the department duplicate count is greater than 1. Negative gross profit requires a note. The approval row stores the reviewer, the record version, the equation versions, the input snapshot, the result snapshot, and the time. A later change to amount or to a direct cost inserts a superseded row and returns the invoice to awaiting finance review. The earlier snapshot is not rewritten.

`period_assignment` stays `pending_approval`. Order date, invoice date, execution date, and financial completion date are separate columns. None of them assigns a payroll or month-end period.

## Worker

The existing worker claims with `FOR UPDATE SKIP LOCKED`, renews a 60 second lease every 15 seconds, and commits only when the fence token still matches. A second worker can take the job only after the heartbeat stops. The first worker’s finish is rejected. Retries stop at `max_attempts`. Phase 07 tests cover a lease that is intentionally moved into the past, a renewed lease that blocks a second claim, and a stale fence that cannot finish the job.

## Confidentiality

Sales, support, manager, marketing, and employee do not receive invoice, cost, or gross-profit grants. Export routes require `finance.invoices:export`. Cost and gross-profit columns are removed from the grid and from CSV, Excel, and data-exchange exports when the session lacks `finance.costs:read` or `finance.gross_profit:read`. Invoice detail and its audit payload are redacted the same way. The event stream hides finance entities from sessions without the matching grant. Platform administration does not receive tenant finance grants.

## Regression

Vitest, one complete run after the Phase 07 changes: 14 files, 80 tests, 117.01 seconds. The previous baseline was 73 tests. The published gross profit assertion `5783.0920` is unchanged. Playwright on the production build: 16 passed in 1.6 minutes. The HTTP levels and the mixed recalculation are in `CONCURRENCY_AND_LOAD_TEST_REPORT.md`. Fifteen users had a p95 of 817.3 ms, so this phase does not claim the 500 ms page target.

## Review database

Database `plu` was migrated to Phase 07. After the finance pages were opened, the counts were still invoices 0, customers 0, leads 0, finance exceptions 0, finance approvals 0, chocolate lines 0, users 8. No synthetic business rows were inserted there. Load and browser fixtures use `plu_test`, `plu_e2e`, and `plu_load`. Clean screenshots of that empty overview, ledger, exceptions, and signoff are `docs/screenshots/phase07-review-finance.png`, `phase07-review-invoices.png`, `phase07-review-exceptions.png`, and `phase07-review-signoff.png`. Arabic RTL was checked on exceptions and signoff. Those files are separate from the Playwright screenshots of the fixture database.

## Still open

- D10 through D20, except that the chocolate page now exists without publishing G or H.
- Suppression was not implemented. No source rule was recovered.
- The worker is still one pass, not a long-running daemon.
- The web process still does not hold a `LISTEN` connection. The event stream polls every 15 seconds.
- Login rate limiting is still process-local. Pool-wait time is not recorded by the application.
- Attachment bytes are still not stored.
- Payroll, commission, and month-end closing are not implemented.
- This phase does not claim production acceptance while those decisions and the unmeasured soak remain open.
