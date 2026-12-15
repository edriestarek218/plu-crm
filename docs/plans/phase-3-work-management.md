# Phase 3: Work management, implementation plan

**Goal:** Close the Phase 3 rows of [`TECH_PLAN_GAP_CLOSURE.md`](../../TECH_PLAN_GAP_CLOSURE.md) §5: O82, O83, B32, B33, B36, B38, B58, B62, B65, B78 and B87, plus the data that E61–E63 (task standards) need.

**Architecture:** One migration, `0025_work_management.sql`. The existing in-app notification path (the `notifications` table and the `/crm/notifications` page) becomes a shared `server/notify.ts` that the inbox, tickets and the new rules all use. Lead routing and stage automation run inside `createLead` and `moveLeadStage`, in the same transaction, so a failed automation rolls the move back.

**Spec:** `TECH_PLAN_GAP_CLOSURE.md` §5, Phase 3. The Global Constraints there apply.

## Decisions taken here (reversible)

- **Task status** is one of `open`, `in_progress`, `done` or `cancelled`. Done and cancelled can be reopened to `open`. `completed_at` is set on `done` and cleared on reopen.
- **Standalone tasks** have no customer or lead. The `tasks_relationship` check is relaxed so a task may have neither, but a task can still never point to a lead and a different customer.
- **Subtasks** are one level deep (`parent_task_id`). A parent cannot be marked done while a subtask is open.
- **Task on-time (B65, E61–E63 data)** means `completed_at`, in the org timezone, falls on or before `due_on`. A task without a due date counts as neither on time nor late; it is reported separately.
- **Notification rules** cover the events `lead.assigned`, `task.assigned`, `lead.stage_changed` and `request.submitted` / `request.decided`. Recipients can be `assignee`, `department_managers` (employees in the department holding `crm.leads:assign`) or `role:<code>`. The only channel is in-app. The defaults are seeded so assignment notifications work with no setup.
- **Lead routing** has three modes per department: `manual` (the default; nothing changes), `round_robin` and `least_open`. It applies only when a lead is created without an assignee, and only to active employees in the department who can be assigned leads.
- **Stage automation:** entering a stage can create a task (title and due in N days, for the lead's assignee), notify (rule recipients) and/or require fields (a list of lead columns that must be non-blank). If a required field is blank, the move is refused.
- **Internal requests** have the types `general`, `leave` and `absence`. The requester chooses a reviewer from people holding `requests:review`. The reviewer approves or rejects with a note. A requester cannot review their own request. HR types carry `starts_on` and `ends_on`.

## Migration `0025_work_management.sql`

- `tasks`: adds `parent_task_id` (self FK with org), `started_at` and a status check. Replaces `tasks_relationship` with a consistency check only.
- `task_checklist_items`: id, org, task_id, body, done_at, done_by, sort_order.
- `notification_rules`: id, org, event, recipient, active. Unique on (org, event, recipient). Seeded with (`lead.assigned`, assignee), (`task.assigned`, assignee), (`request.submitted`, `reviewer`) and (`request.decided`, `requester`).
- `lead_routing_rules`: org, department_id (primary key with org), mode, last_employee_id.
- `stage_automations`: id, org, stage_id, create_task_title, create_task_due_days, notify (bool), required_fields (text[]), active.
- `internal_requests`: id, org, number, type, title, body, requester_user_id, reviewer_employee_id, status (`submitted`, `approved`, `rejected`, `withdrawn`), starts_on, ends_on, decision_note, decided_at, record_version, timestamps.
- RLS (ENABLE + FORCE + `tenant_isolation`) on the new tables, and GRANT to `plu_app`.
- Grants: `requests:read` and `requests:write` for every role with `dashboard:read`; `requests:review` for owner, sales_manager, operations_manager and manager; `crm.automation:admin` for owner and sales_manager.

## Tasks

| # | Task | Service | Test (`phase3.integration.test.ts`) |
|---|---|---|---|
| 1 | Migration and schema | `db/schema.ts` | seeded rules exist; RLS |
| 2 | Task edit, status, reopen and standalone (B58) | `crm/work.ts`: `updateTask`, `setTaskStatus`. `createTask` allows neither customer nor lead | reassign needs assign grant; reopen clears completed_at; standalone allowed |
| 3 | Subtasks and checklists (B62) | `addChecklistItem`, `toggleChecklistItem`, `createTask({ parentTaskId })` | parent cannot close with an open subtask; checklist toggle in scope only |
| 4 | Task report (B65) | `crm/task-report.ts`: `taskReport(session, from, to)` gives, per assignee, the counts due, done on time, late, open overdue and no due date, plus median cycle hours | the column-D style example: 3 due, 2 on time → 66.67; blank when 0 due |
| 5 | Shared notifications and rules (O83, B38) | `server/notify.ts`: `notifyEvent(session, event, record, context)`. inbox.ts and tickets.ts call it | assigning a lead to a colleague notifies them; self-assignment does not; rule deactivated → nothing |
| 6 | Calendar and ICS (O82, B87) | `crm/calendar.ts`: `calendarItems(session, from, to, scope: "mine" \| "team")` covering tasks due, follow-ups scheduled, lead expected close and event date changes. Route `/crm/calendar/ics` returns text/calendar | items in scope only; ICS escapes commas and newlines; all-day DTSTART;VALUE=DATE |
| 7 | Lead routing (B38) | `crm/routing.ts`: `saveRoutingRule`, `pickAssignee` (called by `createLead`) | round robin alternates; least_open picks fewest; manual leaves blank |
| 8 | Stage automation (B32, B33) | `crm/automation.ts`: `saveStageAutomation`, `runStageAutomation` (called by `moveLeadStage`) | required blank field refuses the move; a task is created for the assignee; no duplicate task on a repeated move into the same stage |
| 9 | Internal and HR requests (B36, B78) | `server/requests.ts`: `submitRequest`, `decideRequest`, `withdrawRequest`, `listRequests` | self-review refused; reviewer without grant refused; leave needs dates with ends ≥ starts |
| 10 | UI | `/crm/tasks/[id]`, `/crm/calendar`, `/crm/tasks/report`, `/admin/automation`, `/requests` | — |
| 11 | Verification | tsc, eslint, full vitest, next build | — |

## Review Focus

1. **A task completed at 00:30 Cairo time on the day after its due date** counts as late. It's tested in Task 4 with the org timezone.
2. **Two leads created at the same moment with round robin** must not both go to the same person. `last_employee_id` is updated with `FOR UPDATE` on the rule row. Tested in Task 7.
3. **Moving a lead back into a stage it was in before** must not create a second automation task while the first is still open. Tested in Task 8.
4. **A notification about a lead the recipient cannot see** (for example after reassignment away) must not reveal the lead's title. The body is generic and the link is checked on open. Tested in Task 5.
5. **An ICS feed** must contain only the caller's scoped items and no customer phone or email. Tested in Task 6.
