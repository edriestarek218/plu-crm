# Phase 05 — Unified inbox, conversations, messages, and tickets

Date: 2026-12-02. Local checkpoint follows this record. Nothing was pushed.

Phase 04 remains `PHASE_04_COMPLETE_CRM.md` at `6e16431`. This phase adds a provider-independent communication and ticket foundation. It does not connect WhatsApp, Instagram, Messenger, email, SMS, an ERP, or an AI service.

## What is implemented

- A tenant-scoped channel registry. The local channel is enabled and labeled recorded locally. WhatsApp, Instagram, Messenger, email, and SMS are seeded disabled and disconnected. The product does not ask for provider credentials and does not send.
- Conversations (`CN-#####`) and messages. Staff record incoming history, record outgoing history that already happened, or save a local outgoing draft. There is no Send action. `external_delivery` stays empty. A local row is never described as delivered.
- User-specific unread state. Only recorded incoming messages count. Drafts, outgoing records, and internal notes do not. Opening a conversation marks it read for that user when a newer incoming message exists.
- Tickets (`TK-#####`) with category, priority, status, due date, assignment, resolution summary, reopen reason, and history. A conversation does not create a ticket or a lead. A ticket does not move a lead. A lead does not close a ticket.
- Explicit ticket-to-conversation links. One customer can have many of each.
- Internal notes on conversations and tickets, separate from customer-facing messages. Customer notes remain on the existing customer activity record.
- In-app notifications for assignment and ticket status, with a dedupe key. No email, SMS, or push.
- Customer profile sections for conversations and tickets. Dashboard counts for open, unassigned, assigned, and unread conversations, and for open, assigned, overdue, resolved, and reopened tickets. No response-time, resolution-time, or satisfaction figures.
- Organization reporting timezone. Stored timestamps stay UTC. The owner sets a validated IANA zone. The default is UTC.
- Server-side customer and lead search at `/crm/search`, including name, identifier, and authorized contact details. The old 200-customer and 100-lead pickers are no longer loaded into those forms.
- Pipeline cards load 25 per stage, with Load more up to 500. Stage counts are the full authorized totals.
- Personal lead column order and saved ticket filters. Restricted field keys are still dropped. Preferences do not grant access.
- Task, follow-up, and ticket export through the existing workbook export. Ticket and historical message import through the existing exchange path. Imported messages are historical recorded rows. They do not become live incoming traffic and they do not trigger delivery.

## Configurable defaults, not client policy

Conversation statuses: New, Open, Pending, Resolved, Archived.

Ticket priorities: Low, Normal, High, Urgent.

Ticket categories: General inquiry, Order inquiry, Order amendment, Complaint, Delivery issue, Payment inquiry, Customer request, Other.

Ticket statuses: New, Open, In progress, Waiting for customer, Waiting for internal action, Resolved, Closed, Reopened. Resolved and Closed require a resolution summary. Reopened requires a reason. These labels can be renamed or disabled by an owner through the reference rows. Historical keys stay on the records.

New conversations start unassigned. There is no automatic routing.

## Identity matching

Creating a lead from a new name no longer reuses a customer on the first email or phone hit. If email and phone point at different customers, or more than one customer matches, the user must choose. If the only match is outside the user's access, the error does not name that customer. If exactly one visible customer matches, the user confirms that customer before the lead is saved.

Phone numbers are not globally unique. Identities are unique per organization, channel, and participant key. Nothing is auto-merged.

## Authorization

Owner: full tenant conversation and ticket access, including assign, resolve, and export, plus organization timezone and channel configuration. Task and follow-up export are owner grants.

Customer support: tenant-wide conversations and tickets, including assign and resolve. Support does not receive invoice, cost, or gross-profit access.

Sales: read and write conversations, messages, and tickets that are assigned to that salesperson. A salesperson can record communication on an assigned conversation. Transfer to someone else requires the assign grant, which sales does not have.

Manager: read conversations and tickets in the manager's department, including unassigned records in that department. No message-body grant, so message text is not opened from a ticket.

Employee: read assigned conversations, messages, and tickets.

Finance and marketing: no conversation, message, or ticket grants. A direct URL shows the closed-workspace page.

Platform administration remains outside tenant business data.

## Data model

Migration `0008_communications` adds channels, communication identities and link history, conversations, conversation events and per-user reads, messages, attachment metadata, ticket categories, statuses, priorities, tickets, ticket-conversation links, ticket events, internal notes, and notifications. Composite foreign keys keep customer, lead, channel, and conversation links inside one organization. Row level security is forced. Business numbers come from `conversation_counters` and `ticket_counters`.

```mermaid
erDiagram
  organizations ||--o{ channels : has
  channels ||--o{ conversations : carries
  customers ||--o{ conversations : may_link
  conversations ||--o{ messages : contains
  conversations ||--o{ conversation_events : records
  conversations ||--o{ conversation_reads : tracks
  customers ||--o{ tickets : may_link
  tickets ||--o{ ticket_events : records
  tickets }o--o{ conversations : ticket_conversation_links
  conversations ||--o{ internal_notes : may_have
  tickets ||--o{ internal_notes : may_have
```

Message attachments store a file name, content type, size, and `storage_state = metadata_only`. No file bytes are stored, no public URL is issued, and no remote file is fetched.

## Routes

- `/crm/inbox`, `/crm/inbox/new`, `/crm/inbox/[id]`
- `/crm/tickets`, `/crm/tickets/new`, `/crm/tickets/[id]`, `/crm/tickets/export`
- `/crm/channels`
- `/crm/notifications`
- `/crm/search`
- `/settings/organization`
- `/admin/access`
- `/api/health` and `/api/events`
- `/crm/tasks/export` and `/crm/follow-ups/export`

