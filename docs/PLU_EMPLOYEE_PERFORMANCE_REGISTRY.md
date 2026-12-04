# PLU employee performance registry

Date: 2026-12-04. Implementation: `web/src/server/analytics/team-activity.ts`, shown on the Owner dashboard (Team performance) and at `/admin/supervision`.

## What this registry is

A list of operational event counts per employee, each with a definition, a source, and an attribution rule. It contains no score, no weight, no ranking, no target achievement, no commission and no payroll figure. The client workbooks hold KPI scores and weights, but those formulas were not recovered as approved equations (`PRODUCT_SCOPE_AND_EQUATION_INVENTORY.md`, `OPEN_BUSINESS_DECISIONS.md` D10 and D17). Until the client approves them, PLU shows counts and does not combine them.

A count is not a verdict. Handling more conversations is not better or worse by itself. The pages say "Operational event counts only".

## Period rules

- A period is `[start, end)` in `organizations.reporting_timezone`. Stored timestamps stay UTC.
- Presets: today, yesterday, this week, last week, last 7 days, this month, last month, last 30 days, this quarter, last quarter, this year, last year. Custom dates need both ends and may span at most 366 days. An unknown preset falls back to last 30 days.
- Weeks start on Monday (`periods.ts`).
- Period-bound metrics use the event timestamp named in the table. Workload metrics are current snapshots and ignore the period.
- No per-employee percentage change is shown. A previous-period comparison per person was not built, and a zero baseline would have no denominator. Dashboard cards use `describeChange`, which shows "n/a" when the previous count is zero.

## Metrics

| ID | Name | Definition | Event and source | Attribution | Excludes |
| --- | --- | --- | --- | --- | --- |
| `emp.replies.human` | Human replies | Count of recorded outgoing messages written by a person | `messages.created_at` in period, `direction = out`, `recording_state = recorded`, `actor_kind = human` | `messages.actor_employee_id` | AI messages, drafts, internal notes, incoming messages, historical imports (`provenance` starts with "Historical import"), messages with no employee id |
| `emp.conversations.handled` | Conversations handled | Distinct conversations in which the employee has at least one human reply in the period | Same rows as `emp.replies.human`, `count(distinct conversation_id)` | `actor_employee_id` | Same as above. "Handled" is not "resolved" |
| `emp.replies.ai` | AI replies | Count of recorded outgoing messages produced by the AI path | `messages` with `actor_kind = ai`, `direction = out`, `recording_state = recorded` | Not attributed to any employee. Organization total only | Never added to human replies |
| `emp.replies.human_unattributed` | Human replies with no employee | Human outgoing messages whose `actor_employee_id` is null | As `emp.replies.human` but employee id null | None | Shown so the per-person counts are not mistaken for the full total |
| `emp.takeovers` | Human takeovers | Times an employee took over a conversation | `conversation_events.created_at` in period, `kind = handling`, `reason = Human takeover` | `to_employee_id` | Claims (`kind = assignment`), transfers and mode changes |
| `emp.leads.won` | Leads won | Lead moves into a stage whose kind is `won` | `lead_stage_events.created_at` in period joined to `pipeline_stages.kind = won` | The lead's current `assigned_employee_id` when the page is loaded | Leads with no assignee belong to no row |
| `emp.leads.lost` | Leads lost | Lead moves into a stage whose kind is `lost` | Same join with kind `lost` | Same | Same |
| `emp.tasks.completed` | Tasks completed | Tasks completed in the period | `tasks.completed_at` in period | `tasks.assigned_employee_id` now. No completer id is stored | Tasks with no assignee |
| `emp.workload.conversations` | Open conversations | Currently assigned and not finished | `conversations`, `archived_at` null, status not `resolved` or `archived` | `assigned_employee_id` | Snapshot, not period-bound |
| `emp.workload.leads` | Open leads | Currently assigned and open | `leads`, `status = open`, `archived_at` null | `assigned_employee_id` | Snapshot |
| `emp.workload.tasks` | Open tasks | Currently assigned and open | `tasks`, `status = open`, `archived_at` null | `assigned_employee_id` | Snapshot |
| `emp.workload.tasks_overdue` | Overdue tasks | Open tasks due before today in the reporting timezone | As above with `due_on < reporting date` | `assigned_employee_id` | Snapshot |

## Attribution rules in plain words

1. A human reply belongs to the employee recorded on the message when it was written. Reassigning the conversation later does not move it.
2. If two employees reply in one conversation during the period, both count the conversation as handled.
3. An AI reply is never a human reply. It is never credited to the employee who owned the conversation at the time.
4. A takeover belongs to the employee who took over (`to_employee_id`). If the owner takes over their own conversation, it still counts.
5. Won, lost and completed counts follow the assignee shown today, not the assignee at the time of the event. Reassigning a lead or task moves its past events to the new assignee. This is a limitation of the stored data. `lead_stage_events.actor_id` records the user who moved the stage, but moving a stage is not the same as owning the lead, so it is not used.
6. A lead that is moved into Won twice in the period counts twice. A reopened and re-won lead counts again.
7. A completed task counts in the period of `completed_at` even if it is archived later.

## Authorization

- Who may open the page: `crm.conversations:tenant` or `organization.users:read` (`canSuperviseTeam`). Seeded: Owner and Customer support have the first. Owner has both.
- What each person sees is limited again per record type, so a viewer never sees a count over records they could not list:

| Metric group | Requires |
| --- | --- |
| Conversations, replies, takeovers, workload conversations | `crm.conversations:read` and `:tenant` |
| Leads won and lost, open leads | `crm.leads:read` and `:tenant` |
| Tasks completed, open and overdue tasks | `crm.tasks:read` and `crm.leads:tenant` (the same rule `taskScope` uses for tenant-wide task visibility) |

A group the viewer cannot see shows "—". If a viewer holds none of the three, the page says so and shows no substitute figure.

## Known data gaps

1. WhatsApp replies sent through `sendWhatsAppReply` store no employee id. They appear only in the "human replies with no employee" line.
2. Historical imports of outgoing messages go through `recordMessage`, so they are written as `human`. They are excluded here by their provenance text. Another provenance wording would not be excluded.
3. The takeover count matches the literal reason text `Human takeover`. A change to that string would silently zero the metric. A dedicated event column would be safer.
4. `ai_assisted` is stored when set, but nothing sets it. It is not in any metric above. Whether an employee-approved AI draft counts as a human reply needs a client decision.
5. "Won" and "lost" here use the stage kind, which also drives `leads.status`. The analytics card `leads.won` matches a stage named Won or Lost, and has no employee split. The two can differ if a stage is renamed or a kind is set differently.
6. `employees.confidential` exists and the seed marks owner rows `true`. No code reads it. Whether confidential employees must be hidden from team views is undecided. The roster currently lists every employee.
7. The queries were checked against the schema column names and type-checked. They were not run against a database in this environment because Postgres was not available. Integration tests for them do not exist yet.

## Not implemented and why

| Item | Reason |
| --- | --- |
| First-response time, resolution time, SLA | No approved definition. Message timestamps exist, but a business-hours rule does not |
| KPI score, backend multiplier, achievement percentage | Workbook formulas not approved. Target achievement waits on D10 |
| Commission and payroll | Not assigned to PLU. No grant exists |
| Ranking or leaderboard | Would imply a score |
| Ticket handling counts | Not requested for this registry. Tickets have their own events (`ticket_events`) |
