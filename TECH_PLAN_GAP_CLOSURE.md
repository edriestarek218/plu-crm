# PLU Gap Closure — Tech Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close every gap found in the 2026-12-15 review of PLU against `PLU_Features_Equations_Compatible.xlsx` (Ososs, Bitrix24, CRM Equations sheets) and `JDs, KPIs & Commissions Sales & Operation Teams.docx`, without inventing any business policy the client has not approved.

**Architecture:** Same stack and layering as today: Next.js server actions and pages call services in `web/src/server/**`, each service checks grants with `hasGrant` and runs inside `withTenant` (forced RLS). New calculations are pure functions with unit tests, wired into services afterwards. Anything that depends on an unapproved policy is built as a **gated draft**: computed and labelled "draft / needs approval", never written to payroll or shown as official.

**Tech Stack:** Next.js 16, React 19, TypeScript, Drizzle ORM + PostgreSQL 16 (RLS), decimal.js, Vitest, Playwright.

**Spec:** the review findings (summarised in §1) plus the two client files above. Requirement IDs below use the client's sheet rows: `O<row>` = OSOSS sheet, `B<row>` = Bitrix24 sheet, `E<row>` = CRM Equations sheet, `JD §x` = the Word document.

## Global Constraints

- Blank is not zero: a missing input yields a blank/`null` result, never `0`.
- Nothing is invented: rules marked draft, conflict, "needs approval" or "verify denominator" in the Equations sheet are implemented only as gated drafts (see §4).
- Server-enforced access: every new service function checks a grant and runs in `withTenant`; every new tenant table gets `ENABLE` + `FORCE ROW LEVEL SECURITY` and the `tenant_isolation` policy, like `drizzle/0021_marketing_partner_control.sql`.
- Authorization uses roles/grants, never people's names (Mohamed, Aya, Malak … map to grants and department assignments).
- Money uses `decimal.js`, never JS floats, for stored or compared values.
- Dates that bucket into a period use the organization's `reporting_timezone`, not UTC.
- Live `plu` database: no migration is applied to it without owner approval and a `pg_dump` first. All work is verified on `plu_test` / `plu_e2e`.
- ERP scope (accounting, inventory, POS, payments, procurement, delivery dispatch, e-invoicing) stays out of this plan; it moves to the ERP plan (§6).

## Review Focus

1. **An invoice approved but with no reporting period** (period rule D10 is open) must show "no data — period not assigned" in KPIs, never 0%. Pinned in Task 1.
2. **The same follow-up logged twice, or completed after midnight Cairo time on the due date+1**, must count once and be late. Pinned in Task 2.
3. **A lead edited after it was won** must stay in the month it was won. Pinned in Task 3.
4. **A sales member assigning a lead or task to a colleague** must be refused; assigning to themselves or leaving unassigned must still work. Pinned in Task 4.
5. **A user whose password must be changed** calling a server action or API route directly must be refused, not just redirected. Pinned in Task 9.

---

## 1. Gap inventory (from the review)

| Area | Count | Detail |
|---|---|---|
| Correctness defects | 12 | Phase 1 below |
| CRM-core feature rows | 64 checked: 7 implemented, 36 partial, 18 missing, 3 gated by design | Phases 2–5 |
| Equations | ~70 of 103 not implemented, 11 implemented differently | Phase 7 |
| JD gaps | handover form, technical approval, quality checklists, waste log, training plan, target commission, leader split, dispute process | Phase 6 |

## 2. Phase map

| Phase | Theme | Needs client decision first? | Migrations |
|---|---|---|---|
| **1** | Correctness and security defects | No | None |
| 2 | Customer, order and pipeline data (O9, O13, O14, O27, O28, O30, O31, B8, B9, B15, E107) | No | Yes |
| 3 | Work management: tasks, calendar, notifications, routing, automation (O82, O83, B32, B33, B36, B38, B58, B62, B65, B78, B87) | No | Yes |
| 4 | Communications and marketing: templates, audiences, campaigns, delivery analytics, email (O72, O74, O75, B23, B28, B29) | Provider choice for email | Yes |
| 5 | Admin and security: access history, files, backup/restore, branding, integration tokens (O77, O81, B90, B104, B105, B106) | Storage location for files and backups | Yes |
| 6 | JD operations and commission data (JD §3, §4, §7) | Partly (commission policy) | Yes |
| 7 | Equations library (E5–E107) | Per row — see §4 | Small |
| 8 | Decision-blocked activation | Yes | — |

