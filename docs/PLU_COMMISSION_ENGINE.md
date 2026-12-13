# PLU commission engine

Date: 2026-12-05.
Status: Draft commission preview policy only. Not approved payroll.

## Draft payout tiers

| Target achievement | Payout rate |
| --- | ---: |
| Below 85% | 0% |
| 85% to below 90% | 50% |
| 90% to below 95% | 65% |
| 95% to below 100% | 80% |
| 100% to below 110% | 100% |
| 110% to below 120% | 125% |
| 120% and above | 150% |

## Formula (draft)

- Achievement = approved commissionable sales / approved target
- Estimated payout = target commission * payout rate

All arithmetic must use exact decimal values; no float math.

## Required regression examples

| Case | Expected |
| --- | --- |
| Executive: target 150,000, sales 142,500, target commission 5,000, achievement 95% | 4,000 |
| Team leader split: total target commission 10,000 with 50/50 personal/team and achievements 100% / 95% | 9,000 |

## Implementation state

- Commission engine endpoint/model is not implemented in authoritative backend.
- Policy-versioning separation is documented in acceptance and compensation docs.
- No employee compensation was generated or approved.

## Acceptance gate

| Gate | Status |
| --- | --- |
| Draft tier model documented | PASSED |
| Decimal-safe computation in authoritative backend | FAILED (not implemented) |
| Approved compensation execution workflow | BLOCKED BY MANAGEMENT APPROVAL |
