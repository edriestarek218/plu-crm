# Formula catalog

Application registry, verified 2026-12-02 against the database and the two `LIVE.xlsx` files. Files named `LIVE(1).xlsx` are not in this folder.

Published in the formula engine, and used by the invoice page through `loadPublishedFormulas()`:

| ID | Status in the app | Tests |
|---|---|---|
| EQ-FIN-DUP-001 | Published version 1. Count is per department | Engine test and database test |
| EQ-FIN-GP-001 | Published version 1. Decimal subtraction, blank stays blank, no rounding | Engine test, database test, browser test for 5783.092 |
| EQ-FIN-STATUS-001 | Published version 1. Priority is duplicate, missing lead, incomplete costs, negative GP, ready | Engine test and database test |

A draft of one of these formulas does not replace `published_version_id` and does not change stored gross profit. An expression that fails its test, a syntax error, and a cycle are not published. Confirmed in `foundation.integration.test.ts`.

Every other equation below stays out of the published engine.

Status values in the source notes:

- **Parity passed** — recalculated from the stored inputs and compared with the stored results during the first audit. Not re-counted row by row on this pass. The anchor formulas were re-read.
- **Local, not the first page** — the formula is in the workbook and belongs to a later page.
- **Blocked, external** — the real formula, or a required input, is in the Google spreadsheet that is not in this folder.
- **Blocked, conflict** — two source rules disagree. Do not implement either until the conflict is resolved.

The three published formulas are not hardcoded in the invoice page. The page loads field labels from `fields` and results from `current_calculations`.

## First-page candidates

`__xludf.DUMMYFUNCTION` is the Excel export wrapper around a Google Sheets formula. The text inside it is the Google formula. Sibling cells that say `COMPUTED_VALUE` are cached spill results, not additional formulas. Excel also splits a long Google formula into 255-character string pieces joined by `&`. The formulas below are the reconstructed Google text. The reconstructed signoff date formula uses the sheet name `Import - Events Central`. The raw cell shows a broken fragment only because of that string split.

Blank means an empty cell. Numeric zero is a real zero. These formulas do not treat those as the same thing, and they do not call `ROUND`.

## First-page candidates

### EQ-FIN-DUP-001 — Duplicate count

- Workbook: Finance Operations — LIVE
- Sheets and cells: `Ossos Flowers Import — LIVE!K2`, `Ossos Events Import — LIVE!K2`
- Original formula, both sheets:

```text
=IF(A2:A3000="","",COUNTIF(A2:A3000,A2:A3000))
```

- Purpose: count how many rows in **this sheet** carry the same invoice number, including the current row.
- Inputs: Invoice Number.
- Output: Duplicate count (Auto). Blank when the invoice number is blank.
- Missing data: a blank invoice produces a blank count. The count of a present invoice is never blank.
- Parity: Flowers 426 cached rows matched, plus the formula anchor. Events 16 cached rows matched, plus the anchor. Two Flowers invoice numbers occur twice (`#INV-26-2292`, `#INV-26-2261`). Events has no duplicates. The two sheets do not share invoice numbers.
- Scope rule used by the formula: the count does not cross departments.

### EQ-FIN-GP-001 — Calculated gross profit

- Sheets and cells: Flowers `L2`, Events `L2`
- Original formula, both sheets:

```text
=IF(A2:A3000="","",IF((G2:G3000="")+(H2:H3000="")+(N2:N3000="")+(O2:O3000=""),"",G2:G3000-H2:H3000-N2:N3000-O2:O3000))
```

- Purpose: gross profit after material and packaging cost, actual delivery expense, and other direct expenses.
- Inputs: Invoice Number, amount (`G`), total cost (`H`), actual delivery expense (`N`), other direct expenses (`O`).
- Output: Calculated GP (Auto).
- Equation: if the invoice is blank, blank. If any of G, H, N, or O is blank, blank. Otherwise `G - H - N - O`.
- Not inputs: subtotal, discount, customer delivery charge, Ossos provisional net profit, customer id, lead id, chocolate lines.
- Missing data: blank stays blank. Zero is subtracted.
- Rounding: none in the source.
- Parity: every cached Flowers and Events result matches this expression. 41 Flowers rows differ from the exact decimal result only by binary floating-point residue (for example exact `5783.092` stored as `5783.092000000001`, and exact `966.849` stored as `966.8489999999999`). The formula is not wrong. The stored residue must not be copied as the business result.
- Current file fact, not a formula: on all 427 Flowers rows and all 17 Events rows, other direct expenses are numeric 0, and actual delivery expense equals the customer delivery charge. The formula still treats N and O as independent inputs.

