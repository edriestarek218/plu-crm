# Phase 07 finance traceability

Date: 2026-12-03. Source workbook on disk: `data/01 Master — Owner & Finance/P&L — Finance Operations — LIVE.xlsx`. The file was read and not modified. There is no worksheet named Finance Exceptions. Finance Order GP Ledger and Manager Approval — LIVE are not in `data/`. Their live cells are `IMPORTRANGE` of spreadsheet `1VSU3Iz28EFcIzaTPBRuSmIKFReWHaFoRn4Q_MSvPKw8` (decision D16).

Arabic labels below are application display labels. Decision D20: the workbook labels are English. An empty Arabic label means the column manager still has the default blank translation.

Status values: `implemented`, `stored-only`, `blocked`.

## Sales invoice ledger

Dataset `sales_invoice`. Pages: `/finance/invoices`, `/finance/invoices?department=Flowers`, `/finance/invoices?department=Events`. Permission to read the page: `finance.invoices:read`. Costs also require `finance.costs:read`. Calculated gross profit also requires `finance.gross_profit:read`.

| ID | Workbook | Sheet | Cell | Source label | Field key | English label | Arabic label | Type | Required | Rule | Depends on | Page | Status | Test |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F07-INV-A | P&L — Finance Operations — LIVE | Ossos Flowers Import — LIVE and Ossos Events Import — LIVE | A | Invoice Number | invoice_number | Invoice Number | | text | yes | Leading zeros and a leading `#` are kept. Uniqueness is department plus invoice number. Duplicates are allowed inside a department. | | Sales invoices | implemented | phase07 department duplicate test |
| F07-INV-B | same | same | B | Lead ID | lead_id | Lead ID | | text | no | Blank is missing-lead, not zero. A CRM lead is linked only when exactly one non-archived lead has this value as `business_number` or `imported_lead_id`. | | Sales invoices | implemented | phase07 missing-lead exception |
| F07-INV-C | same | same | C | Order Date | order_date | Order Date | | date | no | Not the invoice date, execution date, completion date, or payroll period. | | Sales invoices | implemented | stored on the ledger |
| F07-INV-D | same | same | D | subtotal | subtotal | subtotal | | decimal | no | Not a gross-profit input. | | Sales invoices | implemented | import mapping |
| F07-INV-E | same | same | E | total_discount | total_discount | total_discount | | decimal | no | Not subtracted again from amount. | | Sales invoices | implemented | D8 |
| F07-INV-F | same | same | F | delivery_cost (customer charge) | delivery_customer_charge | delivery_cost (customer charge) | | decimal | no | Revenue-side charge. Not actual delivery expense. | | Sales invoices | implemented | D9 |
| F07-INV-G | same | same | G | amount | amount | amount | | decimal | no for import, required before approval | Imported. Blank stays null. | | Sales invoices | implemented | GP assertion 5783.0920 |
| F07-INV-H | same | same | H | total_cost (materials + packaging) | material_packaging_cost | total_cost (materials + packaging) | | decimal | no for import, required before approval | Confidential. Blank is not zero. | EQ-FIN-GP-001 | Sales invoices | implemented | phase07 blank-cost test |
| F07-INV-I | same | same | I | Imported provisional net | ososs_provisional_net_profit | Imported provisional net | | decimal | no | Not calculated gross profit and not an approval. | | Sales invoices | implemented | hidden without `finance.costs:read` |
| F07-INV-J | same | same | J | External customer ID | ososs_customer_id | External customer ID | | text | no | Not a name match. | | Sales invoices | implemented | ledger column |
| F07-INV-K | same | same | K2 | Duplicate count | duplicate_count | Duplicate count (Auto) | | integer | calculated | `count_where(department, invoice_number)`. | EQ-FIN-DUP-001 | Sales invoices | implemented | phase07 |
| F07-INV-L | same | same | L2 | Calculated GP | calculated_gp | Calculated GP (Auto) | | decimal | calculated | `amount - material_packaging_cost - actual_delivery_expense - other_direct_expenses`. Blank if any input is blank. | EQ-FIN-GP-001 | Sales invoices | implemented | 5783.0920 |
| F07-INV-M | same | same | M2 | Exception / Review | exception_status | Exception / Review (Auto) | | text | calculated | Priority: duplicate, missing lead, incomplete costs, negative GP, ready. | EQ-FIN-STATUS-001 | Sales invoices | implemented | existing formula tests |
| F07-INV-N | same | same | N | Actual delivery expense | actual_delivery_expense | Actual delivery expense | | decimal | manual | Confidential. Blank stays blank. | EQ-FIN-GP-001 | Sales invoices | implemented | cost version test |
| F07-INV-O | same | same | O | Other direct expenses | other_direct_expenses | Other direct expenses | | decimal | manual | Confidential. Blank stays blank. | EQ-FIN-GP-001 | Sales invoices | implemented | cost version test |

Orders Import — LIVE is a stacked view of the same ledger, with the date in column O. It is not a third invoice table.

## Chocolate lines

Dataset `chocolate_sales_line`. Page `/finance/chocolate`. Sheet: Ososs Chocolate Import — LIVE. Identity: department plus invoice number plus `external_line_key`. Department defaults to Chocolate on this import. `external_line_key` defaults to the source row. Permission: `finance.invoices:read` to view, `finance.invoices:import` to import.

