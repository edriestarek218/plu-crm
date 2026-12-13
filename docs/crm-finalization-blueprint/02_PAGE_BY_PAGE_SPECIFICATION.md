# 02 — Page-by-Page Specification

Every route under `web/src/app/(app)/` inspected on 2026-12-08 (source read + live capture at 1440×900 as each seeded role; see `screenshots/capture-report.json`). Each page lists: route, current function, current layout and components, backend services and tables, grants, missing client requirements (06 IDs), broken or outdated interactions observed, what to preserve, required improvements, proposed final layout, acceptance criteria. Tags follow `01_PRODUCT_STRUCTURE.md` §1.

Conventions for proposed layouts: **PH** = shared `PageHeader` (eyebrow, h1, one-sentence scope, primary action, secondary actions, tabs) from `03_DESIGN_SYSTEM.md` §5.1; **DT** = shared `DataTable` from `04_TABLES_FILTERS_IMPORT_EXPORT.md`; **EXP** = unified Export menu; **IMP** = Import wizard; **Drawer** = right-side detail drawer.

Observed cross-cutting defects (referenced below as X-nn):

| ID | Observation (evidence) | Fix location |
| --- | --- | --- |
| X-01 | Two filter layers on list pages: a server-side filter form (Search/Status/Department/Pipeline + Apply) *and* the DataTable's own search + per-column filters (`screenshots/owner-crm-leads.png`). Users see two search boxes. | DT becomes the single filter surface; server form removed, URL state kept (04 §2). |
| X-02 | Export controls repeated: "Export CSV" + "Export XLSX" text links and a "CSV" button inside DT on the same page (leads, customers); finance invoices has "Export CSV" + "Export Excel" buttons; tickets/tasks/follow-ups/contacts have text links only. | Single EXP per page (04 §5). |
| X-03 | Inbox directory shows "No messages yet" for conversations that have messages (`owner-crm-inbox-conversation.png`). Cause: `crm/inbox.ts listInbox` reads `latest.rows`, but `currentDb().execute()` with postgres-js returns the row array directly, so `"rows" in latest` is false and the preview map stays empty. | `crm/inbox.ts` lines 238–244 (IMPROVE, milestone 1 bug fix). |
| X-04 | `HANDLING_MODES` select in the inbox context pane exposes "AI handling" (autonomous) and "AI copilot" even though live AI is disabled (`components/inbox/format.ts`, `setHandlingMode`). Contradicts the extraction-only phase. | Backend: reject `ai_handling`/`ai_copilot` in `setHandlingMode` while extraction-only is in force; UI: remove options (05 §2). |
| X-05 | Navigation is built from ~30 `if (hasGrant…)` branches in `layout.tsx`; groups are inferred from a `workspace` string; Arabic labels live in a hard-coded map inside `shell.tsx`. Breadcrumb shows only `Org / Current label` (no parent group). | Declarative `NAV_GROUPS` + message catalogue (03 §4). |
| X-06 | Global "Search" dialog only searches navigation labels ("Find a workspace"), not records. | Global record search (03 §4.5) backed by `record-search.tsx` + per-entity search services already present (`listCustomers`, `listLeads`, `listTickets`, `listInbox`). |
| X-07 | Notification bell is a plain link to `/crm/notifications`; no unread count, no dropdown. `notifications` table and `listNotifications` exist. | Notification centre popover (03 §4.6). |
| X-08 | Inconsistent page header styles: some pages use `text-4xl` display h1 with eyebrow (`Leads`, `Payroll`), finance pages add a tab strip (`finance-nav.tsx`), sales/operations use `sales-nav.tsx` / `operations-nav.tsx` with different markup. | Shared PH with optional tabs. |
| X-09 | `/settings/organization` h1 is "Reporting timezone" — the page has only one setting. Brand settings (`brand_settings` table: productName) have no UI. | Settings page gains sections (General, Brand, Reporting). |
| X-10 | Lead ids are `LD-#####` tenant-wide (`nextBusinessNumber`), not the client's `FL-<OWNER>-#####` / `EV-CENT-#####` (A1–A3). Legacy ids kept in `importedLeadId`. | A1/A3 counter per department+owner prefix (APPROVAL for exact prefix table, Q-03). |
| X-11 | Finance invoice grid shows raw status codes (`READY`) and header text "Imported / Calculated" prefixes per column (`owner-finance-invoices.png`) — correct but visually heavy. | DT with column groups and status pills. |
| X-12 | Mobile inbox (`owner-crm-inbox-mobile.png`) stacks panes; details pane becomes overlay (`InboxWorkspace`). Works; but directory filters overflow horizontally (tabs cut at "U…"). | Scrollable segmented control with overflow menu. |

---

## A. Shell-level pages

### A1. `/` — Role dashboard

