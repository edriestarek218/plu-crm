# Integration test plan

Vitest file `src/server/phase09.integration.test.ts` covers:

- A non-authoritative confirmation is rejected and an authoritative confirmation is stored
- The same idempotency key replays
- Outbox payloads do not contain calculated gross profit
- An ambiguous customer name is not linked
- A name match without confirmation is rejected
- An exact external customer ref is linked
- A row written under the other organization is invisible
- An approved target value remains when a new version is saved
- Sales cannot write a target
- An order reference and a completed handover leave the lead status open
- Sales cannot record a manager review outcome
- A stale evidence version conflicts
- Analytics includes order, transition, and evidence counts and does not include an achievement or KPI card
- A fenced finance reconciliation job still completes

Playwright `e2e/phase09.spec.ts` signs in as sales, opens the sales workspace, order references, evidence, handover, and targets, and checks that finance exceptions stay closed. It also checks the sales navigation at a 390 pixel width.

The Phase 07 suite, including gross profit 5783.0920, stays in the full Vitest run.
