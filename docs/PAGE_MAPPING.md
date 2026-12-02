# Page mapping — Ossos Sales Invoice Import

Approval gate: this is the only page proposed for the next build. Chocolate, signoff, missing invoices, orders-as-a-paste-sheet, and payroll are out of this page.

## 1. Source worksheets

| Source | Use |
|---|---|
| `Ossos Flowers Import — LIVE` | Invoice rows, `department = Flowers` |
| `Ossos Events Import — LIVE` | Invoice rows, `department = Events` |
| START HERE — Finance | Import behavior for source columns versus manual cost columns |

The hidden orders sheet is the dependency that *reads* these two sheets. This page does not read the orders sheet.

## 2. Fields

| Key | Excel column | Label | Kind | Type | Required | Editable on the page |
|---|---|---|---|---|---|---|
| `department` | Sheet identity | Department | Imported context | Flowers or Events | Yes | Set by the import choice |
| `invoice_number` | A | Invoice Number | Imported | Text | Yes | No, except by a new import |
| `lead_id` | B | Lead ID | Imported | Text | No | No, except by a new import |
| `order_date` | C | Order Date | Imported | Date | No | No, except by a new import |
| `subtotal` | D | subtotal | Imported | Decimal | No | No, except by a new import |
| `total_discount` | E | total_discount | Imported | Decimal | No | No, except by a new import |
| `delivery_customer_charge` | F | delivery_cost (customer charge) | Imported | Decimal | No | No, except by a new import |
| `amount` | G | amount | Imported | Decimal | No | No, except by a new import |
| `material_packaging_cost` | H | total_cost (materials + packaging) | Imported | Decimal | No | No, except by a new import |
| `ososs_provisional_net_profit` | I | net_profit (Ososs provisional) | Imported | Decimal | No | No, except by a new import |
| `ososs_customer_id` | J | Ossos Customer ID | Imported | Text | No | No, except by a new import |
| `duplicate_count` | K | Duplicate count (Auto) | Calculated | Integer | — | No |
| `calculated_gp` | L | Calculated GP (Auto) | Calculated | Decimal | — | No |
| `exception_status` | M | Exception / Review (Auto) | Calculated | Text | — | No |
| `actual_delivery_expense` | N | Actual delivery expense | Manual | Decimal | No | Yes |
| `other_direct_expenses` | O | Other direct expenses | Manual | Decimal | No | Yes |

Labels keep the workbook’s wording, including lowercase `subtotal` and `amount`, so staff can match the Excel header.

## 3. Formulas

EQ-FIN-DUP-001, EQ-FIN-GP-001, and EQ-FIN-STATUS-001. Full text, parity, and the engine form are in `FORMULA_CATALOG.md` and `CONFIGURATION_ENGINE_DESIGN.md`.

## 4. Relationships

One dataset, `sales_invoice`. Department is an attribute, not a second table. Duplicate count groups by department + invoice number. No foreign key to chocolate, signoff, or payroll in this milestone.

## 5. Page layout

Shell: PLU, workspace **Finance Operations**, page title **Ossos Sales Invoice Import**. Language toggle switches direction (English LTR, Arabic RTL). Labels stay the English workbook labels until a glossary is approved.

Toolbar, left to right:

- Search across invoice number and lead id.
- Department filter: All, Flowers, Events.
- Status filter using the five status values plus blank.
- Import.
- Export of the rows and columns the user is allowed to see.

The grid is one table. Three column groups, in workbook order, with a visible group label:

1. **Imported** — department through Ossos customer id. Neutral background.
2. **Calculated** — duplicate count, GP, status. Read-only, distinct background, not in the tab order as an editor.
3. **Manual** — actual delivery expense, other direct expenses. Editable, distinct background, inline error if the value is not a number.

Status `DUPLICATE INVOICE`, `MISSING LEAD ID`, and `NEGATIVE GP — REVIEW` are visible as text, not only as color. Color is secondary.

Sorting on any column. Pagination. Column visibility does not allow a non-finance user to reveal a forbidden column, because those users cannot open the page.

Row click opens a detail panel with the same fields and the formula version that produced GP and status. The panel includes an activity list for that invoice: imports and manual edits.

Empty state: no invoices yet, with Import as the action. No charts and no summary dashboard.

Import wizard:

1. Choose Flowers or Events. That choice sets department.
2. Upload `.xlsx`. Read the selected worksheet. Do not run macros. Do not import formula cells as rules.
3. Expect the Flowers/Events header row. Show a mapping preview. Unknown columns are reported and not silently stored.
4. Preview rows, type errors, blank-versus-zero, and duplicates against the file and against the database.
5. Commit or cancel. Cancel writes nothing.

## 6. Actions

- Import a department file.
- Edit the two manual cost fields.
- Search, filter, sort, show or hide columns, paginate.
- Export the current authorized result.
- Owner: open the column manager and equation studio for this dataset.

There is no Approve button. Approval is the signoff page, and that page is not built here.

## 7. Validation

- Invoice number required on commit.
- Department is exactly Flowers or Events.
- Decimal columns accept a number or blank. Blank stays null. Text in a decimal column is a row error.
- Dates accept a date or blank.
- Manual edit of a calculated or imported field is rejected by the server.
- A re-import that matches more than one existing row stops for that invoice number and lists the rows.

## 8. Permissions

Owner and Finance, as in `ROLE_PERMISSION_MATRIX.md`. Formula publish is Owner only.

## 9. Database

`sales_invoices` plus the shared configuration tables in `DATABASE_DESIGN.md`.

## 10. Backend

- Session required.
- List, get, and patch endpoints check role and field kind.
- Patch accepts only `actual_delivery_expense` and `other_direct_expenses`.
- Import commit runs in one transaction and then recalculates affected invoices through the formula service.
- The formula service loads the published version, checks the allowlist, and writes `calculation_snapshots`.

## 11. Frontend

The grid and the import wizard above. Calculated cells are not inputs. The formula editor is a separate Configuration Studio route.

## 12. Acceptance tests

See `TEST_RESULTS.md` for the tests to automate after build. The parity tests against the current workbook have already been run at audit time.

## 13. Screenshots

None. The application is not built. `docs/screenshots/` records that.

## 14. Comparison with the workbook

After implementation, a de-identified fixture of Flowers and Events rows must show:

- The same status as EQ-FIN-STATUS-001.
- GP equal to the exact decimal subtraction, including rows whose Excel cache contains float residue.
- Null GP when any of the four inputs is null.
- A calculated GP when those inputs are zero.
- Duplicate count 1 for an Events invoice that uses an invoice number also present on Flowers.
- Manual costs unchanged after a source-only re-import.

## Out of scope for this page

Chocolate columns, boxes-and-trays regex, orders `QUERY`, signoff actions, payroll cycle, missing-invoice status, commission, and month lock.
