# PLU complete product audit

Date: 2026-12-04. Status: **skeleton**. Sections 1 to 6 record what is already known from existing docs and code. Sections 7 onward list what the full audit must still cover. Nothing in this file has been re-tested in this pass.

Companion files: `PLU_CLIENT_REQUIREMENTS_COVERAGE.md` (client requirements) and `PLU_STANDARD_CRM_CAPABILITY_MATRIX.md` (standard CRM capabilities).

## Upgrade cycle status

Premium SaaS upgrade packaging (2026-12-04) produced the acceptance and roadmap set below. Use those for cycle verdicts; keep this audit as the long-form inventory.

| Document | Purpose |
| --- | --- |
| `PLU_ACCEPTANCE_REPORT.md` | Consolidated acceptance: pages, CRM/client pointers, equations, duplication, CRM vs ERP, permissions, ownership/AI tests, dashboard, performance, screenshots, Vitest/Playwright, blockers |
| `PLU_REVISED_ROADMAP.md` | Implemented this cycle vs pending (live WhatsApp/Groq, KPI equations, marketing/manager/payroll, soak when Docker available) |
| `PLU_PERFORMANCE_ACCEPTANCE.md` | Prior load baselines only; re-measurement **BLOCKED** without Docker/Postgres; targets unchanged |
| `PLU_BROWSER_CONSOLE_AND_RUNTIME.md` | Notes that `screenshots/redesign/after/observations.json` exists; live browser verification needs app + DB |
| `PLU_OWNER_AND_SCORTECH_PERMISSIONS.md` | Owner vs `scortech_technical` Studio split (migration `0013`) |
| `ROLE_PERMISSION_MATRIX.md` | Updated so Studio is ScorTech-only, not Owner |

Unit Vitest passed without Postgres this cycle; integration and Playwright remain blocked until local Postgres is available. Do not invent new performance numbers — cite `CONCURRENCY_AND_LOAD_TEST_REPORT.md` via the performance acceptance doc.

## 1. Architecture snapshot

PLU is a modular monolith with one shared PostgreSQL schema. Every tenant row carries `organization_id`. Petals & Leaves is the first tenant and not the product schema (`PHASE_00_DISCOVERY.md`). Current-state summary: `docs/integration/CRM_CURRENT_STATE.md`.

| Layer | Fact | Source |
| --- | --- | --- |
| Web framework | Next.js 16.4.6, React 19.3.0, App Router, server actions, `output: "standalone"`. `web/AGENTS.md` warns that this Next.js has breaking changes and that guides live in `node_modules/next/dist/docs/` | `web/package.json`, `web/next.config.ts`, `web/AGENTS.md` |
| Language and validation | TypeScript 5, zod 4.6.7 | `web/package.json` |
| Data access | Drizzle ORM 0.45.4 with `postgres` 4.2.0, drizzle-kit 0.31.11. Migrations `0000_init` to `0013_studio_access` in `web/drizzle/` | `web/package.json`, `web/drizzle/` |
| Database | PostgreSQL 16 (Docker container `plu-postgres`, host port 5433). Row level security with transaction-local `app.current_org`. Pool maximum 10 | `docker-compose.yml`, `docs/PRODUCTION_ENGINEERING_STANDARDS.md`, `web/src/server/tenant.ts` |
| Auth | Cookie session carrying an `auth_sessions` id, jose, bcryptjs, temporary passwords valid 24 hours | `web/src/server/auth.ts`, `PHASE_06_ADMIN_ANALYTICS.md` |
| Money and formulas | decimal.js, `numeric(18,4)`, restricted expression tree engine in `web/src/server/formula/`. 3 published equations | `web/package.json`, `PHASE_02A_DATASET_AND_FORMULA_CATALOG.md` |
| Files | exceljs for XLSX. Uploads limited to 5 MB, 20,000 rows, 80 columns. Attachment bytes are not stored | `PHASE_03_DATA_EXCHANGE.md`, `PHASE_05_COMPLETE_COMMUNICATIONS.md` |
| UI | Tailwind 4.3.3, Radix dialog, dropdown, select, tabs and label, lucide-react, TanStack Table 8. English LTR and Arabic RTL | `web/package.json`, `docs/PLU_DESIGN_SYSTEM.md` |
| Background work | `npm run worker` (`web/src/scripts/worker.ts`): one pass, leased jobs with fence token, `FOR UPDATE SKIP LOCKED` | `PHASE_07_FINANCE_OPERATIONS.md` |
| Live refresh | Server-sent events at `/api/events` polling `change_events` every 15 s. No `LISTEN` | `web/src/app/api/events/route.ts` |
| Tests | Vitest 3.2.7 (16 `*.test.ts` files under `web/src`), Playwright 1.65.2 (8 specs in `web/e2e`, config `web/playwright.config.ts`) | `web/package.json`; counted in this pass |
| Containers | `docker-compose.yml` services `db`, `migrate`, `web` (host port 3200). `web/Dockerfile` has `migrate` and `runner` targets | `docker-compose.yml` |
| Integrations | Order reference API (cookie auth), outbox rows, WhatsApp Cloud API webhook (uncommitted). No ERP, email, SMS, Instagram, Messenger or LLM code | `docs/integration/`, section 4 and 6 |
| Branding | "Powered by ScorTech" in the shell, login page and layout metadata. The stored default attribution in `web/src/server/db/schema.ts` is "Powered by Scortech". The spelling is configurable and undecided (`PHASE_00` "Decision") | `web/src/components/shell.tsx`, `web/src/app/login/page.tsx` |

