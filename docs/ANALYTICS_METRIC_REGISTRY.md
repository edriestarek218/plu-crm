# Analytics metric registry

Date: 2026-12-03. Every card on `/analytics` comes from this list. A role sees a card only when that role can read the source.

| ID | Labels | Definition | Source | Comparison | Direction | Drill-down |
| --- | --- | --- | --- | --- | --- | --- |
| customers.created | Customers created / عملاء جدد | Customers created in the period. Not a reconstructed active-customer history. | `customers.created_at` | Previous calendar period, or the previous equal-length window for a rolling range | More can be positive. The card does not score staff. | `/crm/customers` |
| leads.created | Leads created / فرص جديدة | Leads created in the period. Estimated value is not included and is not revenue. | `leads.created_at` | Same comparison rule | More can be positive. Won and lost history is not invented here. | `/crm/leads` |
| tickets.created | Tickets created / تذاكر جديدة | Tickets created in the period. Not an open-backlog history. | `tickets.created_at` | Same comparison rule | More is not treated as a success score. | `/crm/tickets` |
| conversations.created | Conversations created / محادثات جديدة | Conversations created in the period. Current unread counts stay on the home page. | `conversations.created_at` | Same comparison rule | Neutral count | `/crm/inbox` |
| tasks.created | Tasks created / مهام جديدة | Tasks created in the period. Current overdue work stays on the home page. | `tasks.created_at` | Same comparison rule | A decrease is not automatically good. | `/crm/tasks` |

Invoice status counts on the same page, and the current-calculation section on `/finance/reports`, are the current `current_calculations` rows for `exception_status`. Duplicate invoices remain separate records. Those counts do not change when the period changes, and both pages say so. They are not approved revenue.

Finance cards require `finance.analytics:read`. They use event timestamps, not the current status plus the creation date.

| ID | Labels | Definition | Source | Comparison | Drill-down |
| --- | --- | --- | --- | --- | --- |
| finance.exceptions.detected | Exceptions detected / استثناءات مكتشفة | Exceptions whose detected timestamp falls in the period. Not the current open count. | `finance_exceptions.detected_at` | Previous period of the same length | `/finance/exceptions` |
| finance.exceptions.resolved | Exceptions resolved / استثناءات مغلقة | Exceptions resolved during the period. | `finance_exceptions.resolved_at` where status is resolved | Same comparison | `/finance/exceptions` |
| finance.approvals | Explicit approvals / اعتمادات مالية | Approval events in the period. A calculated result is not an approval. | `finance_approvals.created_at` where action is approved | Same comparison | `/finance/signoff` |

The finance report page remembers the last applied range in `dashboard_preferences` for that user and organization. Incomplete costs stay out of approved totals because approval is a separate event. Ambiguous duplicate invoice references are not treated as authoritative revenue. No sales target, payroll, or commission figure is calculated.

Periods are evaluated in `organizations.reporting_timezone`. Stored timestamps stay UTC. A zero previous value with a positive current value is labeled New activity. Both zero is labeled No comparable data. There is no sparkline of invented history. The daily text under a card is the creation count for days that have rows.

Home-page snapshots for open pipeline, overdue tasks, unread conversations, and open tickets are unchanged and are current counts, not trends.
