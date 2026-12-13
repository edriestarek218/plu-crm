# 01 — Client File Inventory

Scope: every file under `data/` (the client's Google Drive export of 29 Nov 2026). Inventory produced by walking the tree recursively, hashing every file (SHA-256) and opening every workbook with `openpyxl` (formulas + cached values) and every document with `python-docx` / PyMuPDF. Nothing below is taken from filenames alone.

Analysis date: 2026-12-08. Companion files: `02_WORKBOOK_AND_DOCUMENT_ANALYSIS.md` (per-sheet detail), `03_CROSS_FILE_DATA_FLOW.md` (IMPORTRANGE map).

## 1. Totals

| Measure | Count |
| --- | ---: |
| Folders walked (incl. root and empty export shells) | 23 |
| Files found under `data/` | 87 |
| Client business files (xlsx + docx + pdf + root json) | 79 |
| Non-client artefacts produced by earlier PLU passes (`data/reports/*`, `data/synthetic/*`) | 8 |
| Workbooks (.xlsx) | 43 |
| Worksheets across the 43 workbooks (visible + hidden + very hidden) | 689 |
| Word documents (.docx) | 18 (17 manuals + 1 JD/KPI draft) |
| PDF documents (.pdf) | 18 |
| Files that could not be opened | 0 |
| Byte-identical duplicate groups (same SHA-256) | 0 |
| Workbooks that are archive / backup / test / template / duplicate (see §4) | 25 |
| Documents that are older generations or PDF renderings of a newer DOCX (see §4) | 27 |
| Live operating workbooks that carry requirements | 18 |
| Empty export folders (source unavailable) | 1 (`LIVE FINAL — 13 Oct 2026 …`) |

Every file in §3 carries an analysis status. "Fully analysed" means every worksheet (including hidden/very hidden) or every paragraph/table was read; "Structurally compared" means every sheet header, state, row count and formula family was read and diffed against its live counterpart, but cell-by-cell narrative was not repeated because the file is a copy of an analysed workbook.

## 2. Folder structure

| # | Export folder (Drive timestamp 2026-11-29) | Files | Role in the business |
| --- | --- | ---: | --- |
| 01 | `01 Master — Owner & Finance` | 2 | Finance verification (Amr) and owner payroll / month-end (owner) |
| 02 | `02 Flowers Sales Operations` | 12 | Flowers central workbook, Mohamed's operations input, 6 private Flowers seller files, archives/tests |
| 03 | `03 Events Sales Operations` | 13 | Events central workbook, Aya's operations input, 3 private Events seller files + 6 backups/tests, archive, sandbox |
| 04 | `04 Marketing Operations` | 1 | Salma's marketing workbook |
| 05 | `05 Partner Control` | 1 | Malak's collaboration-gift partner control |
| 06 | `06 Manager Controls` | 6 | The control/KPI/commission engine (owner + Marwa), Ahmed Halaby's production log, archive/sandbox/test copies |
| — | `FINAL Bilingual Manuals` | 35 | 12 Oct and 13 Oct 2026 bilingual manuals (docx + pdf), two undated PDFs |
| — | `Individual Seller Input — Private` | 8 | Pre-cutover private seller archives, a template, a dummy-order test |
| — | `LIVE FINAL — 13 Oct 2026 — Revised Tab-by-Tab & Column-by-Column Manuals` | 0 | **Empty**. The newest manual set was not exported (blocker B-01) |
| — | root | 1 | `JDs, KPIs & Commissions Sales & Operation Teams.docx` (management discussion draft, modified 2026-12-03) |
| — | `reports`, `synthetic` | 8 | PLU-generated inventory/synthetic fixtures, not client files |

Folder names referenced in earlier discovery (`07 Individual Monthly Results`, `FINAL LIVE Activation Training Pack`) do not exist in the export (blockers B-02, B-03).

## 3. File-by-file inventory

Classification codes: **LIVE-M** live master/central, **LIVE-P** live private seller file, **LIVE-I** live manager input, **ARCH** archive (pre-cutover), **BKP** backup/recovery snapshot, **TEST** test/sandbox copy, **TPL** template, **DOC-13** 13 Oct 2026 manual, **DOC-12** 12 Oct 2026 manual, **DOC-U** undated manual, **DRAFT** discussion draft.

### 3.1 Workbooks (43)

| # | Path (relative to `data/`) | Size | SHA-256 (12) | Sheets | Class | Analysis status |
| --- | --- | ---: | --- | ---: | --- | --- |
| W01 | `01 Master — Owner & Finance/P&L — Finance Operations — LIVE.xlsx` | 394,550 | 09bd69a850a4 | 7 | LIVE-M | Fully analysed |
| W02 | `01 Master — Owner & Finance/P&L — Owner Finance & Payroll — LIVE.xlsx` | 103,699 | 677ac5d7e4f6 | 6 | LIVE-M | Fully analysed |
| W03 | `02 Flowers Sales Operations/P&L — Flowers Sales Operations — LIVE.xlsx` | 1,146,220 | 0188404d299d | 22 | LIVE-M | Fully analysed |
| W04 | `02 Flowers Sales Operations/P&L — Mohamed — Monthly Operations Input.xlsx` | 2,053,102 | bf2a9b3c6e67 | 7 | LIVE-I | Fully analysed |
| W05 | `02 …/LIVE — Flowers Private Seller Files/P&L — Flowers — Radwa.xlsx` | 200,344 | a42eab76e77c | 7 | LIVE-P | Fully analysed |
| W06 | `02 …/LIVE — Flowers Private Seller Files/P&L — Flowers — Mai.xlsx` | 187,831 | 2fe5d2d5031b | 7 | LIVE-P | Fully analysed (diffed vs W05) |
| W07 | `02 …/LIVE — Flowers Private Seller Files/P&L — Flowers — Abd El Rahman.xlsx` | 196,688 | e31b5e9e53fb | 7 | LIVE-P | Fully analysed (diffed vs W05) |
| W08 | `02 …/LIVE — Flowers Private Seller Files/P&L — Flowers — Adham.xlsx` | 150,955 | 52645dd0d35e | 7 | LIVE-P | Fully analysed (diffed vs W05) |
| W09 | `02 …/LIVE — Flowers Private Seller Files/PRIVATE — Flowers — Malak.xlsx` | 243,033 | 13866ba9fa39 | 10 | LIVE-P | Fully analysed (overflow file, mixed old/new structure) |
| W10 | `02 …/LIVE — Flowers Private Seller Files/Copy of P&L — Flowers — Mai Follow Up Test.xlsx` | 152,391 | 3dd13943077c | 7 | TEST | Structurally compared vs W06 (older snapshot of Mai: 126 vs 158 leads, "done order" lowercase outcome) |
| W11 | `02 Flowers Sales Operations/ARCHIVE — P&L Flowers Sales Operations — Pre Cutover.xlsx` | 254,457 | 072ec316a488 | 12 | ARCH | Structurally compared vs W03 |
| W12 | `02 Flowers Sales Operations/DO NOT USE — Duplicate Flowers Sales Operations.xlsx` | 208,587 | e3cc0beb8c56 | 12 | ARCH/TEST | Structurally compared vs W11 (same 12-sheet layout, `Import - Marketing` broken `#REF!`) |
| W13 | `02 Flowers Sales Operations/P&L Flowers Sales Operations — Order Value Audit TEST COPY.xlsx` | 201,573 | df9ff78a02f8 | 12 | TEST | Structurally compared vs W11 (older Accuracy/Attendance KPI headers) |
| W14 | `02 Flowers Sales Operations/TEST ONLY — Flowers Central — Malak Dummy Order.xlsx` | 202,719 | c77fb6d65d29 | 12 | TEST | Structurally compared vs W11 |
| W15 | `03 Events Sales Operations/P&L — Events Sales Operations — NEW.xlsx` | 1,500,243 | 5435ed34bc7a | 32 | LIVE-M | Fully analysed |
| W16 | `03 Events Sales Operations/P&L — Aya — Monthly Operations Input.xlsx` | 44,835 | 2f0511fe695f | 4 | LIVE-I | Fully analysed |
| W17 | `03 …/LIVE — Events Private Seller Files/P&L — Events — Aya.xlsx` | 283,817 | 69a8732aaeef | 11 | LIVE-P | Fully analysed |
| W18 | `03 …/LIVE — Events Private Seller Files/P&L — Events — Ethar.xlsx` | 239,991 | 4f038cedc643 | 11 | LIVE-P | Fully analysed (diffed vs W17; unique `follow up old` sheet) |
| W19 | `03 …/LIVE — Events Private Seller Files/P&L — Events — Malak.xlsx` | 219,833 | 5ca1ced7f8d6 | 10 | LIVE-P | Fully analysed (diffed vs W17) |
| W20 | `03 …/LIVE — Events Private Seller Files/BACKUP — Aya Events — before data integrity repair — 2026-11-22.xlsx` | 213,640 | 787f858222cb | 9 | BKP | Structurally compared vs W17 (identical headers; lacks 2 recovery sheets) |
| W21 | `03 …/LIVE — Events Private Seller Files/PRE-REPAIR BACKUP — Events Aya — 2026-11-22.xlsx` | 213,572 | a33527133696 | 9 | BKP | Structurally compared vs W17 |
| W22 | `03 …/LIVE — Events Private Seller Files/PRE-REPAIR BACKUP — Events Ethar — 2026-11-22.xlsx` | 225,659 | 7cea82cdfd91 | 10 | BKP | Structurally compared vs W18 (older `My Leads`/`Lead Entry` headers) |
| W23 | `03 …/LIVE — Events Private Seller Files/PRE-REPAIR BACKUP — Events Malak — 2026-11-22.xlsx` | 219,643 | 8fdf999139cc | 10 | BKP | Structurally compared vs W19 |
| W24 | `03 …/LIVE — Events Private Seller Files/RECOVERY SNAPSHOT — Aya — live notes 2026-11-22.xlsx` | 213,591 | b79beacd76ab | 9 | BKP | Structurally compared vs W17 |
| W25 | `03 …/LIVE — Events Private Seller Files/TEST — Aya Events stable rows and Column W repair — 2026-11-22.xlsx` | 215,817 | 9879b33b7876 | 11 | TEST | Fully analysed (unique `KPI Dedup — TEST`, `V2 Row Stability — TEST`) |
| W26 | `03 Events Sales Operations/ARCHIVE — P&L Events Sales Operations — Pre Cutover.xlsx` | 306,965 | 1c543b0f5f5a | 13 | ARCH | Structurally compared vs W15 |
| W27 | `03 Events Sales Operations/SANDBOX — Petals & Leaves Events Central — Commission KPI Scenario Testing — 2026-11-04.xlsx` | 889,504 | 7fc859c61b21 | 30 | TEST | Structurally compared vs W15 (imports broken `#REF!`, 17 sample leads) |
| W28 | `04 Marketing Operations/P&L — Marketing Operations.xlsx` | 627,834 | 8597c5195407 | 23 | LIVE-M | Fully analysed |
| W29 | `05 Partner Control/P&L — Partner Control.xlsx` | 223,708 | 5f5d2980426d | 2 | LIVE-M | Fully analysed |
| W30 | `06 Manager Controls/P&L — Manager Controls.xlsx` | 3,465,699 | 86ab32bb7c00 | 85 | LIVE-M | Fully analysed |
| W31 | `06 Manager Controls/P&L — Ahmed Halaby — سجل التشغيل الشهري.xlsx` | 248,920 | 7fa398c60f16 | 5 | LIVE-I | Fully analysed |
| W32 | `06 Manager Controls/ARCHIVE — P&L Manager Controls — Pre Cutover.xlsx` | 875,643 | 83cf72d29d7e | 24 | ARCH | Structurally compared vs W30 (pre-Nov rule set; unique `Backend KPI Test`) |
| W33 | `06 Manager Controls/SANDBOX — … Manager Controls — Commission KPI Scenario Testing — 2026-11-04.xlsx` | 2,215,939 | cb89417fb330 | 86 | TEST | Structurally compared vs W30 (+`SANDBOX — Scenario Register`, 7 scenarios all `NOT RUN`) |
| W34 | `06 Manager Controls/TEST COPY — Manager Controls — Malak overflow commission (not live).xlsx` | 868,005 | d7a4d11505c3 | 25 | TEST | Structurally compared vs W32 (+`Malak Overflow Acceptance Test`, 5 scenarios) |
| W35 | `06 Manager Controls/TEST ONLY — P&L Manager Controls — Nov 2026 Commission KPI Tasks.xlsx` | 1,846,326 | 32f80f5a5154 | 77 | TEST | Structurally compared vs W30 (+`TEST — Task and Payout Acceptance`) |
| W36 | `Individual Seller Input — Private/ARCHIVE — PRIVATE Events — Aya — Pre Cutover.xlsx` | 187,030 | 6047ac4b5da7 | 8 | ARCH | Structurally compared vs W17 (pre-cutover 8-sheet layout) |
| W37 | `Individual Seller Input — Private/ARCHIVE — PRIVATE Events — Ethar — Pre Cutover.xlsx` | 186,908 | 42c4e86d2551 | 8 | ARCH | Structurally compared (same layout as W36) |
| W38 | `Individual Seller Input — Private/ARCHIVE — PRIVATE Events — Malak — Pre Cutover.xlsx` | 191,038 | fa207834fa3c | 8 | ARCH | Structurally compared (same layout as W36) |
| W39 | `Individual Seller Input — Private/ARCHIVE — PRIVATE Flowers — Abd El Rahman — Pre Cutover.xlsx` | 187,837 | 4d434e599d2f | 7 | ARCH | Structurally compared vs W05 (pre-cutover 7-sheet layout) |
| W40 | `Individual Seller Input — Private/ARCHIVE — PRIVATE Flowers — Mai — Pre Cutover.xlsx` | 186,439 | cf9b74d75f6f | 7 | ARCH | Structurally compared (same layout as W39) |
| W41 | `Individual Seller Input — Private/ARCHIVE — PRIVATE Flowers — Radwa — Pre Cutover.xlsx` | 186,608 | 1cc83c56d02e | 7 | ARCH | Structurally compared (same layout as W39) |
| W42 | `Individual Seller Input — Private/PRIVATE TEMPLATE — Flowers Seller 4.xlsx` | 176,392 | 6556f307d6a5 | 6 | TPL | Structurally compared (pre-cutover template, no `Subscription Interest`) |
| W43 | `Individual Seller Input — Private/TEST ONLY — Malak Flowers — Dummy Order.xlsx` | 183,580 | 1e92710dbf2d | 7 | TEST | Structurally compared (pre-cutover layout + `Flowers Subscription Interest`, `Import - Marketing` = `#REF!`) |

Sheet count check: 7+6+22+7+7+7+7+7+10+7+12+12+12+12+32+4+11+11+10+9+9+10+10+9+11+13+30+23+2+85+5+24+86+25+77+8+8+8+7+7+7+6+7 = **689**.

### 3.2 Documents (36)

| # | File (in `FINAL Bilingual Manuals/` unless noted) | Size | SHA-256 (12) | Class | Analysis status |
| --- | --- | ---: | --- | --- | --- |
| D01 | `JDs, KPIs & Commissions Sales & Operation Teams.docx` (root) | 36,175 | f1916f215e80 | DRAFT | Fully analysed |
| D02 | `ARCHIVE — 07_Warehouse_Manual_Bilingual.pdf` | 116,673 | 2bc02ff979e0 | DOC-U | Fully analysed (undated, pre-12 Oct wording) |
| D03 | `ARCHIVE — 08_Finance_Operations_Manual_Bilingual.pdf` | 186,697 | e90f7c9668e0 | DOC-U | Fully analysed |
| D04–D11 | `ARCHIVE — 12 Oct 2026 — 01…08_*.docx` (8 files) | 38,904–42,156 | 27d4…, 7227…, ccac…, 705a…, 83c3…, aec2…, 8d21…, aef0… | DOC-12 | Fully analysed; superseded by 13 Oct versions |
| D12–D19 | `ARCHIVE — 12 Oct 2026 — 01…08_*.pdf` (8 files) | 85,657–216,884 | c290…, a00e…, 78c5…, abc0…, d081…, 7e14…, 2771…, 9c2c… | DOC-12 | Fully analysed; PDF renderings of D04–D11 (same text, different binary) |
| D20–D27 | `ARCHIVE — 13 Oct 2026 — 01…08_*.docx` (8 files) | 39,610–43,351 | c331…, ef75…, 3955…, b628…, 43df…, ad3b…, 0d5c…, db9e… | DOC-13 | Fully analysed; **newest available rule set** |
| D28 | `ARCHIVE — 13 Oct 2026 — 03_Events_Sales_Manual_Bilingual — superseded.docx` | 40,886 | 39adcdf3d04c | DOC-13 (superseded) | Fully analysed; earlier 13 Oct draft of D22 |
| D29–D36 | `ARCHIVE — 13 Oct 2026 — 01…08_*.pdf` (8 files) | 106,751–241,976 | 1885…, cb7f…, a24b…, 0a13…, 7c82…, 678a…, 99ff…, e386… | DOC-13 | Fully analysed; PDF renderings of D20–D27 |

Every manual filename starts with "ARCHIVE —" even though the 13 Oct set is the newest available. The folder that should contain the real LIVE FINAL manuals is empty (B-01). The 13 Oct documents themselves contain a "LIVE UPDATE — 13 OCTOBER 2026" section, so they are used as the newest confirmed rules, with the workbook formulas taking precedence where the two disagree (see `07_UNRESOLVED_BUSINESS_QUESTIONS.md`).

### 3.3 Non-client artefacts (8, excluded from requirements)

`catalog.demo.json` (root), `reports/file_index.local.json`, `reports/inventory.json`, `reports/inventory.md`, `reports/source_structure.local.json`, `synthetic/README.md`, `synthetic/catalog.json`, `synthetic/knowledge.json`. These were produced by earlier PLU discovery passes; they were read only to verify prior conclusions.

## 4. Duplicate, version and superseded analysis (content-based)

No two files are byte-identical. Content comparison (sheet names, states, headers, row counts, formula families; SHA-256 for binaries; full text for documents) gives these groups:

| Group | Files | Relationship | Treatment |
| --- | --- | --- | --- |
| G1 Flowers pre-cutover central | W11 (ARCHIVE), W12 (DO NOT USE), W13 (Order Value Audit TEST COPY), W14 (Malak Dummy Order) | Same 12-sheet pre-cutover layout. W12/W13/W14 differ from W11 only by broken `Import - Marketing` (`#REF!`), older `Order Accuracy KPI` / `Attendance & Handover KPI` headers and dummy data | W11 is the historical reference; W12–W14 are duplicates/test fixtures. No requirement comes only from them |
| G2 Flowers private pre-cutover | W39, W40, W41, W42 (template), W43 (dummy) | Same 6/7-sheet pre-cutover private layout (`Lead Tracker`, `Follow-up Log` with subscription columns, hidden `KPI Evidence`, `Follow-up KPI`, `Acceptance Test`, `Import - Marketing`, optional `Subscription Interest`) | Superseded by live layout (W05–W08). Only the *Subscription Offered / Interest / Next Action* columns are lost in the live files (see §5 of `02`) |
| G3 Events private pre-cutover | W36, W37, W38 | Same 8-sheet layout (`Lead Tracker`, `Follow-up Log`, `Event Closure`, hidden KPI sheets, `Acceptance Test`, `Import - Marketing`) | Superseded by W17–W19 |
| G4 Aya Events backups | W20, W21, W24 vs W17 | Identical 9 sheet headers and row counts (57 `My Leads`, 55 `Assigned Leads`); W17 adds `Aya Note Recovery Audit` and `Lead Order — Recovery Snapshot` | W20/W21/W24 are 22 Nov 2026 snapshots taken during the "Column W" note-loss repair. Historical only |
| G5 Ethar/Malak Events backups | W22 vs W18; W23 vs W19 | Same sheets; W22 has pre-repair `My Leads`/`Lead Entry` headers; W18 adds `follow up old` | Historical only |
| G6 Manager Controls variants | W32 (ARCHIVE 24 sheets), W33 (SANDBOX 86), W34 (TEST COPY 25), W35 (TEST ONLY 77) vs W30 (85) | W33 = W30 + `SANDBOX — Scenario Register`, imports broken; W35 = W30 minus 9 late-Nov Flowers task sheets + `TEST — Task and Payout Acceptance`; W34 = W32 + `Malak Overflow Acceptance Test`; W32 = pre-Nov rule set | W30 is authoritative. Test scenarios are recorded as acceptance evidence, not requirements |
| G7 Events central variants | W26 (ARCHIVE 13), W27 (SANDBOX 30) vs W15 (32) | W27 lacks `Follow-up Schedule — AUTO` and `Contact History — ALL`; imports broken | W15 authoritative |
| G8 Mai copy | W10 vs W06 | Older snapshot (ID Registry last sequence 127 vs 159) | Historical |
| G9 Manual DOCX/PDF pairs | D04–D11 ↔ D12–D19; D20–D27 ↔ D29–D36 | PDF text equals DOCX text (differences are page headers only) | PDFs are renderings; DOCX used as citation source |
| G10 Manual generations | 12 Oct (D04–D19) → 13 Oct superseded (D28) → 13 Oct (D20–D27, D29–D36) | 13 Oct adds the "LIVE UPDATE" block, names Dina as a Flowers seller, Adham appears nowhere in manuals | 13 Oct is used; differences logged in `07` |

Workbooks classified as archive/duplicate/backup/test/template for requirement purposes: W10–W14 (5), W20–W27 (8), W32–W43 (12) = **25 workbooks**. Documents that are older generations or renderings: D02–D19 (18), D28 (1), D29–D36 (8) = **27 documents**. Requirements are taken from the **18 live workbooks** (W01–W09, W15–W19, W28–W31) and the **9 primary documents** (8 × 13 Oct DOCX + D01). The archive/test files were still read in full at structure level and their unique content (acceptance scenarios, dropped columns) is recorded in `02_WORKBOOK_AND_DOCUMENT_ANALYSIS.md` §9.

## 5. Unavailable, unreadable and unresolved sources

| ID | Item | Evidence | Status |
| --- | --- | --- | --- |
| B-01 | `LIVE FINAL — 13 Oct 2026 — Revised Tab-by-Tab & Column-by-Column Manuals` | Folder exists twice-nested, 0 files | **Unavailable** — re-export required |
| B-02 | `07 Individual Monthly Results` folder | Referenced in earlier discovery; absent from export | **Unavailable** |
| B-03 | `FINAL LIVE Activation Training Pack` | Referenced in Launch Audit row "manuals UPDATE REQUIRED"; absent | **Unavailable** |
| B-04 | Google Sheets referenced by IMPORTRANGE that are not in `data/`: Osama Monthly Operations Log (`1WHnjirQ4kP5…`), Salma Monthly Operations Log (`13c8OHMb5ipv…`), Amr Monthly Finance Operations Log (`18tw0T2cLDji…`), Marketing Lead Registry source (`1QW-Aaome…`), old Events Central (`1Ot3mgChXFdw…`) | `03_CROSS_FILE_DATA_FLOW.md` §2 | **Blocked** — only cached values/headers known |
| B-05 | Pre-cutover seller sheet IDs (`1S6wriTW…`, `1962mcq2…`, `13W85W5f…`, `1emG0o2b…`, `17OcTlN_…`, `1lqembLb…`, `1Ju4dTKF…`) | Referenced only by archive/test workbooks | Historical; not needed |
| B-06 | Dina's private Flowers file | Named in 13 Oct Flowers manual; no workbook, not in `Employee Ownership Control`, not in `Payroll Transfer` | **Roster conflict** (see `07`) |
| B-07 | Ossos / WooCommerce systems | Referenced as external order/invoice and website systems; only their exported rows exist | External systems, out of scope |

Unreadable files: none. Three Arabic-named sheets in W31 and Arabic data in W04/W05 were read with full Unicode fidelity.

## 6. Correction of earlier discovery conclusions

| Earlier statement (`plu/docs/*`) | Finding in this pass |
| --- | --- |
| Spreadsheet `1VSU3Iz28EFcIzaTPBRuSmIKFReWHaFoRn4Q_MSvPKw8` "is not in `data/`" (D16, MS-4) | **Incorrect.** That ID is the live Google Sheet behind `P&L — Manager Controls.xlsx` (W30). Every tab it is asked for (`Finance Exceptions`, `Import - Flowers Central`, `Import - Events Central`, `Finance Order GP Ledger`, `Manager Approval — LIVE`, `Payroll Transfer`, `Month-End Control`, `Flowers Live Output`, `Flowers Missing Follow-up — LIVE`, `Verification Output`, `Verified GP Gate`) exists in W30 with formulas. The Finance Signoff, Missing Invoice Control, Payroll and Month-End logic can therefore be reconstructed |
| `Finance Exceptions` exists only as cached values (MS-8, D14) | It is a FILTER over `Finance Order GP Ledger` in W30; `Review Priority` is computed there (HIGH / CHECK) |
| Archive/backup files "are history, not requirements" | Confirmed by content, with one exception: the pre-cutover private `Follow-up Log` carried **Subscription Offered? / Subscription Interest / Subscription Next Action** and a `Subscription Interest` sheet; the live Flowers seller files dropped them while Mohamed's `Task Standards` still assigns a "تحديد العملاء المتكررين وعرض الاشتراكات الشهرية" (identify repeat customers and offer monthly subscriptions) task. Logged as open question Q-14 |
| 17 docx / 18 pdf (`reports/inventory.md`) | 18 docx when the root JD draft is counted; 17 inside the manuals folder |
