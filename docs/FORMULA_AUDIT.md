# Formula audit

Audit date: 2026-12-02. Source files were opened with formulas visible. Cached spill values were compared with an independent decimal recalculation. No formula was changed.

## How to read a Google export cell

| Cell content | Meaning |
|---|---|
| A normal Excel formula such as `=IF(...)` or `=COUNTIF(...)` | Excel formula. Recalculated in this audit |
| `=IFERROR(__xludf.DUMMYFUNCTION("ARRAYFORMULA(...)"), cached)` | Google Sheets formula, plus the last cached spill value in the fallback |
| `=IFERROR(__xludf.DUMMYFUNCTION("COMPUTED_VALUE"), cached)` | Cached spill only. Not a separate business formula |
| A typed number or date | Manual or pasted input |

About 17,949 Finance Operations cells and 3,165 payroll-import cells are `DUMMYFUNCTION` wrappers. The distinct Google formulas are the ones in `FORMULA_CATALOG.md`.

## Recalculation results

| Equation | Rows compared | Exact match | Float residue only | Business mismatch |
|---|---|---|---|---|
| EQ-FIN-DUP-001 Flowers | 426 cached + anchor | 426 | 0 | 0 |
| EQ-FIN-DUP-001 Events | 16 cached + anchor | 16 | 0 | 0 |
| EQ-FIN-GP-001 Flowers | 426 | 385 | 41 | 0 |
| EQ-FIN-GP-001 Events | 16 | 16 | 0 | 0 |
| EQ-FIN-STATUS-001 Flowers | 426 | 426 | 0 | 0 |
| EQ-FIN-STATUS-001 Events | 16 | 16 | 0 | 0 |
| EQ-FIN-CHOC-001 | 168 | 164 | 4 | 0 |
| EQ-FIN-CHOC-002 | 168 | 168 | 0 | 0 |
| EQ-FIN-CYCLE-001 | 50 cached labels | 50 | 0 | 0 |
| EQ-FIN-MISS-001 | 440, using the cached match count as the input | 440 | 0 | 0 |
| Orders stack status versus Flowers + Events status | 444 | 444 | 0 | 0 |

The formula anchor row stores the formula text, so it has no second cached number to compare. Its inputs were included when counting expected statuses.

Float residue examples, Flowers GP:

| Row | Exact decimal | Stored workbook value |
|---|---|---|
| 5 | 5783.092 | 5783.092000000001 |
| 6 | 966.849 | 966.8489999999999 |
| 15 | 497.003 | 497.00300000000016 |
| 31 | -399.229 | -399.22900000000004 |

Proposed handling: calculate with decimal arithmetic and persist the exact result. Do not persist the binary residue, and do not add a rounding step the sheet does not have.

## Problems found

### 1. Provisional profit is not calculated GP

Ossos provisional net profit is an imported column. On Flowers, it equals amount minus material cost on 312 rows and differs on 115 rows. Calculated GP also subtracts actual delivery and other direct expenses, so it differs from provisional profit on 212 Flowers rows. Events provisional profit equals amount minus material cost on all 17 rows.

Do not replace either column with the other.

### 2. Amount identity is observed, not encoded

On every current Flowers and Events row, `amount = subtotal - total_discount`. Customer delivery charge is not part of that identity. This relationship is not a formula in the workbook. It must not be added as a calculation unless the business approves it.

### 3. Delivery and other costs are populated in a way that hides the blank path

Every current invoice has numeric zero in other direct expenses, and actual delivery expense equal to the customer delivery charge. The GP formula is therefore never returning blank for incomplete costs in this file. The blank path is still part of the formula and has to be preserved. Equality of the two delivery columns is a fact about this extract, not a formula.

### 4. START HERE contradicts the Orders sheet

START HERE tells the operator to paste the Ossos orders export into `Ososs Orders Import — LIVE` columns A:I, and not to touch J:L.

The live cell `A2` on that sheet is a Google `QUERY` that stacks Flowers and Events. Pasting there would overwrite the formula. The sheet is hidden. The instruction sheet does not mention the Flowers or Events tabs, which are the tabs that actually hold the pasted invoices and the local formulas.

The first page follows the tabs that contain the data and the formulas. The paste instruction is recorded as a conflict, not implemented literally.

### 5. Signoff headers, comments, and validation belong to different layouts

Current headers are Invoice, Lead ID, Department, Sales Value, Ossos Revenue, Ossos Lead ID, Lead ID Check, Finance Exception, Review Priority, Action Needed, Finance Resolution / Notes, Finance Reviewed?, Order / Reference Date, Payroll Cycle.

Comments on the header row still describe a different signoff: review date, evidence reference, finance notes, reviewer, financial completion date, and a cycle derived from that completion date.

Data validation still expects a date in K2:K1000 and Yes/No in L2:L1000. The current K header is free-text notes. A date rule on a notes column will reject normal notes.

