# System architecture

One Next.js process serves the CRM. PostgreSQL holds tenant data. The application role `plu_app` is the only role the web process uses for tenant queries. The maintainer role is used by migrations, the worker's organization list, and local administration.

Each request loads the session from the `plu_session` cookie and `auth_sessions`, then loads grants from `app_user_access`. Grants are not trusted from the cookie.

Writes that must be retried use `idempotency_keys`. Mutable operational rows carry `record_version`. A stale version returns a conflict and does not overwrite. Successful writes insert `change_events`. The browser stream polls those events every 15 seconds and hides entity types the session cannot read. The web process does not hold a `LISTEN` connection.

The worker claims `jobs` with `FOR UPDATE SKIP LOCKED`, renews a 60 second lease every 15 seconds, and can finish a job only when the fence token still matches. It is one pass, not a daemon. Its pool maximum is 2.

A shared PostgreSQL instance can host a separate logical database for the ERP with a separate role. PLU does not write ERP tables. The integration seam is `external_order_refs` and `integration_outbox`.
