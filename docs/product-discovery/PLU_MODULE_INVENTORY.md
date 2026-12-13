# PLU — Module Inventory

Audit date: 2026-12-07. Read-only. Paths are relative to `plu/web/src` unless prefixed. Tags: **[F]** fact with evidence, **[I]** inference, **[?]** not verifiable in this pass.

## Status legend

| Status | Meaning used here |
| --- | --- |
| Fully implemented and verified | Code present on server and UI; an automated test (Vitest/Playwright) or a recorded run in a phase document exercises the behavior |
| Implemented but not verified | Code present; no test or recorded run found for the behavior, or the code is uncommitted and the earlier verification predates it |
| Partially implemented | Some of the workbook/business behavior exists; named parts missing |
| UI only | Screen exists; the data is static, hard-coded, or not persisted |
| Backend only | Table or service exists; no screen reaches it |
| Planned | Described in a repository document with no code |
| Not implemented | Required by a client source; no document plans it and no code exists |
| Unknown | Could not be determined read-only |

Verification baseline **[F]**: recorded phase records state 80 integration Vitest tests and 16 Playwright tests passing through Phase 07 against a dedicated database (`docs/TEST_RESULTS.md`, `docs/PHASE_07_*`). The 2026-12-07 `docs/PLU_ACCEPTANCE_REPORT.md` records 9 Vitest files / 36 unit tests passing and integration suites blocked because Postgres was not reachable. This audit counted test cases by regex (`it(`/`test(`): 16 unit-test files, 56 unit cases; 11 integration files (`*.integration.test.ts`), 68 cases; 8 Playwright specs, 17 cases. Nothing was executed in this pass (Postgres on 5433 not reachable; see Overview §10).

---

## 1. Platform and security

### 1.1 Authentication & sessions

- **Purpose:** Email + password login, JWT cookie bound to a DB session row.
- **Business value:** Single sign-on surface for all tenant roles; forced password change for temporary passwords.
- **Users:** Everyone.
- **Routes:** `/login`, `/account/password`, `/denied`.
- **Server:** `server/auth.ts` (`getSession`, `requireUser`, cookie `plu_session`, jose JWT, bcryptjs, 12-hour expiry, `auth_sessions` row with revocation), `app/login/actions.ts`.
- **Tables:** `users`, `auth_sessions`, `user_roles`, `organization_memberships`.
- **Workflows:** Login → session → forced password change when `must_change_password`. Deactivation/reset revokes sessions.
- **Rate limit:** 8 failed attempts per email per minute, **in-process memory** (`docs/PRODUCTION_ENGINEERING_STANDARDS.md`).
- **Tests:** `server/foundation.integration.test.ts` (11 cases, tenant isolation and sessions), `e2e/phase06.spec.ts`.
- **Status:** Fully implemented and verified (Phase 06). **[F]**
- **Risks:** In-memory limiter does not survive multiple instances; no MFA; no password-policy document.

### 1.2 Roles, grants, row-level security

- **Server:** `server/permissions.ts` (`TENANT_GRANTS`, `PLATFORM_GRANTS`), `server/access.ts` (`hasGrant`, technical resources, confidential cost fields), `server/tenant.ts` (`withTenant`, `set_config('app.current_org', …, true)`), SQL policies in `drizzle/0002_tenant_foundation.sql` and later migrations.
- **Tables:** `roles`, `permission_grants`, `field_permissions`.
- **RLS coverage:** 87 of 93 tables carry a `tenant_isolation` policy with `FORCE ROW LEVEL SECURITY`; direct `organization_id = app_current_org()` or an `EXISTS` join through the parent (fields → datasets, formula children → formulas, calculation children → invoices, batch rows → batches). **No RLS** on `users`, `auth_sessions`, `roles`, `user_roles`, `rate_buckets` (global tables) and on **`ai_dispatch_jobs`**, which has an `organization_id` column but no policy (`drizzle/0014_conversation_ownership.sql`). The app DB role `plu_app` is created `NOBYPASSRLS` by `web/scripts/ensure-app-role.mjs`, not by a migration. **[F]**
- **Status:** Fully implemented and verified (`foundation.integration.test.ts`, `studio-access.test.ts`, `crm/ownership.*.test.ts`). **[F]**
- **Risks:** `/analytics` counts ignore row scope (`docs/PLU_DUPLICATION_AUDIT.md`, open security-relevant item). `ai_dispatch_jobs` relies on application filtering only. Technical role has no provisioned account.

### 1.3 Access administration

- **Routes:** `/admin/access` (users, roles, teams, custom roles, temporary passwords, deactivate), `/admin/supervision` (work counts per employee), `/admin/operations` (jobs, import batches, period locks).
- **Server:** `server/admin/directory.ts`, `server/jobs/queue.ts`, `app/admin-actions.ts` **[I]** (exact file name not re-read).
- **Tables:** `users`, `employees`, `teams`, `roles`, `permission_grants`, `jobs`, `import_batches`, `calculation_period_locks`.
- **Status:** Fully implemented and verified (Phase 06 Playwright). `docs/PLU_ACCEPTANCE_REPORT.md` observed an HTTP 500 on `/admin/access` under load on 2026-12-07 — **[?]** cause not identified.
- **Risks:** 15-seat advisory lock; no email invitation (no mail provider).

