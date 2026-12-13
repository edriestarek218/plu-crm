# 08 — Acceptance Checklist

Checkable criteria for each milestone, topic and page. Each item names the evidence (test file, E2E scenario, screenshot pair or manual check) and the classification tag. Roles are the 12 seeded accounts (`db/seed.ts`); "all roles" = the role matrix E2E.

## 0. Global invariants (must hold after every milestone)

| # | Criterion | Evidence |
| --- | --- | --- |
| G-1 | All existing unit tests pass (`npx vitest run`, 57 tests today) and the 21 `*.integration.test.ts` files pass against PostgreSQL | CI |
| G-2 | Every route in `screenshots/capture-report.json` returns 200 for the same role and shows the same `h1` (or its agreed new label) | E2E role matrix |
| G-3 | A role without a grant gets `/denied` (or 403 for API) for every route outside its navigation; Studio routes 403 for all business roles | E2E negative matrix |
| G-4 | No salary/payroll data reaches any session without `owner.payroll:read` (UI, export file, API) | integration + export test |
| G-5 | No GP/cost column reaches a session without `finance.gross_profit:read` / `finance.costs:read` | integration + export test |
| G-6 | Sellers see only own leads/customers/follow-ups; managers department; owner all (A11) | `crm.integration.test.ts` + E2E (`sales@` vs `salesmanager@` vs `owner@`) |
| G-7 | No application code path sends a customer-facing message except `sendWhatsAppReply` with a human session | module-graph unit test |
| G-8 | No number is displayed for a metric whose rule awaits a decision (C10, Q-01, Q-07, Q-20); `PendingState` with the Q/D reference is shown instead | dashboard snapshot tests |
| G-9 | Protected technical grants (`studio`, `formula`, `finance.calculations`) cannot be added to any custom role | `studio-access.test.ts` + UI test |
| G-10 | Every write that changes ownership, approval, grants or money writes an audit/event row | integration |

## 1. Milestone 1 — Shell, design system, tables core

### Topic 1 Shell & navigation
- [ ] `visibleNavigation(session)` yields exactly today's link set per seeded role (snapshot test generated from current `layout.tsx`). PRESERVE
- [ ] Breadcrumb = Organisation › Group › Page on every page; record pages append the record title. IMPROVE
- [ ] Workspace switcher appears only for sessions with ≥ 2 visible groups; choosing a workspace filters the rail and never changes a 200/403 result. NEW
- [ ] Bell shows unread count equal to `notifications where read_at is null` for the user; popover marks read; `/crm/notifications` still works. IMPROVE
- [ ] `Ctrl/⌘+K` search returns customers, leads, tickets, conversations, invoices within the user's scope; a seller never sees another seller's lead in results. IMPROVE
- [ ] Rail hover-expand, pin cookie, mobile drawer, RTL mirroring, skip link behave as before (`owner-crm-leads-rtl.png`, `owner-crm-inbox-mobile.png` as reference). PRESERVE
- [ ] Profile popover: roles chips, language, pin, change password, sign out. IMPROVE

### Topic 2 Design system
- [ ] Single semantic token layer; legacy aliases resolve to the same colours (visual diff ≤ tolerance on 88 screenshots). IMPROVE
- [ ] Every page renders through `PageHeader` with eyebrow, h1, scope sentence, ≤ 1 primary action. IMPROVE
- [ ] `finance-nav`, `sales-nav`, `operations-nav` removed; tabs rendered by `PageHeader.tabs` with `aria-current`. IMPROVE
- [ ] Arabic renders for `/crm/leads`, `/crm/inbox`, `/owner/payroll`, `/finance/invoices` (headers, table headers, pills, empty states). IMPROVE
- [ ] axe: no critical violations on list, record, dashboard, three-pane templates. NEW
- [ ] `prefers-reduced-motion` still disables transitions. PRESERVE

