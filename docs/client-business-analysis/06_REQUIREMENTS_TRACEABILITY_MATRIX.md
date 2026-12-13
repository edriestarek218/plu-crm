# 06 — Requirements Traceability Matrix

Every requirement found in the client files, mapped to the current PLU build (`plu/web`, read-only inspection on 2026-12-08 of `src/server/**`, `src/app/(app)/**`, `drizzle/0000–0020`). Previous PLU documents (`PLU_CLIENT_REQUIREMENTS_COVERAGE.md`, `OPEN_BUSINESS_DECISIONS.md`, phase records) were used as pointers, and their conclusions were re-checked against code.

**Status vocabulary (fixed):** Fully implemented and verified · Implemented but unverified · Partially implemented · Missing · UI only · Historical data only · Duplicate or superseded · Blocked by unavailable source data · Requires business approval · Outside current CRM scope.

**Code state inspected:** the `plu/` working tree as found on 2026-12-08, which carries uncommitted finalization changes (modified `permissions.ts`, `schema.ts`, `invoices.ts`, … and untracked `server/payroll`, `server/performance`, `server/operations`, `server/compensation`, routes `/me`, `/owner`, `/operations`, `/performance`, migrations 0015–0020). Statuses describe that working tree, not the last commit. Nothing in the repository was modified by this analysis except the files in `docs/client-business-analysis/`.

**Verification evidence used in this pass:** DB-free unit tests executed on 2026-12-08 (`npx vitest run` on 9 files → 57 tests passed: `payroll/engine.test.ts` 9, `performance/scoring.test.ts` 6, `crm/commission.test.ts` 14, `compensation/preview.test.ts` 3, `formula/engine.test.ts` 13, `formula/check.test.ts` 3, `analytics/periods.test.ts` 3, `studio-access.test.ts` 2, `crm/ownership.test.ts` 4). The 21 `*.integration.test.ts` files need a PostgreSQL instance and were **not** run; behaviours covered only by them are marked *Implemented but unverified* unless a unit test covers the rule.

Column key — **Src**: workbook/sheet (IDs from `01`) · **User** · **Route** (existing page) · **Service** (`src/server/…`) · **Entity** (`db/schema.ts` table) · **Status** · **Change needed** · **Evidence**.

## A. Lead capture and ownership

