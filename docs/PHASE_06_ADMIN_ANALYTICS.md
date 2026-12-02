# Phase 06 — Administration, analytics, workers, and hardening

Date: 2026-12-03. Continues from `ba9c9f7`. Phase 07 has not started. No WhatsApp, external AI, ERP, or payroll logic was added.

## What this phase adds

- Account creation can generate a 20-character temporary password. It is shown once in the browser, hashed with bcrypt, and must be replaced at the next sign-in. It expires after 24 hours. Resetting access does the same and revokes that person's sessions. An existing password cannot be retrieved.
- Sign-in creates an `auth_sessions` row. The cookie carries that session id. A missing, revoked, or expired session is rejected. Deactivation revokes the person's sessions. Replacing a password revokes the old sessions and starts a new one. The next request reloads grants from the database.
- The active-account limit is unchanged and still locked inside the transaction. The owner is an active login and uses one seat. An employee row without a login does not. The page states that.
- Teams can be created and stored. A custom role that has `crm.customers:team` and no department or customer-write grant sees customers assigned to that team. Seeded sales, manager, and employee visibility is unchanged.
- Customer updates and lead updates require the record version. Pipeline moves and task completion do too. A stale customer save stays on the form with the typed values and the conflict message.
- Task creation, conversation creation, and local message recording accept the same idempotency rule as customers, leads, and tickets.
- `/analytics` counts records created in the organization timezone for the selected calendar period and compares the previous calendar period, or the previous equal-length window for rolling ranges. Invoice status counts stay the current calculated results and are labeled that way. Empty periods say there is no comparable data or no records. No score, revenue, SLA, or satisfaction figure is invented.
- `/admin/operations` lists durable jobs. `npm run worker` claims one leased job per organization with `FOR UPDATE SKIP LOCKED`, runs invoice recalculation only for `finance.recalculate`, and can finish a job whose lease expired. The test queues one job, returns the same job for the same key, claims it, and cancels it. The access form has a Generate password button that asks the server for the temporary password.
- App routes use one shared skeleton while a page is loading. Hidden browser tabs close the event stream. The stream rechecks the session and polls every 15 seconds instead of every 2. A database trigger can wake `plu_changes`; the stream does not yet listen on that channel.

## Still open

These are not done, and this phase does not call the CRM production-ready:

- HTTP load, spike, soak, and the 15-user mixed workload were not run. The earlier database waves remain database measurements only.
- Contact edits, invoice inputs, and custom fields do not all send a version.
- Dashboard card order and hidden cards are not saved as a personal layout. The period is chosen on the analytics page.
- Login limiting is still process-local. `rate_buckets` exists for a later shared limiter and is not wired to sign-in.
- Attachment bytes are still not stored.
- A local backup of the isolated end-to-end database was restored into `plu_restore_check` and then removed. The review database was not overwritten. Production disaster recovery, off-site copies, and attachment bytes are still open.
- Structured request logs and pool-wait metrics are not collected.

## Verification

Vitest, after migration `0010_phase06`: 13 files, 73 tests, 118.11 seconds. Phase 05 bench in that run: setup 301 ms, list 16, open 15, tickets 13, board 20, unread 17, dashboard 12, inbox 11. Invoice path in the same run: 100 records 388 ms and 10 queries, 1,000 records 2,605 ms and 38 queries, 10,000 records 34,133 ms and 306 queries. The published gross-profit fixture remains 5783.0920. The job claim was rechecked after the claim query was returned to `FOR UPDATE SKIP LOCKED`.

Playwright against the production build on port 3100 and `plu_e2e`: 14 tests passed in 1.2 minutes, including analytics, operations, and the generate-password control. Screenshots: `docs/screenshots/phase06-analytics-desktop.png`, `phase06-operations-desktop.png`, `phase06-access-desktop.png`.

Review database `plu` after `0010_phase06`: customers, contacts, leads, tasks, follow-ups, conversations, messages, tickets, invoices, jobs, teams, and sessions are 0. `active_user_limit` is 15.

Backup: `pg_dump` of `plu_e2e` restored into an isolated database. Both copies had 8 users, 8 invoices, 29 formula versions, and the same latest migration hash. The dump and the restore database were deleted. `plu` was not restored over.

HTTP load for 1, 5, 15, 30, and 50 users, the mixed workload, the spike, and the 30–60 minute soak were not measured. k6 is not installed. The database waves in the load report are not that test. This phase is not production-ready.
