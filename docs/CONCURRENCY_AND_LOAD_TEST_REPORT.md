# Concurrency and load test report

Date: 2026-12-03. All figures below were measured on this machine. None are extrapolated. The database waves in this file are not a 15-user HTTP load test.

## Environment

| Item | Measured value |
| --- | --- |
| CPU | Intel Core i7-10750H at 2.60 GHz, 6 cores, 12 logical processors |
| Memory | 15.8 GB |
| Operating system | Windows 11 Home, 10.0.26300 |
| PostgreSQL | 16.16 in Docker, `max_connections` 100, `shared_buffers` 128MB |
| Runtime | Node.js 24.14.1 |
| Application processes | One Next.js process in local use. Pool maximum 10. Vitest uses maximum 1 on its database |
| Dataset for the plans and waves | Isolated `plu_test` after the Phase 05 benchmark: 3 customers, 1 lead, 1,001 conversations, 10,003 messages, 1,003 tickets |

k6 is not installed. Phase 07 ran an authenticated HTTP harness instead, recorded below. The earlier waves remain concurrent database transactions through the application role, 10 connections in the pool, each selecting 25 open tickets for the development organization.

## Query plans

`EXPLAIN (ANALYZE, BUFFERS)` on `plu_test` with the tenant setting applied:

| Query | Plan | Execution |
| --- | --- | --- |
| Customer name search, 3 rows | Sequential scan, then sort, limit 25 | 0.102 ms |
| Ticket directory, 1,003 rows | Sequential scan, top-N heapsort, limit 25 | 0.711 ms |
| Conversation directory, 1,001 rows | Sequential scan, top-N heapsort, limit 25 | 0.605 ms |
| Messages for one conversation | Backward index scan on `messages_conversation_time` | 0.062 ms |

The customer table is too small for the sequential scan to matter. Ticket and conversation directories also scan the tenant's rows and then keep 25. At 1,000 rows that scan is under 1 ms. A later index on organization, archive flag, and the sort column is justified when a directory grows well past this fixture, not on this measurement. Message history already uses the conversation index and does not load the full 10,003 rows.

Leading-wildcard search cannot use the existing btree name index. That index remains for ordered name listing.

## Concurrent waves

Wall-clock time for the whole wave, not a per-request HTTP percentile:

| Concurrent transactions | Wall-clock |
| --- | --- |
| 1 | 16 ms |
| 5 | 18 ms |
| 15 | 26 ms |
| 30 | 23 ms |
| 50 | 33 ms |

No connection error occurred. The pool maximum is 10, so the 30 and 50 waves queued inside that pool. These times do not include Next.js, authorization, or page rendering.

## Conflict check

Two transactions updated the same customer where `record_version` matched the value read beforehand. One update changed 1 row. The other changed 0 rows. The stale write did not overwrite the first.

Phase 06 Vitest: 13 files, 73 tests, 118.11 seconds. It includes the customer idempotency replay, the conflicting replay, the stale version, the last-owner refusal, the account-limit refusal, job claim, and team creation. The same run measured the 10,000-invoice calculation at 34,133 ms and 306 queries. The previous clean run of that workload was 33,098 ms, and the engineering-checkpoint run was 36,822 ms. The difference is run-to-run variation on this machine, not a change to the published equations. Deadlock retry is present for codes 40P01 and 40001. No deadlock was observed.

Playwright on the production build: 14 passed. That suite does not generate the HTTP percentiles below.

## Targets

| Target | Result |
| --- | --- |
| Normal page p95 at or below 500 ms | Measured. 1 user p95 60.9 ms, 5 users 133.5 ms, 10 users 338.1 ms. 15 users p95 817.3 ms, which misses 500 ms |
| Dashboard and finance pages at 15 users | Included in that 817.3 ms p95. The pages are server-rendered, not a separate API |
| Search p95 at or below 500 ms | The isolated customer search plan executed in 0.102 ms on 3 rows. The HTTP pages above include ledger search screens |
| Unexpected error rate below 0.1 percent for 15 users | 0 errors in 594 requests at 15 users, and 0 errors across every level |
| Lost updates | None in the two-transaction customer check |
| Unintended duplicates | None in the idempotency test |
| Unauthorized exposure | Not re-proved beyond the existing cross-tenant tests |
| Connection exhaustion during the required workload | Not observed in the 50-transaction wave against a pool of 10 |
| Unhandled deadlocks | None observed. Repeatable transactions retry codes 40P01 and 40001 up to three times |

Authorization denials and the intentional version conflict are separate from unexpected errors. The conflict check produced one successful update and one zero-row update.

## Phase 07 HTTP workload

Measured 2026-12-03 on this machine against a production build and the isolated database `plu_load`. Fifty separate accounts, cycling finance, sales, support, manager, and employee, each with its own session. The database held the seeded fixture plus 4,000 synthetic Flowers invoices. Each level started every user at once and held for 15 seconds at 1, 5, 10, and 15 users, and 20 seconds at 30 and 50. Requests were the role’s own pages: finance overview, ledger, exceptions, reports, signoff, and chocolate; other roles used the home page, customers, leads, tickets, inbox, analytics, or tasks. A response of 500 or a redirect to login counted as an error. There were none.

