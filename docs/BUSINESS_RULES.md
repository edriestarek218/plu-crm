# Business rules

A rule is listed here only when the workbook formula or the START HERE sheet states it. Observations from the current extract are marked and are not rules.

## Invoice import

1. Flowers and Events use the same columns and the same three formulas. The department is the source sheet.
2. Paste or import invoice number, lead id, order date, subtotal, discount, customer delivery charge, amount, material and packaging cost, Ossos provisional net profit, and Ossos customer id.
3. Do not import into the calculated columns: duplicate count, calculated GP, and exception status.
4. Actual delivery expense and other direct expenses are entered after the import. START HERE says to preserve those entries when a source export is replaced, unless the operator is intentionally correcting that transaction.
5. Replacing an export must not clear the header row and must not wipe calculated columns.
6. Duplicate count is the number of rows with that invoice number on the same sheet, including itself.
7. Calculated GP is amount − material and packaging cost − actual delivery expense − other direct expenses.
8. If invoice number is blank, duplicate count, GP, and status are blank.
9. If any GP input is blank, GP is blank and the status is `INCOMPLETE DIRECT COSTS`, unless an earlier status applies.
10. Status priority is duplicate, then missing lead id, then incomplete costs, then negative GP, then `READY`.
11. Numeric zero is a completed input. It is not a missing input.
12. The source formulas do not round.
13. Customer delivery charge and Ossos provisional net profit are stored. They are not terms in the GP formula.
14. Chocolate line revenue is quantity × net sales, blank if either factor is blank.
15. Boxes-and-trays revenue uses that same product only when the lower-cased product name matches `box` or `tray`; otherwise it is 0 when both factors are present.
16. Chocolate is not a term in invoice GP.

## Signoff instructions from START HERE

These instructions describe the intended signoff behavior. The current signoff sheet does not yet contain entry columns that implement all of them.

- Approve only when the invoice is financially complete.
- Invoice number, lead id, and department must match. Do not create duplicate signoff rows.
- Financial completion date is the date every related financial transaction is complete. It is not the review date and it is not automatically today.
- A deposit is cash on its collection date and does not close the order.
- Final GP, commission, and month-end closure follow the financial completion date.
- The worked example in the sheet: deposit 28/09, execution 15/10, settlement 17/10. September keeps the cash deposit. Financial completion is 17/10, and the order belongs to October closure.
- Finance evidence for a normal Ossos order is recorded as `Ossos – #INV-YY-xxxx`.
- An incomplete order is not moved into a month because a deposit was collected.
- Final payroll and month lock remain Owner-controlled.

## Payroll rules present on the live sheet

Not approved for implementation in the first milestone.

- Final pay is blank until employee, salary payable, month lock = `Yes`, and incentive verified = `Yes` are all present.
- The live total is salary payable + additions − deductions + sales variable pay + backend bonus, then floored at zero.
- The live sheet converts blank additions, deductions, variable pay, and bonus to zero with `N()`.
- The live sheet marks owner approval as Yes solely because salary payable was entered.
- Status is evaluated in the order written in EQ-PAY-004.
- The acceptance tests add an owner-approval gate, 2-decimal rounding, a KPI multiplier, and different status text. Those tests are not the live formula.

## Explicit non-rules

- No gross-profit formula subtracts chocolate.
- No local formula decides LEAD ID MISMATCH, MISSING OSOSS INVOICE, revenue mismatch, or review priority.
- No local formula calculates sales commission, KPI reward, or month-end margin.
- `amount = subtotal − discount` is true for every current invoice and is not a stored formula.
- Actual delivery equaling customer delivery charge is true for every current invoice and is not a stored formula.