### 1.4 Platform administrator

- **Grant:** `platform.dashboard:read` only. Sees no tenant records. Dashboard shows a notice.
- **Status:** Fully implemented and verified. **[F]**

### 1.5 Job queue & worker

- **Server:** `server/jobs/queue.ts` (`FOR UPDATE SKIP LOCKED`, fence token, 60 s lease, 5 attempts), `server/jobs/worker.ts`, `npm run worker` (one pass, `PLU_POOL_MAX=2`).
- **Job types:** `finance.recalculate`, `finance.import`, `finance.reconcile` only.
- **Status:** Fully implemented and verified (Phase 06/07). **[F]** Not a daemon; nothing schedules it. **[F]**

### 1.6 Live refresh

- `GET /api/events` polls `change_events` every 15 s and asks the page to refresh when a visible event arrives (`server/finance/controls.ts` `eventVisible`, `components/live-refresh.tsx`, `components/dirty-watcher.tsx`).
- **Status:** Implemented but not verified (no test exercises SSE). **[F]**

### 1.7 Observability & health

- `GET /api/health` (status + DB time); `proxy.ts` JSON request log; deadlock retry (40P01/40001).
- **Status:** Implemented but not verified. No metrics export, no pool-wait metrics. **[F]**

---

## 2. CRM core

### 2.1 Customers & contacts

- **Routes:** `/crm/customers`, `/crm/customers/new`, `/crm/customers/[id]`, `/crm/contacts`.
- **Server:** `server/crm/customers.ts` (create/update with `record_version`, idempotency, notes, external refs, activities), `server/crm/ownership.ts` (scope: own / team / department / tenant).
- **Tables:** `customers` (`kind` individual|business), `contacts`, `customer_external_refs`, `customer_activities`, `document_references`, `saved_views`.
- **Data entry:** Manual forms; exchange import profiles `customer`, `contact`.
- **Status:** Fully implemented and verified (`crm.integration.test.ts`, `phase04.integration.test.ts`, `e2e/customers.spec.ts`, `e2e/phase04.spec.ts`). **[F]**
- **Exports:** CSV/XLSX route handlers gated by `*:export` grants — `/crm/customers/export`, `/crm/contacts/export`, `/crm/leads/export`, `/crm/tasks/export`, `/crm/follow-ups/export`, `/crm/tickets/export` (filtered by the current query). **[F]**
- **Saved views:** `saveViewAction` on `/crm/leads` (incl. column checkboxes) and `/crm/tickets`; `saved_views` table. **[F]**
- **Gaps:** No merge/duplicate detection; saved views exist only on leads and tickets; documents are backend-only (`server/crm/documents.ts`, no upload UI).

### 2.2 Leads & pipeline

- **Routes:** `/crm/leads`, `/crm/leads/new`, `/crm/leads/[id]`, `/crm/pipeline` (board, `components/pipeline-board.tsx`).
- **Server:** `server/crm/leads.ts` (`LD-#####` numbering via `lead_counters`, stage moves write `lead_stage_events` in one transaction, lost reason required, `crmDashboard`), `server/crm/pipelines.ts` **[I]**.
- **Tables:** `leads` (requires `customer_id`), `pipelines`, `pipeline_stages`, `lead_stage_events`.
- **Seeded pipelines:** `default`, `flowers`, `events`; stages New → Working → Proposal → Won → Lost (`drizzle/0007`). No admin UI to edit pipelines. **[F]**
- **Status:** Fully implemented and verified (Phase 04). **[F]**
- **Gaps:** No quotation/opportunity/product-line on a lead; workbook fields (entry channel list, campaign id, attachment flags, Google Review evidence, Website attribution, Sales Owner vs Execution Owner) not configured (`docs/PLU_CLIENT_REQUIREMENTS_COVERAGE.md` FL-1, EV-1); "Won" defined three different ways across screens (`docs/PLU_DUPLICATION_AUDIT.md` §3).

### 2.3 Tasks & follow-ups & My Work

- **Routes:** `/crm/tasks`, `/crm/follow-ups`, `/crm/my-work`, `/me` (+ `/me/closed-deals`, `/me/performance`, `/me/monthly-results`, `/me/commission`).
- **Server:** `server/crm/work.ts` (`createTask`, `completeTask`, `recordFollowUp`, `listTasks` with `view` and `assigned`, `myWork`, `taskCounts`), `server/crm/employee-workspace.ts` (`employeeWorkspaceHome`, uncommitted).
- **Tables:** `tasks`, `follow_ups`.
- **Status:** Tasks/follow-ups: Fully implemented and verified (Phase 04). `/crm/my-work`: Implemented but not verified. `/me`: Implemented but not verified (uncommitted). `/me/performance`: counts only. `/me/monthly-results`: **UI only** (placeholder text). `/me/commission`: **UI only** — calls `draftEstimatedCommission` with hard-coded `142500 / 150000 / 5000` example values (`app/(app)/me/commission/page.tsx`). **[F]**
- **Gaps:** No task edit/archive; no shift/area/measure/task-standard model (FL-7); `/me` links `/sales/targets`, which the `employee` role cannot read (`sales.targets:read` is not in its grants) **[F]**.

### 2.4 Document references