### EQ-FIN-STATUS-001 — Exception / review status

- Sheets and cells: Flowers `M2`, Events `M2`
- Original formula, both sheets:

```text
=IF(A2:A3000="","",IF(K2:K3000>1,"DUPLICATE INVOICE",IF(B2:B3000="","MISSING LEAD ID",IF((G2:G3000="")+(H2:H3000="")+(N2:N3000="")+(O2:O3000=""),"INCOMPLETE DIRECT COSTS",IF(L2:L3000<0,"NEGATIVE GP — REVIEW","READY")))))
```

- Purpose: one review label, in this priority order.
- Inputs: Invoice Number, duplicate count, Lead ID, amount, material cost, actual delivery, other direct expenses, calculated GP.
- Output: Exception / Review (Auto).
- Priority:
  1. Invoice blank → blank
  2. Duplicate count greater than 1 → `DUPLICATE INVOICE`
  3. Lead ID blank → `MISSING LEAD ID`
  4. Any GP input blank → `INCOMPLETE DIRECT COSTS`
  5. GP less than 0 → `NEGATIVE GP — REVIEW`
  6. Otherwise → `READY`
- Parity: all cached status cells match. Flowers expected distribution: READY 390, MISSING LEAD ID 28, DUPLICATE INVOICE 4, NEGATIVE GP — REVIEW 5. Nine Flowers rows have a negative GP value; four of those are labeled by an earlier priority (duplicate or missing lead) rather than negative GP. Events: READY 17.
- No cached row is `INCOMPLETE DIRECT COSTS`, because the current file has a number in every GP input, including zeros.

## Chocolate, inspected and not combined

### EQ-FIN-CHOC-001 — Total chocolate line revenue

- Sheet and cell: `Ososs Chocolate Import — LIVE!G2`
- Original formula:

```text
=IF(A2:A4845="","",IF((D2:D4845="")+(E2:E4845=""),"",D2:D4845*E2:E4845))
```

- Purpose: line amount.
- Inputs: Invoice Number, Quantity, Net Sales EGP.
- Output: Total Chocolate Revenue EGP (Auto).
- Equation: blank invoice → blank. Blank quantity or blank net sales → blank. Otherwise quantity × net sales.
- Parity: 168 cached lines match. 4 lines differ only by binary float residue (`5 × 48.66` stored as `243.29999999999998`; `3 × 47.55` stored as `142.64999999999998`).
- This formula does not look at the product name and does not affect invoice GP.

### EQ-FIN-CHOC-002 — Boxes and trays revenue

- Sheet and cell: Chocolate `H2`
- Google formula inside `DUMMYFUNCTION`:

```text
=ARRAYFORMULA(IF(A2:A4845="","",IF((D2:D4845="")+(E2:E4845=""),"",IF(REGEXMATCH(LOWER(C2:C4845),"box|tray"),D2:D4845*E2:E4845,0))))
```

- Purpose: same product as EQ-FIN-CHOC-001 when the product name contains `box` or `tray`, case-insensitive; otherwise numeric 0.
- Inputs: Invoice Number, Product Name, Quantity, Net Sales EGP.
- Output: Boxes & Trays Revenue EGP (Auto).
- Missing data: blank invoice, quantity, or net sales → blank. A non-matching product with both numbers present → 0, not blank.
- Parity: 168 cached lines match the rule, including 142 non-matching lines stored as 0 and 27 matching lines stored as the product. One cell is the formula anchor.
- Do not add this column into EQ-FIN-GP-001. The invoice sheet has no chocolate term.

## Local formulas that are not the first page

### EQ-FIN-ACTION-001 — Action needed

- Sheet and cell: `Finance Signoff — LIVE!J2`
- Original formula:

```text
=IF(H2:H1000="","",IF(H2:H1000="MISSING OSOSS INVOICE","Check Ossos upload/import; if invoice exists, upload/reconcile it",IF(H2:H1000="MISSING OSOSS LEAD ID","Check Lead ID on the Ossos invoice/export",IF(H2:H1000="LEAD ID MISMATCH","Compare Sales Lead ID vs Ossos Lead ID and identify the incorrect source",IF(H2:H1000="SALES / OSOSS REVENUE MISMATCH","Confirm the correct invoice amount and correct the incorrect source","Review exception")))))
```

