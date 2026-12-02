# Open questions

The decision table and the recommended answers are in `OPEN_BUSINESS_DECISIONS.md`. This file is the short list to answer at the approval gate.

## Answer before the invoice page is built

1. Approve Flowers and Events as one dataset with a department field? (D1)
2. Keep both copies of a duplicate invoice and flag them? (D2)
3. On re-import, update source columns and preserve manual delivery and other direct costs? (D3)
4. Store money as `numeric(18, 4)` with no formula rounding? (D4)
5. Keep blank as null and zero as zero? (D5)
6. Hold chocolate for the next page? (D6)
7. Limit this page to Owner and Finance? (D7)
8. Leave the observed amount and delivery equalities as checks, not as new formulas? (D8, D9)

## Explicitly not being asked yet

Payroll approval, month lock, commission, the signoff date rule, missing-invoice status names, and the external Google workbook stay deferred. Building those now would require inventing or choosing between conflicting source rules.
