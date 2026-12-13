# Milestone 1 — Implementation Report

**Status: Milestone 1 implemented and verified. Work stops here; Milestones 2–5 and the ERP are not started.**

The shell, declarative navigation, global record search, notification popover, shared page header, extended DataTable, one export menu, a shared import entry point, the four reference pages and the WhatsApp extraction-only safety correction are in place.

- **Automated tests:** the full unit and PostgreSQL integration suite passes: 37 files, 204 tests.
- **Browser checks:** a scripted browser run passed 151 of 152 checks across 10 seeded roles. The one failure is a pre-existing Studio accessibility issue outside the Milestone 1 pages.
- **Dev database:** no business records were changed. The one count that moved (permission grants) was changed by a process outside this work, as explained in §7.

Nothing in this report is claimed without a command, test or recorded browser interaction behind it. Where a checklist item is only partly met, it says so.

---

## 1. Changes by topic

### 1.1 WhatsApp and AI safety (blueprint §7 — done first, as required)

- **Extraction-only mode is a backend flag that defaults to on.**
  - `extractionOnlyMode()` reads `EXTRACTION_ONLY_MODE` and defaults to true.
  - While it is on, `whatsappAutoTicketEnabled`, `aiExtractionEnabled`, `aiTicketPopulationEnabled`, `aiAutoReplyEnabled`, `aiCopilotEnabled`, `groqLiveEnabled` and the new `aiHandlingModesEnabled` all return false, whatever their own environment variables say.
  - Automatic ticket creation needs `EXTRACTION_ONLY_MODE=false` **and** `WHATSAPP_AUTO_TICKET_ENABLED=true`.
- **Inbound WhatsApp messages no longer create or modify business records.**
  - `processInboundWhatsAppTicket` stores the message and conversation as before.
  - It then stages an extraction instead of creating anything: a `ticket_extraction_jobs` row with `status = 'staged'`, no ticket, and the rule-based fields plus the customer match in `extracted_json`.
  - The customer match comes from the new read-only `matchInboundCustomer()`, which tries the linked identity, then the phone number.
  - No customer, contact, lead, ticket or order row is created. A known customer is not modified, and the conversation is not linked to them automatically.
- **Manual reprocessing is refused** while auto-tickets are off (`reprocessInboundWhatsAppTicketMessage`).
- **AI handling modes are rejected on the server.**
  - `setHandlingMode` accepts only `unassigned` and `human_handling` unless AI handling is explicitly enabled.
  - `queueAiSuggestion` and `dispatchPendingAiJob` return an error. A legacy pending AI job is not dispatched.
- **Inbox UI changes:**
  - The handling-mode select offers only "Unassigned" and "Human handling".
  - A conversation already in a legacy AI mode shows that mode as a disabled "(disabled)" option, so its history stays readable.
  - The "AI" directory view is removed.
- **No live AI provider was activated.** `GROQ_ENABLED` is still unset, and the integration test fails if any outbound `fetch` happens.
- **Historical automatically created records are untouched.** Nothing was deleted, relinked or rewritten: the dev DB still has 2 tickets, 5 completed extraction jobs and 2 conversations in `human_handling`.
- **`web/.env.example`** now documents `EXTRACTION_ONLY_MODE=true`, `WHATSAPP_EXTRACTION_ENABLED=true` and `WHATSAPP_AUTO_TICKET_ENABLED=false`. The file is ignored by git (`web/.gitignore`: `.env*`), so this edit does not show in `git status`.

### 1.2 Shell and navigation (§3)

- **Declarative, role-aware navigation.** `server/navigation.ts` defines `NAV_GROUPS`: Dashboard, My Work, Customers, Sales, Service, Marketing, Partners, Operations, Finance, Owner, Employees, Reports, Studio and Settings. Each item carries the same grant rule as the old imperative `layout.tsx` code (X-05).
  - `navigation.test.ts` keeps a verbatim copy of the old layout logic as an oracle. It asserts identical link sets for every seeded role, plus platform and technical sessions.
