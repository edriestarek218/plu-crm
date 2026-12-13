# PLU requirements traceability matrix

Generated 2026-12-08. It covers every business file in `data/` (see `source-profile.json` for the file list, sheet counts and classifications). Requirement IDs continue the ones in `docs/PLU_CLIENT_REQUIREMENTS_COVERAGE.md`. Statuses in that document from before this pass are superseded where this matrix says so.

## Status vocabulary

| Status | Meaning |
| --- | --- |
| Implemented and verified | Code exists and an automated test or a parity check ran and passed in this pass |
| Implemented but unverified | Code exists; no test in this pass exercised it |
| Partially implemented | Some of the acceptance criteria are met; the gap is listed |
| UI only / Backend only | Only one layer exists |
| Missing | In scope, no implementation |
| Blocked by missing data | The source data or file needed is not in `data/` |
| Requires business approval | Implementing it would mean deciding an unresolved policy or equation |
| Outside scope | ERP, archive, test-only or duplicate material |

Verification names refer to these runs in this pass:

- **V-UNIT/INT**: `npx vitest run`. 37 files and 204 tests passed (latest run, after the Duplicate Resolution work).
- **V-E2E**: `PLU_BROWSER_CHANNEL=msedge npx playwright test` on the isolated `plu_e2e` database. See `FINAL_ACCEPTANCE_REPORT.md` for the exact result.
- **V-PARITY**: `npx tsx scripts/verify-workbook-parity.ts`. It is read-only and writes `workbook-parity.json`.
- **V-ROLES**: `e2e/roles.spec.ts`. It writes `role-matrix.json` and the screenshots in `screenshots/roles/`.

## 1. Source file disposition

| File (under `data/`) | Classification | Disposition |
| --- | --- | --- |
| 01 › P&L — Finance Operations — LIVE.xlsx (7 sheets, 1 hidden) | Live rule source | Sections 3 and 7. Imports, signoff, missing invoices, chocolate, START HERE rules |
| 01 › P&L — Owner Finance & Payroll — LIVE.xlsx (6 sheets, 2 hidden) | Live rule source | Section 4. Owner Payroll, Month-End, two acceptance sheets |
| 02 › P&L — Flowers Sales Operations — LIVE.xlsx (22 sheets, 17 hidden) | Live rule source | Sections 2 and 5 |
| 02 › P&L — Mohamed — Monthly Operations Input.xlsx | Live rule source | Section 5 (tasks, missing follow-up) |
| 02 › LIVE — Flowers Private Seller Files (Abd El Rahman, Adham, Mai, Radwa, Malak) | Live, private | SP-2. Privacy is a record scope, not a copy |
| 02 › ARCHIVE / DO NOT USE / TEST COPY / TEST ONLY / Copy of … Test | Archive or test | Outside scope. Not imported |
| 03 › P&L — Events Sales Operations — NEW.xlsx (32 sheets, 24 hidden) | Live rule source | Sections 2 and 6 |
| 03 › P&L — Aya — Monthly Operations Input.xlsx | Live rule source | Section 6 |
| 03 › LIVE — Events Private Seller Files (Aya, Ethar, Malak) | Live, private | SP-2 |
| 03 › BACKUP / PRE-REPAIR / RECOVERY / TEST / SANDBOX | Archive or test | Outside scope. The SANDBOX commission sheets are read only as scenarios for commission preview |
| 04 › P&L — Marketing Operations.xlsx (23 sheets) | Live rule source | Section 8 |
| 05 › P&L — Partner Control.xlsx (2 sheets) | Live rule source | Section 9 |
| 06 › P&L — Manager Controls.xlsx (85 sheets, most hidden) | Live rule source | Section 10 |
| 06 › P&L — Ahmed Halaby — سجل التشغيل الشهري.xlsx | Live rule source | PW-1 |
| 06 › ARCHIVE / SANDBOX / TEST COPY / TEST ONLY | Archive or test | Outside scope |
| FINAL Bilingual Manuals (12 Oct and 13 Oct, DOCX and PDF, all ARCHIVE-named) | Rule documentation | Section 11 |
| Individual Seller Input — Private (6 pre-cutover archives, 1 template, 1 dummy) | Archive or template | Outside scope (SP-1) |
| JDs, KPIs & Commissions Sales & Operation Teams.docx | Management discussion draft | Section 12. Draft only: loaded as draft KPI sets and a commission preview, never active |
| catalog.demo.json | Unclear demo fixture | Outside scope |

