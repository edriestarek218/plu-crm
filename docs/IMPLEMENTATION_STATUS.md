# Implementation status

Date: 2026-12-02.

## In the application

- Sign-in, tenant isolation, the luxury shell, the invoice ledger, Column Manager, and Equation Studio.
- Column Manager is dataset-scoped. A column added there appears on the sales invoice page, in the same order, with the same label, visibility, and role access. Values are stored in `field_values`. Published invoice equations are unchanged.
- Data Exchange imports and exports sales invoices, customers, and contacts through saved mapping profiles. XLSX and CSV are accepted. Other datasets stay registered and are not offered as imports.
- The review database has no sample invoice rows. Playwright fixtures live in `plu_e2e`.
- Formula coverage lists all 961 skeletons. No newly discovered equation is published.
- Equation Studio drafts, tests, approves, and publishes equations. A draft does not change a result. The three invoice equations remain the published financial rules.
- Recalculation writes current results and history in batches. A 10,000-invoice run of the three published equations measured 36.7 seconds.

- Customers and contacts: directory, profile, notes, activity, external references, import, and CSV export. The dashboard counts are stored totals. Leads, pipeline, inbox, and tickets are not built.

## Not started

Leads, the sales pipeline, inbox, tickets, and every later module. Payroll, month-end, and the missing monthly-results source stay blocked. No ERP or messaging provider is connected.

The phase record is `plu/docs/PHASE_04A_CUSTOMERS.md`.
