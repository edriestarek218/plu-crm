# 01 — Product Structure

Planning document. Date: 2026-12-08. Scope: the existing PLU CRM in `plu/web` (Next.js App Router, Drizzle, PostgreSQL with RLS) as it stands in the working tree, mapped against the eight client-business-analysis documents (`docs/client-business-analysis/01–08`). Nothing in application code, migrations, seeds or data was changed while preparing this blueprint. Screenshots in `screenshots/` were captured on 2026-12-08 from the local dev server (seeded demo organisation "PLU Development", viewport 1440×900, Playwright, read-only navigation).

Requirement IDs (A1–H7, I1–I6) refer to `client-business-analysis/06_REQUIREMENTS_TRACEABILITY_MATRIX.md`; Q-nn / B-nn to `07_UNRESOLVED_BUSINESS_QUESTIONS.md`; DQ-nn to `02_WORKBOOK_AND_DOCUMENT_ANALYSIS.md` §11.4; WF-nn to `05_APPLICATION_STRUCTURE.md`.

## 1. Change classification used throughout the blueprint

Every proposed change in documents 02–08 carries exactly one tag:

| Tag | Meaning |
| --- | --- |
| **PRESERVE** | Works today and must survive the redesign unchanged in behaviour (UI may be restyled). |
| **IMPROVE** | Exists but is incomplete, inconsistent or hard to use; behaviour is extended or corrected. |
| **MISSING** | A verified client requirement with no implementation; to build. |
| **OPTIONAL** | Reasonable future improvement; not required by the client files. |
| **APPROVAL** | Cannot be finalised until the owner answers the linked Q-nn / D-nn. |
| **OUT OF SCOPE** | ERP, autonomous WhatsApp handling, inventory/accounting, archive workbooks (I1–I6 where applicable). |

