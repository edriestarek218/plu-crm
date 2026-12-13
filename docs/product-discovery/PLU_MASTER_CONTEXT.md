# PLU — Master Context

Purpose: a single self-contained briefing for an external architect, product manager, or AI assistant who has **no access to the repository or the client files**. It condenses `PLU_SYSTEM_OVERVIEW.md`, `PLU_MODULE_INVENTORY.md`, `PLU_ARCHITECTURE_AND_DATA.md` and `PLU_GAP_ANALYSIS.md` (all dated 2026-12-07, read-only audit). Where this file says "verified", an automated test or recorded run exists; "unverified" means code exists without one; "planned" means a document only; "not implemented" means neither.

No credentials, personal payroll figures, or customer contact data are included.

---

## 1. One-paragraph summary

PLU is a multi-tenant, modular-monolith business platform (Next.js 16 / React 19 / TypeScript, Drizzle ORM, PostgreSQL 16 with row-level security) built by ScorTech for its first tenant **Petals & Leaves**, a Cairo flowers-and-events company that previously ran on ~43 interlinked Excel/Google workbooks. PLU today provides: a universal CRM (customers, contacts, leads, pipelines, tasks, follow-ups), a service desk (unified inbox, WhatsApp-ready conversations, tickets, notifications), a configuration layer (Column Manager, Equation Studio with a restricted formula language and published versions, profile-based Import/Export), a Finance control module that replicates the client's invoice workbook (duplicate detection, gross profit, exception labels, reconciliation of expected vs imported invoices, explicit approvals with snapshots, period locks), a Sales Operations module (external order references, evidence, handovers, targets), an Owner-only payroll and month-end module (added 2026-12-05→07, uncommitted), role-filtered dashboards, and administration (users, roles, seat limit, jobs). Order execution and invoicing happen in an external system called **Ossos**; PLU imports its spreadsheet exports. There is no native order, product, inventory, payment, expense, KPI or commission engine. A Rust/Axum backend exists only as a scaffold. The stated new direction is for PLU to grow its own **native ERP** while keeping imports for history; nothing in the repo implements that yet.

---

## 2. Business context (from client files)

- **Company:** Petals & Leaves, Cairo, EGP, timezone Africa/Cairo. Departments **Flowers** (B2C bouquets, gifting, chocolate attachments, toppers/balloons, collaboration gifts, website orders) and **Events** (B2B/B2C event floristry, deposits and "100% paid before execution" rule). **Chocolate** is a product line attached to Flowers orders. **Partners** (collaboration gifts, corporate bundles) and **Marketing** (campaign spend, UTM attribution) have their own workbooks.
- **Operating system before PLU:** central LIVE workbooks per department, private per-seller files feeding them via IMPORTRANGE, a Finance Operations workbook fed by Ossos "Orders" exports, an Owner Finance & Payroll workbook, a Manager Controls workbook (85 sheets) computing KPI scores and payouts, 13-Oct-2026 bilingual manuals per role (all exported copies are named ARCHIVE; the "LIVE FINAL" folder exported empty).
- **People named in manuals:** owner (payroll approval), Amr (finance verification), Mohamed (Flowers ops approval), Aya (Events manager/seller), Malak (partner control, cross-department seller), Salma (marketing), sellers Radwa, Mai, Abd El Rahman, Adham, Ethar; Dina named but has no file; Ahmed Halaby (production log). Roster unsettled.
- **Compensation model (draft):** fixed salary + sales variable pay + backend bonus; KPI multipliers by achievement band; commission as % of a target commission by band (85 %… ≥120 %). The source is a management *discussion draft* docx; not approved policy.
- **Missing client sources:** external Google sheet that feeds Signoff, Payroll Transfer and Month-End Control; "07 Individual Monthly Results" folder; LIVE FINAL manuals; live customer master (none ever existed — client name is free text).

---

## 3. Platform facts

