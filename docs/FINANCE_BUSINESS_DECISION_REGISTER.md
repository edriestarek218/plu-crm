# Finance business decision register

Date: 2026-12-03. Phase 07. This register separates verified source facts from rules that are implemented as application behavior and from rules that stay blocked. An implemented gate is not a client-approved business policy unless an earlier decision already approved it.

## Already approved and left in place

| ID | Status | What the application does |
| --- | --- | --- |
| D1 | Approved | Flowers and Events share `sales_invoices`. Duplicate count is inside one department. The same invoice number in two departments is a review list, not `DUPLICATE INVOICE`. |
| D2 | Approved | Both rows of a department duplicate are kept. |
| D3 | Approved | Re-import updates imported columns. A blank manual cost does not clear the stored manual cost. |
| D4 | Approved | Money is `numeric(18,4)`. The published engine does not round. |
| D5 | Approved | A blank cost stays null. Zero stays zero. |
| D8 | Approved | Invoice amount is imported. It is not subtotal minus discount. |
| D9 | Approved | Actual delivery expense is a manual finance input. It is not copied from the customer delivery charge. |

The published expressions `EQ-FIN-DUP-001`, `EQ-FIN-GP-001`, and `EQ-FIN-STATUS-001` were not rewritten. The isolated assertion remains `5783.0920`.

## Open source conflicts

These stay blocked. Phase 07 stores the related dates or imported evidence and does not publish a formula that would choose one side.

| ID | Conflict | Financial impact | Application behavior |
| --- | --- | --- | --- |
| D10 | Signoff payroll-cycle formula uses the order date and a day-of-month cutoff of 25. START HERE says the financial completion date controls the closed month, and that the completion date is not the review date. | A wrong date would put commission or payroll in the wrong month. | `period_assignment` stays `pending_approval`. No day-25 label is written. Payroll is not calculated. |
| D11 | Signoff can fall back to a lead id when the invoice is missing. One lead can have many orders. | The wrong order could receive a signoff date. | Lead id is stored. It is not an automatic match key. |
| D12 | Signoff headers for K and L disagree with the validation that expects a date and Yes/No. The cells are empty. | A note could be treated as an approval date. | Review notes, rejection reason, and reopen reason are separate fields. No Yes/No formula is published. |
| D13 | A duplicate invoice falls through to the action text “Review exception”. | The action text would hide the duplicate. | The published status stays `DUPLICATE INVOICE`. A duplicate exception row is also stored. |
| D14 | Review priority HIGH and CHECK exists only as cached values. | Severity would be invented. | Exception severity is the literal `review`. |
| D15 | Missing-invoice status writes `OSSOS MATCHED — AUTO APPROVED` when the imported match count is 1. Summary cells count `OSSOS MATCHED — FINANCE REVIEW`, which that formula never writes. Column H is titled Finance Approved? and looks up a signoff sales value. | A single match would be treated as financial approval. | Match count 1 sets reconciliation state `matched` only. It does not set `review_state` to `approved`. The imported match count is stored and is not the matcher. |
| D16 | Finance Order GP Ledger and Manager Approval — LIVE are imported from spreadsheet `1VSU3Iz28EFcIzaTPBRuSmIKFReWHaFoRn4Q_MSvPKw8`. That file is not in `data/`. | Expected invoices cannot be reconstructed from the live workbook formulas. | Expected invoices come only from an explicit import. |
| D17 | Payroll formulas disagree on `N()`, `MAX(0)`, owner approval, and rounding. | Payroll totals would be wrong. | Not implemented. |
| D18 | Payroll joins use `INDEX(..., ROW()-1, COLUMN()-7)`. | Rows could attach to the wrong person. | Not implemented. |
| D19 | Chocolate boxes and trays use an English `box\|tray` regex, and the live formula is mostly `__xludf.DUMMYFUNCTION`. | A product could be classified on an unrecovered formula. | `EQ-FIN-CHOC-001` and `EQ-FIN-CHOC-002` are not published. |
| D20 | Workbook labels are English. | Arabic labels in the CRM are display text, not a recovered translation. | RTL layout is supported. New dataset labels include Arabic display text and keep the English source label. |

## Implementation choices that still need a business owner

| ID | Choice in this build | Why it is not marked client-approved |
| --- | --- | --- |
| F-APP-1 | Explicit approval is blocked when the invoice number or lead id is blank, any gross-profit input is null, calculated gross profit is null, or the department duplicate count is greater than 1. Negative gross profit can be approved only with a note. | START HERE says to approve only when the record is financially complete. It does not define this exact gate. The gate is stricter than “a value is present”. |
| F-APP-2 | Changing amount, material and packaging cost, actual delivery expense, or other direct expenses after `approved` or `review_completed` inserts a `superseded` approval row and returns the invoice to `awaiting_finance_review`. The old snapshot is not rewritten. | The workbooks do not describe supersede versus in-place edit. |
| F-APP-3 | Exception rows are created only for duplicate invoice, missing lead id, incomplete costs, and negative gross profit. Lead mismatch, revenue mismatch, invalid reference, and unresolved reconciliation are not auto-created. | Those labels were not recovered as formulas. |
| F-APP-4 | Chocolate quantity and net sales are stored. They are not multiplied. They are not added to invoice revenue. | The recovered G formula multiplies quantity by net sales when both are present, which is evidence that net sales is a unit value in that sheet. START HERE says to paste A:F and not overwrite G:H. The multiplication is not published. |
| F-APP-5 | Reconciliation matches expected reference to invoice number inside the same department. It does not strip a leading `#`. It does not match on name, phone, or a similar amount. Amounts that are both present and unequal are `amount_mismatch`. No rounding tolerance is applied. | The source VLOOKUP strips `#`. That behavior was not adopted. |
| F-APP-6 | A chocolate line links to an invoice header only when department and invoice number both match. The chocolate import defaults the department to Chocolate, so a Flowers invoice with the same number is not a chocolate header. | The chocolate sheet is not split by Flowers and Events. Linking across departments would merge revenue. |
| F-APP-7 | Suppression is not implemented. Invoice rows are not deleted to leave a review queue. | No suppression rule was recovered. |
| F-APP-8 | An invoice does not move a lead to Won. | No approved workflow says that it should. |

## Not in Phase 07

Owner payroll, employee commission, unapproved incentives, month-end closing, external ERP connectors, WhatsApp, and external AI are not implemented. The dates needed by a later period close are stored: order date, invoice date, execution date, financial completion date, review timestamp, and approval timestamp. Period assignment remains pending.
