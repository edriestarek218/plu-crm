# PLU — System Overview

Audit date: 2026-12-07. Repository: `plu/` (git branch `main`, last commit `1845d1c` on 2026-12-04; 141 changed or untracked paths dated 2026-12-05 to 2026-12-07 are uncommitted). Client sources: `flower/data/` (Google Drive export of 2026-11-29).

This document is read-only discovery. Nothing in the application, database, or client files was changed. Every statement is tagged:

- **[F]** fact read from code, migrations, tests, docs, or client files, with a path.
- **[I]** inference from those facts.
- **[?]** not verifiable in this pass (reason given).

Companion documents in this folder: `PLU_MODULE_INVENTORY.md`, `PLU_ARCHITECTURE_AND_DATA.md`, `PLU_GAP_ANALYSIS.md`, `PLU_MASTER_CONTEXT.md`.

---

## 1. What PLU is

**[F]** PLU is a multi-tenant business management platform built by ScorTech ("Powered by ScorTech" in `web/src/components/shell.tsx`; spelling is configurable and not legally cleared, `docs/PHASE_00_DISCOVERY.md`). Its first and only tenant is **Petals & Leaves**, a Cairo flowers, events, and gifting company (`organization key plu-dev`, EGP, `Africa/Cairo` in `data/synthetic/catalog.json` and `organizations.reporting_timezone`).

**[F]** The product is a modular monolith on one PostgreSQL schema with row-level security. Every business row carries `organization_id`. Departments (Flowers, Events) are data, not databases (`docs/PHASE_00_DISCOVERY.md` "Decision"; `web/drizzle/0002_tenant_foundation.sql`).

**[F]** Four architectural layers were decided in Phase 00 and are visible in the code:

| Layer | What exists today | Evidence |
| --- | --- | --- |
| Platform | Organizations, users, roles, permission grants, employees, teams, departments, sessions, seat limit, audit, idempotency, change events, job queue | `web/src/server/{auth,permissions,access,tenant}.ts`, `web/src/server/admin/directory.ts`, `web/src/server/jobs/*` |
| Universal CRM | Customers, contacts, leads, pipelines, tasks, follow-ups, conversations, messages, tickets, notifications, document references | `web/src/server/crm/*.ts`, migrations `0006`–`0008` |
| Configuration | Datasets, fields, field permissions, field values (Column Manager), formula engine and Equation Studio, mapping profiles (Data Exchange), period locks | `web/src/server/{columns,formula-admin}.ts`, `web/src/server/formula/*`, `web/src/server/exchange/*`, migrations `0003`–`0005` |
| Tenant extensions (Petals & Leaves) | Imported invoice ledger with 3 published equations, chocolate lines, expected invoices, reconciliation, exceptions, finance approvals, sales operations (external order refs, evidence, handover, targets), owner payroll and month-end (uncommitted) | `web/src/server/{invoices.ts,finance/*,sales/*,payroll/*}`, migrations `0011`, `0012`, `0017` |

**[F]** PLU is not an accounting system, stock ledger, purchasing cycle, payment processor, or official invoice issuer. Those were explicitly placed outside the product boundary and assigned to an ERP (`docs/PHASE_00_DISCOVERY.md` "Product boundary"; `docs/CRM_ERP_OWNERSHIP_MATRIX.md`). The user's brief for this audit states that PLU is now intended to have its own native ERP. **[I]** That is a change of direction relative to every document in the repository; nothing in code or docs plans a native ERP yet. See `PLU_ARCHITECTURE_AND_DATA.md` §8 and `PLU_GAP_ANALYSIS.md` §9.

---

## 2. Business problems it solves

**[F]** Petals & Leaves ran the business on a network of Google Sheets / Excel workbooks (43 `.xlsx` in `data/`, 689 worksheets, 833,934 formula cells, 961 formula skeletons per `docs/PHASE_02A_DATASET_AND_FORMULA_CATALOG.md`). The workbooks cover:

