# PLU API contracts

Date: 2026-12-04

## Authoritative API target

The target authoritative backend contract is Rust/Axum under:

`/api/v1/`

OpenAPI file:

- `contracts/openapi.yaml`

Initial scaffolded Axum endpoints:

- `GET /api/v1/health`
- `GET /api/v1/events`
- `POST /api/v1/conversations/claim`

These are scaffolds only. TypeScript remains authoritative until Rust parity is verified.

## Contract conventions

- same-origin cookie auth
- JSON request/response bodies
- explicit record-version and ownership-version fields on mutable resources
- idempotency key header or field for safe retries
- pagination via cursor or bounded page params
- typed error envelopes

## Required endpoint groups

### Identity and sessions

- `POST /api/v1/auth/login`
- `POST /api/v1/auth/logout`
- `POST /api/v1/auth/password/change`
- `POST /api/v1/auth/password/reset`
- `GET /api/v1/auth/session`

### Organizations, users, roles

- `GET /api/v1/organizations/current`
- `GET /api/v1/users`
- `POST /api/v1/users`
- `POST /api/v1/users/{id}/deactivate`
- `POST /api/v1/users/{id}/revoke-sessions`
- `GET /api/v1/roles`
- `POST /api/v1/roles`

### CRM

- customers, contacts, leads, pipeline, tasks, follow-ups
- conversations, messages, claim/transfer/takeover, statuses, unread
- tickets, ticket tasks, notes
- notifications

### Sales and finance

- order references
- evidence, handover, targets
- invoices, exceptions, missing invoices, reconciliation, signoff
- chocolate lines
- reports and metrics

### Studio and technical administration

- dynamic column management
- equation draft/test/approve/publish
- technical-only configuration

## Error envelope

Target shape:

```json
{
  "error": {
    "code": "stale_version",
    "message": "Someone else updated this record. Refresh and try again.",
    "request_id": "..."
  }
}
```

## Event contract target

SSE channels must support:

- conversation assignment changes
- incoming messages
- notification creation
- job progress updates
- customer updates
- task completion
- finance recalculation progress

The event payloads must be tenant-scoped and access-revalidated at subscription time and reconnect time.