- **Server:** `server/crm/documents.ts`; table `document_references` (invoice reference links hidden without `finance.invoices:read`).
- **Status:** Backend only. **[F]**

### 2.5 Global record search

- `GET /crm/search` route handler + `components/record-search.tsx` dialog in the shell.
- **Status:** Implemented but not verified. **[F]**

---

## 3. Communications & service

### 3.1 Inbox & conversations

- **Routes:** `/crm/inbox`, `/crm/inbox/new`, `/crm/inbox/[id]`; components under `components/inbox/*`.
- **Server:** `server/crm/inbox.ts`, `server/crm/conversations.ts` **[I]**, `server/crm/ownership.ts` (claim/takeover with `assignment_version`, migration `0014`).
- **Tables:** `channels`, `conversation_statuses`, `communication_identities`, `identity_link_events`, `conversations`, `conversation_events`, `conversation_reads`, `messages`, `message_attachments` (schema only, no bytes stored), `ai_dispatch_jobs`.
- **Status:** Fully implemented and verified (`phase05.integration.test.ts`, `e2e/phase05.spec.ts`, `ownership.integration.test.ts`). **[F]**
- **Channels:** Manual/internal channel is the only one exercised in tests. **[F]**

### 3.2 WhatsApp Cloud API

- **Server:** `server/crm/whatsapp.ts` (Graph API send, HMAC signature verification), `app/api/webhooks/whatsapp/route.ts` (verify + receive), `server/crm/whatsapp-tickets.ts` (auto-ticket extraction, migrations `0015`, `0016`).
- **Flags:** `WHATSAPP_ENABLED`, `WHATSAPP_AUTO_TICKETS`, `AI_*`, `GROQ_ENABLED` — all `false` in `docker-compose.yml`. **[F]**
- **Tests:** `whatsapp.test.ts` (2), `whatsapp-tickets.test.ts` (4), `ai-handling.test.ts` (1) — unit-level with fakes.
- **Status:** Implemented but not verified against the live provider. Screenshots of live WhatsApp conversations exist in the repo per the docs subagent, but no recorded end-to-end test. **[F]**
- **Groq / AI:** Env keys only; **no HTTP client exists**; `ai-handling.ts` is a fake adapter and extraction falls back to rules labelled `groq-fallback-rules`. **Status: Not implemented (AI), Planned (docs).** **[F]**

### 3.3 Tickets

- **Routes:** `/crm/tickets`, `/crm/tickets/new`, `/crm/tickets/[id]` (`components/ticket-board.tsx`).
- **Server:** `server/crm/tickets.ts` (numbering, categories/statuses/priorities per tenant, SLA/overdue, reopen, internal notes, link to conversation, field provenance for extracted fields).
- **Tables:** `ticket_counters`, `ticket_categories`, `ticket_statuses`, `ticket_priorities`, `tickets`, `ticket_field_provenance`, `ticket_extraction_jobs`, `ticket_conversation_links`, `ticket_events`, `internal_notes`.
- **Status:** Fully implemented and verified (Phase 05). **[F]**

### 3.4 Notifications

- **Route:** `/crm/notifications`; shell bell. Table `notifications`. In-app only; no email/push. **Status:** Fully implemented and verified (Phase 05). **[F]**

### 3.5 Channels settings

- **Route:** `/crm/channels` — read-only list; `channels` write path unused by any UI. **Status:** Partially implemented. **[F]**

---

## 4. Configuration layer (ScorTech Studio)

### 4.1 Column Manager

- **Route:** `/studio/columns` (technical role only: `studio:read`/`write`).
- **Server:** `server/columns.ts` (`createDataset`, `createField`, `createCalculatedField`, `changeFieldDataType` with `valueFits`, `moveField`, `deleteField` guarded by `fieldUsage`, `saveConfigurableValue`, `field_permissions`, `field_revisions`), `server/datasets/capabilities.ts` (12 dataset keys: `sales_invoice`, `chocolate_sales_line`, `expected_invoice`, `customer`, `contact`, `lead`, `task`, `follow_up`, `conversation`, `message`, `ticket`, `external_order_ref`).
- **Tables:** `datasets`, `fields`, `field_values`, `field_permissions`, `field_revisions`, `page_configs`.
- **Status:** Fully implemented and verified (`columns.integration.test.ts` 4 cases, Phase 03 records). **[F]**
- **Limits:** Adding a new dataset *type* still requires code (`capabilities.ts`); configurable fields on invoices are rendered by `invoice-grid.tsx` value editors. **[F]**

### 4.2 Equation Studio & formula engine

