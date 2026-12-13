# PLU employee personal workspaces

Date: 2026-12-05.

## Implemented workspace routing (current)

Personalized workspace visibility is grant-based in `web/src/app/(app)/layout.tsx` and enforced by server-side scope functions (`customers.ts`, `leads.ts`, `work.ts`, `inbox.ts`, `tickets.ts`).

| Workspace | Route(s) | Current status |
| --- | --- | --- |
| My Profile / account | `/account/password` (and shell profile dialog) | Implemented |
| My Work | `/crm/my-work` | Implemented |
| My Customers | `/crm/customers` filtered by visibility scope | Implemented |
| My Leads / My Deals | `/crm/leads`, `/crm/pipeline` with assignee scope | Implemented |
| My Conversations | `/crm/inbox?view=mine` and active queue rules | Implemented |
| My Tasks / Follow-ups | `/crm/tasks`, `/crm/follow-ups`, `/crm/my-work` | Implemented |
| My Tickets | `/crm/tickets?view=mine` | Implemented |
| My Notifications | `/crm/notifications` | Implemented |
| My Targets | `/sales/targets` read scope | Implemented (business visibility depends on role grants) |
| My Monthly Results | dedicated route absent | Missing |
| My Commission | dedicated route absent | Missing |

## Role-oriented workspace mapping

| Role | Workspace scope |
| --- | --- |
| Owner | Organization-wide business supervision + employee administration |
| Sales | Own + permitted department/tenant scopes for CRM/sales modules |
| Manager | Department-limited views for key CRM modules |
| Finance | Finance workspace and controls, no CRM conversation write |
| Customer support | Tenant conversation/ticket supervision and handling |
| Employee | Limited read + assigned work |

## Not yet complete

- Dedicated monthly-results and commission pages are not implemented.
- The required source doc `JDs, KPIs & Commissions Sales & Operation Teams.docx` is not present in the workspace; policy-backed employee compensation work remains blocked by missing source + management approval.
- Operations-specific personal workspace pages are partially represented by current modules but not yet split into a dedicated operations home.

## Acceptance gate

| Gate | Status |
| --- | --- |
| Personal workspace routing by role/grant | PASSED |
| Dedicated monthly results module | FAILED |
| Dedicated commission module | FAILED |
| Source-backed KPI policy implementation from requested docx | BLOCKED |