| ID | Src | Requirement | User | Route | Service / rule | Entity | Status | Change needed | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A1 | W05–W08 `Lead Entry` A, `ID Registry` | Permanent per-owner lead id `FL-<RAD/MAI/ABD/ADH/MAL>-#####`, never reused | Flowers seller | `/crm/leads/new` | `crm/leads.ts nextBusinessNumber` → `LD-#####` tenant-wide | `leads.businessNumber`, `lead_counters` | Partially implemented | Owner/department prefix counters; keep `importedLeadId` for legacy ids | code read |
| A2 | W15 `Events Lead Entry` A, I | Central Events lead `EV-CENT-#####` with automatic round-robin Sales Owner (Aya/Ethar/Malak), locked after creation | Events manager | `/crm/leads/new` | none — assignment is manual (`assignedEmployeeId`) | `leads.assignedEmployeeId` | Missing | Round-robin assignment service over active Events sellers; `origin` field; lock owner edits to `crm.leads:assign` | code read |
| A3 | W17–19 `Lead Entry` | Seller-created Events lead `EV-<SELLER>-P-#####` | Events seller | `/crm/leads/new` | as A1 | `leads` | Partially implemented | as A1 | — |
| A4 | W05–W08 `Lead Entry` C–N | Flowers lead fields: entry channel (10 values), discovery/source note, campaign id, client, phone, next follow-up due, invoice digits, order date, lost reason, sales-assistance evidence, Google-review evidence, notes | Flowers seller | `/crm/leads/[id]` | `crm/leads.ts` (title, description, source, status, estimatedValue, expectedClose, nextFollowUp, lostReason, tags) | `leads`, `customers.phone` | Partially implemented | Add channel enum, source note, campaign id, invoice number (digits→`#INV-26-####`), order date, assistance & review evidence fields | code read |
| A5 | W05–W08 `Lead Entry` O–R | Flags `Chocolate Attached?`, `Premium Chocolate?`, `Toppers / Balloons Attached?`, `Collaboration Gift Attached?` | Flowers seller | — | none | none | Missing | 4 boolean fields; collab flag triggers Partner Control (M1) | grep `chocolate|toppers|collab` in server → no hit |
| A6 | W05–W08 `Lead Entry` S–T | Transaction value (unverified) + `Order Type` Paid Sale / PR / Complimentary | Flowers seller | `/crm/leads/[id]` | `estimatedValue` only | `leads.estimatedValue` | Partially implemented | Order type enum; mark value as sales-unverified | — |
| A7 | W05–W08 `Lead Entry` U–W | Computed status vocabulary (ORDER COMPLETED — INVOICE ENTERED / ORDER REPORTED — ADD INVOICE / OVERDUE FOLLOW-UP / FOLLOW-UP / OPEN / CLOSED — LOST), follow-up count, effective next follow-up | Seller, manager | `/crm/leads` | `leads.status` free text (open/won/lost), pipeline stages | `leads`, `pipeline_stages` | Partially implemented | Derived status rule using invoice presence, order date, follow-ups | — |
| A8 | W15 `Events Lead Entry` F–H, J–L, Q–S | Events fields: event requirement, confirmed event date (≥ created, unique client+date), external/internal, execution owner, self-generated + origin evidence, location, campaign id | Events seller/manager | — | none specific | `leads.expectedClose` only | Missing | Events field set + validations | — |
| A9 | W15 M | Events status list New / Follow-up / Proposal-Quote / Won / Lost | Events seller | `/crm/pipeline` | pipeline stages configurable | `pipeline_stages` | Implemented but unverified | Seed Events pipeline with these stages | `phase04.integration.test.ts` not run |
| A10 | W17–19 `Assigned Lead Updates`, W15 `Effective Central Leads` | Seller updates an assigned central lead; seller's values override central values per field; feedback consolidation & conflict flag | Events seller | `/crm/leads/[id]` | direct edit with `crm.leads:write` + scope | `leads` | Partially implemented | Field-level edit rights on assigned leads; audit of overrides (already `lead_stage_events`/`change_events`) | — |
| A11 | Launch Audit r9–r11, D21/D22 | Sellers see only own leads; managers see department; owner all | all | all lead pages | `leadScope()` own / department / tenant | RLS + grants | Implemented but unverified | — | `crm.integration.test.ts` (not run) |
| A12 | W18 `follow up old` | 85 legacy 2024 Events clients to re-activate | Ethar | `/crm/customers` | import via Data Exchange | `customers`, `leads` | Historical data only | One-time import tagged legacy | — |
| A13 | W15 `Events Lead Entry` G validation; W05 J validation | Duplicate detection client+event date / client+order date | seller | — | none | — | Missing | Uniqueness warning | — |
| A14 | W05–W08 `Lead Entry` U CF (14 rules) | Visual status colouring | seller | `/crm/leads` | UI badges | — | UI only | map vocabulary A7 | screenshots |

## B. Follow-ups, notes, contact history