- **Routes:** `/studio/equations`, `/studio/equations/[key]`, `/studio/coverage` (reads `server/data/formula-skeleton-index.json`: 961 skeletons; not linked from the rail).
- **Server:** `server/formula/engine.ts` (restricted expression tree: arithmetic, comparisons, `if`, `is blank`, `count_where`, text/number literals; decimal.js; no rounding), `server/formula/check.ts`, `server/formula-admin.ts` (`saveDraft`, `previewFormula`, `runTestsForFormula`, `approveFormula`, `publishFormula`, `createDraftEquation`, `addFormulaTestCase`, `lockCalculationPeriod`, `unlockCalculationPeriod`), `components/expression-builder.tsx`.
- **Tables:** `formulas`, `formula_versions`, `formula_dependencies`, `formula_test_cases`, `formula_test_results`, `formula_events`, `calculation_period_locks`, `current_calculations`, `calculation_snapshots`, `calculation_results`, `calculation_result_history`.
- **Published equations (version 1):** EQ-FIN-DUP-001, EQ-FIN-GP-001, EQ-FIN-STATUS-001 (`server/db/seed.ts`; expressions in `PLU_ARCHITECTURE_AND_DATA.md` §6).
- **Lifecycle:** draft → tests must pass → approve → publish → recalculate dataset (`server/invoices.ts` `recalculateDataset`, period-locked rows frozen).
- **Tests:** `formula/engine.test.ts` (13), `formula/check.test.ts` (3), `formula-studio.integration.test.ts` (5), `studio-access.test.ts` (2), 9 seeded regression cases (regression GP value 5783.0920).
- **Language:** `if/then/else`, `is blank`, `and`/`or`, comparisons `= <> > < >= <=`, `+ - * /`, unary minus, string literals, `count_where(keys…)`, `sum_where(value, keys…)`, `min`, `max`, `round(x, 0–8)` half-up, `percent(x)` (points ÷ 100). `not` is reserved but **not parsed** as an operator. No cross-dataset, rollup, or date-period functions. Outputs stored `toFixed(4)`; arithmetic on blank errors (blank ≠ zero). `check.ts` type-checks expression kind vs output type and percentage scale. (`formula/parser.ts`, `eval.ts`, `check.ts`) **[F]**
- **Protected outputs:** `duplicate_count`, `calculated_gp`, `exception_status` cannot be reassigned to a new equation (`formula-admin.ts` `PROTECTED…`). Scoped recalculation expands to peer rows sharing `count_where`/`sum_where` keys; persistence in 400-row chunks. **[F]**
- **Status:** Fully implemented and verified. **[F]**
- **Gaps:** Only the `sales_invoice` dataset is calculated by the engine (`capabilities.ts` enables `calculations` for it alone); payroll and chocolate formulas live in TypeScript (`server/payroll/engine.ts`), not in Studio. Exception rules are copied into SQL (`docs/PLU_EQUATION_INVENTORY.md`). `previewFormula` returns `rows: []`, so the equation-detail impact preview shows counts only (partial). `docs/PHASE_02B_COLUMN_MANAGER.md` still says the owner needs `studio:write`/`formula:publish`; code and `docs/PLU_OWNER_AND_SCORTECH_PERMISSIONS.md` make Studio ScorTech-only. `docs/CONFIGURATION_ENGINE_DESIGN.md` says "No engine is built yet" (stale). **[F]**

### 4.3 Data Exchange (Import & Export Center)

- **Routes:** `/exchange`, `/exchange/import`, `/exchange/export`, `/exchange/profiles`, `/exchange/history`.
- **Server:** `server/exchange/service.ts`, `contracts.ts`, `server/datasets/capabilities.ts`; finance writers `server/finance/exchange.ts`.
- **Tables:** `exchange_profiles`, `exchange_profile_fields`, `exchange_profile_events`, `exchange_jobs`, `exchange_job_rows`, `import_batches`, `import_batch_rows`, `import_quarantine_rows`.
- **Route handlers:** `/exchange/export/file` (download), `/exchange/template` (template download), `/exchange/jobs/[id]/errors` (row errors). Finance also exposes `/finance/invoices/export` and `/finance/invoices/excel`. **[F]**
- **Status:** Fully implemented and verified (`exchange.integration.test.ts` 16 cases, `e2e/exchange.spec.ts`). **[F]** Full audit in `PLU_ARCHITECTURE_AND_DATA.md` §7.

---

## 5. Finance (Petals & Leaves extension)

### 5.1 Invoice ledger

- **Routes:** `/finance` (home tiles), `/finance/invoices` (ledger, legacy Ossos workbook upload, inline cost editing, column visibility, 25/page, filters `q`/`department`/`status`, sort), `/finance/invoices/[id]` (detail, costs, review form, exceptions, approvals, activity).
- **Server:** `server/invoices.ts`, `server/import-workbook.ts` (fixed `REQUIRED_HEADERS`), `server/finance/controls.ts`, `app/finance-actions.ts`, `app/actions.ts` (`importAction`, `commitImportAction`, `saveCostsAction`) **[I]**.
- **Tables:** `sales_invoices`, `current_calculations`, `calculation_*`, `import_batches`, `import_batch_rows`.
- **Status:** Fully implemented and verified (`phase07.integration.test.ts` 7, `e2e/invoices.spec.ts` 8, `e2e/phase07.spec.ts` 2). Live data imported 2026-12-07: 442 invoices (`docs/LIVE_WORKBOOK_MIGRATION_REPORT.md`). **[F]**
- **Confidential fields:** `material_packaging_cost`, `actual_delivery_expense`, `other_direct_expenses`, `ososs_provisional_net_profit`, `imported_provisional_net`, calculated GP — removed server-side without `finance.invoices:read` (`server/access.ts`). **[F]**

### 5.2 Exceptions / review queue

