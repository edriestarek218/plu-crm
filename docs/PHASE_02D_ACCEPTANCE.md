# Phase 02D — Configuration acceptance

Date: 2026-12-02. The configuration baseline in this note is unchanged. Phase 03 is recorded in `PHASE_03_DATA_EXCHANGE.md`.

This pass checked the configuration and calculation foundation and hardened two behaviors. It did not rescan the workbooks, publish a new financial rule, or add a CRM page.

## What was verified

Datasets, stable field keys, typed `field_values`, and field permissions are shared by every dataset. `field_values.record_id` is not a foreign key to `sales_invoices`. The invoice page is still the only operational page. An isolated dataset, `studio_probe`, publishes a calculation against a record that is not an invoice.

Formula order comes from output dependencies. A cycle is rejected before a draft is saved. A draft insert does not change `published_version_id`. Publication runs inside the tenant transaction: tests pass, the formula row is locked, the version is checked again, then the pointer moves and open rows are recalculated. A second publish of that same version is rejected because it is no longer approved, so a repeated request does not retire the published version.

Saving a field that a published equation reads recalculates that dataset once in the same transaction. Import still skips the per-cell pass and recalculates once at commit. `count_where` and `sum_where` read every row of the dataset, so one changed row cannot be recalculated alone. Locked invoice dates are skipped and keep the stored result.

Finance can read a column whose grant is read-only. `saveInvoiceFieldValues` and `saveConfigurableValue` both return `Forbidden` and leave the stored value absent. The browser test now checks that the renamed cell shows `kept-value` and that the row has no textbox for it. The earlier locator expected no accessible name at all, which failed after read-only cells were labeled. The permission check stayed on the server.

The three published expressions are unchanged. Isolated tests still store gross profit `5783.0920`. Discovered skeletons stay in the catalog. Payroll, commission, KPI, and month-end rules stay unpublished.

The review database `plu` is not seeded by this pass. Dashboard counts are read from `sales_invoices` and `current_calculations`. An empty ledger shows zeroes and says those zeroes are stored counts.

## Percentage rules

Storage remains percentage points. `12.5%` is `12.5000`. A plain `0.125` stays `0.125` points. An Excel cell is multiplied by 100 only when its number format contains `%`. CSV export writes points with a `%` sign, and the guarded negative form `'-5%` imports back to `-5` points.

Formula scales:

| Expression | Result scale | Percentage column | Decimal or currency column |
| --- | --- | --- | --- |
| `rate` | points | allowed | rejected |
| `percent(rate)` | fraction | rejected | rejected until it is multiplied by an amount |
| `percent(rate) * 100` | points | allowed | rejected |
| `amount * percent(rate)` | ordinary number | rejected | allowed |
| `amount * rate` | mixed | rejected | rejected |

`percent(percent(rate))` is rejected. The published invoice equations do not read a percentage column, and they still validate.

## Performance

One measured pass over 104 invoice rows, including the three published invoice equations and one extra published probe equation, took 8.4 seconds in the regression run and 12.4 seconds on the preceding run. Each open row writes the current result and an append-only history row, one formula at a time. That is the scalability limit for this phase. A few hundred invoices are acceptable for the current ledger. A much larger dataset needs batched writes before this loop is used for daily entry.

## Security

Tenant rows stay behind `app.current_org` and row-level security. Equation Studio remains owner-only. Finance cannot publish. A platform administrator has no organization, so tenant equations and invoice inputs are not loaded. A calculated column whose input the role cannot read is omitted from the operational grid and from export. Calculated values cannot be overwritten by a manual save or an import mapping.

## CRM database direction

The configuration tables stay the shared layer: `datasets`, `fields`, `field_permissions`, `field_values`, `formulas`, and `calculation_results`. Future CRM records use the same `record_id` and the same organization boundary. No vendor identifier belongs on those tables.

Phase 03 adds mapping profiles for generic XLSX and CSV. A profile names a dataset, a file format, and header-to-field mappings. It reuses the current preview, error, and commit batch. Calculated fields stay out of the mapping. Percentage cells use the contract above. No customer, lead, ticket, or provider table is created in that phase.

Phase 04 adds first-class records, each with `organization_id`:

- `customers`
- `contacts`, belonging to a customer
- `pipeline_stages`
- `leads`, with a stage and an optional customer

Phase 05 adds `conversations`, `messages`, and `tickets`. A ticket can point at a customer. Messages stay inside PLU. WhatsApp and other providers are not connected.

Phase 06 reads those records into role-based dashboards. The counts must come from stored rows. Phase 07 and later can extend finance only from approved source documents. The missing monthly workbook does not block Phases 03 through 06.

## Tests

Vitest: 44 passed. Playwright: 8 passed on `plu_e2e`. Gross profit `5783.0920` is still the stored result for the isolated invoice.

## Limitations

There is still no operational page for a dataset other than sales invoices. Cross-dataset lookups, employee rollups, department rollups, and date-period calculations are not implemented. Recalculation writes one row at a time. The browser column chooser remains for the current session only.