- **Breadcrumbs** read Organisation › Group › Page. The group is omitted when it has a single page with the same name, and deeper record paths add a "Record" crumb.
- **Workspace switcher** (profile menu). It appears only for users who hold two or more roles.
  - Choosing a workspace narrows the rail to that role's groups. It is stored in the `plu_workspace` cookie and validated against the user's own roles.
  - It never changes authorization. Hidden pages still open, forbidden pages are still denied, and a forged cookie adds nothing.
- **Global record search** (Ctrl/⌘ K, "/" or the search field) returns matching pages plus customers, contacts, leads, tickets and conversations. Each source runs through its existing list service, so every result respects the caller's record scope (X-06).
- **Notification popover** with unread badge, the 8 latest items, inline "Mark read" and a link to `/crm/notifications`, which still works (X-07).
- **Profile menu** with workspace switcher, language toggle (Arabic RTL / English), change password and sign out.
- **Shell labels in a message catalogue.** `lib/i18n.ts` replaces the hard-coded Arabic map that was in `shell.tsx`.
- **Brand fonts** are loaded with `next/font`: Fraunces for display, IBM Plex Sans for body, IBM Plex Sans Arabic for RTL. Brand tokens are Emerald #142C26, Champagne #C6AC79, Canvas #F7F7F2 and Paper #F4F1E9.

### 1.3 DataTable (§4) — the existing TanStack table, extended

`components/data-table.tsx` remains the only table system. Its two modes are both still in use: client mode on month-end and performance, server mode on customers and leads.

- **Server mode.** Search, filters, sorting, page and page size are written to the URL (`q`, `f.<column>`, `sort=col|-col`, `page`, `size`), and the server queries the whole dataset.
  - Filtering is never done over the loaded page only.
  - `lib/table-query.ts` parses the URL and maps legacy parameters (`?kind=`, `?status=`, `?department=` …) so old links keep working.
- **Header controls.** Each header has a sort icon button and a typed filter popover (text contains, any-of select, number range, date range), with `aria-sort`. A column menu offers sort ascending/descending, pin to start, move earlier/later and hide.
- **Toolbar.** It has one search box, a filter panel listing every filterable field (including filter-only fields such as assigned employee, department, pipeline and archived), saved views, columns, reset, a live record count, and the Export and Import menus.
- **Filter chips** with individual remove buttons and "Clear all".
- **Column visibility, order, pinning and resizing.** The selection checkbox stays first when data columns are pinned. Default widths leave room for the label and the three header icons.
- **Saved views** are personal and stored on the server. They save search, filters, sort, columns, order, pinning, sizing and page size. Views are named inline (no `window.prompt`), and deleting one asks for confirmation.
- **Row selection and bulk bar.** The bulk bar offers only the actions the user's grants allow. "Export selected" accepts at most 200 rows and is not offered without the export grant.
- **Row menu** (quick view, open record) and a detail drawer. Keyboard support: Enter opens the drawer, Space toggles selection, arrow keys move between rows.
- **Pager** with labelled icon buttons and a "Rows per page" select.
- **Accessibility.** Every icon control is an `IconButton` with an `aria-label` and a tooltip (`data-tip`). The browser run checks this on every page it visits.
- **Popovers** render in a portal with fixed positioning, so table scroll areas never clip them.
  - They stay inside the viewport, open toward the inline end in RTL, close on Escape or an outside click, and return focus to their trigger.
- **Select columns** display their option label ("Business" rather than `business`).

### 1.4 Export and import (§5)

- **One Export menu per page**, with these options:
  - Format: Excel (.xlsx) or CSV.
  - Records: current results, selected rows or all records.
  - Columns: visible columns or all permitted columns.
- **Export options appear only where a backend supports them.** Customers and leads use the real server routes with xlsx and csv. Month-end and performance offer only a client-side CSV of the rows already on the page. No unsupported formats are shown and there are no mock downloads.
- **Server export routes** (`/crm/customers/export`, `/crm/leads/export`):
  - They re-run the same scoped list query as the page, so row-level scope applies.
  - Custom customer fields are included only if `canReadField` allows them.
  - Requested column keys outside the permitted set are dropped.
  - Without the export grant they return 403. More than 200 ids returns 400. Responses are sent with `Cache-Control: no-store`.
- **Legacy export URLs still work.** With no new parameters, `/crm/customers/export` and `/crm/leads/export` return every authorized record with the original columns, and `?format=xlsx` returns a workbook.
  - **Changed behaviour to note:** a lead's estimated value is now written as a plain number (`1500`), not the database string (`1500.0000`).