- **Route:** `/finance/exceptions`. **Server:** `syncFinanceExceptions`, `listExceptions`, `resolveException`, `assignException`, `exceptionHistory` in `server/finance/controls.ts`.
- **Categories:** `duplicate_invoice`, `missing_lead_id`, `incomplete_costs`, `negative_gross_profit`, `lead_id_mismatch`, `revenue_mismatch`, `missing_ososs_invoice`. Severity always `review`. **[F]**
- **Tables:** `finance_exceptions`, `finance_exception_events`.
- **Status:** Fully implemented and verified (Phase 07). 38 open exceptions after the live import (`docs/LIVE_WORKBOOK_OPERATIONAL_READINESS.md`). **[F]**

### 5.3 Approvals / signoff

- **Route:** `/finance/signoff` (loads up to 8 pages of invoices, filters pending/approved). **Server:** `reviewInvoice` (actions `review_completed`, `approved`, `rejected`, `reopened`; idempotency; snapshots of formula versions, inputs, results; `supersedeApprovalIfMaterial` on cost change), `listApprovals`.
- **Tables:** `finance_approvals`, `audit_events`.
- **Status:** Fully implemented and verified (Phase 07). **[F]**
- **Not implemented:** Day-25 signoff cycle, auto-approval text, `Finance Verified?` flag back on the lead (D10–D15 open). **[F]**

### 5.4 Reconciliation & missing invoices

- **Routes:** `/finance/reconciliation` (scan → job `finance.reconcile`; manual link), `/finance/missing-invoices` (expected invoices list).
- **Server:** `rebuildReconciliation` (match department + normalized reference; states `missing`, `ambiguous`, `matched`, `lead_mismatch`, `amount_mismatch`, `resolved`), `resolveReconciliation`.
- **Tables:** `expected_invoices`, `reconciliation_cases`.
- **Status:** Fully implemented and verified (Phase 07 integration). 437 expected invoices imported. **[F]**

### 5.5 Chocolate lines

- **Route:** `/finance/chocolate`. **Server:** `prepareFinanceRows`/`writeFinanceRow` in `server/finance/exchange.ts`; `chocolateLineTotal` (EQ-FIN-CHOC-001 = quantity × net_sales **[I]** from name), `chocolateBoxesTraysRevenue` (EQ-FIN-CHOC-002, `/box|tray/i` on product name) in `server/payroll/engine.ts`; `relateChocolateHeaders` links to `sales_invoices` by invoice number.
- **Table:** `chocolate_sales_lines`. 169 lines imported.
- **Status:** Implemented but not verified for the TypeScript formulas (unit tests cover payroll functions; chocolate functions appear in `payroll/engine.test.ts` per the Phase 09/live docs **[?]** exact case not confirmed). Chocolate revenue is **not** added to invoice GP (by design, `schema.ts` comment). **[F]**

### 5.6 Finance reports / trends

- **Route:** `/finance/reports` (period cards `finance.exceptions.detected`, `finance.exceptions.resolved`, `finance.approvals`; remembered range in `dashboard_preferences`).
- **Status:** Implemented but not verified. Count-based; no revenue/GP/margin totals anywhere in the UI. **[F]**

### 5.7 Period locks

- `calculation_period_locks` by `order_date` month; set from Studio (`lockCalculationPeriod`) and shown in `/admin/operations`. Locked rows keep prior results on recalculation. **Status:** Fully implemented and verified (Phase 07). **[F]**

---

## 6. Sales operations (Phase 09)

- **Routes:** `/sales` (hub, `components/sales-nav.tsx`), `/sales/orders`, `/sales/evidence`, `/sales/handover`, `/sales/targets`.
- **Server:** `server/sales/operations.ts` (`external_order_refs` create/update with idempotency, rate 60/min, `authoritative` flag, statuses `requested → acknowledged → confirmed | cancelled`; evidence types; handover insert-only; targets with `version` and `status` draft/approved), `server/integration/*` (outbox, contracts, legacy Ossos adapter), `app/api/integration/v1/orders|customers`.
- **Tables:** `external_order_refs`, `operational_evidence`, `operational_handovers`, `sales_targets`, `integration_outbox`.
- **Tests:** `phase09.integration.test.ts` (7), `e2e/phase09.spec.ts` (1), `integration/contracts.test.ts` (1), `integration/legacy-ososs.test.ts` (1). `docs/PHASE_09_SALES_OPERATIONS.md` has no recorded run line (`docs/PLU_CLIENT_REQUIREMENTS_COVERAGE.md` FL-5).
- **Status:** Implemented but not verified (tests exist, run not recorded). **[F]**
- **Gaps:** Not a native order: no lines, no products, no prices, no payments. Target achievement is **not computed** anywhere. **[F]**

---

## 7. Owner workspace (uncommitted, 2026-12-05 → 12-07)

### 7.1 Owner payroll

- **Route:** `/owner/payroll` (overview tiles + `payroll-board.tsx` editable rows, month filter, sort).
- **Server:** `server/payroll/service.ts` (`requireOwnerPayroll`, `listOwnerPayroll` limit 500, `updateOwnerPayrollEntry` with `record_version`, audit), `server/payroll/engine.ts` (`calculateLivePayroll`, formula set `EQ-PAY-LIVE`), `app/owner-actions.ts` **[I]**.
- **Grants:** `owner.payroll` read/write/import/export — owner only. **[F]**
- **Table:** `owner_payroll_rows` (identity month + department + employee name; `employee_id` resolved by display name; `validation_status`).
- **Data:** 325 rows / 25 employees imported with **salaries blank** (source workbook had none) — status "SALARY PAYABLE MISSING". **[F]**
- **Tests:** `payroll/engine.test.ts` (9 unit cases).
- **Status:** Implemented but not verified end-to-end (uncommitted; no integration/e2e test; DB unreachable in this pass). **[F]**

