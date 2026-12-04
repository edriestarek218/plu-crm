# PLU upgrade acceptance report

Date: 2026-12-04. Product: PLU (Petals & Leaves first tenant). Cycle: premium SaaS upgrade on the existing redesign WIP. This consolidates evidence already in the repo. It does not invent pass marks for work that was not re-run.

Companion docs: `PLU_REVISED_ROADMAP.md`, `PLU_PERFORMANCE_ACCEPTANCE.md`, `PLU_BROWSER_CONSOLE_AND_RUNTIME.md`, `PLU_COMPLETE_PRODUCT_AUDIT.md`.

## 1. Verdict

| Gate | Status |
| --- | --- |
| Pages retained / relocated into workspaces | Done (routes preserved; nav regrouped) |
| Published equations unchanged (DUP / GP / STATUS, GP **5783.0920**) | Preserved by policy and inventory |
| Studio ScorTech-only (`scortech_technical`, migration `0013`) | Implemented in code; matrix updated |
| Conversation ownership + AI handling (fake adapters) | Implemented; unit tests exist; DB-backed races not re-proved this cycle |
| Unit Vitest | **Passed** (9 files, 36 tests) |
| Integration Vitest | **BLOCKED** (no local Postgres) |
| Playwright | **Not re-run** (requires app + DB) |
| Performance re-measurement | **BLOCKED** (Docker Desktop / Postgres unavailable) |
| Live WhatsApp / Groq | **Out of scope** for this cycle (fake / gated) |

Overall: documentation and unit-level acceptance for the upgrade packaging are complete. Full product acceptance remains pending DB-backed tests and performance re-run.

## 2. Pages retained and relocated

Routes under `web/src/app/(app)` were **kept**, not replaced. Navigation groups them (`PLU_NAVIGATION_AND_ROLE_EXPERIENCE.md`):

| Workspace | Destinations (existing routes) |
| --- | --- |
| Dashboard | `/` |
| Customers | `/crm/customers`, `/crm/contacts` |
| Sales | `/crm/leads`, `/crm/pipeline`, `/crm/tasks`, `/crm/follow-ups`, `/sales`, `/sales/orders`, `/sales/evidence`, `/sales/handover`, `/sales/targets` |
| Service | `/crm/inbox`, `/crm/tickets` |
| Finance | `/finance/*`, `/exchange/*` |
| Reports | `/analytics` |
| Employees | `/admin/access` |
| Settings | `/settings/organization`, `/crm/channels`, `/admin/operations` |
| Studio | `/studio/columns`, `/studio/equations`, `/studio/coverage` |

Notifications stay reachable from the top bar (`/crm/notifications`); the rail may omit a dedicated Notifications item by design. Full route map: `PLU_COMPLETE_PRODUCT_AUDIT.md` §2.

## 3. CRM capability summary

Standard CRM capability classification (implemented / partial / missing / ERP-owned) lives in:

**`docs/PLU_STANDARD_CRM_CAPABILITY_MATRIX.md`**

Do not duplicate that matrix here. Last fully documented automated CRM/finance checkpoints remain the Phase 04–07 phase records; Phase 09 still has no recorded full suite result in its phase doc.

## 4. Client requirements

Workbook and manual coverage, classification (original / standard CRM / ScorTech / ERP / pending), and gaps:

**`docs/PLU_CLIENT_REQUIREMENTS_COVERAGE.md`**

Missing client folders and empty Drive shells remain blockers for 100% source coverage (see that file §2–3 and audit R-11).

## 5. Equations

Inventory: **`docs/PLU_EQUATION_INVENTORY.md`**.

| Published | Key | Note |
| --- | --- | --- |
| Duplicate count | EQ-FIN-DUP-001 | |
| Gross profit | EQ-FIN-GP-001 | Regression **5783.0920** |
| Exception status | EQ-FIN-STATUS-001 | |

Unpublished / blocked: chocolate line math, target achievement, KPI score weights, signoff day-25, payroll, revenue dashboard totals — no invented equations this cycle.

## 6. Duplication

Concept and screen overlaps (leads vs pipeline, won/lost definitions, invoice status vs exception rows, etc.):

**`docs/PLU_DUPLICATION_AUDIT.md`**

## 7. CRM vs ERP

Ownership and conflict rules:

**`docs/CRM_ERP_OWNERSHIP_MATRIX.md`**

PLU owns relationship, leads/follow-up, operational evidence/handover, target entry, imported-invoice finance controls. ERP owns official order execution, invoice/payment, catalog/stock. Payroll and period close remain unassigned.

## 8. Permissions