- **Current function:** "Good day, {name}". Sections (in order): Attention items (counts of flagged invoices etc.), Customer activity (period/department/employee filter form → new customers, new leads, chart, recent activity), Sales, Customer service, Team performance, Authorized financial results. Each section hidden when the session lacks the grant (`platform.dashboard:read` for platform admin variant). Services: `analytics/metrics.ts`, `analytics/crm-activity.ts`, `analytics/team-activity.ts`, `analytics/change.ts describeChange` ("n/a" when previous = 0), `crm/customers.ts customerMetrics`, `crm/inbox.ts inboxMetrics`, `crm/tickets.ts ticketMetrics`, `crm/work.ts taskCounts`, `invoices.ts`.
- **Layout today:** `screenshots/owner-home.png`, `sales-home.png`, `finance-home.png`, `support-home.png`, `opsmanager-home.png`, `employee-home.png`, `tech-home.png`. Dark emerald "Customer and lead activity" card, white metric cards, attention list with amber count badges.
- **Grants:** section-level via `hasGrant` inside services.
- **Missing requirements:** role-specific KPIs (E6/E7), targets vs achievement (E1/E2), month-end readiness (E11) — see `06_ROLE_WORKSPACES.md` §10 for metric registry.
- **Broken/outdated:** none functionally. Period selector only drives three sections (stated in copy) — acceptable but should be visible as a page-level control.
- **Preserve:** section order rule (actions first, money last), "n/a" rule, grant-gated sections, "Absent is not zero".
- **Improve:** PH with period control in header; each metric card gets definition tooltip + drill-down link (registry in 06 §10); role-specific landing variants replace generic greeting (owner → `/owner` content merged; sales → targets + follow-up queue; support → inbox queue; ops → open incidents/date changes).
- **Proposed layout:**
  ```
  PH: eyebrow "Dashboard" · h1 "Good day, {name}" · [Period ▾] [Department ▾] [Employee ▾]
  Row 1  Attention items (full width, ≤ 6 chips with counts → links)
  Row 2  4 role metric cards (definition, period, drill-down)
  Row 3  Chart (left 2/3) · Recent activity / queue (right 1/3)
  Row 4  Team performance table (managers/owner only) — DT compact
  Row 5  Authorized financial results (finance/owner only)
  ```
- **Acceptance:** each visible metric has `title` + visible period line; no metric renders for a role lacking its grant (verified with the 12 seeded accounts); period change updates all period-bound sections; RTL renders mirrored.

### A2. `/login`, `/account/password`, `/denied`, `(app)/not-found`, `(app)/error`, `(app)/loading`

- **Current:** working; login has EN/AR toggles; rate limiting `blocked(bucket, 8, 60_000)`; forced password change (`mustChangePassword`); sessions revoked on change.
- **Tag:** PRESERVE. Restyle only; add brand `productName` from `brand_settings`.
- **Acceptance:** unchanged behaviour (existing `auth` tests), WCAG focus order.

---

## B. Work

### B1. `/me` — My Workspace (+ `/me/performance`, `/me/commission`, `/me/closed-deals`, `/me/monthly-results`)

- **Current function:** card grid of personal views: Profile, Customers, Leads, Deals, Closed Deals, Conversations, Tickets, Tasks, Follow-ups, Targets, Performance, Monthly Results, Commission, Work (`screenshots/sales-me.png`, `employee-me.png`). Counts from `crm/employee-workspace.ts employeeWorkspaceHome`. `/me/commission` uses `compensation/preview.ts buildCommissionPreview` with `crm/commission.ts DRAFT_COMMISSION_TIERS` (draft JD tiers; "Blocked by missing data", "What-if calculator"). `/me/performance` shows `myPerformanceSnapshot` + current workload. `/me/monthly-results` is a placeholder (1 KB).
- **Grants:** session employee id; `performance.scorecards:read` for `/me/performance`.
- **Missing:** E2 "My Target" table + cycle (seller sees own published target); E15 eligibility flag; Q-10 (when an employee sees computed commission).
- **Broken/outdated:** cards link to list pages that are *not* filtered to "mine" unless the page supports a `view=mine` param (tasks/follow-ups do; customers/leads rely on `leadScope` own). `/me/monthly-results` is empty — honest "pending" copy exists.
- **Preserve:** draft-only commission preview; never shows payable amounts (policyState draft); server-side scoping.
- **Improve:** convert to a true personal dashboard (06 §9.9): target vs verified sales (when C10 resolved), follow-ups due today, open tasks, assigned conversations, closed deals this cycle; cards link to `?view=mine`.
- **Tag:** IMPROVE (layout), APPROVAL (E2 figures Q-07, Q-10 visibility, commission policy Q-01).
- **Acceptance:** an employee sees only own records (test with `sales@plu.local` vs `salesmanager@plu.local`); commission page shows "draft — pending Q-01/C10" badge and no payable total until approval flags flip.

### B2. `/crm/my-work` — My Work

- **Current:** `crm/work.ts myWork` → overdue/today/upcoming follow-ups and open tasks; `completeTaskAction` (`crm.tasks:write`, optimistic version). Screenshots `owner-crm-my-work.png`, `sales-crm-my-work.png`.
- **Missing:** B2 overdue vocabulary ("OVERDUE FOLLOW-UP", action text), B3 manager "follow-up date missing" queue.
- **Preserve:** queue logic, version-checked completion.
- **Improve:** merge into `/me` home as the first section; manager variant adds B3 queue filtered by `leadScope` department.
- **Acceptance:** a follow-up due yesterday shows "Overdue" badge; completing a task twice returns a version conflict message, not a silent success.

