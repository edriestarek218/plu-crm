# PLU standard CRM capability matrix

Date: 2026-12-04. Scope: `plu/web/src` and the phase records in `plu/docs`.

This file classifies ordinary CRM capabilities against what the code and the phase records show. It does not describe client workbook requirements. Those are in `PLU_CLIENT_REQUIREMENTS_COVERAGE.md`. Where a capability also traces to a workbook, the row says so.

## 1. Classification and evidence rules

| Class | Meaning here |
| --- | --- |
| Implemented and verified | Code exists under `web/src` and a phase record documents a passing automated or browser check for it |
| Partially implemented | Code exists for part of the capability. The gap is named |
| Missing and required | Absent from `web/src`, and a source (workbook, manual, or an approved phase scope) needs it |
| Missing but optional | Absent. No source requires it |
| ERP-owned | `plu/docs/CRM_ERP_OWNERSHIP_MATRIX.md` assigns it to the ERP |
| Unnecessary for current scope | Absent on purpose. A phase record states why |
| Requires client confirmation | Scope cannot be decided from the files read |

Verification baseline. The latest complete documented runs are: Phase 04 Vitest 11 files, 68 tests, and Playwright 11 tests (`PHASE_04_COMPLETE_CRM.md`); Phase 05 Vitest 71 tests and Playwright 13 (`PHASE_05_COMPLETE_COMMUNICATIONS.md`); Phase 06 Vitest 73 and Playwright 14 (`PHASE_06_ADMIN_ANALYTICS.md`); Phase 07 Vitest 14 files, 80 tests, and Playwright 16 (`PHASE_07_FINANCE_OPERATIONS.md`). `PHASE_09_SALES_OPERATIONS.md` records no test result. A static count in this pass finds 16 `*.test.ts` files with 89 `it(` or `test(` lines under `web/src`, and 8 Playwright specs in `web/e2e`. None were run in this pass.

Caveat. The working tree has uncommitted redesign changes (about 100 changed or new paths, including `web/src/components/shell.tsx`, the app layout, the dashboard and several pages). `plu/docs/redesign-regression.txt` records a Vitest startup failure (`__dirname is not defined` in `web/vitest.config.ts`). So "verified" means verified at the last documented checkpoint, not on the current working tree.

## 2. Matrix

### 2.1 Customer and sales objects

