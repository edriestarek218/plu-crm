# Production engineering standards

Date: 2026-12-03. These rules apply to every current and future PLU module. Phase 07 keeps the Phase 06 sessions, versions, job queue, and period analytics, and adds finance operations on the same services. It does not connect WhatsApp, another provider, an AI agent, an ERP, or payroll.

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
| Customer, lead, contact, invoice, and custom-field versions | Customer updates, lead updates, pipeline moves, task completion, contact updates, invoice cost saves, and an existing custom-field value require the current version. A stale save returns a conflict and does not write. Creating a record does not require a prior version |
| Idempotency keys for customer, lead, and ticket creation | Implemented when the form sends a key. Task creation, conversation creation, local message recording, and job submission use the same rule. The same key and the same content return the original record. A repeated key with different content is rejected |
| Cross-user refresh | Partial. `/api/events` polls `change_events` every 15 seconds, closes when the tab is hidden, and stops when the session id no longer matches. A dirty form is not overwritten. Inserts notify `plu_changes`, and the web process does not listen yet |
| Route refresh after a mutation | Already the Next.js redirect behavior. It reloads the destination route. It is not a field-level cache bus |
| Loading states | App routes share one skeleton. Customer save and the access forms show a pending label and disable that button. Other forms still use an ordinary submit button |
| Scoped locking | Partial. The pending button disables that form. Database transactions are not held while the person is typing |
| Users, roles, and the active-account limit | Implemented for the owner at `/admin/access`. The limit is `organizations.active_user_limit`, default 15. Creating or activating an account takes a transaction advisory lock and refuses to pass the limit. The last active owner cannot be deactivated or moved off the owner role |
| Custom roles | Implemented. A custom role can include only grants the acting owner already has. Platform administration cannot be assigned here |
| Session effect of access changes | `auth_sessions` stores the session id, creation time, last activity, expiry, and revocation. The cookie carries that id. Deactivation, access reset, and password replacement revoke the affected sessions. The next request reloads grants |
| Login rate limit | Implemented in memory for one process: 8 failed attempts per email per minute. A successful sign-in clears that count. It does not cover search, writes, or imports, and it does not span multiple processes |
| Health check | Implemented at `/api/health`. It returns status and database time. It does not return credentials |
| Structured request logs, pool metrics, and deadlock retry | Deadlock and serialization retry exists for repeatable transactions, three attempts, codes 40P01 and 40001. `proxy.ts` writes one JSON line per matched request with method, path, and duration. It does not log cookies or bodies. Pool-wait time is still not collected |
| Per-route rate limits, request size limits, and upload progress | Finance review is limited to 30 calls a minute and a reconciliation scan to 10 a minute, both in `rate_buckets`. Login limiting stays in memory for one process. Request body limits and upload progress are still missing. Attachment bytes are still not stored |
| Team scope in authorization | Teams can be created on the access page. `crm.customers:team` limits customers to the person's team when the role has neither department nor customer-write access. Seeded sales, manager, and employee visibility is unchanged |
| Email invitation | No mail provider is connected. The owner can generate a 20-character temporary password on the server. It is shown once, hashed, expires in 24 hours, and must be replaced at the next sign-in. An existing password cannot be retrieved |
| Heavy work moved off the request | `jobs` and `npm run worker` claim one job per organization with `FOR UPDATE SKIP LOCKED`. The worker renews a 60 second lease every 15 seconds and can commit only while its fence token still matches. Import confirmation and exchange confirmation stay in the request at or below 250 rows. Above that they are queued as `finance.import` and the write stays one transaction. `finance.recalculate` and `finance.reconcile` use the same queue. Ordinary customer, lead, ticket, and task saves stay in the request |
| HTTP load, soak, spike, and mixed workload | Measured with an authenticated Node harness because k6 is not installed. Results are in the load report. 10 users stay under a 500 ms p95. 15 users do not. A 30–60 minute soak was not run |
| Cloud sizing and monthly cost | Blocked. No cloud resources were created |

