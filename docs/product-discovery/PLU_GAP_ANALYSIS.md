# PLU — Gap Analysis

Audit date: 2026-12-07. Read-only. Tags: **[F]** fact with evidence, **[I]** inference, **[?]** not verifiable in this pass. The reference inventory is `PLU_MODULE_INVENTORY.md`; the data model is `PLU_ARCHITECTURE_AND_DATA.md`.

Sections: 1 roles & permissions · 2 end-to-end workflows · 3 Owner workspace metric classification · 4 KPI & commission systems · 5 Finance gaps · 6 Import/Export gaps · 7 CRM & operations gaps vs client sources · 8 UI/UX gaps · 9 ERP-direction gaps · 10 roadmap & historical decisions · 11 open business questions · 12 risks · 13 verification limitations.

---

## 1. Roles & permissions

### 1.1 Role → resource matrix (code, `web/src/server/permissions.ts`) **[F]**

Actions: r read · w write · i import · e export · a assign/archive(customers/leads) · s resolve · A assign (tasks/conversations/tickets) · scope: **T** tenant, **D** department, otherwise own/team by `ownership.ts`.

| Resource | owner | finance | sales | marketing | manager | customer_support | employee |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `dashboard` | r | r | r | r | r | r | r |
| `finance.invoices` | r w i e | r w i e | – | – | – | – | – |
| `finance.costs`, `finance.gross_profit` | r w / r | r w / r | – | – | – | – | – |
| `finance.exceptions` | r a s | r a s | – | – | – | – | – |
| `finance.reconciliation` | r w | r w | – | – | – | – | – |
| `finance.review`, `finance.approval` | w | w | – | – | – | – | – |
| `finance.analytics` | r | r | – | – | – | – | – |
| `owner.payroll` | r w i e | – | – | – | – | – | – |
| `owner.month_end` | r w i | – | – | – | – | – | – |
| `import` | commit | commit | – | – | – | – | – |
| `sales.operations` | r | – | r | – | r | – | r |
| `sales.orders` | r w | r | r w | – | r | – | – |
| `sales.evidence` | r w | – | r w | – | r w | – | – |
| `sales.targets` | r w | – | r | – | r | – | – |
| `sales.analytics` | r | – | – | – | – | – | – |
| `crm.customers` | r w archive e **T** | – | r w | – | r **D** | r **T** | r |
| `crm.contacts` | r w | – | r w | – | – | r | – |
| `crm.notes` | r w | – | r w | – | – | r w | – |
| `crm.activity` | r | – | r | – | r | r | – |
| `crm.leads` | r w archive e **T** A | – | r w | r **T** | r **D** | r **T** | r |
| `crm.pipeline` | r w | – | r | – | r | r | – |
| `crm.tasks` | r w A e | – | r w | – | r | r w | r w |
| `crm.followups` | r w e | – | r w | – | r | r w | r w |
| `crm.channels` | r w | – | – | – | r | r | – |
| `crm.conversations` | r w A s e **T** | – | r w | – | r **D** | r w A s **T** | r |
| `crm.messages` | r w | – | r w | – | – | r w | r |
| `crm.tickets` | r w A s e **T** | – | r w | – | r **D** | r w A s **T** | r |
| `crm.notifications` | r | – | r | – | r | r | r |
| `organization.settings`, `organization.users` | r w | – | – | – | – | – | – |
| `studio`, `formula`, `finance.calculations` | technical role only (`scortech_technical`, `access.ts`) | | | | | | |
| `platform.dashboard` | `platform_administrator` only | | | | | | |

Custom roles can be composed from grants the acting owner holds (`/admin/access`). **[F]**

### 1.2 Backend vs frontend enforcement **[F]**

| Control | Backend | Frontend |
| --- | --- | --- |
| Page access | `getSession()` + `hasGrant()` or `require*()` at the top of every page/action read in this pass | Rail hides links (`layout.tsx`) |
| Row scope | RLS on `organization_id`; `ownership.ts` scope SQL (own/team/department/tenant) in CRM list and detail queries | None |
| Field scope | Finance cost/GP columns stripped in services; `field_permissions` for configurable fields | Columns simply absent |
| Technical resources | `hasGrant` returns false for non-technical roles even if a grant row exists | Rail |
| Rate limits | `rate_buckets` (finance review 30/min, reconcile 10/min, order refs 60/min); login limiter in memory | None |

