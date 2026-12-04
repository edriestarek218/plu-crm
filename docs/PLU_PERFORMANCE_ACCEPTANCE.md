# PLU performance acceptance

Date: 2026-12-04. Status of this upgrade cycle: **BLOCKED** — Docker Desktop / local Postgres were unavailable, so HTTP load and soak were not re-measured on the upgraded tree. No new percentiles are claimed here. Cite only the prior baselines in `CONCURRENCY_AND_LOAD_TEST_REPORT.md`.

## Acceptance targets (unchanged)

| Target | Threshold |
| --- | --- |
| Normal page / read p95 at 15 concurrent signed-in users | ≤ 500 ms |
| Mutation sample p95 (order-reference writes or equivalent) | ≤ 1 s |
| Unexpected error rate at 15 users | < 0.1% |
| Lost updates / unintended duplicates | None |
| Connection exhaustion under the required local workload | None |
| Unhandled deadlocks | None (retry on `40P01` / `40001`) |

The active-account entitlement of 15 is not a measured capacity claim. Capacity is whatever the re-run proves.

## Prior baselines (do not treat as this-cycle results)

Source: `docs/CONCURRENCY_AND_LOAD_TEST_REPORT.md` (measured 2026-12-03 / Phase 09 on 2026-12-04). Environment: local Windows machine, PostgreSQL 16 in Docker, one Next.js process, pool maximum 10.

### Phase 07 HTTP (authenticated harness, `plu_load`)

| Users | Requests | p50 | p95 | p99 | Errors |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 452 | 31 ms | 60.9 ms | 82.8 ms | 0 |
| 5 | 1,027 | 63.8 ms | 133.5 ms | 152.8 ms | 0 |
| 10 | 822 | 158.1 ms | **338.1 ms** | 397.9 ms | 0 |
| 15 | 594 | 312 ms | **817.3 ms** | 1,812.7 ms | 0 |
| 30 | 856 | 658.4 ms | 1,210.2 ms | 1,411.1 ms | 0 |
| 50 | 795 | 1,214.3 ms | 2,176.1 ms | 2,612.2 ms | 0 |

15-user read p95 **817.3 ms** missed the 500 ms target. 10-user p95 **338.1 ms** was under 500 ms on that path mix.

### Phase 09 HTTP (heavier sales-inclusive path mix, raw `docs/phase09-http-load.json`)

| Users | Requests | p50 | p95 | p99 | Errors |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 139 | 66.8 ms | 277.8 ms | 725 ms | 0 |
| 5 | 170 | 386.1 ms | 1,000.9 ms | 1,254.5 ms | 0 |
| 10 | 251 | 499.1 ms | 1,273.7 ms | 1,940.1 ms | 0 |
| 15 | 518 | 391.2 ms | **756.3 ms** | 894 ms | 0 |
| 30 | 786 | 705.4 ms | 1,349 ms | 1,539.3 ms | 0 |
| 50 | 781 | 1,200 ms | 2,185.8 ms | 2,539.5 ms | 0 |

15-user read p95 **756.3 ms** still missed 500 ms. Order-reference mutation sample (10 sales accounts, 80 requests): p95 **370.3 ms** (met ≤ 1 s). That mutation sample was not a 15-user mixed soak.

### Concurrent DB waves and soak (same report)

- Ticket-directory concurrent waves (1–50 transactions): wall-clock 16–33 ms; no connection error; pool max 10.
- A 30-minute soak attempt at 15 users did **not** complete: first windows timed out at 15 s client timeout; run stopped; no soak file kept.

## This upgrade cycle

| Item | Result |
| --- | --- |
| Docker Desktop / local Postgres (`localhost:5433`) | Unavailable during this cycle |
| HTTP load re-run on upgraded tree | **BLOCKED** |
| 30-minute soak | **BLOCKED** |
| New p95 / throughput numbers | **None claimed** |

Unit Vitest (no database) passed in this cycle (see `PLU_ACCEPTANCE_REPORT.md`). That is not a performance result.

## What to re-run when Postgres is available

1. Start Docker Desktop, bring up `plu-postgres` (`docker-compose` / host port 5433), apply migrations through `0014` (and `0013_studio_access` if not already applied).
2. Seed or restore an isolated load database comparable to `plu_load` (prior fixture plus synthetic invoices as in the Phase 07/09 harness).
3. Production build of `web/`, then the authenticated HTTP harness at **1, 5, 10, 15, 30, 50** users (same method as `CONCURRENCY_AND_LOAD_TEST_REPORT.md`). Record raw JSON next to `docs/phase09-http-load.json`.
4. Mutation sample: order-reference writes (or the current sales write path) with p95 ≤ 1 s.
5. Optional second pass: 15 readers while the worker recalculates invoices.
6. Attempt a completed **30-minute soak** at 15 users; keep the result file only if windows complete without universal timeouts.
7. Update this file and `CONCURRENCY_AND_LOAD_TEST_REPORT.md` with measured figures only — no extrapolation.

## Pass / fail rule for the next measurement

- **Pass** only if 15-user read p95 ≤ 500 ms and mutation p95 ≤ 1 s on the upgraded tree, with unexpected errors below 0.1%.
- Prior Phase 07/09 numbers remain historical baselines until that re-run lands.
