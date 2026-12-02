# Data dictionary

Live PostgreSQL database `plu`. Types below are the database types. Application names are the Drizzle fields.

Null means unknown. It is not zero.

## users

| Column | Type | Null | Notes |
|---|---|---|---|
| id | uuid | no | Primary key |
| email | text | no | Unique |
| name | text | no | |
| password_hash | text | no | bcrypt |
| active | boolean | no | Default true |

## roles

| Column | Type | Null | Notes |
|---|---|---|---|
| id | uuid | no | |
| code | text | no | Unique. Seeded `owner`, `finance`, `sales` |

## user_roles

Primary key `(user_id, role_id)`. Both foreign keys.

## datasets

| Column | Type | Null | Notes |
|---|---|---|---|
| id | uuid | no | |
| key | text | no | Unique. Current key `sales_invoice` |
| name | text | no | |

## fields

Unique `(dataset_id, key)`.

| Column | Type | Null | Notes |
|---|---|---|---|
| key | text | no | Stable id. Renaming `label` does not change it |
| data_type | text | no | text, integer, decimal, date, boolean on this dataset |
| source_kind | text | no | context, imported, calculated, manual |
| label | text | no | Display label |
| description | text | no | |
| sort_order | integer | no | Page order |
| hidden | boolean | no | Hidden columns are omitted from the grid |
| required | boolean | no | |
| archived | boolean | no | Archived columns are omitted from the grid |

A published formula blocks hide, archive, and type change for a field it reads or writes.

## formulas and formula_versions

`formulas.key` is unique. `formulas.status` can say draft while `published_version_id` still points at the live version. The calculator uses `published_version_id` only.

`formula_versions` is unique on `(formula_id, version)`. `expression` is the engine language. `original_formula` keeps the spreadsheet text. `status` is draft, published, or retired.

## formula_dependencies

`version_id`, `field_key`. One row per field the expression reads.

## formula_test_cases and formula_test_results

Cases store jsonb inputs and an expected output string. Results store the actual output, difference, pass flag, and the version that was run. Publish writes these rows only after every case passes.

## page_configs

`page_key` unique. Current page `finance.sales-invoices` points at the sales invoice dataset.

## import_batches and import_batch_rows

Batch: department, file name, actor, status (`rejected`, `staging`, `committed`).

Row: source row number, payload jsonb, errors jsonb, `duplicate_in_file`, `existing_count`.

## sales_invoices

| Column | Type | Null | Source |
|---|---|---|---|
| department | text | no | Flowers or Events |
| invoice_number | text | no | Column A. Not unique |
| lead_id | text | yes | Column B |
| order_date | text | yes | Column C, stored as text `YYYY-MM-DD` |
| subtotal | numeric(18,4) | yes | Column D. Not a GP input |
| total_discount | numeric(18,4) | yes | Column E. Not a GP input |
| delivery_customer_charge | numeric(18,4) | yes | Column F. Not a GP input |
| amount | numeric(18,4) | yes | Column G. GP input |
| material_packaging_cost | numeric(18,4) | yes | Column H. GP input |
| ososs_provisional_net_profit | numeric(18,4) | yes | Column I. Not the calculated GP |
| ososs_customer_id | text | yes | Column J |
| actual_delivery_expense | numeric(18,4) | yes | Column N. Manual |
| other_direct_expenses | numeric(18,4) | yes | Column O. Manual |
| import_batch_id | uuid | yes | Last import |
| source_sheet | text | no | Flowers or Events sheet name |
| source_row | integer | yes | Worksheet row at last import |

Index `(department, invoice_number)` is not unique.

## current_calculations

Primary key `(invoice_id, field_key)`.

| Column | Type | Null | Notes |
|---|---|---|---|
| formula_version_id | uuid | no | Version that produced the result |
| result_numeric | numeric(18,4) | yes | Counts and gross profit |
| result_text | text | yes | Status text |
| input_snapshot | jsonb | yes | Invoice inputs at calculation time |
| calculated_at | timestamptz | no | |

## calculation_snapshots

Same result columns, plus its own id. Rows are inserted. They are not updated in place.

## audit_events

`actor_id` nullable foreign key, `action`, `entity`, `entity_id`, `before` jsonb, `after` jsonb, `created_at`.