- Output: Action Needed.
- `DUPLICATE OSOSS INVOICE` is not a branch. Those rows receive the generic text `Review exception`.
- The exception label in column H is imported. This formula does not decide the exception.

### EQ-FIN-CYCLE-001 — Payroll cycle label

- Sheet and cell: `Finance Signoff — LIVE!N2`
- Original formula:

```text
=IF(M2:M1000="","",TEXT(EDATE(M2:M1000,IF(DAY(M2:M1000)>25,1,0)),"mmm-yyyy")&" Payroll")
```

- Purpose: label the closed-order payroll month from the order / reference date.
- Rule encoded here: if the day of that date is greater than 25, use the next month; otherwise use the date’s own month. Format `mmm-yyyy Payroll`.
- Missing date → blank label.
- Parity: all 50 cached labels match this rule. This is a label, not a payroll amount.
- The business meaning of the cutoff is written in this formula. START HERE also says financial completion date, not order date, controls GP and commission month. See the conflict in `FORMULA_AUDIT.md`.

### EQ-FIN-DATE-001 — Order / reference date

- Sheet and cell: `Finance Signoff — LIVE!M2`
- Google formula, reconstructed:

```text
=MAP(A2:A1000,B2:B1000,C2:C1000,LAMBDA(inv,lead,dept,
  IF(inv="","",
    IF(dept="Flowers",
      IFERROR(INDEX('Ossos Flowers Import — LIVE'!C$2:C$3000,
        MATCH(REGEXREPLACE(inv,"^#",""), ARRAYFORMULA(REGEXREPLACE('Ossos Flowers Import — LIVE'!A$2:A$3000,"^#","")), 0)),
        IFERROR(INDEX(IMPORTRANGE("<external>","'Import - Flowers Central'!C2:C5000"),
          MATCH(lead, IMPORTRANGE("<external>","'Import - Flowers Central'!B2:B5000"), 0)), "")),
      IFERROR(INDEX('Ossos Events Import — LIVE'!C$2:C$3000,
        MATCH(REGEXREPLACE(inv,"^#",""), ARRAYFORMULA(REGEXREPLACE('Ossos Events Import — LIVE'!A$2:A$3000,"^#","")), 0)),
        IFERROR(INDEX(IMPORTRANGE("<external>","'Import - Events Central'!C2:C5000"),
          MATCH(lead, IMPORTRANGE("<external>","'Import - Events Central'!B2:B5000"), 0)), ""))))))
```

- Local step: strip one leading `#` and find the order date on the matching department sheet.
- External fallback: if that invoice is missing, find a date by **lead id** on `Import - Flowers Central` or `Import - Events Central`. A lead with more than one order can return the wrong date.
- Status: blocked for implementation. The local invoice match can be rebuilt later. The lead-id fallback needs a business decision.

### EQ-FIN-ORDERS-001 — Orders stack

- Sheet and cell: `Ososs Orders Import — LIVE!A2`
- Google formula:

```text
=QUERY(VSTACK(
  CHOOSECOLS('Ossos Flowers Import — LIVE'!A2:O3000,1,2,4,5,6,7,8,9,10,11,12,13,14,15),
  CHOOSECOLS('Ossos Events Import — LIVE'!A2:O3000,1,2,4,5,6,7,8,9,10,11,12,13,14,15)),
  "select * where Col1 is not null", 0)
```

- Purpose: stack Flowers and Events, drop the order-date column (column 3), and remove blank invoice rows.
- The cached status column on this hidden sheet matches Flowers plus Events exactly: READY 407, MISSING LEAD ID 28, DUPLICATE INVOICE 4, NEGATIVE GP — REVIEW 5.
- Status: do not implement as a second imported table. It is a view.

### EQ-FIN-ORDERS-DATE-001 — Orders date lookup

- Sheet and cell: `Ososs Orders Import — LIVE!O2`

```text
=IF(A2:A3000="","",IFNA(VLOOKUP(A2:A3000,{'Ossos Flowers Import — LIVE'!A2:A3000,'Ossos Flowers Import — LIVE'!C2:C3000},2,FALSE),IFNA(VLOOKUP(A2:A3000,{'Ossos Events Import — LIVE'!A2:A3000,'Ossos Events Import — LIVE'!C2:C3000},2,FALSE),"")))
```

