# 05 — Application Structure

How the client's workflows should appear in the finalized PLU CRM. Every module, page and dashboard below is justified by a source file; items with no source are marked **Optional improvement** and are not requirements. Existing PLU routes (`plu/web/src/app/(app)/…`) are named so the mapping to the current build is explicit. Native ERP (inventory, purchasing, production costing, accounting ledgers, payroll execution) is out of scope; Ossos remains the invoicing system.

## 1. Workflow → CRM representation (requirement §6)

| # | Business workflow (source) | Today (spreadsheets) | CRM representation | Redundant entry eliminated |
| --- | --- | --- | --- | --- |
| WF-1 | **Lead intake, Flowers** (W05–W08 `Lead Entry`, D21) | Seller types 23 fields in a private file; ID from `ID Registry`; status computed | `Leads` entity with department = Flowers, owner = current user, auto `FL-<OWNERPREFIX>-#####`; fields: channel, source note, campaign id, client/contact, phone, next follow-up, invoice digits, order date, lost reason, assistance evidence, Google-review evidence, notes, 4 attach flags, order value, order type; computed status (`11.1` vocabulary in `02`) | Central `Lead Tracker`, `IMPORT — <seller>`, `Private Lead Feed`, `Seller Feed` — all become queries |
| WF-2 | **Lead intake, Events** — central with round-robin + seller private (W15 sheet 1, W17–19) | Aya types central leads; formula assigns Aya/Ethar/Malak in rotation; seller writes back via `Assigned Lead Updates`; `Effective Central Leads` merges | Same `Leads` entity with `origin = central \| private`, `salesOwner` auto-assigned round-robin among active Events sellers (configurable), `executionOwner`, event date (confirmed), external/internal, self-generated flag + origin evidence, event requirement; the seller edits permitted fields directly (no write-back sheet); conflict detection on client+date | `Assigned Lead Updates`, `Effective Central Leads`, `Import - * Assigned Updates`, `Feedback — Consolidated/Conflict` |
| WF-3 | **Follow-ups** (private `Follow-up Log`/`Follow-up Entry`, `Follow-up Queue — AUTO`, `Follow-up Schedule — AUTO`, `Flowers Follow-up Action Queue`, `Missing Follow-up — LIVE`) | Append-only log, due queue, overdue alerts, manager chase list | `FollowUps` child of lead (due, completed, method, outcome, next due, evidence, notes), never overwritten; queue views: *My due follow-ups*, *Overdue*, *Missing follow-up date* (manager) | 7 queue/alert sheets |
| WF-4 | **Contact history & quick notes** (W17–19 `Contact History — ENTRY`, `Quick Notes — by Lead ID`) | Separate tabs keyed by lead id | Lead activity timeline + notes (keyed to lead id — the 22 Nov incident proves row-position keys fail) | `Contact History — ALL`, recovery sheets |
| WF-5 | **Order recorded → invoice link** (`Ossos Invoice No.` digits in lead; Finance import; `Missing Invoice Control`) | Seller enters digits; Finance pastes Ossos; formulas match invoice ↔ lead | Lead field `invoiceNumber` normalised to `#INV-26-####`; Finance import creates `SalesInvoices`; automatic link by invoice; exception when invoice missing on either side (`WAITING OSSOS UPLOAD`, `MISSING LEAD ID`, `MISMATCH`, `DUPLICATE`) | `Flowers Invoice Evidence Match`, `Missing Invoice Control`, `Finance Order GP Ledger` plumbing |
| WF-6 | **Finance verification** (W01, W30 `Verified GP Gate`, Launch Audit r22) | Amr pastes A:I, enters delivery/other costs, resolves exceptions, `Finance Reviewed?` | Finance → Invoices: import batch (A:I), manual cost fields (N:O), computed `Calculated GP` & exception; Exceptions queue with priority, action text, resolution, reviewed flag; reviewed import = approval (no second sign-off) | `Stable Finance *`, `Finance LIVE — * Feed`, signoff imports |
| WF-7 | **Operational approval** (Mohamed for Flowers, Aya for Events; `Record Verification` chain; `Manager Approval — LIVE` legacy) | Implicit: no exception logged + monthly confirmation ⇒ approved | Record status chain `SELLER ENTRY → MANAGER VERIFIED → FINANCE VERIFIED → FINANCIALLY COMPLETED` driven by: exception log entries (negative/blocking), finance approval, payment/closure; manager monthly confirmation per department | `Manager Approval — LIVE`, `Manager Approval Queue — AUTO`, `Verification Output` imports |
| WF-8 | **Events handover & closure** (W15 sheets 7, 13; W17–19) | Form with 100 % payment, readiness, handover, closure due/date, feedback, review link, exception | Lead (Events) sub-record `EventClosure`; computed on-time flags; feeds Operations KPI | `Private Event Closure Feed` |
| WF-9 | **Event date change** (W15 sheet 14, W16 sheet 4) | Request → conflict count → Aya approves → calendar updated → confirmed | `EventDateChanges` workflow with availability check (COUNT won events same date), approval by Events manager, calendar flag, final date; alerts for Aya | Duplicate sheet in Aya's file |
| WF-10 | **Operational incidents / exceptions** (W15 sheet 15; W04/W16/W31 logs; W30 `Manager Input — *`) | Per-manager exception logs (positive/negative/neutral) + incident log with severity, preventable, substantiated, KPI cap | One `ExceptionLog` entity (department, area, employee, record type, category, what/impact, action, status, evidence, system ref) + `OperationalIncidents` (type, severity, preventable, substantiated, complaint, refund, manager verified, KPI cap) | 6 `Manager Input` + 6 `Manager Confirmation` sheets |
| WF-11 | **Flowers seller daily tasks** (W04 roster + standards + feed; private `My Shift Tasks`; W30 sheets 71–84) | Mohamed rosters shifts; generator creates tasks; seller records actual/applicable/compliance; Mohamed rules exceptions; evidence register | Operations → Shift roster (date, shift, workstation seller, gallery seller); Task standards (settings: station, measurement type, target, scoring rule, effective date); nightly job generates `SellerTasks`; seller completes on *My Work*; manager rulings; task KPI evidence aggregate | 1,156-row feed, 772-row detail/register, per-seller task tabs |
| WF-12 | **Production (floristry) evidence** (W31) | Ahmed assigns jobs to florists, checks shifts, logs exceptions in Arabic | Operations → Production: job assignment (order/event ref, work type, lead florist, participants, status), shift check, exception log; Arabic UI | `Floristry * Feed` sheets |
| WF-13 | **Partner / collaboration gifts** (W29, D21/D26/D27) | Seller flags `Collaboration Gift Attached?`; Malak enters invoice; Amr/Osama tick steps; auto closure | Trigger from lead flag → `PartnerControl` record (partner, item, coordination ✔ Malak, finance handover ✔ Amr, warehouse handover ✔ Osama, reconciliation ✔, exception, closure due = month end, closed auto); Growth opportunity pipeline | Manual invoice re-entry (Lead ID auto from invoice) |
| WF-14 | **Marketing attribution** (W28, D25) | Queue of all leads → triage → evidence → Lead Registry verified source | Marketing → Attribution queue (all leads, attribution fields only), evidence import (UTM/Meta/Google/TikTok/PR), triage rules, verified source written to lead (read-only elsewhere); campaign & spend with Finance-verified flag; PR opportunities; deliverables board with team status; KPI evidence (qualified leads, CPL, execution rate) | `Queue Import`, `Import - Marketing` into central files |
| WF-15 | **Targets** (`Month-End Control`, `Employee Payout Summary`, `Seller Ramp Control`, seller `My Target`) | Owner types department & individual targets; sellers see a manual copy | `SalesTargets` (scope dept/employee, period = payroll cycle, value, version, approved) → seller *My Target* view with 80–120 % revenue-needed table computed | Manual `My Target` tabs |
| WF-16 | **KPI scoring** (`Flowers/Events KPI Calculation`, `KPI Score Control`, `Events Extended KPI`, `Order Accuracy KPI`, `Attendance & Handover KPI`, `Backend KPI Matrix/Review/Thresholds`, `KPI Completeness Control`) | Formula engines per department + backend matrices for 13 roles; reviewer evidence rows; owner approval | Performance → KPI sets (per role matrix, weights, thresholds 70–120 %, direction, evidence source) versioned & owner-approved; monthly evidence entry (reviewer) → verification → owner approval; computed scores where data exists (revenue, follow-up compliance, accuracy, attendance, self-generated, external growth, client experience, task evidence); completeness control (which KPI rows lack evidence) | 15+ KPI feed/calc sheets |
| WF-17 | **Commission & variable pay** (`Payout Rules`, `Employee Payout Summary`, `Commission Reconciliation`, `Backend KPI — LIVE`) | Bands × commissionable GP; KPI reward; backend bonus = base × multiplier; payout status | Compensation → rules (bands per department, KPI reward bands, backend bases/multipliers, ramp) owner-maintained; monthly computation per employee for the payroll cycle; status (pending manager / finance / owner, ready) | `Payroll Transfer` bridge |
| WF-18 | **Month-end & close** (`Month-End Control`, `Monthly Sign-off`, `Closed Months`, `Correction Log`, `Payroll Cycle Control`, `November Close Readiness`) | Dept results vs target; sign-off flags; automatic lock; corrections log | Owner → Month-end: per cycle × department (target, verified revenue, achievement, commissionable GP, KPI, rewards, post-incentive margin & safeguard); sign-off checklist (dept approver, finance, owner) → lock; correction requests on locked periods; close-readiness board per employee | `Owner Month-End — LIVE` import |
| WF-19 | **Owner payroll** (W02) | Owner enters salary/additions/deductions; final payroll gated by lock & verification; transfer record | Owner → Payroll (owner-only): rows per employee × cycle with imported variable pay/bonus, owner inputs, computed final payroll & status, transfer fields; export | Import sheets |
| WF-20 | **Roster & ownership** (`Employee Ownership Control`, Launch Audit roster rows) | Manual table | Employees directory with department, role templates, reviewer (manager), KPI matrix, active-from/to dates | — |

