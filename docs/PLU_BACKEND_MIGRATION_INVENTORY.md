# PLU backend migration inventory

Date: 2026-12-04
Baseline: `5ffdc63`

## Current authoritative backend surface

### Server Actions

| Action module | Current responsibility | Rust target |
| --- | --- | --- |
| `web/src/app/actions.ts` | shell prefs, logout, direction, sidebar | `api` |
| `web/src/app/admin-actions.ts` | users, roles, departments, resets, sessions | `api` + `core` |
| `web/src/app/comm-actions.ts` | conversations, messages, WhatsApp send, tickets | `api` + `core` |
| `web/src/app/crm-actions.ts` | customers, leads, tasks, follow-ups | `api` + `core` |
| `web/src/app/sales-actions.ts` | sales operations, evidence, targets, order refs | `api` + `core` |
| `web/src/app/finance-actions.ts` | invoice operations, controls, approvals | `api` + `core` |
| `web/src/app/exchange-actions.ts` | import/export and operations | `api` + `worker` |

### API routes already present in Next.js

| Route | Current responsibility | Rust target |
| --- | --- | --- |
| `web/src/app/api/health/route.ts` | health | `api` |
| `web/src/app/api/events/route.ts` | change event polling/stream bridge | `api` SSE |
| `web/src/app/api/webhooks/whatsapp/route.ts` | webhook verification + ingest | `api` + `integrations` |
| `web/src/app/api/integration/v1/customers/route.ts` | integration API | `api` |
| `web/src/app/api/integration/v1/orders/route.ts` | integration API | `api` |

### Auth and session

| Current file | Behavior | Rust target crate |
| --- | --- | --- |
| `web/src/server/auth.ts` | bcrypt password verify, `jose` JWT cookie `plu_session`, `authSessions` DB check, first-login password change | `core` + `api` + `database` |
| `web/src/server/ops/passwords.ts` | temp passwords / reset helpers | `core` |
| `web/src/server/access.ts` | ScorTech technical-role split, finance/studio visibility | `core` |
| `web/src/server/permissions.ts` | static role grants | `core` |

### Database and tenant context

| Current file | Behavior | Rust target crate |
| --- | --- | --- |
| `web/src/server/db/index.ts` | postgres-js pool, `APP_DATABASE_URL`, pool max | `database` |
| `web/src/server/db/schema.ts` | Drizzle schema authority | retained baseline, mirrored by SQLx models in `database` |
| `web/src/server/tenant.ts` | transaction-local `app.current_org`, statement timeout | `database` |
| `web/drizzle/0000..0014` | historical migration chain | preserved under `migrations` strategy |

### CRM and communication

| Current file | Behavior | Rust target crate |
| --- | --- | --- |
| `web/src/server/crm/customers.ts` | customer CRUD, profile relations, custom fields | `core` + `database` |
| `web/src/server/crm/leads.ts` | leads, pipeline, filters | `core` + `database` |
| `web/src/server/crm/work.ts` | tasks, follow-ups, My Work | `core` + `database` |
| `web/src/server/crm/inbox.ts` | inbox listing, claim/assign, reply auth, handling mode, statuses, notifications | `core` + `database` |
| `web/src/server/crm/tickets.ts` | tickets, ticket tasks, service notes | `core` + `database` |
| `web/src/server/crm/whatsapp.ts` | webhook ingest, verification, outbound send | `integrations` + `api` |
| `web/src/server/crm/ai-handling.ts` | fake AI adapter, queue/dispatch invalidation | `core` + `integrations` |
| `web/src/server/crm/identity.ts` | identity linking | `core` + `database` |

### Finance and equations

| Current file | Behavior | Rust target crate |
| --- | --- | --- |
| `web/src/server/formula/engine.ts` | published equations, row calculation with Decimal.js | `core` |
| `web/src/server/formula/*.ts` | parser, evaluator, validation | `core` |
| `web/src/server/formula-admin.ts` | draft, tests, approve, publish | `api` + `core` + `database` |
| `web/src/server/invoices.ts` | invoice recalculation / dataset preview | `core` + `database` + `worker` |
| `web/src/server/finance/controls.ts` | controls, approvals, overview | `core` + `database` |
| `web/src/server/finance/exchange.ts` | finance import/export | `worker` + `database` |

### Jobs and worker

| Current file | Behavior | Rust target crate |
| --- | --- | --- |
| `web/src/server/jobs/queue.ts` | queue, claim, renew lease, fence, finish, cancel | `database` + `worker` |
| `web/src/server/jobs/run.ts` | execute claimed jobs | `worker` |
| `web/src/scripts/worker.ts` | worker entrypoint | `worker` |

### Analytics and events

| Current file | Behavior | Rust target crate |
| --- | --- | --- |
| `web/src/server/analytics/*.ts` | dashboard periods, change math, activity metrics | `core` + `database` |
| `web/src/server/ops/changes.ts` | change events, idempotency, version helpers | `core` + `database` |
| `web/src/app/api/events/route.ts` | event delivery path | `api` SSE |

## Frontend coupling that must be migrated

Current frontend coupling patterns:

1. Pages import Server Actions directly.
2. Server Components call `web/src/server/*` services directly.
3. API routes still live inside Next.js.
4. Some real-time refresh uses change-event polling and page refresh.

Migration target:

- frontend uses typed REST client generated from `contracts/openapi.yaml`
- Server Actions become transport-only compatibility shims and are later retired
- domain logic moves entirely behind Rust `/api/v1`

## Historical migrations

Current chain:

- `0000_init`
- `0001_foundation_provenance`
- `0002_tenant_foundation`
- `0003_column_manager`
- `0004_equation_studio`
- `0005_data_exchange`
- `0006_customers`
- `0007_crm_relationships`
- `0008_communications`
- `0009_operations`
- `0010_phase06`
- `0011_phase07`
- `0012_phase09`
- `0013_studio_access`
- `0014_conversation_ownership`

Rust must not replay these as fresh migrations. It must verify compatibility against the existing schema.

## Verified blockers

- Rust toolchain absent locally
- Docker Desktop engine unavailable locally
- Therefore no `cargo fmt`, `cargo clippy`, `cargo test`, release build, or DB-backed Rust parity verification was possible in this cycle