- **CSV files** start with a UTF-8 BOM, and cells beginning with `= + - @` are guarded. Visible-column exports follow the on-screen column order, pinned columns first.
- **Shared Import entry point.** The Import menu links to the existing `/exchange/import` only when the user holds `import:commit` and write access; it always offers the empty template.
  - A user without import rights sees "Template" instead of "Import".
  - The multi-step import wizard is deferred, as the brief allows.

### 1.5 Reference pages (§6)

| Page | What changed |
| --- | --- |
| `/crm/customers` | `PageHeader` with Create customer. The old filter form and the separate CSV/XLSX links are removed. Server-mode DataTable with a typed filter for every column, filter-only assigned/department/archived, server export, "Export selected", import entry. |
| `/crm/leads` | `PageHeader` with Table/Board toggle and Create lead. The "Remember these filters" form is replaced by saved views. The legacy "Mine" row is still applied as the default and is listed read-only as "Mine (remembered filters)". Stage/status/priority selects, estimated-value range, filter-only pipeline/department/archived, server export. |
| `/owner/month-end` | `PageHeader` with "Back to payroll", the row count and a "Show all" link when the URL narrows the view. The duplicate filter form is removed; `?month=`/`?department=` links still narrow the view. Client DataTable with selection, number filters, client CSV. The row cap rose from 200 to 2000 (`OWNER_MONTH_END_LIMIT`), with a notice if it is reached. |
| `/performance` | `PageHeader` with a compact period picker and the KPI policies link. The department form field is removed; the department is now a table filter, and `?department=` still works. Client DataTable with selection, number filters, client CSV. |

### 1.6 Defects X-01 … X-08 (§8)

| Defect | Status |
| --- | --- |
| X-01 Two filter layers | Fixed on the four reference pages. Other list pages adopt the DataTable in Milestone 2. |
| X-02 Repeated export controls | Fixed on the four reference pages, same as X-01. |
| X-03 Inbox preview "No messages yet" | Fixed. `listInbox` reads the postgres-js row array directly. Covered by an integration test and the browser check. |
| X-04 AI handling modes exposed | Fixed on the backend and in the UI. Covered by an integration test and the browser check. |
| X-05 Imperative navigation, Arabic map in `shell.tsx`, flat breadcrumb | Fixed. Covered by the parity test. |
| X-06 Search only finds pages | Fixed. Scoped record search. |
| X-07 Bell is a plain link | Fixed. Popover with unread count. |
| X-08 Inconsistent headers | `PageHeader` built and adopted on the four reference pages. Finance, sales and operations tab strips (`finance-nav.tsx` etc.) are not migrated yet; deferred. |

### 1.7 Small fixes found during verification

- **Chart screen-reader table.** The hidden `sr-only` data table on charts widened `/owner/month-end` to 418 px on a 390 px phone, because tables ignore the 1 px width. It is now wrapped in an `sr-only` div (`components/charts.tsx`).
- **Off-screen popovers.** A header popover near the right edge could open past the viewport and keep repositioning itself. It is now clamped inside the viewport.
- **Popover focus return.** It now finds the trigger by its `aria-controls` id instead of reading a ref during render, which the React Compiler lint rule rejects.

---

## 2. Changed files

**New**

| File | Purpose |
| --- | --- |
| `web/src/server/navigation.ts` | `NAV_GROUPS`, `visibleNavigation`, workspaces, focus narrowing |
| `web/src/lib/nav-path.ts` | `activeItem`, `breadcrumbs` (client-safe) |
| `web/src/lib/i18n.ts` | Arabic message catalogue, `translator()` |
| `web/src/server/search.ts` | `globalSearch` over the scoped list services |
| `web/src/app/shell-actions.ts` | Search, workspace and mark-read server actions |
| `web/src/components/ui/icon-button.tsx` | Labelled icon button with tooltip |
| `web/src/components/ui/popover.tsx` | Portal popover |
| `web/src/components/page-header.tsx` | `PageHeader` |
| `web/src/lib/table-query.ts` | URL table state |
| `web/src/server/crm/list-tables.ts` | Customer/lead columns, filters, query mapping, cells |
| `web/src/server/crm/list-export.ts` | Export request parsing and xlsx/csv responses |
| `web/src/server/navigation.test.ts` | Navigation parity test (16 tests) |
| `web/src/server/whatsapp-safety.integration.test.ts` | WhatsApp safety test (4 tests) |
| `web/src/server/list-export.integration.test.ts` | Server filtering, sorting and export (4 tests) |

