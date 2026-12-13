# PLU WhatsApp readiness report

Date: 2026-12-05.

## Current code surface

- Webhook route: `web/src/app/api/webhooks/whatsapp/route.ts`
- Adapter/service: `web/src/server/crm/whatsapp.ts`
- Inbox send path: `web/src/app/comm-actions.ts`

## Capability audit

| Capability | Status | Evidence |
| --- | --- | --- |
| Meta app configuration in code path | IMPLEMENTED (config vars) | `whatsapp.ts` config() |
| Webhook verification challenge endpoint | IMPLEMENTED | GET route verifies token |
| Signature validation | IMPLEMENTED | `verifySignature` HMAC SHA-256 |
| Inbound event processing | IMPLEMENTED | `receiveWhatsAppWebhook` |
| Duplicate inbound protection | IMPLEMENTED | `messages.externalRef` check |
| Tenant mapping | IMPLEMENTED | `WHATSAPP_ORGANIZATION_KEY` + `app_organization_id` |
| Durable message persistence | IMPLEMENTED | inserts into `messages` |
| Outbound manual send | IMPLEMENTED | `sendWhatsAppReply` |
| Delivery/read/failure callback handling | PARTIAL | statuses mapped; depends on subscribed webhooks |
| Template send support | MISSING | text send only |
| Media upload/download | MISSING | no media provider flow |
| Real-time inbox update via events | PARTIAL | app events stream exists; end-to-end provider update not re-verified |
| Live provider connectivity | BLOCKED | credentials and reachable public webhook not verified |
| Approved test-number end-to-end acceptance | BLOCKED | no authorized live test executed this cycle |

## Security posture

- Live sending is opt-in: `WHATSAPP_ENABLED=true` required.
- Credentials are environment-based and not committed.
- Reply authorization checks assignment before send.

## Acceptance gate

| Gate | Status |
| --- | --- |
| Code-level webhook and adapter implementation | PASSED |
| Controlled live inbound + reply verification | BLOCKED |
| Production policy compliance verification with Meta account | BLOCKED |