| Topic | Fact |
| --- | --- |
| Tenancy | Tenant tables carry `organization_id`; RLS (`FORCE`) on 87 of 93 tables via transaction-local `app.current_org`, with membership checked first; global tables (`users`, `auth_sessions`, `roles`, `user_roles`, `rate_buckets`) have no RLS by design and `ai_dispatch_jobs` lacks a policy (gap); departments are rows, not schemas |
| Auth | Email/password, bcrypt, JWT cookie bound to a DB session row, 12 h, forced password change, in-memory login limiter (8/min) |
| Roles (seeded) | owner, finance, sales, marketing, manager, customer_support, employee; platform_administrator (no tenant data); scortech_technical (Studio only, no account provisioned). Custom roles composable by the owner. Seat limit 15 |
| Confidentiality | Invoice cost/GP columns stripped server-side for roles without `finance.invoices:read`; payroll/month-end owner-only |
| Consistency | `record_version` optimistic locking, idempotency keys on retryable creates, `change_events` (SSE poll 15 s), `audit_events`, DB job queue (`FOR UPDATE SKIP LOCKED`, 60 s lease, 5 attempts), one-pass worker, 250-row sync/async threshold |
| Numerics | `numeric(18,4)`, decimal.js, no rounding, blank ≠ zero |
| Tests | 56 unit cases in 16 files (Vitest), 68 integration cases in 11 files (need Postgres), 17 Playwright cases in 8 specs; last recorded full pass through Phase 07; 36 unit tests passed 2026-12-07; integration blocked that day (DB unreachable) — same in this audit |
| Performance | 10 users < 500 ms p95; 15 users 756–817 ms p95 (target 500); one HTTP 500 on `/admin/access` under load |
| Repo state | 10 commits 2026-12-02→04; 141 uncommitted paths incl. migrations 0015–0017, payroll, owner pages, `/me`, WhatsApp automation, integration adapters, live-workbook migration |
| Deployment | docker-compose (postgres 16 on 5433, migrate, web on 3200); no CI; no cloud; Rust scaffold does not compile locally |

---

## 4. Module map and status

| Module | Routes | Status |
| --- | --- | --- |
| Dashboard | `/` | Verified. Counts only; role-filtered sections |
| My Work | `/me`, `/me/closed-deals`, `/me/performance`, `/crm/my-work` | Unverified (uncommitted). `/me/monthly-results` placeholder; `/me/commission` hard-coded sample numbers |
| Customers & contacts | `/crm/customers*`, `/crm/contacts` | Verified. Individual/business kinds, notes, external refs, activities; no merge |
| Leads & pipeline | `/crm/leads*`, `/crm/pipeline` | Verified. `LD-#####`, seeded pipelines default/flowers/events (New→Working→Proposal→Won→Lost), stage history, lost reason; no pipeline admin UI, no quotation/products |
| Tasks & follow-ups | `/crm/tasks`, `/crm/follow-ups` | Verified. Append-only follow-ups; no task edit |
| Inbox & conversations | `/crm/inbox*` | Verified (manual channel). WhatsApp Cloud API receive/send implemented behind flags, unverified live; AI = fake adapter, no Groq client |
| Tickets & notifications | `/crm/tickets*`, `/crm/notifications` | Verified. Categories/statuses/priorities per tenant, SLA, reopen, conversation links, extraction provenance |
| Finance | `/finance`, `/finance/invoices[/id]`, `/exceptions`, `/missing-invoices`, `/reconciliation`, `/signoff`, `/chocolate`, `/reports` | Verified (Phase 07). 442 live invoices imported 2026-12-07; 38 open exceptions |
| Import/Export | `/exchange/*` | Verified. 12 importable datasets; template and row-error downloads; exchange export only invoices (CRM lists have their own CSV/XLSX export routes); legacy fixed-header Ossos upload also exists |
| Sales operations | `/sales`, `/sales/orders`, `/sales/evidence`, `/sales/handover`, `/sales/targets` | Unverified (tests exist, run not recorded). External order refs, not native orders; targets stored, achievement not computed |
| Owner | `/owner/payroll`, `/owner/month-end` | Unverified (uncommitted; 9 engine unit tests). 325 payroll rows / 25 employees with blank salaries; 26 month-end rows imported as history |
| Analytics & supervision | `/analytics`, `/admin/supervision` | Dashboard verified; analytics unverified; counts only; analytics ignores row scope |
| Administration | `/admin/access`, `/admin/operations`, `/settings/organization` | Verified. Users, roles, teams, temp passwords, jobs, imports, period locks, timezone |
| Studio | `/studio/columns`, `/studio/equations[/key]`, `/studio/coverage` | Verified. Technical role only. Formula language: if/then/else, is blank, and/or, comparisons, arithmetic, `count_where`, `sum_where`, `min`, `max`, `round`, `percent`; calculations enabled only for the invoice dataset; impact preview returns counts without sample rows |
| Integration API | `POST /api/integration/v1/orders`, `GET /api/integration/v1/customers`, `GET|POST /api/webhooks/whatsapp`, `GET /api/health`, `GET /api/events` | Implemented; ERP routes for products/prices/stock/payments/costs are proposed (501) |
| Rust backend | `backend/` | Scaffold: health, placeholder claim, SSE |
| Marketing, Partner Control, Manager Controls engine, monthly results, production log, KPI/commission engine, products, orders, payments, inventory, expenses | — | Not implemented |

---

## 5. Data model essentials

93 tables. Core relationships:

