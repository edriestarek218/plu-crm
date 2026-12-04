# PLU Rust worker architecture

Date: 2026-12-04

## Current worker baseline

Current worker entry:

- `web/src/scripts/worker.ts`

Current queue authority:

- `web/src/server/jobs/queue.ts`
- `web/src/server/jobs/run.ts`

Current job guarantees:

- PostgreSQL durable queue
- 60-second lease semantics
- fence-token ownership
- retry limits
- idempotent enqueue
- transactional finish/cancel

## Rust target

Rust worker process:

- separate binary from API
- shared database crate for pool and tenant context
- bounded concurrency
- graceful shutdown
- lease renewal loop
- blocking-task isolation for heavy spreadsheet processing

## Migration rule

Do not run TypeScript worker and Rust worker simultaneously for the same job types.

Cutover plan:

1. pause queue mutation path
2. ensure no TS worker owns active jobs
3. start Rust worker
4. process preserved queued jobs with same lease and fence semantics

## Current implementation progress

Added:

- `backend/crates/worker/Cargo.toml`
- `backend/crates/worker/src/main.rs`

The worker binary is scaffolded only. DB-backed job execution parity is still pending.

## Local blocker

No Rust toolchain and no live local PostgreSQL engine were available, so worker integration tests and fence-race verification could not run.