### 7.2 Owner month-end

- **Route:** `/owner/month-end` (read-only table). **Server:** `listOwnerMonthEnd`. Table `owner_month_end_rows` (`value_provenance = imported_source`). 26 rows.
- **Status:** Implemented but not verified; **imported historical values only**, no recalculation. **[F]**

### 7.3 Commission & KPI

- `server/crm/commission.ts` (`draftEstimatedCommission`, `draftTeamLeaderSplit`, 2 unit tests), `server/payroll/engine.ts` acceptance tiers (`acceptanceBackendMultiplier`, `calculateAcceptancePayroll`, `calculateCompanyGateStatus`) — used only by tests and the `/me/commission` example page.
- **Status:** Commission: UI only + unit-tested draft function. KPI scoring: **Not implemented** (registries are Planned). **[F]**

---

## 8. Analytics & dashboard

- **Routes:** `/` (dashboard), `/analytics`, `/admin/supervision`.
- **Server:** `server/analytics/metrics.ts` (`financeCards`, `analyticsReport`, remembered range), `crm-activity.ts`, `team-activity.ts`, `periods.ts`, `change.ts`.
- **Tests:** `analytics/periods.test.ts` (3), `analytics/change.test.ts` (3); Phase 06 Playwright for dashboard.
- **Status:** Fully implemented and verified for the dashboard; `/analytics` Implemented but not verified. All metrics are **counts**; no financial totals, scores, or ranks. **[F]**
- **Gaps:** Row-scope mismatch on `/analytics`; three "Won" definitions (`docs/PLU_DUPLICATION_AUDIT.md`).

---

## 9. Settings

- `/settings/organization` — reporting timezone only (`organizations.reporting_timezone`). `brand_settings` table exists with no UI (Backend only). **[F]**

---

## 10. Rust/Axum backend

- `backend/` workspace (`crates/api`, `crates/domain`, `crates/infra` **[I]**), routes `/api/v1/health`, `POST /api/v1/conversations/claim` (returns `accepted:false` placeholder), `/api/v1/events` SSE, Swagger UI.
- **Status:** Planned / scaffold. `cargo check` failed locally (toolchain 1.84.0 vs edition-2024 dependency). TypeScript remains authoritative (`docs/PLU_RUST_AXUM_ARCHITECTURE.md`). **[F]**

---

## 11. Client-required areas with no module

| Area (client source) | Status | Evidence |
| --- | --- | --- |
| Marketing operations (campaigns, spend, attribution, deliverables) | Not implemented | `data/04 Marketing/P&L — Marketing Operations.xlsx` 23 sheets; no table, no route |
| Partner control (collaboration gifts, growth pipeline) | Not implemented | `data/05 Partner Control/*.xlsx`; no table |
| Manager controls (KPI calc, backend KPI, payout rules, closed months) | Not implemented as engine; aggregates imported into `owner_month_end_rows` | `data/06 Manager Controls/*.xlsx` 85 sheets |
| Individual monthly results (`07` folder) | Not implemented; source folder missing (MS-1) | `docs/PLU_CLIENT_REQUIREMENTS_COVERAGE.md` |
| Production log (Ahmed Halaby Arabic workbook) | Not implemented | `data/06 Manager Controls/P&L — Ahmed Halaby — سجل التشغيل الشهري.xlsx` |
| Seller daily task standards, shift tasks, missing-follow-up detection | Not implemented | FL-7 |
| Order accuracy scores, follow-up KPI, attendance KPI | Partially implemented (evidence stored, no score) | FL-8, FL-9 |
| Event date-change approval, incident caps | Partially implemented (evidence only) | EV-4, EV-5 |
| Subscription interest (Malak hidden sheet) | Not implemented | FL-12 |
| Native orders, products, prices, inventory, payments, expenses, suppliers | Not implemented; previously ERP-owned | `docs/CRM_ERP_OWNERSHIP_MATRIX.md` |
| Help center / bilingual manuals in-app | Not implemented | manuals only in `data/` |

---

## 12. Navigation & page inventory

### 12.1 Route tree (`web/src/app`)

