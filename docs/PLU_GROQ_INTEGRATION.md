# PLU Groq integration

Date: 2026-12-05.

## Current implementation state

- AI handling service exists: `web/src/server/crm/ai-handling.ts`.
- `getAiAdapter("groq")` currently returns deterministic `fakeAiAdapter` by design.
- Unit test confirms fake fallback.

## Required production-ready Groq adapter controls

- Secure API key in environment/secrets.
- Explicit feature flag for live activation.
- Request timeout and bounded retries.
- Token/request budget limits.
- Structured logging with request IDs.
- Ownership-version revalidation before send.
- Human fallback when provider fails.

## Status gates

| Gate | Status |
| --- | --- |
| Provider-independent state machine in place | PASSED |
| Live Groq adapter implementation | PARTIALLY IMPLEMENTED (fake-only path) |
| Authorized live provider test | BLOCKED |
| Budget/rate enforcement with real provider responses | BLOCKED |

## Safety

Live AI remains disabled. Manual messaging flows continue without Groq.