### Topic 3 Data table core (on `/crm/leads`, `/crm/customers`, `/performance`, `/owner/month-end`)
- [ ] One search box per page; server filter form removed; URL carries `q`, `f.*`, `sort`, `page`, `view`. IMPROVE (X-01)
- [ ] Header shows sort, filter and menu icons with `title` + `aria-label`; `aria-sort` correct. NEW
- [ ] Typed filter popovers: text, enum (faceted counts), number range, date range (presets incl. "This cycle" only after C10), boolean, person. NEW
- [ ] Active filter chips removable; "Clear all" restores view defaults. NEW
- [ ] Column visibility, order, pinning, resizing persist in a saved view; the two legacy view mechanisms are merged with no data loss for existing `saved_views` rows. IMPROVE
- [ ] Selection + bulk bar present; bulk action rejects rows outside grant and reports per row. NEW
- [ ] Row menu actions are grant-filtered server-side. NEW
- [ ] Keyboard model (04 §6) passes a scripted E2E. NEW
- [ ] Skeleton, empty ("No leads match these filters." + Clear), error states render. NEW
- [ ] Mobile (390 px) card fallback shows id, title, status, primary date. NEW
- [ ] Rows returned for a given filter equal today's `list*` output for the equivalent parameters (parity integration test). PRESERVE

### M1 bug fixes
- [ ] Inbox directory preview shows latest non-internal message body (X-03). IMPROVE
- [ ] Handling-mode select offers only Unassigned / Human handling; `setHandlingMode('ai_handling'|'ai_copilot')` returns an error while `EXTRACTION_ONLY_MODE` is on (X-04). IMPROVE

## 2. Milestone 2 — Shared records, permissions, exchange

### Topic 4 Employees & access
- [ ] Members DT with filters role/department/status; member drawer tabs Profile · Roles · Placement · Sessions · Effective permissions (reuses `effectivePermissions`). IMPROVE
- [ ] Multi-role add/remove works (`addMemberRole`/`removeMemberRole`); landing follows first role as today. PRESERVE
- [ ] Role templates seeded: operations manager (Flowers approval), partner coordinator, marketing member, production manager, warehouse (H6). MISSING
- [ ] Department-scoped approval: a Flowers operations manager cannot verify an Events incident (D5/H7). MISSING
- [ ] Sensitive field groups hide lead finance values and seller notes from marketing (H4/G1). MISSING
- [ ] Access history lists every change (`accessAudit`). PRESERVE

### Topic 5 Customers & contacts
- [ ] Duplicate phone/email warning on create with candidate list (A13). MISSING
- [ ] Record layout with Activity · Leads · Conversations · Tickets · Tasks · Notes · Documents tabs all populated for a seeded customer. IMPROVE
- [ ] Archive hides by default, "Archived" filter shows. PRESERVE
- [ ] Export respects visibility scope and visible columns. IMPROVE

### Topic 6 Leads & pipeline
- [ ] Flowers and Events column sets switch with the Department filter. MISSING (A4/A5/A6/A8)
- [ ] Ids follow the approved prefix scheme; concurrency test creates 100 leads with unique sequential numbers per counter (A1/A3; A2 after Q-03/Q-12). MISSING
- [ ] Derived status matches the `02` §11.1 vocabulary for a table of 14 fixture leads (A7/A14). MISSING
- [ ] Follow-up outcome limited to B1 enum; evidence stored. IMPROVE
- [ ] Manager queue "follow-up date missing" lists only department leads (B3). MISSING
- [ ] Seller editing an assigned central lead changes only permitted fields; `change_events` written (A10). MISSING
- [ ] Verified-by-Finance panel is read-only and hidden without grant (C8). MISSING
- [ ] Events pipeline stages seeded (A9). MISSING
- [ ] Board move and table move produce identical `lead_stage_events`. PRESERVE

### Topic 9 Tickets
- [ ] DT adoption; counts strip filters; Board still works. IMPROVE
- [ ] Per-field Confirm sets `confirmed_by_human`; re-extraction keeps the value (unit on `applyExtraction`). IMPROVE
- [ ] Category selectable; custom-fields section renders values or is hidden. IMPROVE