### B3. `/crm/notifications`

- **Current:** list with `markNotificationReadAction`; bell in top bar links here.
- **Improve:** becomes the full-page view behind the notification centre popover (03 §4.6); PRESERVE read-marking.

---

## C. Customers

### C1. `/crm/customers` — Customers list

- **Current:** server filter form + DT (`viewKey "crm.customers"`), saved views, CSV in DT + "Export CSV/XLSX" links (`/crm/customers/export`), "Create customer", "Import" link to exchange when `import:commit`. Services `listCustomers`, `customerMetrics`, `customerVisibility` (own/department/all via `seesAllCustomers`). Screenshot `owner-crm-customers.png`, `owner-crm-customers-full.png`.
- **Grants:** `crm.customers:read/write/export`, `import:commit`.
- **Missing:** A13 duplicate detection (phone/email normalised columns exist: `phoneNormalized`, `emailNormalized`); A12 legacy import tag.
- **Broken/outdated:** X-01, X-02.
- **Preserve:** visibility scoping, saved views, archive instead of delete.
- **Proposed layout:** PH ("Customers", count, [Create customer] primary, EXP, IMP) → DT with columns: Name, Kind, Phone, Email, Department, Assigned, Source, Status, Last activity, Open leads, Tags; row menu: Open, Edit, Add note, New lead, New conversation, Archive. Drawer shows summary + timeline.
- **Acceptance:** one search box; column filters apply server-side through `listCustomers` query params; export respects current filter and visible columns; duplicate warning on create when normalised phone/email matches.

### C2. `/crm/customers/new`, `/crm/customers/[id]`

- **Current:** `customer-form.tsx`; detail page with header, edit form, custom fields (`field_values`), contacts (`saveContactAction`), notes (`crm.notes`), external references (`addReferenceAction` → `customer_external_refs`), related leads/tasks/follow-ups/conversations/tickets (`conversationsForCustomer`, `ticketsForCustomer`, `tasksForCustomer`, `followUpsForCustomer`), activity (`crm.activity:read`), archive (`crm.customers:archive`).
- **Missing:** Q-22 pure-website orders flag (APPROVAL), A12 legacy tag.
- **Improve:** two-column record layout (03 §5.4): left = details + custom fields; right = timeline tabs (Activity · Leads · Conversations · Tickets · Tasks · Notes · Documents). "Create lead from customer" pre-fills department.
- **Acceptance:** all seven relation panels render for a customer with data; archiving hides from default list but keeps record reachable via "Archived" filter.

### C3. `/crm/contacts`

- **Current:** plain table, archive action, export link; `listContacts`, `saveContact`.
- **Improve:** DT + EXP; inline edit for phone/email; link to parent customer.
- **Tag:** IMPROVE.

---

## D. Sales

### D1. `/crm/leads` — Leads table

- **Current:** server filter form (Search, Status, Department, Pipeline, Archived) + DT with saved views + "Remember these filters" (`saveViewAction` → `crm/views.ts loadSavedView`), Table/Board toggle, Create lead, Empty template (`/exchange/template?dataset=lead`), Export CSV/XLSX. Columns: Lead ID, Title, Customer, Stage, Status, Source, Priority, Estimated value, … Services `listLeads` (`MAX_PAGE_SIZE`), `leadChoices`, `leadScope` own/department/tenant. Screenshots `owner-crm-leads.png`, `owner-crm-leads-rtl.png`, `marketing-crm-leads.png` (marketing sees leads but limited fields — G1).
- **Grants:** `crm.leads:read/write/export/department/tenant`, `crm.pipeline:read`.
- **Missing:** A1/A3 prefixed ids (X-10); A4 Flowers fields (channel enum 10 values, source note, campaign id, invoice number, order date, sales-assistance evidence, Google-review evidence); A5 four attachment flags; A6 order type; A7 derived status vocabulary; A8 Events fields (requirement, confirmed event date, external/internal, execution owner, self-generated + origin evidence, location, campaign); A13 duplicate warning; A14 colour map; B3 manager queue.
- **Broken/outdated:** X-01, X-02; two saved-view mechanisms (`saved_views` via `crm/views.ts` for filters and via `table-views.ts` for layout) — consolidate into one saved view that stores both.
- **Preserve:** `leadScope`, `lead_counters` uniqueness, `importedLeadId`, Table/Board toggle, pipeline-as-department-filter rule ("One lead is one record").
- **Proposed layout:** PH ("Leads", count, Table|Board segmented, [Create lead], EXP, IMP) → DT with department-aware column sets (Flowers set / Events set / common) chosen by the Department filter; status pill colours per A14; row menu: Open, Record follow-up, Move stage, Assign, Create task, Archive. Drawer: lead summary + verified invoice values (C8) + follow-up history.
- **Acceptance:** one filter surface; Flowers column set shows the A4/A5/A6 fields once added; A7 status derives from invoice presence/order date/follow-ups and matches `02_WORKBOOK…` §11.1 vocabulary; a seller sees only own leads; manager sees department; owner all (A11 integration test run with DB).

### D2. `/crm/leads/new`, `/crm/leads/[id]`