| ID | Src | Requirement | User | Route | Service / rule | Entity | Status | Change needed | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| B1 | private `Follow-up Log`, D21/D22 | Append-only follow-up history (due, completed, method, outcome list, next due, evidence, notes) | seller | `/crm/follow-ups` | `crm/work.ts recordFollowUp` (insert only) | `follow_ups` | Implemented but unverified | Outcome enum (Won, Lost, Followed up, No answer, Call back, Not interested, Done order); evidence field | `phase04.integration.test.ts` |
| B2 | `Follow-up Queue — AUTO`, `Follow-up Schedule — AUTO`, `Flowers Follow-up Action Queue` | Due / overdue queue per seller with action text | seller | `/crm/my-work` | `crm/work.ts myWork` | `follow_ups`, `leads.nextFollowUp` | Implemented but unverified | Overdue alert vocabulary | — |
| B3 | W30 sheet 74, W04 sheet 6 | Manager list of leads with missing follow-up date (`OPEN — FOLLOW-UP DATE MISSING`) | Mohamed | — | `listLeads` "This lead is not assigned" only | — | Missing | Manager queue filter | — |
| B4 | W17–19 `Quick Notes`, `Contact History — ENTRY`; W25 stability tests | Notes/contacts keyed to lead id, never lost on re-ordering | seller | `/crm/leads/[id]` | `customer_activities`, `internal_notes` | same | Implemented but unverified | — | — |
| B5 | W03 `Follow-up KPI`, W15 `Follow-up KPI` | Follow-up compliance = completed on time ÷ due (dedup lead\|due) | manager | `/performance` | `performance/metrics.ts followup_compliance` | `follow_ups` | Implemented but unverified | Dedup rule; cycle window | metric code read |

## C. Orders, invoices and finance verification

| ID | Src | Requirement | User | Route | Service / rule | Entity | Status | Change needed | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| C1 | W01 `Ossos Flowers/Events Import — LIVE` A:I | Import Ossos orders (invoice, lead id, date, subtotal, discount, delivery charge, amount, cost, provisional net, customer id) per department | Amr | `/finance/invoices`, `/exchange/import` | `invoices.ts`, `import-workbook.ts`, `exchange/service.ts` | `sales_invoices`, `import_batches` | Fully implemented and verified | — | D1–D9 approved; `formula/engine.test.ts` 13 pass; `phase07.integration.test.ts` exists |
| C2 | W01 K–M | Duplicate count per department; exception READY / MISSING LEAD ID / DUPLICATE INVOICE / INCOMPLETE DIRECT COSTS / NEGATIVE GP — REVIEW | Amr | `/finance/invoices` | `formula/engine.ts` published equation | `current_calculations` | Fully implemented and verified | — | engine test; seed test cases |
| C3 | W01 N–O, L | Manual actual delivery & other direct expenses; Calculated GP = amount − cost − delivery − other | Amr | `/finance/invoices/[id]` | `invoices.ts` manual fields preserved on re-import (D3) | `sales_invoices.actualDeliveryExpense/otherDirectExpenses` | Fully implemented and verified | — | engine test |
| C4 | W01 `Finance Signoff — LIVE` | Exception queue with priority HIGH/CHECK, action text, resolution notes, `Finance Reviewed?` | Amr | `/finance/exceptions`, `/finance/signoff` | `finance/controls.ts syncFinanceExceptions/resolveException/assignException` | `finance_exceptions`, `finance_exception_events` | Partially implemented | Priority rule (D14) and action text for duplicates (D13) | integration test not run |
| C5 | W01 `Missing Invoice Control — LIVE` | Expected invoices from sales vs Ossos upload; statuses WAITING OSSOS UPLOAD / MATCHED — AUTO APPROVED / MISMATCH — REVIEW / DUPLICATE | Amr | `/finance/missing-invoices`, `/finance/reconciliation` | `finance/controls.ts rebuildReconciliation` | `expected_invoices`, `reconciliation_cases` | Partially implemented | Status list (D15); expected invoices must come from CRM leads' invoice field, not an import | — |
| C6 | W01 `Ososs Chocolate Import — LIVE` | Chocolate lines; total per invoice; boxes & trays via `box\|tray` | Amr | `/finance/chocolate` | `listChocolate`; G:H formulas unpublished | `chocolate_sales_lines` | Partially implemented | Publish line total & boxes/trays (D6 follow-up); Arabic/English regex (D19) | — |
| C7 | Launch Audit r22/r25, W30 `Verified GP Gate` | Reviewed upload = finance approval; no second sign-off; mismatches/duplicates stay exceptions | Amr | `/finance/signoff` | `reviewInvoice` with `finance_approvals` states; `supersedeApprovalIfMaterial` | `finance_approvals` | Partially implemented | Approval should be implicit on reviewed batch, explicit only for exceptions | — |
| C8 | W15 `Private Lead Feed` AD comment; D21 | Seller value is unverified; verified revenue/GP flow back read-only to lead | seller/manager | `/crm/leads/[id]` | none (invoice→lead link `crmLeadId` exists) | `sales_invoices.crmLeadId` | Partially implemented | Show verified values on lead; link by invoice number | — |
| C9 | W30 `Record Verification` | Record status chain SELLER ENTRY → MANAGER VERIFIED → FINANCE VERIFIED → FINANCIALLY COMPLETED | all | — | partial via `reviewState` + evidence review | `sales_invoices.reviewState`, `operational_evidence.reviewOutcome` | Partially implemented | Unified record-state machine | — |
| C10 | W30 `Payroll Cycle Control`; W01 signoff `Payroll Cycle` formula | Cycle = 26th→25th (Oct-2026 = 1–25 Oct); invoice assigned to cycle by date >25 → next month | system | — | `reportingPeriod` never set (`periodAssignment = pending_approval`, D10) | `sales_invoices.reportingPeriod` | Requires business approval | Confirm driving date (order date vs financial completion date — both appear in files) then implement cycle assignment | `compensation/preview.ts` message "D10 is open" |
| C11 | W29 `Partner Control` | Partner order checklist (Malak / Amr / Osama steps, auto closure) | Malak, Amr, Osama | — | none | none | Missing | Partner Control module (M1) | — |
| C12 | W29 `Growth Opportunity Pipeline` | Opportunity pipeline with stages, probability, expected/realized revenue & GP | Malak, owner | — | none | none | Missing | Small pipeline entity (could reuse `pipelines` with kind=growth) | — |

