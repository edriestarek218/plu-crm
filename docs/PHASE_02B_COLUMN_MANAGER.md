# Phase 02B — Universal Column Manager

Date: 2026-12-02. The application, tenant isolation, published invoice equations, and source workbooks were kept. No new operational page was built. Phase 02C was not started.

## What changed

Column configuration now belongs to a dataset, not to one invoice screen. An owner selects a dataset, adds a column with a stable key, and sets its English and Arabic labels, type, validation, options, order, visibility, read-only flag, and role access. The key is not renamed. Hiding or archiving leaves stored values in place. A field used by a published or draft equation, or by an import profile, cannot be archived or retyped. Invoice number and department stay visible and required.

The three published equations are unchanged: `EQ-FIN-DUP-001`, `EQ-FIN-GP-001`, and `EQ-FIN-STATUS-001`. None of the other discovered skeletons was published.

## Schema

Migration `0003_column_manager` adds, and does not drop, the following.

| Object | Purpose |
| --- | --- |
| `datasets.name_ar` | Arabic dataset name |
| `fields.label_ar`, `read_only`, `protected`, `default_text`, `validation`, `options`, `reference_dataset_key`, `archived_at` | Column definition |
| `field_permissions` | Role read and write for one field. Tenant row security. |
| `field_revisions` | Configuration history. Tenant row security. |
| `field_values` | Typed storage for a column that is not already a ledger column: text, long text, integer, numeric(18,4), boolean, date, timestamptz, or a JSON option list. |
| `sales_invoices.external_customer_id` | Neutral copy of `ososs_customer_id` |
| `sales_invoices.imported_provisional_net` | Neutral copy of `ososs_provisional_net_profit` |

`sales_invoices_sync_external` runs before insert and update and copies the spreadsheet columns into the neutral columns. The spreadsheet column names stay, because import profiles still quote the original headers. The ledger screen and export use “External customer ID” and “Imported provisional net”.

Value types an owner can add: text, long text, integer, decimal, currency, percentage, boolean, date, datetime, single select, multi-select, and reference. Currency and percentage use `numeric(18,4)`. A calculated column still carries its result type, because the published outputs are decimal, integer, or text. Calculated columns continue to come from a published formula, not from the add-column form.

## Migration result

Applied to the review database `plu` and covered by `upgrade.integration.test.ts` on a database that already held `#INV-PRESERVED`.

- The preserved invoice amount stayed `12.5000`.
- After a later write of customer `CUST-1` and provisional net `3.5`, both the spreadsheet columns and the neutral columns held those values.
- The field label `Ossos Customer ID` became `External customer ID`.
- The dataset and page title became `Sales invoices`.
- No spreadsheet column was dropped.

## Review database

Seven `#INV-SAMPLE-*` rows, and their calculation rows, were removed from `plu`. The invoice count is zero. Published formulas, field definitions, accounts, and source files remain. Fresh seeds do not insert those sample rows unless `PLU_SEED_FIXTURES=1`. Playwright uses a separate database, `plu_e2e`, so the review screen is not the fixture store.

The signed-in name is the account name. The organization is still marked synthetic, and the banner says the figures are not client performance.

## Formula coverage

All 961 skeletons remain in `plu/web/src/server/data/formula-skeleton-index.json`, with one source workbook, sheet, cell, and example. They are not merged because two shapes look alike. None is linked to a named equation by an exact expression. The 32 named catalog entries are not presented as complete coverage.

| Destination | Skeletons |
| --- | ---: |
| Unresolved business rule | 634 |
| Acceptance test | 124 |
| Legacy formula | 58 |
| Lookup | 34 |
| Approval workflow | 31 |
| Presentation logic | 29 |
| Query or aggregation | 22 |
| Import mapping | 17 |
| Business equation | 11 |
| Unrecoverable expression | 1 |

The 11 business-equation skeletons are financial-arithmetic shapes. They are not the three published invoice equations, and they were not published. Unresolved classes that still need named entries, with no expression invented for them:

- KPI calculations: 309
- Sales performance: 174
- Marketing performance: 50
- Payroll calculations: 38
- Incentive calculations: 18
- Partner calculations: 16

The one unrecoverable skeleton is the Google `COMPUTED_VALUE` shell, 432,552 cells. Its example is the wrapper, not a reconstructed formula.

## Permissions

Configuration writes require an organization and the owner grants `studio:write` and `formula:publish`. Finance, sales, marketing, and a platform administrator without an organization are refused before a write. A field with permission rows is readable only by a role that has read. A cross-tenant field id is not visible. Owner read cannot be turned off. Platform administration still has no payroll or tenant configuration grant.

## Tests

Vitest, 25 passed:

- Existing foundation, upgrade, formula engine, and column presentation tests.
- Adding, renaming, reordering, and hiding a column while gross profit stays the same.
- Rejection of finance, sales, marketing, and platform configuration writes.
- Rejection of deleting or archiving a referenced column, and of hiding invoice number.
- Required and type validation, a safe integer-to-decimal change, rejection of an incompatible change until an approved migration, and rejection of a change whose stored values do not fit.
- Archive keeps the stored value. Physical delete is refused.
- A field created in the other organization is not readable here.

The invoice import regression in the foundation suite still passes. Published expressions were not edited.

## Roadmap

CRM Core stays independent of the unresolved payroll, KPI, and accounting rules. These pages are not implemented in this phase: Customers, contacts, leads, pipeline, profiles, inbox, conversations, messages, tickets, tasks, and the import and export centers beyond the existing invoice workbook path.

| Phase | Scope | State |
| --- | --- | --- |
| 02B | Universal Column Manager | This phase. Stop for review. |
| 02C | Equation Studio and the calculation infrastructure the verified equations need | Not started |
| 02D | Independent equation validation and calculation integration | Not started |
| 03 | Universal Import and Export Center | Not started |
| 04 | Customers, contacts, leads, and pipeline | Not started |
| 05 | Unified Inbox and customer tickets | Not started |
| 06 | Role-based dashboards beyond the invoice ledger | Not started |
| 07 | Finance Operations beyond the current ledger | Not started |
| 08 | Owner Finance, Payroll, and Month-End | Blocked by conflicting rules and missing sources |
| 09 | Flowers and Events Sales Operations | Not started |
| 10 | Marketing and Partner Control | Not started |
| 11 | Manager Controls and Individual Results | Blocked in part by the missing monthly-results folder |
| 12 | Integration, security, and UAT | Not started |
| 13 | Communication providers and controlled AI | Not started. No provider is connected. |

## Limitations

- A new column is stored in `field_values` and shown in the studio preview. The finance grid still renders the ledger columns. It does not invent a physical invoice column for an owner-added key.
- Percentage is stored as a decimal. The application does not divide by 100.
- A reference column stores the target record id as text after checking that the referenced dataset exists. It does not follow a cross-dataset relationship yet.
- Select options and validation rules are enforced when a configurable value is saved. They are not yet applied to the existing invoice import path.
- The 11 financial-arithmetic skeletons and the 634 unresolved skeletons have no approved business name.
- Playwright was pointed at `plu_e2e` and gained assertions for the dataset control, Arabic direction, and the narrow column layout. That browser suite was not re-run in this pass. The review was done in the running application on port 3000.
