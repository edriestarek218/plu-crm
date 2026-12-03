# Local resource sizing

Date: 2026-12-03. Measured on this machine. No cloud resources were created and no monthly cost is estimated.

| Item | Value |
| --- | --- |
| CPU | Intel Core i7-10750H, 6 cores, 12 logical processors |
| Memory | 15.8 GB |
| Operating system | Windows 11 Home 10.0.26300 |
| Runtime | Node.js 24.14.1 |
| PostgreSQL | 16.16, `max_connections` 100, `shared_buffers` 128MB |
| Application | One Next.js process, pool maximum 10, idle 20 seconds, connect timeout 10 seconds, lifetime 30 minutes |
| Worker | A separate one-shot process. Pool maximum 2 while it runs. Statement timeout disabled for that process. It does not keep a pool after it exits. |
| Event stream | No extra database connection is held between the 15-second reads |
| Vitest | Pool maximum 1 on its database |

Connection budget for one app process (10) plus one worker (2) plus a maintainer session is about 13 of 100 while the worker is running, and 10 when it is not. Reserve about 10 connections for administration. Two app processes would be about 20 before the worker. That is headroom on this database. It is not, by itself, evidence that 30 or 50 concurrent employees meet the HTTP targets. The HTTP section of the load report is the measurement for that question.

The initial production shape suggested by this machine is one application process and a separate worker process against one PostgreSQL instance, with the pool left at 10 until HTTP latency and pool wait are measured. Do not add a pooler or more instances on the strength of the database-only waves from the previous phase.

A custom-format dump of the isolated end-to-end database restored into a throwaway database with matching user, invoice, and formula-version counts, then both the dump and the throwaway database were removed. That checks the local backup command. It is not an off-site recovery plan.
