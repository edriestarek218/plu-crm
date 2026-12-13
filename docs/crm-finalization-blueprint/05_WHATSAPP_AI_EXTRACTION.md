# 05 — WhatsApp and AI: Extraction-Only Phase

Covers request §6 (agent boundaries), §7 (extraction pipeline) and §8 (three-panel inbox). Source of truth inspected: `server/crm/whatsapp.ts`, `server/crm/whatsapp-tickets.ts`, `server/crm/ai-handling.ts`, `server/crm/inbox.ts`, `server/crm/features.ts`, `server/crm/identity.ts`, `app/api/webhooks/whatsapp/route.ts`, `components/inbox/*`, schema tables `channels, conversations, messages, message_attachments, communication_identities, identity_link_events, conversation_reads, ai_dispatch_jobs, tickets, ticket_field_provenance, ticket_extraction_jobs, ticket_events, notifications`; docs `PLU_AI_HUMAN_TAKEOVER_ARCHITECTURE.md`, `PLU_CONVERSATION_OWNERSHIP.md`, `PLU_WHATSAPP_READINESS_REPORT.md`, `PLU_WHATSAPP_LIVE_ACCEPTANCE.md`, `PLU_AI_GUARDRAIL_ACCEPTANCE.md`, `PLU_GROQ_INTEGRATION.md`. Live evidence: two real inbound conversations in the demo organisation (`screenshots/owner-crm-inbox-conversation.png`: Arabic messages "عايزه بوكيه بكره و الباقة الى ٥٠٠ جنيه", "بوكيه احمر"; ticket TK-00002 auto-created from "أنا عايز اطلب اوردر", `screenshots/owner-crm-ticket-detail.png`).

## 1. What exists today (verified)

| Layer | Implementation | State |
| --- | --- | --- |
| Webhook | `GET` verify (`verifySubscription`), `POST` with `verifySignature` (HMAC over raw body), `receiveWhatsAppWebhook` matches `phone_number_id`, runs under `withOrganization(WHATSAPP_ORGANIZATION_KEY)` | Works; gated by `WHATSAPP_RECEIVE_ENABLED` |
| Persistence | `storeIncoming`: dedupe on `messages.externalRef` (+ `onConflictDoNothing`), `identityFor(channel, wa_id, profile, phone)` → `communication_identities`, `openConversationFor` (reuse open conversation), message row with `provenance`, `messageType`, `senderLabel`; `applyStatus` for delivery ranks; `customer_activities` event | Works (idempotent) |
| Media | `describeIncoming` stores `[image] caption` / `[audio]` text markers only; `message_attachments` table exists (fileName, contentType, byteSize, storageState) but nothing downloads media | Marker only — no media retrieval |
| Ticket + extraction | `processInboundWhatsAppTicket` (fingerprint `sha256(org|conversation|externalRef|"ticket-extract-v1")` → `ticket_extraction_jobs` dedupe) → `resolveOrRegisterCustomer` (identity link → normalised phone match → **auto-create customer**) → `openTicketForConversation` (reuse open ticket) → `extractRequirements` → `applyExtraction` (writes `requirementsJson`, `missingFieldsJson`, `extractionStatus` needs_info/complete, `ticket_field_provenance` rows with `sourceKind`, never overwrites `confirmedByHuman = true`) → `ticket_events kind=extraction` | Works with **rules only**: `heuristicExtract` regex for request_type (EN words + Arabic بوكيه/باقة/ورد), delivery_date (ISO/slash/tomorrow + Arabic بكره/النهارده), city (`in|to|at X` — English only), budget (SAR/USD/$ or Arabic جنيه → EGP), colour (أحمر), customer_name from profile. `REQUIRED_FIELDS = request_type, delivery_date, city, budget` |
| AI adapter | `getAiAdapter()` always returns `fakeAiAdapter`; `extractRequirements` returns adapter key `rules` / `fake` / `groq-fallback-rules` — **no network call to any model anywhere** | Groq not implemented |
| Reply generation | `queueAiSuggestion` / `dispatchPendingAiJob` exist with ownership-version revalidation; no callers; `aiAutoReplyEnabled()` flag default off | Dormant |
| Handling modes | `conversations.handlingMode ∈ unassigned, human_handling, ai_copilot, ai_handling`; `setHandlingMode` needs `assign`/`tenant`; UI select exposes all four (X-04) | Modes selectable but inert |
| Outbound | `sendWhatsAppReply` (assignee only, `crm.messages:write`, `WHATSAPP_ENABLED` + `WHATSAPP_MANUAL_REPLY_ENABLED`), Graph API `sendText`, error mapping incl. 24-hour rule (131047) | Human only; flags off in demo ("Replies are recorded in PLU only and are not delivered") |
| Ownership | claim / transfer / release / take over, `assignmentVersion`, `canReplyToConversation` (assignee only), reads/unread | Works (`crm/ownership.test.ts` 4 pass) |

