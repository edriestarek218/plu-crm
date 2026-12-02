# Configuration engine design

Status: design for the first dataset only. No engine is built yet.

## Stack evaluation

| Choice | Decision | Reason |
|---|---|---|
| Next.js + TypeScript | Use | One web application, server-rendered pages, typed API routes. No separate frontend host |
| PostgreSQL | Use | Transactions, `numeric`, constraints, row security later if needed |
| Drizzle ORM | Use | SQL and migrations stay visible. Financial queries should not hide behind a generated client |
| Tailwind + shadcn/ui | Use | Consistent forms and dialogs around the grid |
| TanStack Table | Use | Sorting, filtering, column visibility, pagination for an Excel-like grid |
| Zod | Use | Import and edit validation at the server |
| Decimal library on the server | Use | Same results as PostgreSQL `numeric` for the three formulas |
| Formula parser | Use, small | Recursive descent, allowlisted operations, no `eval`, no SQL, no JavaScript execution |
| Playwright | Use after the page exists | Browser tests of import, edit, and calculated cells |
| Prisma | Do not use | A second ORM adds no rule this page needs |
| Microservices, queues, workflow engines, AI services | Do not use | The workbook does not require them |

Authentication for the first milestone is a server session and a hashed password for the initial Owner user. Roles exist in the database from the first migration. Additional users can be added without a new architecture. An external identity provider is not required yet.

## Where configuration lives

Employees use Finance Operations. They never see a formula editor on the invoice grid.

The Owner uses Configuration Studio. The first milestone includes only the screens needed for `sales_invoice`:

- Column manager for that dataset: label, description, order, hidden, required. No physical delete.
- Equation studio for EQ-FIN-DUP-001, EQ-FIN-GP-001, and EQ-FIN-STATUS-001.
- Test runner for those equations.
- Publish action, Owner only, after the tests pass.

A published formula is immutable. An edit creates a draft version. The invoice page reads the published version only.

## Expression form

The stored expression is not a copy of the Excel array formula. The array formula’s meaning is row-level, and the row-level form is what the engine can test. The original Excel text is stored beside it and shown in the studio.

```text
duplicate_count =
  count(sales_invoice where department = this.department and invoice_number = this.invoice_number)

calculated_gp =
  if invoice_number is blank then blank
  else if any of amount, material_packaging_cost, actual_delivery_expense, other_direct_expenses is blank then blank
  else amount - material_packaging_cost - actual_delivery_expense - other_direct_expenses

exception_status =
  if invoice_number is blank then blank
  else if duplicate_count > 1 then "DUPLICATE INVOICE"
  else if lead_id is blank then "MISSING LEAD ID"
  else if calculated_gp is blank then "INCOMPLETE DIRECT COSTS"
  else if calculated_gp < 0 then "NEGATIVE GP — REVIEW"
  else "READY"
```

Allowlist for this milestone: field references, `blank`, comparison, `and` / `or`, `if`, addition, subtraction, and a constrained `count` over the same dataset with equality filters. Nothing else parses.

Division, `ROUND`, `N()`, regex, `VLOOKUP`, `IMPORTRANGE`, and cross-dataset lookups are rejected until a later approved formula needs them.

## Tests the studio must run before publish

- Unique invoice, all costs present, positive GP → count 1, GP equals the subtraction, status `READY`.
- Two rows, same department and invoice → count 2, status `DUPLICATE INVOICE` on both, even if lead id is blank or GP is negative.
- Blank lead, unique invoice, costs present → `MISSING LEAD ID`.
- Blank actual delivery → null GP, status `INCOMPLETE DIRECT COSTS`.
- Zero actual delivery → GP is calculated, zero is subtracted.
- Negative GP with lead and unique invoice → `NEGATIVE GP — REVIEW`.
- Events row is not a duplicate of a Flowers row with the same invoice number.
- The 41 known float-residue source rows, using the original inputs, produce the exact decimal and not the binary residue.
- A circular reference is rejected by the dependency check. These three formulas reference inputs and each other in one direction: status reads count and GP; GP does not read status.

A passing test does not publish by itself. The Owner publishes.

## What the invoice page is allowed to do

Render fields from `page_configs` and `field_labels`. Mark imported, manual, and calculated cells differently. Submit edits only for manual fields, and only through the server. The browser does not calculate GP.

Search, filter, sort, and column visibility read the same field list. They do not create a second copy of the data.