- Purpose: put the order date back after the stack removed it. Exact invoice match. Flowers is searched before Events. No match → blank.
- This lookup does not strip `#`. It is a different match rule from EQ-FIN-DATE-001.

### EQ-FIN-MISS-001 — Reconciliation status

- Sheet and cell: `Missing Invoice Control — LIVE!I5`

```text
=MAP(A5:A1513,G5:G1513,LAMBDA(inv,matches,IF(inv="","",IF(matches=0,"WAITING OSSOS UPLOAD / MATCH",IF(matches>1,"OSSOS / SALES MISMATCH — REVIEW","OSSOS MATCHED — AUTO APPROVED")))))
```

- Inputs: invoice, Ossos match count.
- Parity against the **cached** match count: 440 rows match. Match count itself is imported and was not recalculated.
- The formula never returns `OSSOS MATCHED — FINANCE REVIEW`.

### EQ-FIN-MISS-002 — Attention counters

- Cells: `B3`, `D3`, `F3`

```text
B3 = COUNTIF(I5:I1513,"WAITING OSSOS UPLOAD / MATCH")
   + COUNTIF(I5:I1513,"OSSOS MATCHED — FINANCE REVIEW")
   + COUNTIF(I5:I1513,"OSSOS / SALES MISMATCH — REVIEW")
D3 = COUNTIF(I5:I1513,"WAITING OSSOS UPLOAD / MATCH")
F3 = COUNTIF(I5:I1513,"OSSOS MATCHED — FINANCE REVIEW")
```

- Status: blocked, conflict. `F3` counts a status EQ-FIN-MISS-001 does not produce, so with the current status formula it is always zero. `B3` therefore omits `OSSOS MATCHED — AUTO APPROVED` and includes a status that does not exist.

### EQ-FIN-MISS-003 — Signoff value lookup

- Cell: `H5`
- Google formula: `VLOOKUP` the invoice, with one leading `#` removed, against signoff column A, and return signoff column D (Sales Value). No match → blank.
- The column header is `Finance Approved?`. The formula returns a number or blank, not an approval.
- Status: blocked, conflict. Do not present this column as an approval flag.

## Blocked external imports

These cells are `IMPORTRANGE` or `FILTER(IMPORTRANGE(...))`. No calculation formula was exported with them.

| ID | Cell | External range | Cached header / role |
|---|---|---|---|
| EQ-EXT-001 | Signoff `A2` | Finance Exceptions `A2:I1000`, non-blank invoice | Exception queue, 9 columns |
| EQ-EXT-002 | Missing `A5` | Finance Order GP Ledger `B2:B1000` | Invoice |
| EQ-EXT-003 | Missing `B5` | Ledger `A2:A1000` | Lead ID. Column order is reversed relative to the local header |
| EQ-EXT-004 | Missing `C5` | Ledger `C2:C1000` | Department |
| EQ-EXT-005 | Missing `D5` | Ledger `D2:D1000` | Salesperson |
| EQ-EXT-006 | Missing `E5` | Ledger `E2:E1000` | Sales value |
| EQ-EXT-007 | Missing `F5` | Manager Approval — LIVE `D2:D1000` | Legacy manager approval |
| EQ-EXT-008 | Missing `G5` | Ledger `M2:M1000` | Ossos match count |
| EQ-EXT-009 | Payroll Source `A1` | Payroll Transfer `A:Q` | Payroll import |
| EQ-EXT-010 | Month-End Source `A1` | Month-End Control `A:X` | Month-end import |

Cached signoff exceptions, 51 rows, all department Flowers: MISSING OSOSS INVOICE 33, LEAD ID MISMATCH 6, SALES / OSSOS REVENUE MISMATCH 6, MISSING OSOSS LEAD ID 4, DUPLICATE OSOSS INVOICE 2. Cached priority: HIGH 43, CHECK 8. The priority rule is not in this workbook. Columns K and L (notes and reviewed) contain no entries.

## Owner payroll patterns

These are real Excel formulas, copied down. They are catalogued now and are not part of the first page. Salary amounts are intentionally omitted.

### EQ-PAY-001 — Imported variable pay, bonus, lock, and incentive flag

