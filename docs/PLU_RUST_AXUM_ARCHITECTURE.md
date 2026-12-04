# PLU Rust / Axum architecture

Date: 2026-12-04
Checkpoint baseline: `5ffdc63`

## Objective

Migrate the authoritative PLU backend from the current TypeScript / Next.js server layer to a Rust modular monolith built with:

- Axum for `/api/v1`
- Tokio for async runtime
- SQLx for PostgreSQL access and transactions
- Tower / Tower HTTP for middleware
- Rust worker processes for durable jobs
- Server-Sent Events for authenticated realtime updates

The frontend remains Next.js / React / TypeScript.

## Current baseline

The live business authority is still the TypeScript layer under `web/src/server/` and the Server Actions under `web/src/app/*actions.ts`.

Key current authorities:

- Auth/session: `web/src/server/auth.ts`
- Tenant context and transaction-local `app.current_org`: `web/src/server/tenant.ts`
- RBAC grants: `web/src/server/permissions.ts`, `web/src/server/access.ts`
- CRM/inbox: `web/src/server/crm/*.ts`
- Finance/equations: `web/src/server/formula/*.ts`, `web/src/server/formula-admin.ts`, `web/src/server/invoices.ts`
- Durable jobs: `web/src/server/jobs/*.ts`, `web/src/scripts/worker.ts`
- Analytics: `web/src/server/analytics/*.ts`

## Rust workspace layout

Implemented scaffold:

```text
backend/
├── Cargo.toml
├── rust-toolchain.toml
└── crates/
    ├── api/
    ├── core/
    ├── database/
    ├── integrations/
    ├── test-support/
    └── worker/
```

Purpose by crate:

- `api`: Axum router, auth middleware, request validation, SSE, OpenAPI
- `core`: domain types and invariants shared by API and worker
- `database`: SQLx pool management, tenant context helpers, migrations baseline checks
- `integrations`: provider-independent external adapters, feature-flagged fake/live implementations
- `worker`: background job execution and lease renewal
- `test-support`: parity fixtures, golden vectors and DB-backed integration setup

## Runtime topology

```text
same-origin HTTPS
browser -> Next.js frontend -> Rust API (/api/v1)
                               -> Rust SSE (/api/v1/events)
                               -> PostgreSQL

Rust worker -> PostgreSQL durable jobs
```

Next.js remains responsible for:

- SSR and route rendering
- frontend-only transport code
- static assets and UI state

Rust becomes responsible for:

- authentication authority
- sessions
- business mutations and reads
- background jobs
- integrations
- equation authority
- idempotency and concurrency enforcement

## Migration guardrails

- Do not run Rust and TypeScript mutation paths against the same production operations simultaneously.
- Do not run old and new workers on the same job types together.
- Preserve historical Drizzle migration chain; add a Rust compatibility strategy instead of replaying old migrations as new SQLx migrations.
- Preserve published finance equations unchanged.
- Keep Meta WhatsApp and Groq disabled.

## Implemented scaffold status

Added:

- `backend/Cargo.toml`
- `backend/rust-toolchain.toml`
- crate manifests for `api`, `core`, `database`, `integrations`, `worker`, `test-support`
- initial Axum app scaffold in `backend/crates/api/src/main.rs`
- initial SQLx pool + tenant context helper in `backend/crates/database/src/lib.rs`
- initial SSE and OpenAPI exposure scaffold
- initial fake adapter availability in `backend/crates/integrations/src/lib.rs`

## Current blockers

Full backend migration acceptance is currently blocked locally by:

1. Rust toolchain not installed (`rustc` / `cargo` missing)
2. Docker Desktop engine unavailable, so PostgreSQL-backed Rust integration tests cannot run

These blockers prevent verified completion, but not architecture, contract, inventory and cutover preparation.