### Domain objects (from phase records)

Platform: organizations, users, roles, permission grants, employees, teams, departments, auth sessions, brand settings, idempotency keys, jobs, change events, rate buckets, dashboard preferences.

CRM: customers, contacts, customer external refs, leads, lead counters, pipelines, stages, lead stage events, tasks, follow-ups, customer activities, document references, saved views.

Communication: channels, communication identities, conversations, messages, message attachments (metadata), conversation reads and events, tickets with categories, statuses and priorities, ticket events and links, internal notes, notifications.

Configuration: datasets, fields, field permissions, field values, formulas, formula versions, tests, calculation results and history, period locks, exchange profiles, jobs and rows.

Finance: sales invoices, calculation snapshots, finance exceptions, expected invoices, reconciliation cases, finance approvals, chocolate sales lines.

Sales operations: external order refs, operational evidence, operational handovers, sales targets, integration outbox (migration `0012_phase09.sql`).

Authoritative ERD and dictionary: `docs/DATABASE_ERD.md`, `docs/DATA_DICTIONARY.md`, `docs/integration/DATABASE_ERD.md`.

### Ownership boundary

`docs/CRM_ERP_OWNERSHIP_MATRIX.md`: PLU owns customer relationship, leads and follow-up, operational evidence and handover, sales target entry and the imported-invoice finance controls. The ERP owns official order execution, official invoice and payment, and product, price and stock. Payroll, commission and accounting period close are not assigned.

### Roles seeded

`owner`, `finance`, `sales`, `marketing`, `manager`, `support`, `employee`, plus `platform_administrator` (no tenant data) and `scortech_technical` (Studio, formula publish and calculation configuration, migration `0013_studio_access.sql`, no account assigned). Matrix: `docs/ROLE_PERMISSION_MATRIX.md`, `web/src/server/permissions.ts`.

## 2. Route map

Source: `web/src/app/(app)/**` and sibling folders, listed from the file tree in this pass. Navigation gates are from `web/src/app/(app)/layout.tsx`. Each page also performs its own server-side grant check. Those page-level checks are not individually listed here (Pending, section 8).

### 2.1 App routes under `web/src/app/(app)`