- **Current:** create form (`createLeadAction`); detail with edit form, custom fields, stage move (`moveLeadStageAction`), record follow-up (`recordFollowUpAction` insert-only), create task, archive. Documents via `crm/documents.ts` (`document_references`).
- **Missing:** A2 round-robin owner assignment for Events central leads (APPROVAL for roster Q-12); A10 field-level edit rights for sellers on central leads; B1 outcome enum + evidence field on follow-ups; C8 verified values read-only panel (join `sales_invoices.crmLeadId` / invoice number).
- **Improve:** record layout (03 §5.4); department-specific form sections; follow-up timeline with outcome pills; "Verified by Finance" panel reads `current_calculations` for linked invoices (read-only, requires `finance.gross_profit:read` for GP; otherwise shows amount only).
- **Acceptance:** follow-up outcome must be one of the B1 enum values; editing a central lead as a seller changes only permitted fields (A10) and writes `change_events`; verified panel never editable.

### D3. `/crm/pipeline` — Board

- **Current:** `pipeline-board.tsx` columns per stage, `moveLeadStageAction`, pipeline selector. Screenshot `owner-crm-pipeline.png` ("Default pipeline").
- **Missing:** A9 Events stages seeded (New / Follow-up / Proposal-Quote / Won / Lost) — pipelines are configurable but no Events seed exists in `db/seed.ts` beyond default.
- **Improve:** drag with keyboard alternative (already form-based move — keep as fallback), stage totals (count + estimated value, flagged "not verified revenue").
- **Tag:** IMPROVE; A9 seed = MISSING (data task, needs owner confirmation of stage names — listed in `02_WORKBOOK…` §11.1).

### D4. `/crm/follow-ups`, `/crm/tasks`

- **Current:** plain tables with view params (`mine`, `due`, …), `createTaskAction`, `completeTaskAction`, export links (`crm.followups:export`, `crm.tasks:export`).
- **Improve:** DT + EXP; B1 outcome column; B2 overdue badge; manager department view.
- **Tag:** IMPROVE.

### D5. `/sales` — Sales operations home

- **Current:** `salesOverview(session, department)` cards (orders, evidence pending, handovers, targets) + `sales-nav.tsx` links. Screenshots `owner-sales.png`, `salesmanager-sales.png`, `owner-sales-full.png`.
- **Improve:** becomes the Sales manager dashboard (06 §10.3): department target vs verified sales (C10 gate), follow-up compliance, pending evidence reviews, handover completion, incident cap warnings.
- **Tag:** IMPROVE (APPROVAL for target numbers Q-07/Q-15).

### D6. `/sales/orders` — Order references

- **Current:** `recordOrderAction` → `sales/operations.ts recordExternalOrder` (idempotent, `matchCustomerReference`, outbox event), list by department (`ownScope`). Table columns: external source, external id, department, lead, customer, amount, state.
- **Missing:** A4 invoice digits → `#INV-26-####` normalisation (Q-24 for other formats); C9 state machine (SELLER ENTRY → MANAGER VERIFIED → FINANCE VERIFIED → FINANCIALLY COMPLETED) is partially reflected in `reviewState` on invoices but not on orders.
- **Improve:** DT; link order ↔ invoice when numbers match (C8); state pills per C9 once approved.
- **Tag:** IMPROVE; C9 = APPROVAL (Q-17).

### D7. `/sales/evidence`, `/sales/handover`

- **Current:** record evidence (`operational_evidence`, kinds per department), review (`reviewEvidence` outcome accepted/rejected with `sales.evidence:write` + department/tenant lead scope), handover log (`operational_handovers`). Screenshots `owner-sales-evidence.png`, `owner-sales-handover.png`.
- **Missing:** D11 Events closure fields (handover checklist, closure date, client confirmation), D10 attendance source (Blocked — no source in files beyond feed).
- **Improve:** DT with attachment preview (documents), review drawer with accept/reject + reason.
- **Tag:** IMPROVE; D11 MISSING; D10 BLOCKED.

### D8. `/sales/targets` — Targets

- **Current:** `saveTargetAction` (scope employee/department, month, amount, currency), `approveTargetAction` (`sales.targets:approve` — owner only per `TENANT_GRANTS`), list. Screenshots `owner-sales-targets.png`, `salesmanager-sales-targets.png`.
- **Missing:** E1 period = payroll cycle (26th→25th) label; E2 seller "My Target" read view; E5 ramp fields (`ramp_start`, `ramp_months`, `ramp_percent`); department vs individual sum warning (Flowers 900k vs 750k, Q-15).
- **Preserve:** approval grant separation, version-checked approve.
- **Improve:** DT with cycle column; "sum of individual ≠ department" warning (informational, APPROVAL Q-15); approve from row menu.
- **Acceptance:** a sales manager can create but not approve; the owner's approve records `approvedBy/At`; seller sees only own approved targets on `/me`.

---

## E. Service

### E1. `/crm/inbox` — Unified inbox (three-pane)