**Modified**

- **Shell:**
  - `web/src/app/(app)/layout.tsx`
  - `web/src/app/layout.tsx`
  - `web/src/app/globals.css`
  - `web/src/components/shell.tsx`
- **Tables and reference pages:**
  - `web/src/components/data-table.tsx`
  - `web/src/components/charts.tsx`
  - `web/src/app/(app)/crm/customers/page.tsx` and `export/route.ts`
  - `web/src/app/(app)/crm/leads/page.tsx` and `export/route.ts`
  - `web/src/app/(app)/owner/month-end/page.tsx`
  - `web/src/app/(app)/performance/page.tsx`
  - `web/src/server/crm/customers.ts`
  - `web/src/server/crm/leads.ts`
  - `web/src/server/payroll/service.ts`
- **Safety:**
  - `web/src/server/crm/features.ts`
  - `web/src/server/crm/whatsapp-tickets.ts`
  - `web/src/server/crm/inbox.ts`
  - `web/src/server/crm/ai-handling.ts`
  - `web/src/components/inbox/format.ts`
  - `web/src/app/(app)/crm/inbox/page.tsx`
  - `web/src/server/crm/whatsapp.test.ts`
  - `web/.env.example`
- **Docs:**
  - this report
  - `screenshots/m1/` (26 PNGs)
  - `m1-evidence/` (verification script and results)

**Not mine — concurrent work found in the same tree.** Between the Milestone 1 baseline (02:00) and verification, another actor added finance duplicate-resolution work, timestamped 02:20.

- New files:
  - `web/drizzle/0022_duplicate_resolution.sql`
  - `web/e2e/duplicates.spec.ts`
  - `web/src/app/(app)/finance/exceptions/duplicates/`
  - `web/src/server/finance/duplicates*.ts`
  - `web/src/server/finance/import-identity.ts`
  - `web/src/app/finance-actions.ts`
- Changed files:
  - `web/src/server/permissions.ts`
  - `web/src/server/db/schema.ts`
  - `web/drizzle/meta/_journal.json`
  - `finance/page.tsx`
  - `finance-nav.tsx`
  - `finance/controls.ts`
  - `import-workbook.ts`

I did not edit, revert or migrate any of it. Its 8 integration tests are included in the suite counts below.

---

## 3. Shared components and where they are used

| Component | Used on |
| --- | --- |
| `Shell` (rail, drawer, breadcrumbs, search, notifications, profile) | Every authenticated page via `(app)/layout.tsx` |
| `NAV_GROUPS` / `visibleNavigation` / `focusNavigation` | `(app)/layout.tsx`, global search page hits, parity test |
| `IconButton` | Shell (menu, notifications, profile), DataTable (sort, filter, column menu, toolbar, pager, row menu, chips, drawer close, view delete) |
| `Popover` | Notifications, profile menu, DataTable filters, filter panel, views, columns, export, import, row menu, column menu |
| `PageHeader` | `/crm/customers`, `/crm/leads`, `/owner/month-end`, `/performance` |
| `DataTable` server mode | `/crm/customers`, `/crm/leads` |
| `DataTable` client mode | `/owner/month-end`, `/performance`, and every page that already used the DataTable (unchanged API; new props are optional) |
| Export menu (`exportConfig`) | Server: customers and leads. Client CSV: month-end and performance. |
| Import menu (`importConfig`) | `/crm/customers` |
| `table-query` / `list-tables` / `list-export` | Customer and lead pages and their export routes |

---

## 4. Before and after screenshots

The "before" images are the Phase 2 captures in `screenshots/`, taken on the dev database. The "after" images are in `screenshots/m1/`, taken on the verification copy of the dev database (`plu_m1_verify`). That copy had 60 synthetic customers and 80 synthetic leads added, all named "Verify …", so pagination, filters and exports run against real volume.