| Route | File | Nav workspace and grant in `layout.tsx` |
| --- | --- | --- |
| `/` | `(app)/page.tsx` | Dashboard, always |
| `/crm/customers` | `crm/customers/page.tsx` | Customers, `crm.customers:read` |
| `/crm/customers/new` | `crm/customers/new/page.tsx` | write grant |
| `/crm/customers/[id]` | `crm/customers/[id]/page.tsx` | customer profile |
| `/crm/customers/export` | `crm/customers/export/route.ts` | export grant |
| `/crm/contacts` | `crm/contacts/page.tsx` | Customers, `crm.contacts:read` |
| `/crm/contacts/export` | `crm/contacts/export/route.ts` | export grant |
| `/crm/leads` | `crm/leads/page.tsx` | Sales, `crm.leads:read` |
| `/crm/leads/new` | `crm/leads/new/page.tsx` | write grant |
| `/crm/leads/[id]` | `crm/leads/[id]/page.tsx` | lead profile |
| `/crm/leads/export` | `crm/leads/export/route.ts` | export grant |
| `/crm/pipeline` | `crm/pipeline/page.tsx` | Sales, `crm.pipeline:read` |
| `/crm/tasks` | `crm/tasks/page.tsx` | Sales, `crm.tasks:read` |
| `/crm/tasks/export` | `crm/tasks/export/route.ts` | export grant |
| `/crm/follow-ups` | `crm/follow-ups/page.tsx` | Sales, `crm.followups:read` |
| `/crm/follow-ups/export` | `crm/follow-ups/export/route.ts` | export grant |
| `/crm/inbox` | `crm/inbox/page.tsx` | Service, `crm.conversations:read` |
| `/crm/inbox/new` | `crm/inbox/new/page.tsx` | write grant |
| `/crm/inbox/[id]` | `crm/inbox/[id]/page.tsx` | conversation detail, includes WhatsApp reply form |
| `/crm/tickets` | `crm/tickets/page.tsx` | Service, `crm.tickets:read` |
| `/crm/tickets/new` | `crm/tickets/new/page.tsx` | write grant |
| `/crm/tickets/[id]` | `crm/tickets/[id]/page.tsx` | ticket detail |
| `/crm/tickets/export` | `crm/tickets/export/route.ts` | export grant |
| `/crm/channels` | `crm/channels/page.tsx` | Settings, `crm.channels:read` |
| `/crm/notifications` | `crm/notifications/page.tsx` | bell in top bar, `crm.notifications:read` |
| `/crm/search` | `crm/search/route.ts` | JSON search route |
| `/analytics` | `analytics/page.tsx` | Reports, `dashboard:read` |
| `/sales` | `sales/page.tsx` | Sales, `sales.operations:read` or `sales.orders:read` |
| `/sales/orders` | `sales/orders/page.tsx` | `sales.orders:read` |
| `/sales/evidence` | `sales/evidence/page.tsx` | `sales.evidence:read` |
| `/sales/handover` | `sales/handover/page.tsx` | `sales.evidence:read` |
| `/sales/targets` | `sales/targets/page.tsx` | `sales.targets:read` |
| `/finance` | `finance/page.tsx` | Finance, `finance.invoices:read` |
| `/finance/invoices` | `finance/invoices/page.tsx` plus `invoice-grid.tsx` | same |
| `/finance/invoices/export`, `/finance/invoices/excel` | `route.ts` files | `finance.invoices:export` |
| `/finance/exceptions` | `finance/exceptions/page.tsx` | same |
| `/finance/missing-invoices` | `finance/missing-invoices/page.tsx` | same |
| `/finance/reconciliation` | `finance/reconciliation/page.tsx` | same |
| `/finance/signoff` | `finance/signoff/page.tsx` | same |
| `/finance/chocolate` | `finance/chocolate/page.tsx` | same |
| `/finance/reports` | `finance/reports/page.tsx` | same, `finance.analytics:read` |
| `/exchange` | `exchange/page.tsx` | Finance, `import:commit` or `finance.invoices:export` |
| `/exchange/import`, `/exchange/export`, `/exchange/profiles`, `/exchange/history` | pages | same |
| `/exchange/export/file`, `/exchange/template`, `/exchange/jobs/[id]/errors` | `route.ts` files | same |
| `/studio/columns` | `studio/columns/page.tsx` | Studio, `studio:read` |
| `/studio/equations`, `/studio/equations/[key]` | pages | same |
| `/studio/coverage` | `studio/coverage/page.tsx` | same |
| `/admin/access` | `admin/access/page.tsx` | Employees, `organization.users:read` |
| `/admin/operations` | `admin/operations/page.tsx` | Settings, users, formula publish, import commit or reconciliation write |
| `/settings/organization` | `settings/organization/page.tsx` | Settings, `organization.settings:read` |

### 2.2 Routes outside the app group

| Route | File | Notes |
| --- | --- | --- |
| `/login` | `web/src/app/login/page.tsx` | Sign-in |
| `/denied` | `web/src/app/denied/page.tsx` | Closed-workspace page |
| `/account/password` | `web/src/app/account/password/page.tsx` | Forced when `mustChangePassword` |
| `GET /api/health` | `api/health/route.ts` | Status and database time |
| `GET /api/events` | `api/events/route.ts` | Change stream, session checked every 15 s |
| `POST /api/integration/v1/orders` | `api/integration/v1/orders/route.ts` | Cookie session. Idempotency-Key header |
| `GET /api/integration/v1/customers` | `api/integration/v1/customers/route.ts` | Customer reference match |
| `GET, POST /api/webhooks/whatsapp` | `api/webhooks/whatsapp/route.ts` | Untracked in git. Verifies `X-Hub-Signature-256` |

