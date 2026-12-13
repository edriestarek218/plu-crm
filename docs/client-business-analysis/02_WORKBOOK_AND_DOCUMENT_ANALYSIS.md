# 02 — Workbook and Document Analysis

Every worksheet of all 43 workbooks (689 sheets, including hidden and very-hidden) and every paragraph/table of all 36 documents was opened and read from the file content: headers, data rows, formulas (including the `IFERROR(__xludf.DUMMYFUNCTION("…"), cached)` wrappers that Google Sheets writes when exporting IMPORTRANGE/QUERY/MAP/LAMBDA formulas), data validations, conditional formatting, comments, sheet state, freeze panes and protection. The IDs W01–W43 / D01–D36 follow `01_CLIENT_FILE_INVENTORY.md`.

Conventions in this file: **Manual** = typed by a person; **AUTO** = formula or import, must not be overwritten (every manual says so); **List(…)** = data-validation dropdown; `…` = Google Sheets formula family. Field names are quoted as they appear in the sheet header.

Sections: 1 Finance & Owner (W01–W02) · 2 Flowers central and Mohamed (W03–W04) · 3 Flowers private sellers (W05–W10) · 4 Events central and Aya (W15–W16) · 5 Events private sellers (W17–W25) · 6 Marketing (W28) · 7 Partner Control (W29) · 8 Manager Controls and Ahmed (W30–W31) · 9 Archive / sandbox / test / template workbooks (W11–W14, W26–W27, W32–W43) · 10 Documents (D01–D36) · 11 Cross-cutting findings (statuses, KPIs, acceptance scenarios, data-quality issues).

---

## 1. Finance & Owner (`01 Master — Owner & Finance`)

### W01 `P&L — Finance Operations — LIVE.xlsx` — 7 sheets — user: Amr (Finance / Accounting Head); readers: owner

| # | Sheet | State | Rows | Purpose and content |
| --- | --- | --- | ---: | --- |
| 1 | `START HERE — Finance` | hidden | 20 | Instructions for Amr: export the Ossos Orders report, paste columns A:I only into the Flowers/Events import sheets, never touch J:L (controlled formulas), enter M:N (`Actual delivery expense`, `Other direct expenses`) manually, invoice numbers as digits only. Defines Finance as the only party that enters costs/GP. |
| 2 | `Finance Signoff — LIVE` | visible | 52 | AUTO `FILTER(IMPORTRANGE(Manager Controls 'Finance Exceptions'))` → one row per exception invoice. Columns: `Invoice`, `Lead ID`, `Dept`, `Sales Value`, `Ossos Revenue`, `Ossos Lead ID`, `Lead ID Check`, `Finance Exception` (MISSING OSOSS INVOICE / MISSING OSOSS LEAD ID / LEAD ID MISMATCH / SALES / OSOSS REVENUE MISMATCH), `Review Priority` (HIGH on all 51 rows), `Action Needed` (AUTO text per exception type), K `Finance Resolution / Notes` (Manual; validation still expects a *date* — stale from an older layout, see `07` D12), L `Finance Reviewed?` List(Yes,No), `Order / Reference Date` (AUTO lookup by invoice, falls back to lead id), `Payroll Cycle` AUTO `EDATE(date, IF(DAY(date)>25,1,0))` → MMM-YYYY. CF highlights missing invoice (one colour) and mismatches (another). Only sheet where Amr records a decision per exception. |
| 3 | `Ososs Orders Import — LIVE` | hidden | 445 | AUTO `QUERY(VSTACK(Flowers import, Events import))` → one combined feed read by Manager Controls `Finance LIVE — Orders Feed` and by Partner Control. |
| 4 | `Ossos Flowers Import — LIVE` | visible | 428 | Manual paste A:I from Ossos: `Invoice Number`, `Lead ID`, `Order Date`, `subtotal`, `total_discount`, `delivery_cost (customer charge)`, `amount`, `total_cost (materials + packaging)`, `net_profit (Ossos provisional)`, `Customer ID`. AUTO K `Duplicate count` `COUNTIF(A:A,A)`, L `Calculated GP` = `amount − total_cost − Actual delivery expense − Other direct expenses` (blank until N:O entered), M `Exception` = `DUPLICATE INVOICE` / `MISSING LEAD ID` / `INCOMPLETE DIRECT COSTS` / `NEGATIVE GP — REVIEW` / `READY`. Manual N `Actual delivery expense`, O `Other direct expenses`. CF highlights non-READY. |
| 5 | `Ossos Events Import — LIVE` | visible | 18 | Same layout for Events (e.g. `#INV-26-2257`, 56,100 EGP). |
| 6 | `Ososs Chocolate Import — LIVE` | visible | 171 | Manual paste: `Invoice Number`, `Lead ID`, `Product Name`, `Quantity`, `Net Sales EGP`, `Salesperson`; AUTO G `Total Chocolate Revenue EGP` (SUMIF per invoice), H `Boxes & Trays Revenue` = SUMIF where `REGEXMATCH(lower(product),"box|tray")`. Feeds the Flowers chocolate KPI. |
| 7 | `Missing Invoice Control — LIVE` | visible | 693 | AUTO IMPORTRANGE of Manager Controls `Finance Order GP Ledger` (Lead ID, Invoice, Dept, Salesperson, Sales Value, `Manager Approval (Legacy — not required)`, Ossos match count, `Finance Approved?`) + I `Reconciliation Status`: `WAITING OSSOS UPLOAD` / `OSSOS MATCHED — AUTO APPROVED` / `OSSOS / SALES MISMATCH — REVIEW` / `DUPLICATE…`. Summary block r3: "Invoices requiring Finance attention 35 / Waiting Ossos upload 33 / Ossos matched 0" at export time. Column H header says "Finance Approved?" but the lookup returns the signoff sales value (data issue DQ-02). |

Manual inputs by Amr: Ossos paste (A:I), N:O direct expenses, `Finance Reviewed?` + resolution notes, chocolate paste. Everything else is AUTO. No salary data anywhere in this file.

### W02 `P&L — Owner Finance & Payroll — LIVE.xlsx` — 6 sheets — user: owner only ("OWNER PAYROLL ONLY")

| # | Sheet | State | Rows | Purpose and content |
| --- | --- | --- | ---: | --- |
| 1 | `Owner Payroll — LIVE` | visible | 326 | One row per employee per month (Sep-2026 onward, 25 employees × months). A `Month`, B `Department`, C `Employee`, D `Role` (AUTO from `Import — Payroll Source`; still shows "Flowers Sales Manager / Events Seller" for Malak — stale, DQ-05), **E `Final Salary Payable (Enter)` Manual**, F `Approved Additions` Manual, G `Approved Deductions` Manual, H `Sales Variable Pay (Auto)` and I `Backend Bonus (Auto)` from Manager Controls, J `Final Payroll` = `IF(AND(K="Yes",L="Yes"), MAX(0,E+F−G+H+I), "")`, K `Month Locked?` (AUTO from Closed Months), L `Incentive Verified?` (AUTO), M `Owner Approval` = `IF(E<>"","Yes","")`, N `Payroll Status` = `SALARY PAYABLE MISSING` → `MONTH NOT LOCKED` → `INCENTIVE NOT VERIFIED` → `CALCULATION INCOMPLETE` → `APPROVED - NOT TRANSFERRED` → `TRANSFER REFERENCE MISSING` → `TRANSFER RECORDED`, O `Transfer Date` Manual, P `Transfer Reference` Manual, Q `Notes`. |
| 2 | `Owner Month-End — LIVE` | visible | 27 | Per Month × Department: `Target`, `Verified Revenue` (e.g. Oct Flowers 537,162.50; Oct Events 313,700; Nov Flowers 597,934.35), `Achievement %`, `Commissionable GP`, `KPI Score`, `KPI Reward`, `Sales Commission`, `Total Variable Pay`, `Post-Incentive Net Profit` / `Margin` (blank), `Owner Approved?` (Manual), `Lock status`. Import of Manager Controls `Month-End Control`. |
| 3 | `Import — Payroll Source` | hidden | 326 | IMPORTRANGE Manager Controls `Payroll Transfer`. Header literally says "OWNER PAYROLL ONLY — no salary data stored here" for the salary columns, confirming that salary lives only in this workbook. |
| 4 | `Import — Month-End Source` | hidden | 27 | IMPORTRANGE Manager Controls `Month-End Control`. |
| 5 | `Acceptance Test — Backend Payroll` | hidden | 8 | 6 scenarios (salary missing, month not locked, incentive unverified, owner approval pending, ready, transfer recorded) — all `PASS`. Uses an explicit `Owner Approval` Yes/No input and `ROUND(…,2)`, which the live sheet does not (owner approval is derived from salary entry). |
| 6 | `Acceptance Test — Full Company` | hidden | 12 | 11 employees incl. "Malak — Flowers Sales Manager" (base 750) and Aya (base 600), computing backend bonus = base × multiplier; all PASS. Historical role labels. |

Owner manual inputs: E, F, G, O, P, Q and `Owner Approved?` on month-end. Nothing else.

---

## 2. Flowers central and Mohamed (`02 Flowers Sales Operations`)

### W03 `P&L — Flowers Sales Operations — LIVE.xlsx` — 22 sheets — writers: Malak + Marwa (per Launch Audit r13), reader: Mohamed; nobody types operational data here any more (all entry moved to private files on cutover)

