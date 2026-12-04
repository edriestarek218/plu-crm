# PLU duplication audit

Date: 2026-12-04. Scope: concepts, queries, screens and documents that say the same thing in more than one place. Each item names the files, the risk, and a decision. "Fixed" means changed in the dashboard and supervision work. "Open" means recorded and not changed.

## Concepts

### 1. Customers and "clients"

- There is one customer entity (`customers`) with people under it (`contacts`), external references (`customer_external_refs`) and an activity log (`customer_activities`). No client table or client screen exists.
- "Client name" is workbook wording. The sales sheets hold it as free text and no customer master sheet was found (`PHASE_00_DISCOVERY.md` P0-7, `PHASE_04A_CUSTOMERS.md`).
- Invoices keep the source identifiers as text (`lead_id`, `ososs_customer_id`, `external_customer_id`) next to resolved uuids (`customer_id`, `crm_lead_id`). `linkInvoiceIdentities` fills the uuids only when exactly one non-archived lead matches the business number or imported lead id.
- **Decision:** the product word is Customer. "Client" appears only in import mapping and source notes. Never merge people by name. An unmatched invoice keeps its text id and stays unlinked.
- **Status:** open, by design.

### 2. Leads and pipeline

- `/crm/leads` (list) and `/crm/pipeline` (board) both read the `leads` table. The list uses `listLeads`, the board `pipelineBoard`. Both sit in the Sales workspace.
- A lead has two state fields: `leads.status` (open, won, lost) and its pipeline stage with a `kind`. `lead_stage_events` records the moves.
- **Decision:** one record, two views. A stage move must update both fields in one transaction. Do not add a third representation.
- **Status:** open. Filters are not shared yet. The pipeline page accepts its own query keys.

### 3. "Won" and "lost" have three definitions

| Where | Rule |
| --- | --- |
| Dashboard Sales cards (`crmDashboard`) | `leads.status = won` and `updated_at` within 30 days |
| `/analytics` cards `leads.won` and `leads.lost` (`countNamedStage`) | Stage events into a stage whose name, lowercased, is `won` or `lost` |
| Team performance (`team-activity.ts`) | Stage events into a stage whose `kind` is `won` or `lost`, by the lead's current assignee |

The three can disagree. Editing a won lead changes `updated_at`. Renaming a stage changes the named count. A lead moved to Won twice counts twice in both event-based versions. The dashboard note says "counted by last update" and the registries state each rule, but the numbers should not be compared across screens.

- **Decision:** the stage-event, stage-kind rule is the target definition, because it has a real event timestamp and does not depend on a label. Move the dashboard cards and `/analytics` to it.
- **Status:** open. Not changed here to avoid altering existing numbers without the owner's agreement.

### 4. Two counts of invoice problems

- Invoice status labels (`exception_status`) give one label per invoice, in priority order. An invoice that is both duplicate and missing a lead counts once, under DUPLICATE INVOICE.
- `finance_exceptions` stores one record per invoice and category. The same invoice counts in both categories.
- The dashboard Attention items and ledger counts use the status labels. The finance cards ("Exceptions detected", "Exceptions resolved") use the exception records.
- **Decision:** keep both. The label is the published priority result. The records are the work queue. Each dashboard card names its source. Do not add them together.
- **Status:** documented. `PLU_EQUATION_INVENTORY.md` lists the copied SQL rules behind the exception records.

### 5. Event trails

`messages`, `conversation_events`, `customer_activities`, `ticket_events`, `lead_stage_events`, `finance_exception_events`, `change_events` and `audit_events` all record something that happened.

- Task completion is stored twice: `tasks.completed_at` and a `customer_activities` row `task.completed` (only when the task has a customer or lead). The metrics use `tasks.completed_at`.
- Takeover and assignment are in `conversation_events`. They are also in `audit_events` where the action writes one.
- **Decision:** each metric names one table (`PLU_EMPLOYEE_PERFORMANCE_REGISTRY.md`). The others are history for display and audit and are not summed with it.
- **Status:** open, by design.

### 6. Conversations and tickets

Both have an assignee, a status and a department, and `ticket_conversation_links` ties them. This is two real objects (a thread and a case). Keep them. Do not count a conversation and its linked ticket as two customer problems in any metric.

### 7. Tasks, follow-ups and My Work

`/crm/my-work` builds its own task and follow-up queries (`myWork` in `work.ts`) on the same tables and the same scope as the Tasks and Follow-ups lists and the `taskCounts` dashboard query. Three query builders mean three places to fix a scope bug. **Status:** open.

### 8. People and access screens

`/admin/access` (users, roles), `/admin/supervision` (work by employee) and `/admin/operations` (jobs, imports, locks) all sit in Settings or Employees. They answer different questions. Supervision is the only one with work counts. Both the supervision page and the dashboard use the one `TeamTable` component and the one `teamActivity` query. **Status:** fixed for the team table.

## Queries and code

