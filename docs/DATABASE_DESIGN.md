# Database design

Status: design for approval. No tables have been created.

The first migration, after approval, creates the shared configuration tables and the sales-invoice table. Chocolate, signoff, missing-invoice, and payroll tables are specified only so they are not forced into the invoice table later. They are not part of the first migration.

## Engine

PostgreSQL. Money and quantity use `numeric`. Application code uses decimal arithmetic. IEEE floating point is not used for these values.

Unknowns are SQL `NULL`. A check constraint is not used to turn null into zero.

Primary keys are UUIDs. Spreadsheet row numbers are stored as import provenance and are never foreign keys.

## Shared configuration

| Table | Purpose |
|---|---|
| `users` | Account, password hash, active flag |
| `roles` | Stable role code |
| `user_roles` | Many-to-many |
| `datasets` | One row per business dataset. First row: `sales_invoice` |
| `fields` | Stable field key, dataset, data type, source kind (`imported`, `manual`, `calculated`), required flag, archived flag |
| `field_labels` | Display label, description, sort order, hidden flag. Renaming a label does not change `fields.key` |
| `formulas` | Stable formula id, dataset, output field, lifecycle status |
| `formula_versions` | Expression, source workbook, source sheet, source cell, original formula text, effective timestamp |
| `formula_dependencies` | Version, input field, dependency kind |
| `formula_test_cases` | Inputs, expected output, expected error, description |
| `formula_test_results` | Actual output, difference, pass/fail, formula version |
| `calculation_snapshots` | Record id, field, formula version, decimal or text result, calculated at. Written when a published formula runs |
| `validation_rules` | Field, rule type, parameter. First page: invoice number required; department in Flowers/Events; numeric fields accept null or a number |
| `page_configs` | Page key, dataset, visible field order, editable field keys |
| `import_batches` | File name, selected department, actor, started, committed or rejected |
| `import_batch_rows` | Staging payload, row number, error list, duplicate flag. Discarded or promoted on commit |
| `audit_events` | Actor, action, entity, entity id, before, after, at |

Formula lifecycle stored on `formulas`: `draft`, `validated`, `tested`, `approved`, `published`, `retired`. The first three invoice formulas can enter as `tested` against the parity cases. They are not `published` until D1–D7 are accepted. Published results store the version id. Closed periods are not in this milestone, so no period lock is pretended.

Core field keys for `sales_invoice` cannot be archived while a published formula depends on them. The column manager must show that dependency before an archive.

## `sales_invoices`

| Column | Source | Kind | Null |
|---|---|---|---|
| `id` | Surrogate | Identity | No |
| `department` | Sheet: Flowers or Events | Imported context | No |
| `invoice_number` | A | Imported | No |
| `lead_id` | B | Imported | Yes |
| `order_date` | C | Imported | Yes |
| `subtotal` | D | Imported | Yes |
| `total_discount` | E | Imported | Yes |
| `delivery_customer_charge` | F | Imported | Yes |
| `amount` | G | Imported | Yes |
| `material_packaging_cost` | H | Imported | Yes |
| `ososs_provisional_net_profit` | I | Imported | Yes |
| `ososs_customer_id` | J | Imported | Yes |
| `actual_delivery_expense` | N | Manual | Yes |
| `other_direct_expenses` | O | Manual | Yes |
| `import_batch_id` | System | Provenance | Yes |
| `source_sheet` | System | Provenance | No |
| `source_row` | System | Provenance | Yes |
| `created_at`, `updated_at` | System | Audit | No |

There is **no** unique constraint on `(department, invoice_number)`. The workbook allows two rows. A unique constraint would destroy EQ-FIN-DUP-001.

Duplicate detection for the status formula is:

```text
count(*) where department = this.department and invoice_number = this.invoice_number
```

Calculated GP and status are not stored as independently editable columns. They are produced by the published formula version and may be cached in `calculation_snapshots`.

Indexes: `(department, invoice_number)`, `(lead_id)`, `(order_date)`, `(import_batch_id)`.

## Explicitly not in the first migration

| Future table | Why it waits |
|---|---|
| `chocolate_lines` | Different columns. Optional later foreign key to `sales_invoices` by department + invoice number, which can match more than one invoice row when duplicates exist |
| `finance_exceptions` | External formula and unresolved column meanings |
| `sales_ledger_lines` | External GP ledger |
| `payroll_entries` | Conflicting formulas and positional import |
| `month_end_results` | External calculations |

## Import transaction

1. Write the batch and staging rows.
2. Validate types. Reject the commit if a required header is missing or a numeric cell is not a number. Do not coerce text to zero.
3. Report duplicates against staging and against existing rows in the same department.
4. On commit, insert new invoices. For a confirmed re-import match (same department and invoice number, and the operator accepts the match), update imported columns only. Do not overwrite `actual_delivery_expense` or `other_direct_expenses` when the incoming cell is absent.
5. Recalculate the published formulas for the affected department and invoice numbers.
6. Write audit events.

If two existing rows share an invoice number, automatic re-import matching is ambiguous. The preview must stop and ask which row is being updated. That case exists in the current Flowers file.
