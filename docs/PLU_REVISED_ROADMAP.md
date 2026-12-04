# PLU revised roadmap

Date: 2026-12-04. Scope: premium SaaS upgrade cycle on the existing `plu/` redesign WIP. Published finance equations and the GP regression value **5783.0920** stay locked. Live WhatsApp/Groq activation and invented KPI equations stay out of this cycle.

## Implemented this cycle

| Area | What landed (code / docs in tree) |
| --- | --- |
| Requirements and CRM audit | `PLU_CLIENT_REQUIREMENTS_COVERAGE.md`, `PLU_STANDARD_CRM_CAPABILITY_MATRIX.md`, skeleton expansion of `PLU_COMPLETE_PRODUCT_AUDIT.md` |
| Design system and shell | Premium tokens / motion notes (`PLU_PREMIUM_SAAS_DESIGN_SYSTEM.md`, `PLU_DESIGN_SYSTEM.md`), grouped workspaces rail and top bar (`PLU_NAVIGATION_AND_ROLE_EXPERIENCE.md`) |
| Pages retained | Existing App Router destinations kept; regrouped under Dashboard, Customers, Sales, Service, Finance, Reports, Employees, Settings, Studio — not rebuilt as new product surfaces |
| Conversation ownership | Model, claim/transfer/release/takeover, `assignment_version`, reply rules documented in `PLU_CONVERSATION_OWNERSHIP.md`; migration `0014_conversation_ownership.sql`; unit coverage in `ownership.test.ts` (semantics / fake AI only) |
| AI / human takeover | Provider-independent handling modes; **fake** adapter only (`getAiAdapter("groq")` → `fake`); `PLU_AI_HUMAN_TAKEOVER_ARCHITECTURE.md`; `ai-handling.test.ts` |
| Owner vs ScorTech Studio | Migration `0013_studio_access.sql` registers `scortech_technical` with Studio / formula publish / calculation configure; Owner has no Studio grants (`permissions.ts`, `access.ts`, `studio-access.test.ts`); `PLU_OWNER_AND_SCORTECH_PERMISSIONS.md` |
| Equations inventory | Three published equations only; unpublished KPI / chocolate / payroll gaps listed in `PLU_EQUATION_INVENTORY.md` — no invented formulas |
| Dashboard metrics | Registry and rules in `PLU_DASHBOARD_METRIC_REGISTRY.md`, employee performance counts in `PLU_EMPLOYEE_PERFORMANCE_REGISTRY.md` |
| Duplication / CRM vs ERP | `PLU_DUPLICATION_AUDIT.md`, `CRM_ERP_OWNERSHIP_MATRIX.md` |
| Test data provenance | `PLU_TEST_DATA_PROVENANCE.md` — acceptance uses deterministic fakes |
| Vitest config | ESM-safe root resolution in `web/vitest.config.ts` (replaces broken `__dirname` path that `redesign-regression.txt` recorded) |
| Unit tests | Unit suite without Postgres: **9 files, 36 tests passed** this cycle |
| Redesign screenshots | `docs/screenshots/redesign/before|after/` plus `after/observations.json` |
| Acceptance pack | This file, `PLU_ACCEPTANCE_REPORT.md`, `PLU_PERFORMANCE_ACCEPTANCE.md`, `PLU_BROWSER_CONSOLE_AND_RUNTIME.md` |

## Pending (explicitly not done or blocked)

| Item | Why pending |
| --- | --- |
| Live WhatsApp Cloud API acceptance | Adapter/webhook code exists; not treated as activated for this cycle; no WhatsApp automated tests; docs historically disagreed with code |
| Live Groq (or any live LLM) | Disabled by design; fake adapter asserted in tests |
| KPI / target-achievement / chocolate / signoff equations | Unpublished; blocked on client-approved expressions (`OPEN_BUSINESS_DECISIONS`, equation inventory) |
| Marketing workbook depth, manager controls depth | Partial CRM; workbook-specific fields and manager packs not fully configured |
| Payroll / commission | No grant and no PLU ownership assignment |
| Integration Vitest | Requires local Postgres; **BLOCKED** without Docker Desktop / port 5433 |
| Playwright e2e | Not re-run this cycle without DB + app |
| HTTP load re-measurement | **BLOCKED** — see `PLU_PERFORMANCE_ACCEPTANCE.md`. Prior 15-user p95 still above 500 ms |
| 30-minute soak | Prior attempt incomplete; re-run when Docker available |
| Provisioned `scortech_technical` account | Migration inserts role/grants only; no account assigned |
| Production backups, file storage, off-site DR | Still open from Phase 06 notes |

## Suggested next order when unblocked

1. Start Docker Desktop and Postgres; run full Vitest (unit + integration) and Playwright.
2. Re-run HTTP load + mutation sample; complete soak if stable (`PLU_PERFORMANCE_ACCEPTANCE.md`).
3. Close open business decisions for unpublished equations before publishing any KPI math.
4. Decide WhatsApp / Groq activation with credentials, ownership checks on every send path, and dedicated tests — only after fake-adapter acceptance holds.
5. Marketing / manager workbook gaps and payroll ownership decision with the client and ERP partner.