| Item | Where | Risk | Status |
| --- | --- | --- | --- |
| Period resolving | `activityRange` is now the one resolver used by `crmActivity`, `teamActivity` and `financeAnalytics`. `/analytics` and Finance reports still call `reportingRange` and `comparisonRange` directly with their own preset list | Presets differ between screens | Fixed for the dashboard, open for `/analytics` |
| Period remembered | Finance reports saves the last range per user (`dashboard_preferences`). The dashboard and `/analytics` use the URL only | A user sees different default periods | Open |
| Customer and lead period counts | Dashboard "New customers" and "New leads" (`crmActivity`) against `/analytics` "Customers created" and "Leads created" (`countBetween`) | See next row | Open |
| **Row scope on analytics counts** | `crmActivity` applies the viewer's row scope (`customerVisibility`, `leadVisible`). `analyticsReport` counts every row in the organization once the viewer holds the resource-level read grant (`countColumn` filters only by `organization_id`) | A viewer limited to their own or department records sees organization-wide counts on `/analytics` but scoped counts on the dashboard. Counts only, no record content | **Open. Needs a decision before release** |
| Reporting timezone read | Five separate reads: `reportingZone`, two in `metrics.ts`, `reportingDate` in `leads.ts`, and the settings page | One default or error path would be easier to keep consistent | Open |
| Finance event cards | One shared `financeCards`, used by `/analytics`, Finance reports and the dashboard | None | Good |
| Lead scope | `leadVisible` only calls `leadScope` | Extra name | Open, trivial |
| UUID check | `isUuid` in `crm-activity.ts` and an inline copy in `work.ts` | A rule change would miss one | Open, trivial |
| Raw SQL result unwrapping | `rowsOf` in `team-activity.ts` and `as unknown as { n: number }[]` casts in `metrics.ts` | Driver shape change breaks them separately | Open, trivial |
| Exception rules | SQL in `controls.ts` and a TypeScript check in `financiallyComplete` repeat equation conditions | Drift from published equations | Open, see equation inventory |
| Inbox queues | The "open conversations" card used `status in (new, open)` while the inbox had no matching view | A card whose link showed a different list | Fixed: added `view=new_open` |
| Ticket queues | The "open tickets" card had no matching list view | Same | Fixed: added `view=open` |
| Task filter by assignee | Supervision needed tasks for one employee and no list filter existed | Would have forced a second query | Fixed: `listTasks` accepts `assigned` |
| Team table and roster | Dashboard Team performance and Supervision both render `TeamTable` | None now | Fixed |

## Screens

| Item | Notes | Status |
| --- | --- | --- |
| Dashboard Customer activity and `/analytics` | Both show new customers and leads for a period. Different scope rules, see above. The dashboard is the summary and `/analytics` is the detail | Open |
| Dashboard Attention items and Notifications | Attention items are live counts for the viewer. Notifications are per-user events. Keep both, and do not turn one into the other | Open, by design |
| Sales workspace | `Leads`, `Pipeline`, `Tasks`, `Follow-ups`, and the operations group (`Sales operations`, `Order references`, `Evidence`, `Handover`, `Targets`) share one workspace name, and `Operations` under Settings is a different thing | Naming confusion only |
| Inbox new, tickets new, leads new, customers new | Four create pages with separate forms. Fine unless the field sets drift | Open |

## Documents

| Topic | Files | Canonical |
| --- | --- | --- |
| Equations | `FORMULA_CATALOG.md`, `FORMULA_DEPENDENCY_MAP.md`, `FORMULA_DEPENDENCIES.md`, `PRODUCT_SCOPE_AND_EQUATION_INVENTORY.md`, `integration/EQUATION_INVENTORY.md`, `PLU_EQUATION_INVENTORY.md` | `PLU_EQUATION_INVENTORY.md` for what is published and who reads it. The catalog and dependency files stay as workbook source evidence. The integrator file is a short extract |
| Analytics metrics | `ANALYTICS_METRIC_REGISTRY.md`, `PLU_DASHBOARD_METRIC_REGISTRY.md` | The first covers `/analytics` cards. The second covers the dashboard and links to the first. Ids that exist in both mean the same thing only where this audit says so |
| Roles | `ROLE_PERMISSION_MATRIX.md`, `server/permissions.ts` | The code. The matrix is out of date and should be regenerated or marked historical |
| Design | `PLU_DESIGN_SYSTEM.md`, `PLU_PREMIUM_SAAS_DESIGN_SYSTEM.md` | The premium file extends the first and says where it replaces it |
| Navigation | `PAGE_INVENTORY.md`, `PAGE_MAPPING.md`, `PLU_NAVIGATION_AND_ROLE_EXPERIENCE.md` | The navigation file. The first two predate the supervision page |

## Order of work if the open items are taken on

1. Decide the analytics row-scope question (a security-relevant mismatch, counts only).
2. Move every "won" and "lost" figure to the stage-kind event rule.
3. Share one reporting zone helper and one period preset list.
4. Merge the three task and follow-up query builders.
5. Retire or mark the stale documents.
