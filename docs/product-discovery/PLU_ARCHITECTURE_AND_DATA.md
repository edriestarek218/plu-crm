# PLU — Architecture and Data

Audit date: 2026-12-07. Read-only. Tags: **[F]** fact with evidence, **[I]** inference, **[?]** not verifiable in this pass. Paths relative to `plu/` unless stated.

Sections: 1 technical architecture · 2 request/tenant model · 3 data architecture and ERD · 4 provenance and audit · 5 cross-module integration · 6 current Finance implementation · 7 Import & Export Center audit · 8 future native ERP architecture · 9 existing data aggregates · 10 technical debt.

---

## 1. Technical architecture

### 1.1 Stack **[F]**

| Layer | Technology | Evidence |
| --- | --- | --- |
| Frontend + server | Next.js 16.4.6 App Router, React 19.3.0, TypeScript 5, server actions, `output: "standalone"` | `web/package.json`, `web/next.config.ts` |
| Styling / UI | Tailwind 4.3.3 + hand-written semantic CSS in `globals.css`; TanStack Table 8 (one grid); lucide-react. Radix UI, `class-variance-authority`, `clsx`, `tailwind-merge` are declared in `package.json` but unused in `src/` | `web/package.json`, `web/src/app/globals.css`, grep of `src/` |
| ORM / DB | Drizzle ORM 0.45.4 + `postgres` 4.2.0 driver, PostgreSQL 16, 18 SQL migrations `web/drizzle/0000`–`0017` | `web/drizzle/*.sql`, `web/src/server/db/schema.ts` |
| Auth | jose JWT cookie + `auth_sessions`, bcryptjs | `web/src/server/auth.ts` |
| Numerics | decimal.js, `numeric(18,4)` (percentages `numeric(18,8)`), no rounding | `web/src/server/formula/engine.ts`, `schema.ts` |
| Files | `xlsx` for workbook parse/export | `web/src/server/exchange/service.ts`, `import-workbook.ts` |
| Background | DB-backed job table + one-pass worker (`npm run worker`) | `web/src/server/jobs/*` |
| Realtime | SSE route polling `change_events` every 15 s | `web/src/app/api/events/route.ts` |
| Tests | Vitest 3.2.7 (`src/**/*.test.ts`, node env, single worker, `src/test/env.ts` forces `TEST_DATABASE_URL` or a `plu_test` database), Playwright 1.65.2 (`web/e2e`, `global-setup.mjs` creates `plu_e2e`, migrates, seeds; web server on port 3100) | `web/vitest.config.ts`, `web/playwright.config.ts`, `web/e2e/global-setup.mjs` |
| Containers | `docker-compose.yml`: `db` (postgres:16 → host 5433), `migrate`, `web` (3200 → 3000); multi-stage `web/Dockerfile` (migrate/seed, build, standalone runner) | `docker-compose.yml`, `web/Dockerfile` |
| DB role | `plu_app` created `NOBYPASSRLS` by `web/scripts/ensure-app-role.mjs`; migrations `GRANT` to it | `web/scripts/ensure-app-role.mjs`, `drizzle/0002…0017` |
| Secondary backend | Rust 2021 workspace, Axum, utoipa Swagger; scaffold only | `backend/Cargo.toml`, `backend/crates/api/src/main.rs` |

### 1.2 Component diagram

```mermaid
flowchart LR
  subgraph Clients
    B[Browser - Next.js RSC + client components]
    E[External systems: WhatsApp Cloud API, ERP caller]
  end

  subgraph NextJS["Next.js app (web/)"]
    P[proxy.ts request log]
    L["(app)/layout.tsx shell + grant-based rail"]
    SA[Server actions *actions.ts]
    API["/api/health /api/events /api/integration/v1/* /api/webhooks/whatsapp /crm/search"]
    SRV[server/* services\nauth · permissions · access · tenant\ncrm/* · finance/* · invoices · import-workbook\nexchange/* · columns · formula/* · formula-admin\nsales/* · payroll/* · analytics/* · integration/*]
    JOBS[jobs/queue.ts + worker.ts]
  end

  subgraph PG["PostgreSQL 16 (one schema, RLS by app.current_org)"]
    T1[(Platform: users, roles, grants, sessions, employees, teams, jobs, audit, change_events)]
    T2[(CRM: customers, contacts, leads, pipelines, tasks, follow_ups, conversations, messages, tickets, notifications)]
    T3[(Config: datasets, fields, field_values, formulas, formula_versions, exchange_profiles, period_locks)]
    T4[(Finance: sales_invoices, calculations, exceptions, approvals, expected_invoices, reconciliation_cases, chocolate_sales_lines)]
    T5[(Sales ops: external_order_refs, operational_evidence, handovers, sales_targets, integration_outbox)]
    T6[(Owner: owner_payroll_rows, owner_month_end_rows, import_quarantine_rows)]
  end

  RUST[backend/ Rust Axum scaffold\nhealth · claim placeholder · SSE]:::planned

  B --> P --> L --> SA --> SRV
  B --> API --> SRV
  E --> API
  SRV --> PG
  SRV -- enqueue --> JOBS --> PG
  RUST -.-> PG
  classDef planned stroke-dasharray: 5 5
```

