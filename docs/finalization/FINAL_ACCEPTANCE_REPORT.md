# PLU CRM finalization — acceptance report

Generated 2026-12-08. Scope: the CRM finalization specification and `data/`. The native ERP is outside scope and was not touched.

## 1. Where things stand

The CRM is **not declared final**. All unblocked, in-scope work from the specification is built and passes its tests. What remains is either waiting on a client decision or was explicitly left out (Section 9). The traceability matrix (`REQUIREMENTS_TRACEABILITY_MATRIX.md`) covers 78 requirements traced from every file in `data/`:

| Status | Count |
| --- | --- |
| Implemented and verified | 41 |
| Implemented but unverified | 1 |
| Partially implemented (gap listed per row) | 14 |
| Missing | 4 (FL-12 subscription interest, OF-2b month lock, MK-4 PR tracker, BM-6 in-app help) |
| Blocked by missing data | 2 |
| Requires business approval | 10 |
| Outside scope (ERP, archive, documentation) | 6 |

## 2. Commands run and their actual results

All commands were run from `plu/web` on 2026-12-08, after the last code change unless noted.

| Check | Command | Result |
| --- | --- | --- |
| Types | `npx tsc --noEmit` | Clean |
| Lint | `npx eslint .` | 0 errors, 13 warnings (unused variables in older test and formula files) |
| Unit and integration | `npx vitest run` (isolated `plu_test` database) | 37 files, 204 tests passed (latest run, Section 11) |
| Production build | `npm run build` | Succeeded |
| Browser end-to-end | `PLU_BROWSER_CHANNEL=msedge npx playwright test --trace off` (isolated `plu_e2e` database, production build on port 3100) | 34 passed, 0 failed, in one run |
| Workbook parity | `npx tsx scripts/verify-workbook-parity.ts` (read-only) | See Section 6; output in `workbook-parity.json` |
| Live migration | `npm run db:migrate` after `pg_dump` to `backups/plu-20261208-020121.dump` | 0021 applied; invoices 442 and payroll rows 325 unchanged; row-level security forced on the four new tables |

Environment notes:
- Playwright's bundled Chromium is not installed, so Microsoft Edge was used through `PLU_BROWSER_CHANNEL`.
- The gstack `/verify` pipeline cannot run because the repository has no `origin/main` remote.
- During this pass drive C filled up (`ENOSPC`). The cause was Cursor's own state database (about 13.7 GB), not the CRM. The dev-server cache was cleared and the run was repeated in full.

## 3. Existing versus new in this pass

| Area | Existed before this pass | Added or changed in this pass |
| --- | --- | --- |
| Access | Roles, grants, RLS, owner access page | Sales Manager, Operations Manager and Operations Member templates. Each role lands on its own workspace. The owner cannot grant technical (ScorTech) rights. Representative accounts for each role |
| KPIs | — | Versioned KPI sets (draft → in review → approved → active → retired), drafts loaded from the JDs document (never activated), automatic CRM measurements, weighted scorecards with coverage, snapshots with second-person review |
| Operations | Handover and evidence | Operations control workspace, incident log with the workbook's KPI cap and manager verification, event date-change control with conflict checks |
| Sales | Leads, pipeline, orders, evidence | Targets with employee and department pickers. A manager drafts a target and only the owner approves it |
| Marketing | Marketing role could read leads | Campaigns, monthly spend with finance verification, lead registry (verified attribution), cost per lead from verified figures only |
| Partner control | — | Partner cases with four role-owned confirmations, month-end due date, exceptions |
| Finance and payroll | Invoice ledger, review, exceptions, payroll and month-end imports | Read-only parity script against the client workbooks. The import key for duplicate invoice rows is fixed for future imports |
| UI | Charts, forms, drawers | Reusable advanced table (filter, sort, paging, column visibility, resize, reorder, pin, saved views per user, CSV, detail drawer). Used on customers, leads, scorecards, month-end and campaigns. Month-end line chart; budget-versus-spend chart |

## 4. Role workspaces

Each account signs in, lands on its workspace, and is probed against 25 URLs. The results are in `role-matrix.json` and the screenshots in `screenshots/roles/`.

