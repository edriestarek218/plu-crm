# PLU equation parity report

Date: 2026-12-04

## Scope

Published equations that must remain unchanged:

- `EQ-FIN-DUP-001`
- `EQ-FIN-GP-001`
- `EQ-FIN-STATUS-001`

Verified gross profit fixture:

- `5783.0920`

## Current TypeScript authority

Current authoritative implementation:

- `web/src/server/formula/engine.ts`
- `web/src/server/formula/eval.ts`
- `web/src/server/formula/parser.ts`
- `web/src/server/formula-admin.ts`

Exact arithmetic currently uses `Decimal.js`.

## Rust parity target

Rust target arithmetic:

- `rust_decimal`

Required parity dimensions:

- null vs zero handling
- blank input behavior
- negative values
- duplicate invoice counting by department
- status precedence
- percentage handling
- published-version test gating

## Current migration progress

Implemented in this cycle:

- Rust workspace scaffold with `plu-core`
- published-equation metadata mirrored in `backend/crates/core/src/finance.rs`
- test-support fixture exposing `5783.0920`

Not yet verified:

- Rust parser/evaluator parity against TypeScript
- DB-backed differential tests
- Rust publication workflow parity

## Blocking conditions

No Rust toolchain and no Docker/Postgres runtime were available locally, so parity compilation and differential execution are blocked.

## Required next verification

1. port parser/evaluator into Rust
2. build golden vectors from:
   - `web/src/server/formula/engine.test.ts`
   - `web/src/server/phase07.integration.test.ts`
   - `web/src/server/exchange.integration.test.ts`
3. run differential tests row-by-row between TypeScript and Rust
4. cut reports only after zero published-equation drift