Server action modules: `web/src/app/{actions,admin-actions,comm-actions,crm-actions,exchange-actions,finance-actions,sales-actions}.ts`.

### 2.3 Inventory documents to reconcile

`docs/PAGE_INVENTORY.md` and `docs/PAGE_MAPPING.md` describe the early invoice-only design and say the page was not built. `docs/PLU_NAVIGATION_AND_ROLE_EXPERIENCE.md` is the current grouping. The audit must reconcile them (section 8).

## 3. Work-in-progress redesign notes

State on 2026-12-04: branch `main` of the `plu/` repository, last commit `d1e01e2` ("Complete Phase 09 sales operations and ERP integration readiness", 2026-12-04 18:19). `git status` lists 103 changed or untracked paths.

Uncommitted source changes (not verified as a whole):

| Area | Paths | Note |
| --- | --- | --- |
| Shell and navigation | `web/src/components/shell.tsx`, `web/src/app/(app)/layout.tsx`, `web/src/app/globals.css`, `web/src/app/layout.tsx`, `web/src/app/login/page.tsx` | Grouped rail with Dashboard, Customers, Sales, Service, Finance, Reports, Employees, Settings and Studio. Top bar has workspace search, notifications, language switch and account menu. Mobile drawer is a native `dialog` |
| New components | `web/src/components/activity-overview.tsx`, `form-drawer.tsx` (untracked) | Dashboard activity and short creation flows |
| Analytics | `web/src/server/analytics/crm-activity.ts` (untracked), `web/src/app/(app)/analytics/page.tsx`, `(app)/page.tsx` | Period activity on the dashboard |
| Technical role | `web/drizzle/0013_studio_access.sql` (untracked), `web/src/test/technical-session.ts`, `web/src/server/studio-access.test.ts`, `server/permissions.ts`, `server/access.ts`, `server/auth.ts`, studio pages | `scortech_technical` role. Business accounts are filtered from technical grants |
| Channel and WhatsApp | `web/src/server/crm/whatsapp.ts`, `web/src/app/api/webhooks/` (untracked), `server/crm/inbox.ts`, `app/comm-actions.ts`, inbox pages, `crm/channels/page.tsx` | Live Meta Cloud API receive and send. No test. Docs say not connected |
| Deployment | `docker-compose.yml` (WhatsApp env passthrough, default `WHATSAPP_ENABLED` true), `web/Dockerfile`, `web/next.config.ts`, `web/playwright.config.ts` | |
| Tests and audit tooling | `web/e2e/workspace.ts` (untracked), `web/scripts/ux-audit.mjs` (untracked), edits to six existing e2e specs, `web/e2e/global-setup.mjs` and seven Vitest files | |
| Docs | `docs/PLU_DESIGN_SYSTEM.md`, `docs/PLU_NAVIGATION_AND_ROLE_EXPERIENCE.md`, `docs/redesign-regression.txt` (untracked), 40 changed screenshots in `docs/screenshots/` | `docs/screenshots/redesign/before` and `after` hold the comparison |

Design tokens (`docs/PLU_DESIGN_SYSTEM.md`): Deep Emerald `#142C26`, Champagne Gold `#C6AC79`, Warm Ivory `#F4F1E9`, Charcoal `#202421`, Muted Sage `#A8B4A2`, Porcelain `#FFFFFF`. 70 px desktop rail, 250 px overlay, 38 px controls, 10 px radius. No external font requests.

Regression evidence in the tree: `docs/redesign-regression.txt` contains only a Vitest startup error: `ReferenceError: __dirname is not defined` at `web/vitest.config.ts:18`. The file was written at 18:33 on 2026-12-04, after the last commit. The cause has not been fixed in the config (it still calls `path.resolve(__dirname, "./src")`). The redesign is therefore not covered by a passing automated run.

Open redesign questions: whether the technical role should be provisioned, whether the grouped navigation should hide `/crm/notifications` from the rail by design (it does, `shell.tsx`), and whether dashboard cards should be personal layouts (`PHASE_06` "Still open").