| # | Sheet | State | Rows | Purpose and content |
| --- | --- | --- | ---: | --- |
| 1 | `Sales Lead Entry` | hidden | 0 | Legacy pre-cutover entry sheet, empty. Superseded by private `Lead Entry`. |
| 2 | `Lead Tracker` | visible | 502 | AUTO consolidation, 35 cols: from `Private Lead Feed` (Lead ID, Created Date, Entry Channel, Source Note, Campaign ID, Client, Phone, Lead Owner = seller, Next Follow-up Due, Invoice, Order Date, Lost Reason, Sales Assistance Evidence, Google Review Evidence, Notes, Chocolate/Premium/Toppers/Collab flags, Transaction Value, Order Type) + from `Import - Manager Controls` (`Net Revenue`, `Actual GP`, `Finance Verified?`, `Manager Verified?`, `Financially Completed?`, `Chocolate Revenue`, `Boxes & Trays Revenue`, `Google Review Link Sent?`) + from `Import - Marketing` (Verified Source, Campaign, Attribution Status). This is the department view of Flowers. |
| 3 | `Follow-up Log` | hidden | 106 | AUTO from `Private Follow-up Feed`; K `Follow-up Task Status`; rows note "Auto-created from Lead Entry". |
| 4 | `KPI Evidence` | hidden | 24 | Per `Month` × `Salesperson`: `Completed Orders (excl. Pure Website)`, `Attributable Net Revenue`, `Attributable GP`, `Orders ≥10K`, `High-Value Rate`, `Pure Website Orders`, `Sales-Assisted Website Orders`, `Won`, `Manager Verified Won`, `Finance Verified Completed`, `Chocolate Revenue`, `Premium Mix %`, `Chocolate Attach Rate`, `Toppers Attach Rate`, `Collab Attach Rate`, `Google Review Link Sent Rate`; S–W new compliance columns empty. Rows ≥8 use payroll-cycle windows (26th–25th). |
| 5 | `Follow-up KPI` | hidden | 24 | `Follow-ups Due`, `Completed On Time`, `Compliance %` per month × seller. |
| 6 | `Import - Marketing` | hidden | 0 | IMPORTRANGE from Marketing `Lead Registry` (blocked source B-04). |
| 7 | `CONNECT PRIVATE FILES` | hidden | 7 | Rows for Radwa, Mai, Abd El Rahman, Adham (`LIVE — individual Flowers seller`) and Malak (`Flowers overflow — no individual target or sales KPI`); instruction "Click each #REF! cell → Allow access". |
| 8 | `Private Lead Feed` | hidden | 502 | AUTO `VSTACK` of the five `IMPORT — <seller>` sheets, each tagged with `Source File`. |
| 9 | `Private Follow-up Feed` | hidden | 106 | Same for follow-ups. |
| 10 | `Order Accuracy Log` | hidden | 0 | Manual exception log (empty): `Order / Invoice`, `Salesperson`, `Error Type`, `Preventable?`, `Sales-Attributable?`, `Manager Verified?`, `Critical?`; `Final Counted Error` = all three Yes. |
| 11 | `Order Accuracy KPI` | hidden | 24 | Error-rate bands → score: 0 errors → 120, ≤0.5 % → 100, ≤1 % → 90, ≤1.5 % → 80, <2 % → 70, else 0; any critical verified error → 0; status `PENDING MANAGER` when log empty. |
| 12 | `Attendance & Handover KPI` | hidden | 24 | Attendance rate bands 0.90/0.93/0.95/0.97/0.99/1.00 → 70/80/90/100/110/120; handover bands 0.80/0.85/0.90/0.95/0.98/1.00 → same scores. Inputs come from Manager Controls `Flowers Attendance Feed` (currently 5 rows). |
| 13 | `Sales Follow-up` | hidden | 0 | Legacy, empty. |
| 14 | `Seller Feed` | visible | 502 | Flattened seller rows used by Marketing `Queue Import - Flowers`. |
| 15–19 | `IMPORT — Radwa` / `Mai` / `Abd El Rahman` / `Adham` / `Malak` | hidden | 195/158/167/11/0 | `IMPORTRANGE(<private file>, "Lead Entry!A:W")` + follow-up import. Column order normalised here (Abd/Adham private files have `Phone` at column S, Radwa/Mai at G). |
| 20 | `Finance & Approval Input` | hidden | 0 | Legacy manual finance sheet (pre-cutover), empty. Superseded by Manager Controls gate. |
| 21 | `Import - Manager Controls` | hidden | 378 | IMPORTRANGE Manager Controls `Flowers Live Output` (Lead ID, Invoice, Verified Net Revenue, Verified GP, Finance Verified?, Manager Verified?, Financially Completed?, Chocolate Revenue, Boxes & Trays, Google Review Link Sent?). Column K of the source currently `#REF!` (DQ-01). |
| 22 | `Flowers Follow-up Action Queue` | visible | 34 | AUTO list of leads with `OVERDUE` follow-up, action "Update private follow-up". |

### W04 `P&L — Mohamed — Monthly Operations Input.xlsx` — 7 sheets — user: Mohamed Amin (Operations Manager)

| # | Sheet | State | Rows | Purpose and content |
| --- | --- | --- | ---: | --- |
| 1 | `Monthly Operations Log` | visible | 1 | Exceptions-only log (header r7). `Exception Date`, `Area` List(Flowers Sales, Floristry / Production, Delivery, Inventory / Warehouse, Store Operations, Website / App Orders, Hotel, Partners / Collaborations, Purchasing / Supply, Other), `Employee / Owner` List(15 names), `Record Type` List(Positive, Negative, Neutral), `Category` List, `What happened / impact`, `Action taken`, `Evidence`, `Status` List(Open, Resolved, Recorded only), `System Ref` AUTO `OPS-yyyymm-###`. One row: Radwa, positive, 2026-11-01, Resolved. Imported by Manager Controls `Manager Input — Mohamed`. |
| 2 | `System KPI Map` | visible | 6 | Mohamed's manager matrix "Operations & Flowers Sales Control" weights 0.30/0.30/0.20/0.20 mapped to evidence sources. |
| 3 | `Daily Sales Task Assignment` | visible | 81 | Shift roster: `Calendar Day`, `Shift` List(Morning, Afternoon, Night, Long — Morning–Afternoon, Long — Afternoon–Night), `Workstation Seller`, `Gallery Seller`, `Break`, `Notes`, `Shift Key` AUTO. Drives the seller task system. |
| 4 | `Seller Task Exceptions` | visible | 1 | Mohamed's ruling on seller task outcomes: `Task Key`, `Seller`, `Task`, `Seller Status`, `Manager Result` List(N/A Approved, Not Done Confirmed, Done Confirmed, …), `Reason`. One row: Abd El Rahman 2026-11-28 "اذن تاخير ساعة" (one-hour late permission). |
| 5 | `Task Standards` | visible | 16 | 15 standard tasks by `Station` (Gallery / Workstation), `Measurement Type` (Transaction Accuracy / Quantity / Compliance), `KPI Mapping`, `Target — Mohamed` (1.0 / 100 / 200 / 50…), `Effective Date` 2026-11-03, `Scoring Rule`, `Control` = `SYSTEM STANDARD — target locked` or `MOHAMED TARGET REQUIRED`. Includes "identify repeat customers and offer monthly subscriptions", "upload gallery photos", "offer chocolate/toppers", "collect Google review", etc. |
| 6 | `Missing Follow-up — LIVE` | visible | 34 | IMPORTRANGE Manager Controls `Flowers Missing Follow-up — LIVE`: leads with status `OPEN — FOLLOW-UP DATE MISSING`. Mohamed's chase list. |
| 7 | `Seller Task Feed — LIVE` | hidden | 1,156 | AUTO `LET/SCAN/FILTER` expanding assignments × standards into one row per `Date|Shift|Seller|Task` with forward-filled dates. Read by every private `My Shift Tasks`. |

Mohamed's manual inputs: exceptions log, shift roster, task exceptions, targets in `Task Standards`. He does not touch lead data; he approves Flowers records via Manager Controls (`Manager Approval — LIVE` is now legacy; approval is implied by exceptions + monthly confirmation).

---

## 3. Flowers private seller files (`02 …/LIVE — Flowers Private Seller Files`)

### W05–W08 `P&L — Flowers — Radwa / Mai / Abd El Rahman / Adham.xlsx` — 7 sheets each — user: the named seller only (owner + seller writer; Launch Audit r10)

