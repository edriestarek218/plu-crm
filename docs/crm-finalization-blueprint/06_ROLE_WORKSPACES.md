# 06 — Role Workspaces and Dashboards

Role-based page specifications (request §9) and dashboard definitions (request §10) for the roles that actually exist in the client files (`client-business-analysis/04_ROLE_AND_PERMISSION_MATRIX.md` §1–§4). No page or table is created for a named employee; every workspace is a permission-filtered view over shared records.

## 1. Role → system role → landing → navigation groups

| Client role (people) | PLU role code(s) today | Landing (`ROLE_LANDING`) | Groups visible (01 §4) | Change |
| --- | --- | --- | --- | --- |
| Owner | `owner` | `/owner` | all business groups; **not** Studio | PRESERVE |
| Finance / Accounting Head (Amr) | `finance` | `/finance` | Home, Work, Customers (read), Finance, Reports, Settings (exchange) | PRESERVE; add Partner Control finance steps (C11) |
| Operations Manager (Mohamed Amin) | `operations_manager` (+ `manager` today for Flowers approval) | `/operations` | Home, Work, Sales (Flowers dept), Operations, People (scorecards dept) | IMPROVE: one role template "Operations manager" carrying both (H6); department scoping D5 |
| Events Manager + Seller (Aya) | `sales_manager` + `sales` | `/sales` | Home, Work(/me), Customers, Sales (Events), Operations (incidents/date changes approve), People (dept scorecards) | PRESERVE multi-role; workspace switcher (03 §4.3); Q-05 for self-approval |
| Flowers / Events Salesperson (Radwa, Mai, Abd El Rahman, Adham, Ethar) | `sales` | `/crm/my-work` → becomes `/me` | Home, Work, Customers (own), Sales (own) | IMPROVE landing |
| Events Seller + Partner Coordination (Malak) | `sales` + new `partner_coordinator` template | `/me` | + Partner Control | MISSING role template (H6); Q-02 |
| Marketing Manager (Salma) | `marketing` | `/crm/leads` → `/marketing` | Home, Work, Marketing, Reports (marketing dashboard) | MISSING module (G); G1 field restriction |
| Marketing team / PR (Mostafa Amin, Youssef, Shahd, Sama, Menna, Eyad) | none today | `/me` | Work (own deliverables) | APPROVAL Q-09 (accounts for backend staff); template "marketing_member" |
| Production Manager (Ahmed Halaby) | none today | `/operations/production` | Operations (production), Work | MISSING D12; Arabic-first UI |
| Florists / helpers / warehouse (Osama) | none (evidence subjects) | — | — | APPROVAL Q-09; Osama needs Partner warehouse step (C11) → template "warehouse" |
| Customer support (seeded role; client files have no dedicated person) | `customer_support` | `/crm/inbox` | Home, Work, Customers, Service | PRESERVE |
| Workbook administrator (Marwa) / ScorTech | `scortech_technical` | `/studio/equations` | Studio only (+ Home) | PRESERVE (H3) |
| Platform administrator | `platform_administrator` | `/` | platform dashboard | PRESERVE |

Scope rules enforced server-side (unchanged mechanisms): `leadScope()` own/department/tenant; `customerVisibility()`; `conversationScope()`; `ticketScope()`; `ownScope()` for sales operations; `performance.scorecards:department|tenant`; owner-only `owner.*`.

## 2. Page specification template (applied to each role below)

Purpose · Primary user · Navigation placement · Layout pattern (03 §5) · Cards/metrics · Charts · Table columns · Field renderers · Filters · Primary / secondary actions · Detail view · Forms & validations · Approval behaviour · Empty/error states · Data sources · Permissions.

Shared renderers: money `EGP 12,345.00` tabular; percent `12.5 %`; date in org timezone; person = avatar + name; status = `StatusPill` with vocabulary from `02_WORKBOOK…` §11.1; id = monospace link; unverified value = italic with "unverified" tooltip (C8).

