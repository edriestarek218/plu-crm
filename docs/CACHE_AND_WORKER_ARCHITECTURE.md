# Cache and worker architecture

Date: 2026-12-03.

## Requests and cache

Pages are server-rendered for the signed-in organization. There is no shared public cache of tenant responses and no second client cache library. Next.js still deduplicates work inside one render. Mutations redirect or return to the same form. The event stream refreshes the open route only when no form is marked dirty and the tab is visible.

The stream used to query `change_events` every 2 seconds for each open tab. It now waits 15 seconds and checks that the session id is still the one that opened the stream. A revoked or deactivated session stops the stream on that check. Inserts into `change_events` also `NOTIFY plu_changes` with the organization id only. The web process does not yet keep a `LISTEN` connection, so the wake-up is available for the next step and the 15-second read is the current behavior. At 15 open tabs that is 60 reads a minute instead of 450.

Permission decisions are read from `app_user_access` on the request. They are not taken from the cookie.

## Worker

`npm run worker` is a separate one-shot process. It lists organizations with the maintainer connection, then claims work with the application role. The claim uses `FOR UPDATE SKIP LOCKED`. A job is eligible when it is queued, or when it is processing and its lease has expired, and when `attempts` is still below `max_attempts` (default 5). Claiming increments `fence_token`. The worker renews the 60 second lease every 15 seconds on a separate connection, so the financial transaction does not hold the job row. `finishJob` and the end-of-transaction fence check both require the same fence and status `processing`. An expired worker cannot commit after another worker has claimed the job. Cancelling a processing job also moves the fence.

Job types in use are `finance.recalculate`, `finance.import`, and `finance.reconcile`. The same idempotency key returns the original job. One pass handles one job per organization and exits. A thrown calculation does not mark a stolen job failed. Ordinary customer, lead, and ticket edits are not queued. Import and exchange confirmation of more than 250 rows is queued; the write itself remains one transaction.

The interactive pool remains 10 connections. The worker sets its own pool maximum to 2 and disables its statement timeout. It does not hold the interactive pool after it exits.

The event stream drops finance entities unless the session grant matches that entity. `external_order` and `operational_handover` require order or sales-operations read. Evidence and target events require evidence or target read. Unknown entity types are hidden. The worker's service session can also commit a queued `external_order_ref` import because that import uses `sales.orders:write`.

## Not in this design

Redis, Celery, Kafka, Kubernetes, and PgBouncer are not added. A long-running worker daemon, shared login limits, and a measured cache-hit counter are still open.