## 2. Navigation and modules

Workspaces are per **role**, not per person (see `04` §5). Proposed structure (✔ = route exists in PLU today; ✚ = new; ◐ = exists but missing client content):

| Workspace | Pages | Source justification | Existing route |
| --- | --- | --- | --- |
| **My Work** (every employee) | My due follow-ups & overdue; My shift tasks (Flowers sellers); My target & achievement (80–120 % table); My scorecard (own KPI, read-only); My released incentive (after owner release, Q-10) | seller `Follow-up Queue — AUTO`, `My Shift Tasks`, `My Target`, `Follow-up Schedule — AUTO`; D20 "100 % = standard" | ✔ `/crm/my-work`, `/me`, `/me/performance`, `/me/commission`, `/me/monthly-results`, `/me/closed-deals` (◐ no shift tasks, target table, cycle-based period) |
| **Leads** (Sales, managers, marketing read) | List (own / department / all by grant); lead detail with Flowers or Events field set; follow-ups timeline; notes; contact history; handover & closure (Events); attach flags (Flowers); invoice link status | W05–W08, W15, W17–W19 | ✔ `/crm/leads`, `/crm/leads/[id]`, `/crm/follow-ups`, `/crm/pipeline` (◐ missing: Flowers 4 attach flags, order type, assistance/review evidence, invoice digits normalisation, computed status vocabulary, Events origin/round-robin, execution owner, self-generated + origin evidence, external/internal, confirmed date validation, closure sub-record) |
| **Customers / Contacts** | Customer master, duplicates by phone, legacy re-activation list (Ethar 2024) | implied by `Client Name` + `Phone / WhatsApp` on every lead; `follow up old` | ✔ `/crm/customers`, `/crm/contacts` |
| **Service** (Optional improvement — no sheet source) | Inbox, tickets, channels, WhatsApp | none in client files; PLU standard CRM | ✔ `/crm/inbox`, `/crm/tickets`, `/crm/channels` |
| **Sales Operations** (managers) | Orders (external refs), Evidence review, Handover, Targets (dept/individual/ramp, approve) | `Order Accuracy Log`, `Event Handover & Closure`, `Month-End Control` targets, `Seller Ramp Control` | ✔ `/sales`, `/sales/orders`, `/sales/evidence`, `/sales/handover`, `/sales/targets` (◐ targets not period=payroll-cycle; ramp absent) |
| **Operations** (Mohamed, Aya, Ahmed) | Exception log (dept, +Arabic); Incidents; Date changes; Shift roster; Task standards; Seller task control & rulings; Missing follow-up queue; Production job assignment & shift check; Monthly confirmation | W04, W16, W31, W15 sheets 14–15, W30 sheets 51–62, 71–84 | ✔ `/operations`, `/operations/incidents`, `/operations/date-changes` (✚ exception log, roster, task standards, seller tasks, production, monthly confirmation) |
| **Finance** (Amr, owner) | Invoices (Ossos import A:I, costs N:O, GP, exception), Exceptions queue (priority/action/resolution/reviewed), Missing invoices / reconciliation, Chocolate lines, Signoff, Reports; Partner finance step; Campaign-spend verification | W01, W30 finance sheets, W29, W28 `Campaign Spend` | ✔ `/finance/*` (◐ partner step, spend verification, payroll-cycle label on signoff) |
| **Partner Control** (Malak, Amr, Osama) | Partner orders checklist; Growth opportunity pipeline | W29 | ✚ |
| **Marketing** (Salma, team) | Attribution queue & triage; Evidence import; Lead registry (verified source); Campaigns & spend; PR opportunities; Deliverables board; Marketing KPI evidence; Business dashboard (aggregates); 2027 budget plan (document/reference) | W28 | ✚ (PLU has only `marketing` role with lead read) |
| **Performance** (managers, owner) | KPI sets per role matrix (versions, thresholds 70–120 %, evidence sources); Monthly evidence & review (reviewer verify → owner approve); Scorecards per employee; Completeness control; Team scorecards | W30 sheets 10–18, 23–24, 34, 47, 63; W03/W15 KPI sheets; D23–D27 tables | ✔ `/performance`, `/performance/kpis`, `/performance/[employeeId]` (◐ sets loaded from the **draft D01**, not from the live matrices; no evidence review flow; no thresholds 70–120) |
| **Compensation** (owner; employee own view) | Rules (commission bands per dept, KPI reward bands, backend bases & multipliers, ramp); monthly payout computation & status; commission reconciliation | W30 `Payout Rules`, `Employee Payout Summary`, `Backend KPI — LIVE`, `Commission Reconciliation` | ◐ `/me/commission` uses D01 draft tiers; no rules UI |
| **Owner** | Overview; Month-end (targets, verified revenue, achievement, GP, rewards, safeguard, sign-offs, lock); Payroll (owner-only); Correction log; Close readiness; Payroll cycle calendar | W02, W30 sheets 2, 7, 19, 20, 50, 65 | ✔ `/owner`, `/owner/month-end`, `/owner/payroll` (◐ lock/sign-off workflow, correction log, cycle calendar, readiness board) |
| **Employees & Access** (owner) | Accounts, role templates (clone/adjust), multi-role, department/team/manager placement, reviewer mapping, active dates, sessions | `Employee Ownership Control`, Launch Audit r10–r13 | ✔ `/admin/access`, `/admin/supervision`, `/settings/organization` (◐ reviewer mapping exists as `managerEmployeeId`; KPI matrix assignment ✚) |
| **Reports / Analytics** | Department dashboards (Flowers / Events), follow-up compliance, overdue, task compliance, marketing dashboard | central KPI sheets, `SALMA — Marketing Control` | ✔ `/analytics`, `/finance/reports` (◐ content) |
| **Data Exchange** | Import Ossos CSV, export month-end/payroll | `START HERE — Finance`, `Ososs Import Instructions` | ✔ `/exchange/*` |
| **Studio** (ScorTech technical only) | Columns, equations, coverage | not a client requirement; protected technical scope | ✔ `/studio/*` |

