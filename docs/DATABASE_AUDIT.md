# Database audit

Date: 2026-12-02. Database: Docker Postgres, database `plu`, port 5433. Compared with `plu/web/src/server/db/schema.ts` and `plu/web/drizzle`.

The live database was not reset. It still has the 7 synthetic invoices. Migration `0001_foundation_provenance` added nullable `input_snapshot` columns and a non-unique index. Invoice rows were not deleted.

Files named `P&L — Finance Operations — LIVE(1).xlsx` and `P&L — Owner Finance & Payroll — LIVE(1).xlsx` are not in the workspace. The files inspected are the `LIVE.xlsx` copies under `data/01 Master — Owner & Finance-20261129T172433Z-1-001/01 Master — Owner & Finance/`.

## Schema inventory

17 tables. The Drizzle models match the live columns, including the new snapshot column and the department/invoice index.

| Table | Role |
|---|---|
| users, roles, user_roles | Login and role codes `owner`, `finance`, `sales` |
| datasets, fields, page_configs | Column and page configuration for `sales_invoice` |
| formulas, formula_versions, formula_dependencies, formula_test_cases, formula_test_results | Equation registry. Published version id is the live expression |
| import_batches, import_batch_rows | Staged workbook rows, errors, in-file duplicate flag, existing-row count |
| sales_invoices | Flowers and Events invoice ledger. No unique constraint on department plus invoice number, because both duplicate rows are kept |
| current_calculations | Latest result per invoice and field, plus the input snapshot used |
| calculation_snapshots | Append-only result history, including the input snapshot |
| audit_events | Manual cost edits and import commits |

Money columns and calculation results are `numeric(18,4)`. Text blanks are SQL null. There is no check constraint that turns null into zero.

`formulas.published_version_id` has no foreign key, so a formula row can be inserted before its version row. The application only treats a version as live when that id points at `formula_versions`.

## What was added in this pass

- `current_calculations.input_snapshot` and `calculation_snapshots.input_snapshot`, jsonb, nullable.
- Index `sales_invoices_department_invoice` on `(department, invoice_number)`. It is not unique.
- Server checks so Sales cannot list, save, import, or publish, and Finance cannot change columns or formulas, even when the function is called directly.
- Import commit runs in one database transaction. An invalid batch returns before that transaction.
- The invoice grid reads labels, order, and hidden/archived flags from `fields`.

After `src/scripts/recalculate.ts` against database `plu`, all 21 current calculation rows have an input snapshot.

## Entities that exist

Users, roles, datasets, fields, formulas and versions, tests, imports, sales invoices, calculations, audit events.

## Entities that are not tables yet

Customers, leads, orders, products, chocolate lines, finance exceptions, signoff resolutions, financial periods, payroll, salary, incentives, month-end results, period locks, custom field values, reference lists, and field-level permission rows.

They stay out of the schema until the source rule is confirmed. Chocolate lines need their own grain. Payroll and month-end depend on an external file and on formulas that disagree with the acceptance sheets. Creating those tables now would look like the calculations exist.

A new column key can be stored in `fields`. Invoice values for a key the ledger does not already have are not stored. That limit is stated on the column manager.

## Relationships that are enforced

- User to role.
- Field, formula, and page to dataset.
- Formula version, dependency, and test to formula.
- Import row to batch. Invoice import batch to batch. Actor to user.
- Calculation to invoice and to formula version.

Duplicate invoice numbers in the same department are allowed. A second import of one existing row updates it. A second import is rejected when more than one stored row already has that department and invoice number. A first import that contains two copies of a new invoice number inserts both rows.

## Authorization checked in the database tests

Sales `listInvoices` throws. Sales `updateManualCosts` and `stageImport` return Forbidden and do not change rows. Finance cannot rename columns, save a formula draft, or create a field. Sales cannot publish. Owner can create a field definition and rename a label without changing the key.
