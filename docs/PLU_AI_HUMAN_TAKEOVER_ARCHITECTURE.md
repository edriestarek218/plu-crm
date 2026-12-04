# PLU AI and human takeover architecture

Date: 2026-12-04. Source of truth: `web/src/server/crm/ai-handling.ts`, `web/src/server/crm/inbox.ts`, `web/src/server/db/schema.ts` (`conversations.handling_mode`, `ai_dispatch_jobs`, `messages.actor_kind`), `web/drizzle/0014_conversation_ownership.sql`, `web/src/server/crm/ai-handling.test.ts`. Ownership rules are in `PLU_CONVERSATION_OWNERSHIP.md`.

## Status of the AI feature

Live AI is not connected. `getAiAdapter(key)` returns `fakeAiAdapter` for every key, including `"groq"`. The code comment says live Groq stays disabled until explicit activation, and `ai-handling.test.ts` asserts that asking for `"groq"` returns the adapter with key `fake`. The fake adapter builds a fixed string from the customer text: `[AI suggestion] Thanks for contacting us about: ...`. It makes no network call. Nothing in this repository calls Groq or Meta for AI generation. `PLU_TEST_DATA_PROVENANCE.md` states that acceptance uses deterministic fake adapters.

Nothing described below is evidence of AI quality, cost or latency. It is the control structure that must hold before a live adapter is switched on.

## Handling mode is not lifecycle status

Two independent fields on `conversations`:

| Field | Question it answers | Values |
| --- | --- | --- |
| `status` | Where is the case in its lifecycle? | `new`, `open`, `pending`, `resolved`, `archived` (configurable rows in `conversation_statuses`) |
| `handling_mode` | Who or what is producing replies right now? | `unassigned`, `human_handling`, `ai_copilot`, `ai_handling` |

They change independently. Resolving a conversation does not change its mode, and returning it to AI does not reopen it. Both writes bump `assignment_version`.

| Mode | Meaning in code |
| --- | --- |
| `unassigned` | No owner. Set on release and as the column default |
| `human_handling` | A named employee owns it. Set by claim, transfer and takeover |
| `ai_copilot` | AI may draft suggestions. A human sends. `dispatchPendingAiJob` never auto-sends in this mode |
| `ai_handling` | AI may send automatically through `dispatchPendingAiJob` with `autoSend = true` |

`setHandlingMode` is the only function that sets `ai_copilot` or `ai_handling`. It needs `crm.conversations:assign` or `:tenant`. Seeded holders: Owner and Customer support.

## Message provenance

`messages.actor_kind` records who produced a message: `human`, `ai`, `ai_assisted`, `customer`, `integration` or `system`.

- `recordMessage` defaults to `customer` for incoming and `human` for outgoing and internal. It stores `actor_employee_id` only for `human` and `ai_assisted`.
- `dispatchPendingAiJob` inserts `actor_kind = ai`, `actor_employee_id` null, sender label "AI assistant", and a provenance string saying the fake adapter produced it and nothing was delivered by a live provider.
- `ownership_version_at_send` is stored on both paths.

Reports must never count an `ai` message as a human reply. See `PLU_EMPLOYEE_PERFORMANCE_REGISTRY.md`. No code path currently writes `ai_assisted`, so it has no definition in any report.

## Pending AI jobs

`ai_dispatch_jobs` holds one generation per row: `conversation_id`, `expected_ownership_version`, `status`, `suggestion_body`, `adapter_key`.

Statuses in code: `pending`, `suggested`, `dispatched`, `invalidated`.

Flow:

1. `queueAiSuggestion` requires `crm.conversations:write` and a conversation in `ai_handling` or `ai_copilot`. It calls the adapter and stores a `pending` job carrying the conversation's current `assignment_version`.
2. `dispatchPendingAiJob` re-reads the conversation immediately before acting and refuses to send when any of these is true. Each refusal also marks the job `invalidated`:
   - the version no longer equals `expected_ownership_version`,
   - the mode is `human_handling`,
   - an automatic send is wanted and the mode is anything other than `ai_handling` or `ai_copilot` (for example `unassigned`).
3. If `autoSend` is false or the mode is `ai_copilot`, the job becomes `suggested` and the text is returned for a human to review. Nothing is recorded as a message.
4. Otherwise (`ai_handling` with `autoSend`) it inserts an outgoing message with `actor_kind = ai`, marks the job `dispatched`, and updates the conversation activity time.

## Invalidating pending jobs on human action

`invalidatePendingAiJobs(conversationId, newVersion)` sets every `pending` job for the conversation to `invalidated` when its expected version differs from, or is lower than, the new version. It is called by:

- claim, transfer and release (`assignConversation`),
- takeover (`takeOverConversation`, and again from `humanTakeoverStopsAi`),
- `setHandlingMode` for any mode other than `ai_handling`.

Two layers protect the customer from a stale AI reply:

1. The sweep above, run in the same transaction as the ownership change.
2. The check inside `dispatchPendingAiJob`, which runs even if the sweep missed a row. A human takeover that bumps the version therefore stops an AI message that was already queued.

`setHandlingMode(..., "ai_handling")` does not sweep jobs. The version bump alone makes older pending jobs stale, and dispatch rejects them.

## Takeover sequence

1. Employee presses take over. The form submits the version it rendered.
2. `takeOverConversation` runs one conditional update: owner becomes the employee, mode becomes `human_handling`, version increments, only if the version still matches.
3. Same transaction: pending AI jobs are invalidated and a `handling` event with reason `Human takeover` is written.
4. The employee is now the only person who can reply (`canReplyToConversation`). The AI cannot send because the mode is `human_handling` and its jobs are invalidated.

Returning to AI is a separate, explicit action by an `assign` or `tenant` holder through `setHandlingMode`. Nothing returns a conversation to AI automatically.

## Authorization summary

| Action | Needs |
| --- | --- |
| Queue an AI suggestion | `crm.conversations:write` |
| Dispatch a pending job | `crm.conversations:write` |
| Change handling mode | `crm.conversations:assign` or `:tenant` |
| Take over | `crm.conversations:write`, an employee record, and being owner, or unassigned, or holding `assign` or `tenant` |
| Reply as a person | `crm.messages:write` and being the assigned employee |

## Not in scope and not built

- A live Groq adapter, prompt, model choice, rate limit or cost control.
- A worker that queues or dispatches AI jobs on incoming messages. `queueAiSuggestion` and `dispatchPendingAiJob` have no caller anywhere under `web/src`. Only the adapter selection is tested.
- Any customer-facing disclosure text for AI replies.
- A report of AI reply quality.

## Known gaps

1. `queueAiSuggestion` selects the incoming message with `ORDER BY created_at` ascending and `limit 1`. That is the oldest incoming message, not the latest, although the variable is named `latest`. Fix before live use.
2. `queueAiSuggestion` and `dispatchPendingAiJob` read the conversation by id without `conversationScope`. Row-level security limits them to the organization. They do not apply the employee scope.
3. `humanTakeoverStopsAi` invalidates jobs a second time after `takeOverConversation` already did. Harmless.
4. `ai_assisted` is accepted as an `actor_kind` input and stored with an employee id. Nothing sets it, and no report defines whether it is a human reply.