## Single source of truth

Customers, contacts, leads, tasks, follow-ups, conversations, messages, and tickets keep their own ids and point at related records. A customer edit updates the customer row. Related screens read that row. A lead stage change writes the lead and a stage history row in the same transaction. Ticket assignment writes the ticket and an assignment event in the same transaction.

Locked calculation history is not rewritten by a later customer edit. A queued `finance.recalculate` job recalculates published invoice equations and then syncs finance exceptions. An approved snapshot in `finance_approvals` is not rewritten when a later calculation changes. A material cost change supersedes the approval instead.

## Invalidation

| Change | What refreshes |
| --- | --- |
| Customer create or update | The customer route after redirect, plus a `customer` change event |
| Lead create, update, or stage move | The lead route after redirect, plus a `lead` change event |
| Ticket create or update | The ticket route after redirect, plus a `ticket` change event |
| User activate, deactivate, or role change | The access page after redirect, plus a `user` change event. The affected person's next request reloads grants |
| Invoice cost, import, or finance review | The finance route after redirect, plus an invoice, exception, or reconciliation event. The event stream hides finance events from sessions that lack the matching grant |

The live stream asks the current page to refresh when an event arrives and the open form is not dirty. It does not push the business record. A dirty customer or other form that includes the dirty watcher keeps what the person typed.

## Idempotency and conflicts

Keys are stored per organization, actor, and operation. The reserve and the record insert share one transaction, so a thrown error removes the key as well. A normal `{ ok: false }` return still commits, which is the existing service convention, so keys are reserved only after the operation has passed validation and is about to insert.

Customer and lead updates compare `record_version` when the form sends it, then increment it. Ticket and conversation assignment already compare `assignment_version`. A conflict tells the person to reload, keep their notes, and apply the change again. The form is not silently overwritten.

Ordinary editing does not take a long-lived row lock. The user-limit check uses a transaction advisory lock so two activations cannot both pass the count.

## Connection budget

Measured on the local PostgreSQL 16.16 container: `max_connections` 100, `shared_buffers` 128MB. One Next.js process uses one pool of 10 connections unless `PLU_POOL_MAX` is set. Vitest forces the pool to 1 on its database. The worker sets `PLU_POOL_MAX` to 2 and disables its statement timeout. It is still one pass and does not keep a pool after it exits. The web process does not hold a `LISTEN` connection. There is no PgBouncer. Reserve about 10 connections for administration. One application instance plus one worker uses about 12 of 100 while a job is running. The tenant setting is transaction-local, so a pooled connection does not keep the previous organization.

Interactive transactions set `statement_timeout` to `PLU_STATEMENT_TIMEOUT`, default `90s`. Do not set that below one minute. The published 10,000-invoice calculation has measured about 33 seconds, and the worker turns the timeout off so a long job is not cancelled by the interactive limit.

## Scalability

The Next.js server and the server actions are stateless apart from the process-local login limiter and the process-local pool. PostgreSQL holds the records, the versions, the idempotency keys, and the change events. Those are safe to share across instances. Horizontal copies of the app are possible until the combined pools approach `max_connections`. The login limiter would need a shared store before it is treated as a control across instances. Background processing is a separate one-shot worker. It is not a long-running daemon.

The required design point is 15 active employees. The database waves in the load report are not a claim that 30, 50, or 100 concurrent employees are supported. A later shared pooler is justified only after measured connection wait, not before.

## Permanent policy

A new page uses the shared tenant transaction, the shared pool, server-side grants, record versions on mutable records, idempotency on creates that can be retried, a change event after a successful write, and the shared submit control. It does not add a second cache library, a private connection pool, or a broadcast of confidential fields.

Sales operations uses that same path. Order-reference intake is limited to 60 saves per user per minute. Exchange imports of those references skip that personal limit because the import is already an authorized job, and they still use idempotency. Confirmation of an order is stored only when the caller marks the response authoritative. Cost and gross profit stay off the sales pages and off the outbox payload.