Each phase after Phase 1 gets its own task-level plan file (`docs/plans/phase-N-*.md`) written when the phase starts, against the code as it is then.

---

## 3. Phase 1 — Correctness and security defects (task-level)

No migrations. All changes are in `web/src/server/**`, `web/src/app/**` and tests. Run tests from `web/` with `AUTH_SECRET=<any> npx vitest run <file>` (tests use `plu_test` only).

### Task 1: Target KPI reports "no data" when approved invoices have no reporting period

**Files:**
- Modify: `web/src/server/performance/metrics.ts` (`approvedSalesAmount`, `targetAchievement`)
- Test: `web/src/server/performance.integration.test.ts` (add test)

**Interfaces:**
- Produces: `approvedSalesAmount(ctx, scope): Promise<{ total: string; invoices: number; unassignedPeriod: number }>`

- [ ] **Step 1: Write the failing test** `"reports no data, not 0%, when approved invoices have no reporting period"`: with an approved employee target for the period and one finance-approved invoice on the employee's lead whose `reporting_period` is null, `measure("individual_target", ctx)` returns `value === null` and `note` contains `"reporting period"`.
- [ ] **Step 2: Run it** — expect FAIL (`value` is `"0.00"`).
- [ ] **Step 3: Implement.** `approvedSalesAmount` also counts approved, non-excluded invoices in scope with `reporting_period is null`. In `targetAchievement`: if `invoices === 0 && unassignedPeriod > 0` return `none("<n> approved invoices have no reporting period yet (period rule D10 is open).")`; if both are 0 keep today's `"0.00"` result (a real zero).
- [ ] **Step 4: Run the file** — expect PASS.
- [ ] **Step 5: Commit** `fix(kpi): show no data instead of 0% when approved invoices lack a period`.

### Task 2: Follow-up compliance counts distinct lead + due-date pairs in the organization timezone (E39–E41)

**Files:**
- Modify: `web/src/server/performance/metrics.ts` (`followup_compliance` branch), `web/src/server/performance/kpis.ts` (`today` → `reportingDate()`)
- Test: `web/src/server/performance.integration.test.ts`

- [ ] **Step 1: Write failing tests:**
  - `"counts one due pair when the same lead and due date is logged twice"`: two follow-ups, same lead, same `scheduled_on`, one completed on time → `numerator "1"`, `denominator "1"`, `value "100.00"`.
  - `"judges on-time in the organization timezone"`: org `reporting_timezone = 'Africa/Cairo'`, due `2026-11-10`, `completed_at = 2026-11-10T22:30:00Z` (00:30 on 11 Nov in Cairo) → counted late (`value "0.00"`).
- [ ] **Step 2: Run** — expect both FAIL.
- [ ] **Step 3: Implement.** Due = `count(distinct (coalesce(lead_id::text, customer_id::text, id::text), scheduled_on))`. On time = distinct pairs having any row with `(completed_at at time zone <org tz>)::date <= scheduled_on`. Read the zone once with the same query `reportingDate()` uses in `crm/leads.ts:521`. In `kpis.ts`, compute `today` with `reportingDate()` instead of `toISOString().slice(0,10)`.
- [ ] **Step 4: Run the file** — expect PASS, including the existing "2 of 4" test.
- [ ] **Step 5: Commit** `fix(kpi): follow-up compliance uses distinct due pairs and the org timezone`.

### Task 3: Conversion rate uses the won/lost stage-change date, not `updated_at`

**Files:**
- Modify: `web/src/server/performance/metrics.ts` (`conversion_rate` branch)
- Test: `web/src/server/performance.integration.test.ts`

