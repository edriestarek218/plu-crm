# Product scope and equation inventory

Date: 2026-12-04.

## Product boundary

PLU is the CRM. It owns customer relationships, leads, local conversations, tickets, sales follow-ups, operational evidence, handover notes, and references to external orders. The separate ERP owns products, pricing, inventory, procurement, suppliers, sales-order execution, official invoices, payments, and accounting. Final payroll and accounting-period close are not implemented here and are not assigned to PLU by this phase.

## Published equations

| Key | Status | Meaning |
| --- | --- | --- |
| EQ-FIN-DUP-001 | Published | Duplicate count for department plus invoice number |
| EQ-FIN-GP-001 | Published | Amount minus material and packaging, actual delivery, and other direct expenses. Blank stays null. Numeric scale 18,4. No rounding. |
| EQ-FIN-STATUS-001 | Published | Priority status: duplicate, missing lead, incomplete costs, negative gross profit, otherwise ready |

The checked gross profit result remains 5783.0920.

## Unpublished and not calculated

| Topic | Why it is not published |
| --- | --- |
| Chocolate attachment and line multiplication | Quantity and net sales are stored. EQ-FIN-CHOC is unpublished. |
| Target achievement | D10 reporting period is still pending approval. Stored targets are not scored. |
| Order accuracy, follow-up, attendance, and handover KPI scores | Source sheets contain scores and weights. Those formulas were not recovered as approved equations. |
| Event availability and calendar status | Source formulas are unrecovered. |
| Signoff action, day-25 assignment, payroll, commissions | Out of scope and not source-approved. |
| ERP price, stock, and accounting results | Not calculated in PLU. A future contract may accept an authoritative external value as an input. |

## Operational counts that are not equations

Analytics cards for stage transitions, completed follow-ups, completed tasks, order references, and evidence counts use event timestamps. They are counts. They are not employee scores and not recognized revenue. Won and lost count only when a pipeline stage is named Won or Lost. If that stage does not exist, the count is zero.