| # | Sheet | State | Purpose and content |
| --- | --- | --- | --- |
| 1 | `Lead Entry` | visible | The seller's only lead-entry interface. 23 columns: A `Lead ID` AUTO `="FL-RAD-"&TEXT(seq,"00000")` (prefix per seller: RAD/MAI/ABD/ADH), B `Created Date` (DD/MM/YYYY), C `Entry Channel` List(WhatsApp, Instagram, Facebook, Phone, Website, App, InstaShop, Walk-in, Referral, Other), D `Discovery / Source Note` (free text — what the customer said), E `Campaign ID`, F `Client Name`, G `Phone / WhatsApp` (Radwa/Mai; Abd/Adham carry phone in column S — column order differs, see §11), H `Next Follow-up Due`, I `Ossos Invoice No.` digits only (prompt "2050 displays as #INV-26-2050"), J `Order Date` (validation: duplicate client+date blocked), K `Lost Reason`, L `Sales Assistance Evidence`, M `Google Review Evidence`, N `Notes`, O `Chocolate Attached?` Yes/No, P `Premium Chocolate?`, Q `Toppers / Balloons Attached?`, R `Collaboration Gift Attached?`, S/T `Transaction / Order Value EGP`, `Order Type` List(Paid Sale, PR, Complimentary), U `Lead / Follow-up Status — AUTO` (`ORDER COMPLETED — INVOICE ENTERED` / `ORDER REPORTED — ADD INVOICE` / `OVERDUE FOLLOW-UP` / `OPEN` / `FOLLOW-UP` / `CLOSED — LOST`), V `Follow-up Entries — AUTO` (count), W `Effective Next Follow-up — AUTO`. 14 conditional-format rules colour the status. Row counts: Radwa 195, Mai 158, Abd El Rahman 167, Adham 11. |
| 2 | `Follow-up Log` | visible | A `Lead ID — FIXED`, B `Due — FIXED` (frozen historical pairs, migration note in Launch Audit r30), C `Completed`, D `Outcome` List(Won, Lost, Followed up, No answer, Call back, Not interested, Done order), E `Next Due`, F `Evidence`, G `Notes`; H–K AUTO client / phone / invoice / status. |
| 3 | `My Shift Tasks` | visible | Freeze A5; hidden col A `Task Key`. AUTO `QUERY(IMPORTRANGE(Mohamed 'Seller Task Feed — LIVE'),"… where Col4='<seller>'")` → `Date`, `Shift`, `Task`, `Target`, `Measurement`; seller fills I `Actual / Correct Qty`, J `Applicable Qty`, K `Compliance Result` List(Completed Correctly, Partial, Not Completed, N/A), M `Comment`; L `Task Score` AUTO (Quantity `MIN(1,actual/target)`, Accuracy `MIN(1,actual/applicable)`, Compliance 1/0.5/0), N `Seller Status (Auto)` PENDING / Done / Partial / Not Done / N/A. |
| 4 | `ID Registry` | hidden | `Prefix`, `Last Issued Sequence` (Radwa 194, Mai 159, Abd 142, Adham 12). Guarantees permanent IDs. |
| 5 | `Task Detail Feed` | hidden | AUTO key `Month|Seller|Task Key` + outcome → read by Manager Controls `Flowers Seller Task Detail — LIVE`. |
| 6 | `Follow-up Queue — AUTO` | visible | Read-only list of leads with due follow-ups (status, days overdue). |
| 7 | `My Target` | visible | "RADWA — NOVEMBER FLOWERS TARGET \| EGP 250,000" (Mai, Abd El Rahman 250,000; Adham 150,000), cycle 26 Oct–25 Nov 2026, table of achievement levels 80/90/100/110/120 % with revenue needed. Values are typed by management, read by seller. |

Differences between the four files (content diff): only the phone column position (G vs S), the seller constant inside formulas, ID prefix, target amount and data. No seller has a unique formula or permission that would be lost by a shared screen with per-user filtering.

### W09 `PRIVATE — Flowers — Malak.xlsx` — 10 sheets — user: Malak, "Flowers overflow — no individual target or sales KPI"

Mixed structure: the *pre-cutover* private layout (hidden `Lead Tracker` 37 cols, `Follow-up Log` with `Subscription Offered? / Subscription Interest / Subscription Next Action`, hidden `KPI Evidence`, `Follow-up KPI`, `Acceptance Test` F1 "Pure Website… Department only; no individual attribution", `Import - Marketing` `#REF!`, `Flowers Subscription Interest`) **plus** the live-style visible `Lead Entry` (19 cols, empty, prefix FL-MAL-, registry 0) and `Follow-up Entry`. Zero leads. Purpose confirmed by Flowers Central `CONNECT PRIVATE FILES` row and the 13 Oct Flowers manual ("Malak uses her Flowers file only for genuine overflow work and has no individual Flowers target/KPI"). TEST COPY W34 shows how an overflow order would still earn commission once verified (Malak Overflow Acceptance Test).

### W10 `Copy of P&L — Flowers — Mai Follow Up Test.xlsx` — 7 sheets — TEST

Older snapshot of W06 (126 leads vs 158; `ID Registry` 127 vs 159; `My Shift Tasks` 4 rows; outcome value "done order" lowercase). Same sheets and headers. No unique requirement.

---

## 4. Events central and Aya (`03 Events Sales Operations`)

### W15 `P&L — Events Sales Operations — NEW.xlsx` — 32 sheets — writers: Aya + Marwa; reader: Mohamed; central entry by Aya; sellers write only through their private files

| # | Sheet | State | Rows | Purpose and content |
| --- | --- | --- | ---: | --- |
| 1 | `Events Lead Entry` | visible | 164 | Central lead intake (leads that arrive at the company rather than to a seller). A `Lead ID` AUTO `="EV-CENT-"&TEXT(ROW()-1,"00000")` with comment "SYSTEM / PERMANENT KEY — never overwrite"; B `Created Date`; C `Entry Channel` List(WhatsApp, Instagram, Facebook, Phone, Website, Walk-in, Referral, Other); D `Discovery / Source Note`; E `Client Name`; F `Event Requirement`; G `Confirmed Event Date` (validation ≥ B, client+date unique, prompt "Confirmed date only"); H `External / Internal`; **I `Original Sales Owner — LOCKED` AUTO round-robin** `CHOOSE(MOD(seq-1,3)+1,"Aya","Ethar","Malak")` (List Aya, Malak, Ethar for overrides); J `Execution / Operational Owner`; K `Self-Generated?` Yes/No; L `Origin Evidence` (e.g. Meta Lead ID); M `Lead Status` List(New, Follow-up, Proposal / Quote, Won, Lost); N `Next Follow-up Due`; O `Ossos Invoice No.` digits; P `Lost Reason`; Q `Notes / External Event Location`; R `Transaction / Order Value EGP`; S `Campaign ID`; T `Phone / WhatsApp`; U `Sales Feedback / Client Update`; V `Feedback — Consolidated (AUTO)` VSTACK of the three sellers' Assigned Updates; W `Feedback Conflict — REVIEW (AUTO)`. 8 validations, 7 CF rules. |
| 2 | `Events Follow-up` | visible | 0 | Central follow-up form: `Lead ID`, `Follow-up Due`, `Completed`, `Sales Owner`, `Method` List(Call, WhatsApp, Email, Meeting, Other), `Outcome`, `Next Due`, `Evidence`, `Notes`; J–L AUTO client/phone/invoice; M `Follow-up Alert — AUTO` (`ORDER RECORDED` / `FOLLOW-UP COMPLETED` / overdue…). Unused since sellers follow up in private files. |
| 3 | `Lead Tracker` | hidden | 189 | Department consolidation (28 cols) of `Private Lead Feed` + `Import - Manager Controls`: adds `Net Revenue`, `Actual GP`, `Payment`, `Finance Verified`, `Manager Verified`, `Financially Completed`, marketing attribution X–AB; J `Legacy Qualification (Retired)`. |
| 4 | `KPI Evidence` | hidden | 24 | Per Month × Salesperson: `Completed Events`, `Attributable Net Revenue`, `Attributable GP`, `GP %`, `External Events`, `Self-Generated Completed`, `Fully Paid Completed`, `Manager Verified Won`, `Finance Verified Completed`. Rows 2–7 calendar months; from row 8 payroll-cycle windows `EOMONTH(A,-2)+26 … EOMONTH(A,-1)+25`. |
| 5 | `Follow-up KPI` | hidden | 24 | Due / completed on time / compliance; from row 5 de-duplicated on `lead|due` using `Follow-up Schedule — AUTO`. |
| 6 | `Operations KPI` | hidden | 24 | `Events Closed`, `Readiness OK`, `Handover OK`, `Closure on time + Google review`, `CRM / calendar incidents` (from `Event Closure` + `Operational Incident Log`), rates. |
| 7 | `Event Closure` | hidden | — | Feed (INDEX of `Private Event Closure Feed`): `Event / Order No.`, `Salesperson`, `Final Execution Date`, `100% Payment Confirmed?`, `Management Exception Ref`, `Pre-Event Readiness?`, `Handover?`, `Post-Event Closure Due`, `Closure Completed Date`, `Client Feedback Evidence`, `Google Review Link Sent Evidence`, `Operational Exception?`, `Notes`; N `Post-Event Closed On Time?` AUTO, `Client Feedback Received?`, `Google Review Link Sent?`, `Preventable Substantiated Complaint?`. |
| 8 | `Acceptance Test` | hidden | 4 | E1–E3 scenario rows (won external event, partially paid, lost). |
| 9 | `Import - Marketing` | visible | 0 | 11 cols from Marketing Lead Registry (blocked B-04). |
| 10 | `CONNECT PRIVATE FILES` | hidden | 4 | Aya / Malak / Ethar — "LIVE — central entry routes by Sales Owner". |
| 11 | `Private Lead Feed` | hidden | 189 | VSTACK of `Import - Aya/Malak/Ethar Private`; AD `Transaction / Order Value EGP (Sales — unverified)` with comment "not Finance-approved revenue". |
| 12 | `Events Extended KPI` | hidden | 28 | **Self-Generated Score** bands: ≥4 qualified self-generated opportunities & ≥2 fully paid → 120; ≥4 & ≥1 → 110; ≥3 & ≥1 → 100; ≥3 → 90; ≥2 → 70; else 0. **External Growth Score** (team external completed events): ≥6 → 120, 5 → 110, 4 → 100, 3 → 90, 2 → 80, 1 → 70. **Client Experience Score** = (Feedback coverage ≥80 % → 5, ≥70 → 4, ≥60 → 3, ≥50 → 2) + (Review-link send ≥1 → 3) + (0 complaints → 2), /10 × 100. Note "Objective evidence only; Google review KPI starts when the salesperson…". |
| 13 | `Event Handover & Closure` | visible | 0 | Entry form (16 cols incl. `Execution Owner`), P `Invoice Link Status — AUTO` (`LEAD ID NOT FOUND` / `DUPLICATE LEAD ID` / linked). |
| 14 | `Event Date Change Control` | visible | 1 | `Change ID` `DATECHG-####`, `Lead ID`, `Request Date`, `Sales Owner` (AUTO), `Current Event Date` (AUTO), `Requested New Date`, `Client Request Evidence`, `Existing Won Events on New Date` (AUTO COUNTIFS), `Availability Status` (`AVAILABLE` / `CONFLICT — DO NOT CONFIRM`), `Aya Approved?`, `Calendar Updated?`, `Final Confirmed Date`, `Change Status` (`BLOCKED — DATE CONFLICT` / `CONFIRMED` / `PENDING — NOT CONFIRMED`). Rule row: "Date change requires evidence + no conflict + Aya approval + calendar update". |
| 15 | `Operational Incident Log` | visible | 1 | `Incident ID` `INC-####`, `KPI Month`, `Lead / Event`, `Responsible Salesperson`, `Incident Type` List(Date / Calendar Control, Readiness / Handover, Execution Error, Client Communication, Payment / Financial Control, Other), `Severity` List(Minor, Major, Critical), `Preventable?`, `Substantiated?`, `Client Complaint?`, `Refund?`, `Operations KPI Cap` AUTO (Major → 70 %, Critical → 0 %), `Counts as KPI Exception?` AUTO (Preventable + Substantiated + Manager Verified), `Manager Verified?`, `Notes`. |
| 16 | `Import - Manager Controls` | hidden | 442 | 12 cols from Manager Controls `Verification Output`: `Invoice`, `Lead ID`, `Dept`, `Unique invoice?`, `Unique approval row?`, `Lead+dept match?`, `Manager approval complete?`, `Finance GP gate status`, `Approved GP`, `Finance approval complete?`, `Completion complete?`, `Final Control Status`. |
| 17–19 | `Import - Aya / Malak / Ethar Private` | hidden | 7 / 19 / 8 | IMPORTRANGE of each private `Lead Entry`. Malak's rows include "eng marwa" as Sales Owner and a note "malak operation only"; Ethar's include invoices `#INV-CASH-26005`, `#INV-26-2320`, `2536722` (format inconsistencies, DQ-06). |
| 20–22 | `Import - Aya / Malak / Ethar Follow-ups` | hidden | 0 / 0 / 56 | Private follow-up imports (Ethar has 56 "NO ANSWER, waiting on wp"-type rows). |
| 23–25 | `Import - Aya / Malak / Ethar Assigned Updates` | hidden | — | 12 cols: `Lead ID (assigned only)`, `Created Date Correction`, `Lead Status`, `Next Due`, `Ossos Invoice`, `Lost Reason`, `Notes`, `Transaction Value`, `Approx Event Date`, `Event Requirement`, `Execution Owner`, `Sales Feedback`. |
| 26 | `Effective Central Leads` | hidden | 164 | `MAP/LET/VSTACK` producing `Events Lead Entry` with every field overridden by the owning seller's latest `Assigned Updates` row. This is the authoritative state of centrally created leads. |
| 27 | `Aya Event Selector Feed` | hidden | 15 | Won events as "Date \| Location" strings (e.g. "15/10/2026 \| LOCATION NEEDED") for Aya's operations log dropdown. |
| 28 | `Follow-up Schedule — AUTO` | visible | 5 | Consolidated due list with `Status` (Overdue), `Entry Alert`, `Action Required` ("Follow up now"), L `Latest Sales Feedback`. |
| 29 | `Contact History — ALL` | hidden | — | `QUERY(VSTACK(IMPORTRANGE(private 'Contact History — ENTRY')))` for the three sellers. |
| 30–32 | `Private Event Closure Feed`, `Private Follow-up Feed`, `Seller Feed` | hidden/visible | — | Feeds for closure, follow-ups, and Marketing queue import. |