| Workbook family (`data/`) | Business function | PLU status |
| --- | --- | --- |
| `01 Master — Owner & Finance` (`P&L — Finance Operations — LIVE`, `P&L — Owner Finance & Payroll — LIVE`) | Ossos invoice import, duplicate/GP/exception review, chocolate lines, missing-invoice control, finance signoff, owner payroll, month-end | Invoice ledger, chocolate, expected invoices, reconciliation, exceptions, approvals implemented; payroll and month-end implemented 2026-12-07 (uncommitted); signoff day-25 cycle and auto-approval text blocked (D10–D15) |
| `02 Flowers Sales Operations` (LIVE central + 5 private seller files + manager input) | Lead entry, follow-up log, KPI evidence, order accuracy, attendance/handover KPI, seller tasks | CRM leads/follow-ups/tasks implemented generically; workbook-specific fields, KPI scores, task standards not built |
| `03 Events Sales Operations` (NEW central + 3 private seller files + manager input) | Events lead entry, closure, date-change control, incident log, extended KPI | Same as Flowers; closure partially covered by `operational_handovers`; date-change and incidents as evidence only |
| `04 Marketing Operations` (23 sheets) | Campaigns, spend, attribution, deliverables, 2027 budget | Not started (only `marketing` role with `crm.leads:read`) |
| `05 Partner Control` (2 sheets) | Collaboration-gift control, growth opportunity pipeline | Not started |
| `06 Manager Controls` (85 sheets) | Manager review, KPI calculation (Flowers/Events weights), backend KPI, month-end control, payout rules, payroll transfer, closed months | Not started as an engine; month-end aggregates imported as historical values |
| `FINAL Bilingual Manuals` (13 Oct 2026, all named ARCHIVE) | Operating rules per role | Used as requirement source |
| `JDs, KPIs & Commissions Sales & Operation Teams.docx` | Management discussion draft of sales/ops KPIs and commission bands | Draft registries and a draft tier function exist; no approved policy |

**[I]** The problems PLU targets, in order of what has actually been built: (1) one customer and lead record instead of per-seller private files; (2) unified inbox and tickets for customer service; (3) a controlled, auditable version of the Finance Operations workbook (duplicate detection, gross profit, exception review, reconciliation, explicit approval); (4) owner-only payroll and month-end; (5) later, KPI, commission, marketing attribution, and partner control.

---

## 3. Who uses the system

**[F]** Seeded tenant roles (`web/src/server/permissions.ts`, `web/src/server/db/seed.ts`): `owner`, `finance`, `sales`, `marketing`, `manager`, `customer_support`, `employee`. Platform role: `platform_administrator` (no tenant data). Technical role: `scortech_technical` (Studio, formula publish, calculation configuration; migration `0013`; no account provisioned).

**[F]** Named business actors in the client manuals (`plu/audit-raw/manuals/*.txt`, `docs/PHASE_00_DISCOVERY.md`): owner (payroll approval only), Amr (finance verification), Mohamed (Flowers operations approval, manager input), Aya (Events manager and seller), Malak (partner control owner, Flowers overflow, Events seller), Flowers sellers Radwa, Mai, Abd El Rahman, Adham (Dina named in manual, no file), Events sellers Ethar, Malak, Aya, Salma (marketing control), Ahmed Halaby (production log). **[I]** Roster is unsettled (P0-2).

**[F]** Active seat limit default 15 per organization (`organizations.active_user_limit`). Design point is 15 concurrent employees (`docs/PRODUCTION_ENGINEERING_STANDARDS.md`).

---

## 4. Current product scope (what is in the application today)

**[F]** Routes under `web/src/app/(app)` grouped by the rail workspaces in `web/src/app/(app)/layout.tsx`:

| Workspace | Routes | State |
| --- | --- | --- |
| Dashboard | `/` | Role-filtered live counts, period activity chart, team performance, finance snapshot |
| My Work | `/me`, `/me/closed-deals`, `/me/performance`, `/me/monthly-results`, `/me/commission`, `/crm/my-work` | `/me` and closed-deals real; performance = counts; monthly-results placeholder; commission = hard-coded example |
| Customers | `/crm/customers`, `/crm/customers/new`, `/crm/customers/[id]`, `/crm/contacts` | Implemented and tested |
| Sales | `/crm/leads`, `/crm/leads/new`, `/crm/leads/[id]`, `/crm/pipeline`, `/crm/tasks`, `/crm/follow-ups`, `/sales`, `/sales/orders`, `/sales/evidence`, `/sales/handover`, `/sales/targets` | CRM implemented and tested; sales operations implemented, Phase 09 test run not recorded |
| Service | `/crm/inbox`, `/crm/inbox/new`, `/crm/inbox/[id]`, `/crm/tickets`, `/crm/tickets/new`, `/crm/tickets/[id]`, `/crm/notifications` | Implemented and tested; WhatsApp receive/send behind env flags |
| Finance | `/finance`, `/finance/invoices`, `/finance/invoices/[id]`, `/finance/exceptions`, `/finance/missing-invoices`, `/finance/reconciliation`, `/finance/signoff`, `/finance/chocolate`, `/finance/reports`, `/exchange/*` | Implemented; 442 real invoices imported 2026-12-07 |
| Owner | `/owner/payroll`, `/owner/month-end` | Implemented 2026-12-07, uncommitted, 9 engine unit tests |
| Reports | `/analytics` | Period counts with previous-period comparison |
| Employees | `/admin/access`, `/admin/supervision` | Implemented |
| Settings | `/admin/operations`, `/settings/organization`, `/crm/channels` | Implemented (timezone only; channels read-only) |
| Studio | `/studio/columns`, `/studio/equations`, `/studio/equations/[key]`, `/studio/coverage` | Implemented; ScorTech-only; coverage page not linked from the rail |
| Outside the shell | `/login`, `/denied`, `/account/password`, `GET /api/health`, `GET /api/events`, `POST /api/integration/v1/orders`, `GET /api/integration/v1/customers`, `GET|POST /api/webhooks/whatsapp` | Implemented |

Full page-by-page detail is in `PLU_MODULE_INVENTORY.md`.

---

## 5. Intended future scope

Documented in the repository **[F]**:

- Rust/Axum authoritative backend replacing the TypeScript server layer; Next.js stays as frontend (`docs/PLU_RUST_AXUM_ARCHITECTURE.md`). Today a scaffold only (`backend/crates/api/src/main.rs`: health, placeholder claim, SSE).
- Live WhatsApp Cloud API and Groq LLM activation (code exists behind flags; fake AI adapter in production path).
- KPI scoring, commission engine, employee monthly results (`docs/PLU_SALES_KPI_REGISTRY.md`, `PLU_OPERATIONS_KPI_REGISTRY.md`, `PLU_COMMISSION_ENGINE.md`; all "draft, blocked on management approval").
- Marketing workspace, Partner Control, Manager Controls depth, help center (`docs/PLU_CLIENT_REQUIREMENTS_COVERAGE.md` §4.3–4.6).
- ERP integration routes proposed and not implemented: products, prices, stock, payments, costs; bearer auth (`docs/integration/openapi.yaml`).
- Signoff day-25 cycle, missing-invoice auto-approval text (D10–D15).

Stated by the user for this audit, not in any repository document **[I]**:

- A native PLU ERP (orders, invoices, payments, inventory, expenses) as the primary operational source, with Ossos and other imports retained for history and optional integrations.
- A general, vendor-independent Import & Export Center.

---

## 6. Business model (as evidenced in the client files)

**[F]** From `data/` workbooks and manuals:

- Two sales departments, **Flowers** (B2C retail bouquets, gifting, chocolate attachments, toppers/balloons, collaboration gifts, website orders "pure" vs "sales-assisted") and **Events** (B2B/B2C event floristry; "External/Internal", "Self-Generated?", transaction value, payment status, 100% payment confirmed before execution).
- **Chocolate** as a product line attached to flower orders (own import sheet; attachment rate and premium mix are Flowers KPIs).
- **Partners** (collaboration gifts, corporate seasonal bundles, growth opportunity pipeline with weighted GP).
- **Marketing** (campaign spend, CPL, attribution via UTM; CAC/ROAS "NOT LIVE").
- Order and invoice execution happens in **Ossos** (external ERP/POS). Finance exports an Orders report from Ossos and pastes it into the finance workbook ("START HERE — Finance" instructions).
- Compensation: fixed salary plus sales variable pay and backend bonus; KPI multipliers (70–120% bands); commission bands as a share of target commission (85–120%+ bands in the discussion draft). Payroll is owner-only.

**[I]** Business model: B2C and B2B floral and event sales with upsell product lines, monthly target-based incentive compensation, and month-end closing by department. The repository stores none of the pricing, catalog, or cost-of-goods structure; it only stores imported invoice totals and direct costs.

---

## 7. How Flowers, Events, B2B, B2C and other activities are represented in PLU

| Concept | Representation | Evidence |
| --- | --- | --- |
| Department (Flowers, Events) | `departments` table (keys `flowers`, `events`); optional `department_id` FK on customers, leads, pipelines, document references; **text** `department` on `sales_invoices`, `chocolate_sales_lines`, `expected_invoices`, `owner_payroll_rows`, `owner_month_end_rows` | `0002_tenant_foundation.sql`, `schema.ts` |
| Chocolate | Separate dataset `chocolate_sales_line` with `department = 'Chocolate'` text; line_total and boxes_trays_revenue calculated locally; never added to invoice GP | `web/src/server/finance/exchange.ts`, `payroll/engine.ts` |
| B2B vs B2C | `customers.kind` (`individual` / `business`) | `schema.ts`, `crm/customers.ts` |
| Events vs Flowers pipeline | Seeded pipelines `default`, `flowers`, `events` with stages New → Working → Proposal → Won → Lost | `0007_crm_relationships.sql` |
| Partners, Marketing campaigns, Production, Warehouse | No tables | grep of `schema.ts` |
| Products, inventory, suppliers, procurement, payments | No tables; `chocolate_sales_lines.product_name` text and `sales_invoices.material_packaging_cost` are the only product/cost fields | grep of `schema.ts` |

---

## 8. External tools and spreadsheets PLU replaces or integrates with

| External | Relationship today | Evidence |
| --- | --- | --- |
| **Ossos** (ERP/POS; also spelled Ososs/Osooss in sheets) | Source of invoices via XLSX export. Two import paths: legacy fixed-header upload on `/finance/invoices` (`import-workbook.ts`, `REQUIRED_HEADERS` include "net_profit (Ososs provisional)", "Ossos Customer ID") and profile-based `/exchange`. Column keys `ososs_provisional_net_profit`, `ososs_customer_id` are source-named debt (P0-6) | `web/src/lib/import-headers.ts`, `web/src/server/import-workbook.ts`, `schema.ts` |
| Google Sheets LIVE workbooks | Imported once on 2026-12-07 by `npm run migrate:live-workbooks:commit` (442 invoices, 169 chocolate lines, 437 expected invoices, 325 payroll shells, 26 month-end rows) | `docs/LIVE_WORKBOOK_MIGRATION_REPORT.md`, `web/src/server/payroll/migrate-live-workbooks.ts` |
| External Google spreadsheet `1VSU3Iz…` (IMPORTRANGE source for Signoff spill, Payroll Transfer, Month-End Control) | Not available; rows quarantined (`import_quarantine_rows`) (D16) | `docs/LIVE_WORKBOOK_MAPPING_AUDIT.md` |
| WhatsApp Cloud API (Meta) | Webhook receive + Graph API send implemented behind `WHATSAPP_*` flags; defaults off in `docker-compose.yml` | `web/src/server/crm/whatsapp.ts`, `web/src/app/api/webhooks/whatsapp/route.ts` |
| Groq LLM | Env keys declared; **no HTTP client in code**; heuristic extraction labelled `groq-fallback-rules` | `web/src/server/crm/whatsapp-tickets.ts`, `crm/ai-handling.ts` |
| Instagram, Messenger, email, SMS, STT, S3, Redis | Keys exist in root `.env` (names only inspected); no code reads them | root `.env` key list; grep of `web/src` |
| Generic ERP | Cookie-session `POST /api/integration/v1/orders` and `GET /api/integration/v1/customers`; `integration_outbox` events; `ErpEventAdapter` interface only | `web/src/app/api/integration/v1/*`, `web/src/server/integration/contracts.ts` |