### 1.3 Environment and configuration **[F]**

- `web/.env.local` keys: `DATABASE_URL`, `AUTH_SECRET` (values not read). `web/.env.example` documents `DATABASE_URL`, optional `APP_DATABASE_URL` (runtime role), `AUTH_SECRET`, WhatsApp/AI flags. Test-only: `TEST_DATABASE_URL`. Optional runtime: `PLU_POOL_MAX`, `PLU_STATEMENT_TIMEOUT` (default 90 s), `PLU_SEED_FIXTURES`.
- Root `.env` declares ~40 keys for Groq, Meta/WhatsApp/Instagram/Facebook, LLM/STT, Redis, S3, encryption/pseudonymisation, agent mode; **most are not read by any code in `web/src`** (grep). Values were not inspected.
- `docker-compose.yml` sets `WHATSAPP_ENABLED`, `WHATSAPP_AUTO_TICKETS`, `AI_*`, `GROQ_ENABLED` to `false`. It also contains a development DB password and a placeholder `AUTH_SECRET` committed in plain text — **do not reuse these values in any environment**; the values are intentionally not reproduced here.

### 1.4 Deployment / operations **[F]**

- No CI configuration in the repo (no `.github/`, no pipeline file found). **[I]** from file listing.
- No cloud resources created; sizing blocked (`docs/PRODUCTION_ENGINEERING_STANDARDS.md`).
- Load: 10 users under 500 ms p95; 15 users 817 ms / 756 ms p95 (`docs/PLU_ACCEPTANCE_REPORT.md`, `docs/CONCURRENCY_AND_LOAD_TEST_REPORT.md`).
- Docker build of `web` was reported as a blocker on 2026-12-07 (`docs/LIVE_WORKBOOK_OPERATIONAL_READINESS.md`). **[?]** not re-run.

---

## 2. Request, tenant and consistency model **[F]**

1. Every page/action calls `getSession()`; the session carries `organizationId`, role code, grants, employee id.
2. Data access runs inside `withTenant(session, tx => …)` / `currentDb`, which first checks membership via `app_user_access(user_id)` and then `set_config('app.current_org', <org>, true)` for the transaction. `app_current_org()` = `NULLIF(current_setting('app.current_org', true), '')::uuid` (`drizzle/0002`). RLS `tenant_isolation` policies with `FORCE ROW LEVEL SECURITY` cover 87 of 93 tables, either directly on `organization_id` or via `EXISTS` through the parent (`fields`→`datasets`, formula children→`formulas`, `current_calculations`/`calculation_snapshots`→`sales_invoices`, `import_batch_rows`→`import_batches`). Special cases: `organizations` (`id = app_current_org()`), `audit_events` (nullable org on write), `permission_grants` (platform rows have `organization_id IS NULL`). **Without RLS:** `users`, `auth_sessions`, `roles`, `user_roles`, `rate_buckets` (global) and `ai_dispatch_jobs` (has `organization_id`, no policy — gap).
3. Authorization is checked twice: `hasGrant()` on the server for the action and the page, and `layout.tsx` only renders links the grants allow. Field-level confidentiality for finance costs is applied in services (`omitConfidentialFinanceColumns`, `getInvoiceDetail`).
4. Mutable records carry `record_version`; stale saves conflict. Creates that can be retried carry idempotency keys (`idempotency_keys`). Assignment on conversations/tickets uses `assignment_version`.
5. Successful writes insert `change_events`; `audit_events` records before/after for sensitive actions (reviews, payroll edits, access changes).
6. Work above 250 rows or recalculations go to `jobs`; the worker claims with `FOR UPDATE SKIP LOCKED`, 60 s lease, fence token, 5 attempts.
7. Pool: 10 connections per web process (1 under Vitest), statement timeout 90 s interactive, none for worker.

---

## 3. Data architecture

### 3.1 Entity groups (93 `pgTable` definitions in `schema.ts`) **[F]**