- `organizations` → `departments`, `employees`, `users` (memberships), `roles` → `permission_grants`.
- `customers` → `contacts`, `customer_external_refs`, `customer_activities`; `customers` → `leads` (required) → `lead_stage_events`, `tasks`, `follow_ups`; `pipelines` → `pipeline_stages`.
- `channels` → `conversations` → `messages`, `conversation_events`; `tickets` → `ticket_events`, `internal_notes`, `ticket_conversation_links`.
- `import_batches` → `import_batch_rows`, `sales_invoices` → `current_calculations` / `calculation_snapshots` / `calculation_results` (per `formula_versions`), `finance_exceptions` → `finance_exception_events`, `finance_approvals` (snapshots, supersedes). `expected_invoices` → `reconciliation_cases`. `chocolate_sales_lines` link to invoices by invoice number.
- `external_order_refs` → `operational_evidence`, `operational_handovers`, `integration_outbox`; `sales_targets` per employee/department/period with versions.
- `owner_payroll_rows` (identity: month + department + employee **name**), `owner_month_end_rows` (month + department; imported values), `import_quarantine_rows`.
- Configuration: `datasets` → `fields` → `field_values`, `field_permissions`, `field_revisions`; `formulas` → `formula_versions`, test cases/results; `exchange_profiles` → fields/events/jobs/rows; `calculation_period_locks`.

Identity notes: invoices are **not** unique on (department, invoice_number) — duplicates are detected, not prevented. Invoice→lead/customer links are resolved uuids without FKs, set only when exactly one lead matches. `department` is a FK in CRM but free text in finance/owner tables.

Provenance: `import_batch_id`, `source_sheet`, `source_row`, `source_system` (default empty) on invoices; `source_workbook/sheet/row` on owner rows; `exchange_jobs/rows`; calculation snapshots keep inputs and formula version; approvals keep input/result snapshots.

---

## 6. Finance logic (exact)

Published in Equation Studio (version 1, source "P&L — Finance Operations — LIVE.xlsx"):

```
EQ-FIN-DUP-001  duplicate_count = count_where(department, invoice_number)   (blank if invoice_number blank)
EQ-FIN-GP-001   calculated_gp   = amount − material_packaging_cost − actual_delivery_expense − other_direct_expenses
                                  (blank if any input blank)
EQ-FIN-STATUS-001 exception_status =
   duplicate_count > 1      → "DUPLICATE INVOICE"
   lead_id blank            → "MISSING LEAD ID"
   calculated_gp blank      → "INCOMPLETE DIRECT COSTS"
   calculated_gp < 0        → "NEGATIVE GP — REVIEW"
   otherwise                → "READY"
```

Imported fields: invoice_number, lead_id, order_date, subtotal, total_discount, delivery_customer_charge, amount, material_packaging_cost, provisional net (Ossos), external customer id. Manual: actual_delivery_expense, other_direct_expenses. Re-import keeps manual values when the source is blank. Amount is imported, never derived. Chocolate line revenue is never added to invoice GP.

Operational TypeScript formulas (outside Studio): payroll `final = MAX(0, salary + additions − deductions + variable + bonus)` only when month locked = Yes and incentive verified = Yes; status chain SALARY PAYABLE MISSING → MONTH NOT LOCKED → INCENTIVE NOT VERIFIED → CALCULATION INCOMPLETE → APPROVED - NOT TRANSFERRED → TRANSFER REFERENCE MISSING → TRANSFER RECORDED; chocolate `line_total = quantity × net_sales`, `boxes_trays_revenue` = same when product name matches box|tray else 0.

Exceptions: one row per (invoice, category) for duplicate_invoice, missing_lead_id, incomplete_costs, negative_gross_profit, lead_id_mismatch, revenue_mismatch, missing_ossos_invoice; severity always "review"; auto-resolve/reopen on recalculation. Approvals: review_completed / approved / rejected / reopened with idempotency and snapshots; a material cost change supersedes an approval. Period locks freeze calculated results by order-date month.

Ossos coupling is in names only: column keys `ososs_provisional_net_profit`, `ososs_customer_id`; fixed legacy import headers; `source_sheet` literals; exception category; UI labels. The computation is vendor-neutral.

---

## 7. Workflows: connected vs disconnected

- **Connected:** message → conversation → ticket → resolution; import → calculate → exception → review → approve → lock; expected invoice → reconciliation; payroll shell → owner inputs → final payroll → transfer record; profile → preview → commit import.
- **Disconnected:** lead Won → order (nothing created); order ref → invoice (text reference only); invoice approval → lead "Finance Verified" (not written back); invoices → month-end revenue/GP (imported, not computed); targets → achievement → KPI → commission → payroll (none of the arrows exist); evidence → KPI score (none); period lock (invoice side) ↔ month lock (payroll/month-end side) (two unlinked flags).

