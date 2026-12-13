# PLU compensation policy decisions

Date: 2026-12-05.

## Decision log (required before approval)

| Topic | Status |
| --- | --- |
| Full-tier vs marginal payout semantics | Pending management decision |
| Definition of commissionable sales | Pending management + ERP boundary decision |
| Collection/deposit preconditions | Pending |
| Returns/cancellations/credit-note adjustment model | Pending |
| Unauthorized discount treatment | Pending |
| Minimum margin rule | Pending |
| Period lock and dispute/adjustment process | Pending |
| KPI normalization and score scaling | Pending |
| Visibility rules for draft vs approved compensation | Pending |

## Policy states to preserve

- Draft policy
- Approved policy
- Estimated commission
- Validated commission
- Approved commission
- Paid commission

## Current implementation status

No production compensation policy engine is active in PLU. Any examples are draft previews only.

## Acceptance gate

| Gate | Status |
| --- | --- |
| Decision register captured | PASSED |
| Approved policy available for execution | BLOCKED |
| Payroll/paid commission processing in PLU | NOT RUN (out of approved scope) |