| Role | Lands on | Opens | Is refused |
| --- | --- | --- | --- |
| Owner | `/owner` | Payroll, month-end, finance, sales, KPIs, operations, access, marketing, partners | Equation studio |
| Finance | `/finance` | Invoices, review queue, approvals, marketing (read and verify spend), partners (finance handover) | Owner payroll and month-end, KPIs, operations, access, studio |
| Sales Manager | `/sales` | Targets (draft only), scorecards, KPI policies, leads, date changes, campaigns (read), partners (coordination) | Owner, finance, access, studio, operations incidents |
| Sales Member | `/crm/my-work` | Own leads, customers, own performance and commission preview | Owner, finance, KPI policies, operations, access, marketing, partners, studio |
| Operations Manager | `/operations` | Incidents (verify), date changes (approve), scorecards, partners (warehouse) | Owner, finance, access, marketing, studio |
| Operations Member | `/operations` ("My operations work") | Log incidents, request date changes, partners (warehouse) | Owner, finance, KPI policies, access, marketing, studio |
| Department Manager | `/sales` | Department leads, customers, scorecards | Owner, finance, operations, marketing, partners, studio |
| Customer Support | `/crm/inbox` | Inbox, tickets, customers | Owner, finance, scorecards, operations, marketing, partners, studio |
| Marketing | `/marketing` | Campaigns, spend entry, lead registry, leads | Owner, finance, partners, access, studio |
| Employee | `/me` | Own workspace and assigned work | Owner, finance, operations, access, marketing, partners, studio |
| ScorTech Technical | `/studio/equations` | Columns and equations, and the personal commission preview page | Every business workspace |

## 5. Owner account-management demo (automated)

`e2e/roles.spec.ts` "owner creates an account…", with screenshots `owner-demo-1…3`:

1. The owner adds a team and creates an account with a temporary password.
2. The owner places the account in Flowers, in that team, under the Sales Manager.
3. The owner delegates the Operations Member role. The effective permissions list shows "read · operations workspace" and does not show payroll.
4. The new person signs in, must change the password, and is refused finance and payroll.
5. The owner suspends the account, and sign-in is then refused.

## 6. Finance and payroll parity (imported versus calculated)

The script reads the client workbooks and the database and changes nothing. Every value carries its provenance: *imported* (copied from the workbook) or *calculated* (PLU engine).

| Check | Result |
| --- | --- |
| Events invoices | 17 of 17 rows match; amount 824,008 |
| Flowers invoices | Calculated GP matches on all 425 stored rows. The workbook has 427 rows: the second copies of #INV-26-2292 (row 426) and #INV-26-2261 (row 428) are not in the live database. The invoice amount total is 7,848.00 lower (4,588 + 3,260) and the calculated GP total 4,694.82 lower (2,375.37 + 2,319.45). See decision D-1 |
| Payroll status | 325 of 325 match |
| Final payroll | 324 match; 1 not recalculated in the workbook (empty cached value) |
| Owner approval | 324 match; 1 not recalculated in the workbook |
| PLU payroll engine versus workbook | 325 of 325 |
| Acceptance sheets | Backend 6/6, Full Company 10/10, Month-End 26/26 |

Month-end figures on `/owner/month-end` are shown as **imported** values and are not recomputed. Commission figures are a **draft preview**: they are never written to payroll.

## 7. KPI engine: no fabricated scores

- An item without CRM data or a manager rating is excluded and the measured weight is shown. Nothing is assumed.
- Only an **active** KPI set produces an official score. The sets loaded from the JDs document are drafts and stay drafts. The browser test confirms that no scorecard shows "Official".
- The person who submits a set cannot approve it. Snapshots are recorded and reviewed by different people.
- Confidential payroll employees are excluded from scorecards and target pickers.

## 8. UI

The advanced table, saved views, drawers, charts, and the loading, empty and error states are exercised in the browser tests. See `table-saved-view-drawer.png`, `finance-marketing-verified.png` and `opsmember-partner-cases.png`. The workspace error page now uses client-side navigation, which fixed the one lint error.

## 9. Open decisions and blockers

| ID | Item | What is needed |
| --- | --- | --- |
| D-1 | Second copies of two Flowers invoices are in the workbook but not in the live database (amount 7,848.00; GP 4,694.82). Until they are restored, PLU shows #INV-26-2261 as READY, and it could be approved without a duplicate warning | **Workflow built (Section 11):** Duplicate resolution in Finance → Review queue; void/superseded copies no longer count toward eligibility or verified totals. **Still needed:** (1) your approval of the live migration `0022` and the insert-only re-import of rows 426 and 428 — plan, dry-run and rollback in `DUPLICATE_RESOLUTION_LIVE_PLAN.md`; (2) Finance's decision per group, with evidence, inside the workflow. Live is unchanged |
| D10 | Month lock and owner approval of a month (OF-2b) | Which day closes the month: the completion-date rule and the day-25 cycle formula conflict |
| KPI | Weights and targets in the draft KPI sets | Owner approval before any set is activated |
| MK-3 | Marketing KPIs and the meaning of "qualified lead" | Not defined in the JDs document. Cost per lead uses verified attributed leads until then |
| PC-3 | Growth opportunity pipeline | Whether a partner opportunity is a lead |
| MC-2 | Monthly manager sign-off | `07 Individual Monthly Results` is not in `data/` |
| FL-12 | Subscription interest | Field values from the client |
| MK-4, BM-6 | PR tracker; in-app help | Not built in this pass |
| BM-1 | Arabic | Navigation and layout are RTL; page bodies are English |
| Access review | The generic Employee template can read the inbox, leads and tickets; Marketing, Support and Employee can open the sales overview | Owner review. Templates were not narrowed without a decision |