| Area | Before | After |
| --- | --- | --- |
| Customers list | `screenshots/owner-crm-customers.png` | `screenshots/m1/owner-crm-customers.png`, `owner-crm-customers-filtered.png` |
| Export menu | — (two text links + CSV button) | `screenshots/m1/owner-crm-customers-export-menu.png` |
| Bulk selection | — | `screenshots/m1/owner-crm-customers-bulk.png` |
| Detail drawer (keyboard) | — | `screenshots/m1/owner-crm-customers-drawer.png` |
| Sales scope | — | `screenshots/m1/sales-crm-customers.png` (30 assigned of 62) |
| Leads list | `screenshots/owner-crm-leads.png` | `screenshots/m1/owner-crm-leads.png`, `owner-crm-leads-filtered.png` |
| Leads RTL | `screenshots/owner-crm-leads-rtl.png` | `screenshots/m1/owner-crm-leads-rtl.png`, `owner-crm-customers-rtl.png` |
| Month-end | `screenshots/owner-owner-month-end.png` | `screenshots/m1/owner-month-end.png` |
| Performance | `screenshots/owner-performance.png` | `screenshots/m1/owner-performance.png` |
| Inbox preview / modes | `screenshots/owner-crm-inbox.png` | `screenshots/m1/owner-crm-inbox.png`, `owner-crm-inbox-conversation.png` |
| Mobile 390 px | `screenshots/owner-crm-inbox-mobile.png` | `screenshots/m1/owner-mobile-crm-customers.png`, `-crm-leads`, `-owner-month-end`, `-performance`, `-crm-inbox`, `owner-mobile-export-menu.png` |
| Shell per role | `screenshots/owner-home.png`, `employee-home.png`, `tech-home.png` | `screenshots/m1/owner-shell.png`, `employee-shell.png`, `tech-shell.png` |
| Search / notifications / workspace | — | `screenshots/m1/owner-global-search.png`, `owner-notifications.png`, `manager-workspace-switcher.png` |

**73 vs 88 screenshots.** `capture-report.json` lists 73 role/route captures. The other 15 PNGs in `screenshots/` are extra full-page, detail, RTL and mobile captures that were never in that report. All 88 are unchanged. The 26 new images are only in `screenshots/m1/`.

The inbox screenshots show conversation text from the dev database, as the Phase 2 captures already did.

---

## 5. Verified interactions (browser)

**How it was run.**
- `node m1-evidence/verify.mjs`, with Playwright and Chromium, against `npm run dev` pointed at `plu_m1_verify`.
- Every check acts on the page and then reads an outcome: the URL, the DOM, a database row, or a downloaded file that the script saved and parsed. A screenshot alone never counts as a pass.
- Results are in `m1-evidence/verify-results.json`. Customer message text is redacted there.

**Final run: 151 of 152 checks passed.**