- Cells: `Owner Payroll — LIVE` H, I, K, L from row 2 downward
- Pattern:

```text
=IF($C2="","",INDEX('Import — Payroll Source'!$H$2:$L$500,ROW()-1,COLUMN()-7))
```

- Blank employee → blank.
- Otherwise copy the import cell on the same relative row. This is a positional copy, not a key match.

### EQ-PAY-002 — Final payroll

- Cell pattern: column J

```text
=IF(OR($C2="",$E2=""),"",IF(OR($K2<>"Yes",$L2<>"Yes"),"",MAX(0,N($E2)+N($F2)-N($G2)+N($H2)+N($I2))))
```

- Blank employee or blank salary payable → blank final pay.
- Month lock not exactly `Yes`, or incentive verified not exactly `Yes` → blank final pay.
- Otherwise `MAX(0, salary payable + additions - deductions + sales variable pay + backend bonus)`.
- `N()` converts a blank addition, deduction, variable pay, or bonus to zero. That is what the workbook does. It is not approved as the application rule yet.
- There is no `ROUND`. A negative total becomes zero.
- Owner approval is not an input to this formula.

### EQ-PAY-003 — Owner approval flag

```text
=IF($C2="","",IF($E2<>"","Yes",""))
```

- Sets `Yes` when salary payable is non-blank. It does not record a separate owner decision.

### EQ-PAY-004 — Payroll status

```text
=IF($C2="","",IFS(
  $E2="","SALARY PAYABLE MISSING",
  $K2<>"Yes","MONTH NOT LOCKED",
  $L2<>"Yes","INCENTIVE NOT VERIFIED",
  $J2="","CALCULATION INCOMPLETE",
  $O2="","APPROVED - NOT TRANSFERRED",
  $P2="","TRANSFER REFERENCE MISSING",
  TRUE,"TRANSFER RECORDED"))
```

### EQ-PAY-005 — Month-end display spill

- Cell: `Owner Month-End — LIVE!A2`
- Projects Month, Department, Target, Verified Revenue, Achievement %, Commissionable GP, KPI Score, KPI Reward, Sales Commission, Total Variable Pay, Post-Incentive Net Profit, Post-Incentive Margin, Owner Approved, and `Month Locked? / Control Status`.
- The last column is source column W concatenated with ` / ` and source column X.
- No new arithmetic is introduced on this sheet. Achievement and commission amounts arrive already calculated from the external month-end sheet.

## Acceptance-test formulas

These sheets are tests. Several rules disagree with the live payroll sheet. See `FORMULA_AUDIT.md`.

### EQ-TEST-KPI-001 — Backend multiplier

`Acceptance Test — Backend Payro!D2`

```text
=IF(B2<70%,0,IF(B2<80%,0.5,IF(B2<90%,0.75,IF(B2<100%,0.9,IF(B2<110%,1,IF(B2<120%,1.1,1.2))))))
```

Bonus: `ROUND(C2*D2,2)`.

### EQ-TEST-PAY-001 — Test final payable

```text
=IF(OR(F2="",J2<>"Yes",K2<>"Yes",L2<>"Yes"),"",ROUND(F2+G2-H2+I2+E2,2))
```

Requires owner approval `L2="Yes"`, and rounds to 2 decimal places. The live payroll formula does neither.

### EQ-TEST-STATUS-001 — Test payroll status

Requires owner approval and can return `PENDING OWNER PAYROLL APPROVAL`. The live status formula has no such branch.

Pass check: `=IF(P2=Q2,"PASS","FAIL")`.

### EQ-TEST-CO-001 — Full-company variable pay

`Calculated Variable EGP = Input / Score × Base EGP`, with no rounding.

Status formulas differ by row:

- Sales and the standard management rows use manager gate, finance gate, month lock, incentive verified, then owner approval.
- Finance row 6 skips the manager gate and can return `FINANCE KPI EVIDENCE MISSING`.
- Production rows can return `REVIEW MISSING` and `EVIDENCE MISSING`.
- Media rows can return `TECHNICAL REVIEW MISSING`, `EVIDENCE MISSING`, and `MARKETING REVIEW MISSING`.

Pass check: expected variable equals calculated variable, and expected status equals calculated status.

Control row: pass count divided by 10.

These role-specific status strings are not implemented on the live payroll sheet.