| Group | Tables |
| --- | --- |
| Platform | `users`, `auth_sessions`, `roles`, `user_roles`, `organizations`, `organization_memberships`, `departments`, `employees`, `teams`, `permission_grants`, `idempotency_keys`, `jobs`, `dashboard_preferences`, `rate_buckets`, `change_events`, `brand_settings`, `audit_events`, `external_source_references` |
| Configuration | `datasets`, `fields`, `field_values`, `field_permissions`, `field_revisions`, `page_configs`, `import_field_mappings`, `formulas`, `formula_versions`, `formula_dependencies`, `formula_test_cases`, `formula_test_results`, `formula_events`, `calculation_period_locks` |
| Exchange | `exchange_profiles`, `exchange_profile_fields`, `exchange_profile_events`, `exchange_jobs`, `exchange_job_rows`, `import_batches`, `import_batch_rows`, `import_quarantine_rows` |
| CRM | `customers`, `contacts`, `customer_external_refs`, `customer_activities`, `pipelines`, `pipeline_stages`, `leads`, `lead_stage_events`, `lead_counters`, `tasks`, `follow_ups`, `document_references`, `saved_views` |
| Communications | `channels`, `conversation_statuses`, `communication_identities`, `identity_link_events`, `conversation_counters`, `conversations`, `conversation_events`, `conversation_reads`, `messages`, `message_attachments`, `ai_dispatch_jobs`, `notifications` |
| Tickets | `ticket_counters`, `ticket_categories`, `ticket_statuses`, `ticket_priorities`, `tickets`, `ticket_field_provenance`, `ticket_extraction_jobs`, `ticket_conversation_links`, `ticket_events`, `internal_notes` |
| Finance | `sales_invoices`, `current_calculations`, `calculation_snapshots`, `calculation_results`, `calculation_result_history`, `finance_exceptions`, `finance_exception_events`, `finance_approvals`, `expected_invoices`, `reconciliation_cases`, `chocolate_sales_lines` |
| Sales ops / integration | `external_order_refs`, `operational_evidence`, `operational_handovers`, `sales_targets`, `integration_outbox` |
| Owner | `owner_payroll_rows`, `owner_month_end_rows` |

### 3.2 ERD (core business entities)

```mermaid
erDiagram
  ORGANIZATIONS ||--o{ DEPARTMENTS : has
  ORGANIZATIONS ||--o{ EMPLOYEES : has
  ORGANIZATIONS ||--o{ USERS : "via organization_memberships"
  USERS ||--o{ USER_ROLES : has
  ROLES ||--o{ PERMISSION_GRANTS : has
  EMPLOYEES }o--o| USERS : "user_id"
  EMPLOYEES }o--o| DEPARTMENTS : "department_id"
  EMPLOYEES }o--o| TEAMS : "team_id"

  CUSTOMERS ||--o{ CONTACTS : has
  CUSTOMERS ||--o{ CUSTOMER_EXTERNAL_REFS : has
  CUSTOMERS ||--o{ CUSTOMER_ACTIVITIES : logs
  CUSTOMERS }o--o| DEPARTMENTS : "department_id"
  CUSTOMERS }o--o| EMPLOYEES : "assigned_employee_id"

  PIPELINES ||--o{ PIPELINE_STAGES : has
  CUSTOMERS ||--o{ LEADS : "customer_id (required)"
  LEADS }o--|| PIPELINES : "pipeline_id"
  LEADS }o--|| PIPELINE_STAGES : "stage_id"
  LEADS }o--o| CONTACTS : "contact_id"
  LEADS }o--o| EMPLOYEES : "assigned_employee_id"
  LEADS ||--o{ LEAD_STAGE_EVENTS : history
  LEADS ||--o{ TASKS : has
  LEADS ||--o{ FOLLOW_UPS : has
  CUSTOMERS ||--o{ TASKS : has
  CUSTOMERS ||--o{ FOLLOW_UPS : has
  LEADS ||--o{ DOCUMENT_REFERENCES : has

  CHANNELS ||--o{ CONVERSATIONS : on
  CUSTOMERS ||--o{ CONVERSATIONS : with
  CONVERSATIONS ||--o{ MESSAGES : has
  CONVERSATIONS ||--o{ CONVERSATION_EVENTS : history
  COMMUNICATION_IDENTITIES }o--o| CUSTOMERS : "linked customer"
  CUSTOMERS ||--o{ TICKETS : raises
  TICKETS ||--o{ TICKET_EVENTS : history
  TICKETS ||--o{ INTERNAL_NOTES : has
  TICKETS ||--o{ TICKET_CONVERSATION_LINKS : links
  CONVERSATIONS ||--o{ TICKET_CONVERSATION_LINKS : links

  IMPORT_BATCHES ||--o{ IMPORT_BATCH_ROWS : has
  IMPORT_BATCHES ||--o{ SALES_INVOICES : "import_batch_id"
  SALES_INVOICES }o--o| CUSTOMERS : "customer_id (resolved, no FK)"
  SALES_INVOICES }o--o| LEADS : "crm_lead_id (resolved, no FK)"
  SALES_INVOICES ||--o{ CURRENT_CALCULATIONS : "per field_key"
  SALES_INVOICES ||--o{ CALCULATION_SNAPSHOTS : history
  SALES_INVOICES ||--o{ CALCULATION_RESULTS : ledger
  FORMULA_VERSIONS ||--o{ CURRENT_CALCULATIONS : "formula_version_id"
  FORMULAS ||--o{ FORMULA_VERSIONS : versions
  FORMULAS ||--o{ FORMULA_TEST_CASES : has
  SALES_INVOICES ||--o{ FINANCE_EXCEPTIONS : flags
  FINANCE_EXCEPTIONS ||--o{ FINANCE_EXCEPTION_EVENTS : history
  SALES_INVOICES ||--o{ FINANCE_APPROVALS : "subject_id (invoice)"
  EXPECTED_INVOICES ||--o| RECONCILIATION_CASES : "one case each"
  RECONCILIATION_CASES }o--o| SALES_INVOICES : "sales_invoice_id (no FK)"
  CHOCOLATE_SALES_LINES }o--o| SALES_INVOICES : "sales_invoice_id by invoice_number (no FK)"
  DATASETS ||--o{ FIELDS : has
  FIELDS ||--o{ FIELD_VALUES : "configurable values per record"
  CALCULATION_PERIOD_LOCKS }o--|| ORGANIZATIONS : "period_month"

  EXTERNAL_ORDER_REFS }o--o| CUSTOMERS : "customer_id"
  EXTERNAL_ORDER_REFS }o--o| LEADS : "lead_id"
  EXTERNAL_ORDER_REFS ||--o{ OPERATIONAL_EVIDENCE : about
  EXTERNAL_ORDER_REFS ||--o{ OPERATIONAL_HANDOVERS : about
  EXTERNAL_ORDER_REFS ||--o{ INTEGRATION_OUTBOX : "order.* events"
  EMPLOYEES ||--o{ SALES_TARGETS : "employee scope"

  EMPLOYEES ||--o{ OWNER_PAYROLL_ROWS : "employee_id (resolved by name)"
  ORGANIZATIONS ||--o{ OWNER_MONTH_END_ROWS : "period_month + department"
  IMPORT_BATCHES ||--o{ OWNER_PAYROLL_ROWS : "import_batch_id"
  IMPORT_BATCHES ||--o{ IMPORT_QUARANTINE_ROWS : "import_batch_id"

  JOBS }o--|| ORGANIZATIONS : scoped
  CHANGE_EVENTS }o--|| ORGANIZATIONS : scoped
  AUDIT_EVENTS }o--|| ORGANIZATIONS : scoped
```