No resolution notes and no Reviewed values are stored.

### 6. Payroll-cycle formula uses the order date, while the instructions use financial completion

EQ-FIN-CYCLE-001 derives `mmm-yyyy Payroll` from column M, and column M is an order date lookup. START HERE says a deposit date does not close the order, and that financial completion date controls GP, commission, and the closed month. The day-greater-than-25 rule itself matches every cached label. Which date is allowed to enter that rule is unresolved.

### 7. Signoff date fallback matches a lead, not an invoice

If the invoice is absent from the local department sheet, EQ-FIN-DATE-001 looks up the lead id on an external central import and returns that row’s date. The external file is unavailable. Even after it is available, a lead with several orders can attach the wrong date. The `#` strip on the local match is also different from the Orders sheet `VLOOKUP`, which does not strip `#`.

### 8. Missing-invoice counters and headers disagree with their formulas

EQ-FIN-MISS-001 returns only three statuses. The counter in F3 looks for `OSSOS MATCHED — FINANCE REVIEW`, which the status formula does not write. Cached data contains 405 auto-approved, 33 waiting, and 2 mismatch rows, and zero finance-review statuses.

Column H is titled Finance Approved? and the formula returns the signoff sales value.

Column F is titled as a legacy manager approval that is not required, and it is an external import.

### 9. Duplicate exception has no specific action

EQ-FIN-ACTION-001 has branches for missing invoice, missing lead, lead mismatch, and revenue mismatch. `DUPLICATE OSOSS INVOICE` falls through to `Review exception`.

### 10. Priority is cached, not defined

The 51 cached exceptions split into HIGH and CHECK in a pattern that matches exception type, but no local formula assigns priority. Priority stays blocked.

### 11. Chocolate is a different grain

Chocolate is one row per product line. Quantity times net sales is the line total. Boxes and trays are a name filter, and non-matching lines are numeric 0. None of this is referenced by invoice GP. Combining them would invent a rule.

The chocolate autofilter is set only through row 102, while lines continue past that row. The application filter must cover the whole dataset.

### 12. Spelling and names

Sheet titles use Ososs for Orders and Chocolate, and Ossos for Flowers and Events. Exception text uses both OSOSS and OSSOS. Preserve the source labels in the field catalog. Do not silently rename them in imported data.

### 13. Payroll live formulas disagree with the payroll acceptance tests

| Topic | Live Owner Payroll | Acceptance Test — Backend Payro |
|---|---|---|
| Owner approval | Auto-set to Yes when salary payable is entered | A separate Yes/No input, and final pay is blank until it is Yes |
| Status when approval is missing | No such status | `PENDING OWNER PAYROLL APPROVAL` |
| Rounding | None | `ROUND(..., 2)` on bonus and final pay |
| Blank additions | `N()` converts blanks to zero | Blank additions are added directly; in the test rows they are numbers |
| Negative result | `MAX(0, ...)` | No floor |
| KPI multiplier | Not on the live sheet. Bonus is imported | Six-band multiplier from KPI score |

The full-company acceptance sheet adds still more status strings by role. Those strings are not on the live payroll sheet.

Payroll implementation stays blocked until the live sheet and the acceptance tests are reconciled. This audit does not choose a winner.

### 14. No protection on confidential sheets

Neither workbook protects sheets, ranges, or the workbook structure. Confidentiality in the application has to be enforced on the server. Copying the Excel file’s lack of protection is not acceptable.

### 15. Fixed ranges and positional payroll joins

Documented in `FORMULA_DEPENDENCIES.md`. The first page must not inherit a 3,000-row cap. Payroll must not inherit `ROW()-1` matching.

## What was not treated as a formula

- Cached exception labels, priorities, and Ossos revenue figures.
- Match counts on Missing Invoice Control.
- Payroll variable pay, lock flags, and incentive flags.
- Month-end achievement, commission, KPI reward, and margin.
- The observed equality `amount = subtotal - discount`.
- The observed equality of actual delivery and customer delivery charge.

## Proposed corrections

These are proposals for approval. They were not applied to the workbooks.

| ID | Proposal |
|---|---|
| C1 | Persist EQ-FIN-GP-001 and EQ-FIN-CHOC-001 with decimal arithmetic. Keep the formula text unchanged |
| C2 | Keep both duplicate invoice rows and show `DUPLICATE INVOICE`. Do not delete either row during import |
| C3 | Build the orders stack as a view. Do not ship a second paste grid |
| C4 | Leave chocolate off the invoice GP formula |
| C5 | Do not encode `amount = subtotal - discount` until it is approved as a rule |
| C6 | On the signoff page, later, replace stale comments and the date validation on the notes column only after the column’s real type is confirmed |
| C7 | Do not implement payroll until the live formula and the acceptance tests are reconciled |
