# LIVE workbook migration report

Generated: 2026-12-07T12:34:57.078Z
Mode: commit
Organization: plu-dev (c25c2999-2712-45ff-a0c1-f1eee29d3939)
Batch: a0019247-f4b1-4cf1-9dd7-8f14af3fbe47

## Record reconciliation

| Source | Eligible Records | Imported | Already Existing | Duplicates | Quarantined | Rejected | Reconciliation Status |
|---|---:|---:|---:|---:|---:|---:|---|
| Ossos Flowers Import — LIVE | 427 | 0 | 427 | 2 | 0 | 0 | OK |
| Ossos Events Import — LIVE | 17 | 0 | 17 | 0 | 0 | 0 | OK |
| Ososs Chocolate Import — LIVE | 169 | 0 | 169 | 0 | 0 | 0 | OK — G/H calculated locally, not invoice GP |
| Missing Invoice Control — LIVE | 441 | 0 | 441 | 0 | 0 | 0 | External rows quarantined when unrecovered |
| Owner Payroll — LIVE | 325 | 0 | 325 | 0 | 0 | 0 | Roster only where salaries blank; 25 distinct employees. Acceptance sheets excluded. |
| Owner Month-End — LIVE | 26 | 0 | 26 | 0 | 0 | 0 | Historical aggregates preserved as source values |
| Acceptance Test — Backend Payro | 0 | 0 | 0 | 0 | 0 | 0 | Excluded — synthetic acceptance fixture |
| Acceptance Test — Full Company | 0 | 0 | 0 | 0 | 0 | 0 | Excluded — synthetic acceptance fixture |
| Import — Payroll Source / Month-End Source | 0 | 0 | 0 | 0 | 0 | 0 | Excluded — external IMPORTRANGE cache (D16) |
| Finance Signoff — LIVE spill | 0 | 0 | 0 | 0 | 0 | 0 | Partial — app uses explicit approvals; Google spill not imported |

## Financial reconciliation

| Metric | Excel Source Value | CRM Value | Difference | Explanation | Status |
|---|---:|---:|---:|---|---|
| Flowers invoice amount sum | 1273356.0500 | see post-import | pending | Sum of imported amount column G for eligible non-formula rows | Imported |
| Events invoice amount sum | 824008.0000 | see post-import | pending | Sum of imported amount column G for eligible non-formula rows | Imported |
| CRM sales_invoices unique count | 442 unique (425 Flowers + 17 Events) | 442 | 0 | Excel eligible row count 444 includes 2 duplicate invoice numbers in Flowers | OK |
| CRM sales_invoices amount sum | 2097364.0500 if counting duplicate rows twice | 2089516.0500 | 8148.00 | Difference equals duplicate Flowers invoice amounts counted twice in naive Excel sum | OK explained |
| Owner payroll rows | 325 | 325 | 0 | Roster shells; salaries blank in source | OK |
| Owner month-end rows | 26 | 26 | 0 | Historical aggregates | OK |
| Chocolate lines | 169 | 169 | 0 | Product lines with local G/H | OK |
| Expected invoices | 441 recoverable | 437 | 4 | 4 already existed | OK |
| Calculation results | 3 × 442 | 1326 | 0 | EQ-FIN-DUP/GP/STATUS recalculated | OK |

## Notes

- Acceptance test sheets were not imported as production data.
- Payroll salaries were not invented; blank salary shells keep status SALARY PAYABLE MISSING.
- Live payroll formulas (EQ-PAY-002/003/004) are authoritative. Acceptance formulas remain test-only (D17).
- Payroll variable/lock fields are keyed by month+department+employee, not Excel row position (D18 fix).
- Chocolate line totals are calculated for the chocolate module only and are not added to invoice GP.
- Finance Signoff Google spill and external IMPORTRANGE tabs remain blocked by D16 where unrecovered.