Gaps relevant to this phase: no trusted-sender concept beyond identity row (`matchStatus` exists: values not surfaced), no extraction schemas per department, no summary/intent, no multi-message extraction (each inbound message is extracted alone and merged by key), no human review/correction UI, no suggested actions, customer auto-creation on first message without review (`resolveOrRegisterCustomer` inserts a customer named from the profile), AI modes exposed, preview bug X-03.

## 2. Agent boundaries — enforcement design

The agent is **one** component: the existing extraction path (`whatsapp-tickets.ts`) upgraded, not a second chatbot. All "MUST NOT" items are enforced in the backend; UI hiding is secondary.

### 2.1 Allowed (MAY) → where it runs
| Capability | Implementation point |
| --- | --- |
| Read authorised inbound messages and history | extraction worker runs under `withOrganization` with a service identity; reads `messages` of the conversation only |
| Retrieve trusted sender ids / phones | `communication_identities.participantKey` (wa_id), `messages.senderLabel`, webhook `contacts[].wa_id` — never from message text |
| Normalise phones | `identity.ts normalizePhone` (exists) |
| Search matching customers/contacts | `resolveOrRegisterCustomer` **changed** to *match only*; creation becomes a suggested action (§3.4) |
| Extract structured info | `extractRequirements` → schema-driven (§3.3) |
| Classify intent / department | new `classifyIntent` → `flowers_inquiry | events_inquiry | support_request | order_request | other` + department suggestion |
| Summarise conversation | new `summarize` (rules: first/last message + fields; AI when enabled) |
| Identify missing info | `missing[]` per schema (exists for one schema) |
| Prepare proposed customer updates / leads / tickets / CRM order requests | `extraction_snapshots.suggestedActions[]` (§3.4) — proposals only |
| Suggest follow-up / routing | part of suggestions; routing = `departmentId` suggestion on the snapshot |

### 2.2 Forbidden (MUST NOT) → backend guard
| Prohibition | Guard |
| --- | --- |
| Send customer-facing messages / reply automatically / initiate outbound | `sendText` is reachable only from `sendWhatsAppReply(session…)` which requires a human session with `crm.messages:write` and assignee ownership. Add an **assertion** that `session.kind === "user"` (service identities cannot call it). `dispatchPendingAiJob` auto-send branch is removed from the call graph (kept behind `aiAutoReplyEnabled()` which stays `false`; additionally the function returns `Forbidden` when `EXTRACTION_ONLY_MODE` (new flag, default `true`) is on). |
| Take over conversations / switch to autonomous handling | `setHandlingMode` rejects `ai_handling` and `ai_copilot` while `EXTRACTION_ONLY_MODE` is on (returns error "AI handling modes are disabled in this phase"); migration not needed — enum stays for the future; UI options removed (X-04). |
| Confirm orders, payments, invoices | No extraction code path writes `sales_invoices`, `external_order_refs`, `finance_*`; suggested action `create_order_request` produces a **draft** `external_order_refs` row only through a human action with `sales.orders:write`. Static check: extraction module imports are limited to `messages, conversations, customers, contacts, communication_identities, tickets*, extraction_snapshots` (lint rule / unit test on import graph). |
| Modify confirmed records autonomously | `applyExtraction` already skips `confirmedByHuman`; extend to customers: extraction never updates `customers` directly — only `proposedCustomerUpdate` on the snapshot. Remove auto-insert of customers (§1 gap). |
| Execute approvals, irreversible actions | All approvals (`approveTarget`, `verifyIncident`, `decideDateChange`, `reviewInvoice`, `resolveException`) require a user session; no service identity holds those grants (`TENANT_GRANTS` unchanged). |

### 2.3 Flags (existing, `features.ts`) and their required state in this phase
`WHATSAPP_RECEIVE_ENABLED=true` (receive), `WHATSAPP_AUTO_TICKET_ENABLED=true` (ticket/extraction on receive), `AI_EXTRACTION_ENABLED` may be `true` *after* a provider adapter exists, `GROQ_ENABLED` per approval, `AI_AUTO_REPLY_ENABLED=false`, `AI_COPILOT_ENABLED=false`, `WHATSAPP_MANUAL_REPLY_ENABLED` per client decision (human sends). New: `EXTRACTION_ONLY_MODE=true`. `/crm/channels` shows these states read-only (02 §E5).