### Topic 21 Data Exchange
- [ ] Exactly one Export control per list page; menu offers Excel/CSV × Selected/Filtered/All-visible × Visible/All-permitted columns × header profile. IMPROVE (X-02)
- [ ] Export file row count = table count for the same filter; columns = chosen set minus permission-hidden; CSV percent as points, XLSX fraction formatted, ids as text, formula prefix escaped. PRESERVE rules
- [ ] Legacy export URLs still download. PRESERVE
- [ ] Import wizard Upload → Map → Validate → Preview → Confirm over `stageImportAction`/`confirmImportAction`; cancel discards; 24 h expiry; quarantine rows downloadable. IMPROVE
- [ ] Finance workbook import through the wizard stores identical rows to the legacy upload (`phase07.integration.test.ts` parity). PRESERVE
- [ ] History shows all past jobs and batches. PRESERVE
- [ ] Profiles remain vendor-independent (no Ossos/WooCommerce code paths in profile matching). PRESERVE

## 3. Milestone 3 — WhatsApp extraction phase

### Topic 7 WhatsApp & communications
- [ ] Signed webhook payload posted twice → one message row; unsigned → 401/403; wrong `phone_number_id` ignored. PRESERVE
- [ ] Media messages create `message_attachments` rows with `storage_state`; unsupported transcription marked `unsupported`. NEW
- [ ] Thread shows day separators, provenance (recorded/delivered/read/failed), attachments or "media not retrieved". IMPROVE
- [ ] Composer: reply only when assignee; internal note always for `crm.notes:write`; >24 h template hint; no AI draft control. PRESERVE/NEW
- [ ] `/crm/channels` shows flag states; `AI_AUTO_REPLY_ENABLED` and `AI_COPILOT_ENABLED` read off. IMPROVE
- [ ] Directory filters (channel, department, assignee, priority, extraction state) query the server; segmented views scroll at narrow widths (X-12). IMPROVE
- [ ] Mobile three-step navigation at 390 px. IMPROVE

### Topic 8 AI extraction & human-assisted workflows
- [ ] Arabic fixture set (incl. "عايزه بوكيه بكره و الباقة الى ٥٠٠ جنيه", "بوكيه احمر", "أنا عايز اطلب اوردر") yields the expected fields/missing per schema. MISSING
- [ ] Each extracted field links to source message ids and carries confidence. MISSING
- [ ] Multi-message window: fields from earlier messages persist and later messages refine (dedupe by key, newest wins unless confirmed). MISSING
- [ ] Customer match states linked/exact/ambiguous/none; **no** `customers` insert by extraction (DB assertion). MISSING
- [ ] Suggested actions appear only with the target grant; applying calls existing services with the user's session and links the record. MISSING
- [ ] Edit creates a human snapshot version; history lists versions. MISSING
- [ ] Re-run extraction is idempotent for the same window and schema version. MISSING
- [ ] `dispatchPendingAiJob` auto-send branch unreachable (Forbidden under `EXTRACTION_ONLY_MODE`); `queueAiSuggestion` has no UI entry. PRESERVE (inert)
- [ ] Provider adapter (if enabled) validated against schema; failure falls back to rules and is recorded on the snapshot. APPROVAL (Groq)

## 4. Milestone 4 — Department modules

### Topic 10 Flowers Sales
- [ ] Flowers seller `/me` shows follow-ups due, open leads by A7 status, My Target (PendingState until C10), draft commission badge. IMPROVE/APPROVAL
- [ ] Invoice digits normalise to `#INV-26-####`; other formats flagged (Q-24). MISSING
- [ ] Order ↔ invoice link by number; verified amount visible read-only (C8). MISSING
- [ ] Order-accuracy log with preventable/attributable/verified → scoring band (D9). MISSING
- [ ] Task roster/standards/feed only if approved (D6–D8). APPROVAL

### Topic 11 Events Sales
- [ ] Central intake validates A8 fields; duplicate client+event date blocked with warning (A13). MISSING
- [ ] Round-robin assigns among active Events sellers; inactive skipped; manual override requires `crm.leads:assign` (A2). MISSING/APPROVAL
- [ ] Seller sees central lead only after routing (A2/A10). MISSING
- [ ] Closure fields on won events; handover completion metric (D11). MISSING
- [ ] Legacy 2024 import tagged (A12). MISSING

