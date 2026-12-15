# Phase 4: Communications and marketing, implementation plan

**Goal:** Close the Phase 4 rows of [`TECH_PLAN_GAP_CLOSURE.md`](../../TECH_PLAN_GAP_CLOSURE.md) §5: O72, O74, O75, B23, B28 and B29.

**Architecture:** One migration, `0026_communications_marketing.sql`. Templates, audiences, campaign sends and delivery analytics live in `server/marketing/outreach.ts`. Email (SMTP send, inbound webhook, conversation reply) lives in `server/crm/email.ts`. Campaign sends are queued as a `campaign.send` job and run by the existing worker, one committed transaction per recipient so a crash can never cause a second send.

**Spec:** `TECH_PLAN_GAP_CLOSURE.md` §5, Phase 4. The Global Constraints there apply.

## Decisions taken here (reversible)

- **Email provider:** provider-agnostic SMTP through `nodemailer`. `EMAIL_ENABLED=true`, `SMTP_URL` and `EMAIL_FROM` are all required to send; otherwise sending is refused with a message, never dropped. Inbound mail is a JSON webhook `{ from, to, subject, text, messageId }` authenticated by the `x-plu-inbound-secret` header against `EMAIL_INBOUND_SECRET`, for the organization named by `EMAIL_ORGANIZATION_KEY` (same pattern as WhatsApp).
- **Templates** have a channel (`whatsapp` or `email`), name, language, category (`marketing`, `utility`, `authentication`), optional subject (email) and body. State is `draft`, `submitted`, `approved` or `rejected`. Marketing writes and submits; recording `approved` or `rejected` (what Meta, or the owner for email, decided) needs `marketing.templates:approve`, which only the owner holds. Only approved templates can be sent. Editing an approved template sends it back to draft.
- **Audiences** store a subset of the customer list filters (kind, status, department, assignee, group, search). Resolving always excludes archived and merged customers and customers without consent for the channel (`whatsapp_marketing` or `email_marketing`). WhatsApp also needs a phone in international form (`+…`), because the CRM never invents a country code; email needs an address.
- **Owner switch for WhatsApp campaigns:** `marketing_settings.whatsapp_campaigns_enabled`, off by default, changed only with `marketing.settings:admin` (owner). WhatsApp sends also need `WHATSAPP_ENABLED` and the WhatsApp credentials.
- **Campaign sends:** created as a draft (template + audience), the page shows the resolved count, then "Send" snapshots recipients into `campaign_recipients` (unique per send and customer) and queues one job keyed by the send id. The worker marks a recipient `sending` and commits before calling the provider. A recipient left in `sending` by a crash is marked `failed` ("interrupted, not retried") instead of being sent again. Consent and address are re-checked at send time; a customer who withdrew consent is `skipped`.
- **Delivery analytics:** per send, counts of sent, delivered, read, failed and skipped from `campaign_recipients`. WhatsApp status webhooks update the recipient row by provider message id. Email has no delivery or read receipts, so those stay blank, not zero.

## Migration `0026_communications_marketing.sql`

- `message_templates`, `marketing_audiences`, `campaign_sends`, `campaign_recipients`, `marketing_settings`.
- RLS (ENABLE + FORCE + `tenant_isolation`) and GRANT to `plu_app` on each.
- Grants: owner gets `marketing.templates` read/write/approve, `marketing.audiences` read/write, `marketing.sends` read/write and `marketing.settings:admin`; marketing gets templates read/write, audiences read/write and sends read/write.

## Tasks

| # | Task | Service | Test (`phase4.integration.test.ts`) |
|---|---|---|---|
| 1 | Migration and schema | `db/schema.ts` | RLS hides another organization's templates |
| 2 | Templates (O75) | `saveTemplate`, `setTemplateStatus`, `listTemplates` | marketing cannot approve; edit resets approval |
| 3 | Audiences (O72) | `saveAudience`, `audienceCount` (reuses `customerFilters`) | consent, archived, merged and phone format exclusions |
| 4 | WhatsApp sends (B28) | `createSend`, `queueSend`, `runCampaignSend` | refused while the switch or env is off; draft template refused; retry never re-sends |
| 5 | Delivery analytics (O74) | `sendAnalytics`; `applyStatus` in `whatsapp.ts` updates recipients | status webhook moves counts to delivered/read |
| 6 | Email channel (B23) | `crm/email.ts`, `/api/email/inbound`, inbox reply | bad secret refused; linked by address; duplicate messageId stored once; disabled send refused |
| 7 | Email campaigns (B29) | same send path, `email_marketing` consent | sends once per recipient through the mocked transport |
| 8 | UI | `/marketing/templates`, `/marketing/audiences`, `/marketing/sends`, `/marketing/sends/[id]` | — |
| 9 | Verification | tsc, eslint, phase 4 tests | — |

## Review Focus

1. **A worker that crashes after the provider accepted a message** must not send it again on retry. Tested in Task 4.
2. **A customer who withdraws consent after the send was queued** must not be messaged. Tested in Task 4.
3. **Inbound mail with a wrong or missing secret** must be refused before any database work, using a timing-safe compare. Tested in Task 6.
4. **Email delivered/read** must be blank, not 0. Tested in Task 7.