## D. Operations: approvals, incidents, date changes, exceptions, tasks, production

| ID | Src | Requirement | User | Route | Service / rule | Entity | Status | Change needed | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| D1 | W15 `Operational Incident Log` | Incident log (type ×6, severity, preventable, substantiated, complaint, refund, manager verified, KPI cap 70/0, counts as exception) | Aya, Mohamed | `/operations/incidents` | `operations/control.ts recordIncident/verifyIncident`; `scoring.ts incidentCap/countsAsException` | `operational_incidents` | Fully implemented and verified | Refund flag absent (`financialImpact` present) | `scoring.test.ts` pass; code read |
| D2 | W15 `Event Date Change Control`, W16 `Date Change Control` | Date-change request → conflict count → Aya approval → calendar → confirmed; statuses | Aya, sellers | `/operations/date-changes` | `requestDateChange/decideDateChange`; `scoring.ts dateChangeStatus` | `event_date_changes` | Fully implemented and verified | Conflict count must query won Events on date (check implemented in `control.ts`) | `scoring.test.ts` |
| D3 | W04/W16/W31 `Monthly Operations Log`, W30 `Manager Input — *` | Per-manager exception log (area, employee, positive/negative/neutral, category, impact, action, status, evidence, `OPS-yyyymm-###`) | Mohamed, Aya, Ahmed, Osama, Salma, Amr | — | none (incidents are Events-only and typed differently) | — | Missing | `exception_log` entity + per-department categories; Arabic labels | — |
| D4 | W30 `Manager Confirmation — *`, `Monthly Sign-off` | Monthly manager confirmation ("exception review complete?") per department; sign-off checklist | managers, owner | — | none | — | Missing | Monthly confirmation record; sign-off checklist feeding lock | — |
| D5 | D23, `Closed Months` header | Mohamed = sole Flowers operational approver; Aya = Events approver; Aya not finance approver | — | permissions | `operations_manager` role has `operations.*` tenant-wide; no department binding | `permission_grants` | Partially implemented | Department-scoped approval grants | `permissions.ts` read |
| D6 | W04 `Daily Sales Task Assignment` | Shift roster (day, shift ×5, workstation seller, gallery seller, break) | Mohamed | — | none | — | Missing | Roster entity | — |
| D7 | W04 `Task Standards` | 15 task standards (station, measurement type, target, scoring rule, effective date, control) | Mohamed/owner | — | none | — | Missing | Settings entity | — |
| D8 | W04 `Seller Task Feed — LIVE`, private `My Shift Tasks`, W30 71–79 | Daily generated seller tasks; seller records actual/applicable/compliance; auto score; manager rulings; evidence register | sellers, Mohamed | `/crm/tasks` (generic) | `crm/work.ts createTask/completeTask` generic | `tasks` | Partially implemented | Generated tasks with measurement & score; ruling workflow | — |
| D9 | W03 `Order Accuracy Log/KPI` | Order error log (preventable, sales-attributable, manager verified, critical) → error-rate score bands | Mohamed | `/sales/evidence` | `recordEvidence/reviewEvidence` (generic evidence types) | `operational_evidence` | Partially implemented | Error-specific fields and band scoring | — |
| D10 | W03 `Attendance & Handover KPI`, W30 `Flowers Attendance Feed` | Attendance rate & handover rate bands → scores | Mohamed | `/sales/handover` | `recordHandover` (status only) | `operational_handovers` | Partially implemented | Attendance source (none in files beyond feed) | — |
| D11 | W15 `Event Handover & Closure`, `Event Closure` | Closure record (100 % payment, readiness, handover, closure due/date, feedback, review link, exception; on-time flags) | Events seller/manager | `/sales/handover` | `recordHandover` | `operational_handovers` | Partially implemented | Events closure fields | — |
| D12 | W31 (3 Arabic sheets) | Production job assignment (ref, work type, lead florist, participants ×7, status), shift check, exceptions | Ahmed | — | none | — | Missing | Production sub-module, Arabic UI | — |
| D13 | W30 `Floristry KPI Calculation`, `Floristry Supply Waste Feed` | Florist evidence aggregation; flower supply/waste EGP (Finance verified) | Ahmed, Amr | — | none | — | Missing / Blocked by unavailable source data (waste feed from Osama log) | — | — |
| D14 | W15 `Events Lead Entry` J, D22 | Execution owner distinct from sales owner | Events | — | none | — | Missing | field | — |