### 3.3 Key entities and identities **[F]**

| Entity | Natural identity | Notes |
| --- | --- | --- |
| Customer | uuid; indexes on normalized email/phone | `kind` individual/business; no merge rules |
| Lead | `business_number` `LD-#####` unique per org; `imported_lead_id` keeps workbook id | Requires a customer |
| Invoice (`sales_invoices`) | `(organization, department, invoice_number)` — index, **not unique**; duplicates are a business state detected by EQ-FIN-DUP-001 | `lead_id` text from source; `crm_lead_id`/`customer_id` resolved uuids without FK |
| Chocolate line | unique `(org, department, invoice_number, external_line_key)` | header link by invoice number |
| Expected invoice | unique `(org, department, expected_reference)` | one reconciliation case each |
| External order ref | unique `(org, source_system, external_order_id)` | status `requested → acknowledged → confirmed / cancelled`; `authoritative` flag |
| Payroll row | unique `(org, period_month, department, employee_name)` | identity by **name**, not employee id |
| Month-end row | unique `(org, period_month, department)` | values imported, `value_provenance = imported_source` |
| Department | `departments` table with FKs in CRM; **text** `department` in finance/owner tables | two representations |

### 3.4 Confidential and personal data **[F]**

- Invoice cost columns and GP: role-scrubbed in services.
- Payroll: `owner.payroll` grant only; RLS plus grant check (`requireOwnerPayroll`).
- Customers/contacts: email, phone, preferences; scope by role (own/team/department/tenant).
- Messages: full text stored; attachments metadata only.
- No field-level encryption in code despite `FIELD_ENCRYPTION_KEY` in root `.env`. **[F]**

---

## 4. Provenance, audit and history **[F]**

| Mechanism | Where |
| --- | --- |
| Import provenance | `import_batches` → `import_batch_rows` (raw row JSON) → `sales_invoices.import_batch_id`, `source_sheet`, `source_row`, `source_system`; owner tables carry `source_workbook/sheet/row`; `exchange_jobs/rows` for profile imports; `import_quarantine_rows` for unmapped source rows |
| Calculation history | `calculation_snapshots` (every run), `calculation_result_history`, `current_calculations` with `input_snapshot` and `formula_version_id` |
| Approval snapshots | `finance_approvals.formula_versions/input_snapshot/result_snapshot`, `supersedes_id` |
| Field history | `field_revisions` (configurable fields), `record_version` on mutable rows |
| Business history | `lead_stage_events`, `customer_activities`, `conversation_events`, `ticket_events`, `finance_exception_events`, `exchange_profile_events`, `formula_events`, `identity_link_events` |
| Audit | `audit_events` (actor, action, entity, before/after) |
| Change stream | `change_events` (SSE), `integration_outbox` (external events, dedup key) |

Gap: `sales_invoices` has no FK to `exchange_jobs` (exchange-path imports record provenance in `exchange_job_rows` and `source_sheet` only) **[F]** (exchange subagent). Formula versions are referenced by uuid; expression text lives in `formula_versions`.

