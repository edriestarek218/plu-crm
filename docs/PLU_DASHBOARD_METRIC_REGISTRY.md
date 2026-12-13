# PLU dashboard metric registry

## Current CRM dashboard

The CRM home (`web/src/app/(app)/page.tsx`) shows five current totals where permitted: open conversations, open tasks, open tickets, active leads and customers. Needs attention shows only nonzero overdue, reopened, unassigned or unread queues. Those categories can overlap, so they are not added into a total.

The period, department and employee filters apply only to CRM activity: new customers, new leads, daily additions and their recent records. The previous count is shown without a percentage when the baseline is zero. An invalid custom range hides activity figures without changing the current totals.

The invoice ledger counts each invoice row once by its current primary status. It shows total rows, Ready, Flagged and any unclassified rows. The review queue can contain several issues for the same row, and finance reports count exceptions and approvals by period. Neither count is interchangeable with flagged invoice rows. Ready is a calculated status, not an approval. Finance and supervision links are shown only with the corresponding access.

## Legacy metric definitions

The following inventory describes the original December 4 dashboard. It records source definitions for metrics now split across CRM home, the dedicated workspaces and supervision. See `ANALYTICS_METRIC_REGISTRY.md` for `/analytics`.

## Rules that apply to every metric

1. A figure is a count or sum of stored records. Nothing is estimated, extrapolated, or filled in.
2. **Estimated pipeline is not revenue.** The sum of `leads.estimated_value` for open leads is labelled "Estimated open pipeline" and says it is a sum across currencies, not revenue, not a forecast, and not verified by finance. Revenue, profit, payroll and commission totals are not calculated on the dashboard.
3. A metric is either a **snapshot** (current state, ignores the period) or **period-bound** (event timestamp in `[start, end)` in the organization timezone). Each card says which.
4. Percent change uses `describeChange` (`web/src/server/analytics/change.ts`). A previous count of zero, null or undefined gives "n/a" and no arrow. A change is never shown as a growth rate against nothing.
5. A completed calendar period is compared with the calendar period before it (last month with the month before, last week with the week before). Other presets compare with the equal-length window immediately before (`comparisonRange`).
6. Every figure is computed under the viewer's grants and row scope. A section the viewer cannot read is not rendered. A role with no finance access sees an explanation, not a zero.
7. A card links to a list only when the list can reproduce the card's filter. Otherwise it has no link, or the note says the list is wider.

## Period behavior

| Preset | Range | Compared with |
| --- | --- | --- |
| today | Midnight to midnight, reporting timezone | Yesterday |
| yesterday | Previous day | Day before |
| this week | Monday to now | Equal-length window before |
| last week | Previous Monday to Sunday | The week before |
| last 7 days | Equal-length window | Previous 7 days |
| this month, this quarter, this year | Start of period to now | Equal-length window before |
| last month, last quarter, last year | Previous calendar period | The calendar period before it |
| last 30 days | Equal-length window | Previous 30 days |
| custom | `from` and `to` dates, both included, up to 366 days | Equal-length window before |

An unknown or missing preset falls back to last 30 days. An invalid custom range shows an error and no figures. One period selector sets Customer activity, Team performance and the Authorized financial results event cards. Everything else is a snapshot.

## Attention items (snapshots, links filtered)

| ID | Label | Source | Link |
| --- | --- | --- | --- |
| `attention.tasks.overdue` | Overdue tasks | `taskCounts().overdue`: open, not archived, due before the reporting date | `/crm/tasks?view=overdue` |
| `attention.conversations.unassigned` | Unassigned conversations | `inboxMetrics().unassigned`: not archived, no assignee, within the viewer's scope | `/crm/inbox?view=unassigned` |
| `attention.conversations.unread` | Conversations with unread incoming messages | `inboxMetrics().unread`: distinct conversations with a recorded incoming message newer than this user's last read | `/crm/inbox?view=unread` |
| `attention.tickets.overdue` | Overdue tickets | `ticketMetrics().overdue`: due before `current_date`, not resolved or closed | `/crm/tickets?view=overdue` |
| `attention.tickets.reopened` | Reopened tickets | `ticketMetrics().reopened`: status `reopened` | `/crm/tickets?status=reopened` |
| `attention.invoices.duplicate`, `.missing_lead`, `.incomplete_costs`, `.negative_gp` | Invoices flagged | Count of current `exception_status` results equal to DUPLICATE INVOICE, MISSING LEAD ID, INCOMPLETE DIRECT COSTS, NEGATIVE GP — REVIEW (EQ-FIN-STATUS-001). Finance roles only | `/finance/invoices?status=<label>` |

Only items with a count above zero are shown. With none, the section says nothing is flagged in the areas the viewer can see.

## Customer activity

| ID | Label | Kind | Source | Link |
| --- | --- | --- | --- | --- |
| `customers.created` | New customers | Period-bound, with previous period | `customers.created_at` in period, within `customerVisibility` scope, optional department and employee filter for tenant-wide viewers | `/crm/customers` |
| `leads.created` | New leads | Period-bound, with previous period | `leads.created_at` in period, within `leadVisible` scope, same filters | `/crm/leads` |
| `customers.total` | Customers | Snapshot | `customerMetrics().customers`, not archived | `/crm/customers` |
| `customers.individuals`, `customers.businesses` | Individuals, Businesses | Snapshot | `customers.kind` | None |
| `contacts.total` | Contacts | Snapshot | Contacts of non-archived customers | `/crm/contacts` |

