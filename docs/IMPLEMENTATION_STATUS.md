# Implementation status

Date: 2026-12-02.

## In the application

- Sign-in, tenant isolation, the luxury shell, the invoice ledger, Column Manager, and Equation Studio.
- Column Manager is dataset-scoped. A column added there appears on the sales invoice page, in the same order, with the same label, visibility, and role access. Values are stored in `field_values`. Published invoice equations are unchanged.
- Data Exchange imports and exports sales invoices, customers, contacts, leads, tasks, and follow-ups through saved mapping profiles. XLSX and CSV are accepted.
- The review database has no sample invoice rows. Playwright fixtures live in `plu_e2e`.
- Formula coverage lists all 961 skeletons. No newly discovered equation is published.
- Equation Studio drafts, tests, approves, and publishes equations. A draft does not change a result. The three invoice equations remain the published financial rules.
- Recalculation writes current results and history in batches. A 10,000-invoice run of the three published equations measured 36.7 seconds.

- Customers, contacts, leads, the sales pipeline, tasks, and follow-ups. The customer profile shows the related records. Dashboard counts are stored totals. Estimated pipeline value is not treated as revenue.
- Unified Inbox, locally recorded conversations and messages, and customer tickets. External providers and AI replies are not connected. The customer profile includes conversations and tickets.
- Owner administration for accounts, roles, and the organization active-account limit. Record versions, idempotency keys, and a tenant-scoped change stream. The engineering record is `plu/docs/PRODUCTION_ENGINEERING_STANDARDS.md`.

## Not started

Payroll, month-end, and the missing monthly-results source stay blocked. No ERP or messaging provider is connected. HTTP soak, structured request logs, and page skeletons across every screen remain open. Role-based executive reporting remains Phase 06.

The phase record is `plu/docs/PHASE_05_COMPLETE_COMMUNICATIONS.md`. Phase 04 remains `plu/docs/PHASE_04_COMPLETE_CRM.md`.