---

## 5. Cross-module integration **[F]**

| Change | Propagates to | Mechanism |
| --- | --- | --- |
| Customer created/updated | Leads, conversations, tickets read the customer row; `customer_activities`; `change_events` | Same table, FK; no copy |
| Lead stage move | `leads.status` + `lead_stage_events` in one transaction; dashboard/analytics counts | Transaction |
| Invoice import (either path) | `recalculateDataset` → `syncFinanceExceptions` → `linkInvoiceIdentities` (sets `crm_lead_id`, `customer_id` when exactly one lead matches `business_number` or `imported_lead_id`) | Sequential in request or `finance.import` job |
| Manual cost edit | Recalc → `supersedeApprovalIfMaterial` → exceptions sync → field change note | `updateManualCosts` |
| Invoice approval | `finance_approvals` + `audit_events`; **does not** change the lead (F-APP-8), does not touch payroll or month-end | `reviewInvoice` |
| Reconciliation scan | `reconciliation_cases` rebuilt; `missing_ososs_invoice` exceptions | `finance.reconcile` job |
| Order ref create/update | `integration_outbox` event; evidence/handover reference it | `sales/operations.ts` |
| Target entry | Stored only; no achievement, KPI, commission, payroll effect | — |
| Payroll edit | `owner_payroll_rows` recalculated by TypeScript engine; audit | `updateOwnerPayrollEntry` |
| Month-end | Imported values; no link from invoices, targets or payroll | — |
| WhatsApp inbound | `communication_identities` → `conversations`/`messages`; optional ticket extraction job | webhook |

Disconnected flows: Lead → Order → Invoice (text link only, no order entity); Invoice GP → month-end revenue/GP (none); Targets → achievement → commission → payroll (none); KPI evidence → KPI score (none); Chocolate lines → invoice GP (intentionally none).

---

## 6. Current Finance implementation

### 6.1 Published equations (Equation Studio, version 1) **[F]** — `web/src/server/formula/engine.ts`, `seed.ts`

```
EQ-FIN-DUP-001  duplicate_count
  if invoice_number is blank then blank
  else count_where(department, invoice_number)

EQ-FIN-GP-001   calculated_gp
  if invoice_number is blank then blank
  else if amount is blank or material_packaging_cost is blank
       or actual_delivery_expense is blank or other_direct_expenses is blank then blank
  else amount - material_packaging_cost - actual_delivery_expense - other_direct_expenses

EQ-FIN-STATUS-001  exception_status
  if invoice_number is blank then blank
  else if duplicate_count > 1 then "DUPLICATE INVOICE"
  else if lead_id is blank then "MISSING LEAD ID"
  else if calculated_gp is blank then "INCOMPLETE DIRECT COSTS"
  else if calculated_gp < 0 then "NEGATIVE GP — REVIEW"
  else "READY"
```

Source workbook recorded on the formulas: `P&L — Finance Operations — LIVE.xlsx`. Regression value 5783.0920 preserved across phases.

### 6.2 Operational TypeScript formulas (not in Studio) **[F]** — `web/src/server/payroll/engine.ts`

| Id | Rule |
| --- | --- |
| EQ-PAY-LIVE / owner approval | `"Yes"` when employee and salary present, else blank |
| EQ-PAY-002 final payroll | blank unless salary present and `month_locked = Yes` and `incentive_verified = Yes`; else `MAX(0, N(salary)+N(additions)−N(deductions)+N(variable)+N(bonus))` |
| EQ-PAY-004 payroll status | SALARY PAYABLE MISSING → MONTH NOT LOCKED → INCENTIVE NOT VERIFIED → CALCULATION INCOMPLETE → APPROVED - NOT TRANSFERRED → TRANSFER REFERENCE MISSING → TRANSFER RECORDED |
| Acceptance-only tiers | `acceptanceBackendMultiplier` 0 / 0.5 / 0.75 / 0.9 / 1.0 / 1.1 / 1.2; `calculateCompanyGateStatus` — used by tests only (D17/D18 resolved toward LIVE formulas) |
| EQ-FIN-CHOC-001 line_total | `quantity × net_sales`, blank if either blank |
| EQ-FIN-CHOC-002 boxes_trays_revenue | same product when name matches `/box|tray/i`, else `0` |

### 6.3 SQL rule copies **[F]** — `web/src/server/finance/controls.ts`

`syncFinanceExceptions` re-implements the status rules in SQL to create one `finance_exceptions` row per (invoice, category): `duplicate_invoice`, `missing_lead_id`, `incomplete_costs`, `negative_gross_profit`, plus reconciliation outcomes `lead_id_mismatch`, `revenue_mismatch`, `missing_ososs_invoice`. `financiallyComplete()` repeats the four-cost presence check in TypeScript as the approval gate. Drift risk recorded in `docs/PLU_EQUATION_INVENTORY.md`.

### 6.4 Comparison with the Excel workbooks **[F]**