## 2. Sales and CRM (Flowers and Events)

| ID | Source | Requirement | Implementation | Status | Acceptance criteria | Verification |
| --- | --- | --- | --- | --- | --- | --- |
| FL-1 | Flowers LIVE › Sales Lead Entry A:N | Lead with ID, channel, source note, client, salesperson, status, next follow-up, invoice no. | `leads`, `/crm/leads`, `/crm/leads/new`, custom fields through the column manager | Implemented and verified | Lead keeps imported ID, owner and status; the list filters by department and pipeline | V-E2E phase04; V-UNIT/INT crm, phase04 |
| FL-2 | Flowers LIVE › Lead Tracker G/H | Stage and close tracking | Pipelines, stage history, mandatory lost reason | Implemented and verified | Stage change is stored with history | V-E2E phase04 |
| FL-3 | Flowers LIVE › Follow-up Log | Append-only follow-up history with on-time flag | `follow_ups`, `/crm/follow-ups` | Implemented and verified | Completed after due counts as late | V-UNIT/INT phase04; follow-up KPI test (50% = 2 of 4 on time) |
| FL-4 | Lead Tracker L/M | Verified revenue and GP per lead | Finance-approved invoices joined through `crm_lead_id`; an invoice never moves a lead to Won | Partially implemented | GP is shown only from approved invoices | Live data: all 442 invoices are `awaiting_finance_review`, so no lead shows verified revenue yet |
| FL-5 | Lead Entry H (invoice no.) | Link sales, finance and manager records | `external_order_refs`, `crm_lead_id` on invoices | Implemented and verified | Order reference stays separate from finance cost | V-E2E phase09 |
| FL-6 / SP-2 | Private seller files | Seller sees only their own records | Record scope `own` for the `sales` role; department scope for managers | Implemented and verified | A sales member cannot open finance, owner, admin or operations-incident pages | V-ROLES Sales Member; V-UNIT/INT security, crm ownership |
| FL-7 | Mohamed Monthly Operations Input | Daily seller tasks, missing follow-ups | `tasks`, `/crm/tasks`, `/crm/my-work`, overdue views | Partially implemented | Tasks assignable and listed per person | Task Standards values are not defined in the source (RT-3) |
| FL-8 | Order Accuracy Log | Sales-responsibility errors | `operational_evidence` (`/sales/evidence`) and the incident log | Partially implemented | Evidence stored with review | No accuracy score: the weights are a draft (Section 12) |
| FL-9 / EV-6 | KPI Evidence, Follow-up KPI, Attendance & Handover KPI | Monthly KPI inputs | KPI engine (Section 12): automatic follow-up, conversion, CRM accuracy, task and handover measures | Implemented and verified (engine); Requires business approval (weights and targets) | Measured items score from CRM data; unmeasured items are excluded, never assumed | V-UNIT/INT performance (11 tests), scoring (6 tests) |
| FL-10 | Follow-up Action Queue | Daily worklists | `/crm/follow-ups`, `/crm/tasks` views | Implemented and verified | Due and overdue lists per person | V-E2E phase04 |
| FL-11 / EV-9 / MK-6 / MC-7 | Import-* and feed sheets | Copies between workbooks | One shared database | Outside scope (duplication) | — | — |
| FL-12 | Malak hidden › Flowers Subscription Interest | Refill and subscription interest | — | Missing | Interest flag and next action on a lead | Not implemented: needs a field definition from the client (offered or interest values) |
| FL-13 | Manual: Malak has no individual Flowers target | Do not target Malak for Flowers | Targets are per employee and require owner approval | Requires business approval | — | Not enforced by name: names are not hard-coded into authorization |
| EV-1 | Events NEW › Lead Entry, Tracker | Central and private event leads | Same `leads` table, Events department | Implemented and verified | — | V-E2E invoices (Events separation), phase04 |
| EV-2 | Events Follow-up, Contact History | Contact history | `follow_ups`, notes, conversations | Implemented and verified | — | V-E2E phase05 |
| EV-3 | Event Handover & Closure | Closure evidence | `operational_handovers`, `/sales/handover`; feeds the handover KPI | Partially implemented | Handover pending or complete with a note | "Payment confirmed" is finance evidence, not a handover field |
| EV-4 | Event Date Change Control (15 cols); Aya Date Change Control | Request, conflict check, approve, calendar confirmation | `event_date_changes`, `/operations/date-changes`. Statuses copied from the workbook: AVAILABLE, CONFLICT — DO NOT CONFIRM, BLOCKED — DATE CONFLICT, ACTION REQUIRED, CONFIRMED, REJECTED. Evidence required; the requester cannot decide | Implemented and verified | A conflicting date cannot be approved; the requester cannot approve; confirmed dates block later requests | V-UNIT/INT performance "blocks a date change…"; V-ROLES Ops Member (screenshot) |
| EV-5 | Operational Incident Log (15 cols) | Incident with KPI cap | `operational_incidents`, `/operations/incidents`. Cap: Minor 100%, Major 70%, Critical 0%, only when preventable and substantiated; counts after manager verification; the reporter cannot verify | Implemented and verified | A cap applies only to a verified, preventable, substantiated incident | V-UNIT/INT performance "applies the incident KPI cap…"; scoring tests |
| EV-7 | Event Selector LIVE | Unknown purpose | — | Blocked by missing data | — | The sheet's purpose is not documented |
| EV-8 | Finance › Ossos Events Import | Events invoices | Shared `sales_invoices` | Implemented and verified | 17 of 17 rows match the workbook | V-PARITY Events |
| IM-3 | Seller `My Target` | Seller target and achievement | `/sales/targets`: employee and department pickers, type list, versioned drafts, approval needs `sales.targets:approve` (owner). Approved Sales or Revenue targets feed the individual and team target KPIs | Implemented and verified | An out-of-scope employee is rejected; a manager can draft but not approve | V-UNIT/INT performance "limits target employees…"; V-ROLES Sales Manager targets screenshot |

