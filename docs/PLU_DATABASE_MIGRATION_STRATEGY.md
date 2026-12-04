# PLU database migration strategy

Date: 2026-12-04

## Principle

PostgreSQL remains the authoritative database. The Rust migration must preserve:

- existing primary keys
- foreign keys
- unique constraints
- indexes
- RLS policies
- historical data
- equation versions
- sessions
- audit history

## Historical baseline

Current schema baseline is the existing Drizzle chain in `web/drizzle/0000..0014`.

Rust / SQLx must not:

- replay those historical migrations as new SQLx migrations
- truncate or rebuild the database
- create a replacement database for migration convenience

## Compatibility approach

1. Preserve `web/drizzle` as the historical source.
2. Create a Rust-side schema compatibility check layer that:
   - inspects required tables/columns/indexes
   - fails startup if schema is incompatible
3. Only new, forward-compatible migrations after cutover should be authored once under a single authoritative workflow.

## Tenant context and RLS

Current TypeScript behavior:

- transaction-local `set_config('app.current_org', ..., true)`
- optional transaction-local statement timeout

Rust target:

- each request/mutation starts a SQLx transaction
- set `app.current_org` inside that transaction
- never leak tenant context across pooled connections

## Clean install vs upgrade

### Clean install

Blocked in this cycle because local Rust toolchain and Docker/Postgres runtime were unavailable.

Planned verification:

- bootstrap empty Postgres
- apply historical Drizzle migrations
- run Rust compatibility check
- run Rust integration tests

### Upgrade from existing database

Planned verification:

- backup existing DB
- apply only new forward-compatible changes
- run data-count, schema and published-equation parity checks
- verify 0013 and 0014 compatibility

## 0013 and 0014 focus

- `0013_studio_access`: ScorTech technical isolation
- `0014_conversation_ownership`: handling mode, actor attribution, AI dispatch jobs

Rust auth, RBAC, inbox and worker code must understand both.

## Current blocker

No live local Postgres engine was available during this cycle, so compatibility verification remains pending.