| # | Capability | Class | Evidence (paths) | Gap or note |
| --- | --- | --- | --- | --- |
| 1 | Customer lifecycle (create, edit, status, archive, history) | Partially implemented | `web/src/server/crm/customers.ts` (`createCustomer`, `updateCustomer`, `archiveCustomer`), `web/src/app/(app)/crm/customers/`, customer status and kind in `SYSTEM_KEYS`; `PHASE_04A_CUSTOMERS.md`, `PHASE_04_COMPLETE_CRM.md` | Create, edit with record version, archive and a profile timeline are verified. No defined lifecycle stages (prospect, active, lapsed) and no lead-to-customer conversion rule. The client workbooks define no customer master (`PHASE_00_DISCOVERY.md` P0-7) |
| 2 | Contacts (people belonging to a customer) | Implemented and verified | `customers.ts` (`saveContact`, `archiveContact`, `listContacts`), `/crm/contacts`, `/crm/contacts/export/route.ts`; Phase 04 | A contact belongs to exactly one customer. Contact edits send a version per `PRODUCTION_ENGINEERING_STANDARDS.md` |
| 3 | Leads | Implemented and verified | `web/src/server/crm/leads.ts`, `/crm/leads`, `/crm/leads/new`, `/crm/leads/[id]`, `lead_counters` business id `LD-#####`; Phase 04 Playwright creates and moves a lead | Workbook lead fields (Entry Channel, Campaign ID, chocolate and collaboration flags) are not configured as custom fields |
| 4 | Opportunities as a separate object | Requires client confirmation | `leads.estimated_value` and priority in `web/src/server/db/schema.ts`. `PHASE_00_DISCOVERY.md` lists Opportunity as a universal object and maps the Growth Opportunity Pipeline and PR opportunities to it | No opportunity table. Leads act as opportunities. Whether a partner opportunity becomes a lead is unresolved (`PHASE_04_COMPLETE_CRM.md`) |
| 5 | Pipeline and stages | Implemented and verified | `leads.ts` (`moveLeadStage`, `pipelineBoard`, `listPipelines`), `/crm/pipeline`, `web/src/components/pipeline-board.tsx`, `pipelines`, `pipeline_stages`, `lead_stage_events`; Phase 04 and Phase 05 (25 cards per stage with Load more) | Default stages New, In progress, Proposal, Won, Lost are a CRM default, not client policy. No stage transition matrix. No stage editor UI was found in the route map |
| 6 | Assignment (manual) | Implemented and verified | Leads: `assignedEmployeeId` in `leads.ts`, owner grant `crm.leads:assign`. Conversations and tickets: `assignConversation` in `server/crm/inbox.ts`, `updateTicket` in `server/crm/tickets.ts`, both with `assignment_version`; `ROLE_PERMISSION_MATRIX.md` | `PHASE_04` limitation: sales can change the assignee on a lead they can already open. Teams exist but no team screen scope beyond `crm.customers:team` (`PHASE_06`) |
| 7 | Lead source and attribution | Partially implemented | `leads.source`, `customers.acquisition_source` (`schema.ts`), `customer_external_refs`, `document_references`, `external_source_references` | Free text, not a managed source list. No campaign table, no verified attribution. Marketing workbook attribution is not built (coverage MK-1, MK-2) |
| 8 | Segmentation | Partially implemented | `tags` on customers and leads (`customers.ts`, `leads.ts`), saved lead view "Mine" and personal column order (`server/crm/views.ts`), filters on directories | No segment builder, no dynamic lists, no bulk action on a segment. Saved views cover one view per dataset name |
| 9 | Customer and lead search | Implemented and verified | `/crm/search/route.ts`, `record-search.tsx`; Phase 05 (server-side search, pickers no longer preloaded) | Name, identifier and authorized contact details. Leading-wildcard search cannot use the btree index (`CONCURRENCY_AND_LOAD_TEST_REPORT.md`) |
| 10 | Custom fields | Implemented and verified | Column Manager `/studio/columns`, `web/src/server/columns.ts`, `datasets/capabilities.ts`; Phase 02B, 04 | Technical role only after redesign (`PLU_NAVIGATION_AND_ROLE_EXPERIENCE.md`). Calculated columns are off for CRM datasets except invoices |
| 11 | Duplicate detection and merge | Partially implemented | Import rejects repeated email and marks ambiguous identity (`server/crm/exchange.ts`); lead entry asks the user to choose among matching customers (`PHASE_05`); no auto-merge by design | No merge tool or duplicate review queue. Not required by a source (workbooks say never merge by name) |

### 2.2 Activity and work management

| # | Capability | Class | Evidence | Gap or note |
| --- | --- | --- | --- | --- |
| 12 | Activities and timeline | Implemented and verified | `customer_activities` (`kind`, `eventType`), `recordActivity` in `customers.ts`, system rows for create, assignment, stage, task, follow-up, conversation, message; customer profile `/crm/customers/[id]`; `activity-overview.tsx` for the dashboard | The timeline is customer-centric. Leads show stage history only |
| 13 | Notes | Partially implemented | Customer notes (`addNote`), internal notes on conversations and tickets (`addInternalNote` in `server/crm/tickets.ts`, `internal_notes`) | No lead-level note function found in `server/crm/leads.ts`, while the Events manual has "Quick Notes — by Lead ID" |
| 14 | Attachments and files | Partially implemented | `message_attachments` stores file name, type, size with `storage_state = metadata_only` (`PHASE_05`). `document_references` stores external document ids | No file bytes stored, no upload UI, no virus scan, no object storage. `PHASE_06` and `PRODUCTION_ENGINEERING_STANDARDS.md` list this as open. Client evidence references are text |
| 15 | Tasks | Implemented and verified | `server/crm/work.ts` (`createTask`, `completeTask`, `listTasks`), `/crm/tasks`, `/crm/tasks/export/route.ts`; views mine, today, upcoming, overdue, done; versioned completion | Workbook shift, area and measure columns are not modelled (coverage FL-7) |
| 16 | Reminders | Missing and required | `/crm/tasks/page.tsx` text: "No external reminder is sent." Notifications are only for assignment and ticket status (`PHASE_05`: "No email, SMS, or push") | Workbook Follow-up Log has alert and Action Required columns (coverage FL-3). No due-date or overdue notification exists. Due dates use the organization reporting timezone, default UTC |
| 17 | Follow-ups | Implemented and verified | `recordFollowUp`, `listFollowUps` (queue and history views), `/crm/follow-ups`, export route; append-only; Phase 04 Playwright records two | `On Time?` and alert columns not republished. No dedicated evidence reference |
| 18 | Notifications (in-app) | Implemented and verified | `notifications` table, `/crm/notifications`, `notify()` in `server/crm/inbox.ts` with dedupe key; Phase 05 | Assignment and ticket status only. No bell counts for task due or lead events |
| 19 | Calendar and scheduling | Missing but optional | None in `web/src` | No source asks for a calendar. Event Date Change Control is stored as evidence only (`PHASE_09_SOURCE_TRACEABILITY.md`) |

