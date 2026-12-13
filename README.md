# PLU

PLU is a multi-tenant CRM and commercial-operations platform. It replaces a set of operational Excel workbooks with one web application that has server-enforced permissions. Petals & Leaves is the first tenant. Their workbooks shaped the requirements, but tenant-specific logic sits on top of a general product schema.

PLU covers customers, leads, the sales pipeline, tasks and follow-ups, a unified inbox, tickets, finance review of imported invoices, sales operations evidence, and administration. Configuration happens through a column manager and a restricted equation engine.

PLU is **not** an accounting, inventory, procurement, or payment system. It stores commercial facts, evidence, approvals, and references to documents issued by other systems such as an ERP. See [`docs/CRM_ERP_OWNERSHIP_MATRIX.md`](docs/CRM_ERP_OWNERSHIP_MATRIX.md).

![Owner dashboard](docs/screenshots/dashboard-owner.png)

---

## Contents

- [Current status](#current-status)
- [Repository layout](#repository-layout)
- [Architecture](#architecture)
- [Features](#features)
- [Roles and permissions](#roles-and-permissions)
- [Published finance equations](#published-finance-equations)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Databases](#databases)
- [Testing](#testing)
- [Background worker](#background-worker)
- [HTTP API](#http-api)
- [Rust backend (in progress)](#rust-backend-in-progress)
- [Workbook audit tools](#workbook-audit-tools)
- [Documentation map](#documentation-map)
- [Engineering guardrails](#engineering-guardrails)

---

## Current status

| Area | State |
| --- | --- |
| Next.js app with TypeScript server layer | **Operational.** This is the live business authority today. |
| PostgreSQL schema (Drizzle, migrations `0000` to `0014`) | Operational |
| CRM, inbox, tickets, data exchange, finance, sales ops, admin | Implemented. Phases 01 to 09 are recorded in `docs/PHASE_*.md`. |
| Rust/Axum backend in `backend/` | **Scaffold only.** It exposes a health route, a placeholder conversation claim, server-sent events, and Swagger. It is not authoritative. |
| WhatsApp Cloud API | Adapter and webhook exist. **Disabled by default** and not accepted for live use. |
| LLM (Groq / xAI) | **Disabled.** Tests use a fake adapter only. |
| Payroll, month-end, KPI / commission equations | Blocked on client business decisions. No equations have been invented for them. |

The latest summaries are [`docs/PLU_REVISED_ROADMAP.md`](docs/PLU_REVISED_ROADMAP.md) and [`docs/IMPLEMENTATION_STATUS.md`](docs/IMPLEMENTATION_STATUS.md).

---

## Repository layout

```text
plu/
├── web/                  Next.js 16 app (UI + current TypeScript backend)
│   ├── src/app/          App Router pages, route handlers, Server Actions (*-actions.ts)
│   ├── src/server/       Business logic: auth, tenant, permissions, crm, finance,
│   │                     formula engine, exchange, sales, analytics, jobs, ops
│   ├── src/components/   Shared React components (shell, inbox, boards, forms)
│   ├── src/lib/          Client-safe helpers (formatting, field types, columns)
│   ├── src/scripts/      worker.ts (job runner), recalculate.ts
│   ├── drizzle/          SQL migrations 0000–0014 + metadata
│   ├── e2e/              Playwright specs
│   ├── scripts/          DB role setup, load test, UX audit, schema printing
│   └── Dockerfile        Multi-stage: migrate / build / runner
├── backend/              Rust workspace (Axum API + worker), migration target
│   └── crates/           api, core, database, integrations, worker, test-support
├── contracts/            openapi.yaml for the Rust /api/v1 target
├── docs/                 Architecture, phases, business rules, audits, screenshots
│   └── integration/      CRM-to-ERP handover pack (setup, schema, contracts)
├── tools/                Read-only Python workbook extraction and parity scripts
├── scripts/              profile_sources.py (structure-only source profiling)
├── audit-raw/            Generated workbook extracts (git-ignored)
└── docker-compose.yml    Postgres + migrate + web + WhatsApp worker
```

---

## Architecture

PLU is a **modular monolith** with four layers:

1. **Platform:** organizations (tenants), authentication, sessions, and server-enforced role-based access control (RBAC).
2. **Universal CRM:** parties, leads, pipeline, history, tasks, inbox, tickets, and external document references.
3. **Configuration:** stable field keys, a restricted formula engine, validation, reference lists, page layout, and version history.
4. **Tenant extensions:** Petals & Leaves commercial verification, finance controls, and sales operations.

All tenants share one schema. Every business row carries `organization_id`, and each transaction sets the tenant with `app.current_org` (see `web/src/server/tenant.ts`). Departments are stored as data, not as separate databases.

### Current runtime

```text
browser ──► Next.js (App Router, Server Actions, route handlers) ──► PostgreSQL 16
                                                                       ▲
                       TypeScript worker (durable jobs, WhatsApp) ─────┘
```

### Target runtime (Rust migration)

```text
browser ──► Next.js frontend ──► Rust Axum API  (/api/v1)        ──► PostgreSQL
                              └► Rust SSE       (/api/v1/events)
Rust worker ──► PostgreSQL durable jobs
```

Next.js keeps server-side rendering, routing, and UI state. Rust takes over auth, sessions, business mutations, jobs, integrations, and equation authority. See [`docs/PLU_RUST_AXUM_ARCHITECTURE.md`](docs/PLU_RUST_AXUM_ARCHITECTURE.md).

### Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js 16.4, React 19.3, Tailwind CSS 4, Radix UI, TanStack Table, lucide-react |
| Server (current) | Next.js Server Actions and route handlers, Drizzle ORM, `postgres` driver, Zod, `jose` (JWT), bcryptjs |
| Numbers | `decimal.js` with four-decimal storage (numeric 18,4) |
| Files | ExcelJS for XLSX import/export, plus CSV |
| Database | PostgreSQL 16 |
| Tests | Vitest (unit and integration), Playwright (end-to-end) |
| Backend (target) | Rust 1.84, Axum 0.8, Tokio, SQLx, Tower HTTP, utoipa (OpenAPI) |
| Containers | Docker Compose, Node 24 slim images |

> **Note for contributors:** `web/` runs a Next.js version with breaking changes compared to older releases. Read [`web/AGENTS.md`](web/AGENTS.md) and the guides in `web/node_modules/next/dist/docs/` before changing framework-level code.

---

## Features

| Workspace | Routes | What it does |
| --- | --- | --- |
| Dashboard | `/` | Role-aware attention items, customer, sales, and service activity, team performance counts, authorized financial results |
| Customers & contacts | `/crm/customers`, `/crm/contacts` | Customer master and profile with related leads, conversations, tickets, and tasks. CSV/XLSX export. |
| Leads & pipeline | `/crm/leads`, `/crm/pipeline` | Lead records and a drag-and-drop pipeline board. Estimated pipeline value is never counted as revenue. |
| Work | `/crm/my-work`, `/crm/tasks`, `/crm/follow-ups`, `/crm/notifications` | Personal queue, tasks, follow-ups, notifications |
| Service | `/crm/inbox`, `/crm/tickets`, `/crm/channels` | Unified inbox with conversation ownership (claim, transfer, release, takeover), ticket board, channel setup |
| Data Exchange | `/exchange/*` | XLSX/CSV import and export through saved mapping profiles, preview with rejected rows, job history, error downloads |
| Finance | `/finance/*` | Invoice ledger, exceptions, missing invoices, reconciliation, signoff, reports, chocolate line |
| Sales operations | `/sales/*` | Order references, operational evidence, handover, targets |
| Analytics | `/analytics` | Counts over defined periods with change compared to the previous period |
| Administration | `/admin/access`, `/admin/operations`, `/admin/supervision`, `/settings/organization` | Accounts, roles, active-account limit, worker controls, supervision |
| Studio | `/studio/columns`, `/studio/equations` | Column Manager and Equation Studio. Restricted to the ScorTech technical role. |

Cross-cutting behaviour:

- **Record versions and idempotency keys** on mutations. Optimistic concurrency uses `expected_version`.
- **Tenant-scoped change stream** over server-sent events at `/api/events`, which drives live refresh in the UI.
- **Arabic / RTL** document direction. Amounts stay left-to-right.
- **Locked periods** freeze invoice results so they are not recalculated.

<p>
  <img src="docs/screenshots/phase05-inbox-desktop.png" alt="Unified inbox" width="49%" />
  <img src="docs/screenshots/finance-invoices.png" alt="Finance invoice ledger" width="49%" />
</p>
<p>
  <img src="docs/screenshots/phase04-pipeline-desktop.png" alt="Sales pipeline" width="49%" />
  <img src="docs/screenshots/phase03-import-preview.png" alt="Import preview" width="49%" />
</p>

All data in the screenshots is synthetic. More screenshots are in [`docs/screenshots/`](docs/screenshots/).

---

## Roles and permissions

Grants are checked inside service functions, not just by hiding links. The seeded tenant roles are defined in `web/src/server/permissions.ts`.

| Role | Summary |
| --- | --- |
| **Owner** | Full tenant scope across CRM, finance, sales ops, and administration. Only the owner holds `owner.payroll` and `owner.month_end`. The owner has **no** Studio access. |
| **Finance** | Invoices, costs, gross profit, exceptions, reconciliation, review and approval, finance analytics, import. No CRM communication. |
| **Sales** | Assigned records and same-department customers. Order references and evidence. No cost or gross profit. |
| **Marketing** | Tenant-wide lead read |
| **Manager** | Department scope on customers, leads, conversations, and tickets |
| **Customer support** | Tenant scope on customers, leads, conversations, and tickets. Assign and resolve. |
| **Employee** | Assigned conversations, tickets, leads, and tasks |
| **ScorTech technical** (`scortech_technical`) | Studio, formula publish, and finance calculation configuration. The migration creates the role, but no account is seeded for it. |
| **Platform admin** | Platform dashboard only. No organization membership and no tenant business grants. |

Owners can create custom roles at `/admin/access`. A custom role can only receive grants the owner already holds. Each organization has an active-account limit, 15 by default, which is enforced under a lock.

The full matrix is in [`docs/ROLE_PERMISSION_MATRIX.md`](docs/ROLE_PERMISSION_MATRIX.md).

---

## Published finance equations

PLU calculates exactly **three** published equations, taken from the client's finance workbook. Anything else on dashboards is a stored count, not an equation.

| Key | Output | Rule (summary) |
| --- | --- | --- |
| `EQ-FIN-DUP-001` | `duplicate_count` | Number of rows with the same invoice number in the same department |
| `EQ-FIN-GP-001` | `calculated_gp` | `amount − material_packaging_cost − actual_delivery_expense − other_direct_expenses`. Blank if any input is blank. |
| `EQ-FIN-STATUS-001` | `exception_status` | Checked in this order: `DUPLICATE INVOICE`, `MISSING LEAD ID`, `INCOMPLETE DIRECT COSTS`, `NEGATIVE GP — REVIEW`, `READY` |

Rules that matter when you read a result:

- **Blank is not zero.** A missing cost leaves gross profit blank.
- Published equations are protected. Equation Studio drafts never change a result until they are approved and published, and published equations are never edited in place.
- Regression value: the reference gross-profit case must stay **`5783.0920`**. Unit, integration, and end-to-end tests all assert it.

The engine lives in `web/src/server/formula/` (parser, AST, checker, evaluator). Details are in [`docs/PLU_EQUATION_INVENTORY.md`](docs/PLU_EQUATION_INVENTORY.md) and [`docs/FORMULA_CATALOG.md`](docs/FORMULA_CATALOG.md).

---

## Getting started

### Prerequisites

- **Node.js 24** (matches the Docker image) and npm
- **Docker Desktop** for PostgreSQL 16. You can also use any local Postgres 16 on port `5433`.
- Optional: **Rust 1.84** via `rustup`, needed only for `backend/`
- Optional: **Python 3** with `openpyxl`, needed only for `tools/`

### Option A: full stack with Docker Compose

```bash
docker compose up --build
```

This starts:

| Service | Purpose | Address |
| --- | --- | --- |
| `db` | PostgreSQL 16 (`plu` / `plu-dev-password`, db `plu`) | `127.0.0.1:5433` |
| `migrate` | Creates the app role, runs Drizzle migrations, seeds data, then exits | — |
| `web` | Production Next.js build | <http://127.0.0.1:3200> |
| `whatsapp-worker` | Long-running worker in WhatsApp-only watch mode | — |

### Option B: local development

```bash
# 1. Start only the database
docker compose up -d db

# 2. Install and configure the web app
cd web
npm install
cp .env.example .env.local      # then set AUTH_SECRET to a long random string

# 3. Create the app role, migrate, and seed
node scripts/ensure-app-role.mjs
npm run db:migrate
npm run db:seed

# 4. Run
npm run dev                      # http://localhost:3000
```

### Seed accounts (synthetic, local only)

| Email | Password |
| --- | --- |
| `owner@plu.local` | `owner-plu-dev` |
| `finance@plu.local` | `finance-plu-dev` |
| `sales@plu.local` | `sales-plu-dev` |
| `marketing@plu.local` | `marketing-plu-dev` |
| `manager@plu.local` | `manager-plu-dev` |
| `support@plu.local` | `support-plu-dev` |
| `employee@plu.local` | `employee-plu-dev` |
| `admin@plu.local` | `admin-plu-dev` (platform admin, no organization) |

> These credentials, `plu-dev-password`, and `dev-only-plu-auth-secret-change-me` are **local development defaults only**. Replace all of them before deploying anywhere shared.

### npm scripts (`web/`)

| Script | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and serve |
| `npm run lint` | ESLint |
| `npm test` | Vitest (unit and integration, against `plu_test`) |
| `npm run db:generate` | Generate a Drizzle migration from `src/server/db/schema.ts` |
| `npm run db:migrate` | Apply migrations |
| `npm run db:seed` | Seed the organization, roles, accounts, and published equations |
| `npm run worker` | Run queued jobs once, then exit |
| `npm run migrate:live-workbooks` | Dry run of the live workbook migration. Add `:commit` to write. |

---

## Configuration

The web app reads environment variables from `web/.env.local`. The template is [`web/.env.example`](web/.env.example). Docker Compose substitutes `${...}` values from the git-ignored root `.env`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://plu:plu-dev-password@localhost:5433/plu` | Admin/migration connection |
| `APP_DATABASE_URL` | Derived from `DATABASE_URL` as role `plu_app` | Least-privilege runtime connection |
| `AUTH_SECRET` | — (required) | JWT signing secret |
| `AUTH_COOKIE_SECURE` | `true` in production | Set to `false` for plain-HTTP local runs |
| `WHATSAPP_ENABLED` | `false` | Master switch for the WhatsApp Cloud API |
| `WHATSAPP_RECEIVE_ENABLED` | `true` | Accept inbound webhooks when enabled |
| `WHATSAPP_MANUAL_REPLY_ENABLED` | `false` | Allow agents to send replies |
| `EXTRACTION_ONLY_MODE` | `true` | Store inbound messages and stage extraction only. No auto-created customers, tickets, or replies. |
| `WHATSAPP_EXTRACTION_ENABLED` | `true` | Stage extraction for inbound messages |
| `WHATSAPP_AUTO_TICKET_ENABLED` | `false` | Legacy auto-ticket path. Also requires `EXTRACTION_ONLY_MODE=false`. |
| `WHATSAPP_ORDER_INTAKE_ENABLED` | `false` | Stage draft order requests from message text |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `META_APP_SECRET`, `WEBHOOK_VERIFY_TOKEN` | empty | Meta credentials. The webhook is `GET/POST /api/webhooks/whatsapp` and must be reachable over public HTTPS. |
| `WHATSAPP_GRAPH_VERSION` | `v21.0` | Graph API version |
| `WHATSAPP_ORGANIZATION_KEY` | `plu-dev` | Organization that receives inbound conversations |
| `WHATSAPP_GROK_ENABLED`, `XAI_MODEL`, `XAI_API_KEY` | `false`, `grok-4.7`, empty | Optional xAI extraction |
| `AI_EXTRACTION_ENABLED`, `AI_TICKET_POPULATION_ENABLED`, `AI_AUTO_REPLY_ENABLED`, `AI_COPILOT_ENABLED`, `GROQ_ENABLED`, `GROQ_API_KEY` | `false` | AI features. All are off until approved. |

Rust backend variables: `PLU_API_BIND` (default `127.0.0.1:8080`), `PLU_POOL_MAX` (10), `PLU_POOL_ACQUIRE_TIMEOUT_SECS` (10), `PLU_STATEMENT_TIMEOUT_MS` (90000), and `APP_DATABASE_URL` / `DATABASE_URL`.

Never commit `.env`, `.env.local`, credentials, or client workbooks. `.gitignore` already excludes `*.xlsx`, `audit-raw/`, keys, and secrets.

---

## Databases

Keep these databases separate. Don't load fixtures into the review database.

| Database | Used by |
| --- | --- |
| `plu` | Local review and development. It contains no sample invoice rows. |
| `plu_test` | Vitest (override with `TEST_DATABASE_URL`) |
| `plu_e2e` | Playwright |
| `plu_load` | HTTP load measurements |

The runtime connects as the restricted role `plu_app`. Migrations run as `plu`. The role is created by `web/scripts/ensure-app-role.mjs`.

Schema references: [`docs/DATABASE_DESIGN.md`](docs/DATABASE_DESIGN.md), [`docs/DATABASE_ERD.md`](docs/DATABASE_ERD.md), [`docs/DATA_DICTIONARY.md`](docs/DATA_DICTIONARY.md), and `web/src/server/db/schema.ts`.

---

## Testing

```bash
cd web

# Unit + integration (needs Postgres on :5433 with plu_test)
npm test

# End-to-end: builds the app and serves it on :3100 against plu_e2e
npm run build
npx playwright test
```

- Vitest runs serially (`maxWorkers: 1`). Tests that need Postgres are named `*.integration.test.ts`. Pure unit tests, such as the formula engine, percentages, periods, ownership, and AI handling, run without a database.
- Playwright uses Chromium. Set `PLU_BROWSER_CHANNEL` to use an installed browser channel instead.
- Load testing script: `web/scripts/http-load.mjs`. Earlier results are in `docs/phase0*-http-load*.json` and [`docs/CONCURRENCY_AND_LOAD_TEST_REPORT.md`](docs/CONCURRENCY_AND_LOAD_TEST_REPORT.md).
- Test results and acceptance: [`docs/TEST_RESULTS.md`](docs/TEST_RESULTS.md), [`docs/PLU_ACCEPTANCE_REPORT.md`](docs/PLU_ACCEPTANCE_REPORT.md), [`docs/PLU_PERFORMANCE_ACCEPTANCE.md`](docs/PLU_PERFORMANCE_ACCEPTANCE.md).

---

## Background worker

`web/src/scripts/worker.ts` runs durable jobs from the Postgres-backed queue in `web/src/server/jobs/`. Examples are recalculation, imports, and WhatsApp intake.

```bash
npm run worker                                            # claim one job per organization, then exit
npx tsx src/scripts/worker.ts --watch                     # keep polling
npx tsx src/scripts/worker.ts --watch --whatsapp-only     # WhatsApp intake only (used by docker compose)
```

Recalculation writes current results and history in batches. One measured run of the three published equations over 10,000 invoices took about 37 seconds.

---

## HTTP API

Most of the UI uses Server Actions, which are not a public API. The public HTTP surface is:

| Route | Status |
| --- | --- |
| `GET /api/health` | Health check |
| `GET /api/events` | Authenticated tenant change stream (server-sent events) |
| `GET/POST /api/webhooks/whatsapp` | Meta webhook (disabled unless `WHATSAPP_ENABLED=true`) |
| `/api/integration/v1/customers` | **Implemented** (cookie session) |
| `/api/integration/v1/orders` | **Implemented** (cookie session) |
| `/api/integration/v1/products`, `prices`, `stock`, `payments`, `costs` | Proposed contracts for the ERP partner. **Not implemented.** |

Contracts:

- [`docs/integration/openapi.yaml`](docs/integration/openapi.yaml): integration API for the current TypeScript backend
- [`contracts/openapi.yaml`](contracts/openapi.yaml): Rust `/api/v1` target

The ERP handover pack starts at [`docs/integration/README.md`](docs/integration/README.md).

---

## Rust backend (in progress)

`backend/` is a Cargo workspace for the planned move of the authoritative backend to Rust.

| Crate | Responsibility |
| --- | --- |
| `api` | Axum router, middleware (request ID, timeout, compression, body limit, panic catch), SSE, OpenAPI/Swagger |
| `core` | Domain types and invariants (auth, conversations, finance) |
| `database` | SQLx pool and per-transaction tenant context (`app.current_org`, statement timeout) |
| `integrations` | Provider-independent adapters, with fake and live implementations behind feature flags |
| `worker` | Background job execution and lease renewal |
| `test-support` | Parity fixtures and DB-backed integration setup |

```bash
cd backend
cargo build
cargo run -p plu-api        # http://127.0.0.1:8080/api/v1/health, Swagger UI at /swagger
```

Current endpoints are `GET /api/v1/health`, `POST /api/v1/conversations/claim` (placeholder that returns `accepted: false`), and `GET /api/v1/events`.

**Do not** run the Rust and TypeScript mutation paths, or their workers, against the same data at the same time. The cutover plan is in [`docs/PLU_CUTOVER_AND_ROLLBACK.md`](docs/PLU_CUTOVER_AND_ROLLBACK.md). The Drizzle migration chain stays the schema of record. See [`docs/PLU_DATABASE_MIGRATION_STRATEGY.md`](docs/PLU_DATABASE_MIGRATION_STRATEGY.md).

---

## Workbook audit tools

The Python scripts in `tools/` and `scripts/` inspect the client's source workbooks **read-only**. They extract structure, validations, and formula text, and they check parity with the engine. They never modify the source files. Some scripts contain hard-coded local paths to the client data folder, so update those before running them.

| Script | Purpose |
| --- | --- |
| `scripts/profile_sources.py <data_dir> <out_json>` | Structure-only profile of the sources. Writes no cell values or personal data. |
| `tools/extract_workbook.py` | Sheet structure, validations, names, and formula patterns |
| `tools/extract_real_formulas.py` | Non-cached formulas, instruction text, parity checks |
| `tools/reconfirm_sheets.py` | Reconfirm headers and formulas |
| `tools/parity_extra.py` | Additional parity checks, with no invented rules |
| `tools/summarize_audit.py` | Compact summary of the extracts in `audit-raw/` |

Output goes to `audit-raw/`, which is git-ignored because it is derived from client files.

---

## Documentation map

`docs/` is the project's record of decisions. Good starting points:

| Topic | Documents |
| --- | --- |
| Product scope and discovery | `PHASE_00_DISCOVERY.md`, `PRODUCT_SCOPE_AND_EQUATION_INVENTORY.md`, `PLU_COMPLETE_PRODUCT_AUDIT.md` |
| Phase records | `PHASE_01_FOUNDATION.md` through `PHASE_09_SALES_OPERATIONS.md` |
| Business rules and open decisions | `BUSINESS_RULES.md`, `OPEN_BUSINESS_DECISIONS.md`, `FINANCE_BUSINESS_DECISION_REGISTER.md`, `OPEN_QUESTIONS.md` |
| Workbooks and formulas | `WORKBOOK_INVENTORY.md`, `WORKBOOK_COLUMN_MAPPING.md`, `FORMULA_CATALOG.md`, `FORMULA_DEPENDENCY_MAP.md` |
| Data | `DATABASE_DESIGN.md`, `DATABASE_ERD.md`, `DATA_DICTIONARY.md` |
| Permissions | `ROLE_PERMISSION_MATRIX.md`, `PLU_OWNER_AND_SCORTECH_PERMISSIONS.md`, `PLU_AUTH_AND_RBAC_MIGRATION.md` |
| Inbox and AI | `PLU_CONVERSATION_OWNERSHIP.md`, `PLU_AI_HUMAN_TAKEOVER_ARCHITECTURE.md` |
| Design | `PLU_PREMIUM_SAAS_DESIGN_SYSTEM.md`, `PLU_DESIGN_SYSTEM.md`, `PLU_NAVIGATION_AND_ROLE_EXPERIENCE.md` |
| Engineering | `PRODUCTION_ENGINEERING_STANDARDS.md`, `CACHE_AND_WORKER_ARCHITECTURE.md`, `LOCAL_RESOURCE_SIZING.md` |
| Rust migration | `PLU_RUST_AXUM_ARCHITECTURE.md`, `PLU_RUST_WORKER_ARCHITECTURE.md`, `PLU_BACKEND_MIGRATION_INVENTORY.md`, `PLU_API_CONTRACTS.md`, `PLU_DEPLOYMENT_GUIDE.md` |
| Roadmap | `PLU_REVISED_ROADMAP.md`, `IMPLEMENTATION_STATUS.md` |

---

## Engineering guardrails

These rules apply to every change:

1. **Do not change published equations.** The gross-profit regression value `5783.0920` must keep passing.
2. **Do not invent business rules.** KPI, commission, payroll, and signoff equations stay unpublished until the client approves the expressions.
3. **Tenant isolation everywhere.** Every business query runs inside the tenant context. Permission checks belong in the service layer.
4. **Blank is not zero** in any financial calculation.
5. **Live integrations stay off.** WhatsApp and LLM providers stay disabled until credentials, ownership checks on every send path, and dedicated tests have been approved.
6. **No client data in git.** Workbooks, extracts, and real customer records stay out of the repository. All test data is synthetic. See [`docs/PLU_TEST_DATA_PROVENANCE.md`](docs/PLU_TEST_DATA_PROVENANCE.md).
7. **Keep test databases separate.** Never use the `plu` review database for fixtures.

---

## License

Proprietary. All rights reserved. The Rust workspace is marked `UNLICENSED`.
