# PLU conversation ownership

Date: 2026-12-04. Source of truth: `web/src/server/crm/inbox.ts`, `web/src/app/comm-actions.ts`, `web/src/server/db/schema.ts` (`conversations`, `conversation_events`, `messages`), migration `web/drizzle/0014_conversation_ownership.sql`. Where the code and an older document disagree, the code wins. Gaps found while writing this are listed at the end and are not fixed here.

## Model

| Field | Table | Meaning |
| --- | --- | --- |
| `assigned_employee_id` | `conversations` | The one employee who owns the conversation. Null means it sits in the shared queue |
| `handling_mode` | `conversations` | `unassigned`, `human_handling`, `ai_copilot` or `ai_handling`. Separate from lifecycle status. See `PLU_AI_HUMAN_TAKEOVER_ARCHITECTURE.md` |
| `status` | `conversations` | Lifecycle key from `conversation_statuses`. Seeded keys: `new`, `open`, `pending`, `resolved`, `archived` |
| `assignment_version` | `conversations` | Integer, default 1. Compare-and-set token for every ownership-affecting change |
| `actor_kind`, `actor_employee_id`, `ownership_version_at_send` | `messages` | Who produced a message and which ownership version was current when it was recorded |
| `kind`, `from_employee_id`, `to_employee_id`, `actor_id`, `reason` | `conversation_events` | Append-only history of status, assignment and handling changes |

One conversation has at most one owner. Ownership is exclusive: a second employee cannot claim an owned conversation.

## Who can see a conversation

`conversationScope` in `inbox.ts`:

1. `crm.conversations:tenant` sees every conversation in the organization.
2. Everyone else needs an employee record and sees conversations assigned to them plus the unassigned queue.
3. With `crm.conversations:department` and a department on the employee record, the employee also sees that department's conversations.

Seeded roles: Owner and Customer support have `tenant`. Manager has `department` and no write grant. Sales and Employee are limited to own plus unassigned (`ROLE_PERMISSION_MATRIX.md`, `permissions.ts`).

Seeing a conversation does not allow replying to it.

## Queues

Views are filters in `listInbox`. The default view is `active` (`components/inbox/format.ts`).

| View | Rule |
| --- | --- |
| `active` | Not resolved or archived. Tenant holders see all owners. Others see mine plus unassigned |
| `mine` | Assigned to the signed-in employee |
| `unassigned` | No owner. This is the shared claim queue |
| `ai` | `handling_mode = ai_handling` |
| `waiting` | Status in `pending`, `waiting_customer`, `waiting_internal`. The seeded statuses include only `pending`, so the other two keys match nothing unless an organization adds them |
| `unread` | At least one recorded incoming message newer than the viewer's read marker |
| `open`, `pending`, `resolved`, `archived`, `all` | Plain status or archive filters |
| `new_open` | Status `new` or `open`. Added for the dashboard link so the card count and the list use one predicate |

The `unread` view filters the current page of results after pagination. A page can show fewer rows than the dashboard unread count.

## Claim

`assignConversation(session, id, employeeId, version)` with the caller's own employee id.

- Needs `crm.conversations:write` and a visible conversation.
- Succeeds only while the conversation is unassigned and `assignment_version` still equals the submitted version. The update filter is `id = ? AND assignment_version = ? AND assigned_employee_id IS NULL`, so two simultaneous claims produce one winner. The loser receives "Someone else updated this assignment. Refresh and try again." or "Someone else already owns this conversation."
- Sets `assigned_employee_id`, sets `handling_mode = human_handling`, increments `assignment_version`, invalidates pending AI jobs, writes a `conversation_events` row with `kind = assignment` and `reason = Claimed`.
- Claiming a conversation you already own returns success without a change.

## Reply authorization

`canReplyToConversation` is the single rule:

- `crm.messages:write`, and
- an employee record for the user, and
- `conversation.assigned_employee_id` equals that employee.

No grant bypasses it. Owner and Customer support have `tenant`, `assign` and `write`, and still cannot reply to an unassigned conversation or one owned by someone else. They must claim or take over first.

`recordMessage` applies it to outgoing messages and internal notes. It does not apply it to drafts (`recording_state = draft`) or to recording an incoming message. The error text is "Claim this conversation before sending a reply." for an unassigned conversation and "Only the assigned employee can reply. Claim or transfer first." otherwise.