- **Current:** `InboxWorkspace` (directory · thread · context). Directory: search, views (Active, Mine, Unassigned, AI, Waiting, Unread, Resolved, All), channel/priority selects, rows with unread badge + preview (X-03 bug). Thread: messages with sender/time/provenance, `message-composer.tsx` (reply, internal note checkbox, "Record reply" when WhatsApp manual send disabled). Context: Customer (channel, priority, status, assignee, handling), Ownership (Release/Resolve/Transfer/Handling mode/Status), Link a customer, Tickets (create ticket, create lead), Tasks, History, "Open full conversation page". Grants listed in page: `crm.conversations:write/assign/resolve/tenant`, `crm.messages:write`, `crm.tickets:write`, `crm.leads:write`. Screenshots `owner-crm-inbox.png`, `owner-crm-inbox-conversation.png`, `support-crm-inbox.png`, `owner-crm-inbox-mobile.png`.
- **Services:** `crm/inbox.ts` (scope, claim/transfer/release, take over, status, handling mode, reads, notifications), `crm/whatsapp.ts` (`receiveWhatsAppWebhook`, `sendWhatsAppReply` gated by `WHATSAPP_ENABLED`+`WHATSAPP_MANUAL_REPLY_ENABLED`), `crm/whatsapp-tickets.ts` (`processInboundWhatsAppTicket` → heuristic `extractRequirements`, ticket create/update, provenance rows), `crm/ai-handling.ts` (fake adapter; `queueAiSuggestion`/`dispatchPendingAiJob` have no callers).
- **Missing (per request §8):** right panel has no extracted fields, missing-information list, summary, source evidence, suggested actions, duplicate/ambiguous-match handling; no per-message "extraction source" marker; no review/correct/confirm controls; attachments not rendered (`message_attachments` exists).
- **Broken/outdated:** X-03 (preview), X-04 (AI modes exposed), X-12 (mobile filter overflow). The "AI" directory view filters by `handlingMode in (ai_*)` — meaningless in extraction-only phase.
- **Preserve:** ownership model (`assignmentVersion`, claim/transfer/release/take-over, `canReplyToConversation` = assignee only), `recordMessage` provenance, `conversation_reads` unread logic, 24-hour template rule messaging in `describeSendError`, webhook signature verification, idempotent `externalRef` dedupe, `conversation_counters` numbering `CN-#####`.
- **Proposed layout:** see `05_WHATSAPP_AI_EXTRACTION.md` §5 (full wireframe). Summary:
  ```
  Left 300px   search · segmented views (Active | Mine | Unassigned | Waiting | Unread | Resolved | All) · filters icon (channel, department, assignee, priority, extraction state) · rows: name, preview, time, unread, dept chip, extraction chip
  Centre flex  header (customer, CN number, channel state, assignee, status) · message log grouped by day with attachments · composer (reply / internal note toggle, template hint when >24h) 
  Right 360px  tabs: Identity · CRM · Extraction · Actions
               Identity: wa_id, phone normalised, profile name, trusted-sender state, link/unlink customer
               CRM: customer card, open leads, tickets, tasks, last invoice (if finance grant)
               Extraction: latest snapshot (schema, fields with confidence + source message), missing fields, summary, versions, [Edit] [Confirm fields]
               Actions: Create lead · Create ticket · Update customer · Schedule follow-up (each pre-filled, opens drawer, requires grant) · Route to department
  ```
- **Acceptance:** preview shows latest non-internal message; no AI mode selectable; extraction tab shows "No extraction yet" honestly when `extractionStatus = none`; every action button hidden *and* server-rejected without its grant; mobile: directory → thread → details as three steps with back control.

### E2. `/crm/inbox/[id]` — Full conversation page

- **Current:** same data as centre+context but as a page; `recordMessageAction`, `sendWhatsAppReplyAction` (`crm.messages:write`, assignee only), `addServiceNoteAction`.
- **Improve:** keep as deep-link target (notifications, tickets) using the same components as E1; PRESERVE actions.

### E3. `/crm/inbox/new` — Record a conversation

- **Current:** manual conversation creation for non-connected channels (`createConversation`), customer picker (`record-search.tsx`).
- **Tag:** PRESERVE (restyle as drawer from E1 header).

### E4. `/crm/tickets`, `/crm/tickets/new`, `/crm/tickets/[id]`

- **Current:** list (server filter form: Search/View/Status/Priority; status counts line; Board link; Create; Empty template; Export CSV), `ticket-board.tsx`, detail with "WhatsApp request details" (requirementsJson, missingFieldsJson, "Still needed: …"), custom fields, internal notes, history (`ticket_events` incl. `extraction` kind), right rail: customer, status/priority/assigned/due/resolution/reopen form, conversations, create related task. Screenshots `owner-crm-tickets.png`, `owner-crm-ticket-detail.png` (TK-00002 from real inbound Arabic message "أنا عايز اطلب اوردر" → `request_type: bouquet`, missing delivery_date/city/budget).
- **Services:** `crm/tickets.ts` (scope own/department/tenant, catalog, CRUD with version, notes, links, metrics), `crm/whatsapp-tickets.ts`.
- **Missing:** confirm-field control (`ticket_field_provenance.confirmedByHuman` exists but no UI sets it); category picker (`ticket_categories` exists; detail form lacks category); SLA/due defaults; department routing from intent (05 §3.5).
- **Broken/outdated:** X-01, X-02; "Custom fields" section renders dataset labels ("Subject:", "Ticket number:") with empty values — field config bug or missing `field_values` (IMPROVE).
- **Preserve:** `TK-#####` numbering, extraction never clobbers human-confirmed data (`applyExtraction` honours `confirmedByHuman`), version-checked `updateTicket`, event history.
- **Proposed layout:** PH ("Tickets", counts strip as segmented filter, Table|Board, [Create ticket], EXP) → DT (Ticket, Subject, Customer, Category, Department, Assignee, Priority, Status, Extraction, Due, Updated). Detail: record layout with "Extracted request" card showing field, value, source (rules/AI/human), confidence, [Confirm] per field, missing list with "Ask customer" copy suggestion (human sends).
- **Acceptance:** confirming a field sets `confirmedByHuman = true` and later re-extraction leaves it unchanged (unit test on `applyExtraction`); category filter works; export respects scope.

