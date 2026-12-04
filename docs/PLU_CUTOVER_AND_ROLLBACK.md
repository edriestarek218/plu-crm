# PLU cutover and rollback

Date: 2026-12-04

## Cutover prerequisites

Before any Rust backend cutover:

- recoverable PostgreSQL backup verified
- historical Drizzle schema compatibility verified
- auth compatibility verified
- published-equation parity verified
- queue/job ownership parity verified
- inbox concurrency parity verified
- frontend contract parity verified
- integration and browser tests green

## Safe cutover order

1. Disable TypeScript mutation entrypoints for targeted domains
2. Stop TypeScript worker for migrated job types
3. Drain in-flight processing
4. Start Rust API and worker
5. Route frontend to Rust `/api/v1`
6. Validate critical smoke flows
7. Re-enable queued processing

## Rollback rule

Do not roll back to an implementation that cannot interpret the live schema or job state.

Rollback must preserve:

- sessions
- queued jobs
- equation versions
- ownership versions
- handling-mode state
- audit history

## Current state

No cutover occurred in this cycle. The TypeScript backend remains authoritative.