Enforcement is server-side; the UI is a convenience filter. **[F]**

### 1.3 Gaps **[F]**

- `/analytics` counts whole-organization rows for any role with the resource read grant (ignores row scope) — `docs/PLU_DUPLICATION_AUDIT.md` "needs a decision before release".
- `ai_dispatch_jobs` (migration `0014`) carries `organization_id` but has no RLS policy; every other tenant table (87/93) is covered. Global tables without RLS by design: `users`, `auth_sessions`, `roles`, `user_roles`, `rate_buckets`.
- `employee` role can reach `/me` which links to `/sales/targets` without `sales.targets:read` → `/denied`.
- `manager` has no `crm.contacts:read`, so customer detail pages render without contacts for managers **[I]**.
- `marketing` role has only leads read; no marketing module exists.
- Named approvers in workbooks (Mohamed, Amr, owner) are not roles; no "approver" grant separate from `finance.approval:write` for sales-manager approvals (S2 in `docs/integration/OPEN_DECISIONS.md`).
- `docs/ROLE_PERMISSION_MATRIX.md` is stale relative to code.
- No MFA, no password policy document, no session listing for users.

---

## 2. End-to-end business workflows

Legend: **Connected** = each step writes or reads a linked record in PLU; **Manual** = a person re-keys or uploads; **Missing** = no PLU step.

### 2.1 Lead → Deal → Order → Invoice → Payment → Finance verification → Commission → Payroll **[F]**

| Step | PLU today | Link to next step |
| --- | --- | --- |
| Lead captured | `leads` (manual form or exchange import; WhatsApp conversation can be linked to a customer, not auto-converted to a lead) | Connected to customer |
| Deal won | Stage move to Won + `leads.status = won` | **Missing** → no order created |
| Order | `external_order_refs` created by API caller or manually on `/sales/orders`; optional `lead_id`, `invoice_reference` text | Loose: text reference |
| Invoice | `sales_invoices` from Ossos export (upload or exchange); `lead_id` text → `linkInvoiceIdentities` resolves `crm_lead_id` when exactly one lead matches | Connected to lead by text match only |
| Payment | **Missing** (no table). Events "payment confirmed" is a handover note | — |
| Finance verification | Exceptions → review → approval snapshot | **Missing** → does not flag lead or month-end |
| Month-end revenue/GP | `owner_month_end_rows` imported values | **Missing** computation from invoices |
| KPI / commission | Not implemented | — |
| Payroll | `owner_payroll_rows`; `sales_variable_pay`, `backend_bonus` typed manually by the owner | **Manual** |

Verdict: **Disconnected** at won→order, order→invoice (text only), invoice→month-end, month-end→payroll. **[F]**

### 2.2 Customer service: Message → Conversation → Ticket → Resolution **[F]**

WhatsApp/manual message → `communication_identities` → `conversations`/`messages` → claim/assign → optional ticket (manual or auto-extraction job behind flag) → `ticket_events` → resolve/reopen → notifications. **Connected** end-to-end within PLU; WhatsApp live path unverified.

### 2.3 Finance control: Import → Calculate → Exception → Review → Approve → Lock **[F]**

Upload/exchange → `import_batches` → `sales_invoices` → recalc (3 equations) → `syncFinanceExceptions` → `/finance/exceptions` resolve/assign → `/finance/signoff` review/approve with snapshots → material cost change supersedes → `calculation_period_locks` freeze results. Reconciliation: `expected_invoices` → scan → cases → resolve. **Connected.** Missing: day-25 cycle, lead flag-back, priority severities.

### 2.4 Sales operations: Target → Activity → Evidence → Handover → Achievement **[F]**

Targets stored with versions and approval; evidence and handovers recorded; **achievement, scores and KPI results are not computed**. Disconnected at the end.

### 2.5 Owner: Payroll month **[F]**

Import payroll shells → owner enters salary/additions/deductions/variable/bonus → engine sets final payroll and status → owner records transfer date/reference → status "TRANSFER RECORDED". Connected inside the module; **no input from invoices, targets, KPI or commission**; month lock and incentive verification are typed flags, not derived from `calculation_period_locks` or approvals.

### 2.6 Data operations: Workbook → Exchange → Records **[F]**

Profile → preview → commit → provenance → optional job. Connected; export only for invoices.