## 3. Owner workspace (`/owner`, `/owner/month-end`, `/owner/payroll`, `/owner/closed-months`*, `/owner/corrections`*) — * MISSING

- **Purpose:** final approvals, payroll, month lock, company results. **User:** owner only (`owner.*` grants).
- **Layout:** dashboard (§10.1) + list pages.
- **Payroll (`/owner/payroll`, PRESERVE F1/F6):** DT columns Employee (person), Role title, Department, Salary (money, owner-only), Additions, Deductions, Variable pay, Bonus, Final payroll (money, EQ-PAY-LIVE), Status (chain pill), Transfer date, Transfer ref. Filters: cycle (month chips → date preset), department, status, employee. Row action Edit (drawer: additions/deductions/transfer fields, version-checked `updateOwnerPayrollEntry`). Approval: status chain decides; "APPROVED — NOT TRANSFERRED" → entering transfer ref moves to "TRANSFER RECORDED". Empty: "No payroll rows for this cycle — import or compute month-end first". Permission: `owner.payroll:read/write`; salary columns never leave this page (no export of salary unless `owner.payroll:write`; EXP hides salary for others by `permission`).
- **Month-end (`/owner/month-end`, IMPROVE F2/F5):** DT per department×cycle: Target, Verified revenue, Verified GP, Variable pay pool, Safeguard flag (8 %/7 %, Q-20), Locked (F3), Source (imported | computed). Until C10 is approved, "computed" column shows PendingState (Q-16).
- **Closed months (MISSING F3):** list of cycles with lock state, checklist from D4 confirmations (Flowers: Mohamed, Events: Aya, Finance: Amr, Production: Ahmed), [Lock month] (owner), unlock with reason → `correction_log` (F4). Drives `monthLocked` input of payroll engine.
- **Approvals queue (IMPROVE):** one owner page listing pending approvals across modules: targets (`sales.targets:approve`), KPI sets (`transitionKpi`), exceptional KPI 110/120 % (E12), date changes needing owner (none by rule), payroll statuses. Each row → existing action.

## 4. Finance workspace (`/finance/*`) — Amr

- **Purpose:** Ossos imports, costs, exceptions, reconciliation, signoff, chocolate, reports. **Placement:** Finance group.
- **Invoices (02 §G2):** DT with pinned Invoice #, Department; groups Imported (Lead ID, Order date, Subtotal, Discount, Delivery charge, Amount, Material cost, Provisional net, Ossos customer id, External customer id) · Calculated (Duplicate count, Calculated GP, Exception/Review) · Manual (Actual delivery expense, Other direct expenses) · CRM (Linked lead, Customer, Reporting period [pending C10]). Filters: department, status (exception vocabulary), period, lead linked yes/no, costs complete yes/no. Actions: Import workbook (IMP), Export (EXP), Add column (Studio-governed, `studio:write` only → hidden for finance), Review (drawer). Validation: manual costs ≥ 0; period lock blocks edits (`calculation_period_locks`). Permission: `finance.invoices:*`, `finance.costs:*`, `finance.gross_profit:read`.
- **Exceptions (02 §G4):** DT Category, Priority (HIGH/CHECK — D14, APPROVAL), Invoice, Department, Assignee, Status, Age, Action text (D13). Row actions Assign, Resolve (note required). Bulk: Assign.
- **Signoff (02 §G6):** batch view per import batch: rows reviewed/approved counts, exception list with the signoff vocabulary (MISSING OSOSS INVOICE / MISSING OSOSS LEAD ID / LEAD ID MISMATCH / SALES / OSOSS REVENUE MISMATCH), [Mark batch reviewed] — semantics APPROVAL Q-17.
- **Missing invoices & reconciliation (02 §G5):** DT Expected (from lead invoice field — needs A4), Ossos row, Status (C5 vocabulary), Difference, Resolution. Actions Rebuild, Resolve.
- **Chocolate (02 §G7):** DT lines; totals/boxes-trays after Studio publish (C6).
- **Partner finance steps (C11, MISSING):** in Partner Control pages — Finance handover? checkbox and reconciliation fields visible to `finance` role.
- **Never visible:** salaries, payroll rows (no `owner.*` grants in `TENANT_GRANTS.finance` — PRESERVE).