## 4. Known risks

| ID | Risk | Evidence | Effect |
| --- | --- | --- | --- |
| R-1 | A git repository exists in the home directory (`C:\Users\Abdallah\.git`, branch `main`, no commits) and is unrelated to PLU | `git -C C:\Users\Abdallah status` reports "your current branch 'main' does not have any commits yet" and permission warnings on `Application Data/` and `Documents/`. `plu/` has its own repository, so `git rev-parse --show-toplevel` from `plu/` returns `.../flower/plu`. `flower/` itself has no `.git`. `PHASE_03_DATA_EXCHANGE.md`: "`plu/` is its own Git repository. The home directory is untouched." | Git commands run from `flower/` or `data/` resolve to the home repository. Tools that scan the home repository are slow and noisy. Never commit from the home repository |
| R-2 | `docs/IMPLEMENTATION_STATUS.md` is stale | Dated 2026-12-02 (file modified the same day). It names Phase 05 as the latest phase, says "Role-based executive reporting remains Phase 06" and "Payroll, month-end ... stay blocked", and omits Phases 06, 07 and 09 which are committed. It says no provider is connected | A reader would believe finance operations, sales operations and analytics do not exist |
| R-3 | Docs and code disagree on WhatsApp | `docs/integration/CRM_CURRENT_STATE.md`, `IMPLEMENTATION_STATUS.md` and `PHASE_05` say not connected. `web/src/server/crm/whatsapp.ts` sends and receives, `/crm/inbox/[id]` shows a reply form, and `docker-compose.yml` defaults `WHATSAPP_ENABLED` to true | A deployment with credentials would send real messages that no document or test covers |
| R-4 | Uncommitted work is large and unverified | 103 paths in `git status`. Vitest cannot start (section 3) | Last verified state is the Phase 07 run (80 tests, 16 Playwright). Phase 09 has no recorded run |
| R-5 | Latency targets are missed | `CONCURRENCY_AND_LOAD_TEST_REPORT.md`: 15-user p95 817.3 ms (Phase 07) and 756.3 ms (Phase 09) against a 500 ms target. 10-user p95 1,273.7 ms on the heavier Phase 09 mix. 30 and 50 users exceed 1 s | The account limit of 15 is an entitlement, not proven capacity |
| R-6 | A 30-minute soak did not complete | Same report: first two windows had 60 of 60 timeouts at 15 s, run stopped, no result file kept. Cause not identified | Stability under sustained load is unknown |
| R-7 | Client sources are not in the repository | `plu/.gitignore` excludes `audit-raw/`, `*.xlsx`, `.env*`. The Drive export lives only in `flower/data/` | Audit evidence cannot be rebuilt from the repository alone. `audit-raw/` scripts are the only reproduction path |
| R-8 | Secrets and defaults | `plu/.env` and `web/.env.local` exist (ignored by git). `docker-compose.yml` has the development DB password `plu-dev-password` and `AUTH_SECRET: dev-only-plu-auth-secret-change-me` in the committed file. `PHASE_04` notes dev passwords in seed and browser setup | Production must set `DATABASE_URL`, `APP_DATABASE_URL` and a real secret. `.env` contains provider keys for Groq, ERP, Instagram and Facebook that no code reads. Their values were not read in this pass |
| R-9 | Login rate limit is per process | `PRODUCTION_ENGINEERING_STANDARDS.md` | Not a control across instances |
| R-10 | Business decisions D10 to D20 and S1 to S7 are open | `OPEN_BUSINESS_DECISIONS.md`, `docs/integration/OPEN_DECISIONS.md` | Payroll, month-end, signoff formulas, chocolate G and H, KPI scores stay unpublished |
| R-11 | Missing client sources | No `07 Individual Monthly Results` folder. The `LIVE FINAL — 13 Oct 2026` folder in `data/` is an empty shell (0 files). No activation pack. External Google spreadsheet absent (`PLU_CLIENT_REQUIREMENTS_COVERAGE.md` section 3) | Coverage cannot reach 100 percent from the files at hand |
| R-12 | No production backup, no off-site copy, no file storage | `PHASE_06_ADMIN_ANALYTICS.md` | Attachments and disaster recovery are open |
| R-13 | Review database `plu` has no business rows, and real client files were never imported | `PHASE_04`, `PHASE_07` | No evidence of PLU running on real Petals & Leaves data |
| R-14 | Line endings | `git status` warns LF will be replaced by CRLF in about 20 modified files | Noisy diffs. No `.gitattributes` was checked |
| R-15 | Source-system names in column keys | `ososs_provisional_net_profit` and `ososs_customer_id` (`PHASE_00` P0-6) | Neutral rename is an approved later migration, not done |