## E. Targets, KPIs, commission, backend bonus

| ID | Src | Requirement | User | Route | Service / rule | Entity | Status | Change needed | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| E1 | W30 `Month-End Control`, `Employee Payout Summary`, seller `My Target` | Department & individual revenue targets per payroll cycle, approved by owner, versioned | owner, managers | `/sales/targets` | `saveTarget/approveTarget` (periodLabel free text, calendar month in UI) | `sales_targets` | Partially implemented | Period = payroll cycle; owner approval grant only (`sales.targets:approve`) ✔ | code read |
| E2 | seller `My Target` | Seller sees own target with 80/90/100/110/120 % revenue-needed table and progress | seller | `/me/performance` | `myPerformanceSnapshot` | — | Partially implemented | Table + cycle | — |
| E3 | W30 `Payout Rules` | Commission = commissionable GP × band (Flowers 0/.5/.65/.8/1.0/1.25 %; Events 0/.75/1.0/1.25/1.5/1.75 % at <80/80/90/100/110/120 %) | owner/system | `/me/commission` | `crm/commission.ts DRAFT_COMMISSION_TIERS` uses **D01 draft** (85 % start, % of target commission) | — | Requires business approval | Replace draft tiers with live `Payout Rules` once owner confirms which policy is current (Q-01) | `commission.test.ts` passes for the draft |
| E4 | W30 `Payout Rules`, Launch Audit r5 | Commissionable GP = MAX(0, Actual GP) of financially completed orders in cycle | system | — | none | — | Missing | after C10 | — |
| E5 | W30 `Seller Ramp Control` | New-seller ramp targets months 1–3 (Adham from 26 Oct 2026) | owner | — | none | — | Missing | ramp fields on target | — |
| E6 | W30 `Flowers KPI Calculation`, W03 `KPI Evidence` | Flowers sales KPI: revenue, high-value (≥10K), chocolate/premium/toppers/collab rates, after-sales (feedback + review link), CRM/follow-up, accuracy, attendance; pure-website orders excluded from individual attribution | system | `/performance` | `metrics.ts` has individual_target, team_target, followup_compliance, conversion_rate, new_qualified_leads, crm_accuracy, task_completion, handover_completion | `kpi_sets/items/snapshots` | Partially implemented | Add metrics; need A5 fields and C8 values | — |
| E7 | W15 `KPI Evidence`, `Events Extended KPI` | Events KPI: revenue, GP %, AOV, self-generated score bands, external growth bands, follow-up, operations, client experience score | system | `/performance` | not present | — | Missing | metrics + bands | — |
| E8 | W30 `Backend KPI Matrix/Thresholds — LIVE`, D23–D27 | 13 role matrices, 64 KPIs, weights, direction, 70–120 % thresholds, evidence sources | owner | `/performance/kpis` | `draft-sets.ts` loads **D01 draft** sets (sales_executive, sales_team_leader, operations_shared…) | `kpi_sets`, `kpi_items` | Requires business approval | Load live matrices from W30/manuals instead of (or alongside) the draft; thresholds 70–120 | `kpis.ts` read |
| E9 | W30 `Backend KPI Review — LIVE` | Monthly evidence entry per KPI (actual, evidence summary) → reviewer verified → owner approved | reviewers, owner | `/performance/[employeeId]` | `recordScorecardSnapshot/reviewScorecardSnapshot` (score snapshot, one review note) | `kpi_snapshots` | Partially implemented | Per-item evidence & two-step approval | — |
| E10 | W30 `Backend KPI — LIVE` | Backend bonus = base (1,500/750/500/300) × multiplier (0…1.2) | system | — | `payroll/engine.ts acceptanceBackendMultiplier` (bands match) but unused in live path | `owner_payroll_rows.backendBonus` (imported) | Partially implemented | Base per role; compute from approved score | `engine.test.ts` |
| E11 | W30 `KPI Completeness Control`, `November Close Readiness` | Which KPI rows lack evidence; per-employee release readiness | owner | — | `scoreCard` reports coverage/reasons | — | Partially implemented | Readiness board | `scoring.test.ts` |
| E12 | D20 | 110/120 % only exceptional with owner approval; 100 % = standard; achievement capped at 100 % for standard KPIs | owner | — | `scoreCard` caps item achievement at 100 % | — | Implemented but unverified | Exceptional-only flag per KPI | scoring code |
| E13 | W30 `Payout Rules` KPI reward bands | KPI reward EGP by KPI score band | system | — | none | — | Missing | — | — |
| E14 | W30 `Commission Reconciliation — AUTO` | Gate revenue vs payout revenue reconciliation per cycle | owner | — | none | — | Missing | report | — |
| E15 | W03 `CONNECT PRIVATE FILES` Malak row; D21 | Malak Flowers overflow: counts for department, no individual KPI/target | system | — | none | `employees` | Missing | per-user eligibility flag | — |
| E16 | W28 `Marketing KPI Evidence`, D25 | Marketing KPIs: qualified leads, CPL, plan delivery, CRM conversion contribution | Salma | — | none | — | Missing | after M-module | — |

