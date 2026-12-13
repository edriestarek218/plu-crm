# LIVE workbook migration report

Generated: 2026-12-08T07:26:47.285Z
Mode: dry-run
Organization: plu-dev (c25c2999-2712-45ff-a0c1-f1eee29d3939)
Batch: dry-run

## Record reconciliation

| Source | Eligible Records | Imported | Already Existing | Duplicates | Quarantined | Rejected | Reconciliation Status |
|---|---:|---:|---:|---:|---:|---:|---|
| Ossos Flowers Import — LIVE | 427 | 2 | 425 | 2 | 0 | 0 | OK |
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
| Flowers invoice amount sum | 1273356.0500 | (dry-run) | n/a | Sum of imported amount column G for eligible non-formula rows | Dry run |
| Events invoice amount sum | 824008.0000 | (dry-run) | n/a | Sum of imported amount column G for eligible non-formula rows | Dry run |

## Invoice rows that would be inserted

| Sheet | Row | Department | Invoice | Lead ID | Order date | Amount | Stored copies | Action | Why |
|---|---:|---|---|---|---|---:|---:|---|---|
| Ossos Flowers Import — LIVE | 426 | Flowers | #INV-26-2292 | FL-RAD-00125 | 2026-10-31 | 4588 | 0 | new copy | The invoice number appears 2 times in the workbook and every stored copy already matched another row; stored as a new copy. |
| Ossos Flowers Import — LIVE | 428 | Flowers | #INV-26-2261 | FL-MAI-00063 | 2026-10-31 | 3260 | 0 | new copy | The invoice number appears 2 times in the workbook and every stored copy already matched another row; stored as a new copy. |

## Notes

- Acceptance test sheets were not imported as production data.
- Payroll salaries were not invented; blank salary shells keep status SALARY PAYABLE MISSING.
- Live payroll formulas (EQ-PAY-002/003/004) are authoritative. Acceptance formulas remain test-only (D17).
- Payroll variable/lock fields are keyed by month+department+employee, not Excel row position (D18 fix).
- Chocolate line totals are calculated for the chocolate module only and are not added to invoice GP.
- Finance Signoff Google spill and external IMPORTRANGE tabs remain blocked by D16 where unrecovered.
- Invoice rows match on department + invoice number + source fingerprint (sha256 of the Ossos columns A–J). The sheet row is stored as provenance only.
- Repeated invoice numbers are stored as separate copies; approval stays blocked until Finance resolves them in Duplicate resolution.