### 2.3 Communication and service

| # | Capability | Class | Evidence | Gap or note |
| --- | --- | --- | --- | --- |
| 20 | Unified inbox (local record) | Implemented and verified | `server/crm/inbox.ts`, `/crm/inbox`, `/crm/inbox/new`, `/crm/inbox/[id]`; `conversations`, `messages`, `conversation_reads` (migration `0008_communications.sql`); Phase 05 Playwright records a conversation, an incoming message, a local draft | Workbooks contain no inbox. Per-user unread state counts recorded incoming only |
| 21 | WhatsApp receive and reply | Partially implemented | `web/src/server/crm/whatsapp.ts`, `web/src/app/api/webhooks/whatsapp/route.ts`, `sendWhatsAppReplyAction` in `web/src/app/comm-actions.ts`, `/crm/inbox/[id]/page.tsx`. Code verifies the Meta signature (`verifySignature`) and subscription token, dedupes on the provider message id, applies delivery status ranks | Untracked in git. No test references WhatsApp in `web/src` or `web/e2e`. Docs still say it is not connected (`CRM_CURRENT_STATE.md`, `IMPLEMENTATION_STATUS.md`). Sends free text only, with no template support. `docker-compose.yml` defaults `WHATSAPP_ENABLED` to true. Credentials are in `.env`, not read in this pass beyond key names |
| 22 | Instagram, Messenger, email, SMS channels | Missing but optional | Channel rows seeded disabled (`0008_communications.sql` line 444). `/crm/channels` says they are disconnected | `.env` has keys for Instagram and Facebook, but no code under `web/src` uses them |
| 23 | Routing and automatic assignment | Missing but optional | `PHASE_05`: "New conversations start unassigned. There is no automatic routing." No routing code found | No source asks for routing rules |
| 24 | Tickets | Implemented and verified | `server/crm/tickets.ts`, `/crm/tickets`, `/crm/tickets/new`, `/crm/tickets/[id]`, `ticket-board.tsx`, `tickets`, `ticket_events`; categories, priorities, statuses editable by an owner; Phase 05 Playwright resolves and reopens | Not in the client workbooks (`PHASE_00` P0-8). Operational Incident Log is separate evidence |
| 25 | SLA and response-time targets | Missing but optional | `PHASE_05`: "First-response time is not stored or displayed", "No SLA target ... is invented". Ticket due date exists | No source gives an SLA. The Management manual has "Operational issue resolution within SLA" as a KPI line for the Operations Manager, with no target values defined in code |
| 26 | Saved replies and templates | Missing but optional | No code. A search for "saved reply", "canned" and "template" in `web/src` finds only import templates (`/exchange/template/route.ts`) | No source asks for it |
| 27 | Collaboration (comments, mentions, shared work) | Partially implemented | Internal notes separate from customer messages; ticket-to-conversation links; `/api/events/route.ts` change stream refreshes open pages every 15 seconds when the form is not dirty (`dirty-watcher.tsx`, `live-refresh.tsx`) | No mentions, no threads on records, no shared drafts. The stream does not carry business data and does not use `LISTEN` |
| 28 | Customer portal or self-service | Unnecessary for current scope | Not in any phase record | Not requested by a source |

### 2.4 Marketing, reporting, automation