---

## 3. Owner workspace — metric classification

Compared with `data/01 Master — Owner & Finance/P&L — Owner Finance & Payroll — LIVE.xlsx` (6 sheets: Owner Dashboard / Month-End Control / Payroll / Payroll Transfer / Closed Months / START HERE per `docs/WORKBOOK_INVENTORY.md`) **[F]**; individual payroll values are not reproduced here.

| Metric / field | Where in PLU | Classification |
| --- | --- | --- |
| Salary payable, approved additions, deductions, sales variable pay, backend bonus | `owner_payroll_rows`, editable on `/owner/payroll` | **Manual input** (all salaries blank after import) |
| Owner approval | engine `liveOwnerApproval` | **Automatically calculated** (from salary presence) |
| Final payroll | `liveFinalPayroll` | **Automatically calculated** (gated by typed Yes flags) |
| Payroll status | `livePayrollStatus` | **Automatically calculated** |
| Month locked, incentive verified | typed text `Yes`/blank | **Manual input** (not derived) |
| Transfer date, transfer reference | typed | **Manual input** |
| Payroll overview tiles (`ownerPayrollOverview`) | counts by status | **Automatically calculated** (counts) |
| Target EGP, verified revenue, achievement %, commissionable GP, KPI score %, KPI reward, sales commission, total variable pay, post-incentive net profit, margin % | `owner_month_end_rows` | **Imported historical values** (`value_provenance = imported_source`); not recalculated |
| Control status, owner approved source, month locked (month-end) | `owner_month_end_rows` | **Imported** |
| Workbook "Owner Dashboard" charts / totals by department | — | **Not implemented** |
| Closed Months list | `calculation_period_locks` (invoice side) vs `owner_month_end_rows.month_locked` (text) | **Partially implemented**, not linked |
| Payroll Transfer sheet (external IMPORTRANGE) | quarantined rows | **Not recoverable** (D16) |
| Revenue, GP, margin totals anywhere in the Owner UI | — | **Not implemented** (dashboard explicitly shows counts only) |
| Mock / placeholder | `/me/commission` example figures (`142500/150000/5000`) | **Mock** — not owner workspace but visible to every role |

**[F]** Payroll is owner-only; finance does not receive salary grants (comment in `permissions.ts`). **[F]** Payroll identity is employee *name*; renames or spelling variants create new identities.

---

## 4. KPI & commission systems

### 4.1 What exists **[F]**

| Artifact | Location | Status |
| --- | --- | --- |
| Sales KPI registry (weights per department) | `docs/PLU_SALES_KPI_REGISTRY.md` | Draft document |
| Operations KPI registry | `docs/PLU_OPERATIONS_KPI_REGISTRY.md` | Draft document |
| Commission engine spec (tiers) | `docs/PLU_COMMISSION_ENGINE.md` | Draft document |
| Compensation policy decisions | `docs/PLU_COMPENSATION_POLICY_DECISIONS.md` | 9 pending |
| Draft tier function | `web/src/server/crm/commission.ts` (`draftEstimatedCommission`, `draftTeamLeaderSplit`), 2 unit tests | Code, unused in business flow |
| Acceptance payroll multipliers | `web/src/server/payroll/engine.ts` (0/0.5/0.75/0.9/1.0/1.1/1.2) | Tests only (D17) |
| `sales_targets` | table + `/sales/targets` | Stored; achievement not computed |
| `operational_evidence` | table + `/sales/evidence` | Evidence stored; no scoring |
| Employee performance registry | `docs/PLU_EMPLOYEE_PERFORMANCE_REGISTRY.md`; team table counts | Counts only, "not scores, rankings, weights, or commissions" (dashboard copy) |

No `kpi_*` or `commission_*` tables exist. **[F]**

### 4.2 Comparison with client sources **[F]**