### W16 `P&L — Aya — Monthly Operations Input.xlsx` — 4 sheets — user: Aya (Events Manager)

| # | Sheet | State | Content |
| --- | --- | --- | --- |
| 1 | `Monthly Operations Log` | visible | Events exceptions; `Event — Date \| Location` List from `Event Selector LIVE`; `Employee / Owner`; `Record Type` Positive/Negative/Neutral; `Category` List(Accuracy / Specification, Readiness / Timing, Client Feedback, Cancellation / Change, Handover / Coordination, Payment / Financial Control, Closure / Documentation, Exceptional Performance, Other); `What happened`, `Action`, `Evidence`, `Status`, `System Ref`. 0 data rows. |
| 2 | `System KPI Map` | visible | Events Manager matrix weights 0.30/0.25/0.20/0.25 with evidence sources. |
| 3 | `Event Selector LIVE` | hidden | IMPORTRANGE Events Central `Aya Event Selector Feed`. |
| 4 | `Date Change Control` | visible | Aya's working copy of date changes with P `Aya Action Alert` (`ACTION REQUIRED — REVIEW DATE CHANGE` / `UPDATE CALENDAR` / `CONFIRM FINAL DATE` / `REJECTED` / `COMPLETE`). |

---

## 5. Events private seller files (`03 …/LIVE — Events Private Seller Files`)

### W17 Aya (11 sheets), W18 Ethar (11), W19 Malak (10)