| # | Capability | Class | Evidence | Gap or note |
| --- | --- | --- | --- | --- |
| 29 | Marketing: campaigns, spend, attribution | Missing and required | Only `crm.leads:read` for the marketing role (`ROLE_PERMISSION_MATRIX.md`) and `source` text fields. No marketing page | `P&L — Marketing Operations.xlsx` has 23 sheets for it. See coverage MK-1 to MK-4. Email or bulk campaign sending is separate and not requested |
| 30 | Reporting and dashboards | Partially implemented | Home dashboard counts (`web/src/app/(app)/page.tsx`, `crmDashboard` in `leads.ts`), `/analytics` (`server/analytics/metrics.ts`, `crm-activity.ts`, registry in `ANALYTICS_METRIC_REGISTRY.md`), `/finance/reports`; period comparison in organization timezone | Counts only: no revenue, conversion rate, SLA or score by design. No report builder, no scheduled reports, no personal dashboard layout (`PHASE_06` "Still open"). Estimated pipeline value is labeled an estimate |
| 31 | Calculation engine (formulas) | Implemented and verified | `web/src/server/formula/{parser,eval,engine,check}.ts`, `/studio/equations`, 3 published equations, GP assertion `5783.0920`; Phase 02C, 02D, 03 | Only 3 of 32 named client equations published (`PHASE_02A`). Decimal arithmetic, drafts do not change results |
| 32 | Workflow automation (rules and triggers) | Missing but optional | No rules engine. `web/src/server/jobs/queue.ts` and `jobs/run.ts` run system jobs only (recalculate, import, reconcile) | No source asks for user-defined automation. Workbook AUTO columns are calculations, covered by item 31 |
| 33 | Background jobs | Implemented and verified | `jobs` table, `npm run worker` (`web/src/scripts/worker.ts`), `FOR UPDATE SKIP LOCKED`, lease 60 s with fence token, tested in Phase 07; `/admin/operations` | Worker is one pass, not a daemon. Phase 07 recalculation of 4,000 invoices took 41.9 s |
| 34 | Audit logs | Partially implemented | `audit_events` (`schema.ts`) written from `web/src/server/invoices.ts`, `finance/controls.ts` and `import-workbook.ts`; `lead_stage_events`, `ticket_events`, `conversation_events`, `customer_activities`, `finance_exception_events`, `formula_events`, `calculation_result_history`, `change_events` | No audit-log page in the route map and no cross-entity viewer. CRM write paths rely on per-entity event tables, not `audit_events` |
| 35 | Import | Implemented and verified | `/exchange/import`, `web/src/server/exchange/service.ts`, `parse.ts`, profiles `/exchange/profiles`, history `/exchange/history`; Phase 03 and 04 | 5 MB, 20,000 rows, 80 columns limit; all-or-nothing confirmation; no partial acceptance (`PHASE_03`). Real client files were not imported |
| 36 | Export | Implemented and verified | `/exchange/export`, export routes under `crm/customers`, `contacts`, `leads`, `follow-ups`, `tasks`, `tickets`, and `finance/invoices/{export,excel}`; field permissions applied; formula-prefix protection | Export needs matching export grant. No scheduled or bulk-to-cloud export |
| 37 | APIs | Partially implemented | `web/src/app/api/integration/v1/orders/route.ts` (POST) and `customers/route.ts` (GET), `api/health`, `api/events` (SSE) | Routes use the browser session cookie. They are not a public API. Bearer auth, product, price, stock, payment and cost routes are only in `docs/integration/openapi.yaml` (`OPEN_DECISIONS.md` S4). No API keys, no rate plan |
| 38 | Webhooks (inbound) | Partially implemented | `/api/webhooks/whatsapp` (see item 21) | Only one provider. Unverified and untracked |
| 39 | Webhooks and events (outbound) | Partially implemented | `integration_outbox` rows written for order references with a dedupe key (`PHASE_09_SALES_OPERATIONS.md`, `docs/integration/EVENT_CONTRACTS.md`) | Three order events only. No delivery worker, no subscribers. customer, invoice and payment events are named and not emitted |

### 2.5 Security, roles, platform

