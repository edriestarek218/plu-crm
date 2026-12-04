# Analytics metric registry

Date: 2026-12-03. Every card on `/analytics` comes from this list. A role sees a card only when that role can read the source.

| ID | Labels | Definition | Source | Comparison | Direction | Drill-down |
| --- | --- | --- | --- | --- | --- | --- |
| customers.created | Customers created / عملاء جدد | Customers created in the period. Not a reconstructed active-customer history. | `customers.created_at` | Previous calendar period, or the previous equal-length window for a rolling range | More can be positive. The card does not score staff. | `/crm/customers` |
| leads.created | Leads created / فرص جديدة | Leads created in the period. Estimated value is not included and is not revenue. | `leads.created_at` | Same comparison rule | More can be positive. Won and lost history is not invented here. | `/crm/leads` |
| tickets.created | Tickets created / تذاكر جديدة | Tickets created in the period. Not an open-backlog history. | `tickets.created_at` | Same comparison rule | More is not treated as a success score. | `/crm/tickets` |
| conversations.created | Conversations created / محادثات جديدة | Conversations created in the period. Current unread counts stay on the home page. | `conversations.created_at` | Same comparison rule | Neutral count | `/crm/inbox` |
| tasks.created | Tasks created / مهام جديدة | Tasks created in the period. Current overdue work stays on the home page. | `tasks.created_at` | Same comparison rule | A decrease is not automatically good. | `/crm/tasks` |
| tasks.completed | Tasks completed / مهام مكتملة | Tasks whose completion timestamp falls in the period. Not a performance score. | `tasks.completed_at` | Previous period | Neutral count | `/crm/tasks` |
| followups.completed | Follow-ups completed / متابعات مكتملة | Follow-ups completed in the period. | `follow_ups.completed_at` | Previous period | Neutral count | `/crm/follow-ups` |
| leads.transitions | Stage transitions / انتقالات المرحلة | Lead stage events in the period. Not an approved score. | `lead_stage_events.created_at` | Previous period | Neutral count | `/crm/leads` |
| leads.won | Won / فوز | Moves into a stage named Won. Zero when that stage does not exist. | `lead_stage_events` joined to `pipeline_stages` | No comparison | Neutral count | `/crm/leads` |
| leads.lost | Lost / خسارة | Moves into a stage named Lost. Zero when that stage does not exist. | Same join | No comparison | Neutral count | `/crm/leads` |
| orders.references | Order references / مراجع الطلبات | External order references created in the period. Not revenue and not inventory confirmation. Requires `sales.orders:read`. | `external_order_refs.created_at` | Previous period | Neutral count | `/sales/orders` |
| sales.evidence | Operational evidence / أدلة تشغيلية | Evidence whose event time falls in the period. Not a KPI score. Requires `sales.evidence:read`. | `operational_evidence.occurred_at` | Previous period | Neutral count | `/sales/evidence` |

Invoice status counts on the same page, and the current-calculation section on `/finance/reports`, are the current `current_calculations` rows for `exception_status`. Duplicate invoices remain separate records. Those counts do not change when the period changes, and both pages say so. They are not approved revenue.

Finance cards require `finance.analytics:read`. They use event timestamps, not the current status plus the creation date.

| ID | Labels | Definition | Source | Comparison | Drill-down |
| --- | --- | --- | --- | --- | --- |
| finance.exceptions.detected | Exceptions detected / استثناءات مكتشفة | Exceptions whose detected timestamp falls in the period. Not the current open count. | `finance_exceptions.detected_at` | Previous period of the same length | `/finance/exceptions` |
| finance.exceptions.resolved | Exceptions resolved / استثناءات مغلقة | Exceptions resolved during the period. | `finance_exceptions.resolved_at` where status is resolved | Same comparison | `/finance/exceptions` |
| finance.approvals | Explicit approvals / اعتمادات مالية | Approval events in the period. A calculated result is not an approval. | `finance_approvals.created_at` where action is approved | Same comparison | `/finance/signoff` |

The finance report page remembers the last applied range in `dashboard_preferences` for that user and organization. Incomplete costs stay out of approved totals because approval is a separate event. Ambiguous duplicate invoice references are not treated as authoritative revenue. No sales target achievement, payroll, or commission figure is calculated. Stored target versions are not a card.

Periods are evaluated in `organizations.reporting_timezone`. Stored timestamps stay UTC. A zero previous value with a positive current value is labeled New activity. Both zero is labeled No comparable data. There is no sparkline of invented history. The daily text under a card is the creation count for days that have rows.

Home-page snapshots for open pipeline, overdue tasks, unread conversations, and open tickets are unchanged and are current counts, not trends.