```
/login                                  public
/denied                                 signed-in, no grant
/account/password                       forced password change
/(app)                                  shell (layout.tsx builds rail from grants)
├── /                                   Dashboard
├── /me                                 My Workspace (always shown)
│   ├── /me/closed-deals
│   ├── /me/performance
│   ├── /me/monthly-results             placeholder
│   └── /me/commission                  hard-coded draft example
├── /crm
│   ├── /crm/my-work
│   ├── /crm/customers, /new, /[id]
│   ├── /crm/contacts
│   ├── /crm/leads, /new, /[id]
│   ├── /crm/pipeline
│   ├── /crm/tasks
│   ├── /crm/follow-ups
│   ├── /crm/inbox, /new, /[id]
│   ├── /crm/tickets, /new, /[id]
│   ├── /crm/notifications
│   ├── /crm/channels                   read-only
│   ├── /crm/search                     route handler (JSON)
│   └── /crm/{customers,contacts,leads,tasks,follow-ups,tickets}/export   CSV / ?format=xlsx
├── /sales                              hub
│   ├── /sales/orders
│   ├── /sales/evidence
│   ├── /sales/handover
│   └── /sales/targets
├── /finance                            home tiles
│   ├── /finance/invoices, /[id]
│   ├── /finance/exceptions
│   ├── /finance/missing-invoices
│   ├── /finance/reconciliation
│   ├── /finance/signoff
│   ├── /finance/chocolate
│   ├── /finance/reports
│   └── /finance/invoices/{export,excel} route handlers
├── /exchange                           hub
│   ├── /exchange/import
│   ├── /exchange/export  (+ /exchange/export/file)
│   ├── /exchange/profiles
│   ├── /exchange/history (+ /exchange/jobs/[id]/errors)
│   └── /exchange/template              template download
├── /owner
│   ├── /owner/payroll
│   └── /owner/month-end                not in rail; linked from payroll page [I]
├── /analytics
├── /admin
│   ├── /admin/access
│   ├── /admin/supervision
│   └── /admin/operations
├── /settings/organization
└── /studio                             scortech_technical only
    ├── /studio/columns
    ├── /studio/equations, /[key]
    └── /studio/coverage                not in rail
/api/health                              GET
/api/events                              GET (SSE)
/api/integration/v1/orders               POST (cookie session)
/api/integration/v1/customers            GET  (cookie session)
/api/webhooks/whatsapp                   GET verify, POST receive
```

### 12.2 Rail workspaces by role (from `layout.tsx` + `permissions.ts`) **[F]**

| Workspace | owner | finance | sales | marketing | manager | customer_support | employee | platform_admin |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Dashboard | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ (notice only) |
| My Work | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Customers | ✓ | – | ✓ | – | ✓ (dept, read) | ✓ (tenant) | ✓ (read) | – |
| Sales (leads, pipeline, tasks, follow-ups, ops) | ✓ | orders read | ✓ | leads read | read + evidence write | leads read | read + tasks/follow-ups write | – |
| Service (inbox, tickets, notifications) | ✓ | – | ✓ (read/write, no assign/resolve) | – | read (department) | ✓ (tenant, assign, resolve) | read | – |
| Finance | ✓ | ✓ | – | – | – | – | – | – |
| Exchange (`import:commit` or `finance.invoices:export`) | ✓ | ✓ | – | – | – | – | – | – |
| Owner (`owner.payroll` / `owner.month_end`) | ✓ | – | – | – | – | – | – | – |
| Reports (`/analytics`, `dashboard:read`) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | – |
| Employees → Access (`organization.users:read`) | ✓ | – | – | – | – | – | – | – |
| Employees → Supervision (`crm.conversations:tenant` or `organization.users:read`) | ✓ | – | – | – | – | ✓ | – | – |
| Settings → Operations (`organization.users:read` or `import:commit` or `finance.reconciliation:write`) | ✓ | ✓ | – | – | – | – | – | – |
| Settings → Organization (`organization.settings:read`) | ✓ | – | – | – | – | – | – | – |
| Studio (`studio:read`) | technical role only | | | | | | | |

Source: `web/src/app/(app)/layout.tsx` lines 62–103 and `web/src/server/permissions.ts` (re-read in this pass). `docs/ROLE_PERMISSION_MATRIX.md` is flagged out of date by `docs/PLU_DUPLICATION_AUDIT.md`; code is canonical.

### 12.3 Orphan, duplicate and dead-end pages **[F]**

- `/studio/coverage` and `/owner/month-end` are reachable but not in the rail.
- `/me` and `/crm/my-work` present the same work from two query builders (`docs/PLU_DUPLICATION_AUDIT.md` §7).
- `/me` links to `/sales/targets`, which the `employee` role cannot read → `/denied`.
- `/me/monthly-results` and `/me/commission` are placeholders.
- `e2e/exchange.spec.ts` expects a "Customers" hub button that the current `/exchange` page does not render (exchange subagent finding) — stale test.
- `/finance/invoices` hosts two import paths (legacy fixed-header upload and link to `/exchange/import`).

---

## 13. UI/UX & design system