| Source | Content | PLU |
| --- | --- | --- |
| `data/JDs, KPIs & Commissions Sales & Operation Teams.docx` (management discussion draft) | Job descriptions; KPI tables per role; commission bands as % of target commission by achievement band (85% to ≥120%) | Tables match `PLU_SALES_KPI_REGISTRY.md` / `PLU_COMMISSION_ENGINE.md` wording (docs subagent). Treated by both this audit and the repo as **draft, not approved policy** |
| `data/06 Manager Controls/P&L — Manager Controls.xlsx` KPI sheets | Flowers weights: Revenue 15, High-Value 20, Chocolate 20, After-Sales 10, CRM 10, Accuracy 10, Attendance 5, Delivery 5, Collaboration 5. Events weights: Revenue 10, GP 10, AOV 15, Self-gen 15, External 10, Readiness 25, After-Sales 10, CRM 5 | Not implemented; registries record them as unpublished |
| Flowers/Events LIVE KPI Evidence, Follow-up KPI, Order Accuracy KPI sheets | Monthly inputs and caps | Evidence table only |
| Owner workbook Month-End Control | `kpi_score_pct`, `kpi_reward_egp`, `sales_commission_egp` | Imported numbers only |

### 4.3 Gaps

- No approved KPI definitions, weights, caps, data sources, or period rules (pending decisions in `docs/PLU_COMPENSATION_POLICY_DECISIONS.md`).
- No achievement computation from targets vs verified revenue.
- No link between finance-approved invoices and commissionable revenue.
- Commission preview page shows invented numbers to all roles — should be hidden or clearly labelled sample data **[I]**.
- "Finance Verified?" and "Finance Approved?" workbook flags have no counterpart on leads/targets.

---

## 5. Finance gaps **[F]**

| Gap | Detail | Source |
| --- | --- | --- |
| Signoff cycle | Day-25 cutoff vs financial completion date undecided (D10); lead-id fallback (D11); column types (D12) | `docs/OPEN_BUSINESS_DECISIONS.md` |
| Duplicate action text (D13), review priorities HIGH/CHECK (D14), missing-invoice status list (D15) | Not reproduced; severity fixed `review` | same |
| External Google tabs (D16) | Signoff spill, Payroll Transfer, Month-End Control source unavailable | same |
| Chocolate formulas | Computed in TS and stored, but "unpublished" per D6 follow-up; not in Studio | D6 follow-up |
| Revenue/GP totals | No sum anywhere; dashboard explicitly count-only | `page.tsx` copy |
| Rule duplication | SQL exception rules and TS gate repeat equations | `PLU_EQUATION_INVENTORY.md` |
| Two import paths | Legacy headers and exchange profiles | §6 |
| Period lock vs month-end lock | Two unlinked flags | §3 |
| Text label matching | Exceptions/status by label strings; renaming a label breaks counts | `PLU_EQUATION_INVENTORY.md` |

## 6. Import/Export gaps **[F]**

- Exchange-center export limited to `sales_invoice`. CRM exports exist but live on each list page (`/crm/{customers,contacts,leads,tasks,follow-ups,tickets}/export`, CSV/XLSX). No export for payroll, month-end (despite `owner.payroll:export` grant), conversations, messages, evidence, targets.
- Datasets declared in `contracts.ts` but disabled: products, invoice lines, direct costs, employees, marketing records, partners, KPI results, monthly results, conversation history.
- No scheduled/API-pull import; no column auto-mapping by header similarity **[I]** (not found). Template download and row-error download exist (`/exchange/template`, `/exchange/jobs/[id]/errors`).
- `sales_invoices` lacks a direct link to `exchange_jobs`.
- Stale e2e expectation on `/exchange`.
- Ossos literals in `source_sheet` defaults and labels.

## 7. CRM & operations gaps vs client sources **[F]**

From `docs/PLU_CLIENT_REQUIREMENTS_COVERAGE.md` (ids retained) plus this pass:

- FL-1 / EV-1: workbook lead fields (entry channel list, campaign id, attachment flags, Google review evidence, sales-assistance evidence, Sales Owner vs Execution Owner, website attribution) not configured.
- FL-2: client stage list not recovered; qualification status and close date absent.
- FL-3: `On Time?` and action-required automations not republished.
- FL-7: shift tasks, task standards, missing-follow-up detection not modelled.
- FL-8/9, EV-5/6: scores and caps not built.
- FL-12: subscription interest not modelled.
- FL-13: no rule blocking a Flowers target for Malak.
- EV-2: quick notes attach to customers, not leads.
- EV-4: no date-change approval engine or calendar.
- Marketing (4.3), Partner (4.4), Manager Controls (4.5), monthly results (4.6): not started.
- No product/catalog, no order lines, no quotation; `estimated_value` on lead is the only money field.
- No pipeline/stage admin UI; no task edit/archive; documents backend-only; saved views only on leads and tickets.
- No in-app help/manuals; Arabic limited to navigation labels, column `label_ar`, and direction.

