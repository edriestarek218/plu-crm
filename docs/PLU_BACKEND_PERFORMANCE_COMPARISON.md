# PLU backend performance comparison

Date: 2026-12-04

## TypeScript historical references

- 10 users: p95 338.1ms
- 15 users: p95 817.3ms in Phase 07
- 15 users: p95 756.3ms in Phase 09

## Rust comparison status

No valid Rust-side benchmark exists yet.

Reasons:

- Rust toolchain missing locally
- Docker/PostgreSQL runtime unavailable locally
- therefore no compiled Axum API, no Rust worker, no parity benchmark harness

## What was completed this cycle

- Rust workspace scaffold
- API/worker architecture and contract documents
- database migration and cutover strategy
- migration inventory

## Required benchmark plan once environment is restored

Measure TypeScript baseline and Rust candidate on identical:

- hardware
- DB fixture
- auth behavior
- connection limits
- mixed CRM/inbox/analytics/worker workload

Required loads:

- 1, 5, 10, 15, 30, 50 concurrent users

Required outputs:

- read and mutation p50 / p95 / p99
- throughput
- CPU / RAM
- DB wait and utilization
- event delay
- job throughput
- duplicate-operation count

## Acceptance state

Performance migration acceptance is blocked, not passed.