---

## 8. Approved and open business decisions

Approved: D1 shared invoice table with per-department duplicate count; D2 keep both duplicates labelled; D3 re-import preserves manual costs; D4 numeric(18,4) no rounding; D5 blank ≠ zero; D6 chocolate off the invoice page; D7 Owner and Finance only see the ledger; D8 amount imported; D9 actual delivery manual; D17 live payroll formulas authoritative; D18 payroll identity month + department + name.

Open: D6 follow-up (publish chocolate formulas), D10 payroll/signoff cycle date (order date + day 25 vs financial completion), D11 lead-id fallback in signoff, D12 signoff column types, D13 duplicate action text, D14 review priorities HIGH/CHECK, D15 official missing-invoice status list, D16 external Google tabs as system of record, D19 chocolate regex language, D20 Arabic translation scope; KPI/commission policy (9 pending items); seller roster; stage lists; named approvers as roles; native ERP scope.

---

## 9. Recommended direction for a native ERP (proposal, needs approval)

1. Add native `products`/`price_lists`, `orders`/`order_lines`, `invoices`/`invoice_lines` (origin native|imported), `payments`/allocations, `direct_costs`, `expenses`, `periods`/`period_closes`; inventory/suppliers only if the business confirms scope.
2. Keep `sales_invoices` as the read-only imported ledger; migrate rows into native invoices with a `migrated_from` link; keep all provenance; no deletions.
3. Rename Ossos-specific columns additively (keep deprecated views), rename exception `missing_ossos_invoice` → `missing_source_invoice`, retire the fixed-header upload once a profile covers it.
4. Move chocolate and payroll formulas into Equation Studio so one engine governs calculations.
5. Compute month-end revenue/GP from approved invoices once the "which revenue" decision is made; link period close to payroll lock.
6. Build KPI/commission only after policy approval, as published equations over targets, approved invoices and evidence.
7. Rewrite the CRM/ERP ownership matrix to PLU-native and decide the Rust migration's fate (freeze or plan) before adding scope.

---

## 10. Known risks and debt (top ten)

1. 141 uncommitted paths including three migrations and the whole Owner module.
2. Integration/e2e suites not run since the live import; DB unreachable in two consecutive checks.
3. `/analytics` leaks organization-wide counts to scoped roles.
4. Payroll identity by employee name; salaries missing for all 25 employees.
5. p95 latency over target at the 15-user design point; a 500 on `/admin/access`.
6. Two invoice import paths and Ossos-named columns/labels.
7. Exception rules duplicated in SQL and TypeScript; chocolate/payroll formulas outside Studio.
8. Three definitions of "Won"; two "department" representations; two lock flags.
9. Rust scaffold not compiling; architecture split undecided.
10. Stale docs (role matrix, page inventory, data dictionary, ERDs and migration strategy stop before payroll; ownership matrix contradicts the payroll module; configuration-engine design says "not built"), ~40 unused env keys, unused UI dependencies, dev secrets committed in compose.

---

## 11. Glossary

- **Ossos / Ososs** — the client's external order/invoicing system; source of invoice exports.
- **LIVE / NEW workbooks** — current central Google Sheets per department; "ARCHIVE", "backup", "TEST ONLY" files are history.
- **Lead ID** `LD-#####` — PLU lead business number; `imported_lead_id` keeps the workbook id.
- **Exception status** — the single priority label per invoice (EQ-FIN-STATUS-001); **finance exception** — one work-queue row per invoice and category.
- **Expected invoice** — a row from "Missing Invoice Control": an invoice the business expects to exist; reconciled against imports.
- **Period lock** — month freeze of calculated invoice results; distinct from the payroll "month locked" flag.
- **Studio** — ScorTech-only configuration: Column Manager (datasets/fields) and Equation Studio (formulas, tests, publish, period locks).
- **Exchange** — profile-based import/export center (XLSX/CSV, preview, commit, provenance).
- **External order ref** — a reference to an order held elsewhere (Ossos/ERP), not a PLU order.
- **Owner workspace** — payroll and month-end, owner role only.
- **D-numbers** — business decisions tracked in `docs/OPEN_BUSINESS_DECISIONS.md`; **FL-/EV-/MS-** — requirement and missing-source ids in `docs/PLU_CLIENT_REQUIREMENTS_COVERAGE.md`.

---

## 12. What this context does not contain

Database credentials, API keys, auth secrets, dev account passwords, individual salaries or payroll values, customer names, phone numbers or emails, and raw message content. Those exist in the repository or database and must be handled under the client's data policy.