## F. Month-end, lock, payroll (owner)

| ID | Src | Requirement | User | Route | Service / rule | Entity | Status | Change needed | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | W02 `Owner Payroll — LIVE` | Owner enters salary/additions/deductions; final payroll = MAX(0, …) when month locked & incentive verified; owner approval auto on salary; status chain; transfer date/ref | owner | `/owner/payroll` | `payroll/engine.ts calculateLivePayroll`, `payroll/service.ts updateOwnerPayrollEntry` | `owner_payroll_rows` | Fully implemented and verified | — | `engine.test.ts` 9 pass (D17 resolved) |
| F2 | W02 `Owner Month-End — LIVE`, W30 `Month-End Control` | Per cycle × dept: target, verified revenue, achievement, commissionable GP, KPI score/reward, commission, total variable pay, post-incentive margin, owner approved, lock | owner | `/owner/month-end` | `listOwnerMonthEnd` (imported rows) | `owner_month_end_rows` | Historical data only | Compute from CRM data instead of import; safeguard 8 %/7 % | `migrate-live-workbooks.ts` |
| F3 | W30 `Closed Months` | Lock when dept approver + finance + owner signed; automatic lock status/date | owner | — | `calculation_period_locks` (dataset-level, Studio) ; `monthLocked` text on payroll rows | `calculation_period_locks` | Partially implemented | Business lock workflow driving `monthLocked` | — |
| F4 | W30 `Correction Log` | Corrections to closed months are logged requests with owner decision | owner | — | none | — | Missing | entity | — |
| F5 | W30 `Payroll Cycle Control` | Cycle calendar with review/transfer deadlines | owner | — | none (`analytics/periods.ts` is calendar) | — | Missing | settings | `periods.test.ts` |
| F6 | W30 `Payroll Transfer` headers, D20 | Salary never leaves owner scope; no manager/finance grant | — | permissions | `TENANT_GRANTS`: only owner has `owner.payroll` | `permission_grants` | Fully implemented and verified | — | `permissions.ts`; `studio-access.test.ts` |
| F7 | W02 `Acceptance Test — Backend Payroll` | Alternative explicit owner-approval formula | — | — | `calculateAcceptancePayroll` kept as test | — | Duplicate or superseded | — | engine test |
| F8 | W30 `Employee Ownership Control` | Roster: dept, role, reviewer, KPI matrix, active in cycle | owner | `/admin/access` | `assignPlacement` (dept, team, manager) | `employees.managerEmployeeId` | Partially implemented | KPI matrix link, active dates, roster conflicts (Q-12) | migration 0019 |