### E5. `/crm/channels`

- **Current:** channel list with connection state (`connectionLabel`), WhatsApp readiness flags. Screenshot `owner-crm-channels.png`.
- **Improve:** move under Settings group; show flag states (`WHATSAPP_RECEIVE_ENABLED`, `WHATSAPP_MANUAL_REPLY_ENABLED`, `AI_EXTRACTION_ENABLED`, `AI_AUTO_REPLY_ENABLED` = must read **off**) read-only with explanation; PRESERVE.

---

## F. Operations

### F1. `/operations` — Operations control

- **Current:** `operationsOverview` cards (open incidents, pending verification, pending date changes, conflicts), `operations-nav.tsx`. `operations.incidents:tenant` gates org-wide view. Screenshots `owner-operations.png`, `opsmanager-operations.png`, `opsmember-home.png`.
- **Missing:** D3 exception log entity (per-department categories, Arabic labels), D4 monthly confirmation/sign-off checklist feeding month lock (F3), D9 order-accuracy log, D12 production evidence (Arabic UI, W31), D13 floristry KPI/waste feed (OUT OF SCOPE for costing; evidence capture only).
- **Improve:** operations dashboard (06 §10.5); new sub-routes `/operations/exceptions` (D3), `/operations/confirmations` (D4), `/operations/production` (D12) — MISSING, sequence in 07 topic 12.

### F2. `/operations/incidents`

- **Current:** `recordIncidentAction` (lead ref, department, severity, financialImpact, description), `verifyIncidentAction` (`operations.incidents:verify`, version), list. Incident severity feeds `performance/scoring.ts incidentCap` (Major → 70, Critical → 0). Screenshots `owner-operations-incidents.png`, `opsmanager-operations-incidents.png`.
- **Missing:** D1 refund flag (financialImpact exists; explicit refund boolean absent); Q-11 employee visibility of own incidents (APPROVAL).
- **Preserve:** verify step, scoring cap link.
- **Improve:** DT; severity pills; link to employee scorecard.

### F3. `/operations/date-changes`

- **Current:** `requestDateChangeAction`, `decideDateChangeAction` (`operations.date_changes:approve`), conflict check against won Events on the date (D2 implemented in `control.ts`). Screenshot `opsmember-operations-date-changes.png`.
- **Preserve:** D2 conflict count, approval separation.
- **Improve:** DT; calendar glance of the target date's load (OPTIONAL).

---

## G. Finance

### G1. `/finance` — Finance home

- **Current:** `financeOverview` cards + `finance-nav.tsx` tabs (Home, Invoice ledger, Review queue, Approvals, Trends). Screenshots `owner-finance.png`, `finance-finance.png`, `owner-finance-full.png`.
- **Improve:** Finance dashboard (06 §10.2) with: invoices in period, exceptions by category, pending approvals, missing-invoice statuses, reconciliation mismatches, chocolate lines; period selector honours payroll cycle once C10 is approved (until then shows calendar month with "cycle assignment pending" note).

### G2. `/finance/invoices` — Sales invoices ledger

- **Current:** `invoice-grid.tsx` (search, All/Flowers/Events segmented, status select, sort select, Export CSV/Excel, Columns, Add column, Choose workbook upload → `importAction`/`commitImportAction` with `import:commit`), column manager via `server/columns.ts` + `page_configs`, horizontal invoice rows with Imported/Calculated/Manual groups, exception column from published formula. 442 invoices in demo. Screenshot `owner-finance-invoices.png`, `finance-finance-invoices.png`.
- **Services:** `server/invoices.ts`, `server/import-workbook.ts`, `formula/engine.ts` (published EQ: duplicate count, calculated GP, exception/review), `current_calculations`.
- **Grants:** `finance.invoices:read/write/export`, `finance.costs`, `finance.gross_profit`, `import:commit`.
- **Missing:** C10 `reportingPeriod` assignment (APPROVAL Q-16); C8 link to lead by invoice number display.
- **Preserve (verified C1–C3):** import mapping, manual fields preserved on re-import (D3), published equations, duplicate detection, Studio-governed columns, `calculation_period_locks` respected.
- **Improve:** migrate grid to shared DT with column groups (Imported | Calculated | Manual) and pinned Invoice/Department; EXP replaces two buttons; IMP replaces inline upload (same `importAction` backend); status pills (READY / MISSING LEAD ID / DUPLICATE INVOICE / INCOMPLETE DIRECT COSTS / NEGATIVE GP — REVIEW).
- **Acceptance:** exported Excel equals filtered rows and visible columns; import preview → confirm path identical in result to today's `commitImportAction` (integration test `phase07`); GP column hidden for sessions without `finance.gross_profit:read`.