| Workbook element (`P&L — Finance Operations — LIVE.xlsx`) | PLU |
| --- | --- |
| Ossos Flowers Import / Ossos Events Import sheets (fixed header row) | Legacy upload `import-workbook.ts` with `REQUIRED_HEADERS` exact match, or `/exchange` profile for `sales_invoice`; `source_sheet` literal "Ossos Flowers/Events Import — LIVE" |
| Duplicate count (`COUNTIFS` by department + invoice) | EQ-FIN-DUP-001 |
| Direct costs (material, delivery, other) and GP | EQ-FIN-GP-001; material cost imported, delivery and other are manual |
| Exception status label chain | EQ-FIN-STATUS-001 (same five labels) |
| Finance Exceptions sheet (HIGH / CHECK priorities, 52 rows in Manager Controls) | `finance_exceptions` with severity fixed `review`; priorities not reproduced (D14 open) |
| Ossos Chocolate Import | `chocolate_sales_lines`, 2 local formulas |
| Missing Invoice Control | `expected_invoices` + `reconciliation_cases` + exception `missing_ossos_invoice` |
| Finance Signoff / Manager Approval (IMPORTRANGE from external sheet) | `finance_approvals` explicit review actions; day-25 cycle, auto-approval text **not** reproduced (D10–D15) |
| Provisional net profit from Ossos | Stored as `ososs_provisional_net_profit` / `imported_provisional_net`, displayed, never used in GP |

Monthly cached values from the Owner workbook (Month-End Control, Payroll Transfer) are stored as imported history, not recomputed (`owner_month_end_rows.value_provenance`).

### 6.5 Ossos-dependent vs vendor-independent **[F]**

| Ossos-dependent today | Vendor-independent today |
| --- | --- |
| Legacy import headers (`web/src/lib/import-headers.ts` REQUIRED_HEADERS incl. "net_profit (Ososs provisional)", "Ossos Customer ID") | Formula engine, Studio, period locks |
| Column keys `ososs_provisional_net_profit`, `ososs_customer_id` on `sales_invoices` | `external_customer_id`, `imported_provisional_net` — neutral twins kept in sync by trigger `sales_invoices_sync_external` (`drizzle/0003_column_manager.sql`); catalog labels already neutral ("Imported provisional net", "External customer ID") |
| `external_source_references` backfill label "Ossos Customer ID"; seeded import profile "Ossos Flowers/Events Import"; `expected_invoice.imported_match_count` label "Ossos Match Count" (`drizzle/0002`, `0011`) | `external_source_references` table structure itself |
| `source_sheet` literals "Ossos … Import — LIVE", "Ososs Chocolate Import — LIVE" | `source_system` column (default `""`) |
| Exception category `missing_ososs_invoice`, reconciliation wording | Reconciliation algorithm (department + reference) |
| UI labels on `/finance/invoices` upload and Missing invoices | Approvals, exceptions workflow, reports |
| `server/integration/legacy-ososs.ts` adapter | `external_order_refs`, `integration_outbox`, `/api/integration/v1/*` |

**[I]** The finance *logic* is vendor-neutral; the coupling is in naming, fixed headers, literals and one exception category. Renaming is a migration + label change, not a logic rewrite.

---

## 7. Import & Export Center audit **[F]**

| Aspect | Finding | Evidence |
| --- | --- | --- |
| Formats | XLSX and CSV import; XLSX export | `exchange/service.ts` |
| Limits | 5 MB, 20,000 rows, 80 columns; preview rows purged after 24 h | `exchange/service.ts` constants |
| Flow | Upload → parse → profile mapping (saved `exchange_profiles`) → validation preview → commit (≤250 rows inline, else `finance.import` job) | `exchange/service.ts`, `jobs/*` |
| Datasets importable | 12: `sales_invoice`, `chocolate_sales_line`, `expected_invoice`, `customer`, `contact`, `lead`, `task`, `follow_up`, `conversation`, `message`, `ticket`, `external_order_ref` | `datasets/capabilities.ts` |
| Datasets declared but disabled in contracts | `external_order`, `external_invoice`, `invoice_line`, `product`, `direct_cost`, `employee`, `marketing_record`, `partner`, `kpi_result`, `monthly_result`, `conversation_history` | `exchange/contracts.ts` |
| Export | Exchange center: `sales_invoice` only (`/exchange/export`, `/exchange/export/file`, `finance/export-query.ts`, confidential columns removed per grant). Outside the center: `/finance/invoices/export` and `/finance/invoices/excel`; CRM list exports `/crm/{customers,contacts,leads,tasks,follow-ups,tickets}/export` (CSV, `?format=xlsx`) gated by `*:export` grants. No export for payroll, month-end, conversations, messages, evidence, targets | route handler listing this pass |
| Templates / errors | `/exchange/template` (template download), `/exchange/jobs/[id]/errors` (row-level error download) | route handler listing |
| Mapping | Per-profile field map with required-field validation; dataset fields come from Column Manager; profile events logged | `exchange_profile_fields`, `exchange_profile_events` |
| Idempotency | Row identity keys per dataset (invoice: department + invoice_number; chocolate: + external_line_key; order ref: source_system + external_order_id); re-import updates in place; manual costs preserved when source blank (D3) | `finance/exchange.ts`, `import-workbook.ts` |
| Provenance | `exchange_jobs`, `exchange_job_rows`, `import_batches`, `source_sheet/row`; quarantine for unmapped rows | §4 |
| Second import path | Legacy fixed-header Ossos upload on `/finance/invoices` duplicates the invoice path | `import-workbook.ts` |
| Adding a dataset | Requires code in `capabilities.ts` and a writer; not configurable from UI | exchange subagent |
| Tests | `exchange.integration.test.ts` 16 cases; `e2e/exchange.spec.ts` references a "Customers" hub button not present (stale) | `web/src/server/exchange.integration.test.ts` |
| Not supported | Scheduled imports, API-pull connectors, exchange-center export of datasets other than invoices, PDF/report export **[I]** (no code found) | grep |