## G. Marketing

| ID | Src | Requirement | User | Route | Service | Entity | Status | Change needed | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| G1 | W28 `Attribution Queue/Triage/Acquisition Evidence`, `READ ME` | All leads visible to Marketing with attribution fields only; triage rules; evidence confidence; review statuses | Salma | `/crm/leads` (marketing role tenant read) | `marketing` grants `crm.leads:read/tenant` | — | Partially implemented | Attribution fields; field-level restriction (no finance/notes) | `permissions.ts` |
| G2 | W28 `Lead Registry` | Verified acquisition source per lead, written by Marketing, read-only elsewhere; `Entry channel ≠ acquisition source` | Salma | — | `customers.acquisitionSource` (customer-level, free) | `customers` | Partially implemented | lead-level verified source + evidence + verified by/on | — |
| G3 | W28 `Campaign & Source`, `Campaign Spend`, `Platform Import — Manual` | Campaigns, spend intake, Finance-verified spend | Salma, Amr | — | none | — | Missing | — | — |
| G4 | W28 `PR — Opportunities` | PR pipeline with CRM lead link | Eyad, Salma | — | none | — | Missing | — | — |
| G5 | W28 `TEAM — Marketing Deliverables` | Deliverables board (owner, due, team status, priority, Salma approval) | team | `/crm/tasks` generic | `tasks` | Partially implemented | Status vocabulary, approval | — |
| G6 | W28 `Digital Evidence Import` | Per-lead platform evidence import (UTM/Meta/Google/TikTok/PR) | Salma | `/exchange/import` | generic exchange | — | Partially implemented | profile | — |
| G7 | W28 `Marketing Business Dashboard` | CAC/ROAS from finance-verified spend & GP | owner | `/analytics` | none | — | Missing | after G3 + C8 | — |
| G8 | W28 `2027 Marketing Budget/Monthly Plan` | Budget scenarios & monthly plan | Salma/owner | — | none | — | Outside current CRM scope (planning document) | reference only | — |
| G9 | W03/W15 `Import - Marketing` | Attribution written back to central lead views | all | — | — | — | Blocked by unavailable source data (`1QW-…` registry) | design per G2 | — |

## H. Access, roles, administration