## 3. Dashboards by role (all justified by an existing summary sheet)

| Role | Dashboard content | Source sheet |
| --- | --- | --- |
| Seller | Target vs achieved (cycle), overdue follow-ups, open leads, today's tasks, pending task evidence | `My Target`, `Follow-up Queue`, `My Shift Tasks` |
| Events manager | Follow-up schedule, date-change actions, incidents this month, handover/closure pending, team achievement | `Follow-up Schedule — AUTO`, Aya alerts, `Operations KPI` |
| Operations manager | Missing follow-up list, task control counts (assigned/done/not done/N/A/pending), seller exceptions, Flowers achievement | `Flowers Missing Follow-up`, `Flowers Seller Task Control`, `Month-End Control` |
| Finance | Exceptions by priority, waiting Ossos upload, mismatches, duplicates, incomplete costs, negative GP; cycle deadlines (28th) | `Finance Signoff`, `Missing Invoice Control` r3, `Payroll Cycle Control` |
| Marketing | Attribution pending/exceptions, go-live readiness, ready-for-review deliverables, PR follow-ups due, verified spend, CPL | `SALMA — Marketing Control`, `Marketing Business Dashboard` |
| Owner | Month-end per department, close readiness per employee, payroll status counts, safeguard flags, launch-audit style control list | `Owner Month-End`, `November Close Readiness`, `Launch Audit` |