| # | Capability | Class | Evidence | Gap or note |
| --- | --- | --- | --- | --- |
| 40 | Roles and permissions | Implemented and verified | `web/src/server/permissions.ts`, `access.ts`, `studio-access.test.ts`; seeded roles owner, finance, sales, marketing, manager, support, employee; custom roles at `/admin/access`; record scope tenant, department, assigned; field permissions; `ROLE_PERMISSION_MATRIX.md` | Assigning a role replaces the previous role. No payroll grant exists. Seeded sales can change assignee |
| 41 | Multi-tenant isolation | Implemented and verified | `web/src/server/tenant.ts` (`withTenant`, transaction-local `app.current_org`), row level security forced, composite foreign keys; tenant tests in `foundation.integration.test.ts` | Platform administrator sees no tenant business data |
| 42 | Authentication and sessions | Partially implemented | `server/auth.ts`, `auth_sessions`, bcrypt, temporary passwords expiring in 24 hours, revocation (`PHASE_06`); `proxy.ts` | Login limiter is process-local (8 failures per email per minute). No SSO, MFA or password reset by email (no mail provider). `docker-compose.yml` ships a dev `AUTH_SECRET` and DB password that must be replaced for production |
| 43 | User administration and seat limit | Implemented and verified | `/admin/access`, `server/admin/directory.ts`, active limit 15 under an advisory lock; tests in Phase 05 | The limit is an entitlement, not capacity. 15-user HTTP p95 is 756.3 ms (Phase 09) against a 500 ms target |
| 44 | Optimistic concurrency and idempotency | Implemented and verified | `server/ops/changes.ts`, `record_version`, `idempotency_keys`; Phase 05 and 06 tests | Not every form sends a version (`PHASE_06`) |
| 45 | Localization and RTL | Partially implemented | `shell.tsx` Arabic nav labels, direction cookie, Arabic dataset labels | Workbook labels are English; Arabic is display text (D20). Many page strings are English only |
| 46 | Health and observability | Partially implemented | `/api/health`; `proxy.ts` writes one JSON line per request | No pool-wait metric or alerting (`PRODUCTION_ENGINEERING_STANDARDS.md`) |
| 47 | Backup and recovery | Partially implemented | One `pg_dump` restore into an isolated database was tested (`PHASE_06`) | No production backup plan, no off-site copy, attachments not stored |

### 2.6 ERP, AI, other

| # | Capability | Class | Evidence | Gap or note |
| --- | --- | --- | --- | --- |
| 48 | Official order execution, confirmation, inventory reservation | ERP-owned | `CRM_ERP_OWNERSHIP_MATRIX.md`; `external_order_refs` with status `requested` until authoritative | PLU never confirms an order by itself |
| 49 | Official invoice issue and payment | ERP-owned | Same matrix. PLU stores an invoice reference and the Phase 07 imported-invoice ledger | The ledger is not an accounting ledger (`PHASE_00` product boundary) |
| 50 | Product, price, stock, procurement | ERP-owned | Same matrix. No PLU table | Proposed routes in `openapi.yaml` are not implemented |
| 51 | Payroll, commission, month-end close | Requires client confirmation | `CRM_ERP_OWNERSHIP_MATRIX.md`: "Not assigned". D10, D17, D18, S7 | Neither PLU nor ERP owns them yet |
| 52 | AI assistance (reply drafting, summaries, agents) | Requires client confirmation | `.env` has `GROQ_*`, `LLM_*` and `ALLOW_EXTERNAL_LLM` keys. `web/src` has no LLM client (a search for groq, llm, openai finds no code). `PHASE_05`: "External providers and AI replies are not connected" | No requirement document for AI was found in `data/` or `plu/docs`. The scope, data policy and provider need a decision |
| 53 | Mobile app | Unnecessary for current scope | Layout is responsive at tablet and mobile widths (`PLU_DESIGN_SYSTEM.md`, screenshots) | No native app requested |
| 54 | Billing or subscription for tenants | Requires client confirmation | `organizations.active_user_limit` only | No pricing or billing source |

## 3. Counts

| Class | Rows |
| --- | ---: |
| Implemented and verified | 20 |
| Partially implemented | 17 |
| Missing and required | 2 |
| Missing but optional | 6 |
| ERP-owned | 3 |
| Unnecessary for current scope | 2 |
| Requires client confirmation | 4 |

The row total is 54, counted from the tables above. "Implemented and verified" means verified at the last documented checkpoint, not on the current uncommitted tree.

## 4. Items that need action first

1. Missing and required: reminders (item 16) and marketing attribution and campaigns (item 29).
2. WhatsApp (item 21) works against a real provider in code but has no test and no committed record, while the docs deny it exists.
3. Attachments (item 14) store metadata only.
4. Audit log visibility (item 34) and file storage are production gaps, not feature gaps.
5. The test runner failure recorded after the redesign (`docs/redesign-regression.txt`) means current verification is open.