| Area | Passed | What was exercised |
| --- | --- | --- |
| Navigation | 32/32 | Logged in as owner, finance, sales, salesmanager, support, marketing, manager, opsmanager, employee and tech. Expanded every rail group and opened every link: each returned 200 without landing on `/denied`. Ten roles gave ten distinct link sets. |
| Route access | 12/12 | 11 out-of-scope routes redirect to `/denied` (for example employee → `/finance`, support → `/owner/month-end`, tech → `/crm/customers`). Employee → `/crm/customers/export` returns 403. |
| Shell | 10/10 | Breadcrumb present and exactly one `h1` on a nested page, for each role |
| Workspace | 7/7 | A two-role user sees the switcher; Customer support narrowed the rail from 20 links to 7. A hidden page still opens, `/owner/month-end` is still denied, "All workspaces" restores the full rail, a single-role user has no switcher, and a forged cookie adds nothing. |
| Search | 6/6 | Owner finds an unassigned customer; Ctrl+K opens search; arrow keys and Enter open the record. Sales finds an assigned customer but not an unassigned one. Finance gets no CRM records. |
| Notifications | 2/2 | The bell (labelled "Notifications, 2 unread") opens the popover with 2 items; Escape closes it and focus returns to the bell. `/crm/notifications` still renders. |
| Customers | 9/9 | 62 records counted (the database has 62). The search `q=Verify` and the Business filter give 20, matching the database. The chip appears. The descending sort's first row matches SQL. Page 2 at 10 rows per page matches SQL `offset 10` exactly. The legacy `?kind=` link works. |
| Columns | 3/3 | Hiding Phone removes the column. Pinning Email makes it sticky, with the checkbox column still first. |
| Saved views | 7/7 | Saving writes a `saved_views` row. Reload shows the default view. Applying the view restores the filter, sort and hidden column. Cancelling the delete keeps the view; confirming deletes it. The legacy "Mine" row is unchanged and listed read-only. |
| Export | 13/13 | Filtered CSV: 20 rows, all Business, BOM present, Email first as on screen, Phone omitted, in sort order. All-records XLSX: 62 rows, all permitted columns. Selected XLSX: exactly the 3 ticked customers. Legacy customer and lead URLs keep their original headers, and `?format=xlsx` returns a workbook. Lead CSV matches the value range and stage. Month-end CSV: 26 rows. Performance CSV: 10 rows. |
| Permissions | 6/6 | Sales sees 30 customers (the database has 30 assigned). Sales has no Export button, sees "Template" instead of "Import", and the forced export URL returns 403. Salesmanager has Export on leads but not on customers. |
| Leads, month-end, performance | 7/7 | Count 80. The 1000..5000 range gives 17, matching the database. Stage combines with the range. Single headers with no duplicate forms. The period picker is present, there is no department select, and `?department=` works. |
| Inbox and safety | 3/3 | Each conversation's preview equals its latest stored message. The mode select offers only `unassigned` and `human_handling`. There is no AI view. |
| Mobile 390 px and RTL | 8/8 | No page-level horizontal overflow on the 5 pages, and the export popover fits on screen. The language toggle sets `dir=rtl`, and end-aligned popovers open toward the inline end. |
| Keyboard, import, selection | 3/3 | Enter on a focused row opens the drawer. Owner sees "Import a file" and "Download empty template". The bulk bar shows "3 selected". |
| Accessibility | 10/11 | Every icon button has an `aria-label` and a tooltip, and the visited pages have no unlabeled controls. **Failure:** `/studio/columns`, the tech landing page, has permission-matrix checkboxes with no accessible name (see §8). |
| Console | 13/13 | No client errors on any visited page. This held only after migration 0022 was applied to the verification copy (see §8). |

Several early failures were problems in the script itself, not the product. Each one was diagnosed and the script fixed before the final run:
- client-side `/denied` redirects not yet finished;
- a rail accordion that hides collapsed groups;
- `window.confirm` being dismissed automatically;
- the first server action after a recompile running slower than a fixed wait.

Three failures were real product defects, all fixed in §1.7 and §1.3:
- mobile overflow caused by the chart's hidden table;
- a popover opening off-screen;
- pinned-column export order and checkbox position.

---

## 6. Test commands and results

Run from `plu/web`. Tests use `plu_test`, which is enforced by `src/test/env.ts` and by guards in the new test files.

| Command | Result |
| --- | --- |
| Baseline `npx vitest run` (before any change) | 33 files, 172 tests passed (`Temp/plu-m1/baseline-tests.txt`) |
| `npx tsc --noEmit -p .` | No errors |
| `npx eslint .` | 0 errors, 13 warnings. One warning is in my code: TanStack `useReactTable` is not compatible with the React Compiler, a library limitation that the old table had too. The other 12 are in files I did not change. |
| `npx vitest run src/server/list-export.integration.test.ts` | 4/4 passed |
| Final `npx vitest run` | **37 files, 204 tests passed**, 264 s: the 172 baseline tests, plus 24 new from Milestone 1 (16 navigation, 4 WhatsApp safety, 4 list export), plus 8 from the concurrent duplicate-resolution work |
| `node m1-evidence/verify.mjs` | 151/152 browser checks passed |

The Playwright e2e suite in `web/e2e/` was **not** run; the scripted browser verification above was run instead.

---

## 7. Permission and data-preservation checks

**Permissions.**
- Navigation parity is unit-tested for every role.
- Route access, search scope, export grants, row scope and workspace focus were checked in the browser (§5).
- Export routes re-run the scoped list queries and drop columns the user isn't permitted to see. The integration test proves that a session with read and export grants, but no tenant scope and no employee record, exports zero rows.