## 5. Flowers Sales (sellers) and Operations Manager

### 5.1 Seller personal workspace (`/me`, `/crm/leads?view=mine`, `/crm/my-work`)
- **Purpose:** own leads, follow-ups, tasks, target, performance preview. **User:** `sales` role, scope own.
- **Home sections:** Follow-ups due (today/overdue, B2 vocabulary), Open leads by status (A7 vocabulary), My target (E2: cycle, target, verified achievement when C10 approved else PendingState), Shift tasks (D8 — MISSING, APPROVAL on scope), Assigned conversations, Draft commission (preview, APPROVAL Q-01/Q-10).
- **Leads table (Flowers column set):** Lead ID (A1 prefix pending), Client, Phone, Entry channel (10-value enum A4), Source note, Campaign id, Order type (A6), Transaction value (unverified), Invoice # (`#INV-26-####`), Order date, Attachments flags (A5 ×4), Next follow-up, Status (derived A7), Assistance evidence, Review evidence, Notes.
- **Forms:** create/edit lead with department-specific section; validation: phone normalised + duplicate warning (A13), invoice digits → formatted, order date ≤ today, next follow-up required when status OPEN/FOLLOW-UP. Follow-up form: method, outcome enum (B1), next due, evidence URL/doc, note.
- **Never visible:** other sellers' leads, GP/costs/commission amounts of others, payroll, full marketing registry (G1).

### 5.2 Operations manager (`/operations`, `/sales` for Flowers, `/performance`)
- **Purpose:** Flowers operational approval (D23), incidents verification, date changes (reader), seller task control (D6–D8), exception log (D3), monthly confirmation (D4), missing follow-up queue (B3).
- **Pages:** Operations dashboard (§10.5); Incidents DT (Lead ref, Department, Severity, Preventable, Substantiated, Financial impact, Refund flag [D1 MISSING], Verified by/at, Counts as exception); Date changes DT (Lead, From → To, Conflicts, Evidence, Decision, Calendar updated); Exceptions log DT (D3, MISSING: Department, Category [per dept, Arabic labels], Employee, Date, Description, Impact, Verified); Confirmations (D4, MISSING): per cycle checklist → feeds owner Closed months; Seller tasks (D6–D8, MISSING; scope APPROVAL): roster, standards, generated tasks with outcome and manager ruling.
- **Approval behaviour:** verify/decide actions require `operations.incidents:verify`, `operations.date_changes:approve`; department scoping (D5) so Mohamed acts on Flowers only and Aya on Events only (needs `departmentId` filter on grant check — H7).

## 6. Events Sales (Aya, Ethar, Malak)

- **Central intake (`/crm/leads/new` Events):** fields per A8 (requirement, confirmed event date ≥ created, external/internal, execution owner, self-generated + origin evidence, location, campaign id); duplicate check client+event date (A13); Sales Owner assignment: round-robin over active Events sellers (A2, APPROVAL roster Q-12) with manual override by `crm.leads:assign`; id `EV-CENT-#####` (A2/X-10).
- **Seller update of assigned lead (A10):** sellers edit only the "Assigned Lead Updates" field group; central fields read-only; changes audited (`change_events`); conflict flag when central and seller values differ (computed, shown on lead header).
- **Pipeline:** Events stages New / Follow-up / Proposal-Quote / Won / Lost (A9).
- **Handover & closure (D11, MISSING):** closure fields on won Events lead (execution date, handover checklist, client confirmation, closure notes) on `/sales/handover`.
- **Events manager pages:** Sales dashboard (Events), Date changes approve, Incidents verify, department scorecards, targets (create; approve = owner).
- **Legacy 2024 clients (A12):** one-time import with `tags: legacy-2024`, visible in Customers with filter.

## 7. Marketing (Salma + team) — MISSING module