## 2. Product in one picture

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ PLU CRM  (one tenant per organisation; RLS on every business table)          │
├───────────────┬───────────────┬────────────────┬──────────────┬──────────────┤
│ Customers &   │ Sales         │ Service        │ Operations   │ Finance      │
│ Contacts      │ Leads/Pipeline│ Inbox/Tickets  │ Evidence     │ Invoices     │
│               │ Follow-ups    │ Channels       │ Incidents    │ Exceptions   │
│               │ Tasks/My Work │ Notifications  │ Date changes │ Reconcil.    │
│               │ Orders/Targets│                │ Handover     │ Signoff      │
├───────────────┴───────────────┴────────────────┴──────────────┴──────────────┤
│ People & performance: Employees/Access · Scorecards · KPI policies · Targets │
│ Owner: Overview · Month-end · Payroll        Employee: /me personal views    │
├──────────────────────────────────────────────────────────────────────────────┤
│ Platform: Data Exchange (import/export/profiles/history) · Background jobs   │
│ Protected (ScorTech): Equation Studio · Column manager · Formula coverage    │
└──────────────────────────────────────────────────────────────────────────────┘
```

## 3. Module inventory — what exists today

Routes are under `web/src/app/(app)/`. "Service" is the `web/src/server/…` module that owns the data access. "Grant" is the `resource:action` pair checked by `hasGrant` (`server/permissions.ts`, `server/access.ts`). Status of each page is detailed in `02_PAGE_BY_PAGE_SPECIFICATION.md`.

### 3.1 Shell and shared

| Item | Location | State |
| --- | --- | --- |
| App shell (rail, top bar, breadcrumb, workspace search, profile dialog, RTL toggle, pin) | `components/shell.tsx`, `app/(app)/layout.tsx`, `globals.css` | Exists. Navigation is a flat list of links grouped by `workspace` string, built imperatively in `layout.tsx` with 30+ `hasGrant` branches. |
| Design tokens | `globals.css` `:root` + Tailwind `@theme` | Two token sets coexist (`--color-*` Tailwind theme and `--sage/--line/--quiet/--canvas/--emerald` CSS vars). Documented in `PLU_DESIGN_SYSTEM.md` and `PLU_PREMIUM_SAAS_DESIGN_SYSTEM.md`. |
| Data table | `components/data-table.tsx` (TanStack Table v8) | Exists with sorting, per-column text/select filter, global search, column visibility, pinning, resizing, saved personal views (`server/table-views.ts` → `saved_views`), CSV export of filtered rows, detail drawer. Used on only 4 pages: `/crm/leads`, `/crm/customers`, `/performance`, `/owner/month-end`. |
| Other tables | `finance/invoices/invoice-grid.tsx`, `owner/payroll/payroll-board.tsx`, `team-table.tsx`, plain `<table>` on tickets, contacts, tasks, follow-ups, orders, evidence, handover, targets, incidents, date changes, exceptions, reconciliation, access | Each has its own filter form, pagination and export links. |
| Charts | `components/charts.tsx` | Bar/line/donut used on `/owner`, `/finance/reports`, `/analytics`, `/`. |
| Forms | server actions in `app/*-actions.ts` (`actions`, `admin-actions`, `comm-actions`, `crm-actions`, `exchange-actions`, `finance-actions`, `owner-actions`, `performance-actions`, `sales-actions`, `table-actions`), `form-drawer.tsx`, `submit-button.tsx`, `idempotency-field.tsx`, `dirty-watcher.tsx` | Progressive-enhancement forms; most pages are server components. |
| Live refresh | `components/live-refresh.tsx` + `/api/events` (SSE) | Exists; refreshes router on change events. |

### 3.2 Business modules

| Module | Routes today | Service | Main tables | Grants |
| --- | --- | --- | --- | --- |
| Dashboard | `/` | `analytics/*`, `owner/overview.ts` | derived | `dashboard:read` |
| Employee workspace | `/me`, `/me/performance`, `/me/commission`, `/me/closed-deals`, `/me/monthly-results` | `crm/employee-workspace.ts`, `compensation/preview.ts` | leads, follow_ups, tasks, sales_targets, sales_invoices | session employee id |
| My Work | `/crm/my-work` | `crm/work.ts myWork` | tasks, follow_ups | `crm.tasks:read`, `crm.followups:read` |
| Customers & contacts | `/crm/customers`, `/new`, `/[id]`, `/crm/contacts` | `crm/customers.ts` | customers, contacts, customer_activities, customer_external_refs, field_values | `crm.customers:*`, `crm.contacts:*` |
| Leads & pipeline | `/crm/leads`, `/new`, `/[id]`, `/crm/pipeline` | `crm/leads.ts`, `crm/views.ts` | leads, pipelines, pipeline_stages, lead_stage_events, lead_counters | `crm.leads:read/write/assign/department/tenant/export`, `crm.pipeline:read` |
| Tasks & follow-ups | `/crm/tasks`, `/crm/follow-ups` | `crm/work.ts` | tasks, follow_ups | `crm.tasks:*`, `crm.followups:*` |
| Inbox (WhatsApp) | `/crm/inbox`, `/crm/inbox/new`, `/crm/inbox/[id]` | `crm/inbox.ts`, `crm/whatsapp.ts`, `crm/identity.ts`, `crm/ai-handling.ts`, `api/webhooks/whatsapp` | channels, conversations, messages, message_attachments, conversation_events/reads, communication_identities, ai_dispatch_jobs, notifications | `crm.conversations:read/write/assign/tenant`, `crm.messages:write` |
| Tickets | `/crm/tickets`, `/new`, `/[id]` | `crm/tickets.ts`, `crm/whatsapp-tickets.ts` | tickets, ticket_* | `crm.tickets:*` |
| Channels, notifications | `/crm/channels`, `/crm/notifications` | `crm/inbox.ts` | channels, notifications | `crm.channels:read`, `crm.notifications:read` |
| Sales operations | `/sales`, `/sales/orders`, `/sales/evidence`, `/sales/handover`, `/sales/targets` | `sales/operations.ts`, `sales/exchange.ts` | external_order_refs, operational_evidence, operational_handovers, sales_targets | `sales.operations`, `sales.orders`, `sales.evidence`, `sales.targets:read/write/approve` |
| Operations control | `/operations`, `/operations/incidents`, `/operations/date-changes` | `operations/control.ts` | operational_incidents, event_date_changes | `operations.workspace`, `operations.incidents:read/write/verify`, `operations.date_changes:read/write/approve` |
| Performance | `/performance`, `/performance/[employeeId]`, `/performance/kpis`, `/performance/kpis/[id]` | `performance/{scoring,metrics,kpis,draft-sets}.ts` | kpi_sets, kpi_items, kpi_events, kpi_snapshots | `performance.scorecards:read/department/tenant`, `performance.kpis:*` |
| Finance | `/finance`, `/finance/invoices`, `/[id]`, `/exceptions`, `/missing-invoices`, `/reconciliation`, `/signoff`, `/chocolate`, `/reports` | `server/invoices.ts`, `finance/controls.ts`, `finance/exchange.ts`, `formula/*` | sales_invoices, current_calculations, finance_exceptions(+events), finance_approvals, expected_invoices, reconciliation_cases, chocolate_sales_lines | `finance.invoices:read/write/export`, `finance.review`, `finance.approval`, `finance.exceptions`, `finance.reconciliation`, `finance.costs`, `finance.gross_profit`, `finance.analytics` |
| Owner | `/owner`, `/owner/month-end`, `/owner/payroll` | `owner/overview.ts`, `payroll/{engine,service}.ts` | owner_payroll_rows, owner_month_end_rows | `owner.month_end:read`, `owner.payroll:read/write` |
| Data Exchange | `/exchange`, `/import`, `/export`, `/profiles`, `/history`, `/exchange/export/file`, `/exchange/template` | `exchange/{service,parse,contracts}.ts`, `server/import-workbook.ts` | exchange_profiles(+fields/events/jobs/job_rows), import_batches(+rows), import_quarantine_rows | `import:commit`, `finance.invoices:export` |
| Employees & access | `/admin/access`, `/admin/supervision`, `/admin/operations`, `/settings/organization` | `admin/directory.ts`, `jobs/*`, `server/tenant.ts` | users, roles, user_roles, permission_grants, employees, teams, departments, auth_sessions, audit_events, jobs | `organization.users:read/write`, `organization.settings:*` |
| Protected studio | `/studio/columns`, `/studio/equations`, `/studio/equations/[key]`, `/studio/coverage` | `server/formula-admin.ts`, `server/columns.ts`, `formula/*` | formulas(+versions, dependencies, test_cases, test_results), fields, page_configs, calculation_period_locks | `studio:read/write`, `formula:publish`, `finance.calculations` (TECHNICAL_ROLE only) |
| Integration API | `/api/integration/v1/customers`, `/api/integration/v1/orders`, `/api/webhooks/whatsapp`, `/api/health`, `/api/events` | `integration/{contracts,legacy-ososs}.ts`, `crm/whatsapp.ts` | integration_outbox, idempotency_keys | API key / signature |

## 4. Target product structure (final)

The target keeps every module above and reorganises navigation into eight role-aware groups. No module is removed. New top-level entries are only those with a verified client requirement.

```
Home                     → role landing (ROLE_LANDING) rendered as a dashboard
Work                     → My Work · My Workspace (/me) · Notifications
Customers                → Customers · Contacts
Sales                    → Leads · Pipeline · Follow-ups · Tasks · Orders · Targets · Evidence · Handover
Service                  → Inbox · Tickets
Operations               → Operations control · Incidents · Date changes · Production evidence (D12, MISSING)
Marketing                → Attribution queue (G1/G2, MISSING) · Campaigns (G3, MISSING) · Deliverables (G5, MISSING)
Partner Control          → Partner orders (C11, MISSING) · Growth opportunities (C12, MISSING)
Finance                  → Finance home · Invoices · Exceptions · Missing invoices · Reconciliation · Signoff · Chocolate · Reports
People & performance     → Employees & access · Supervision · Scorecards · KPI policies · Targets (shared with Sales)
Owner                    → Overview · Month-end · Payroll · Closed months (F3, MISSING)
Reports                  → Analytics · Finance reports · Commission reconciliation (E14, MISSING)
Settings                 → Organization · Channels · Data exchange · Background jobs
Studio (ScorTech only)   → Columns · Equations · Coverage
```

Rules:
- A group appears only when the session holds at least one grant inside it (same mechanism as today, moved into a declarative `NAV_GROUPS` table — see `03_DESIGN_SYSTEM.md` §4).
- Multi-role employees (H2: Aya = Events manager + seller; Malak = seller + partner coordination; Amr = finance + accounting) see the union of their groups; a **workspace switcher** in the top bar filters the rail to one group set at a time without changing permissions (03 §4.3).
- No page is created per named employee. Personal views (`/me/*`) are the same pages for every employee, filtered server-side by the session's employee id (`04_ROLE_AND_PERMISSION_MATRIX.md` §5; PLU_EMPLOYEE_PERSONAL_WORKSPACES.md).

## 5. Module-by-module gap summary

Totals below reuse the 85 requirement rows from `06`. "Pages" counts routes in §3.

| Module | Pages today | Fully verified | Partial / unverified | Missing | Approval | Main blueprint action |
| --- | --- | --- | --- | --- | --- | --- |
| Shell & design system | 1 shell | — | — | — | — | Rebuild as declarative groups, shared page header, breadcrumb, notification centre, workspace switcher (IMPROVE). |
| Tables / import / export | 1 shared table, 7 bespoke | — | — | — | — | Single `DataTable` + `ExportMenu` + `ImportWizard` adopted on all list pages (IMPROVE). |
| Customers & contacts | 4 | — | B4 | A13 | Q-22 | Duplicate detection, phone normalisation surfaced, merged timeline (IMPROVE). |
| Leads & pipeline | 4 | — | A1, A3, A4, A6, A7, A9, A10, A11, A14, B1, B2, B5 | A2, A5, A8, A13, B3 | Q-03, Q-15 | Department field sets, prefixed ids, derived status, round-robin, manager queue. |
| Inbox / WhatsApp / AI | 3 | — | I1 (out of current client files; readiness docs) | extraction review panel | — | Extraction-only pipeline + three-panel review inbox (`05_WHATSAPP_AI_EXTRACTION.md`). |
| Tickets | 3 | — | — | — | — | Align with extraction snapshot; adopt shared table (IMPROVE). |
| Sales operations | 5 | — | C8, C9, D11 | D6–D8 | Q-05 | Record-state machine, closure fields, task roster (D6–D8 need approval on scope). |
| Operations | 3 | D1, D2 | D3, D4, D5 | D9, D10, D12, D13 | Q-11 | Exception log entity, monthly confirmation, production evidence (Arabic UI). |
| Marketing | 0 | — | G1 | G2–G9 | Q-19 | New module (attribution queue first). |
| Partner Control | 0 | — | — | C11, C12 | Q-23 | New module (small). |
| Finance | 9 | C1, C2, C3 | C4, C5, C6, C7 | — | C10/Q-16, Q-17 | Period assignment, exception priority/action text, implicit approval (needs Q-17). |
| Targets, KPIs, performance | 4 | — | E1, E6, E7, E8, E10, E11, E12 | E2, E5, E9, E13, E15, E16 | E3/Q-01, E8, Q-06, Q-07 | Live `Payout Rules`/KPI matrices vs draft (approval). |
| Commissions | 1 (`/me/commission`, preview only) | — | E3 draft | E4, E14 | Q-01, Q-10 | Stays preview-only until Q-01 and C10 are answered. |
| Owner | 3 | F1, F6 | F2, F5, F7, F8 | F3, F4 | Q-21 | Closed-months lock, correction log. |
| Employees, roles, permissions | 4 | H1, H3 | H2, H5 | H4, H6, H7 | Q-02, Q-04, Q-08, Q-09 | Field groups for sensitive data; department-scoped approval grants; new role templates. |
| Reports & analytics | 3 | — | — | E14, G7 | — | Metric registry with definitions (`06_ROLE_WORKSPACES.md` §10). |
| Data Exchange | 5 | C1 | — | — | — | Wizard UI; unified export menu; keep profiles vendor-independent (IMPROVE). |
| Studio | 3 | H3 | — | — | — | PRESERVE; restyle only. |

## 6. Cross-cutting principles for the finalisation

1. **Shared records, permission-based views.** One `leads` table, one `customers` table, one `tickets` table. Private seller files (W17–W19, W05–W08) become `leadScope()` "own" filters, never separate tables (04 §5, H4).
2. **Extracted is not confirmed.** Everything the AI or rules extract lives in extraction snapshots (`ticket_extraction_jobs`, proposed new `extraction_snapshots`) until an authorised employee confirms it (05 §3).
3. **No invented numbers.** Dashboards show "—" or "pending approval" when a metric depends on an open decision (C10, Q-01, Q-07) — the current `/me/commission` "policyState: draft" behaviour is the model.
4. **Protected technical surface stays separate.** `studio`, `formula`, `finance.calculations` remain TECHNICAL_ROLE-only (H3). Business permissions delegated through `/admin/access` can never include them (`admin/directory.ts updateRoleGrants` already blocks escalation — PRESERVE).
5. **Backend enforcement first.** Every UI control maps to a grant check in a server action or service; the blueprint lists the grant next to each control.
6. **Bilingual.** Arabic labels exist for navigation only (`shell.tsx arabic` map). The finalisation moves labels to a message catalogue so pages, tables and forms can render RTL (03 §7).

## 7. What is explicitly out of scope for this blueprint

- ERP functions: inventory, purchasing, waste costing, accounting ledgers (I3).
- Autonomous WhatsApp replies, AI copilot drafting of customer-facing text, `ai_handling` mode activation (05 §2 — the mode remains in schema but is disabled at the backend).
- Rebuilding the Rust backend crates in `plu/backend` (not referenced by the web app's runtime paths inspected here).
- Any change to data, seeds, migrations or environment flags.

## 8. Document map

| File | Covers request sections |
| --- | --- |
| `01_PRODUCT_STRUCTURE.md` | §1 overview, §2 topic list, classification scheme |
| `02_PAGE_BY_PAGE_SPECIFICATION.md` | §1 full page inspection, §9 role-based page specs (per page) |
| `03_DESIGN_SYSTEM.md` | §3 shell, design tokens, components, RTL |
| `04_TABLES_FILTERS_IMPORT_EXPORT.md` | §4 data tables, §5 export/import |
| `05_WHATSAPP_AI_EXTRACTION.md` | §6 agent boundaries, §7 pipeline, §8 inbox |
| `06_ROLE_WORKSPACES.md` | §9 role workspaces, §10 dashboards |
| `07_IMPLEMENTATION_SEQUENCE.md` | §2 topic-by-topic plan (23 topics), milestone 1 definition |
| `08_ACCEPTANCE_CHECKLIST.md` | acceptance criteria per topic and per page, E2E verification |
| `screenshots/` | 88 current-state captures (`capture-report.json` lists role, route, HTTP status, h1) |