**Dev database `plu`.** Verification ran on a copy, and the tests run on `plu_test`.

| Check | Baseline 02:00 | Final | Result |
| --- | --- | --- | --- |
| customers / contacts / leads | 2 / 0 / 0 | 2 / 0 / 0 | unchanged |
| tickets / conversations / messages | 2 / 2 / 6 | 2 / 2 / 6 | unchanged |
| sales_invoices / current_calculations | 442 / 1326 | 442 / 1326 | unchanged |
| published formula versions | 3 | 3 | unchanged |
| saved_views (legacy "Mine" row) | 1 | 1, same filters and `column_keys` | unchanged |
| owner_payroll_rows / owner_month_end_rows | 325 / 26 | 325 / 26 | unchanged |
| users / user_roles / notifications | 12 / 12 / 2 | 12 / 12 / 2 | unchanged |
| ticket_extraction_jobs | 5 completed | 5 completed | unchanged |
| **permission_grants** | **627** | **685** | **changed, not by Milestone 1** |

- **No business rows were written during the session.** The latest `created_at`/`updated_at` in every protected table is on 2026-12-07, before the session started. The tables checked were `sales_invoices`, `formula_versions`, `customers`, `tickets`, `conversations`, `messages`, `saved_views`, `notifications`, `owner_payroll_rows`, `ticket_extraction_jobs` and `current_calculations`.
- **The baseline hashes could not be compared.** The baseline recorded md5 values for invoices and published formulas, but not the exact SQL used to produce them, and none of ten likely query forms reproduces them. The timestamp check above is used as the evidence instead.
- **Where the 58 extra permission grants came from.**
  - Milestone 1 code never writes `permission_grants`. The only writers are `db/seed.ts` and the admin directory.
  - My tests run on `plu_test`, and my browser runs used the copy.
  - The extra rows match the current `TENANT_GRANTS` except for the 2 newest duplicate-resolution grants. That is consistent with someone running `npm run db:seed` against `plu` after the concurrent change to `permissions.ts`.
  - No grant was removed.
- **Uncommitted work is preserved.** Every file in the baseline `git status` is still present. Files modified at baseline were edited in place, never reset. No migration was created, edited or applied to `plu` or `plu_test` by Milestone 1.

---

## 8. Blockers and findings

1. **Migration 0022 is not applied to the dev database.**
   - The concurrent duplicate-resolution code queries `sales_invoices.disposition`. In `plu`, which has applied 22 migrations, `/owner` and `/finance` therefore fail with `column "disposition" does not exist`.
   - This is not caused by Milestone 1. I applied 0022 only to the verification copy and left `plu` alone.
   - Whoever owns that work should run `npm run db:migrate` against `plu` when ready.
2. **Unlabeled checkboxes on `/studio/columns`.** The permission matrix rows use checkboxes with no accessible name (`name="read_owner"` etc.). The page is outside Milestone 1 and already has someone else's uncommitted edits, so I left it. The fix is to add `aria-label={\`${role} read\`}` / `write`.
3. **Verification database left in place.** `plu_m1_verify` (a copy of `plu` with synthetic data and migration 0022) is kept for inspection. Remove it with `docker exec plu-postgres psql -U plu -d postgres -c "drop database plu_m1_verify;"`.
4. **The two-role workspace check relied on a role added only to the copy.** No seeded account holds two roles, so `manager@plu.local` was given `customer_support` in `plu_m1_verify` only.

---

## 9. Acceptance checklist (08 §1) — updated

The marks are ✅ met with evidence, ◐ partly met, and ✗ not done (deferred).

**Topic 1 — Shell and navigation**
- ✅ `visibleNavigation` yields today's link set per role. Evidence: `navigation.test.ts`, plus every rail link opened per role in the browser.
- ◐ Breadcrumb Organisation › Group › Page. Record pages add a generic "Record" crumb, not the record's title.
- ◐ Workspace switcher. It narrows the rail and never changes a 200/403 result (verified). It appears for users with two or more **roles**, not two or more visible groups, because workspaces are defined per role.
- ◐ Bell unread count. It counts unread items within the latest 50 notifications, so it caps at 50. The popover marks read, and `/crm/notifications` works.
- ◐ Ctrl/⌘ K search. It covers customers, contacts, leads, tickets and conversations, scoped per user and verified for sales vs owner vs finance. **Invoices are not included yet.**
- ✅ Rail, pin, mobile drawer, RTL, skip link. All preserved; RTL and 390 px verified.
- ◐ Profile popover. It has language, workspace, password and sign out. Role chips are not added, and pinning stays in the rail footer.

