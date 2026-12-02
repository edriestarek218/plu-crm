# Cross-workbook integration

The two workbooks are not yet one calculated chain. Only the Flowers and Events invoice ledger is implemented. Downstream pages must not pretend that invoice gross profit is payroll or month-end.

## Target flow, and what is actually true

1. Invoice import. Implemented for Flowers and Events. Chocolate lines are a separate source and are not imported.
2. Invoice validation. Implemented for types, required invoice number, in-file duplicates, and existing-row counts.
3. Finance reconciliation. Missing Invoice Control. Not implemented. Its match count is an external import.
4. Finance verification. Finance Signoff. Not implemented. Columns A:I are an external exceptions import. Local formulas still depend on that import and on Flowers Central / Events Central.
5. Verified financial results. Not available from these files alone. Month-end revenue, target, and commissionable GP arrive through Month-End Control.
6. Approved incentives and owner payroll. Not implemented. Variable pay and lock flags are `INDEX`/`ROW()-1` copies of Payroll Transfer. The live payable formula and the acceptance tests disagree.

## External spreadsheet

Id `1VSU3Iz28EFcIzaTPBRuSmIKFReWHaFoRn4Q_MSvPKw8`. It is not in `data/`.

| External tab | Used by |
|---|---|
| Finance Exceptions | Finance Signoff A:I |
| Import - Flowers Central | Signoff date fallback by lead id |
| Import - Events Central | Signoff date fallback by lead id |
| Finance Order GP Ledger | Missing Invoice Control source columns |
| Manager Approval — LIVE | Missing Invoice Control manager-approval column |
| Payroll Transfer | Import — Payroll Source |
| Month-End Control | Import — Month-End Source |

Cached `IFERROR(__xludf.DUMMYFUNCTION(...), cached)` values are the last Google result. They were not treated as proof.

There is no Excel external-link part and no defined name in either workbook. The dependency is the Google formula text.

## What can be imported later without inventing a formula

When a source formula is external, a later page may store the exported value only if the row records the source spreadsheet, tab, import batch, and a verification status of imported-not-recalculated. That store does not exist yet. This pass did not load those caches into PostgreSQL.

## Links that are safe to design

- Chocolate line invoice number to Flowers invoice number. Every chocolate invoice in the prior parity check was also on Flowers. This pass did not recount that. The link is not built.
- Orders stack to Flowers plus Events. It is a view of columns that already exist.
- Signoff invoice number to the invoice ledger, after the external exception list is available. The lead-id date fallback must stay blocked.
- Payroll employee-month to a real key, after the business replaces `ROW()-1`. Do not join payroll to invoices by row number.

## Closed periods

No period-lock table exists. The workbook has month-locked flags, and those flags come from the external payroll sheet. The application does not lock a month and does not recalculate a closed period, because no period is stored.
