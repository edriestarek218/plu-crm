# Formula dependency map

Published formulas are the only ones the invoice calculator runs. The page does not contain a second copy of the arithmetic.

## Published chain

```text
invoice_number
  -> EQ-FIN-DUP-001 duplicate_count
amount, material_packaging_cost, actual_delivery_expense, other_direct_expenses
  -> EQ-FIN-GP-001 calculated_gp
invoice_number, duplicate_count, lead_id, calculated_gp
  -> EQ-FIN-STATUS-001 exception_status
```

Blank invoice number stops all three. Blank GP inputs stop gross profit and then the status becomes `INCOMPLETE DIRECT COSTS` unless an earlier status already won. Duplicate status wins over a missing lead and over negative GP.

`count_where(department, invoice_number)` is the engine form of the per-sheet `COUNTIF`. It does not count across departments.

Subtotal, discount, customer delivery charge, provisional net profit, customer id, and order date are stored and are not in this chain.

## Not published

| ID | Depends on | Block |
|---|---|---|
| EQ-FIN-CHOC-001 | Invoice, quantity, net sales | Next page. Not combined with GP |
| EQ-FIN-CHOC-002 | Those inputs plus product name regex | English regex. Not published |
| EQ-FIN-ORDERS-001 | Flowers A:O and Events A:O | View of data already stored. Not a second calculator |
| EQ-FIN-ORDERS-DATE-001 | Orders stack and the department date columns | Same view |
| EQ-FIN-ACTION-001 | Signoff exception text | External exceptions |
| EQ-FIN-DATE-001 | Local invoice date, else external lead date | D11 |
| EQ-FIN-CYCLE-001 | The date from EQ-FIN-DATE-001 | D10 |
| EQ-FIN-MISS-001 | External match count | Writes AUTO APPROVED when the count is 1 |
| EQ-FIN-MISS-002 | Status text from EQ-FIN-MISS-001 | Counts a status that formula never writes |
| EQ-FIN-MISS-003 | Signoff sales value | Header says Finance Approved? |
| EQ-PAY-001 through EQ-PAY-005 | Payroll Transfer and Month-End Control | External, and live formulas conflict with the acceptance tests |
| EQ-TEST-KPI-001, EQ-TEST-PAY-001, EQ-TEST-STATUS-001, EQ-TEST-CO-001 | Synthetic acceptance rows | Test fixtures. Not production formulas |

Google `DUMMYFUNCTION("COMPUTED_VALUE")` cells are cached spills. They are not extra formulas. Long Google formulas split with `&` were reconstructed in the first audit. This pass re-read the anchor text for the three invoice formulas, the chocolate box formula, the missing-invoice status and counters, the signoff date formula fragment, and the payroll `INDEX`/`ROW()-1` formulas.

## Engine boundary

The published language is `if`, comparisons, `and`/`or`, addition, subtraction, `blank`, and `count_where`. It does not evaluate `ROUND`, `N`, `VLOOKUP`, `INDEX`, `ROW`, `REGEXMATCH`, `IMPORTRANGE`, or `QUERY`. Those stay documented until a page is approved and the function is added on purpose.