- [ ] **Step 1: Write the failing test** `"keeps a won lead in the month it was won after a later edit"`: lead moved to a `won` stage in 2026-11 (via `moveLeadStage`), then `updated_at` set to 2026-12-03 → `measure("conversion_rate", {period: "2026-11"})` has `denominator "1"` and `measure(..., {period: "2026-12"})` returns `value null`.
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement.** Close date per lead = latest `lead_stage_events.created_at` whose `to_stage_id` stage has `kind in ('won','lost')`, converted to the org timezone; fall back to `leads.updated_at` only for leads with no such event (imported leads). Filter that date into `[start, end)`.
- [ ] **Step 4: Run the file** — expect PASS.
- [ ] **Step 5: Commit** `fix(kpi): conversion uses the close stage date`.

### Task 4: Assigning leads and tasks to someone else requires the `assign` grant

**Files:**
- Modify: `web/src/server/crm/leads.ts` (`createLead`, `updateLead` line ~200), `web/src/server/crm/work.ts` (`createTask`)
- Test: `web/src/server/performance.integration.test.ts` (has sales and sales-manager accounts with employees and a pipeline)

**Interfaces:**
- Produces: `canAssignTo(session: Session, resource: "crm.leads" | "crm.tasks", employeeId: string | null): Promise<boolean>` in `web/src/server/crm/leads.ts` (exported; must run inside `withTenant`; `work.ts` already imports `leads.ts`, so placing it there avoids a circular import).

- [ ] **Step 1: Write failing tests** with a `sales` session (has `crm.leads:write`, no `assign`):
  - `"refuses a sales member assigning a lead to a colleague"` → `{ ok: false, error: "Forbidden" }` on create and on update.
  - `"lets a sales member assign a lead to themselves or leave it unassigned"` → `ok: true`.
  - `"refuses a sales member assigning a task to a colleague"`.
  - With a `sales_manager` session the colleague assignment succeeds.
- [ ] **Step 2: Run** — expect the "refuses" tests to FAIL.
- [ ] **Step 3: Implement `canAssignTo`:** true when `employeeId` is null, or the caller holds `<resource>:assign`, or `employeeId` is the caller's own `employees.id` (`employees.user_id = session.userId`). Call it in `createLead`, in `updateLead` only when the assignee changed (replacing the `!assign && !write` check), and in `createTask`.
- [ ] **Step 4: Run the file** — expect PASS.
- [ ] **Step 5: Commit** `fix(crm): enforce the assign grant for leads and tasks`.

### Task 5: Finance approval is blocked by an open lead or revenue mismatch exception (E15, E16)

**Files:**
- Modify: `web/src/server/finance/controls.ts` (`reviewInvoice`, approved branch)
- Test: `web/src/server/phase07.integration.test.ts`

- [ ] **Step 1: Write the failing test** `"blocks approval while a lead or revenue mismatch exception is open"`: an otherwise complete invoice with an open `finance_exceptions` row of category `lead_id_mismatch` → approve returns `ok: false` and error contains `"mismatch"`; after the exception is resolved, approve succeeds.
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement.** Before `financiallyComplete`, query open (`status <> 'resolved'`) exceptions for the invoice with category in `('lead_id_mismatch','revenue_mismatch')` (the only two mismatch categories `syncFinanceExceptions` writes); if any, return `{ ok: false, error: "Resolve the open <category> exception before approving." }`. Use the category strings exactly as `syncFinanceExceptions` writes them.
- [ ] **Step 4: Run the file** — expect PASS.
- [ ] **Step 5: Commit** `fix(finance): open mismatch exceptions block approval`.

### Task 6: Reconciliation ignores void and superseded invoice copies

**Files:**
- Modify: `web/src/server/finance/controls.ts` (`rebuildReconciliation`)
- Test: `web/src/server/finance/duplicates.integration.test.ts`

- [ ] **Step 1: Write the failing test** `"matches the valid copy once a duplicate group is resolved"`: expected invoice for a number with two copies → case `ambiguous`; void one copy via `resolveDuplicateGroup`; rebuild → case `matched` with the valid copy's id.
- [ ] **Step 2: Run** — expect FAIL (stays `ambiguous`).
- [ ] **Step 3: Implement.** Build `byDeptRef` from invoices whose `disposition` is not `void`/`superseded` (reuse `excludedDispositionSql` from `finance/duplicates.ts` in the select).
- [ ] **Step 4: Run the file** — expect PASS.
- [ ] **Step 5: Commit** `fix(finance): reconciliation matches effective copies only`.

### Task 7: A failed WhatsApp send can be retried

