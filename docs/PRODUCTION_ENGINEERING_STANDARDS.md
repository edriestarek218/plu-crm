# Production engineering standards

Date: 2026-12-02. These rules apply to every current and future PLU module. This pass extends Phase 05. It does not start Phase 06, and it does not connect WhatsApp, another provider, an AI agent, or an ERP.

The classifications below come from the code and the measurements in `CONCURRENCY_AND_LOAD_TEST_REPORT.md`, not from an earlier acceptance note.

## Gap analysis

| Requirement | Status |
| --- | --- |
| Stable record ids and one customer row shared by leads, tickets, and conversations | Already implemented and verified in Phases 04 and 05 |
| Historical calculation rows kept when inputs change | Already implemented. Published invoice equations and the isolated gross profit 5783.0920 are unchanged |
| Transaction-scoped tenant setting on pooled connections | Already implemented. `set_config(..., true)` runs inside the request transaction |
| One process-wide connection pool | Already implemented. Maximum 10, or 1 when the URL is the Vitest database. Idle timeout 20 seconds, connect timeout 10 seconds, max lifetime 30 minutes were added in this pass |
| Server authorization and row-level security | Already implemented and covered by the existing tenant tests |
| Optimistic assignment version on conversations and tickets | Already implemented and verified |
| Customer and lead record versions | Implemented in this pass. The customer form and the lead edit form send `expectedVersion`. A stale save returns a conflict and does not write. Contacts, tasks, and invoice inputs have the column or an existing status predicate, and their forms do not yet send a version |
| Idempotency keys for customer, lead, and ticket creation | Implemented when the form sends a key. The same key and the same content return the original record. A repeated key with different content is rejected. Client button disabling is not the only check |
| Cross-user refresh | Partial. `/api/events` streams entity type, record id, change type, version, and time after the write commits. The shell refreshes the current route unless a form is marked dirty. This is a 2 second poll of `change_events` on the shared pool, not a WebSocket and not Redis |
| Route refresh after a mutation | Already the Next.js redirect behavior. It reloads the destination route. It is not a field-level cache bus |
| Loading states | Partial. Customer save and the access forms show Saving or Creating and disable that button. Other forms still use an ordinary submit button. Page skeletons are not applied across the CRM |
| Scoped locking | Partial. The pending button disables that form. Database transactions are not held while the person is typing |
| Users, roles, and the active-account limit | Implemented for the owner at `/admin/access`. The limit is `organizations.active_user_limit`, default 15. Creating or activating an account takes a transaction advisory lock and refuses to pass the limit. The last active owner cannot be deactivated or moved off the owner role |
| Custom roles | Implemented. A custom role can include only grants the acting owner already has. Platform administration cannot be assigned here |
| Session effect of access changes | Implemented for the next request. `getSession` reloads grants and rejects an inactive user. There is no session table, so a still-active user's other browsers are not revoked individually |
| Login rate limit | Implemented in memory for one process: 8 failed attempts per email per minute. A successful sign-in clears that count. It does not cover search, writes, or imports, and it does not span multiple processes |
| Health check | Implemented at `/api/health`. It returns status and database time. It does not return credentials |
| Structured request logs, pool metrics, and deadlock retry | Missing |
| Per-route rate limits, request size limits, and upload progress | Missing. Attachment bytes are still not stored |
| Team scope in authorization | The `teams` table and `employees.team_id` exist. No seeded role uses a team grant, so sales, manager, and employee visibility is unchanged. There is no team administration screen |
| Email invitation | Missing. The owner types an initial password. The password is hashed and is not shown again |
| Heavy work moved off the request | Not changed. Import confirmation and the 10,000-invoice calculation still run inside the request. No Redis, Celery, or extra service was added |
| HTTP load, soak, spike, and mixed workload | Not run. k6 is not installed. The measurements that were run are database-level and are recorded in the load report |
| Cloud sizing and monthly cost | Blocked. No cloud resources were created |

## Single source of truth

Customers, contacts, leads, tasks, follow-ups, conversations, messages, and tickets keep their own ids and point at related records. A customer edit updates the customer row. Related screens read that row. A lead stage change writes the lead and a stage history row in the same transaction. Ticket assignment writes the ticket and an assignment event in the same transaction.

Locked calculation history is not rewritten by a later customer edit. This pass does not add a job that recalculates published invoices.

## Invalidation

| Change | What refreshes |
| --- | --- |
| Customer create or update | The customer route after redirect, plus a `customer` change event |
| Lead create, update, or stage move | The lead route after redirect, plus a `lead` change event |
| Ticket create or update | The ticket route after redirect, plus a `ticket` change event |
| User activate, deactivate, or role change | The access page after redirect, plus a `user` change event. The affected person's next request reloads grants |

The live stream asks the current page to refresh when an event arrives and the open form is not dirty. It does not push the business record. A dirty customer or other form that includes the dirty watcher keeps what the person typed.

## Idempotency and conflicts

Keys are stored per organization, actor, and operation. The reserve and the record insert share one transaction, so a thrown error removes the key as well. A normal `{ ok: false }` return still commits, which is the existing service convention, so keys are reserved only after the operation has passed validation and is about to insert.

Customer and lead updates compare `record_version` when the form sends it, then increment it. Ticket and conversation assignment already compare `assignment_version`. A conflict tells the person to reload, keep their notes, and apply the change again. The form is not silently overwritten.

Ordinary editing does not take a long-lived row lock. The user-limit check uses a transaction advisory lock so two activations cannot both pass the count.

## Connection budget

Measured on the local PostgreSQL 16.16 container: `max_connections` 100, `shared_buffers` 128MB. One Next.js process uses one pool of 10 connections. Vitest forces the pool to 1 on its database. There is no background worker and no PgBouncer. Reserve about 10 connections for administration. One application instance uses 10 of 100. Two instances would use 20. The tenant setting is transaction-local, so a pooled connection does not keep the previous organization.

Do not set a global statement timeout under one minute. The published 10,000-invoice calculation has measured about 33 seconds.

## Scalability

The Next.js server and the server actions are stateless apart from the process-local login limiter and the process-local pool. PostgreSQL holds the records, the versions, the idempotency keys, and the change events. Those are safe to share across instances. Horizontal copies of the app are possible until the combined pools approach `max_connections`. The login limiter would need a shared store before it is treated as a control across instances. Background processing is not a separate process today.

The required design point is 15 active employees. The database waves in the load report are not a claim that 30, 50, or 100 concurrent employees are supported. A later shared pooler is justified only after measured connection wait, not before.

## Permanent policy

A new page uses the shared tenant transaction, the shared pool, server-side grants, record versions on mutable records, idempotency on creates that can be retried, a change event after a successful write, and the shared submit control. It does not add a second cache library, a private connection pool, or a broadcast of confidential fields.