| Topic | Source of truth |
| --- | --- |
| Seeded business grants | `docs/ROLE_PERMISSION_MATRIX.md`, `web/src/server/permissions.ts` |
| Owner vs ScorTech Studio | `docs/PLU_OWNER_AND_SCORTECH_PERMISSIONS.md`, migration `web/drizzle/0013_studio_access.sql` |

Studio (`studio:*`), `formula:publish`, and `finance.calculations:configure` are **ScorTech-only** via `scortech_technical`. Owner no longer holds those grants in code. Custom roles cannot escalate into technical resources. Payroll remains ungated to every role including Owner.

## 9. Conversation ownership tests

| Evidence | Status |
| --- | --- |
| Spec/docs | `PLU_CONVERSATION_OWNERSHIP.md` |
| Unit: `web/src/server/crm/ownership.test.ts` | Present — fake AI adapter lock + ownership version / assignment semantics (no DB) |
| Integration: claim races, stale version, reply denial | Documented against `phase05.integration.test.ts` historically; **not re-run** this cycle without Postgres |
| Known gaps (WhatsApp send ownership, etc.) | Listed in the ownership doc § Known gaps |

## 10. AI takeover tests

| Evidence | Status |
| --- | --- |
| Spec/docs | `PLU_AI_HUMAN_TAKEOVER_ARCHITECTURE.md` |
| Unit: `web/src/server/crm/ai-handling.test.ts` | Present — `getAiAdapter("groq")` returns `fake`; deterministic suggestion body |
| Live Groq | Not connected |
| Dispatch / takeover under load | No worker auto-queue; deeper paths need DB — **not re-run** |

## 11. Dashboard metrics

Rules and card IDs: **`docs/PLU_DASHBOARD_METRIC_REGISTRY.md`**. Team/supervision counts: **`docs/PLU_EMPLOYEE_PERFORMANCE_REGISTRY.md`**. Counts only; no estimated revenue; n/a when previous period is zero.

## 12. Performance

See **`docs/PLU_PERFORMANCE_ACCEPTANCE.md`**.

Prior baselines only (Phase 07): 10 users p95 **338.1 ms**, 15 users p95 **817.3 ms**. Phase 09 15-user p95 **756.3 ms**. Targets remain read p95 ≤ 500 ms @15 and mutation ≤ 1 s. Re-measurement **BLOCKED** pending local Postgres.

## 13. Screenshots

| Location | Contents |
| --- | --- |
| `docs/screenshots/redesign/before/` | Pre-redesign login, dashboard |
| `docs/screenshots/redesign/after/` | Post-redesign routes (login, dashboard, CRM, sales, finance, exchange, analytics, admin, settings) plus mobile/tablet dashboard |
| `docs/screenshots/redesign/after/observations.json` | Route, HTTP status, heading, width, `domReadyMs`, request count from a capture pass |
| `docs/screenshots/` (phase*) | Older phase evidence (inbox, pipeline, finance, studio, etc.) |

`observations.json` recorded `/admin/access` as HTTP **500** in that capture; treat as a runtime observation to re-check when the app + DB are up (`PLU_BROWSER_CONSOLE_AND_RUNTIME.md`).

## 14. Automated tests this cycle

| Suite | Result |
| --- | --- |
| Vitest **unit** (lib, analytics, formula engine/check, studio-access, ai-handling, ownership — no Postgres) | **9 files, 36 passed** |
| Vitest **integration** (`*.integration.test.ts`, Phase 04/05/07/09, exchange, columns, foundation, CRM, upgrade) | **BLOCKED** without Postgres on `localhost:5433` |
| Playwright (`web/e2e/*.spec.ts`) | **Not re-run** without DB + running app |
| Historical last complete documented run | Phase 07: Vitest 14 files / 80 tests, Playwright 16 (`PHASE_07_FINANCE_OPERATIONS.md`) |

`docs/redesign-regression.txt` still contains an older Vitest `__dirname` startup failure; current `web/vitest.config.ts` uses `fileURLToPath(import.meta.url)` and unit tests run.

## 15. Remaining blockers

1. Docker Desktop / local PostgreSQL for integration, e2e, load, soak.
2. Performance target miss on last measured 15-user read p95 (historical).
3. Incomplete 30-minute soak (historical).
4. Live channel activation (WhatsApp) and live AI (Groq) deliberately deferred.
5. Unpublished client KPI / marketing / manager / payroll scope.
6. Unprovisioned ScorTech technical identity; open business decisions D10+.
7. Stale docs elsewhere (`IMPLEMENTATION_STATUS.md`, early `PAGE_*`) — reconcile per audit §5–9.
8. `/admin/access` 500 in redesign observations — verify with live stack.

## 16. Roadmap

Implemented vs pending: **`docs/PLU_REVISED_ROADMAP.md`**.