**Files:**
- Modify: `web/src/server/ops/changes.ts` (new function), `web/src/server/crm/whatsapp.ts` (`sendWhatsAppReply`)
- Test: `web/src/server/whatsapp-safety.integration.test.ts`

**Interfaces:**
- Produces: `releaseIdempotency(session: Session, operation: string, key: string | undefined): Promise<void>` — deletes the reservation only while it has no `recordId`.

- [ ] **Step 1: Write the failing test** `"allows a retry with the same key after a failed send"`: stub `fetch` to return 500 for the first call and 200 for the second; two `sendWhatsAppReply` calls with the same idempotency key → first `ok: false`, second `ok: true`.
- [ ] **Step 2: Run** — expect FAIL ("already being sent").
- [ ] **Step 3: Implement** `releaseIdempotency` and call it in every failure return after `reserveIdempotency` in `sendWhatsAppReply`.
- [ ] **Step 4: Run the file** — expect PASS.
- [ ] **Step 5: Commit** `fix(inbox): release the send reservation when WhatsApp rejects a message`.

### Task 8: Record scope on lead documents and the customer lookup

**Files:**
- Modify: `web/src/server/crm/documents.ts` (`documentsForLead`, `linkDocument`), `web/src/server/sales/operations.ts` (`matchCustomerReference`)
- Test: `web/src/server/security.integration.test.ts`

- [ ] **Step 1: Write failing tests:** a `sales` member (own scope) gets `[]` from `documentsForLead` for a lead assigned to someone else, and `matchCustomerReference` by name returns `state: "none"` for a customer outside their scope.
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement.** `documentsForLead`/`linkDocument` first check the lead with the exported `leadScope(session)` from `crm/leads.ts`; `matchCustomerReference` adds the customer scope filter used by `getCustomer` in `crm/customers.ts` (export it as `customerScope(session)` if it is not exported).
- [ ] **Step 4: Run the file** — expect PASS.
- [ ] **Step 5: Commit** `fix(security): apply record scope to lead documents and customer lookup`.

### Task 9: A session that must change its password holds no grants

**Files:**
- Modify: `web/src/server/access.ts` (`hasGrant`)
- Test: `web/src/server/access.test.ts` (new, unit)

- [ ] **Step 1: Write the failing test** `"grants nothing until the temporary password is changed"`: `hasGrant({ ...ownerSession, mustChangePassword: true }, "crm.leads", "read") === false`; with `mustChangePassword: false` it is `true`.
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement:** first line of `hasGrant`: `if (session.mustChangePassword) return false;`. Confirm `changePasswordAction` in `app/actions.ts` does not call `hasGrant` (it uses `session.userId` only).
- [ ] **Step 4: Run the full Vitest suite** — expect all PASS (some tests may build sessions with `mustChangePassword: true`; fix those fixtures, not the rule).
- [ ] **Step 5: Commit** `fix(auth): no grants before the temporary password is changed`.

### Task 10: Refuse development secrets in production

**Files:**
- Modify: `web/src/server/auth.ts` (`secret()`), `web/src/server/db/index.ts` (`appDatabaseUrl`), `docker-compose.yml` (set `PLU_ALLOW_DEV_SECRETS: "true"` on `web`, `migrate`, `whatsapp-worker`)
- Test: `web/src/server/auth-secrets.test.ts` (new, unit)

**Interfaces:**
- Produces: `assertProductionSecrets(env: NodeJS.ProcessEnv): void` in `web/src/server/auth.ts` — throws `Error("AUTH_SECRET must be set to a non-default value in production")` when `env.NODE_ENV === "production"`, `env.PLU_ALLOW_DEV_SECRETS !== "true"`, and `AUTH_SECRET` is missing, shorter than 32 characters, or equals `dev-only-plu-auth-secret-change-me`.

- [ ] **Step 1: Write failing tests** for the four cases (production + missing → throws; production + default → throws; production + default + allow flag → ok; development + missing → ok).
- [ ] **Step 2: Run** — expect FAIL (function missing).
- [ ] **Step 3: Implement** and call it inside `secret()`. In `appDatabaseUrl`, apply the same rule to the derived `plu-app-dev-password` fallback.
- [ ] **Step 4: Run the test** — expect PASS. Run `docker compose config` — expect no error.
- [ ] **Step 5: Commit** `fix(security): refuse development secrets in production`.