Readiness for a general vendor-independent center: the framework (profiles, validation, preview, commit, provenance, templates, error downloads, jobs) is general; the gaps are export coverage inside the center (CRM exports live on their own list pages), dataset extensibility without code, retiring the legacy path, and renaming Ossos literals.

---

## 8. Future native ERP architecture (proposal, not implemented)

**[I]** Everything in this section is a recommendation derived from the current schema and the user's stated direction. No code exists for it. Decisions marked ⚑ need business approval before build.

### 8.1 Design principles

1. **Native records are the operational source; imports are evidence.** New tables for native documents; existing `sales_invoices` stays as the imported ledger until migrated.
2. **Preserve provenance.** Every row carries `source_system` (`plu`, `ossos`, `workbook:<name>`, `api:<caller>`), `source_reference`, and `import_batch_id`/`exchange_job_id`. No deletion of imported tables; a migration maps them into native tables with a `migrated_from` link.
3. **Keep Finance controls as they are.** Equations, exceptions, approvals and period locks operate on invoices regardless of origin; `invoice_number` provenance decides which duplicate rule applies ⚑.
4. **Vendor neutrality.** Rename `ososs_*` columns via additive migration (`provisional_net_profit_source`, `external_customer_ref`), keep old columns as deprecated views until consumers move; rename exception `missing_ososs_invoice` → `missing_source_invoice` with a label map for history.
5. **Everything stays tenant-scoped and RLS-protected**, with `record_version`, idempotency, `change_events`, audit, as `docs/PRODUCTION_ENGINEERING_STANDARDS.md` requires.

### 8.2 Proposed entities (additive)

| Entity | Purpose | Links |
| --- | --- | --- |
| `products`, `product_variants`, `price_lists`, `price_list_items` | Catalog incl. chocolate, toppers, balloons, collaboration gifts; department ownership | `departments` |
| `orders`, `order_lines`, `order_status_events` | Native sales order (Flowers retail, Events project) with delivery date, channel, salesperson, lead link | `customers`, `leads`, `employees`, `products` |
| `invoices`, `invoice_lines`, `invoice_status_events` | Native invoice issued from an order; `origin = native | imported`; imported rows migrated from `sales_invoices` | `orders`, `customers` |
| `payments`, `payment_allocations` | Payment records and allocation to invoices; "100% paid before execution" rule for Events ⚑ | `invoices` |
| `direct_costs` / `cost_entries` | Material/packaging, delivery, other direct expenses per order or invoice line, replacing the three invoice columns over time | `orders`, `invoices` |
| `expenses`, `expense_categories` | Operating expenses for month-end ⚑ scope | `departments` |
| `inventory_items`, `stock_movements`, `suppliers`, `purchase_orders` | Only if the business confirms stock control in PLU ⚑ (Phase 00 excluded it) | `products` |
| `periods`, `period_closes` | Replace `calculation_period_locks` + month-end control; link payroll lock, incentive verification | `owner_month_end_rows` |
| `kpi_definitions`, `kpi_results`, `commission_rules`, `commission_results` | Only after policy approval ⚑ | `employees`, `sales_targets`, `periods` |

### 8.3 Migration strategy

1. Add tables and `origin`/`source_system` columns; backfill `sales_invoices.source_system = 'ossos'` for rows whose `source_sheet` contains "Ossos"/"Ososs" ⚑ (confirm with finance).
2. Create native `invoices` rows from `sales_invoices` with `migrated_from_sales_invoice_id`; keep `sales_invoices` read-only as the historical ledger; point Studio dataset `sales_invoice` at a view or move calculations to `invoices` with a new formula version (regression 5783.0920 must hold).
3. Retire legacy fixed-header upload after a profile covers every header; keep `import_batches` history.
4. Move chocolate formulas and payroll formulas into Studio as published equations so one engine governs all ⚑ (changes who can edit them).
5. Rewrite `docs/CRM_ERP_OWNERSHIP_MATRIX.md` to "PLU-native" ownership.

