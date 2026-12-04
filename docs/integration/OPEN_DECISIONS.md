# Open decisions after Phase 09

These are not approved by the client. They are recorded so the ERP developer can see them.

| ID | Decision still open |
| --- | --- |
| D10 | Reporting period assignment remains pending approval. Target achievement stays unpublished. |
| D11–D20 | Unchanged from the finance decision register. Chocolate G and H, signoff formulas, and the missing external spreadsheet stay unresolved. |
| S1 | KPI score weights on the Flowers and Events sheets were not recovered as equations. Evidence is stored. Scores are not. |
| S2 | Person-named approval columns are not roles. |
| S3 | Payment confirmation, inventory reservation, and official invoice issue belong to the ERP and are not implemented. |
| S4 | Bearer authentication, product, price, stock, payment, and cost routes are proposed in openapi.yaml. |
| S5 | Customer, invoice, payment, and financial-review events are named and not emitted. |
| S6 | Whether the ERP shares this PostgreSQL instance or uses another database is not decided. Cross-database writes are not allowed either way. |
| S7 | Final payroll and accounting-period ownership must be agreed with the ERP developer. PLU does not own them today. |

A 15-user read p95 of 500 ms and an ordinary mutation p95 of 1 second are engineering targets. Phase 07 measured 817.3 ms at 15 users. Phase 09 measurements belong in the load report and do not close this list by themselves.