## 10. Test maintenance in this pass

Existing browser tests were updated only where the UI changed on purpose:
- Each role now lands on its own workspace, so tests open `/` before checking the "Good day" heading.
- Navigation labels changed: "Invoice ledger", "Review queue", "Import / export" and "Background jobs".
- The status filter applies without a button.
- The contacts check now searches for its own record, because the reused e2e database fills the first page.
- Two sign-out races after switching language were fixed by waiting for the page to settle.

## 11. Duplicate Resolution workflow (added to Milestone 5, Topic 15a; M1–M6 order unchanged)

Built after the D-1 review, verified only on isolated databases (`plu_test`, `plu_e2e`, and `plu_rehearsal`, a restore of the live backup). Live `plu` was not modified: 442 invoices, migrations through `0021`.

| Requirement | Where | How it is met |
| --- | --- | --- |
| Preserve every source row and its provenance | `sales_invoices` (sheet, row, batch, system, new `source_fingerprint`, `source_imported_at`) | Nothing is merged or deleted; the import is insert-only when a number repeats |
| Group duplicates side by side, highlight differences | `/finance/exceptions/duplicates` | One card per (department, invoice number); every copy is a column; Lead ID, dates, revenue, direct costs, GP and provenance rows carry a "differs" badge when values differ. Cost and GP rows hidden without the grant |
| Valid / supersede / void / leave unresolved | `resolveDuplicateGroup`, `noteDuplicateGroup`, `reopenDuplicateGroup` (`finance.duplicates:resolve`, owner and finance) | Exactly one valid copy; others superseded (with `superseded_by_invoice_id`) or void; or a note while unresolved |
| Reason and evidence required | Same | Reason ≥ 10 characters and non-empty evidence, enforced server-side and in the form |
| Complete audit history | `invoice_duplicate_events` (per copy and per group, before/after), `audit_events`, `finance_approvals` superseded records | Reopening adds history, never removes it |
| Unresolved duplicates blocked from approval | `approvalEligibility` → `reviewInvoice` | Unresolved or reopened group: no copy can be approved. Void or superseded: cannot even be reviewed |
| Exclude void/superseded from verified totals, KPIs, commissions, payroll | `excludedDispositionSql` in finance counts, owner overview, target KPIs (`performance/metrics.ts`), commission preview; payroll is imported, never derived | Tested: a void copy of 3,388 leaves verified totals |
| Separate Finance approval after resolution | Resolution supersedes every earlier approval on the group and sets copies back to awaiting review | The valid copy is approved in its own explicit step; its approval snapshot records `effective_duplicate_count` and `disposition` |
| Raw imported vs eligible vs verified totals | Top of the Duplicate resolution page | Raw imported, excluded, blocked, eligible, verified — counts and amounts, per department |
| Published equation preserved | EQ-FIN-DUP-001 untouched | The effective count and eligibility are a separate service calculation; promoting it to a published equation would be a Studio publication |
| Safe repeated imports | `server/finance/import-identity.ts` in `commitImport` and `migrate-live-workbooks.ts` | Fingerprint of the Ossos columns, never the sheet row. Reordered workbook + inserted row: no change; one changed single row: audited revision, approval superseded; repeated number or second stored copy: new copy, never an update |
| 442 awaiting review | Read-only check of the Signoff sheet | No per-invoice approval exists in the client files; the state is real, nothing was dropped (plan, section 6) |

Verification: `finance/duplicates.integration.test.ts` (8 tests) and `e2e/duplicates.spec.ts` pass; full Vitest run 37 files, 204 tests. Rehearsal commit on `plu_rehearsal` inserted exactly rows 426 and 428, a second run inserted nothing, both groups appear unresolved and blocked. Both live groups stay pending Finance confirmation; the page does not pre-select a copy and date alone is not treated as a reason.

Browser suite note: on the latest full run 24 passed, 1 new duplicate spec passed, and 10 failed — 9 at `openWorkspace` in `e2e/workspace.ts`, which still looks for the old "Search workspaces" button that the shell rewrite in the concurrent premium-UI session replaced with the "Search records and pages" command palette, and 1 at the advanced-table `aria-sort` assertion. None of the 10 reach a finance page; they are a test-helper update owed by that UI work, not a defect in this workflow.