### 8.4 Decisions requiring business approval ⚑

- Does PLU issue official invoices/receipts (tax, numbering sequence) or only internal ones? Ossos may remain the legal invoicing system.
- Is inventory/stock in scope (Phase 00 said no)?
- Are payments recorded in PLU, and is Events execution gated on full payment?
- Which number is "revenue" for month-end: invoice `amount`, verified GP ledger, or Ossos export?
- Who may edit payroll/commission formulas (Studio technical role vs owner)?
- Exception priority severities (D14) and signoff cycle (D10–D13).

---

## 9. Existing data aggregates (counts only, from 2026-12-07 migration docs) **[F]**

Source: `docs/LIVE_WORKBOOK_MIGRATION_REPORT.md`, `docs/LIVE_WORKBOOK_OPERATIONAL_READINESS.md`. **[?]** Not re-queried; Postgres unreachable in this pass.

| Dataset | Rows | Notes |
| --- | --- | --- |
| `sales_invoices` | 442 (Flowers 425, Events 17) | Amount totals: Flowers 1,273,356.05; Events 824,008.00; total 2,089,516.05 EGP |
| `chocolate_sales_lines` | 169 | |
| `expected_invoices` | 437 | |
| `calculation_results` | 1,326 | 3 results × 442 |
| `finance_exceptions` open | 38 | after live import |
| `owner_payroll_rows` | 325 (25 employees) | all `salary_payable` blank → "SALARY PAYABLE MISSING" |
| `owner_month_end_rows` | 26 | imported aggregates |
| Customers / leads / conversations / tickets | 0 real records before Dec 7; seed fixtures only with `PLU_SEED_FIXTURES=1` | `docs/PLU_CLIENT_REQUIREMENTS_COVERAGE.md` MS-12 |
| Users | 8 seeded dev accounts (owner, finance, sales, marketing, manager, support, employee, platform admin) | `seed.ts`; credentials not reproduced |

Client workbooks: 43 xlsx, 689 worksheets, 833,934 formula cells, 961 skeletons, 32 named equations, 3 published (`docs/PHASE_02A_DATASET_AND_FORMULA_CATALOG.md`, `web/src/server/data/formula-skeleton-index.json`).

---

## 10. Technical debt and risks **[F]** unless marked

| # | Item | Impact |
| --- | --- | --- |
| T1 | 141 uncommitted paths incl. migrations `0015`–`0017`, payroll, owner pages, `/me`, integration adapters | Work can be lost; CI/acceptance records don't cover it |
| T2 | No CI pipeline, no `error.tsx`, in-memory login limiter, no request body limits | Production hardening incomplete |
| T3 | Two invoice import paths; Ossos literals in keys/labels/headers | Vendor coupling, duplicate maintenance |
| T4 | Exception rules duplicated in SQL and TS; chocolate/payroll formulas outside Studio | Rule drift |
| T5 | `department` as text in finance/owner tables vs `departments` FK in CRM | Join and rename fragility |
| T6 | Payroll identity by employee name | Rename breaks continuity |
| T7 | `/analytics` ignores row scope; three "Won" definitions | Security-relevant count leak, inconsistent figures |
| T8 | p95 > 500 ms at 15 users; `/admin/access` 500 under load | Design-point not met |
| T9 | Rust scaffold does not compile locally; two backends planned | Architecture ambiguity |
| T10 | Root `.env` carries ~40 unused keys and compose carries dev secrets | Confusion, secret hygiene |
| T11 | Stale docs: `ROLE_PERMISSION_MATRIX.md`, `PHASE_03`, `PAGE_INVENTORY.md`, `PHASE_02B_COLUMN_MANAGER.md` (owner Studio grants), `CONFIGURATION_ENGINE_DESIGN.md` ("no engine built"), `DATABASE_DESIGN.md` ("no tables created"; planned `field_labels`, `validation_rules`, `chocolate_lines`, `payroll_entries` never built), `DATABASE_ERD.md` and `integration/DATABASE_ERD.md` (payroll "absent", journal "through 0012"), `DATA_DICTIONARY.md` (stops after ~10 early tables), `PLU_DATABASE_MIGRATION_STRATEGY.md` (baseline 0014 vs journal 0017), `CRM_ERP_OWNERSHIP_MATRIX.md` (payroll "not assigned") | Misleading onboarding |
| T12 | Missing client sources (external Google sheet, `07` folder, LIVE FINAL manuals) | Rules unrecoverable (D16) |
| T13 | `ai_dispatch_jobs` has no RLS policy; `drizzle/meta/_journal.json` modified and `0015`–`0017` untracked | Tenant leak risk for AI dispatch rows; migration history not reproducible from git |
| T14 | `previewFormula` returns no sample rows; `not` keyword reserved but unparsed; `--color-line` double-declared; unused UI dependencies | Small, but signals unfinished edges |
