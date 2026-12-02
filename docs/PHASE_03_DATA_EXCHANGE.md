# Phase 03 — Universal Data Exchange Center

Customers and contacts are now enabled. See `PHASE_04A_CUSTOMERS.md`. The notes below describe Phase 03 as it was accepted.

Date: 2026-12-02. Phase 02D remains the configuration baseline. This phase adds import and export. It does not connect an ERP, and it does not start Phase 04.

## Workspace

The Data Exchange workspace is at `/exchange`. Owner and finance can open it. Sales and the platform administrator cannot.

- Import Center: choose the sales-invoice dataset, choose a mapping profile, upload a file, preview every row, then confirm.
- Export Center: CSV or XLSX, with department and date filters and an optional mapping profile for the headers.
- Mapping Profiles: a named external source, its column names, and the stable field keys they fill.
- Import History: file name, source label, status, and calculation status. The file itself is not stored.
- Template: `/exchange/template` downloads an empty sales-invoice CSV.

Customers, contacts, leads, external orders, external invoices, invoice lines, products, direct costs, employees, marketing records, partners, KPI results, historical monthly results, and tickets are registered in `DATASET_CONTRACTS` with `enabled: false`. The hub lists them as later work. They are not import options and they have no operational pages.

## Migration `0005_data_exchange`

Applied by the test runner on `plu_test` and `plu_upgrade`, and by `drizzle-kit migrate` on the review database `plu`.

| Table | What it stores |
| --- | --- |
| `exchange_profiles` | Tenant, dataset, source name, format, header row, worksheet, identity, defaults, mode, current version |
| `exchange_profile_fields` | Source header and field key for each version. Older versions stay |
| `exchange_profile_events` | Who created or revised a profile |
| `exchange_jobs` | Import or export summary, file name, SHA-256 token, status, row reasons, calculation status |
| `exchange_job_rows` | Staged preview only. Deleted when a job is confirmed or an export is recorded |

Each table has `organization_id`, row-level security, and a grant to `plu_app`. The browser never supplies the organization id. A job stores a hash of the upload, not the bytes. Staged cell values are deleted on confirmation. The history row keeps the summary and `{ row, reason }` without the source cells. There is no timed purge job: deletion happens at confirmation. A preview that is never confirmed keeps its staged rows until someone removes that job. That removal is not a separate screen in this phase.

## Mapping

A profile belongs to one tenant and one dataset. Renaming a display label does not change `field_key`, so an existing profile keeps working. The same sales-invoice record accepts more than one file shape. The tests use three synthetic shapes: English headers, Arabic headers, and `Inv No` / `Branch` / `Net`. None of them adds an invoice table.

Identity for a sales invoice is department plus invoice number. Flowers and Events with the same number stay separate. A name, or an invoice number without a department, is not a match. Within a file, every copy of the same identity is marked duplicate. More than one stored row for that identity is ambiguous. Create-only rejects an existing row. Update-only rejects a missing row. An identical second import is unchanged and does not insert another row.

A blank cell leaves the stored value. `(clear)` removes it. Zero is stored as zero. An invalid value rejects the row. Calculated fields cannot be mapped. Delivery expense and other direct expenses stay as entered when the new file does not map them. Published results are recalculated by Equation Studio after a confirmed import. They are not copied from the file.

Confirmation is all-or-nothing. If any row is rejected, duplicate, or ambiguous, the job returns to preview and no invoice is written. Two confirmations of the same job cannot both write: the second finds the job is no longer waiting. A write that throws rolls the confirmation back, including the status claim.

A slash date such as `15/06/2024` is read day-first and stored as `2024-06-15`. Currency and decimal cells may include a symbol and thousands separators. A percentage-formatted Excel number is converted from a fraction to points. A plain number, and a CSV value such as `12.5%`, stay on the points scale. CSV export writes points with a percent sign. XLSX export writes the fraction with a percentage number format. A cell that would look like a formula is prefixed with an apostrophe on export. Uploaded formulas, external references, and macro-enabled workbooks are rejected and are not executed.

## Calculation

A record update now recalculates the selected invoices and the equations that depend on the changed fields. `count_where` and `sum_where` also include every invoice that shares the group of a selected row, so a new invoice number updates the duplicate count of its peers. A cost-only change does not expand to other invoice numbers. Current results and history are inserted in batches of 400. Exact decimals, formula versions, snapshots, tenant scope, and the draft/published split are unchanged. Locked order dates are still skipped. Payroll closing is not implemented; only the existing date-range calculation lock is consulted, and an import whose order date falls inside one is rejected.

Changing an invoice number on an existing row is not part of this importer. The update path does not rewrite department or invoice number, so the previous duplicate group does not need a second pass. A future update that moves a row to a new number would also have to recalculate the old group.

The published expressions are unchanged. After the benchmark, the isolated sample still stores gross profit `5783.0920`.

Measured on `plu_test`, three published invoice equations, no other invoices in the timed set:

| Records | Time | Queries | Calculations | Rows written |
| --- | ---: | ---: | ---: | ---: |
| 100 | 447 ms | 10 | 300 | 100 |
| 1,000 | 2,643 ms | 38 | 3,000 | 1,000 |
| 10,000 | 36,678 ms | 306 | 30,000 | 10,000 |

The same three equations over the 104-row regression set took 422 ms after batching. The previous sequential write of that set took 8.4–12.4 seconds. These are measured runs, not a projection. The remaining cost is loading the invoice set so duplicate counts stay correct, then writing a current row and a history row for every equation on every open invoice. Ten thousand invoices finish in 36.7 seconds on this machine. A larger daily import will spend most of that time in the database writes. No queue or cache was added.

## Security

Import requires `import:commit`. Export requires `finance.invoices:export`. Both require a session organization. Uploads are limited to 5 MB, 20,000 rows, and 80 columns. `.xlsm` and `.xlsb` are rejected, as are workbooks that contain `vbaProject`, formula cells, or an external reference. Export uses the same column loader as the invoice page, so a field the role cannot read, and a calculated column that depends on one, is omitted. A lab tenant cannot list the other tenant's jobs.

## Tests

Vitest: 60 passed, including the previous suite and the exchange file. Playwright: 9 passed on `plu_e2e`, including the owner import and the sales denial. The review database `plu` is migrated and still has no sales invoices.

## Repository

`plu/` is its own Git repository. The home directory is untouched. The accepted baseline is local commit `4a31c89`. This phase is in the working tree and has not been pushed.

## Still out of scope

Partial acceptance of a mixed file, a screen to delete an abandoned preview, payroll period close, and an update that changes an invoice's identity. Customers, leads, tickets, inbox, WhatsApp, and AI agents are not built.