## 3. Finance Operations

| ID | Source | Requirement | Implementation | Status | Acceptance criteria | Verification |
| --- | --- | --- | --- | --- | --- | --- |
| FN-1 | Finance LIVE › Ossos Flowers Import A:O | Invoice import, duplicate, GP and status (EQ-FIN-DUP-001, EQ-FIN-GP-001, EQ-FIN-STATUS-001) | `sales_invoices`, `current_calculations`, `/finance/invoices` | Partially implemented, defect found | Every workbook row exists, and its K/L/M equal PLU | V-PARITY: GP matches on all 425 stored rows. **Defect:** the workbook has 427 rows, and two duplicate rows (second copies of #INV-26-2292 and #INV-26-2261) were skipped by the one-off migration script. PLU therefore shows duplicate count 1 and status MISSING LEAD ID or READY where the workbook shows DUPLICATE INVOICE; the Flowers invoice amount total is 7,848.00 lower (rows 426 and 428: 4,588 + 3,260) and the calculated GP total 4,694.82 lower. The migration script now matches by source fingerprint (department + invoice number + the Ossos columns), never by sheet row; a dry run against a copy of live lists exactly the two rows it would insert. Restoring them on live needs your approval (Decision D-1, plan in `DUPLICATE_RESOLUTION_LIVE_PLAN.md`); once restored, both groups appear in Duplicate resolution as unresolved and blocked until Finance decides with evidence |
| FN-10 | Finance LIVE › duplicate handling (K column, Signoff "DUPLICATE OSOSS INVOICE") | Permanent duplicate-invoice workflow | `/finance/exceptions/duplicates`; `invoice_duplicate_groups`, `invoice_duplicate_events`, `sales_invoices.disposition`; `server/finance/duplicates.ts`; grant `finance.duplicates:resolve` (owner, finance) | Implemented and verified (isolated DBs) | Every source row preserved with provenance; copies compared side by side with differing fields highlighted; exactly one valid copy, others superseded or void, or left unresolved with a note; reason and evidence mandatory; full history; unresolved groups and void/superseded copies cannot be approved; void/superseded copies excluded from verified totals, finance counts, owner overview, target KPIs and commission preview; resolution supersedes earlier approvals so the valid copy needs a separate approval; raw imported, excluded, blocked, eligible and verified totals shown separately; EQ-FIN-DUP-001 unchanged | V-UNIT/INT finance/duplicates (8 tests); V-E2E duplicates.spec (finance resolves, sales denied) |
| FN-11 | Finance LIVE › repeated Ossos uploads (START HERE rule "Replacing an Ossos export") | Safe re-import | `server/finance/import-identity.ts`: sha256 fingerprint of the Ossos columns A–J; `commitImport` and `migrate-live-workbooks.ts` match on it | Implemented and verified | Reordered workbook and inserted rows change nothing; a single changed row is a revision (audited, approval superseded); a repeated number or a second stored copy is stored as a new copy, never an update | V-UNIT/INT finance/duplicates "import identity" (3 tests); foundation re-import test still passes |
| FN-1b | Ossos Events Import | Same equations | Same | Implemented and verified | — | V-PARITY: 17 of 17 rows match on duplicates, GP and status; amount 824,008 matches |
| FN-2 | Ososs Chocolate Import A:H | Chocolate lines, line total, boxes and trays | `/finance/chocolate`; `chocolateLineTotal`, `chocolateBoxesTraysRevenue` in the payroll engine | Implemented and verified (engine) | Line total = qty × net sales; never added to invoice GP | V-UNIT/INT payroll engine (9 tests) |
| FN-3 | Ososs Orders Import (hidden) | Stacked view | Department filter on one ledger | Outside scope (duplication) | — | — |
| FN-4 | Finance Signoff — LIVE | Explicit finance completion | `/finance/signoff`, `finance_approvals` | Implemented and verified | Approval is explicit; READY is not approval | V-E2E phase07. **442 awaiting review checked (read-only, 2026-12-08):** the Signoff sheet is a Google IMPORTRANGE/FILTER spill of 51 exception rows (33 MISSING OSOSS INVOICE, 6 LEAD ID MISMATCH, 6 SALES / OSSOS REVENUE MISMATCH, 4 MISSING OSOSS LEAD ID, 2 DUPLICATE OSOSS INVOICE); its "Finance Reviewed?" and "Finance Resolution / Notes" columns are empty on all 51 rows, and no other sheet in either workbook records a per-invoice approval (Owner Month-End holds department aggregates only). So the 442 `awaiting_finance_review` rows reflect the client's recorded state — no historical approval existed to migrate; nothing was dropped |
| FN-5 | Missing Invoice Control | Expected versus received | `/finance/missing-invoices`, `/finance/reconciliation` | Implemented and verified | — | V-E2E phase07 |
| FN-6 | Finance Exceptions | Exception queue | Four rules (duplicate, missing lead, incomplete costs, negative GP), `/finance/exceptions` | Partially implemented | — | Lead mismatch and revenue mismatch rules come from the Google spill (MS-4); Blocked by missing data |
| FN-7 | START HERE — Finance (hidden) | Import and signoff rules | Rules 1–13 in `BUSINESS_RULES.md` | Partially implemented | — | The completion-date rule conflicts with the day-25 cycle formula (D10): Requires business approval |
| FN-8 | Manuals: cash, inventory, closing accuracy | — | Evidence references only | Outside scope (ERP) | — | — |
| FN-9 | — | Finance trends | `/finance/reports` | Implemented and verified | — | V-E2E phase07 |
| FN-SEC | Rule: Finance must not see confidential payroll | Finance has no payroll access | `owner.payroll` granted only to owner | Implemented and verified | Finance is denied `/owner/payroll` and `/owner/month-end` | V-ROLES Finance |

## 4. Owner Finance and Payroll

| ID | Source | Requirement | Implementation | Status | Acceptance criteria | Verification |
| --- | --- | --- | --- | --- | --- | --- |
| OF-1 | Owner Payroll — LIVE A:Q | Owner-only payroll register with status, final payroll and owner approval | `/owner/payroll`, `payroll/service.ts`, `payroll/engine.ts` (live formulas EQ-PAY-002/003/004) | Implemented and verified | Engine equals the workbook row by row | V-PARITY: status 325 of 325; final payroll 324 match and 0 mismatch (row 49 has no cached workbook result); owner approval 324 match and 0 mismatch (the same row has no formula in M) |
| OF-1b | Imported versus calculated | Distinguish stored imported values from engine results | Parity report compares stored values and live engine values separately | Implemented and verified | — | `workbook-parity.json`, Owner Payroll section: `finalPayroll`, `status` and `ownerApproval` compare stored imported values with the workbook; `engineVsWorkbook` compares values the PLU engine recalculates. Each section has a `provenance` note |
| OF-2 | Owner Month-End — LIVE A:N | Month-end view | `/owner/month-end`: imported values in an advanced table, a target-versus-revenue chart, and a "Value source: Imported" column | Implemented and verified | Target, revenue, variable pay and achievement equal the workbook | V-PARITY: 26 of 26 rows match; achievement re-derived matches 26 of 26 |
| OF-2b | Month Locked?, Owner Approved? (month-end) | Lock and approve a month in PLU | Imported values only | Missing | Owner can lock a month, and locked months do not recalculate | Not implemented in this pass: needs the D10 cycle decision (which day closes a month) |
| OF-3 | Import — Payroll Source / Month-End Source | External caches | — | Outside scope (external IMPORTRANGE, MS-4) | — | — |
| OF-4 / AT-1 | Acceptance Test — Backend Payroll (6), Full Company (10) | Payroll gate scenarios | `calculateAcceptancePayroll`, `calculateCompanyGateStatus` | Implemented and verified | All scenarios match | V-PARITY: Backend 6 of 6 (multiplier, bonus, final payable, status); Full Company 10 of 10 |
| OF-5 | Payroll is owner-only | Confidentiality | `owner.payroll` only for owner; payroll employees are `confidential` and excluded from scorecards and target pickers | Implemented and verified | No other role opens payroll; a new account the owner creates does not get payroll | V-ROLES (all 11 roles); owner demo checks "read · payroll" is absent |

## 5. Commission (draft policy)

| ID | Source | Requirement | Implementation | Status | Acceptance criteria | Verification |
| --- | --- | --- | --- | --- | --- | --- |
| CM-1 | JDs docx §3.1–3.3; SANDBOX commission sheets | Commission simulation | `compensation/preview.ts`, `/me/commission`; draft rate tables in `crm/commission.ts` | Implemented and verified (as preview) | Labelled draft; never written to payroll; needs an approved target | V-UNIT/INT commission (14), preview (3) |
| CM-2 | §3.5 Commission controls | Transfer approved commission to payroll | — | Requires business approval | — | Policy is a draft. "Do not automatically transfer draft commission calculations into payroll" |
| MC-5 | Manager Controls › Payout Rules, Employee Payout Summary | Payout rules | — | Requires business approval | — | Same draft status |

## 6. Operations

| ID | Source | Requirement | Implementation | Status | Acceptance criteria | Verification |
| --- | --- | --- | --- | --- | --- | --- |
| OP-1 | JDs docx §4 (one integrated operations team) | Operations workspace | `/operations` overview, incident log, date changes; roles Operations Manager and Operations Member | Implemented and verified | Both roles land on `/operations`; neither opens finance or payroll | V-ROLES Ops Manager and Ops Member |
| OP-2 | §4.4 Order-to-closure workflow | Handover tracking | `operational_handovers` and the handover KPI | Partially implemented | — | The production and warehouse steps are ERP (PW-2) |
| OP-3 | §5 Operations KPIs | KPI set | Draft set `operations_shared`; documentation maps to the recorded-handover measure, the rest are manual | Implemented and verified (as draft); Requires business approval | — | V-UNIT/INT performance |

## 7. Employee performance and KPIs

| ID | Source | Requirement | Implementation | Status | Acceptance criteria | Verification |
| --- | --- | --- | --- | --- | --- | --- |
| KP-1 | JDs docx §2.2, §2.3, §5 | Role KPI definitions | `kpi_sets` and `kpi_items`, versioned (draft → in_review → approved → active → retired); weights must total 100 | Implemented and verified | Weights validated; one active version per code | V-UNIT/INT performance workflow test; V-E2E "KPI drafts load as draft" |
| KP-2 | — | Automatic measurement | `performance/metrics.ts`: individual and team target, follow-up compliance, conversion, new qualified leads, CRM accuracy, task completion, handover completion | Implemented and verified | Real CRM counts; no data means the item is excluded | V-UNIT/INT: follow-up 50%, conversion 33.33%, CRM accuracy 50%, score 81.25 on 20% measured weight |
| KP-3 | — | Weighted scorecard, coverage, cap | `scoreCard`: achievement capped at 100%, measured weight reported, incident cap applied | Implemented and verified | Only an active set produces an official score | V-UNIT/INT scoring |
| KP-4 | §6 Performance rhythm | Snapshot and review | `kpi_snapshots`: record (active sets only, not your own), a second person reviews | Implemented and verified | Self-record and self-review blocked | V-UNIT/INT performance |
| KP-5 | — | Team and individual views | `/performance` (scope tenant, department or own, with an advanced table and chart), `/performance/[employee]`, `/me/performance` | Implemented and verified | Sales manager sees their department; members see themselves | V-ROLES screenshots; V-E2E advanced table test |
| KP-6 | §8 Approval points | Activate the KPI policy | — | Requires business approval | Owner approves, then activates | Draft sets load on request and are never activated automatically. Targets are null until the business sets them |
| MC-3 | Manager Controls › Backend KPI Matrix and Thresholds; 110% and 120% exceptions | Backend scoring above 100% | — | Requires business approval | — | PLU caps item achievement at 100% (Decision D-3) |
| MC-9 | Manual: manager KPI separate from personal sales reward | Keep rewards separate | KPI set chosen per role; commission preview is per person | Partially implemented | — | Needs approved sets |

## 8. Marketing

| ID | Source | Requirement | Status | Note |
| --- | --- | --- | --- | --- |
| MK-1 | Lead Registry, Attribution Queue | Attribution review | Implemented and verified | `lead_attributions` and the Lead registry on `/marketing`: one marketing-verified source per lead with campaign, channel, paid or organic, and required evidence. The automatic triage suggestions from the Google sheet are not reproduced (MS-4). V-UNIT/INT marketing-partners |
| MK-2 | Campaign & Source, Campaign Spend | Campaigns and spend | Implemented and verified | `marketing_campaigns` (client Campaign ID, channel, paid or organic, budget) and `marketing_spend` (monthly actual spend with evidence). Finance verifies spend; whoever entered it cannot verify it, and verified spend is closed. Cost per lead = verified spend ÷ verified attributed leads, blank until both exist. The source tabs are empty templates, so nothing was imported. V-UNIT/INT marketing-partners; V-E2E "marketing spend needs finance verification…" |
| MK-3 | Marketing KPI Evidence | Marketing KPIs | Requires business approval | No marketing KPI set in the JDs document |
| MK-4 | PR — Opportunities, Deliverables | Trackers | Missing | Not built. Deliverables can be tracked as tasks today; a dedicated PR tracker was not built in this pass |
| MK-5 | 2027 plans and budget | Planning | Outside scope | Documentation |

## 9. Partner Control

| ID | Source | Requirement | Status | Note |
| --- | --- | --- | --- | --- |
| PC-1 | Lead Entry "Collaboration Gift Attached?" | Gift flag | Partially implemented | Can be added as a custom lead field through the column manager; no case is created automatically |
| PC-2 | Partner Control (26 cols) | Partner case with named confirmations | Implemented and verified | `partner_cases`, `/partners`. The named confirmers in the sheet map to grants, not names: coordination (`partners.coordination`, Sales Manager), finance handover (`partners.finance`, Finance), warehouse handover (`partners.warehouse`, Operations). Reconciliation comes last and must be confirmed by someone other than the finance confirmer. Lead ID is filled from the finance invoice; due at month end; closes only with four confirmations and no open exception. The growth columns (Y–Z) belong to PC-3. V-UNIT/INT marketing-partners; V-E2E |
| PC-3 | Growth Opportunity Pipeline | Separate pipeline | Requires business approval | Whether a partner opportunity is a lead is unresolved |

## 10. Manager Controls

| ID | Source | Requirement | Status | Note |
| --- | --- | --- | --- | --- |
| MC-1 | Manager Lead Review, Record Verification, Manager Approval | Manager review before finance | Partially implemented | Department-scoped manager and sales-manager roles; incident verification and date-change decisions need a second person. There is no dedicated record-verification queue |
| MC-2 | Monthly Sign-off, Manager Input — * | Monthly manager confirmation | Blocked by missing data | `07 Individual Monthly Results` is missing (MS-1) |
| MC-4 | Month-End Control, Closed Months | Period close | Requires business approval | D10 cycle conflict |
| MC-6 | Seller Task Control, Daily Evidence Register | Task evidence | Partially implemented | Generic tasks and evidence |
| MC-8 | ARCHIVE TEST, Acceptance Test — Managers | Tests | Outside scope | — |

## 11. Manuals, hidden sheets and reference lists

| ID | Requirement | Status | Note |
| --- | --- | --- | --- |
| BM-1 | Bilingual UI | Partially implemented | RTL layout and Arabic navigation labels, including the new Operations workspace; page bodies are English |
| BM-4 | Role KPI tables in manuals 02–08 | Requires business approval | Same as KP-6 |
| BM-6 | In-app help | Missing | — |
| HC-1…HC-5 | Hidden sheets | Implemented and verified (Finance and Owner hidden sheets in V-PARITY); others inventoried | The parity script reads hidden sheets directly |
| RT-1 | Controlled values | Partially implemented | Incident types and severities copied from the workbook lists |
| RT-2 | Payout Rules, KPI thresholds | Requires business approval | — |

## 12. Draft policy document (JDs, KPIs & Commissions)

The document is a management discussion draft. PLU loads it as:

- three draft KPI sets: Sales Executive, Sales Team Leader and Operations, with weights totalling 100 and targets left empty;
- a commission preview labelled draft.

Neither changes payroll or produces an official score until the owner approves and activates a set. The JD sections name people, and authorization uses roles only, never names.

## 13. Administration and security (specification sections)

| ID | Requirement | Implementation | Status | Verification |
| --- | --- | --- | --- | --- |
| AD-1 | Owner creates an account, links an employee, team and manager, assigns and delegates roles, sees effective permissions | `/admin/access` | Implemented and verified | V-E2E owner demo (create → place → add role → effective permissions → first sign-in forces a password change → access limited → suspend → sign-in blocked) |
| AD-2 | Owner cannot grant technical privileges | `technicalResource` gate; roles assignable only if the owner holds every grant | Implemented and verified | V-ROLES Owner denied `/studio/equations`; V-UNIT/INT access-admin |
| AD-3 | Role workspaces and landing pages | `landingFor` | Implemented and verified | V-ROLES: each of 11 accounts lands on its workspace |
| AD-4 | Tenant isolation (RLS) | `withTenant`, forced RLS on all new tables | Implemented and verified | V-UNIT/INT security |
| UI-1 | Advanced tables: filter, sort, paging, column visibility, resize, order, pin, saved views, drawer, CSV | `components/data-table.tsx` on customers, leads, scorecards, month-end and marketing campaigns; saved views per user in `saved_views` | Implemented and verified | V-E2E "advanced table…"; V-UNIT/INT "keeps saved table views personal…" |
| UI-2 | Charts and drill-down | `components/charts.tsx` on owner overview, sales, scorecards, month-end; table rows open a detail drawer that links to the full record | Implemented but unverified (visual) | Screenshots in `screenshots/roles/` |
| UI-3 | Loading, empty and error states | `loading.tsx`, `error.tsx`, `not-found.tsx`; table empty state with "Clear filters" | Implemented and verified | V-E2E |