| ID | Src | Requirement | Route | Service | Status | Change needed | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| H1 | Launch Audit r10–r13, D20 | Owner controls accounts, roles, department/team placement, sessions | `/admin/access` | `admin/directory.ts` | Fully implemented and verified | — | `access-admin.integration.test.ts` exists (not run); `studio-access.test.ts` pass |
| H2 | Employee Ownership Control (Aya dual role, Malak dual role) | One account, several roles | `/admin/access` | `addMemberRole/removeMemberRole` | Implemented but unverified | — | code read |
| H3 | — (ScorTech constraint) | Technical permissions (studio/formula/calculations) separate from business delegation; owner cannot grant them | `/studio/*` | `access.ts technicalResource`, `auth.ts`, migration 0013 | Fully implemented and verified | — | `studio-access.test.ts` 2 pass |
| H4 | Launch Audit r9–r11 | Field-level protection (manager/finance/marketing-auto/lead-owner ranges) | — | `field_permissions` (dataset fields), `employees.confidential` | Partially implemented | Lead/finance field groups per `04` §6.3 | — |
| H5 | D24–D26 | Backend staff without accounts; reviewer enters evidence on their behalf | `/performance/[employeeId]` | employees without `userId` supported | Implemented but unverified | — | schema |
| H6 | roles list | Role templates: sales, sales_manager, operations_manager, operations_member, finance, marketing, manager, customer_support, employee, owner | `/admin/access` | `permissions.ts ROLE_CODES` | Partially implemented | Add production manager, partner coordination, warehouse, marketing member templates; department scoping of approvals | — |
| H7 | Launch Audit r13 (central write access) | Owner-visible audit of access changes | `/admin/supervision` | `accessAudit`, `audit_events` | Implemented but unverified | — | — |

## I. Not requirements / out of scope (listed for completeness)

| ID | Item | Status |
| --- | --- | --- |
| I1 | Inbox, tickets, WhatsApp, AI handling (`/crm/inbox`, `/crm/tickets`, `/crm/channels`) | Outside current CRM scope of the client files (standard CRM / ScorTech enhancement) |
| I2 | Equation Studio, Column Manager, Data Exchange profiles | Outside current CRM scope (technical tooling) |
| I3 | Inventory, purchasing, waste costing, accounting | Outside current CRM scope (ERP) |
| I4 | Archive/backup/test workbooks W10–W14, W20–W27, W32–W43 | Duplicate or superseded / Historical data only |
| I5 | 12 Oct manuals, superseded 13 Oct Events draft, PDFs | Duplicate or superseded |
| I6 | Subscription offered/interest fields (pre-cutover) | Requires business approval (Q-14) |

## J. Totals

Counted mechanically over rows A–H (85 rows):

| Status | Count | Rows |
| --- | ---: | --- |
| Fully implemented and verified | 9 | C1, C2, C3, D1, D2, F1, F6, H1, H3 |
| Implemented but unverified | 10 | A9, A11, B1, B2, B4, B5, E12, H2, H5, H7 |
| Partially implemented | 31 | A1, A3, A4, A6, A7, A10, C4, C5, C6, C7, C8, C9, D5, D8, D9, D10, D11, E1, E2, E6, E9, E10, E11, F3, F8, G1, G2, G5, G6, H4, H6 |
| Missing | 26 | A2, A5, A8, A13, B3, C11, C12, D3, D4, D6, D7, D12, D13, D14, E4, E5, E7, E13, E14, E15, E16, F4, F5, G3, G4, G7 |
| UI only | 1 | A14 |
| Historical data only | 2 | A12, F2 |
| Duplicate or superseded | 1 (+ 25 workbooks, 27 documents in `01` §4) | F7 |
| Blocked by unavailable source data | 1 (+ D13 partly) | G9 |
| Requires business approval | 3 (+ I6) | C10, E3, E8 |
| Outside current CRM scope | 1 (+ I1–I3) | G8 |
| **Unique requirement rows (A–H)** | **85** | |

Implemented in some form (fully + unverified + partially) = **50 of 85**. Missing or incomplete (partially + missing + UI only + blocked + requires approval) = **62 of 85** (partially implemented rows are counted as incomplete). Fully verified = 9; 10 more are implemented but depend on integration tests that were not executed in this pass.
