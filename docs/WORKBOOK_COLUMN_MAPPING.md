# Workbook column mapping

This file is the column-level companion to `WORKBOOK_COVERAGE_MATRIX.md`. Target field is blank when no table exists yet.

## Ossos Flowers Import — LIVE and Ossos Events Import — LIVE

Both sheets, columns A to O, map to one `sales_invoices` row distinguished by `department`.

| Header | Field | Equation |
|---|---|---|
| Invoice Number | invoice_number | Input to EQ-FIN-DUP-001 and EQ-FIN-STATUS-001 |
| Lead ID | lead_id | Input to EQ-FIN-STATUS-001 |
| Order Date | order_date | Stored. Not used by the three published formulas |
| subtotal | subtotal | Stored. Not used by GP |
| total_discount | total_discount | Stored. Not used by GP |
| delivery_cost (customer charge) | delivery_customer_charge | Stored. Not used by GP |
| amount | amount | Input to EQ-FIN-GP-001 |
| total_cost (materials + packaging) | material_packaging_cost | Input to EQ-FIN-GP-001 |
| net_profit (Ososs provisional) | ososs_provisional_net_profit | Stored. Not calculated GP |
| Ossos Customer ID | ososs_customer_id | Stored text reference. No customer table |
| Duplicate count (Auto) | current_calculations duplicate_count | EQ-FIN-DUP-001 |
| Calculated GP (Auto) | current_calculations calculated_gp | EQ-FIN-GP-001 |
| Exception / Review (Auto) | current_calculations exception_status | EQ-FIN-STATUS-001 |
| Actual delivery expense | actual_delivery_expense | Manual input to EQ-FIN-GP-001 |
| Other direct expenses | other_direct_expenses | Manual input to EQ-FIN-GP-001 |

Page: `/finance/invoices`. Permissions: Owner and Finance.

## Ososs Chocolate Import — LIVE

No target table. Proposed later entity is a chocolate line, linked to an invoice number, not added into `calculated_gp`.

| Header | Proposed field | Equation |
|---|---|---|
| Invoice Number | invoice_number | Join candidate to Flowers. Not implemented |
| Lead ID | lead_id | |
| Product Name | product_name | Input to the box/tray test |
| Quantity | quantity | Input to both line formulas |
| Net Sales EGP | net_sales | Input to both line formulas |
| Salesperson | salesperson | |
| Total Chocolate Revenue EGP (Auto) | line_revenue | EQ-FIN-CHOC-001 |
| Boxes & Trays Revenue EGP (Auto) | box_tray_revenue | EQ-FIN-CHOC-002 |

## Finance Signoff — LIVE

No target table.

| Header | Kind | Block |
|---|---|---|
| Invoice / Order No. | External import | D16 |
| Lead ID | External import | D16 |
| Department | External import | D16 |
| Sales Value | External import | D16 |
| Ossos Revenue | External import | D16 |
| Ossos Lead ID | External import | D16 |
| Lead ID Check | External import | D16 |
| Finance Exception | External import | D16 |
| Review Priority | Cached. Formula not in this file | D14 |
| Action Needed | Local formula EQ-FIN-ACTION-001 | D13 |
| Finance Resolution / Notes | Manual, empty. Date validation on K | D12 |
| Finance Reviewed? | Manual Yes/No, empty | D12 |
| Order / Reference Date | Local lookup EQ-FIN-DATE-001 | D11 |
| Payroll Cycle | Local formula EQ-FIN-CYCLE-001 | D10 |

## Missing Invoice Control — LIVE

Headers are on row 4. Row 1 is the title. No target table.

| Header | Kind | Block |
|---|---|---|
| Invoice | External ledger | D16 |
| Lead ID | External ledger | D16 |
| Department | External ledger | D16 |
| Salesperson | External ledger | D16 |
| Sales Value | External ledger | D16 |
| Manager Approval (Legacy — not required) | External Manager Approval tab | D16 |
| Ossos Match Count | External | D16 |
| Finance Approved? | Local VLOOKUP of signoff sales value, not an approval flag | D15. Confirmed defect |
| Reconciliation Status | Local EQ-FIN-MISS-001 | D15. Auto-approves when match count is 1 |

Counters B3, D3, and F3 are EQ-FIN-MISS-002. F3 counts a status the status formula does not produce.

## Ososs Orders Import — LIVE

Hidden calculated view. Columns after the stack are the Flowers/Events measures with the date removed from the stack and looked up again. Not an import table. EQ-FIN-ORDERS-001 and EQ-FIN-ORDERS-DATE-001.

## START HERE — Finance

Instruction cells only. No database fields.

## Owner Payroll — LIVE

No target table. Columns A to Q:

Month, Department, Employee, Role, Final Salary Payable, Other Approved Salary Additions, Other Approved Deductions, Sales Variable Pay, Backend Bonus, Final Payroll, Month Locked?, Incentive Verified?, Owner Approval, Payroll Status, Transfer Date, Transfer Reference, Notes.

A:D spill from the import sheet by position. H, I, K, and L are `INDEX`/`ROW()-1` into that sheet. E, F, G, O, P, and Q are entry cells. J, M, and N are local formulas. Blocked by D17 and D18.

## Owner Month-End — LIVE

No target table. Columns A to N: Month, Department, Target EGP, Verified Revenue EGP, Achievement %, Commissionable GP EGP, KPI Score %, KPI Reward EGP, Sales Commission EGP, Total Variable Pay EGP, Post-Incentive Net Profit EGP, Post-Incentive Margin %, Owner Approved? (Source), Month Locked? / Control Status. Blocked. The values are a projection of the external month-end sheet.

## Import — Payroll Source and Import — Month-End Source

Whole-sheet `IMPORTRANGE` caches. Headers in the payroll cache label salary, additions, deductions, approval, status, and transfer columns as owner-only and not stored in the Google sheet. No local table.

## Acceptance tests

Backend Payro columns A to R and Full Company columns A to N are synthetic fixtures. They are not operational tables. Their formulas disagree with live payroll. See D17.