## 8. UI/UX gaps **[F]**

- No `error.tsx`/`not-found.tsx`; single loading skeleton; no toasts.
- Table features uneven (sorting and column visibility only on invoices and leads; no bulk actions; no column ordering/resizing; exports present on invoices and CRM lists, absent elsewhere).
- Radix UI, cva, clsx, tailwind-merge installed but unused; styling split between global semantic CSS and page-local Tailwind; inconsistent button classes; `--color-line` defined twice.
- Charts limited to an inline SVG histogram (dashboard) and text series (analytics); no chart drill-down.
- Legacy import button in `invoice-toolbar.tsx` targets an element id that does not exist (`invoice-import-file`) — likely non-functional from the toolbar (**[?]** not browser-tested).
- "New activity" zero-baseline wording survives in finance reports and analytics against the premium design rules.
- Hydration warning reported; p95 latency above target at 15 users; `/admin/access` HTTP 500 observed under load.
- Pending states only on some forms.
- Placeholder pages (`/me/monthly-results`, `/me/commission`) visible to all roles.
- Orphan routes (`/studio/coverage`, `/owner/month-end`) not in the rail.

## 9. ERP-direction gaps (native ERP vs today) **[I]** from **[F]** schema

| Required for native ERP | Today |
| --- | --- |
| Products / variants / prices | None (`product_name` text on chocolate lines only) |
| Native orders with lines | `external_order_refs` header only, no lines, no amounts beyond `authorized_value` |
| Native invoices issued by PLU | `sales_invoices` import-shaped (`source_sheet` NOT NULL, Ossos columns) |
| Payments / allocations | None |
| Direct costs per order line | Three invoice columns only |
| Expenses / month-end computation | Imported aggregates |
| Inventory / suppliers / purchasing | None (excluded in Phase 00) |
| Period close linking invoices, payroll, month-end | Separate flags |
| Vendor-neutral naming | `ososs_*` columns, headers, labels, exception category |
| Ownership doc | `CRM_ERP_OWNERSHIP_MATRIX.md` assigns these to an external ERP |

Proposal and approval list: `PLU_ARCHITECTURE_AND_DATA.md` §8.

---

## 10. Roadmap & historical decisions **[F]**

### 10.1 Delivery history (git, `plu/`)

| Date | Commit | Content |
| --- | --- | --- |
| 2026-12-02 | `4a31c89` baseline, `4dc8aa0` Data Exchange + customer core, `6e16431` Phase 04, `07a6abb` Phase 05 | Phases 00–05: discovery, foundation, Column Manager, Equation Studio, Data Exchange, CRM relationships, communications & tickets |
| 2026-12-03 | `ba9c9f7` production engineering, `c8e9167` Phase 06, `253006d` Phase 07 | Sessions/versions/idempotency, administration, analytics, worker; finance operations, reconciliation, controls |
| 2026-12-04 | `d1e01e2` Phase 09, `5ffdc63` premium SaaS upgrade, `1845d1c` Rust scaffold | Sales operations and ERP integration readiness, redesign, Rust backend |
| 2026-12-05 → 07 | uncommitted | WhatsApp ticket automation (`0015`, `0016`), owner payroll & month-end (`0017`), `/me` workspace, integration adapters, live workbook migration |

### 10.2 Documented roadmap (`docs/PLU_REVISED_ROADMAP.md`, `docs/PLU_FINAL_PRODUCT_ACCEPTANCE.md`, `docs/PLU_RUST_AXUM_ARCHITECTURE.md`)

- Close acceptance gates: integration tests on DB, perf at 15 users, docker build, hydration warning.
- Resolve D10–D16 with finance; obtain salaries for payroll.
- Activate WhatsApp and (optionally) Groq behind flags.
- Build KPI/commission after policy approval.
- Migrate server logic to Rust/Axum (inventory in `docs/PLU_BACKEND_MIGRATION_INVENTORY.md`).
- Marketing, Partner, Manager Controls modules — listed as not started.

### 10.3 Approved business decisions (D1–D9, `docs/OPEN_BUSINESS_DECISIONS.md`)