---

## 9. How the planned ERP fits

**[F]** Documented position (2026-12-04): the ERP is an external partner system. PLU owns relationships, leads, evidence, target entry, and imported-invoice finance controls; the ERP owns order execution, official invoice and payment, product/price/stock. Payroll and period close were "not assigned" (`docs/CRM_ERP_OWNERSHIP_MATRIX.md`). Interfaces: `external_order_refs` + `integration_outbox` (`order.created|updated|status_changed`), proposed routes with HTTP 501 placeholders in the OpenAPI file.

**[F]** Since then (2026-12-07, uncommitted): payroll and month-end were pulled into PLU as owner-only modules (`0017_owner_payroll_month_end.sql`), which contradicts the "not assigned" cell in the ownership matrix.

**[I]** The user's stated direction (native PLU ERP) means `external_order_refs` becomes one of several order sources rather than the only one; `sales_invoices` must accept native-issued invoices alongside imported ones; and the ownership matrix needs a rewrite. Current blockers for that are concrete and listed in `PLU_ARCHITECTURE_AND_DATA.md` §8 (Ossos-named columns, fixed import headers, `source_system` default `""`, no `orders`/`invoice_lines`/`payments`/`products` tables, `financiallyComplete` assumes imported cost columns).

---

## 10. Confirmed vs assumed (summary)

Confirmed **[F]**: multi-tenant modular monolith; CRM core, inbox/tickets, finance controls, data exchange, admin, analytics, sales ops are implemented with integration tests recorded through Phase 07 (80 Vitest, 16 Playwright) and unit tests through 2026-12-07; 3 published equations; real LIVE data imported into the `plu-dev` org on 2026-12-07; payroll and month-end exist but are uncommitted; Rust backend is a scaffold; WhatsApp code exists but is flagged off; no Groq client; no KPI or commission engine; no product, inventory, supplier, payment, or native order tables.

Assumed **[I]**: that Petals & Leaves wants a native ERP (from the brief only); that the Dec 5–7 uncommitted work is intended to be kept; that the 13 Oct 2026 manuals are the current operating rules (the "LIVE FINAL" folder is empty).

Additional confirmed facts from the schema and UI reviews **[F]**: RLS covers 87 of 93 tables (`ai_dispatch_jobs` is the one tenant table without a policy); Radix UI and related styling libraries are installed but unused; CRM list pages have their own CSV/XLSX export routes; the Exchange center offers template and error downloads; repository design documents (`DATABASE_DESIGN.md`, `DATABASE_ERD.md`, `DATA_DICTIONARY.md`, `CONFIGURATION_ENGINE_DESIGN.md`, `PLU_DATABASE_MIGRATION_STRATEGY.md`) lag the code by several phases.

Not verifiable in this pass **[?]**: live database counts (Postgres on `localhost:5433` was not reachable during the audit; Docker Desktop was running but the container did not answer, and `http://localhost:3200/api/health` timed out). Counts quoted are from `docs/LIVE_WORKBOOK_OPERATIONAL_READINESS.md` (2026-12-07). Integration and Playwright suites were not re-run for the same reason; the Rust workspace did not compile locally (toolchain 1.84 vs a dependency requiring edition 2024).
