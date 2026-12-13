# Unified Inbox and WhatsApp order intake

- **Service → Unified Inbox** (`/crm/inbox`) is the shared conversation queue. Select a channel or use All. The chat shows recorded customer and staff messages, internal notes, and AI attribution where present.
- **Sales → Orders** (`/sales/orders`) is where staff review WhatsApp order requests. Select Flowers, Events or Other and B2B, Individual or Unknown. Confirm a product reference against the real catalog; a suggested product name is not a SKU match. External order references are separate.
- **Customers** has B2B and Individual views. An existing linked customer record takes precedence over a guess about customer type.
- The **Export inbox (.xlsx)** and **Export this chat** links export a snapshot for authorized users: Conversations, recorded Messages, Extraction, and Order requests (if allowed). Conversation numbers and message IDs join the sheets. Internal notes, unsent drafts, and other users' out-of-scope chats are excluded. Export does not change any source workbook.

## What automation does

A verified inbound WhatsApp webhook records a message once by provider ID. With order intake enabled, the application stages extraction. Local rules can recognize common Arabic and English requests when no xAI key is configured. With Grok configured, the worker extracts from the current and recent inbound messages and falls back to local rules on provider or schema failure. A clear request creates an unreviewed CRM request; later relevant details can enrich that request, rather than producing another order. A recipient or business classification that is not supported by the text or a linked record stays unknown. Media files are not transcribed here.

This workflow does not send automated replies, reserve products, create invoices, or mark orders or payments confirmed. Staff can review or close a draft before entering a confirmed order in the authoritative order system.

## Local Docker and actual provider setup

The local dashboard is at `http://localhost:3200`. Docker services are PostgreSQL, the migration task, web, and a WhatsApp extraction worker. No public webhook or live provider account is created by starting the stack.

For live WhatsApp intake, configure the Meta phone number ID, app secret, verify token and `WHATSAPP_RECEIVE_ENABLED=true`. Register `GET`/`POST /api/webhooks/whatsapp` with Meta at an HTTPS endpoint reachable from Meta. Keep the local application and database on loopback; a hosting or webhook relay setup is separate. Manual outbound WhatsApp needs its own access token and flags.

For xAI Grok, supply `XAI_API_KEY` from the deployment secret store, set `WHATSAPP_GROK_ENABLED=true`, and choose `XAI_MODEL` if different from the default. This is separate from Groq. Docker Compose reads deployment-provided environment variables (including a Compose `.env` beside `docker-compose.yml` if used locally). Restart the web and worker containers after updating environment settings. Send a test message to the configured business number and verify that it appears in the Unified Inbox, that extraction is marked Grok, and that Sales shows one request even if Meta retries delivery.

`data/synthetic/` is explicitly not the business's catalog. Do not copy its names, prices, or SKUs into actual orders.