**Topic 2 — Design system**
- ◐ Semantic tokens and brand fonts are added, and legacy variables still resolve. No pixel-diff against the 88 screenshots was run.
- ◐ `PageHeader` is on the four reference pages, not every page.
- ✗ `finance-nav`, `sales-nav` and `operations-nav` are still in place, because that is other actors' active work.
- ◐ Arabic: shell, navigation and search are translated and RTL layout is verified. Page bodies and table headers are still English.
- ◐ No axe run. Instead, the browser checks covered labels and tooltips on icon buttons and found no unlabeled controls on the pages visited, apart from the Studio finding.
- ✅ `prefers-reduced-motion` rule is still present.

**Topic 3 — DataTable core**
- ✅ One search box and no server filter form on the four pages. The URL carries `q`, `f.*`, `sort`, `page` and `size`; the active view is not in the URL.
- ✅ Header sort, filter and menu icons with label, tooltip and `aria-sort`.
- ◐ Typed filters: text, select, number range and date range. Faceted counts in server mode, date presets, and dedicated boolean/person filters are not built; assigned person is a select.
- ✅ Removable chips and "Clear all".
- ✅ Visibility, order, pinning and resizing saved in views. The legacy `saved_views` "Mine" row is preserved and applied, with no data loss.
- ◐ Selection and bulk bar. Export selected is limited to rows in the user's scope; rows outside it are silently left out, not reported per row.
- ✅ The row menu has only read actions (quick view, open), so there is nothing to grant-filter yet.
- ◐ Keyboard: Enter, Space, arrows, Ctrl+K and Escape. Only part of the 04 §6 model is scripted.
- ◐ Empty state with "Clear filters" and a pending state. No skeleton loader.
- ✗ Mobile card fallback. At 390 px the table scrolls inside its own frame with no page overflow, but it does not switch to cards.
- ✅ Filter parity. The list services were extended, not replaced, legacy parameters map onto the new filters, and server results equal SQL in the browser checks and `list-export.integration.test.ts`.

**Milestone 1 bug fixes**
- ✅ X-03 inbox preview.
- ✅ X-04 human handling modes only, with `setHandlingMode('ai_*')` rejected on the backend.

**Global invariants**
- ✅ G-1: the full suite passes, 204 tests.
- ◐ G-2/G-3: every rail route for 10 roles was opened, plus 11 negative routes. The full `capture-report.json` matrix with `h1` comparison was not re-run.
- ✅ G-6: verified for sales vs owner.
- ◐ G-7: no outbound fetch or message in the safety test, but no module-graph test.

---

## 10. Deferred to Milestone 2 and later (not started)

- **Milestone 2:**
  - DataTable and `PageHeader` adoption on the remaining list pages (contacts, tickets, tasks, follow-ups, finance invoices, exchange), removing their duplicate filters and exports.
  - Migrating `finance-nav`, `sales-nav` and `operations-nav` into `PageHeader` tabs.
  - The import wizard (Upload → Map → Validate → Preview → Confirm).
  - Export header profiles.
  - Per-row bulk error reporting.
  - The members/access DataTable.
  - Invoices in global search.
  - Record-title breadcrumbs.
  - Faceted counts and date presets.
  - Mobile card fallback.
  - Page-body Arabic.
  - An axe run and a pixel-diff against the 88 baseline screenshots.
- **Milestone 3:** extraction review UI (fields with source messages, confidence, human confirmation, versions), human-applied suggested actions, a re-run idempotency test, media attachments, mobile inbox filter overflow (X-12), and an approval decision on a live provider adapter.
- **Milestones 4–5:** department modules, finance, performance and owner work as listed in `07_IMPLEMENTATION_SEQUENCE.md`.
- **ERP:** entirely out of scope.