## 5. Documentation set status

| Document | Last known state | Note |
| --- | --- | --- |
| `IMPLEMENTATION_STATUS.md` | Stale (2026-12-02) | R-2 |
| `TEST_RESULTS.md`, `DATABASE_TEST_RESULTS.md` | Dated 2026-12-02, early counts (Vitest 18, Playwright 6) | Superseded by phase records |
| `PAGE_INVENTORY.md`, `PAGE_MAPPING.md` | Early invoice-only design | Describe the first page as unbuilt |
| `PHASE_04_COMPLETE_CRM.md` to `PHASE_09_SALES_OPERATIONS.md` | Current phase records. Phase 09 has no test result | Use for status |
| `CRM_ERP_OWNERSHIP_MATRIX.md`, `docs/integration/*` | 2026-12-04 | Handover to the ERP developer |
| `PLU_DESIGN_SYSTEM.md`, `PLU_NAVIGATION_AND_ROLE_EXPERIENCE.md` | Untracked, describe the redesign | |

## 6. Verification status by area (to be expanded)

| Area | Last documented evidence | Re-verified in this pass |
| --- | --- | --- |
| Invoice equations and GP `5783.0920` | `PHASE_07_FINANCE_OPERATIONS.md`, `PHASE_09_SALES_OPERATIONS.md` | No |
| CRM relationships | `PHASE_04_COMPLETE_CRM.md`: Vitest 68, Playwright 11 | No |
| Communications | `PHASE_05`: Vitest 71, Playwright 13 | No |
| Admin and analytics | `PHASE_06`: Vitest 73, Playwright 14 | No |
| Finance operations | `PHASE_07`: Vitest 80, Playwright 16 | No |
| Sales operations | `PHASE_09`: none recorded. Plan in `docs/integration/INTEGRATION_TEST_PLAN.md` | No |
| WhatsApp | None | No |
| Redesign | `docs/redesign-regression.txt`: runner failure | No |
| HTTP load | `docs/phase07-http-load*.json`, `docs/phase09-http-load.json` | No |

## 7. Sections the full audit must add

Each heading is a scope marker. The content is Pending.

1. Requirement-to-code traceability matrix, one row per client column (extend `PLU_CLIENT_REQUIREMENTS_COVERAGE.md` and `WORKBOOK_COLUMN_MAPPING.md`).
2. Page-by-page review of every route in section 2: grant checks, empty state, error state, loading state, Arabic RTL, tablet and mobile widths, with screenshots.
3. Data model review: migrations `0000` to `0013`, indexes, constraints, row level security policies, and the neutral-name migration for R-15.
4. Security review: session handling, export formula-prefix protection, upload limits, webhook signature path, field-level redaction of finance columns, ScorTech technical role.
5. Performance review: reproduce the HTTP load at 1, 5, 10, 15, 30 and 50 users on the committed tree, and find the cause of the soak timeouts.
6. Test review: run Vitest and Playwright after fixing `vitest.config.ts`, record counts, and add Phase 09 and WhatsApp coverage.
7. Formula and finance review: re-run workbook parity with the later data, and close D10 to D20 with the client.
8. Integration review: ERP contract in `docs/integration/openapi.yaml` against the routes in section 2.2.
9. Documentation reconciliation: update or retire the stale files in section 5.
10. Release readiness: backups, secrets handling, environment configuration, deployment targets, monitoring.

## 8. Pending items in this skeleton

- Page-level grant checks for each route are not enumerated.
- Phase 09 test outcome is not recorded anywhere.
- `docs/PHASE_01_FOUNDATION.md`, `DATABASE_AUDIT.md`, `DATABASE_DESIGN.md`, `CONFIGURATION_ENGINE_DESIGN.md`, `CACHE_AND_WORKER_ARCHITECTURE.md` and `LOCAL_RESOURCE_SIZING.md` were not read for this skeleton.
- The home-directory repository was not inspected beyond status and log.
- No application process was started and no browser was opened.
