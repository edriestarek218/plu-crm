# Workbook coverage matrix

Reconfirmed 2026-12-02 from the two `LIVE.xlsx` files. `LIVE(1).xlsx` was not found. Hidden sheets are included. A worksheet is not a table by itself.

| Worksheet | Visibility | What it is | Target | Status |
|---|---|---|---|---|
| START HERE — Finance | Hidden | Instructions. No formulas | No table | Not applicable. Operating notes, including the completion-date rule that conflicts with the cycle formula |
| Finance Signoff — LIVE | Visible | Exception queue from Google Sheets, plus local date and action formulas | No table yet | Blocked by external source and by D11, D12, D13, D14 |
| Ososs Orders Import — LIVE | Hidden | QUERY/VSTACK of Flowers and Events. Drops the date column and looks it up again | View, not a paste target | Design ready. Not a second page. Pasting would replace the formula |
| Ossos Flowers Import — LIVE | Visible | Invoice import and GP formulas | `sales_invoices` department Flowers | Implemented and verified |
| Ossos Events Import — LIVE | Visible | Same columns and the same three formulas | `sales_invoices` department Events | Implemented and verified |
| Ososs Chocolate Import — LIVE | Visible | Product lines. Quantity times net sales, plus a box/tray subset | No table yet | Design ready. Not implemented. Recommended next page |
| Missing Invoice Control — LIVE | Visible | Reconciliation report. Match count and approval come from outside | No table yet | Blocked by external source and by D15 |
| Owner Payroll — LIVE | Visible | Owner payroll entry and local formulas | No table yet | Blocked by business decision D17 and by row-position joins D18 |
| Owner Month-End — LIVE | Visible | Display of month-end columns | No table yet | Blocked by external source |
| Import — Payroll Source | Visible | IMPORTRANGE of Payroll Transfer | No table yet | Blocked by external source. Cached headers say salary is not stored in that sheet |
| Import — Month-End Source | Visible | IMPORTRANGE of Month-End Control | No table yet | Blocked by external source |
| Acceptance Test — Backend Payro | Hidden | Six synthetic payroll scenarios. Excel truncated the sheet name | Test fixture, not a page | Not applicable as a page. Formula conflict with live payroll |
| Acceptance Test — Full Company | Hidden | Ten synthetic gate scenarios | Test fixture, not a page | Not applicable as a page. Requires manager and finance gates the live payroll formula does not use |

## Invoice columns A to O

Flowers and Events use the same headers. Status below is the shared page.

| Column | Header | Kind | Database field | Status |
|---|---|---|---|---|
| A | Invoice Number | Imported, required | invoice_number | Implemented and verified |
| B | Lead ID | Imported, optional | lead_id | Implemented and verified |
| C | Order Date | Imported, optional | order_date | Implemented and verified |
| D | subtotal | Imported, optional | subtotal | Implemented and verified. Not a GP input |
| E | total_discount | Imported, optional | total_discount | Implemented and verified. Not a GP input |
| F | delivery_cost (customer charge) | Imported, optional | delivery_customer_charge | Implemented and verified. Not a GP input |
| G | amount | Imported | amount | Implemented and verified. GP input |
| H | total_cost (materials + packaging) | Imported | material_packaging_cost | Implemented and verified. GP input |
| I | net_profit (Ososs provisional) | Imported | ososs_provisional_net_profit | Implemented and verified. Not calculated GP |
| J | Ossos Customer ID | Imported | ososs_customer_id | Implemented and verified. Not a customer master |
| K | Duplicate count (Auto) | Calculated | current_calculations.duplicate_count | Implemented and verified. Per department |
| L | Calculated GP (Auto) | Calculated | current_calculations.calculated_gp | Implemented and verified |
| M | Exception / Review (Auto) | Calculated | current_calculations.exception_status | Implemented and verified |
| N | Actual delivery expense | Manual | actual_delivery_expense | Implemented and verified |
| O | Other direct expenses | Manual | other_direct_expenses | Implemented and verified |

Access for every invoice column: Owner and Finance. Sales receives none of them.

## Chocolate columns

| Column | Header | Kind | Status |
|---|---|---|---|
| A | Invoice Number | Imported | Design ready. Not implemented |
| B | Lead ID | Imported | Design ready |
| C | Product Name | Imported | Design ready |
| D | Quantity | Imported | Design ready. Quantity unit is not defined beyond the header |
| E | Net Sales EGP | Imported | Design ready |
| F | Salesperson | Imported | Design ready |
| G | Total Chocolate Revenue EGP (Auto) | Calculated `D * E`, blank if either is blank | Design ready. Not published |
| H | Boxes & Trays Revenue EGP (Auto) | Google regex on product name | Design ready. Not published. English regex only |

Do not add chocolate revenue to invoice gross profit. The GP formula does not reference this sheet.

## Other finance columns

Signoff A:I are an external filter of Finance Exceptions. J is a local action formula. K is notes with a date validation rule. L is Yes/No. M is an order-date lookup that falls back to an external lead match. N is a payroll-cycle label from that date. All of these are blocked.

Missing Invoice Control row 4 headers are Invoice, Lead ID, Department, Salesperson, Sales Value, Manager Approval (Legacy — not required), Ossos Match Count, Finance Approved?, Reconciliation Status. Match count and manager approval are external. Status and the counters are local and disagree. Blocked.

Orders A:O is a derived stack, not an import source. Design ready as a view after Flowers and Events. Not built as its own page.

## Payroll and month-end columns

Owner Payroll A:Q and Owner Month-End A:N were re-read. They are not mapped to tables. Import sheets A:Q and A:X are external caches. Acceptance-test columns are fixtures. Details and the conflict are in `OPEN_BUSINESS_DECISIONS.md` D17 and D18.