### Topic 12 Operations & production
- [ ] Incidents DT with refund flag; verify respects department (D1/D5). IMPROVE/MISSING
- [ ] Date changes conflict count unchanged (D2). PRESERVE
- [ ] Exceptions log per department with Arabic categories (D3). MISSING
- [ ] Monthly confirmations per manager feed owner lock (D4 → F3). MISSING
- [ ] Production evidence pages in Arabic; no costing fields (D12). MISSING

### Topic 13 Marketing
- [ ] `leadsForMarketing` select list contains no finance or notes fields (unit). MISSING
- [ ] Attribution queue → triage → verified with evidence and verifier (G1/G2). MISSING
- [ ] Campaign spend finance-verified flag; dashboard CAC/ROAS PendingState until both verified (G3/G7). MISSING
- [ ] Deliverables status vocabulary and manager approval (G5). MISSING
- [ ] Sellers see only own attribution rows. MISSING

### Topic 14 Partner Control
- [ ] Partner order auto-created from A5 collaboration flag; manual add exists (Q-23). MISSING/APPROVAL
- [ ] Three steps gated by role templates; closure automatic when all three complete (C11). MISSING
- [ ] Growth opportunities with stage/probability/expected vs realised (C12). MISSING

## 5. Milestone 5 — Finance, performance, owner

### Topic 15 Finance
- [ ] Invoice DT column groups; GP hidden without grant; Studio-governed columns still from `page_configs`. IMPROVE
- [ ] Exception priority HIGH/CHECK and action text per category (D13/D14). IMPROVE
- [ ] Missing-invoice statuses per C5; expected invoices sourced from lead invoice field. IMPROVE
- [ ] Signoff shows exception vocabulary; batch approval semantics per Q-17 once decided. APPROVAL
- [ ] Reporting period assignment: Oct-2026 cycle = 1–25 Oct; 26 Oct → Nov-2026; locked periods immutable (after Q-16). APPROVAL
- [ ] Chocolate totals & boxes/trays published and shown (C6). IMPROVE

#### Topic 15a Duplicate Resolution (added after D-1)
- [x] Every imported source row is preserved with sheet, row, batch, system and fingerprint; nothing is deleted or merged. IMPROVE
- [x] Copies sharing department + invoice number form a group shown side by side; differing fields (Lead ID, dates, revenue, direct costs, GP, provenance) are highlighted. IMPROVE
- [x] Finance (`finance.duplicates:resolve`) marks exactly one copy valid and the rest superseded or void, or records a note and leaves the group unresolved; reason (≥10 chars) and evidence are mandatory. IMPROVE
- [x] Full history: `invoice_duplicate_events` per copy and per group, plus `audit_events`; reopening keeps the history. IMPROVE
- [x] Unresolved or reopened groups block approval of every copy; void and superseded copies can never be approved. IMPROVE
- [x] Void and superseded copies are excluded from verified totals, finance counts, owner overview, target KPIs and the commission preview; payroll is imported, never derived from them. IMPROVE
- [x] Resolution supersedes any earlier approval; the valid copy needs a separate explicit finance approval afterwards. IMPROVE
- [x] Raw imported, excluded, blocked, eligible and verified totals are shown separately on the Duplicate resolution page. IMPROVE
- [x] EQ-FIN-DUP-001 unchanged; effective count + eligibility are a separate calculation recorded in approval snapshots. IMPROVE
- [x] Import matching by source fingerprint: reordered workbook and inserted rows change nothing; one changed single row is a revision (audited, approval superseded); a repeated number or a second stored copy is always a new copy, never an update. Tested. IMPROVE
- [x] Verified in isolated databases only (`plu_test`, `plu_e2e`); live untouched. IMPROVE
- [ ] Live migration `0022` + re-import of Flowers rows 426/428 executed after explicit approval, with backup and rollback (see `docs/finalization/DUPLICATE_RESOLUTION_LIVE_PLAN.md`). APPROVAL
- [ ] Finance decides the valid copy of #INV-26-2292 and #INV-26-2261 in the workflow with evidence (not by date alone). APPROVAL