### G3. `/finance/invoices/[id]`

- **Current:** sections Invoice information, Revenue breakdown, Cost breakdown & GP (`saveCostsAction` for manual delivery/other expenses, `finance.costs:write`), Related exceptions, Approval history (`reviewInvoiceAction`, `finance.review:write`/`finance.approval:write`), Activity. Screenshot `owner-finance-invoice-detail.png`.
- **Preserve:** all. **Improve:** record layout; show linked lead (C8) and reporting period (C10, pending).

### G4. `/finance/exceptions`

- **Current:** `listExceptions` (status/category), `assignExceptionAction`, `resolveExceptionAction` (version). Screenshot `owner-finance-exceptions.png`.
- **Missing:** C4 priority HIGH/CHECK rule (D14) and action text per category incl. duplicates (D13); Q-17 approval semantics.
- **Improve:** DT with priority column; resolve drawer with required note.
- **Tag:** IMPROVE + APPROVAL (Q-17).

### G5. `/finance/missing-invoices`, `/finance/reconciliation`

- **Current:** `listExpected`, `rebuildReconciliationAction`, `resolveReconciliationAction`, `listReconciliationDetailed(state)`. Screenshots `owner-finance-missing-invoices.png`, `owner-finance-reconciliation.png`.
- **Missing:** C5 status list (WAITING OSSOS UPLOAD / MATCHED — AUTO APPROVED / MISMATCH — REVIEW / DUPLICATE) and sourcing expected invoices from CRM leads' invoice field rather than an import.
- **Tag:** IMPROVE (statuses) + depends on A4 invoice field.

### G6. `/finance/signoff`

- **Current:** `reviewInvoiceAction` per invoice, approval history, exception list (MISSING OSOSS INVOICE / MISSING OSOSS LEAD ID / LEAD ID MISMATCH / SALES / OSOSS REVENUE MISMATCH vocabulary from `02` §11.1 not yet displayed). Screenshot `owner-finance-signoff.png`, `owner-finance-signoff-full.png`.
- **Missing:** C7 implicit approval on reviewed batch (APPROVAL Q-17).
- **Tag:** APPROVAL; UI restyle only until decided.

### G7. `/finance/chocolate`

- **Current:** `listChocolate` lines. Missing C6 published line total & boxes/trays regex (D6 follow-up, D19 Arabic/English). Tag: IMPROVE (Studio publish task, TECHNICAL_ROLE).

### G8. `/finance/reports` — Trends

- **Current:** charts from `analytics/metrics.ts` + `analytics/periods.ts`; "Current calculation snapshot". `finance.analytics:read`.
- **Improve:** metric registry definitions (06 §10); cycle periods after C10. Tag: IMPROVE.

---

## H. People & performance

### H1. `/admin/access` — Employees and access