The recent-activity list under the chart shows the four newest customers and leads from the period, linking to their detail pages.

## Sales

| ID | Label | Kind | Source | Link |
| --- | --- | --- | --- | --- |
| `leads.open` | Active leads | Snapshot | `leads.status = open`, not archived, in scope | `/crm/leads?status=open` |
| `leads.assigned_to_me` | Assigned to you | Snapshot | Open leads assigned to the viewer's employee record | `/crm/leads?status=open&assigned=<employeeId>` |
| `leads.won_recent` | Won | Last 30 days | `leads.status = won` and `updated_at` within 30 days of now | `/crm/leads?status=won` (the list is not limited to 30 days, and the note says so) |
| `leads.lost_recent` | Lost | Last 30 days | Same with `lost` | `/crm/leads?status=lost` (same note) |
| `pipeline.estimated_open` | Estimated open pipeline | Snapshot | `sum(estimated_value)` of open leads, with the not-revenue note | None |
| `pipeline.by_stage` | Open leads by stage | Snapshot | Open leads grouped by pipeline stage | None |
| `tasks.open` | Open tasks | Snapshot | Open, not archived, in `taskScope` | `/crm/tasks?view=open` |
| `tasks.overdue` | Overdue tasks | Snapshot | As `attention.tasks.overdue` | `/crm/tasks?view=overdue` |
| `followups.upcoming` | Upcoming follow-ups | Snapshot | Not completed, scheduled from today through today plus 7 days | `/crm/follow-ups` |

"Won" here uses `leads.updated_at`, so editing a won lead's notes in the window can move it into or out of the count. This is a known weakness, listed in `PLU_DUPLICATION_AUDIT.md`. The Team performance counts use stage events instead (`PLU_EMPLOYEE_PERFORMANCE_REGISTRY.md`).

## Customer service

| ID | Label | Source | Link |
| --- | --- | --- | --- |
| `conversations.open` | Open conversations | `inboxMetrics().open`: status `new` or `open` | `/crm/inbox?view=new_open` |
| `conversations.unassigned` | Unassigned | As the attention item | `/crm/inbox?view=unassigned` |
| `conversations.mine` | Assigned to you | Assigned to the viewer, any status except archived | `/crm/inbox?view=mine` |
| `conversations.unread` | Unread incoming | As the attention item. Counts conversations, not messages | `/crm/inbox?view=unread` |
| `tickets.open` | Open tickets | Status not resolved or closed | `/crm/tickets?view=open` |
| `tickets.mine` | Assigned to you | Assigned to the viewer, any status | `/crm/tickets?view=mine` |
| `tickets.overdue` | Overdue | As the attention item | `/crm/tickets?view=overdue` |
| `tickets.resolved` | Resolved | Current status `resolved`, not a period count | `/crm/tickets?view=resolved` |
| `tickets.reopened` | Reopened | Current status `reopened` | `/crm/tickets?status=reopened` |

All are snapshots. They are not provider delivery statistics. Ticket overdue compares with the database `current_date`, not the organization timezone, so it can differ for a few hours around midnight when the timezone is not UTC.

## Team performance (authorized)

Shown only when `crm.conversations:tenant` or `organization.users:read` applies and at least one record type is tenant-visible. The table columns, definitions and attribution rules are in `PLU_EMPLOYEE_PERFORMANCE_REGISTRY.md` (`emp.*`). Employee names link to `/admin/supervision?employee=<id>` with the same period. A column the viewer cannot see shows "—".

## Authorized financial results

| ID | Label | Kind | Source | Link |
| --- | --- | --- | --- | --- |
| `finance.exceptions.detected` | Exceptions detected | Period-bound, with previous period | `finance_exceptions.detected_at` in period. Not the open count | `/finance/exceptions` |
| `finance.exceptions.resolved` | Exceptions resolved | Period-bound, with previous period | `resolved_at` in period and status `resolved` | `/finance/exceptions` |
| `finance.approvals` | Explicit approvals | Period-bound, with previous period | `finance_approvals.created_at` in period and action `approved`. A calculated result is not an approval | `/finance/signoff` |
| `invoices.count` | Invoice rows | Snapshot | `count(*)` of `sales_invoices` | `/finance/invoices` |
| `invoices.status.*` | Ready, Duplicate invoice, Missing lead, Incomplete costs, Negative gross profit | Snapshot | Current `exception_status` results (EQ-FIN-STATUS-001) | `/finance/invoices?status=<label>` |

Requires `finance.analytics:read` for the event cards and the invoice ledger rights for the status counts. The dashboard shows counts of events and statuses. It does not sum invoice amounts, gross profit, or margin. Those belong to Finance reports under their own grants and approval states. A calculated status is not an approved figure.

## Not on the dashboard

| Item | Reason |
| --- | --- |
| Revenue, profit, margin totals | Equations are not approved for dashboard use. See `PLU_EQUATION_INVENTORY.md` |
| Sales targets and achievement | D10 open. No target equation approved |
| Employee score, ranking, commission | See the performance registry |
| Response-time and SLA figures | No approved definition |
| WhatsApp delivery or read statistics | Provider events are not stored as live delivery facts |
| Currency-converted pipeline | No approved exchange-rate rule |

## Empty and error states

- No records: a plain sentence, such as "No open leads are stored." Never a chart of zeros presented as success.
- No permission: the section is absent, or for finance an explanation. Platform administrators see that tenant records are not available to them.
- Invalid custom range: an alert and no figures.
- A metric the viewer cannot compute from scope shows "—", never 0.