## 4. Admin / configuration (owner-maintained, replaces hidden rule sheets)

| Setting | Source | Values today |
| --- | --- | --- |
| Payroll cycle calendar | `Payroll Cycle Control` | 26th→25th; Oct-2026 exception; review/transfer dates |
| Department targets per cycle | `Month-End Control` | Flowers 750k, Events 650k (Nov-2026) |
| Commission bands per department | `Payout Rules` | see `02` §11.2 |
| KPI reward bands, backend bases & multipliers | `Payout Rules`, `Backend KPI — LIVE` | 1,500/750/500/300; 0–1.2 |
| KPI matrices per role (weights, thresholds, evidence) | `Backend KPI Matrix — LIVE`, `Flowers/Events KPI Calculation`, manuals | 13 matrices, 64 rows |
| Lookup lists | validations | channels, statuses, outcomes, methods, areas, categories, incident types, severities, order types, partner steps |
| Task standards | W04 `Task Standards` | 15 tasks |
| Round-robin pool (Events) | `Events Lead Entry` I formula | Aya, Ethar, Malak |
| Lead ID prefixes | `ID Registry` | per owner |
| Profitability safeguard | `Month-End Control` | 8 % / 7 % |
| Roster / reviewer / KPI matrix per employee | `Employee Ownership Control` | 25 rows |