D1 shared `sales_invoices`, duplicate count per department · D2 keep both duplicates labelled · D3 re-import preserves manual costs when blank · D4 `numeric(18,4)`, no rounding · D5 blank ≠ zero · D6 chocolate not on invoice page · D7 Owner and Finance open the ledger, Sales cannot · D8 amount imported, not derived · D9 actual delivery manual. Resolved 2026-12-07: D17 live payroll formulas authoritative; D18 payroll identity month+department+name.

### 10.4 Key architectural decisions

Four-layer modular monolith, tenant RLS, department as data (Phase 00); restricted formula language with published versions (Phase 02); "one record, two views" for leads/pipeline; stage-kind event rule as target definition of Won/Lost (duplication audit); invoice approval never moves a lead (F-APP-8); payroll owner-only; TypeScript authoritative until Rust parity (Rust doc).

---

## 11. Open business questions (need the client's answer)

1. Is a native PLU ERP confirmed, and which of products, orders, invoices, payments, costs, expenses, inventory are in scope? Does Ossos remain the legal invoicing system?
2. Signoff cycle: order date with day-25 cutoff or financial completion date (D10)? Lead-id fallback allowed (D11)? Column K/L types (D12)?
3. Exception priorities and action texts (D13, D14); official missing-invoice status list (D15).
4. Are the external Google tabs still a system of record, and can they be exported (D16)?
5. Salaries for the 25 payroll employees; who enters them and when; approval chain (owner only?).
6. Which revenue figure feeds month-end: invoice amount, approved GP ledger, or Ossos export?
7. KPI weights, caps, period, data sources and commission bands — approve or revise the draft docx.
8. Named approvers (Mohamed, Amr) → roles or named users? Sales-manager approval separate from finance approval?
9. Seller roster (Dina vs Adham; Malak scope) and target rules (FL-13).
10. Lead stage list and qualification statuses per department (FL-2).
11. Is Arabic UI required beyond navigation labels (D20)?
12. Should chocolate formulas be published in Studio (D6 follow-up) and should payroll formulas move into Studio?
13. Who owns the `scortech_technical` account and the Studio in production?
14. Marketing/Partner/Manager Controls priority order.

## 12. Risk register (merged with `docs/PLU_COMPLETE_PRODUCT_AUDIT.md` R-1…R-15) **[F]**/**[I]**

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Uncommitted work lost or merged untested | High | High | Commit, run integration suites on a DB, update acceptance report |
| Analytics scope leak (counts) | Medium | Medium | Apply `ownership` scope in `analyticsReport` |
| Payroll data wrong due to name identity or missing salaries | Medium | High | Link `employee_id` as identity; enter salaries under approval |
| Performance below target at 15 users | High | Medium | Profile heavy pages (`/admin/access`), add indexes, caching |
| Ossos rename churn when native ERP lands | High | Medium | Additive renames with views; label maps |
| Rule drift (SQL vs engine) | Medium | Medium | Generate exception SQL from published equations or compute in engine |
| Two backends diverge (TS vs Rust) | Medium | High | Freeze Rust until parity plan and CI exist |
| Missing client sources | High | Medium | Re-export Drive; obtain external sheet |
| Secrets in compose / unused env keys | Medium | Medium | Move to secret store; prune `.env` |

## 13. Verification limitations in this pass **[F]**

- Postgres on `localhost:5433` did not answer; Docker Desktop processes were running but the container was not reachable; `http://localhost:3200/api/health` timed out. No integration, e2e, or live-count verification was performed. Counts come from 2026-12-07 repo documents.
- Rust workspace not compiled (toolchain mismatch recorded earlier).
- Five exploration subagents failed mid-audit and were replaced; the three replacements (Studio/formula engine, UI/UX & test tooling, schema/RLS) completed after the first draft and their findings were folded in (RLS coverage, formula language details, export routes, UI dependency usage, doc discrepancies). Unit-test case counts differ slightly between counting methods (56 unit + 68 integration here vs 130 total by the tooling subagent's `it(` grep); the file lists agree.
- Client `.xlsx`/`.docx` files were read through repository extracts (`plu/audit-raw/*`, `docs/WORKBOOK_INVENTORY.md`, `docs/LIVE_WORKBOOK_*`) and the earlier data subagent, not re-opened cell by cell.
- No secrets, credentials, individual payroll values or customer contact details were read into or reproduced in these documents.
