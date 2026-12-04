# PLU deployment guide

Date: 2026-12-04

## Target deployment topology

- Next.js frontend container
- Rust Axum API container
- Rust worker container
- PostgreSQL container or managed PostgreSQL

## Current status

Only the frontend / current TypeScript backend deployment path is operational today.

Rust deployment is scaffolded architecturally but not built locally because:

- `cargo` is not installed
- Docker Desktop engine is unavailable

## Required Rust deployment steps

1. Install Rust toolchain
2. Restore Docker Desktop engine
3. Build `backend/crates/api`
4. Build `backend/crates/worker`
5. Add multi-stage Dockerfiles for both binaries
6. Run with non-root identity
7. Route same-origin `/api/v1` traffic to Axum

## Health endpoints

Planned:

- `/api/v1/health`
- readiness check with DB connectivity
- restricted diagnostics

## Rollback

Rollback must follow `docs/PLU_CUTOVER_AND_ROLLBACK.md`.