| Sheet | State | Content (identical across the three unless noted) |
| --- | --- | --- |
| `My Leads` | visible | AUTO 24 cols = `VSTACK(private Lead Entry tagged "Private Entry", Assigned Leads tagged "Assigned Central")`; S `Update this lead` HYPERLINK to the right tab (Edit private lead / Update assigned lead); T `Record contact` link; U `Where to enter`; V `Phone` AUTO via IMPORTRANGE Events Central; W `Quick Follow-up Note` AUTO from `Quick Notes — by Lead ID`; X `Feedback — Consolidated`. Aya 57 rows (incl. 55 assigned). |
| `My Target` | visible (Malak hidden) | "AYA — NOVEMBER EVENTS TARGET \| EGP 240,000"; Malak EGP 240,000; Ethar EGP 170,000. Cycle 26 Oct–25 Nov; level table 80–120 % with revenue needed. (Sum 650,000 = Events department target in `Month-End Control`.) |
| `Assigned Lead Updates` | visible | Seller's write-back for central leads: A `Lead ID` List(from Assigned Leads), `Created Date Correction`, `Lead Status`, `Next Due`, E `Ossos Invoice` digits (prompt "2050 displays as #INV-26-2050"), `Lost Reason`, `Notes`, `Transaction Value`, `Approx Event Date`, `Event Requirement`, `Execution Owner`, `Sales Feedback`. |
| `Lead Entry` | visible | Private leads `EV-AYA-#####` / `EV-ETHAR-P-#####` / `EV-MALAK-P-#####`; same 23-column shape as central minus owner auto (Sales Owner List Aya, Malak, Ethar). Aya: EV-AYA-00005/6 Won, invoices 2050/2052, 33,500 / 31,000 EGP. Ethar's channel list adds "follow up old". |
| `Assigned Leads` | hidden | `QUERY(IMPORTRANGE(Events Central 'Effective Central Leads'),"select * where Col9='<seller>'")`; R `Latest Feedback`, S `Phone` AUTO. |
| `Follow-up Entry` | visible | A `Lead ID` List(from AUTO due list J–L), `Due`, `Completed`, D `Sales Owner` (constant via MAP), `Method`, `Outcome`, `Next Due`, `Evidence`, `Notes`. Ethar 56 rows, Aya 0, Malak 0. |
| `Follow-up Log` | hidden | Filtered log (Ethar's includes an "ADDITIONAL FOLLOW-UPS" filter block). |
| `ID Registry` | hidden | `Prefix`, `Last Issued Sequence` (Aya 7). |
| `Quick Notes — by Lead ID` | visible | Free-text quick notes keyed by Lead ID (Aya 20 rows, Arabic). |
| `Contact History — ENTRY` | hidden | Contact log; H `Sales Owner` constant. |
| Aya only: `Aya Note Recovery Audit` (18 rows: revision 468 vs 484 note text, "Changed — review", "Aya verification Pending") and `Lead Order — Recovery Snapshot` (46 rows) | visible | Artefacts of the 22 Nov 2026 data-loss repair (Column W notes). Historical. |
| Ethar only: `follow up old` | visible | 85 legacy 2024 clients: `Client Name`, `Phone`, `Event Type` List, `Event Date`, `Budget`, `Note` (Aya/Mohamed/Malak/Ethar), `FeedBack`. A re-activation list outside the Lead ID system. |

### W20–W25 backups / tests of the Events private files

W20 `BACKUP — Aya … before data integrity repair`, W21 `PRE-REPAIR BACKUP — Aya`, W24 `RECOVERY SNAPSHOT — Aya`: 9 sheets, headers and row counts identical to W17 minus the two recovery sheets. W22 `PRE-REPAIR — Ethar`: `My Leads` / `Lead Entry` / `ID Registry` carry the pre-repair headers; no `follow up old`. W23 `PRE-REPAIR — Malak`: identical to W19 except `ID Registry` header. W25 `TEST — Aya Events stable rows and Column W repair`: W17 layout + `KPI Dedup — TEST` (QUERY de-duplicating `lead|due` with `min(completed)`) + `V2 Row Stability — TEST` (46 rows proving row order stability). These document a real incident (notes lost when rows re-sorted) and the fix (stable keys, dedup) — a requirement for the CRM: notes must be keyed to the lead record, never to a row position.

---

## 6. Marketing — W28 `P&L — Marketing Operations.xlsx` — 23 sheets — writers: Salma + Marwa; team members read/update their deliverable rows

| # | Sheet | State | Content |
| --- | --- | --- | --- |
| 1 | `SALMA — Marketing Control` | visible | Salma's dashboard: `Attribution Pending` / `Exceptions` counts, `Go-Live` = "NOT READY", `Ready for Review` 17, `Blocked`, `Overdue`, `PR Follow-up Due`; KPI block; team rows (Shahd, Youssef, Mostafa Amin, Sama, Eyad) with open/ready/blocked counts; 2027 routine (daily/weekly/monthly); Attribution Triage counts; `System Acceptance Check` PASS/CHECK; "HOW TO VERIFY ATTRIBUTION" rules; FINAL RULE "NEVER GUESS". |
| 2 | `Marketing Business Dashboard` | visible | Owner view: `Finance-Verified Spend`, `Verified Paid Leads`, `CPL`, `Won`, `Revenue`, `GP`, `CAC`, `ROAS` — all showing "ATTRIBUTION NOT YET VERIFIED". |
| 3 | `START HERE — Roles` | visible | Roles: Salma (Marketing Manager, Ads), Shahd & Youssef (Content), Mostafa Amin (Photography / Media), Eyad (PR), Sama (Graphic), Amr verifies spend. `Team Status` rule Not Started / In Progress / Ready for Review / Blocked. "ONE WORKFLOW: Team updates → Salma reviews → Amr verifies spend → Monthly KPI review". |
| 4 | `Campaign & Source` | visible | Empty 13-column campaign master. |
| 5 | `Campaign Spend` | visible | `Month` AUTO, `Campaign ID`, `Campaign Name`, `Channel`, `Paid / Organic`, `Dept`, `Start`, `End`, `Budget`, `Actual Spend — AUTO` (SUMIFS from `Platform Import — Manual`), `Evidence`, `Finance Verified?` List(Yes, No, Pending). |
| 6 | `PR — Opportunities` | visible | `PR Activity ID`, `Type` List, `Owner`, `Status` List(New … Closed Won / Lost / Cancelled), `Next Follow-up`, `CRM Lead ID`, `Dept`, `Outcome`, `Evidence`, `Salma Review?`. |
| 7 | `TEAM — Marketing Deliverables` | visible | 33 rows: `Task ID` `T-####`, `Deliverable`, `Owner` List(To Assign — Salma, Salma, Mostafa Amin, Youssef, Shahd, Nour, Sama, Menna, Eyad), `Due`, `Team Status`, `Assigned By`, `Priority`, `Salma Approval`, `Evidence`. |
| 8 | `Marketing KPI Evidence` | visible | `Qualified Leads — AUTO CRM` (from Queue Imports), `Actual Spend`, `CPL`, `Deliverables Due`, `On-Time Approved`, `Execution Rate`. |
| 9 | `Lead Registry` | visible | Empty: `Lead ID`, `Dept`, `Lead Owner` List(Radwa, Mai, Abd El Rahman, Adham, Aya, Malak, Ethar), `Verified Acquisition Source` List(incl. Meta Ads, Google Ads, TikTok, Organic Social, Website SEO, ChatGPT, Referral, Returning Customer, Self-Generated, PR…), `Campaign`, `Evidence`, `Verified By`, `Verified On`. Target of the attribution workflow; is also an external IMPORTRANGE source for the central files (B-04). |
| 10 | `Acquisition Evidence — AUTO` | visible | 690 rows: `Evidence Type`, `Proposed Source`, `Confidence` LOW/MEDIUM/HIGH, `Review Status` (`UNATTRIBUTED — NO ACTION` / `CRM REPORTED — NO ACTION` / `AUTO VERIFIED — PAID` / `EVIDENCE CONFLICT`), `Registry Status`, `Final Verification Status`. |
| 11 | `Digital Evidence Import` | visible | Empty intake for per-lead platform evidence: `Source` List(WooCommerce / UTM, Meta Ads, Google Ads, TikTok, PR Record…), `Evidence Status` (Confirmed / Partial / Conflict / Insufficient). |
| 12 | `Attribution Implementation` | visible | 8 owner rows; `STATUS` "UTM CAPTURE CONFIRMED — EXPORT/JOIN UNTESTED", "AWAITING REAL PER-LEAD PLATFORM EVIDENCE". |
| 13 | `Attribution Acceptance Test` | visible | 5 scenarios; "CAC/ROAS NOT LIVE"; start date TBD. |
| 14 | `Attribution Triage — AUTO` | visible | 690 rows; rule `REGEXMATCH(note,"old customer")` → Returning Customer etc. |
| 15 | `Attribution Queue` | visible | 690 rows combined from both queue imports. |
| 16–17 | `Queue Import - Flowers` (502 rows, 30 cols) / `Queue Import - Events` | hidden | IMPORTRANGE of the central `Seller Feed`s. Marketing sees lead id, channel, source note, campaign id, client, owner — not finance values. |
| 18 | `Marketing Daily Input` | visible | "LEGACY / EXCEPTION USE ONLY". |
| 19 | `Platform Import — Manual` | visible | Routine spend intake per platform/day. |
| 20 | `2027 SALMA GUIDE` | visible | Narrative guide. |
| 21 | `2027 Marketing Budget` | visible | Scenarios Conservative 2,817,500 / **Base 3,281,250 (WORKING)** / Growth 3,780,000 (conditional). Allocation Meta 36 %, Google 22 %, TikTok 7 %, Content 12 %, PR 8 %, CRM/Retention 6 %, Testing 5 %, Attribution/Tools 4 %. |
| 22 | `2027 Monthly Plan` | visible | Monthly budget shares with Valentine / Mother's Day peaks. |
| 23 | `READ ME - Attribution` | visible | Workflow: "Sales responds → registers in private tracker → central Private Lead Feed → Marketing reviews attribution → Lead Registry". Rules: "Whoever registers the lead owns it"; "Entry channel ≠ acquisition source"; Marketing never edits Sales fields. |

---

## 7. Partner Control — W29 `P&L — Partner Control.xlsx` — 2 sheets — control owner: Malak; steps by Amr and Osama

| Sheet | Content |
| --- | --- |
| `Partner Control` | 26 cols: `Month` AUTO, `Partner`, `Lead ID — AUTO` (from Finance `Ososs Orders Import — LIVE` by invoice), **`Invoice — ENTER`** (Malak), `Order Date — AUTO`, `Partner Item / Gift`, `Order Coordination Complete? — Malak`, `Finance Handover? — Amr`, `Warehouse Handover? — Osama`, `Partner Reconciliation? — Malak/Amr`, `Exception?`, `Closure Due — AUTO` (month end), `Closed? — AUTO` (all steps Yes and no exception), `Evidence`, `Notes`, `Control Owner` = Malak, `Growth Opportunity ID` + R–Z pulled from the pipeline. Trigger: the seller marks `Collaboration Gift Attached? = Yes` in Flowers `Lead Entry` (manual rule: Sales never re-enters the order here). |
| `Growth Opportunity Pipeline` | `GO-00001…5` (Corporate Seasonal Bundles, Hotels / Hospitality Contracts, Pop-up / Flower Truck, Flower Subscriptions, …): `Stage` List(Research … Won / Lost / On Hold), `Probability`, `Expected Revenue / GP`, `Realized Revenue / GP` (SUMIF over Finance import), `Net Profit Contribution (Owner Input)`, `Partner Control Required?`. |

---

## 8. Manager Controls and Production

### W30 `P&L — Manager Controls.xlsx` — 85 sheets — writers: owner + Marwa (system maintainer); managers read their own confirmation sheets

Grouped by function (sheet numbers in parentheses):

**Control / sign-off layer.** (1) `Manager Lead Review` (empty review log). (2) `Monthly Sign-off` 27 rows Month × Dept: `Lead Records Reviewed?`, `Follow-ups Reviewed?`, `Operational Controls Reviewed?`, `Exceptions Documented?`, `Manager Sign-off`, `Finance Sign-off`, `Owner Sign-off`, status AUTO. (3) `Record Verification` hidden 690 rows: one row per lead/order with `Record Status` chain (`SELLER ENTRY` → `MANAGER VERIFIED` → `FINANCE VERIFIED` → `FINANCIALLY COMPLETED`), `Net Revenue`, `Actual GP`, flags. (4) `CONNECT CENTRAL FEEDS`. (5–6) `Import - Flowers Central` (502×38) / `Import - Events Central` (189×30). (7) `Month-End Control`: Month × Dept `Approved Target` (Flowers 750,000 / Events 650,000 for Nov), `Actual Financially Completed Revenue`, `Achievement %`, sign-off flags, `Commissionable GP`, `KPI Score`, `KPI Reward`, `Sales Commission`, `Total Variable Pay`, `Post-Incentive Net Profit`, profitability safeguard bands (8 % / 7 % margins), `Owner Approved?`, `Lock`. (8) `Launch Audit` 34 findings (data flow PASS; Malak Drive permission revoke PENDING; month lock CONTROL PARTIAL; manuals UPDATE REQUIRED; November KPI coverage BLOCKED — SOURCE EVIDENCE; roster VERIFY ACTIVE ROSTER (Shahd/Youssef, Menna); finance gate RESOLVED — NO SECOND APPROVAL). (19) `Correction Log` (closed-period change requests). (20) `Closed Months`: `Department Approver Sign-off (Flowers: Mohamed; Events: Aya)`, `Finance Verification`, `Owner Approval`, `Automatic Lock Status`, `Lock Date`. (50) `Payroll Cycle Control`: Oct-2026 = 1–25 Oct CLOSED; Nov-2026 = 26 Oct–25 Nov CURRENT; thereafter 26th→25th; Finance review by 28th, owner by 30/31, transfer 1st; "Accounting remains calendar month"; note "Adham included from joining date 26-Oct-2026".

**Sales payout engine.** (9) `Employee Payout Summary` 105 rows Month × Employee: `Approved Individual Target`, `Financially Completed Revenue (Auto)`, `Achievement %`, `Commissionable GP (Auto)`, `Commission Rate`, `Sales Commission`, `KPI Score`, `KPI Reward`, `Total Variable Pay`, `Payout Status`. (10) `Payout Rules`: Flowers commission as % of commissionable GP: <80 % → 0; 80–90 → 0.50 %; 90–100 → 0.65 %; 100–110 → 0.80 %; 110–120 → 1.00 %; ≥120 → 1.25 %. Events: 0 / 0.75 / 1.00 / 1.25 / 1.50 / 1.75 %. KPI reward bands by KPI score; ramp rules. (21) `Seller Ramp Control`: Adham ramp months 1–3 targets. (85) `Commission Reconciliation — AUTO`: gate revenue vs payout revenue per cycle. (11) `KPI Score Control`: per employee `Revenue Score`, `High-Value / AOV Score`, `Product / GP Score`, `After-Sales Score`, `CRM Score`, `Accuracy`, `Attendance`, weighted total. (12–18) KPI feeds: `Flowers KPI Evidence Feed`, `Events KPI Evidence Feed`, `Flowers Accuracy Feed`, `Flowers KPI Calculation` (weights revenue / high-value / chocolate / after-sales / CRM-follow-up / accuracy / attendance), `Events KPI Calculation` (revenue / GP / AOV / self-generated / external growth / follow-up / operations / client experience), `Events Extended KPI Feed`, `Flowers Attendance Feed`.

**Finance gate.** (26) `Finance Order GP Ledger` 690 rows: `Transaction Value (Sales)`, `Verified Net Revenue (Finance)`, `Direct Costs`, `Actual GP`, `Ossos match count`, exception chain. (30/44) `Ososs Orders Import` / `Finance LIVE — Orders Feed` (IMPORTRANGE Finance W01). (31) `Finance Exceptions` 52 rows with `Review Priority`. (32) `Ososs Import Instructions`. (33) `Verified GP Gate` 442 rows: `Ososs cost status`, `Lead ID Match`, `Finance approval` ("Amr reviewed upload already constitutes approval"), `Approved GP`. (35) `Manager Approval — LIVE` 15 rows (legacy manual approvals + `Google Review Valid?`). (36) `Verification Output` 442: the 12 control columns imported by both central files. (38–41) `Stable Finance Signoff`, `Stable Finance GP`, `Flowers Finance KPI Bridge` (financial completion month), `Flowers Live Output` (col K `#REF!`, DQ-01). (42–46) chocolate import/summary and Finance feeds. (49) `Manager Approval Queue — AUTO`. (80–82) `Flowers Finance Date Reconciliation`, `Flowers Invoice Evidence Match` (378 rows matching Finance invoice ↔ seller lead/invoice/date), `Flowers Invoice Match QA`.

**Backend (non-sales) KPI engine.** (23) `Backend KPI — LIVE` 261 rows: Month × Employee × Role → `Overall KPI Score %`, `100% KPI Base EGP` (1,500 managers / 750 / 500 / 300 by tier), `Multiplier` (bands <70 % → 0, <80 → 0.5, <90 → 0.75, <100 → 0.9, <110 → 1.0, <120 → 1.1, ≥120 → 1.2), `Backend Bonus`. (24/47) `Backend KPI Matrix — LIVE` / `Thresholds — LIVE` 64 KPI rows for 13 role matrices (Operations Manager, Events Manager, Finance, Marketing, Production Manager, Senior/Assistant Florist, Helper, Technical Media Lead, Content Creator, Graphic Designer, PR, Warehouse, Collaboration & Gifts Partner Coordination) with weight, direction, 70/80/90/100/110/120 % segments and evidence source. (34) `Backend KPI Review — LIVE` 1,040 rows: reviewer enters `Actual / Source Metric`, `Evidence Summary`, `Reviewer Verified?`, `Owner Approved?` per KPI per employee per month. (48) `Acceptance Test — Managers`. (63) `KPI Completeness Control — LIVE` 881 rows (which KPI rows lack evidence). (64) `Employee Ownership Control — LIVE` 25 employees → department, role, reviewer, KPI source (full roster in `04_ROLE_AND_PERMISSION_MATRIX.md`). (65) `November Close Readiness — LIVE`: per employee `Sales Payout Status`, `Backend KPI Status`, `Incomplete KPI Measures`, `Release Status`.

**Manager inputs (single-home logs).** (51–56) `Manager Input — Mohamed / Aya / Ahmed / Osama / Salma / Amr` = IMPORTRANGE of each manager's own log workbook (Mohamed W04, Aya W16, Ahmed W31 present; **Osama, Salma, Amr logs not exported — B-04**). (57–62) `Manager Confirmation — <manager>`: `Month`, `Exception review complete?`, `Confirmation date`, `Notes`, `Status (Auto)`. (66) `Manager Exception Control — LIVE` consolidates.

**Floristry feeds (from Ahmed W31).** (67) `Floristry Assignment Feed`, (68) `Floristry KPI Calculation` (per florist: lead jobs, participated jobs, accuracy/readiness/rework faults, cleanliness), (69) `Floristry Shift Check Feed`, (70) `Floristry Supply Waste Feed` (`Flower Supply / Purchases EGP`, `Actual Flower Waste EGP`, `Waste Ratio`, `Finance Verified?`).

**Flowers seller task system (added late Nov).** (71) `Flowers Seller Task Control — LIVE` (Month × Seller counts: Radwa 66, Mai 57, Abd El Rahman 66 tasks), (72) `Flowers Seller Task Detail — LIVE` 772 rows, (73) `Flowers Task KPI Evidence — LIVE`, (74) `Flowers Missing Follow-up — LIVE` 34 rows, (75) `Flowers Seller Task Exceptions`, (77) `Flowers Tasks — Automation Audit` (which tasks can be auto-evidenced from data vs need manual evidence), (78) `Connectivity Check`, (79) `Flowers Daily Evidence Register` 772 rows, (83) `Flowers Task Target Proposal` (16 proposed targets, "Owner / approval" column), (84) `Flowers Multi-Offer Evidence Design` (how chocolate/toppers/collab offers are evidenced and scored).

**Tests kept inside the live file.** (22) `ARCHIVE TEST - Backend KPI Test`, (27–29) `ARCHIVE TEST - Invoice Approval / Keyed Finance In / Invoice Key Reco`, (37) `ARCHIVE TEST - Payroll Release`, (76) `TEST — Adham Invoice 2404`: shadow test of FL-ADH-00003 / `#INV-26-2404` / 3,920 EGP, 50 % GP, cycle 26 Oct–25 Nov → PASS; "Finance verification (real): NOT YET DUE — Amr batch around 27 Nov"; "no production writes".

**Payroll bridge.** (25) `Payroll Transfer` 326 rows Month × Employee: `Sales Variable Pay`, `Backend Bonus`, `Incentive Verified?`, `Month Locked?`; salary columns deliberately absent ("OWNER PAYROLL ONLY").

### W31 `P&L — Ahmed Halaby — سجل التشغيل الشهري.xlsx` — 5 sheets — user: Ahmed Halaby (Production Manager), Arabic UI

| Sheet (Arabic → English) | State | Content |
| --- | --- | --- |
| `سجل التشغيل الشهري` (Monthly operations log) | visible | Header r4. Columns: التاريخ (date), رقم الطلب / الإيفنت (order / event ref — List from `Reference Lists`), نوع الشغل (work type), الاسم / المسؤول (person), نوع التسجيل List(إيجابي / سلبي / محايد), البند (category e.g. النظافة cleanliness), ما حدث / التأثير, الإجراء, الدليل, الحالة. Cycle table M–S: شهر الرواتب, status بانتظار التأكيد, cycle 26→25. One row: Mostafa Ali, سلبي, النظافة, invoice 2425. |
| `توزيع الشغل اليومي` (Daily work distribution) | visible | `Date`, `Order / Event / Hotel Ref` List, `Work type` List(طلبات الورد flowers orders / إيفنت event / فندق hotel), `Lead florist`, `Participants 1–7` List(Ahmed Halaby, Mostafa Ali, Hesham, Mahmoud Gamal, Moh Askary, Maged, Asaad, Othman), `Status` List(موزع / جاري / مكتمل / ملغي); M–O client / detail / date AUTO VLOOKUP. |
| `فحص الوردية اليومي` (Daily shift check) | visible | `Shift` 1/2, `Shift leader`, names, `Clean?`, `Waste removed?`, `Materials stored?`, `Exception?` type List, `Responsible`, N completeness AUTO. |
| `System KPI Map` | hidden | Arabic: مدير الإنتاج weights 0.25/0.30/0.25/0.20; Senior/Assistant Florists/Helpers 1.0 "لا يوجد شيت منفصل مطلوب" (no separate sheet required). |
| `Reference Lists` | hidden | IMPORTRANGE Manager Controls `Import - Flowers/Events Central` invoices + clients for the dropdowns. |

---

## 9. Archive, sandbox, test and template workbooks

All were opened sheet by sheet and diffed against their live counterpart (sheet names, states, headers, row counts, formula families). Only content that does **not** exist in the live files is listed; everything else is identical or older.

| ID | Workbook | Sheets | Unique content vs live | Classification |
| --- | --- | ---: | --- | --- |
| W11 | ARCHIVE — Flowers Pre Cutover | 12 | Pre-cutover design: `Sales Lead Entry` was the manual central entry; `Follow-up Log` had `Subscription Offered? / Interest / Next Action`; `Finance & Approval Input` was manual finance entry; `Acceptance Test` F1–F3 (Pure website order → department only, no individual attribution). Older `Order Accuracy KPI` / `Attendance & Handover KPI` headers. Lacks the 11 private-import / feed sheets. | Historical reference for the Oct 2026 operating model |
| W12 | DO NOT USE — Duplicate Flowers | 12 | Same as W11 with `Import - Marketing` = `#REF!` | Duplicate — no requirement |
| W13 | Order Value Audit TEST COPY | 12 | W11 layout with test order values | Test fixture |
| W14 | TEST ONLY — Flowers Central — Malak Dummy Order | 12 | W11 layout + dummy Malak order | Test fixture |
| W26 | ARCHIVE — Events Pre Cutover | 13 | Older headers: `Qualification Status`, `Public Review Evidence`, `Qualified Self-Generated Opportunities`; no central round-robin, no assigned-updates mechanism, no date-change or incident control | Historical |
| W27 | SANDBOX — Events Central — Commission KPI Scenario Testing (4 Nov) | 30 | 17 synthetic leads; all IMPORTRANGE broken; lacks `Follow-up Schedule — AUTO` and `Contact History — ALL` | Sandbox |
| W32 | ARCHIVE — Manager Controls Pre Cutover | 24 | `Payroll Transfer` still carried `Base Salary` columns (salary later moved to owner file); `Closed Months` had a manual `Lock Decision`; `Backend KPI Test` sheet | Historical; shows the decision to remove salary from manager-visible files |
| W33 | SANDBOX — Manager Controls (4 Nov) | 86 | `SANDBOX — Scenario Register`: 7 scenarios — Duplicate invoice, Unverified GP, Refund/cancellation, Wrong seller attribution, Payroll cutoff 25th vs 26th, KPI evidence missing, KPI N/A — all `NOT RUN`, "Production Safe: Yes" | Sandbox; scenario list reused as acceptance cases in `06` |
| W34 | TEST COPY — Manager Controls — Malak overflow commission | 25 | `Malak Overflow Acceptance Test`: 5 scenarios — pending Mohamed / pending Finance / pending Owner → 0; verified & approved → commission at 80 % band; negative GP → 0 | Test; confirms overflow orders are commissionable only when fully verified |
| W35 | TEST ONLY — Manager Controls — Nov 2026 Commission KPI Tasks | 77 | `TEST — Task and Payout Acceptance` (Adham FL-ADH-00003 simulated; payout gate `BLOCKED — PASS`); lacks the 9 newest Flowers task sheets (77–85) | Test |
| W36–W38 | ARCHIVE — PRIVATE Events Aya / Ethar / Malak Pre Cutover | 8 | Pre-cutover private layout incl. `Event Closure` and `Operations KPI` per seller | Historical |
| W39–W41 | ARCHIVE — PRIVATE Flowers Abd El Rahman / Mai / Radwa Pre Cutover | 7 | `Lead Tracker` (37 cols incl. `Subscription Offered?`), `Follow-up Log` with subscription columns, `KPI Evidence`, `Follow-up KPI`, `Acceptance Test`, `Import - Marketing`, `Flowers Subscription Interest` | Historical; subscription columns dropped at cutover (Q-14) |
| W42 | PRIVATE TEMPLATE — Flowers Seller 4 | 6 | Blank pre-cutover template ("Seller 4" placeholder = unfilled hire, Launch Audit r12) | Template |
| W43 | TEST ONLY — Malak Flowers — Dummy Order | 7 | W39 layout + dummy data, `Import - Marketing` `#REF!` | Test |
| W10, W20–W25 | Mai copy; Aya/Ethar/Malak backups; Aya TEST | — | See §3 and §5 | Backups / tests |

---

## 10. Documents

### D01 `JDs, KPIs & Commissions Sales & Operation Teams.docx` (root, modified 2026-12-03, author Mohammad Yusuf)

Self-described "Management Discussion Draft — not an approved HR policy" (§9: "All KPI weights, commission tiers and financial examples are proposals"). Content:

- **Sales Team** = Malak (Sales Team Leader), Ethar, Radwa, Mai, "selling across the portfolio" (flowers + events). **Operations Team** = Mohamed (Flowers technical lead), Aya (Events technical lead), Abdelrahman (member, no approval authority).
- **Sales Executive KPIs**: individual target 35 %, sales quality/profitability 15 %, new qualified opportunities 10 %, conversion 10 %, follow-up compliance 10 %, CRM accuracy 5 %, cross-sell 5 %, handover quality 5 %, customer satisfaction 5 %. **Team Leader KPIs**: team target 30 %, personal 15 %, quality 15 %, lead mgmt 10 %, team conversion 10 %, CRM 5 %, coaching 5 %, handover 5 %, satisfaction 5 %. **Operations shared KPIs**: on-time 20 %, quality 20 %, waste 15 %, planning 10 %, material cost 10 %, productivity 10 %, …
- **Commission proposal**: tiers of a *target commission amount* by achievement — <85 % → 0; 85–90 → 50 %; 90–95 → 65 %; 95–100 → 80 %; 100–110 → 100 %; 110–120 → 125 %; ≥120 → 150 %. Team leader 50 % personal / 50 % team. Illustrative targets Malak 200k, Ethar 180k, Radwa 160k, Mai 160k (total 700k).
- 7-stage order-to-closure workflow (lead → qualification → proposal → confirmation → production → delivery/execution → closure) with approval points (§8).

**Conflicts with the live workbooks** (all logged in `07`): live commission is a % of *verified GP* with bands starting at 80 % (not 85 %, not % of a fixed amount); Malak is an Events seller + Partner Control owner, not Sales Team Leader; Mohamed is Operations Manager with Flowers approval; Aya is Events Manager *and* seller; Abd El Rahman is a Flowers seller with his own target (250k); Adham exists in workbooks but not in the draft; the draft's targets (700k total) differ from live individual targets (Flowers 250k/250k/250k/150k, Events 240k/240k/170k).

### D20–D27 — 13 Oct 2026 manuals (newest available rule set)

| Doc | Manual | Key rules extracted (English text; Arabic is a translation) |
| --- | --- | --- |
| D20 | 01 Common System Overview | Flow: Sales entry → manager review → Finance verification → KPI/commission → month-end → owner payroll. Backend KPI: result + evidence → reviewer → owner approval. "Payroll is owner-only." 100 % = full job standard; 110/120 % only for documented exceptional results with owner approval. Never edit Auto fields. 3-month calibration period. LIVE UPDATE block: LIVE files only; DD/MM/YYYY; MMM-YYYY; Lead ID + Invoice/Order No. are the main links. |
| D21 | 02 Flowers Sales | Sellers "Radwa, Mai, Abd El Rahman and **Dina**" use private files; Malak overflow only, no Flowers KPI/target. Register every genuine lead promptly; Follow-up Log for every repeat follow-up, never overwrite history; enter invoice/order number + order date when issued; Sales never enters GP/commission/payroll. Mohamed approves Flowers operational records; Finance verifies completion; Marketing verifies attribution separately. Collaboration gift: seller marks `Collaboration Gift Attached? = Yes` only; Malak owns Partner Control; Sales must not re-enter the order there. Data-entry tables for `Lead Entry` and `Follow-up Log` (column-by-column). |
| D22 | 03 Events Sales | Aya, Malak, Ethar each have a private file; central workbook consolidates and assigns. Private-created vs central-created lead handling; Assigned Leads view; "One Lead ID must represent one master lead record"; initial Next Follow-up Due carried into the follow-up workflow. Aya reviews Events before Finance, is not Finance approver. Aya/Malak personal sales reward separate from management reward. Data-entry tables for `Events Lead Entry`, `Events Follow-up`, `Event Handover & Closure`. |
| D23 | 04 Management | KPI tables (weights/targets/evidence) for Operations Manager, Events Manager, Flowers Sales Manager, Finance Head, Marketing Manager, Production Manager. "Malak's Flowers Manager KPI is separate…; Flowers overflow has no individual Flowers KPI/target." Malak = Partner Control business owner. "Mohamed is the sole Flowers operational approver. Aya is the Events operational approver. Finance verification by Amr; owner approval/payroll owner-only." (Note: the *Flowers Sales Manager* table is now unused — `Employee Ownership Control` says "no separate Flowers Sales Manager role".) |
| D24 | 05 Production & Floristry | Roster: Ahmed Halaby (Production Manager / Head Florist), Mostafa Ali & Hesham (Senior), Mahmoud Gamal, Moh Askary, Maged (Assistant), Asaad & Othman (Helpers). KPI tables per tier (readiness 30 %, accuracy 30 %, waste 25 %, rework 15 % for the manager; 35/25/20/20 senior; 35/30/20/15 assistant & helper). Staff need no Manager Controls access; reviewer enters monthly results. |
| D25 | 06 Marketing, Media & PR | Roles: Salma (direction, content plan, campaigns, brand), Mostafa Amin (technical media lead), Youssef & Shahd (content creators — Mostafa verifies technical, Salma verifies aesthetic), Sama & Menna (graphic), Eyad (PR). KPI tables for Marketing Manager (qualified leads 30 %, CPL 25 %, plan delivery 25 %, CRM conversion 20 %), Technical Media Lead, Content Creator, Graphic Designer, PR. "Marketing verifies source/campaign attribution; Sales records only what the customer says." |
| D26 | 07 Warehouse | Osama — Warehouse Staff; KPI stock accuracy 35 %, picking 30 %, receiving 20 %, loss/damage 15 % (with Finance approval of write-offs). Osama confirms `Warehouse Handover` for partner gifts; Malak remains Partner Control owner and records the status "unless direct Warehouse access is formally assigned". |
| D27 | 08 Finance Operations | Amr operates Finance LIVE (Ossos import, direct costs, exceptions). Finance Head KPI. Partner `Finance Handover` / `Reconciliation` steps. "Finance does not change the original Sales collaboration flag." Payroll remains owner-only. |

### D04–D11 (12 Oct 2026) and D28 (13 Oct superseded)

Text diff against the 13 Oct set shows: 12 Oct lacks the whole "LIVE UPDATE — 13 OCTOBER 2026" block; Flowers manual lists "Radwa, Mai and Abd El Rahman" (Dina added 13 Oct); Events manual says sellers "use the shared Events LIVE workbook" (13 Oct: private files + central consolidation — i.e. the cutover to private files happened between 12 and 13 Oct). D28 is an intermediate Events draft without the private-file paragraphs. No rule exists in 12 Oct that was removed in 13 Oct.

### D02–D03 (undated ARCHIVE PDFs) and D12–D19, D29–D36 (PDF renderings)

D02/D03 are earlier Warehouse/Finance PDFs without the partner-gift paragraphs. All other PDFs reproduce their DOCX twin's text; page headers/footers are the only differences.

---

## 11. Cross-cutting findings

### 11.1 Status vocabularies (authoritative lists found in formulas)

| Domain | Values |
| --- | --- |
| Flowers lead status (AUTO) | ORDER COMPLETED — INVOICE ENTERED · ORDER REPORTED — ADD INVOICE · OVERDUE FOLLOW-UP · FOLLOW-UP · OPEN · CLOSED — LOST |
| Events lead status (Manual) | New · Follow-up · Proposal / Quote · Won · Lost |
| Follow-up outcome (Flowers) | Won · Lost · Followed up · No answer · Call back · Not interested · Done order |
| Follow-up method (Events) | Call · WhatsApp · Email · Meeting · Other |
| Entry channel | WhatsApp · Instagram · Facebook · Phone · Website · (Flowers +App, +InstaShop) · Walk-in · Referral · Other |
| Order type (Flowers) | Paid Sale · PR · Complimentary |
| Ossos import exception | READY · MISSING LEAD ID · DUPLICATE INVOICE · INCOMPLETE DIRECT COSTS · NEGATIVE GP — REVIEW |
| Finance signoff exception (sales ↔ Ossos) | MISSING OSOSS INVOICE · MISSING OSOSS LEAD ID · LEAD ID MISMATCH · SALES / OSOSS REVENUE MISMATCH; priority HIGH (CHECK only in cached dashboard cells); `Finance Reviewed?` Yes/No |
| Missing-invoice reconciliation | WAITING OSSOS UPLOAD · OSSOS MATCHED — AUTO APPROVED · OSSOS / SALES MISMATCH — REVIEW · DUPLICATE |
| Record verification chain | SELLER ENTRY → MANAGER VERIFIED → FINANCE VERIFIED → FINANCIALLY COMPLETED (+ exception states) |
| Payroll status | SALARY PAYABLE MISSING · MONTH NOT LOCKED · INCENTIVE NOT VERIFIED · CALCULATION INCOMPLETE · APPROVED - NOT TRANSFERRED · TRANSFER REFERENCE MISSING · TRANSFER RECORDED |
| Date change | AVAILABLE / CONFLICT — DO NOT CONFIRM; BLOCKED — DATE CONFLICT · PENDING — NOT CONFIRMED · CONFIRMED · (Aya alerts: ACTION REQUIRED — REVIEW DATE CHANGE · UPDATE CALENDAR · CONFIRM FINAL DATE · REJECTED · COMPLETE) |
| Incident | Type ×6; Severity Minor / Major / Critical; cap 100 / 70 / 0 % |
| Manager log record type | Positive · Negative · Neutral; status Open · Resolved · Recorded only |
| Marketing team status | Not Started · In Progress · Ready for Review · Blocked |
| Attribution review | UNATTRIBUTED — NO ACTION · CRM REPORTED — NO ACTION · AUTO VERIFIED — PAID · EVIDENCE CONFLICT |
| KPI set lifecycle (manuals) | 70/80/90/100/110/120 % segments; 110/120 need owner approval |

### 11.2 Commission, KPI and payroll rules (numbers as found)

- Department targets Nov-2026: Flowers 750,000; Events 650,000 (Events individual targets 240k + 240k + 170k = 650k ✔; Flowers individual 250k × 3 + 150k = 900k ≠ 750k — Q-15).
- Sales commission = commissionable GP (`MAX(0, Actual GP)` of *financially completed* orders in the payroll cycle) × band rate; Flowers 0 / 0.50 / 0.65 / 0.80 / 1.00 / 1.25 % and Events 0 / 0.75 / 1.00 / 1.25 / 1.50 / 1.75 % at achievement <80 / 80 / 90 / 100 / 110 / ≥120 %.
- Sales KPI reward: weighted score from `Flowers KPI Calculation` / `Events KPI Calculation` → reward band in `Payout Rules`.
- Backend bonus = 100 % base (1,500 / 750 / 500 / 300 EGP by tier) × multiplier (0 / 0.5 / 0.75 / 0.9 / 1.0 / 1.1 / 1.2 for <70 / 70 / 80 / 90 / 100 / 110 / 120 %).
- Payroll cycle 26th–25th (Oct-2026 exception 1–25 Oct); Finance review by 28th; owner by 30/31; transfer 1st; accounting stays calendar month.
- Final payroll = `MAX(0, Salary + Additions − Deductions + Sales Variable Pay + Backend Bonus)` only when `Month Locked = Yes` and `Incentive Verified = Yes`.
- Profitability safeguard in `Month-End Control`: margin bands 8 % / 7 % trigger review (Launch Audit r8).
- Ramp: new seller month 1–3 targets in `Seller Ramp Control` (Adham from 26 Oct 2026, first-month target "still needs approval").

### 11.3 Acceptance / test scenarios found (reusable as CRM acceptance criteria)

Flowers F1–F3 (pure website order = department only; sales-assisted website; lost lead); Events E1–E3 (external won, partially paid stays pending, lost); Marketing attribution 5 scenarios; `Acceptance Test — Backend Payroll` 6; `Acceptance Test — Full Company` 11; `Acceptance Test — Managers` 8; `Malak Overflow Acceptance Test` 5; `TEST — Adham Invoice 2404` end-to-end; SANDBOX `Scenario Register` 7 (NOT RUN); `KPI Dedup — TEST`, `V2 Row Stability — TEST`.

### 11.4 Data-quality issues in the client files

| ID | Issue | Where |
| --- | --- | --- |
| DQ-01 | `Flowers Live Output` column K returns `#REF!`, so `Import - Manager Controls` in Flowers central carries a broken column | W30 sheet 41 → W03 sheet 21 |
| DQ-02 | `Missing Invoice Control — LIVE` column H is titled `Finance Approved?` but the lookup returns the signoff *sales value* | W01 sheet 7 |
| DQ-03 | `Monthly Sign-off` comments reference an older status list | W30 sheet 2 |
| DQ-04 | Phone column position differs between Flowers seller files (G vs S); central import normalises it | W05/W06 vs W07/W08 |
| DQ-05 | `Owner Payroll — LIVE` role label for Malak still "Flowers Sales Manager / Events Seller" while `Employee Ownership Control` says Events Seller / Partner Coordination Lead | W02 vs W30 |
| DQ-06 | Invoice formats in Ethar's private file: `#INV-CASH-26005`, `#INV-26-2320`, `2536722` (rule says digits only) | W18 → W15 sheet 19 |
| DQ-07 | Malak's Events private file lists "eng marwa" as a Sales Owner and "malak operation only" in notes | W19 → W15 sheet 18 |
| DQ-08 | Ethar's `follow up old` keeps 85 clients outside the Lead ID system | W18 |
| DQ-09 | 34 Flowers leads have no follow-up date (`OPEN — FOLLOW-UP DATE MISSING`) | W30 sheet 74 / W04 sheet 6 |
| DQ-10 | Note loss incident 22 Nov 2026 (Column W) required 5 backup files and recovery sheets | W17, W20–W25 |
| DQ-11 | Pre-cutover subscription columns dropped while the subscription task still exists in `Task Standards` | W39–W41 vs W05–W08, W04 |
| DQ-12 | Roster uncertainty: Shahd/Youssef overlap, Menna "COVERED despite reported departure", Dina named in manual but has no file, Seller 4 placeholder | W30 sheets 8 & 64, D21, W42 |
