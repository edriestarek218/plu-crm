# Phase 1 gap fixes: defects

Plan: [`TECH_PLAN_GAP_CLOSURE.md`](../../TECH_PLAN_GAP_CLOSURE.md), Phase 1. No migrations. Every fix has a test that failed before the change and passes after it.

| # | Defect | Fix | Test |
|---|---|---|---|
| 1 | Target achievement showed 0% when approved invoices had no reporting period | Returns "not measured" with a note naming the missing period rule (D10) | `performance.integration.test.ts` › KPI measurement defects |
| 2 | Follow-up compliance counted repeated follow-ups for one lead and day several times, and compared UTC dates | Counts distinct lead/day pairs, compares in the org's reporting timezone | same |
| 3 | Conversion rate used `updated_at` as the close date; the scorecard "today" was UTC | Close date is the latest stage change to a won/lost stage (falls back to `updated_at`), in the org timezone; scorecard uses `reportingDate()` | same |
| 4 | A seller without the `assign` grant could assign leads and tasks to a colleague | `canAssignTo()` in `crm/leads.ts`, used by `createLead`, `updateLead`, `createTask` | `performance.integration.test.ts` › assignment needs the assign grant |
| 5 | An invoice could be approved with an open lead or revenue mismatch exception | `reviewInvoice` blocks approval until the exception is resolved | `phase07.integration.test.ts` |
| 6 | Reconciliation stayed ambiguous after a duplicate group was resolved | `rebuildReconciliation` matches only effective copies (not void or superseded) | `finance/duplicates.integration.test.ts` |
| 7 | A failed WhatsApp send kept its idempotency key reserved, so the retry said "already being sent" | `releaseIdempotency()` frees a reservation with no record | `whatsapp-safety.integration.test.ts` |
| 8 | Lead and customer documents, and the customer lookup by name or reference, ignored record scope | `documentsForLead`, `documentsForCustomer`, `linkDocument` and `matchCustomerReference` apply lead and customer scope (`customerVisible()`) | `performance.integration.test.ts` › record scope |
| 9 | A user with a temporary password could call server actions and API routes before changing it | `hasGrant()` grants nothing while `mustChangePassword` is set | `access.test.ts` |
| 10 | Production would sign sessions with the development `AUTH_SECRET` and use the development `plu_app` password | `dev-defaults.ts` refuses them in production unless `PLU_ALLOW_DEV_SECRETS=true` (local Compose and e2e only); `next build` is not affected | `dev-defaults.test.ts` |
| 11 | "Open leads by assignee" counted won, lost and archived leads | Chart counts open, unarchived leads only | `performance.integration.test.ts` › sales overview |
| 12 | A sales user could mark an order confirmed/cancelled as "authoritative" from the form; a malformed customer or lead ID crashed the query | The form and its action only record `requested`, never authoritative; IDs are validated | `phase09.integration.test.ts` |

Also fixed: `phase09.integration.test.ts` cleanup removed `LD-P9-1` but the test creates `LD-P9-<stamp>`, so the suite failed on a second run against the same database.

## Behaviour changes to know

- Production deployments must set `AUTH_SECRET` (32+ characters) and `APP_DATABASE_URL`. The local Compose stack sets `PLU_ALLOW_DEV_SECRETS=true`.
- Order status beyond "requested" now comes only from the integration (authoritative source), not from the /sales/orders form.
- Sellers see fewer documents and customer matches: only those in their record scope.

## Verification

`tsc --noEmit` clean. Vitest: 42 files, 235 tests passed on a fresh `plu_test`. ESLint: one existing error in `crm/inbox/page.tsx` (`<a>` to the export route), not introduced here.