### Task 11: "Open leads by assignee" counts open leads only

**Files:**
- Modify: `web/src/server/sales/operations.ts` (`salesOverview`, `leadWhere`)
- Test: `web/src/server/phase09.integration.test.ts`

- [ ] **Step 1: Write the failing test** `"counts only open, unarchived leads by assignee"`: one open, one won, one archived lead for the same assignee → count `1`.
- [ ] **Step 2: Run** — expect FAIL (`3`).
- [ ] **Step 3: Implement:** add `eq(leads.status, "open")` and `isNull(leads.archivedAt)` to the assignee chart query only (other overview counts keep their meaning).
- [ ] **Step 4: Run** — expect PASS.
- [ ] **Step 5: Commit** `fix(sales): open-lead chart counts open leads only`.

### Task 12: Sales users cannot mark an order as ERP-confirmed

Decision taken here (matches the page text and the integration API): only an authoritative external source confirms an order; a CRM user records requests.

**Files:**
- Modify: `web/src/app/sales-actions.ts` (`authoritative: false` always), `web/src/app/(app)/sales/orders/page.tsx` (remove the "authoritative" checkbox; limit the status select to `requested`/`acknowledged`), `web/src/server/sales/operations.ts` (`recordExternalOrder` rejects `confirmed`/`cancelled` when `authoritative` is false; validate `customerId`/`leadId` as UUIDs before querying)
- Test: `web/src/server/phase09.integration.test.ts`

- [ ] **Step 1: Write failing tests:** non-authoritative input with `orderStatus: "confirmed"` → `ok: false`; `customerId: "not-a-uuid"` → `ok: false` with `"customer"` in the error, no thrown exception.
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement** as listed.
- [ ] **Step 4: Run** — expect PASS.
- [ ] **Step 5: Commit** `fix(sales): only an authoritative source confirms orders`.

### Task 13: Phase 1 verification

- [ ] `npx tsc --noEmit` — clean.
- [ ] `npx eslint .` — no new errors.
- [ ] `npx vitest run` — all files pass.
- [ ] Update `README.md` §2 and §18 with the fixed defects; record results in `docs/finalization/PHASE1_GAP_FIXES.md`.

---

## 4. Equations (Phase 7) — rule for each row

| Class | Rows | Treatment |
|---|---|---|
| Direct workbook, deterministic | E5–E9, E14, E18, E58–E60, E65, E66, E72, E75, E76, E80, E88, E99–E103 | Implement exactly, unit test with the sheet's column-D example |
| Report-derived, definition complete | E12, E17, E19, E20, E23–E26, E33–E34, E39–E46, E50–E56, E64, E67, E71, E77–E79, E83, E104, E105, E107 | Implement, label "report-derived", test with column-D example |
| Needs data PLU does not hold yet | E21, E26–E27 (website classification), E28–E31 (attach flags), E32, E36 (attendance), E44–E53 (event closure), E61–E63 (task standards) | Build the data capture in Phases 2/3/6 first, then the equation |
| Gated draft (needs approval or denominator) | E13 (D10), E29, E35, E37, E81, E82, E84, E85, E87, E89–E96, E97–E98 (D10/Q-21), E106 (Q-20) | Implement as pure function + preview only, labelled draft; never payable |

All equation functions live in `web/src/server/equations/<department>.ts`, one pure function per row named after the row (e.g. `highValueOrderCount`), with a test per row using the sheet's example. They are registered in `performance/metrics.ts` `METRICS` with `source` and `status: "report-derived" | "draft"` so the KPI dashboard shows definition, formula, source and owner (JD §7).

## 5. Phases 2–6 — scope and data model