- **Current:** seat count ("11 of 15 active seats"), member table (name, login, roles, department·manager, status, Suspend/Manage), Manage disclosure with profile edit, add/remove role (multi-role supported), placement (department/team/manager), reset access, end sessions; Roles list with permission counts, clone/custom role (grants limited to the actor's own), Teams; Access history (`accessAudit`). Screenshot `owner-admin-access-full.png`, `owner-admin-access.png`.
- **Services:** `admin/directory.ts`; escalation to technical grants blocked (H3 PRESERVE).
- **Missing:** H4 sensitive field groups (lead finance values, notes) per `04` §6.3; H6 role templates (production manager, partner coordination, warehouse, marketing member); D5/H7 department-scoped approval grants; H5 employee attributes (active dates, ownership control — migration 0019 partially).
- **Improve:** DT for members with filters (role, department, status); member drawer with tabs (Profile · Roles · Placement · Sessions · Effective permissions); role editor as permission matrix grouped by module with "inherited from template" markers.
- **Acceptance:** custom role cannot gain `studio`/`formula`/`finance.calculations` (existing `studio-access.test.ts` + new UI test); every grant change writes `audit_events`.

### H2. `/admin/supervision`

- **Current:** assigned conversations, ownership events in period, open leads, open tasks across the org (`crm.conversations:tenant` or `organization.users:read`). Screenshot `owner-admin-supervision.png`.
- **Improve:** fold into People dashboard; DT lists. Tag: IMPROVE.

### H3. `/performance` — Scorecards, `/performance/[employeeId]`

- **Current:** DT of employees with scorecard (`scoring.ts scoreCard`: achievement capped 100 %, coverage, incident cap), commission preview column (draft), detail page with `recordSnapshotAction`/`reviewSnapshotAction` (`performance.scorecards:write`), history. Screenshots `owner-performance.png`, `salesmanager-performance.png`, `owner-performance-full.png`.
- **Missing:** E6/E7 metric additions (need A5 fields, C8 values), E9 per-item evidence + two-step approval, E11 readiness board, E12 exceptional-only flag per KPI.
- **Preserve:** cap rules, department scoping, snapshot/review split.
- **Tag:** IMPROVE; weights APPROVAL (Q-06).

### H4. `/performance/kpis`, `/performance/kpis/[id]`

- **Current:** KPI sets with statuses draft/in_review/approved/active/retired (`kpis.ts`), `loadDraftKpisAction` loads `DRAFT_KPI_SETS` from the 3 Dec JD draft, items editor, versions, workflow history. Screenshots `owner-performance-kpis.png`.
- **Missing/APPROVAL:** E8 load live `Backend KPI Matrix/Thresholds — LIVE` (W30) alongside draft; E10 base per role (1,500/750/500/300) — engine exists; E13 reward bands.
- **Preserve:** workflow states; drafts never score payroll until `active`.

---

## I. Owner

### I1. `/owner` — Executive overview

- **Current:** `ownerOverview`: latest verified revenue, invoice ledger counts, people counts, target progress, charts "Imported target and verified revenue", "Invoice calculation status" donut, payroll by month, month-end by department. Screenshot `owner-owner.png`.
- **Improve:** Owner dashboard (06 §10.1) with honest "pending approval" states for commission/cycle metrics. Tag: IMPROVE.

### I2. `/owner/month-end`

- **Current:** DT over `owner_month_end_rows` (imported from `Owner Month-End — LIVE` via `migrate-live-workbooks.ts`), filters month/department.
- **Missing:** F2 compute from CRM data (after C10) with 8 %/7 % safeguard (Q-20); F3 Closed-months lock workflow (`monthLocked` input to payroll); F4 correction log.
- **Tag:** IMPROVE + APPROVAL (Q-20, Q-21).

### I3. `/owner/payroll`

- **Current:** `payroll-board.tsx`: summary cards, month chips with readiness, filters (employee/department/status), rows with salary, final pay, status chain (EQ-PAY-LIVE), Edit drawer (`updateOwnerPayrollEntry`, `owner.payroll:write`). Screenshot `owner-owner-payroll.png`.
- **Preserve (F1, F6 verified):** formula, status chain, owner-only grant, salaries never exposed to finance roles.
- **Improve:** DT (keeps board semantics); transfer reference capture per row; F5 cycle settings link. Tag: IMPROVE.

---

## J. Settings & platform

### J1. `/settings/organization`

- **Current:** reporting timezone only (`saveTimezoneAction`). X-09.
- **Improve:** sections General (name, product name from `brand_settings`), Reporting (timezone, payroll cycle day — F5, APPROVAL C10), Channels link, Data exchange link. Tag: IMPROVE.

### J2. `/exchange`, `/exchange/import`, `/exchange/export`, `/exchange/profiles`, `/exchange/history`

- **Current:** hub cards; import = dataset select (sales_invoice, customer, contact, lead, task, follow_up) + profile + file → `stageImportAction` → preview (accepted/rejected rows, summary) → `confirmImportAction`/`cancelImportAction`; export = format/department/date/profile form → `/exchange/export/file`; profiles editor (`saveProfileAction`, versioned, vendor-independent header mapping); history of jobs. Screenshots `owner-exchange*.png`.
- **Preserve:** staging → preview → confirm, 24 h expiry, quarantine rows, profile versions, percentage/formula-escape rules.
- **Improve:** IMP wizard UI (Upload → Map → Validate → Preview → Confirm) reusing the same actions; EXP menu on every list page calls the same export service with scope (selected/filtered/all) and columns (04 §5). Tag: IMPROVE.

### J3. `/admin/operations` — Background jobs

- **Current:** job list + `enqueueJobAction` (`formula:publish` etc.). PRESERVE; move under Settings.

### J4. `/studio/columns`, `/studio/equations`, `/studio/equations/[key]`, `/studio/coverage`

- **Current:** column manager (datasets, fields, grid preview, history), equation studio (published equations, discovered skeletons, drafts, locked date ranges, test cases, impact preview, approve/publish), coverage report (unresolved business rules). TECHNICAL_ROLE only. Screenshots `tech-studio-*.png`.
- **Tag:** PRESERVE (H3). Restyle with shared shell only; no business-role exposure.

---

## K. Pages that do not exist yet (MISSING modules)

| Proposed route | Requirement | Spec location |
| --- | --- | --- |
| `/marketing` (dashboard), `/marketing/attribution`, `/marketing/campaigns`, `/marketing/deliverables` | G1–G7 | 06 §9.7, 07 topic 13 |
| `/partners`, `/partners/orders`, `/partners/opportunities` | C11, C12 | 06 §9.8, 07 topic 14 |
| `/operations/exceptions`, `/operations/confirmations`, `/operations/production` | D3, D4, D12 | 07 topic 12 |
| `/owner/closed-months`, `/owner/corrections` | F3, F4 | 07 topic 19 |
| `/reports/commission-reconciliation` | E14 | 07 topic 20 (after Q-01) |
| `/crm/inbox` Extraction tab (component, not route) | request §7–§8 | 05 |