- **Purpose:** attribution of leads to channels/campaigns with evidence; campaign spend; deliverables; PR.
- **Pages:** `/marketing` dashboard (§10.6); `/marketing/attribution` DT (Lead id, Department, Owner, Entry channel, Source note, Campaign id, Proposed source, Evidence, Verified source, Verified by/on, Status [queue → triaged → verified]) with row action Verify (`marketing.attribution:write` — new grant); `/marketing/campaigns` (Campaign, Platform, Period, Spend [Finance-verified flag], Leads attributed, Verified revenue [read from finance aggregates, no per-invoice costs]); `/marketing/deliverables` (Owner, Type, Due, Team status, Manager approval — G5 vocabulary); `/marketing/pr` (G4).
- **Field restriction (G1):** marketing reads leads through a dedicated projection (`leadsForMarketing`) exposing only id, department, owner, channel, source, campaign, client name, created date — no finance values, no seller notes. Implemented as a service, not a UI filter.
- **Permissions:** new resources `marketing.attribution`, `marketing.campaigns`, `marketing.deliverables` added to `TENANT_GRANTS.marketing`; sellers get `marketing.attribution:read_own` to see their own attribution rows back.

## 8. Partner Control (Malak, Amr, Osama) — MISSING module

- **Pages:** `/partners/orders` DT (Invoice #, Partner, Item/gift, Lead id, Order date [from Finance], Coordination done [Malak], Finance handover [Amr], Warehouse handover [Osama], Closure [auto when all three], Notes); `/partners/opportunities` (C12: Opportunity, Stage, Probability, Expected revenue, Realised revenue/GP [finance grant], Owner).
- **Trigger:** lead flag `collaboration_gift` (A5) creates a partner order row (Q-23 for forgotten flags → manual add).
- **Permissions:** `partners.orders:read/write`, `partners.orders:finance_step` (finance), `partners.orders:warehouse_step` (warehouse template), `partners.opportunities:*`.

## 9. Customer Support (`/crm/inbox`, `/crm/tickets`) — see `05` §5 and `02` §E

Purpose: handle inbound conversations, review extraction, create tickets/leads for departments, human replies. Permissions as today (`customer_support` holds `crm.conversations:assign`, `crm.messages:write`, `crm.tickets:*`). No AI modes.

## 10. Dashboards — metric registry

Each metric: definition · source (service/table) · date basis · permission · drill-down · state when unavailable. Shared rule: no estimate drawn as revenue; "unverified" labelled; PendingState for approval-gated items.

### 10.1 Owner dashboard (`/owner` + `/` for owner)
| Metric | Definition | Source | Date basis | Permission | Drill-down | Unavailable state |
| --- | --- | --- | --- | --- | --- | --- |
| Verified revenue (dept) | Σ `sales_invoices.amount` for invoices with finance approval state approved | `invoices.ts` + `finance_approvals` | cycle 26→25 after C10; calendar month until then (label says which) | `finance.invoices:read` | `/finance/invoices?f.period=…` | "Cycle pending Q-16" |
| Verified GP (dept) | Σ published Calculated GP | `current_calculations` | same | `finance.gross_profit:read` | same | — |
| Target vs achievement | approved `sales_targets` for cycle vs verified revenue | `sales/operations.ts listTargets` | cycle | `sales.targets:read` | `/sales/targets` | "No approved target" |
| Open exceptions | count `finance_exceptions.status=open` by category | `finance/controls.ts` | current | `finance.exceptions:read` | `/finance/exceptions` | — |
| Payroll readiness | rows by status chain for selected cycle | `payroll/service.ts ownerPayrollOverview` | cycle | `owner.payroll:read` | `/owner/payroll` | — |
| Month lock status | per department confirmation + lock | closed months (F3) | cycle | `owner.month_end:read` | `/owner/closed-months` | "Lock workflow not yet built" |
| Pending approvals | targets, KPI sets, exceptional KPI | multiple | current | owner | approvals queue | — |
| Team performance | scorecards (achievement capped 100 %, coverage, cap) | `performance/scoring.ts` | cycle | `performance.scorecards:tenant` | `/performance` | — |
| Variable pay pool | Σ month-end variable pay | `owner_month_end_rows` | cycle | `owner.month_end:read` | `/owner/month-end` | "Imported value" badge |

### 10.2 Finance dashboard (`/finance`)
Invoices imported (count, by dept) · Costs incomplete (count `INCOMPLETE DIRECT COSTS`) · Exceptions by category · Pending signoff (batches) · Missing invoice statuses (C5) · Reconciliation mismatches · Chocolate lines/boxes (after C6) · Verified revenue & GP trend (chart, `finance.gross_profit:read`). Date basis: import batch date and order date; cycle after C10. Drill-downs to each finance page.

### 10.3 Flowers Sales dashboard (`/sales?department=Flowers`, manager view)
Department target vs verified sales (C10 gate) · Individual achievement table (sellers; Flowers sum warning Q-15) · Follow-up compliance (B5: completed on time ÷ due, dedup lead|due) · Overdue follow-ups (B2) · Leads without follow-up date (B3) · New qualified leads · Conversion rate (won ÷ created in cycle) · Order accuracy errors (D9, MISSING) · Incident cap warnings (D1). Permission: `crm.leads:department`, `sales.analytics:read`.

### 10.4 Events Sales dashboard (`/sales?department=Events`)
Same as 10.3 plus: Upcoming events by date (won leads with event date), Date changes pending (D2), Handover/closure completion (D11), Central leads awaiting routing (A2).

### 10.5 Operations dashboard (`/operations`)
Open incidents by severity · Pending verification · Date changes pending / conflicts · Exceptions log this cycle by category (D3) · Confirmations status (D4) · Task compliance (D8, MISSING/APPROVAL). Permission `operations.workspace:read`; tenant-wide only with `operations.incidents:tenant`.

### 10.6 Marketing dashboard (`/marketing`) — MISSING (G7)
Attribution queue size · Verified sources by channel · Campaign spend (finance-verified) · Leads per campaign · Verified revenue per channel (aggregate only, from finance; no per-invoice cost) · Deliverables on time · CAC/ROAS (only when spend verified and revenue verified; else PendingState).

### 10.7 Partner Control dashboard (`/partners`) — MISSING
Open partner orders by step owner (Malak / Amr / Osama) · Closed this cycle · Growth opportunities by stage with expected revenue (labelled estimate).

### 10.8 Employee workspace (`/me`)
Follow-ups due today / overdue · Open leads by status · My target & achievement (E2; PendingState until C10) · Tasks open · Assigned conversations · Draft commission (preview only; Q-01) · My scorecard (own snapshot only, `performance.scorecards:read`). Everything scoped by the session's employee id; no other employee's name appears.

## 11. Approval behaviour summary (UI contract)

| Action | Who | Grant | UI | Backend |
| --- | --- | --- | --- | --- |
| Approve target | owner | `sales.targets:approve` | row menu → confirm dialog | `approveTarget` (version) |
| Verify incident | dept manager | `operations.incidents:verify` (+ dept D5) | drawer with preventable/substantiated toggles | `verifyIncident` |
| Decide date change | Events manager | `operations.date_changes:approve` | drawer shows conflicts | `decideDateChange` |
| Review/approve invoice | finance | `finance.review:write`, `finance.approval:write` | invoice drawer | `reviewInvoice` |
| Resolve exception | finance | `finance.exceptions:resolve` | note required | `resolveException` |
| KPI set transition | owner / manager per state | `performance.kpis:write` | status stepper | `transitionKpi` |
| Lock month | owner | `owner.month_end:write` (new action) | checklist complete → Lock | F3 service (new) |
| Confirm extracted field / apply suggestion | assignee with target grant | target grant | inbox Extraction/Actions tabs | existing create/update services |

All approval buttons are rendered only when the grant is present *and* the server action re-checks it; department scoping (D5/H7) is a backend filter on the target record's `departmentId`.