- **Stack:** Tailwind 4 utilities plus a large hand-written semantic stylesheet (`app/globals.css`: `.app-rail`, `.workspace`, `.dash-section`, `.inbox-*`…). `@radix-ui/*`, `class-variance-authority`, `clsx`, `tailwind-merge` are in `package.json` but **have zero imports in `src/`**; no `cn()` helper. TanStack Table 8 is used only in `finance/invoices/invoice-grid.tsx` (core row model + column visibility). Dialogs are native `<dialog>` (`shell.tsx`, `components/form-drawer.tsx`); the payroll editor is a fixed overlay with `role="dialog"`. No chart library. **[F]**
- **Tokens (`globals.css` `@theme inline` + `:root`):** paper `#f4f1e9`, ink `#202421`, leaf/emerald `#142c26`, gold `#c6ac79`, sage `#a8b4a2`, danger `#8d2f2f`; `--radius 10px`, `--surface-radius 16px`, `--control 38px`, `--motion 180ms` (+ `--motion-fast 120ms`, `--motion-slow 280ms`); fonts IBM Plex Sans / Fraunces via CSS stacks (no `next/font`); breakpoints 900 px (rail → drawer), 600, 700, 520, 1023/1279 (inbox); `prefers-reduced-motion` honoured. `--color-line` is declared twice with different values (`#a8b4a2` then `#dce2dc`). Documented in `docs/PLU_DESIGN_SYSTEM.md` and `docs/PLU_PREMIUM_SAAS_DESIGN_SYSTEM.md`. **[F]**
- **Bilingual:** English LTR default; Arabic RTL via `plu_dir` cookie (`dir`/`lang` on `<html>`, logical CSS properties) and a label map in `shell.tsx` for navigation; operational column labels can carry `label_ar`; page bodies and login labels are English; no i18n framework. **[F]**
- **Shared components (23 files):** `shell.tsx` (rail, breadcrumb, workspace search dialog, notifications bell, direction toggle, skip link, sidebar pin cookie `plu_sidebar`), `submit-button.tsx` (`useFormStatus`, `aria-busy`; the `.btn-pending` CSS class is defined but unused), `dirty-watcher.tsx`, `live-refresh.tsx`, `form-drawer.tsx`, `team-table.tsx`, `pipeline-board.tsx`, `ticket-board.tsx`, `expression-builder.tsx`, `finance-nav.tsx` (9 pages), `sales-nav.tsx` (5 pages), `invoice-toolbar.tsx`, `idempotency-field.tsx` (8 forms), `record-search.tsx` (5 pages), `customer-form.tsx`, `account-create.tsx`, `reset-access.tsx`, `activity-overview.tsx`, `inbox/*`. CRM list pages, analytics, exchange, studio, owner, `/me` and admin have no shared sub-navigation. **[F]**
- **Charts:** dashboard `ActivityOverview` renders an inline SVG stacked histogram with `<title>` tooltips; `/analytics` renders series as text (`MM-DD count · …`); finance reports are cards. No drill-down from chart elements (cards link to lists). **[F]**
- **Loading/error:** one `(app)/loading.tsx` skeleton; **no `error.tsx` or `not-found.tsx` anywhere**; errors surface through `?error=` query strings and `role="alert"`; no toast system. **[F]**

### 13.1 Table feature checklist **[F]**

| Feature | Invoice ledger | Other lists (customers, leads, tasks, tickets, inbox, exceptions, payroll…) |
| --- | --- | --- |
| Sorting | Yes (query `sort`) | Signoff and payroll board: yes; others: fixed order |
| Filtering | `q`, `department`, `status` | Query-string `view`/`status`/`assigned` filters, server-rendered |
| Search | Text `q` | Global record search dialog; list-level search on some pages |
| Pagination | 25/page, query `page` | Inbox paginates; most lists fixed limits (e.g. payroll 500, signoff 8×25) |
| Column visibility | Yes (TanStack checkboxes) | Leads: saved column checkboxes; others no |
| Column ordering / resizing / pinning | No / No / sticky "Open" column only | No |
| Inline editing | Costs per row | Payroll: modal edit per row (uncommitted); others no |
| Export (filtered) | `/finance/invoices/export`, `/finance/invoices/excel`, `/exchange/export` | Customers, contacts, leads, tasks, follow-ups, tickets: CSV/XLSX links when the role holds `*:export` |
| Bulk actions | None | None |
| Saved views | No | Leads and tickets (`saveViewAction`) |
| Sticky header / virtualization | No | No |
| Responsive | Mobile drawer nav; tables scroll horizontally **[I]** | Same |
| Exceptions list | — | Card list, not a table |

### 13.2 Dashboards

- `/` — role-filtered sections (attention items, customer activity with period chart, sales, service, team performance, authorized finance snapshot). Metric ids registered in `docs/PLU_DASHBOARD_METRIC_REGISTRY.md`.
- `/finance` — 9 count tiles. `/owner/payroll` — overview tiles. `/sales`, `/exchange`, `/me` — link hubs with counts.
- All dashboard figures are counts or sums of stored lead estimates; none are KPIs, scores, revenue totals, or margins. **[F]**

### 13.3 Known UX issues **[F]**

- Hydration warning noted in `docs/LIVE_WORKBOOK_OPERATIONAL_READINESS.md`.
- p95 latency 817 ms / 756 ms at 15 users vs 500 ms target (`docs/PLU_ACCEPTANCE_REPORT.md`).
- Many forms lack pending state beyond customer and access forms (`docs/PRODUCTION_ENGINEERING_STANDARDS.md`).
- No error boundaries; Next.js default error page on failure.
- `components/invoice-toolbar.tsx` calls `document.getElementById("invoice-import-file")` but the hidden file input does not carry that id — the legacy import button likely does nothing from the toolbar (**[F]** code read by the UI subagent; **[?]** not exercised in a browser).
- `finance/reports` and `/analytics` still print "New activity" for a zero baseline, which `docs/PLU_PREMIUM_SAAS_DESIGN_SYSTEM.md` forbids.
- Styling split: global `.workspace table` vs page-local Tailwind tables vs `.team-table`/`.directory-table`; primary button classes vary (`.primary`, `bg-leaf`, `rounded-md bg-leaf`).
- `.notification-panel` CSS is unused; dashboard `data-state=loading` skeleton styles are not wired to pages.
