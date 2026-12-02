# Formula dependencies

Arrows point from the formula sheet to the sheet it reads. Local means the dependency is inside the same workbook. External means the Google spreadsheet named in `WORKBOOK_INVENTORY.md`, which is not in this folder.

## Finance Operations calculation order

```text
Ossos Flowers Import — LIVE  (paste A:J, enter N:O)
Ossos Events Import — LIVE   (paste A:J, enter N:O)
        │
        ├─ local K, L, M on each sheet
        │
        ▼
Ososs Orders Import — LIVE   (hidden stack of the two sheets; column C, the order date, is removed and looked up again into column O)
        │
        ▼
Finance Signoff — LIVE
        reads Flowers/Events dates locally
        reads Finance Exceptions externally
        falls back to Import - Flowers Central / Import - Events Central externally
        │
        ▼
Missing Invoice Control — LIVE
        reads Finance Order GP Ledger and Manager Approval externally
        reads Finance Signoff sales value locally
```

Chocolate does not feed K, L, M, the orders stack, signoff, or the missing-invoice status. All 69 chocolate invoice numbers also occur on the Flowers sheet, so a later page can attach lines to an invoice. That link is not a formula today.

## Edge list

| From | To | Kind | What is read |
|---|---|---|---|
| Flowers K, L, M | Flowers A, B, G, H, N, O | Local | Invoice, lead, amount, material cost, actual delivery, other direct cost |
| Events K, L, M | Events A, B, G, H, N, O | Local | Same columns |
| Orders A | Flowers A,B,D:O and Events A,B,D:O | Local Google `QUERY` / `VSTACK` / `CHOOSECOLS` | Drops column C from the stack |
| Orders O | Flowers A+C, then Events A+C | Local `VLOOKUP` | Order date, invoice match, Flowers first |
| Signoff A:I | Finance Exceptions A:I | External | Exception queue. Formula text is not in this workbook |
| Signoff J | Signoff H | Local | Action sentence from the exception label |
| Signoff M | Flowers A+C, then external Flowers Central B+C, then Events A+C, then external Events Central B+C | Mixed | Order date. Local match is by invoice with a leading `#` removed. External fallback matches **lead id**, not invoice |
| Signoff N | Signoff M | Local | Payroll cycle label |
| Missing A:E, G | Finance Order GP Ledger | External | Invoice, lead, department, salesperson, sales value, match count |
| Missing F | Manager Approval — LIVE column D | External | Legacy approval flag. The header says it is not required |
| Missing H | Signoff A and D | Local | Lookup of signoff sales value. The header says “Finance Approved?” |
| Missing I | Missing A and G | Local | Status from the imported match count |
| Missing B3, D3, F3 | Missing I | Local | Counts. F3 counts a status the status formula never writes |
| Chocolate G, H | Chocolate A, C, D, E | Local | Line revenue. H also tests the product name |
| Payroll H, I, K, L | Import — Payroll Source H:L | Local, **by row number** | `INDEX(..., ROW()-1, COLUMN()-7)` |
| Payroll A:D | Import — Payroll Source A:D | Local spill | Same row alignment |
| Payroll J, M, N | Payroll C, E, F, G, H, I, K, L, O, P | Local | Final pay and status |
| Payroll Source | Payroll Transfer | External | Entire A:Q import |
| Month-End view | Month-End Source | Local | Selected columns only |
| Month-End Source | Month-End Control | External | Entire A:X import |

## Fixed ranges

These formulas stop at a fixed last row. Current data fits. A later import that passes the cap will be silently ignored by a literal port of the formula.

| Formula | Last row |
|---|---|
| Flowers and Events K, L, M | 3000 |
| Orders stack and date lookup | 3000 |
| Chocolate G and H | 4845 |
| Signoff arrays | 1000 |
| Missing Invoice arrays | 1513 |
| Payroll index source | 500 |
| Month-end source | 200 |

## Cycle check

No circular references were found inside either workbook. Signoff reads Flowers. Flowers does not read Signoff. Missing Invoice reads Signoff. Signoff does not read Missing Invoice.

## Row-position coupling

Owner Payroll does not join the import sheet on employee and month. It copies columns H:L from the same relative row. Inserting, sorting, or filtering the import sheet changes who receives which variable pay, lock flag, and incentive flag. That relationship is not acceptable as a database join. The payroll page has to key on month + employee, after the payroll phase is approved.
