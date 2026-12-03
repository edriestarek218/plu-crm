# Open business decisions

D1 through D9 were approved and are implemented on Ossos Sales Invoice Import. They are not open.

Cross-department review is also implemented, and it does not change D1. The workbook duplicate count stays inside one department. The invoice page lists an invoice number that appears in both Flowers and Events so finance can review it. Those rows are not marked `DUPLICATE INVOICE` for that reason alone.

## Approved on the invoice page

| ID | Rule now in the application |
|---|---|
| D1 | Flowers and Events share `sales_invoices`. Duplicate count is per department |
| D2 | Both duplicate rows are kept and both are labeled `DUPLICATE INVOICE` |
| D3 | Re-import updates imported columns. A blank manual delivery or other direct expense leaves the stored manual value |
| D4 | Money is `numeric(18,4)`. The formula engine does not round |
| D5 | Blank stays null. Zero stays zero |
| D6 | Chocolate is not on this page |
| D7 | Owner and Finance can open the ledger. Sales cannot |
| D8 | Amount is imported. It is not calculated as subtotal minus discount |
| D9 | Actual delivery is manual. It is not forced to equal the customer delivery charge |

## Still open

| ID | Decision | Why it is blocked |
|---|---|---|
| D6 follow-up | Publish chocolate line-total and boxes-and-trays formulas? | `/finance/chocolate` stores columns A–F. Quantity is not multiplied by Net Sales. `EQ-FIN-CHOC-001` and `EQ-FIN-CHOC-002` stay unpublished because G:H were not an approved publish |
| D10 | Which date drives the payroll-cycle label? | The formula uses looked-up order date and a day-of-month cutoff of 25. START HERE says financial completion date controls the closed month |
| D11 | Is the signoff date fallback allowed to match by lead id? | The Google formula does this when the invoice is missing. A lead can have many orders |
| D12 | What is the real type of signoff columns K and L? | Headers say notes and reviewed. Validation expects a date in K and Yes/No in L. Both columns are empty |
| D13 | What action text should a duplicate Ossos invoice get? | It currently falls through to "Review exception" |
| D14 | Where is review priority defined? | Only cached HIGH and CHECK values exist |
| D15 | Which missing-invoice status list is official? | Reconfirmed. Status formula writes `OSSOS MATCHED — AUTO APPROVED` when the match count is 1. F3 and B3 count `OSSOS MATCHED — FINANCE REVIEW`, which that formula never writes. Column H is titled Finance Approved? and looks up signoff sales value |
| D16 | Are the external Google tabs still the system of record? | Spreadsheet `1VSU3Iz28EFcIzaTPBRuSmIKFReWHaFoRn4Q_MSvPKw8` is not in `data/` |
| D17 | Which payroll formula wins? | Reconfirmed 2026-12-02. Live `J2` uses `N()` and `MAX(0)` and does not require the owner-approval column. Live `M2` sets approval to Yes when salary is entered. The acceptance sheet rounds to 2 decimals, requires owner approval, and does not use `N()` or `MAX(0)` |
| D18 | Payroll join key | Reconfirmed. `H2`, `I2`, `K2`, and `L2` use `INDEX(..., ROW()-1, COLUMN()-7)` |
| D19 | Chocolate `box|tray` language | The regex is English |
| D20 | Translations | Workbook labels are English. Arabic RTL changes direction only |

## Not proposed yet

Commission bands, month locking, partner rules, seller-private files, and marketing sheets are not implemented. No payroll or month-end table was created.