Future response capability is preserved: `ai_dispatch_jobs`, handling modes and `dispatchPendingAiJob` stay in code and schema, inert.

## 3. Extraction pipeline (target)

```
Webhook ─▶ persist message (idempotent) ─▶ identify sender ─▶ match customer ─▶ enqueue extraction job (jobs table)
  ─▶ worker: load conversation window ─▶ schema select (intent) ─▶ extract ─▶ dedupe/merge ─▶ snapshot (versioned, source-linked)
  ─▶ suggested actions ─▶ notify assignee/department ─▶ HUMAN REVIEW in inbox ─▶ authorised create/update ─▶ provenance
```

### 3.1 Persistence and idempotency (PRESERVE + small changes)
- Keep `externalRef` dedupe and `onConflictDoNothing`.
- Move extraction off the webhook request into the existing `jobs` queue (`server/jobs/queue.ts`): webhook enqueues `extract_conversation(conversationId, messageId)`; dedupe key = current fingerprint. Rationale: provider timeouts, retries, multi-message windows.
- Media: on `image|audio|document` download via Graph `media/{id}` into object storage (new env), create `message_attachments` row (`storageState=stored|failed|skipped`). **Provider-supported**: WhatsApp Cloud API delivers media ids for image/audio/document/sticker; text of voice notes is **not** provided by Meta. **Proposed (not available today)**: voice-note transcription and image captioning require an additional model provider; listed as OPTIONAL with its own approval. Until then, `[audio]` markers stay and the snapshot marks `unprocessed_media: true` so reviewers know to listen manually.

### 3.2 Trusted sender identification and customer matching
- Trusted sender = `communication_identities` row for `(channelId, participantKey = wa_id)`; phone from webhook `from`. Never trust phone numbers typed in message text.
- Matching order: identity already linked → customer by `phoneNormalized` (exists) → contact by `phoneNormalized` (new) → fuzzy name match on `profile.name` (suggest only).
- Outcomes stored on the snapshot: `match: { state: linked | exact | ambiguous | none, candidates: [{customerId, reason}] }`. **No auto-create.** `resolveOrRegisterCustomer` becomes `resolveCustomerCandidates`; customer creation is a human action "Create customer from sender" (`crm.customers:write`), which also writes `identity_link_events`.
- Conversation keeps `customerId` null until linked by a human (existing `linkConversationCustomer`). The `acquisitionSource='whatsapp'` flag identifies legacy auto-created customers.

### 3.3 Schemas (versioned, in code: `server/crm/extraction/schemas.ts`)
Fields are typed; every value carries `{ value, confidence, sourceMessageIds[] }`.

| Schema | Fields (required *) | Vocabulary source |
| --- | --- | --- |
| `flowers_inquiry` | request_type* (bouquet/arrangement/gift/delivery), occasion, delivery_date*, delivery_time_window, delivery_area*, recipient_name, recipient_phone (from text — flagged "unverified"), budget* + currency, colours, flower_preferences, add_ons (chocolate, premium_chocolate, toppers_balloons, collaboration_gift — maps to A5 flags), card_message, entry_channel = whatsapp, notes | W05–W08 `Lead Entry` C–T, A4/A5/A6 |
| `events_inquiry` | event_type*, event_date* (confirmed?), guest_count, venue/location*, external_internal, budget_range, requirement_text*, decision_maker, campaign_hint | W15 `Events Lead Entry` F–S, A8 |
| `support_request` | topic* (delay, damage, wrong_item, refund, complaint, info), order_reference (`#INV-26-####` or `FL-/EV-` id if present), incident_severity_hint, desired_resolution | D1 incident categories; ticket categories |
| `order_request` | items[] (name, qty), delivery_date*, delivery_area*, payment_mention (flag only — never confirms payment), invoice_reference | W01/W04 order fields; produces a *CRM order request*, not an Ossos order |

