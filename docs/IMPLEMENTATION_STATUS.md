# Implementation status

Date: 2026-12-02.

## In the application

- Sign-in, tenant isolation, the luxury shell, the invoice ledger, Column Manager, and Equation Studio.
- Column Manager is dataset-scoped. A column added there appears on the sales invoice page, in the same order, with the same label, visibility, and role access. Values are stored in `field_values`. Published invoice equations are unchanged.
- The review database has no sample invoice rows. Playwright fixtures live in `plu_e2e`.
- Formula coverage lists all 961 skeletons. No newly discovered equation is published.
- Equation Studio drafts, tests, approves, and publishes equations. A draft does not change a result. The three invoice equations remain the published financial rules.

- Phase 02D checked tenant isolation, publication locking, percentage scales, read-only field writes, and a 104-row recalculation. No new financial equation was published.

## Not started

Phase 03, the Universal Import and Export Center, and every later CRM module. Payroll, month-end, and the missing monthly-results source stay blocked. No ERP or messaging provider is connected.

The phase record is `plu/docs/PHASE_02D_ACCEPTANCE.md`.
