# Phase 7 — Equations library

**Goal:** every row of the client's "CRM Equations" sheet (E5–E107) is either calculated by PLU, available as a tested function, or clearly marked as blocked by a decision or by missing data.

**Spec:** `TECH_PLAN_GAP_CLOSURE.md` §4, and the CRM Equations sheet of `PLU_Features_Equations_Compatible.xlsx`.

## Rules

- Blank in, blank out. A missing input or a zero denominator gives `null`, never 0.
- Money uses decimal.js. Percentages and amounts come back as strings with 2 decimals.
- Rows that need a client decision are **draft**: previews only, never payable, never official.
- Rows whose inputs PLU does not capture yet are **needs data**. A function exists where the arithmetic is clear.
- Equations that were already in the code are not rewritten. The catalog points at them:
  - finance controls,
  - payroll engine,
  - performance metrics and scoring,
  - operations date-change control,
  - `crm/commission.ts`,
  - `crm/leads.ts` `weightedValue`.

## Files

| File | Rows |
|---|---|
| `web/src/server/equations/shared.ts` | Helpers: `percentOf`, `ratio`, `sum`, `bandScore` |
| `web/src/server/equations/finance.ts` | E10–E14, E17, E19, E20 |
| `web/src/server/equations/sales.ts` | E24, E25, E28–E32 (attach rate), E34–E37 |
| `web/src/server/equations/followups.ts` | E42, E43 |
| `web/src/server/equations/events.ts` | E45, E47–E49, E52 |
| `web/src/server/equations/operations.ts` | E58–E60, E65 |
| `web/src/server/equations/marketing.ts` | E66, E68–E73 |
| `web/src/server/equations/partner.ts` | E74–E76 |
| `web/src/server/equations/targets.ts` | E77–E83, E86, E88 |
| `web/src/server/equations/payout.ts` | E89–E91 (draft), E95, E96 |
| `web/src/server/equations/commission.ts` | E93, E94 (Phase 6, draft) |
| `web/src/server/equations/payroll.ts` | E97, E98, E104–E106 |
| `web/src/server/equations/catalog.ts` | All 103 rows: status and code location |
| `web/src/app/(app)/performance/equations/page.tsx` | Equation library page (grant `performance.kpis:read`) |

## Verification

`web/src/server/equations/equations.test.ts` runs each function on the sheet's column-D example. It also checks that the catalog lists E5–E107 exactly once.

## Not done here (decisions or data)

**Decisions:**
- Q-01: commission policy.
- Q-16: period date driver.
- Q-17: explicit owner approval.
- Q-20: margin band action.
- Q-21: month lock.
- KPI weights and thresholds, the reward table and ramp targets.
- The qualified-lead definition.
- E38 lead-status precedence.

**Data PLU does not capture yet:**
- Website order classification.
- Attach flags.
- Attendance.
- Event financial closure.
- Task standards.
- Florist assignments.
- Supply purchases (from the ERP).