Intent classification picks the schema; `other` yields summary only. Arabic and Egyptian dialect synonyms are part of the schema vocabulary (today's regexes become the rules adapter baseline; the AI adapter must return the same JSON shape — the schema validates both).

### 3.4 Snapshot and suggested actions (new table)
`extraction_snapshots`: id, organizationId, conversationId, ticketId?, version, schemaKey, schemaVersion, adapterKey (`rules` | `groq:<model>`), windowMessageIds[], fields JSON (typed as above), missing[], intent, departmentSuggestionId, summary, match JSON, suggestedActions JSON, status (`proposed` | `reviewed` | `applied` | `superseded` | `discarded`), reviewedBy/At, createdAt. One snapshot per worker run; newer runs `supersede` older ones; corrections create a `reviewed` snapshot with `adapterKey='human'` and the corrected values (versions preserved).

Suggested actions (each: type, payload, requiredGrant, state `suggested|applied|dismissed`, appliedRecordId): `link_customer`, `create_customer`, `update_customer_fields`, `create_lead(flowers|events)`, `update_lead`, `create_ticket` / `update_ticket_fields`, `create_order_request`, `schedule_follow_up`, `route_to_department`, `ask_customer_for(missing[])` (produces copy for the human composer — not sent).

Tickets: `tickets.requirementsJson/missingFieldsJson/extractionStatus` continue to mirror the latest *applied* snapshot (keeps today's ticket page working); `ticket_field_provenance` continues per field with `extractionJobId → snapshotId`.

### 3.5 Human review → authorised writes
- Reviewer = conversation assignee or department member with the target grant. Review UI = inbox right panel (§5).
- "Confirm field" → provenance `confirmedByHuman=true`; "Edit" → corrected value recorded as human snapshot; "Apply action" → calls the *existing* services (`createLead`, `createTicket`, `updateCustomer`, `recordFollowUp`, `recordExternalOrder`) with the user's session, then marks action `applied` and links the record. Nothing applies without a click.
- Notifications: snapshot creation notifies the assignee (or department queue when unassigned) through `notifications`.

### 3.6 Idempotency and reprocessing
- Job key `(conversationId, lastMessageId, schemaVersion)`; reruns with same key are no-ops (`ticket_extraction_jobs.requestFingerprint` pattern retained).
- `reprocessInboundWhatsAppTicketMessage` generalises to `reprocessConversation(conversationId)` (manual "Re-run extraction" button, `crm.tickets:write`), producing a new snapshot version; applied human confirmations are never overwritten.

### 3.7 Provider adapter (when approved)
`ExtractionAdapter = { key, extract(input: { schema, messages[], language }) → SchemaOutput }`. Rules adapter = today's heuristics reshaped to schemas. Groq adapter: JSON-mode prompt with schema, timeout, bounded retries, token budget, request id logging (controls listed in `PLU_GROQ_INTEGRATION.md`), *no free-text output used anywhere customer-facing*. Fallback to rules on failure; snapshot records `adapterKey` and `error`.

## 4. Data model changes (summary for `07`)

| Change | Type |
| --- | --- |
| `extraction_snapshots` table (+RLS policy, indexes on conversationId, status) | new |
| `extraction_jobs` via existing `jobs` table (kind `extract_conversation`) or extend `ticket_extraction_jobs` with `snapshotId`, `schemaKey` | alter |
| `message_attachments.storageKey`, `mediaId`, `transcriptionState` (`unsupported` default) | alter |
| `communication_identities.trustState` (`provider_verified` for webhook ids) | alter (optional; `matchStatus` may suffice) |
| `conversations.departmentId` already exists → used for routing suggestion | none |
| Flags: `EXTRACTION_ONLY_MODE` | env |

## 5. Premium three-panel inbox — specification

Builds on `InboxWorkspace` (keeps server-rendered panes + small client island), `conversation-directory.tsx`, `message-composer.tsx`, `ChatScroller`.

```
┌ Directory 320px ───────────────┬ Thread (flex) ───────────────────────────┬ Context 380px ─────────────────┐
│ 🔍 Search name, number, text   │ Sondos · CN-00001 · WhatsApp ● Connected │ [Identity] [CRM] [Extraction] [Actions]
│ Active|Mine|Unassigned|Waiting │ Assignee: You · Status: New ▾ · ⋮        │                                │
│ |Unread|Resolved|All  ⚲(2)     │──────────────────────────────────────────│ Identity                       │
│ chips: dept:Flowers × unread × │ ── 5 Dec ──                              │ wa_id +2011…883 · profile Sondos│
│────────────────────────────────│ ◀ اهلا                            11:51  │ Trust: provider-verified        │
│ ● Sondos            10h        │ ◀ عايزه بوكيه بكره والباقة ٥٠٠ جنيه 11:55│ Match: exact → Customer Sondos  │
│   عايزه بوكيه بكره…            │     ↳ extracted: request_type, date,     │ [Link customer] [Create customer]│
│   WhatsApp · Flowers · needs   │       budget                              │                                │
│   info                          │ ◀ بوكيه احمر                      11:55  │ CRM                            │
│ ○ Example customer   10h       │ ── 7 Dec ──                              │ Customer card · Open leads 0   │
│   Can I place an order?       │ How can we help? ▶  14:49                │ Tickets TK-00001 · Tasks 0     │
│   WhatsApp · unassigned · needs│   recorded · not delivered               │ Last invoice — (no grant)      │
│   info                          │──────────────────────────────────────────│                                │
│                                 │ [Reply ▾ | Internal note]                │ Extraction  v2 · rules · 11:55  │
│ Newer · Older                   │ ┌────────────────────────────────────┐   │ Intent: flowers_inquiry (0.8)  │
│                                 │ │ Write a reply…                     │   │ Summary: Red bouquet for       │
│                                 │ └────────────────────────────────────┘   │ tomorrow, budget EGP 500        │
│                                 │ 📎 · template hint (>24h) · [Send]       │ Fields: request_type bouquet ✓ │
│                                 │                                          │   delivery_date "بكره"→2026-12-06│
│                                 │                                          │   budget 500 EGP · colour red   │
│                                 │                                          │ Missing: delivery_area          │
│                                 │                                          │ [Edit] [Confirm all] [Re-run]   │
│                                 │                                          │ Actions                        │
│                                 │                                          │ ▸ Create Flowers lead (prefilled)│
│                                 │                                          │ ▸ Update ticket TK-00001        │
│                                 │                                          │ ▸ Ask for delivery area (copy)  │
│                                 │                                          │ ▸ Schedule follow-up            │
│                                 │                                          │ ▸ Route to Flowers              │
└─────────────────────────────────┴──────────────────────────────────────────┴────────────────────────────────┘
```

Directory: rows show customer/profile, latest preview (fix X-03), time, unread dot, channel, department chip, extraction state chip (`none | needs info | ready | reviewed`), assignee avatar. Filters popover: channel, department, assignee (Me/Unassigned/person), priority, status, extraction state; views as segmented control with overflow on narrow widths (X-12).

Thread: day separators, inbound left / outbound right (RTL mirrors), provenance line (recorded/delivered/read/failed from `externalDelivery`), attachments rendered when stored (image thumbnail, audio player, document link) else marker with "media not retrieved", per-message "extracted from this message" marker linking to the Extraction tab, internal notes styled distinctly (exists via `direction = internal`). Composer: Reply/Internal note toggle (exists), template hint after 24 h (reuse `describeSendError` text proactively), send disabled unless assignee (exists). **No AI draft button, no auto-reply toggle.**

Context tabs:
- Identity: wa_id, normalised phone, profile name, trust state, link/unlink customer (`crm.conversations:write`), create customer (`crm.customers:write`).
- CRM: customer card, open leads, tickets, tasks, follow-ups, last invoice (only with `finance.invoices:read`).
- Extraction: snapshot header (version, adapter, time), intent + confidence, summary, fields table (value, source message link, confidence, ✓ confirmed), missing list, [Edit] opens inline editors, [Confirm all], [Re-run extraction], version history.
- Actions: suggested actions with grant-filtered buttons; each opens the corresponding existing form in a drawer pre-filled from the snapshot; after apply, the row shows the created record link.
- Ownership controls (Claim / Transfer / Release / Resolve / Status) stay in the Context header as today, minus handling-mode select.

Keyboard: `j/k` move in directory, `Enter` open, `r` focus reply, `n` internal note, `Esc` close details overlay (exists).

## 6. Acceptance for this phase (feeds `08`)

1. With a signed webhook payload (fixture from `PLU_WHATSAPP_LIVE_ACCEPTANCE.md`), the same message posted twice creates one `messages` row and one snapshot.
2. No code path other than `sendWhatsAppReply` calls `sendText` (unit test on module graph); `dispatchPendingAiJob` returns Forbidden when `EXTRACTION_ONLY_MODE` is on; `setHandlingMode('ai_handling')` returns an error.
3. Extraction never inserts into `customers`, `leads`, `sales_invoices`, `external_order_refs` (DB assertion test on a fresh inbound).
4. Confirming a field then re-running extraction keeps the confirmed value.
5. Arabic messages above produce `request_type=bouquet`, `budget=500 EGP`, `colour=red`, `delivery_date` resolved relative to message date, `missing=[delivery_area]`.
6. Directory preview shows the latest message text (X-03 fixed).
7. A customer_support user without `crm.leads:write` sees the "Create lead" suggestion disabled with reason, and the server action rejects it.
8. Mobile: directory → thread → details navigation works at 390 px.