### Topic 16 Targets, KPIs & performance
- [ ] Targets DT shows cycle; department vs individual sum warning (Q-15). IMPROVE/APPROVAL
- [ ] Seller "My Target" read-only (E2). MISSING
- [ ] Ramp fields affect achievement per rule (E5). MISSING
- [ ] Live KPI matrices loadable alongside draft; only `active` sets score (E8). APPROVAL
- [ ] Per-item evidence + two-step approval (E9); readiness board (E11); exceptional flag (E12). MISSING
- [ ] Scoring caps unchanged (`scoring.test.ts`). PRESERVE

### Topic 17 Commissions & incentives
- [ ] Policy table holds both draft tiers and live `Payout Rules`; only owner-activated policy computes (Q-01). APPROVAL
- [ ] Statement shows inputs, bands, multiplier, provenance; `payable=false` unless policy active and cycle locked. MISSING
- [ ] Employee visibility per Q-10. APPROVAL
- [ ] Reconciliation report (E14). MISSING

### Topic 18 Owner workspace
- [ ] Approvals queue lists pending targets, KPI transitions, exceptional KPI; each action routes to the existing service. IMPROVE
- [ ] Owner dashboard metrics resolve to registry entries with definition tooltips and drill-downs. IMPROVE
- [ ] Payroll results identical to engine tests after DT migration (F1). PRESERVE

### Topic 19 Month-end & payroll
- [ ] Closed-month lock requires department confirmations; unlock writes correction log (F3/F4; Q-21). MISSING/APPROVAL
- [ ] `monthLocked` and `incentiveVerified` come from lock and KPI approval, not imports. MISSING
- [ ] Cycle day setting (F5) in Settings; `periods.test.ts` extended. IMPROVE
- [ ] Safeguard 8 %/7 % flag behaviour per Q-20. APPROVAL

### Topic 20 Reports & analytics
- [ ] Every dashboard metric has a registry entry (definition, source, date basis, permission, drill-down). IMPROVE
- [ ] "n/a" rule for zero baseline preserved. PRESERVE
- [ ] Commission reconciliation and marketing dashboards present or PendingState. MISSING/APPROVAL

## 6. Milestone 6 — Studio & hardening

### Topic 22 Studio
- [ ] Studio pages restyled; all actions (draft, test, approve, publish, lock/unlock, columns) unchanged. PRESERVE
- [ ] Business roles get 403 on every `/studio/*` route and `formula`/`studio` API. PRESERVE

### Topic 23 Security, integrity, E2E
- [ ] CI runs unit + integration (PostgreSQL service) + E2E role matrix. NEW
- [ ] RLS policy exists for every new table; cross-tenant read returns zero rows (test). NEW
- [ ] Idempotency on all create forms (`IdempotencyField`) and webhook. PRESERVE
- [ ] Rate limiting on login unchanged. PRESERVE
- [ ] Export, extraction and approval permission tests green (G-4…G-10). NEW
- [ ] Backup/retention note for snapshots and attachments documented. NEW

## 7. Page acceptance index (quick reference to `02`)

| Route | Key acceptance |
| --- | --- |
| `/` | role sections gated; period control; registry tooltips |
| `/me/*` | own data only; PendingState for target/commission |
| `/crm/customers*` | duplicate warning; relations tabs; EXP scope |
| `/crm/leads*`, `/crm/pipeline` | department column sets; prefixed ids; derived status; scopes |
| `/crm/inbox*` | 05 §6 items 1–8 |
| `/crm/tickets*` | confirm fields; DT; category |
| `/sales/*` | orders↔invoices; evidence review; targets approve = owner |
| `/operations/*` | department-scoped verify/approve; new entities |
| `/finance/*` | DT groups; vocabularies; C10 after Q-16 |
| `/performance/*` | caps preserved; live matrices after E8 |
| `/owner/*` | payroll parity; lock workflow; approvals queue |
| `/admin/*`, `/settings/*` | templates; scoped approvals; brand/cycle settings |
| `/exchange/*` | wizard parity; unified export |
| `/studio/*` | unchanged behaviour; 403 for business roles |
| `/marketing/*`, `/partners/*` | new modules per 06 §7–§8 |