**Phase 2: Customer, order, pipeline.** New tables `customer_addresses` (label, line1, area, city, governorate, default flag) giving O31, O14 delivery address and O9 geographic analysis; `customer_groups` + membership (retail, wholesale, VIP, staff, configurable) giving O27; customer `preferred_currency` and consent flags (`whatsapp_marketing`, `email_marketing`, `sms`) giving O28. Customer profile "Orders and invoices" tab (O30, B15) reads `external_order_refs` and approved `sales_invoices`. Order refs gain `payment_status`, `amount_paid`, `payment_due_on`, `delivery_status`, `promised_at`, `cancel_reason`, `refund_status` (O11–O14, visibility only, filled by import or ERP). Pipeline and stage editor with stage `kind` and `probability` (B8); lead `probability` and computed weighted value (E107); lead `qualified_at` (E67, JD "qualified" definition). Customer duplicate review queue with side-by-side compare and merge that re-points contacts, leads, conversations and tickets (B9).

**Phase 3: Work management.** Task statuses `open/in_progress/done/cancelled`, edit/reassign/reopen, standalone tasks, `task_checklist_items` and `parent_task_id` (B58, B62); task on-time and cycle-time report (B65). Calendar page (personal + shared) aggregating tasks, follow-ups, event dates and date changes, with ICS export (O82, B87). Notification rules table (event → recipients → in-app channel) and notifications on lead/task assignment and stage change (O83, B38). Lead routing rules per department: manual, round-robin, least-open-leads (B38). Stage automation: on entering a stage create a task / notify / require a field (B32, B33). Generic internal requests with a chosen reviewer, plus an HR request type (leave/absence) (B36, B78).

**Phase 4: Communications and marketing.** `message_templates` (name, language, category, body, provider approval state) (O75); saved audiences built from customer filters and groups, respecting consent (O72); campaign sends of approved WhatsApp templates to an audience, queued through the job worker, gated by `WHATSAPP_ENABLED` and an owner switch (B28); per-campaign sent/delivered/read/failed aggregation from `messages.external_delivery` (O74); email channel (SMTP send + inbound webhook from the chosen provider) linking mail to customers (B23) and email campaigns (B29). **Decision needed:** email provider.

**Phase 5: Admin and security.** Store login success/failure and session list in `audit_events`, show "Access history" and "Sessions" to the owner (B104); editable brand settings (O77); file uploads with per-folder grants stored in a configured location (B90); scheduled `pg_dump` job with retention, a restore runbook and an owner page showing the last backup (B105); security headers in `next.config.ts`; RLS on `roles` (B106); per-integration API tokens for `/api/integration/v1/*` and an outbox delivery worker (O81). **Decisions needed:** file and backup storage location.

**Phase 6: JD operations and commission data.** Structured handover form (customer, order number, service, specification, quantity, date/time, location, approved price/discount, payment, special requirements) with a "return gaps to Sales" state (JD §4.4). Technical approval step per department, approver chosen by grant `operations.technical_approval` + department, with a manager-appointed alternate and no auto-approval (JD §4.2, §4.5). Flowers and Events quality checklists (JD §4.5). Material consumption, waste, damage and extra-cost log (JD §4.3, feeds E65). Training plan and competency tracking (JD §4.5). Daily and end-of-day status update (JD §6). `target_commission` on employee sales targets and the team-leader 50/50 split wired into `/me/commission` (JD §3.2–3.4). Commission query/dispute workflow (JD §3.5).

## 6. Out of scope here — moves to the ERP plan

Invoices and receipts, tax and e-invoicing, POS, cashier shifts, inventory, branches, product catalog, purchasing, accounting, payments, driver dispatch and settlement (OSOSS rows marked "Future ERP", Bitrix24 B16, B17, B96–B98). The CRM keeps only references and visibility fields to those records.

## 7. Decisions the client must make (Phase 8)

| ID | Decision | Unblocks |
|---|---|---|
| D10 / Q-16 | Which date assigns an invoice to a period (completion date vs day-25 cycle) | E13, E97, E98, month lock, period-tagged KPIs |
| Q-01 | Live GP-based commission vs JD draft tiers | E89–E96 |
| Q-17 | Explicit owner payroll approval vs live auto-Yes | E100, E102 |
| Q-20 | Action at the 8% / 7% margin bands | E106 |
| Q-21 | Month lock policy | E98, OF-2b |
| KPI | Weights, targets, threshold tables, 110/120% approval | E81–E87, activating KPI sets |
| JD §8 | Commissionable sales definition, cancellations, returns, deposits | Commission controls |
| — | Qualified lead definition | E67, conversion, new qualified opportunities |
| — | Email provider, file/backup storage | Phases 4, 5 |