`sendInboxMessageAction` (the inbox composer) calls `canReplyToConversationId` before a WhatsApp send and passes `expectedOwnershipVersion` to `recordMessage` for local records. A mismatch returns "This conversation changed while you were composing. Refresh and try again."

A recorded outgoing message is a record of communication. It is not proof of provider delivery. The `provenance` column says so.

## Transfer

`assignConversation` with another employee's id.

- Needs `crm.conversations:write` and `crm.conversations:assign`. Seeded holders: Owner and Customer support.
- Same version compare-and-set. No `assigned_employee_id IS NULL` condition, so an owned conversation can move.
- Event reason is `Transferred` when there was an owner and `Assigned` when there was none.
- Notifications go to the new owner (`conversation.assigned`) and the previous owner (`conversation.transferred`). The dedupe key includes the version, so a retry does not duplicate them.

Release is the same function with an empty employee id. It sets the owner to null, sets `handling_mode = unassigned`, and records `Released`. It needs only `write`, not `assign`. A user can release only a conversation they can see.

## Takeover

`takeOverConversation(session, id, version)`.

- Needs `crm.conversations:write` and an employee record for the caller.
- Allowed when the caller already owns it, when it is unassigned, or when the caller has `assign` or `tenant`.
- Sets the owner to the caller, sets `human_handling`, increments the version, invalidates pending AI jobs, records `kind = handling`, `reason = Human takeover`, with the previous and new employee ids.
- This is the path used when a person steps in from AI handling or from another employee. The dashboard "takeovers" count reads these events (`PLU_EMPLOYEE_PERFORMANCE_REGISTRY.md`).

## assignmentVersion

Incremented by claim, transfer, release, takeover, `setHandlingMode` and `setConversationStatus`. Every one of those updates filters on the submitted version, so a stale form cannot overwrite a newer state.

Consumers:

- Forms carry the version as a hidden input and the actions pass it back.
- `messages.ownership_version_at_send` stores the version at record time.
- `recordMessage` rejects a reply when `expectedOwnershipVersion` is supplied and differs.
- `ai_dispatch_jobs.expected_ownership_version` ties a pending AI job to one version. Any bump makes it stale.

Because status changes also bump the version, a composer opened before a status change is rejected on send. That is intended.

Tickets keep their own `assignment_version` with the same pattern. It is a separate counter.

## No browser locks

There is no lock, lease, presence or typing-indicator table or API. A search of the schema finds only `calculation_period_locks`, which belongs to finance calculation. Exclusivity lives in the database:

- Ownership is a column on the row.
- The compare-and-set update is the only way to change it.
- A browser that stayed open for hours holds no claim. Its next submit is judged against the current version and fails if anything changed.

`LiveRefresh` listens to `/api/events` and calls `router.refresh()` unless a form is marked dirty. That keeps the screen current. It does not reserve anything.

## Audit trail

Every change writes `conversation_events`: creation and status changes (`kind = status`), claim, transfer, release (`kind = assignment`), takeover and mode changes (`kind = handling`). `actor_id` is the user, `from_employee_id` and `to_employee_id` are employees. The Owner supervision page lists these events per employee for the selected period.

## Test coverage

`phase05.integration.test.ts` covers: an employee who cannot see a conversation cannot claim it; an owner can assign; a stale version is rejected. `ai-handling.test.ts` covers the fake adapter only. No automated test was found for takeover, reply authorization, or two-browser claim races. These tests need a Postgres instance on `localhost:5433` and were not run for this document.

## Known gaps

1. `sendWhatsAppReply` in `whatsapp.ts` checks scope and configuration but not reply ownership. The composer action checks ownership first. The older `sendWhatsAppReplyAction` in `comm-actions.ts` calls it directly with no ownership check.
2. Messages inserted by `sendWhatsAppReply` set no `actor_kind` and no `actor_employee_id`. The column default makes them `human`, so they are human replies with no employee. They appear in the dashboard's "human replies with no employee recorded" figure and in no one's personal count.
3. The WhatsApp send path ignores `expectedOwnershipVersion`.
4. `canReplyToConversation` contains an empty `if` block for tenant and assign holders. It has no effect.
5. `invalidatePendingAiJobs` runs two updates whose conditions overlap (`<>` and `<`). The result is correct and the second update is redundant.
6. Release requires only `write`. A user who can see a conversation owned by someone else could release it. Under seeded roles only tenant holders can see others' conversations, and they also hold `assign`.
