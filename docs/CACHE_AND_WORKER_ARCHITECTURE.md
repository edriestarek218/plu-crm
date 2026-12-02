# Cache and worker architecture

Date: 2026-12-03.

## Requests and cache

Pages are server-rendered for the signed-in organization. There is no shared public cache of tenant responses and no second client cache library. Next.js still deduplicates work inside one render. Mutations redirect or return to the same form. The event stream refreshes the open route only when no form is marked dirty and the tab is visible.

The stream used to query `change_events` every 2 seconds for each open tab. It now waits 15 seconds and checks that the session id is still the one that opened the stream. A revoked or deactivated session stops the stream on that check. Inserts into `change_events` also `NOTIFY plu_changes` with the organization id only. The web process does not yet keep a `LISTEN` connection, so the wake-up is available for the next step and the 15-second read is the current behavior. At 15 open tabs that is 60 reads a minute instead of 450.

Permission decisions are read from `app_user_access` on the request. They are not taken from the cookie.

## Worker

`npm run worker` is a separate process. It lists organizations with the maintainer connection, then claims work with the application role inside a transaction that sets the tenant for that organization only. The claim uses `FOR UPDATE SKIP LOCKED` and a 60-second lease. A second claim of the same idempotency key returns the original job. One pass handles one job per organization and exits. It does not publish a calculation result if `recalculateAll` throws. Ordinary creates and edits are not queued.

The interactive pool remains 10 connections. The worker opens its own short-lived connections and then exits, so it does not hold the interactive pool.

## Not in this design

Redis, Celery, Kafka, Kubernetes, and PgBouncer are not added. A long-running worker daemon, shared login limits, and a measured cache-hit counter are still open.