| Users | Requests | Duration | Throughput | p50 | p95 | p99 | Errors |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 452 | 15.0 s | 30.1/s | 31 ms | 60.9 ms | 82.8 ms | 0 |
| 5 | 1,027 | 15.0 s | 68.3/s | 63.8 ms | 133.5 ms | 152.8 ms | 0 |
| 10 | 822 | 15.1 s | 54.5/s | 158.1 ms | 338.1 ms | 397.9 ms | 0 |
| 15 | 594 | 15.2 s | 39.2/s | 312 ms | 817.3 ms | 1,812.7 ms | 0 |
| 30 | 856 | 20.5 s | 41.7/s | 658.4 ms | 1,210.2 ms | 1,411.1 ms | 0 |
| 50 | 795 | 20.7 s | 38.5/s | 1,214.3 ms | 2,176.1 ms | 2,612.2 ms | 0 |

During the same server process, `pg_stat_activity` for `plu_load` stayed at 11 connections. That is the application pool of 10 plus the sampler. `pg_locks` had 0 rows waiting on a lock. The process sample in the raw file is the Windows command wrapper, about 9 MB, and is not the Next.js working set, so it is not used as a memory result.

A second pass kept 15 signed-in users requesting for 20 seconds while the worker recalculated the 4,000 invoices. The worker finished in 41.9 seconds, exit code 0, one job. Those 15 users completed 1,009 requests with 0 errors, p50 247.6 ms, p95 541.8 ms, p99 1,522.6 ms. The HTTP window overlaps the first 20 seconds of that recalculation.

Vitest after the Phase 07 changes: 14 files, 80 tests, 117.01 seconds. Playwright on the production build: 16 passed in 1.6 minutes. The published gross profit assertion remains 5783.0920.

## Phase 09 HTTP, 2026-12-04

The same harness ran again with `--phase09` on `plu_load`. Sales, manager, employee, and finance paths now include the sales workspace. That makes the path mix heavier than the Phase 07 read set, so the two tables are comparable in method and not identical in pages. Raw file: `docs/phase09-http-load.json`.

| Users | Requests | Errors | p50 | p95 | p99 |
| --- | --- | --- | --- | --- | --- |
| 1 | 139 | 0 | 66.8 ms | 277.8 ms | 725 ms |
| 5 | 170 | 0 | 386.1 ms | 1,000.9 ms | 1,254.5 ms |
| 10 | 251 | 0 | 499.1 ms | 1,273.7 ms | 1,940.1 ms |
| 15 | 518 | 0 | 391.2 ms | 756.3 ms | 894 ms |
| 30 | 786 | 0 | 705.4 ms | 1,349 ms | 1,539.3 ms |
| 50 | 781 | 0 | 1,200 ms | 2,185.8 ms | 2,539.5 ms |

Order-reference writes, 10 sales accounts, 80 requests, 0 errors: p50 155.6 ms, p95 370.3 ms, p99 404.7 ms. That mutation sample meets a 1 second p95. It is 8 writes per account, not a 15-user mixed mutation soak.

While 15 users read for 20 seconds, the worker ran 59.7 seconds and exited 0. Those reads: 732 requests, 0 errors, p50 357.1 ms, p95 734.8 ms, p99 810.6 ms. Database connections stayed at 11 after the 5-user level. `pg_locks` waiting stayed 0. The Windows process sample is still the command wrapper and is not reported as server memory.

15-user read p95 is 756.3 ms. That still misses 500 ms. 10-user p95 is 1,273.7 ms on this heavier path mix, which misses the Phase 07 10-user result of 338.1 ms. 30 and 50 users still miss 1 second. Zero errors are not production acceptance. The pool was not increased.

## Not run

- Production hardware and any cloud bill
- A completed 30-minute soak

A 30-minute attempt was started with 15 signed-in users. The first two one-minute windows each recorded 60 requests and 60 errors. Every sample sat at the 15 second client timeout (p95 15,020 ms and 15,042.5 ms). `pg_stat_activity` for `plu_load` showed 1 connection, which is the sampler, and `pg_locks` showed 0 waiters. The run was stopped there. Those windows are not a latency result and no soak file was kept. The short Phase 09 table above is the measurement that completed.

## Initial size, from this evidence only

One application process with a pool of 10 is inside the local PostgreSQL limit of 100, with the measured ticket read remaining under 1 ms at about 1,000 rows and a 50-way database wave finishing in 33 ms. The HTTP section above is the rendered measurement on this same machine. It is not a production instance type, a storage size, or a monthly cost.

The active-account setting of 15 is an entitlement. On this machine, 15 signed-in users reading their own pages had a p95 of 817.3 ms. That misses a 500 ms page target. The database wave is not a substitute for that result.