## 5. Existing requirement vs optional improvement

| Item | Status |
| --- | --- |
| Everything in §1 WF-1…WF-20 and §2 rows with a workbook source | **Client requirement** |
| Inbox / tickets / WhatsApp / AI handling / conversation ownership | **Optional improvement** (standard CRM; no client file asks for it) |
| Equation Studio, column manager, data-exchange profiles | **ScorTech technical tooling**, not a client requirement; keep behind the technical role |
| Customer master with dedupe | **Implied requirement** (client name + phone exist on every lead; no master sheet exists — MS-10) |
| Subscription interest fields | **Requires business approval** (dropped at cutover, task still exists) |
| Native inventory / purchasing / production costing / accounting | **Outside scope** (manual D24: waste & material data need ERP) |

## 6. Design rules carried from the manuals

- Users never edit computed fields; they correct the source record or evidence (D20 LIVE UPDATE).
- One Lead ID = one master record; IDs are permanent and never reused (`ID Registry`, central comment).
- Follow-up history is append-only.
- Dates DD/MM/YYYY input, months displayed MMM-YYYY, periods are payroll cycles (26th–25th) for KPI/commission and calendar months for accounting.
- Lead ID and Invoice No. are the only cross-module links; the invoice is entered as digits and displayed as `#INV-26-####`.
- Sales never sees or enters GP, commission or payroll; Finance never changes Sales flags; Marketing never overwrites Sales source notes.
- 100 % = job standard; 110/120 % only with owner approval on "Exceptional only" KPIs.
- Closed periods are locked; changes go through a correction log.