| ID | Cell | Source label | Field key | English | Arabic | Type | Status | Note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F07-CHOC-A | A | Invoice Number | invoice_number | Invoice Number | رقم الفاتورة | text | implemented | Not copied into invoice revenue |
| F07-CHOC-B | B | Lead ID | lead_id | Lead ID | رقم الفرصة | text | implemented | |
| F07-CHOC-C | C | Product Name | product_name | Product Name | اسم المنتج | text | implemented | |
| F07-CHOC-D | D | Quantity | quantity | Quantity | الكمية | decimal | implemented | Blank stays blank |
| F07-CHOC-E | E | Net Sales EGP | net_sales | Net Sales EGP | صافي المبيعات | decimal | implemented | Not multiplied by quantity |
| F07-CHOC-F | F | Salesperson | salesperson | Salesperson | مندوب المبيعات | text | implemented | |
| F07-CHOC-G | G | Line total | | | | | blocked | Recovered formula multiplies D by E when both exist. Unpublished. |
| F07-CHOC-H | H | Boxes and trays | | | | | blocked | Formula is mostly `__xludf.DUMMYFUNCTION` plus an English box regex. D19. |

## Expected invoices and reconciliation

Dataset `expected_invoice`. Pages `/finance/missing-invoices` and `/finance/reconciliation`. Sheet: Missing Invoice Control — LIVE, row 4 headers. Row 5 formulas are external imports and were not executed.

| ID | Cell | Source label | Field key | English | Arabic | Type | Status | Note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F07-EXP-A | A | Invoice | expected_reference | Invoice | مرجع الفاتورة المتوقعة | text | implemented | Explicit record. Absence of an invoice does not create one. |
| F07-EXP-B | B | Lead ID | lead_reference | Lead ID | رقم الفرصة | text | stored-only | Not an automatic match key. D11. |
| F07-EXP-C | C | Department | department | Department | القسم | text | implemented | Match scope with the invoice number. |
| F07-EXP-D | D | Salesperson | salesperson | Salesperson | مندوب المبيعات | text | implemented | |
| F07-EXP-E | E | Sales Value | expected_amount | Sales Value | قيمة المبيعات المتوقعة | decimal | implemented | Exact compare with invoice amount. No tolerance. |
| F07-EXP-F | F | Manager Approval (Legacy — not required) | manager_approval_reference | same | موافقة المدير (قديمة وغير مطلوبة) | text | stored-only | Does not approve. |
| F07-EXP-G | G | Ossos Match Count | imported_match_count | Ossos Match Count | عدد المطابقة المستورد | integer | stored-only | Evidence only. D15. |
| F07-EXP-H | H | Finance Approved? | | | | | blocked | VLOOKUP of a signoff sales value, not Yes/No. |
| F07-EXP-I | I | Reconciliation Status | reconciliation_cases.state | | | text | implemented | Application states: missing, matched, ambiguous, amount_mismatch, resolved. The source status formula is not published. |

Match rule in force: same organization, same department, exact invoice reference. One match is `matched` or `amount_mismatch`. More than one is `ambiguous`. Zero is `missing`. Resolved cases are left alone on the next scan.

## Finance signoff

Page `/finance/signoff`. Sheet: Finance Signoff — LIVE. Most spill cells are `COMPUTED_VALUE` or `IMPORTRANGE` and were not recovered. Columns A–N exist. Action text J2 and payroll cycle N2 were read and left unpublished (D10, D13).

| ID | Concept | Stored as | Status |
| --- | --- | --- | --- |
| F07-SIG-1 | Related invoice | `finance_approvals.subject_id` and the invoice id | implemented |
| F07-SIG-2 | Review action | `review_completed`, `approved`, `rejected`, `reopened`, `superseded` | implemented |
| F07-SIG-3 | Notes, rejection reason, reopen reason | separate columns | implemented |
| F07-SIG-4 | Reviewer | `reviewer_id` | implemented |
| F07-SIG-5 | Review time | `created_at` | implemented |
| F07-SIG-6 | Record version and equation versions | `record_version`, `formula_versions` | implemented |
| F07-SIG-7 | Input and result snapshot | `input_snapshot`, `result_snapshot` | implemented |
| F07-SIG-8 | Reporting period | `reporting_period` null and invoice `period_assignment = pending_approval` | blocked on D10 |
| F07-SIG-9 | Automatic approval from a present value or a match count of one | not published | blocked on D15 |

## Exceptions

Page `/finance/exceptions`. There is no source sheet of this name. Rows are produced from the published rules after calculation.

| ID | Category | Source rule | When it opens | Status |
| --- | --- | --- | --- | --- |
| F07-EX-1 | duplicate_invoice | EQ-FIN-DUP-001 | Duplicate count greater than 1 | implemented |
| F07-EX-2 | missing_lead_id | EQ-FIN-STATUS-001 | Lead id null or blank | implemented |
| F07-EX-3 | incomplete_costs | EQ-FIN-GP-001 | Amount or any of the three cost inputs is null | implemented |
| F07-EX-4 | negative_gross_profit | EQ-FIN-GP-001 | Calculated gross profit below zero | implemented |

Several categories can be open on one invoice. A resolved row is reopened when the rule matches again. An open row whose rule no longer matches is marked resolved with the note “The source rule no longer matches.” Rows are not deleted. Severity stays `review` because HIGH and CHECK were not recovered (D14).

## System fields

| ID | Field | Dataset | Status |
| --- | --- | --- | --- |
| F07-SYS-1 | record_version | sales invoices, exceptions, reconciliation, custom field values, contacts | implemented. Protected updates require the token. |
| F07-SYS-2 | source_system, source_sheet, source_row, import batch | invoices and expected invoices | implemented |
| F07-SYS-3 | customer_id, crm_lead_id | sales invoices | implemented when the identifier match is unique |
| F07-SYS-4 | review_state | sales invoices | implemented. Default `awaiting_finance_review`. |
| F07-SYS-5 | invoice_date, execution_date, financial_completion_on | sales invoices | stored. Not used to assign a period. |
