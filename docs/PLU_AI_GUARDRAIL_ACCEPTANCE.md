# PLU AI guardrail acceptance

Date: 2026-12-05.

## Guardrail checklist

| Guardrail | Status | Notes |
| --- | --- | --- |
| No direct LLM database access | PASSED | AI code path operates through application services only |
| Typed tool arguments for AI dispatch paths | PARTIAL | fake adapter path typed; live adapter not implemented |
| Ownership/version revalidation before send | PASSED | `dispatchPendingAiJob` checks ownership version and mode |
| Invalidate stale AI work after takeover | PASSED | `invalidatePendingAiJobs` on ownership/mode changes |
| Human fallback when AI unavailable | PASSED | fake adapter + manual reply path |
| Prompt injection defenses for live model | BLOCKED | live model not enabled |
| Token budget/rate limits on live model | BLOCKED | live model not enabled |
| Sensitive action approval boundaries | PARTIAL | conversation send protected; broader tool policy pending Rust cutover |
| Audit trail for AI vs human actor attribution | PASSED | `messages.actorKind`, event history |

## Acceptance verdict

AI guardrails are partially accepted for fake-adapter operation. Live-provider guardrails remain blocked pending Groq adapter implementation and controlled live testing.