Desktop inbox is three panels. Narrow screens use the directory, then the conversation, with context beside it on large screens and below on small ones.

## Datasets

Conversation, message, and ticket are registered. Custom fields are allowed on conversations and tickets. Calculated columns stay off for those datasets. The three published invoice equations are unchanged.

Exchange templates exist for tickets, conversations, and recorded messages. Message import requires a conversation and rejects a repeated external reference. Formula-prefix protection is unchanged.

## Future WhatsApp adapter

This is a contract only. No webhook, token, template, or delivery code exists.

A later adapter would create a provider account row distinct from the CRM channel id. An incoming event would carry an external participant identity, an external conversation reference, and an external message reference. The adapter would dedupe on the provider message reference before inserting a CRM message. Content and media references would be normalized into the message and attachment metadata. Delivery status, provider errors, and retry metadata would stay on the provider side of the record, never in `recording_state`. An outgoing request would be a separate command from "record communication". Until that adapter exists, `external_delivery` remains empty and disconnected channels stay disconnected.

## Performance

Measured on this workstation against PostgreSQL in Docker (`plu-postgres`, localhost port 5433), in `plu_test`, after inserting 1,000 conversations, 10,000 recorded messages, and 1,000 tickets on top of the small lifecycle fixture.

| Query | Time |
| --- | --- |
| Inbox search | 16 ms |
| Open a conversation | 13 ms |
| Ticket search | 13 ms |
| Ticket board, 25 cards per status | 20 ms |
| Unread aggregate | 18 ms |
| Ticket dashboard aggregate | 8 ms |

The opened conversation returned 10 messages, which is the page cap behavior under the 50-message limit. The board returned 28 cards, not the full 1,000. Unread count was 1,000 because those benchmark messages were recorded incoming and unread. Open tickets were 1,003 including the lifecycle rows. These times are one local run. They are not a production capacity claim.

The invoice calculation path in the same Vitest run stayed at 10 / 38 / 306 queries and 300 / 3,000 / 30,000 calculations for 100 / 1,000 / 10,000 invoices (360 ms, 2,900 ms, 33,098 ms).

## Verification

Vitest, one clean run before the final ticket saved-view form: 12 files, 70 tests, 114.88 seconds. That run includes the Phase 05 database lifecycle, cross-tenant rejection, draft delivery staying empty, duplicate external reference rejection, and the benchmark above.

The engineering regression, one clean Vitest run after migration `0009`: 12 files, 71 tests, 138.54 seconds. The added test covers a stale customer version, an idempotency replay, a conflicting replay, the last owner, and the active-account limit. In that same run the inbox benchmark was list 16 ms, open 14 ms, tickets 12 ms, board 21 ms, unread 17 ms, dashboard 12 ms. The invoice path was 10 / 38 / 306 queries and 432 ms / 3,015 ms / 36,822 ms for 100 / 1,000 / 10,000 invoices. The earlier 33,098 ms and this 36,822 ms are two measurements of the same workload, not a regression threshold.

Playwright against the production build on `plu_e2e`, port 3100: 13 tests passed in 51.5 seconds. The suite records a conversation, an incoming message, a local draft, a ticket priority change, resolution, and reopen, shows finance denied the inbox, tickets, and access page, and shows the owner the users and access screen. Screenshots: `docs/screenshots/phase05-*.png`, including `phase05-access-desktop.png`.

The review database `plu` was migrated with `0009`. Invoices, customers, contacts, leads, tasks, follow-ups, conversations, messages, and tickets were 0, and the development organization active-account limit was 15. Empty screens from the earlier `0008` check remain in `docs/screenshots/review/phase05-*.png`. `plu_e2e` holds the synthetic browser fixtures from repeated suite runs.

No provider or AI endpoint is called. The draft and recorded rows keep an empty external delivery field.

## Assumptions and limits

- Department remains the assignment group used by the seeded roles. Migration `0009_operations` adds a teams table and an employee team column. No seeded role grants team scope, and there is no team screen yet.
- Attachment upload of file bytes is not implemented. Metadata only.
- First-response time is not stored or displayed. No external receive event exists to measure it.
- No SLA target, response target, or satisfaction score is invented.
- The ticket table uses the stable columns. Extra configured fields appear on the ticket record. Personal saved filters remember search, view, status, and priority.
- The inbox channel filter lists every registry row, including disconnected ones. Creating a conversation still uses only the local channel.
- A manager can see a department conversation in the directory and does not receive message text.
- Payment-inquiry tickets do not display invoice amounts. Finance fields stay behind the invoice grant.
- Local development passwords remain in seed and browser tests, as in earlier phases. They are not shown in the interface.

## Production engineering

This phase now includes the system-wide standards in `PRODUCTION_ENGINEERING_STANDARDS.md`, the role matrix in `ROLE_PERMISSION_MATRIX.md`, and the measurements in `CONCURRENCY_AND_LOAD_TEST_REPORT.md`.

Migration `0009_operations` adds record versions, the active-account limit, teams, idempotency keys, and change events. Owners manage accounts and custom roles at `/admin/access`. The default active-account limit is 15 and is stored on the organization. Customer and lead edits send a version. Repeated customer, lead, and ticket creates with the same idempotency key do not insert a second row. A second browser hears that a record changed and refreshes the open page when the form is clean. The stream does not carry the business record.

What remains partial is listed in the standards document: skeletons on every page, versions on every form, route-specific rate limits, structured logs, deadlock retry, and any HTTP soak. Phase 06 has not started.
