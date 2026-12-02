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

k6 is not installed. No HTTP suite with think time, mixed roles, or a 30–60 minute soak was run. The waves below are concurrent database transactions through the application role, 10 connections in the pool, each selecting 25 open tickets for the development organization.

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
| Normal API read p95 at or below 500 ms | Not measured at HTTP |
| Mutation p95 at or below 1 second | Not measured at HTTP |
| Dashboard p95 at or below 1 second | Not measured at HTTP. The earlier Phase 05 service dashboard aggregate was 9 ms on this fixture |
| Search p95 at or below 500 ms | Not measured at HTTP. The isolated customer search plan executed in 0.102 ms on 3 rows |
| Unexpected error rate below 0.1 percent for 15 users | Not measured. The database waves had no errors |
| Lost updates | None in the two-transaction customer check |
| Unintended duplicates | None in the idempotency test |
| Unauthorized exposure | Not re-proved beyond the existing cross-tenant tests |
| Connection exhaustion during the required workload | Not observed in the 50-transaction wave against a pool of 10 |
| Unhandled deadlocks | None observed. Repeatable transactions retry codes 40P01 and 40001 up to three times |

Authorization denials and the intentional version conflict are separate from unexpected errors. The conflict check produced one successful update and one zero-row update.

## Not run

- Browser sessions for 15, 30, and 50 employees
- A mixed import or calculation beside 15 readers
- A spike test
- A 30–60 minute soak
- Production hardware and any cloud bill

## Initial size, from this evidence only

One application process with a pool of 10 is inside the local PostgreSQL limit of 100, with the measured ticket read remaining under 1 ms at about 1,000 rows and a 50-way wave finishing in 33 ms at the database. That is the local starting size. It is not a production instance type, a storage size, or a monthly cost. Those stay open until an HTTP workload is measured on the hardware that will run it.

The active-account setting of 15 is an entitlement. It is not evidence that 15 people can work at once, and the database wave is not evidence that the rendered application meets the HTTP targets.
