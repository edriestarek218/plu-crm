# Phase 02C — Equation Studio

Date: 2026-12-02. Phase 02D acceptance is recorded in `PHASE_02D_ACCEPTANCE.md`.

Equation Studio is the owner workspace for dataset equations. A draft never changes a stored result. Publication requires a passing test and an explicit approval, then recalculates open records. The three published invoice equations were not edited.

## Configuration foundation

Datasets, stable field keys, typed `field_values`, and field permissions are not tied to `sales_invoices`. A calculated value is stored on `field_values.record_id`. The invoice page is still the only operational page. An isolated dataset, `studio_probe`, was used in tests to publish a calculation against a record that is not an invoice.

Ledger results `duplicate_count`, `calculated_gp`, and `exception_status` stay on `current_calculations`. They are not copied into `field_values`.

## Percentage contract

One business value is used in every layer. 12.5% is twelve and a half percentage points.

| Layer | 12.5% | 0.125 |
| --- | --- | --- |
| Manual input | `12.5` or `12.5%` | `0.125`, which is 0.125% |
| Database | `numeric(18,4)` points: `12.5000` | `0.1250` |
| Excel import | A percent-formatted cell whose value is `0.125` becomes `12.5000` | A plain numeric cell stays `0.1250` |
| CSV import text | `12.5%` becomes 12.5 points | `0.125` stays 0.125 points |
| Formula field | The field is 12.5 points | The field is 0.125 points |
| `percent(field)` | Divides points by 100, so 12.5 becomes 0.125 for arithmetic | Divides 0.125 by 100 |
| Screen | `12.5%` | `0.125%` |
| CSV export | `12.5%` | `0.125%` |
| Excel export | Fraction `0.125` with a percent number format | Fraction `0.00125` with a percent number format |

`0.125` and `12.5` are not interchangeable. Original invoice amount columns are not passed through this conversion. Existing percentage values were already points, so nothing was rewritten. Decimal.js is used for the arithmetic. Round-trip cases cover 0%, 12.5%, 70%, 100%, 120%, a missing value, and a negative percentage.

Phase 02D replaced the blanket ban on `percent()` in a percentage column. The result's scale must be percentage points. `percent(rate) * 100` may be stored. A bare `percent(rate)`, or `amount * rate` without `percent()`, is rejected.

## Grammar

The engine parses a restricted expression. It does not use `eval`, JavaScript, Python, SQL, or a spreadsheet formula.

Supported:

- Decimal addition, subtraction, multiplication, and division.
- Comparisons `=`, `<>`, `>`, `<`, `>=`, `<=`. A comparison with a blank side does not treat the blank as zero.
- `and`, `or`, and `if … then … else`.
- `is blank`.
- `min`, `max`, and `round` to 0–8 places, half away from zero.
- `percent(value)`, which divides percentage points by 100.
- `count_where(field, …)` and `sum_where(value, field, …)` across rows of the same dataset. A blank value is skipped by the sum and is not turned into zero.
- References by stable field key. Renaming a label does not change the key.
- A formula may read another formula’s output. The outputs are ordered, and a cycle is rejected.

Not available, and not invented:

- Cross-dataset lookups.
- Employee, department, or other rollups beyond matching fields on the same dataset.
- Date-period calculations.
- The rest of the Excel function set.

Division by zero returns the error “Division by zero.” A missing number used in arithmetic is an error, not zero. The published gross-profit equation still returns blank when an input is blank.

## Lifecycle

1. The owner creates a draft on a dataset and chooses or creates a calculated output column.
2. The expression is parsed. Unknown columns, incompatible types, and cycles are rejected.
3. The owner adds test cases and runs them. The test runs that equation and the equations it depends on, not the whole dataset.
4. Preview counts open rows that would change and does not write.
5. Approval requires every test to pass and at least one test.
6. Publication stores an immutable version, retires the previous published version, and recalculates open records.
7. Earlier versions and each result remain in history.

The original three invoice versions were published before this approval step. They stay authoritative. Replacing one requires a new approved version.

## Dependency graph

Published invoice order:

`department + invoice_number` → EQ-FIN-DUP-001 → `duplicate_count`

`amount`, `material_packaging_cost`, `actual_delivery_expense`, `other_direct_expenses` → EQ-FIN-GP-001 → `calculated_gp`

`duplicate_count`, `lead_id`, `calculated_gp` → EQ-FIN-STATUS-001 → `exception_status`

A calculated column that reads a field the viewer cannot read is omitted from that viewer’s grid, export, and values. The equation page is owner-only.

## Migration

`plu/web/drizzle/0004_equation_studio.sql` adds:

- `formulas.name_ar`
- `formula_versions.approved_at`, `approved_by`, `approval_note`
- `calculation_period_locks`
- `calculation_results` and `calculation_result_history`
- `formula_events`

All new tenant tables use row-level security. No column was dropped and no stored percentage was rewritten. PostgreSQL truncates one generated foreign-key name to 63 characters; the constraint is still created.

## Traceability

Each stored result records the organization, dataset, record, equation, published version, dependency inputs, timestamp, numeric or text result, status, and error text. History rows are append-only. The equation page shows the latest results to the owner. A role that cannot read an input does not receive the derived column.

## Locked periods

An owner can record a date range. Recalculation skips sales invoices whose order date falls inside it and leaves the approved result in place. Rows with no order date are not locked. This is not a payroll close and not an approval workflow. Removing the lock allows a later recalculation.

## Coverage

The discovered index is unchanged: 961 skeletons, 833,934 formula cells, 32 named catalog entries, and 0 exact expression links. One unrecoverable cache covers 432,552 cells. The other 960 skeletons are not approved. Equation Studio lists those destinations separately from published equations and does not invent expressions. Payroll, KPI, commission, and month-end rules stay unpublished.

## Security

Owner grants are required to edit or publish. Finance, sales, and the platform administrator cannot open Equation Studio. The administrator has no organization, so tenant equations and invoice inputs are not loaded for that account. Tests cover a second organization, a confidential input hidden from finance, and rejection of a manual or imported write to a calculated column.

## Tests

Vitest: 39 passed. That includes the previous invoice, column, and foundation tests, plus draft isolation, the unchanged gross profit 5783.0920, percentage Excel conversion, publication, a non-invoice dataset, circular and incompatible expressions, confidential-field hiding, read-only calculated values, and locked-period protection.

Playwright: 8 passed on `plu_e2e` at port 3100. The owner publishes a draft, the invoice page shows the calculated 12.5%, and finance can read that result without opening Equation Studio. The review database `plu` still has zero sales invoices.

## Limitations

Datasets other than sales invoices still have no operational page. `sum_where` and `count_where` only match rows in the current dataset. Date-period math, employee rollups, and cross-dataset lookups are not implemented. The browser column chooser on the invoice page is still only for the current session. The 634 unresolved business-rule skeletons remain unnamed.
