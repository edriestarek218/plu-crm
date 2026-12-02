# Workbook inventory

Inspection date: 2026-12-02.

The original files under `data/` were opened read-only and were not modified. The new application workspace is `plu/`. There is no previous application code in this folder to reuse.

An older `data/reports/inventory.md` lists file sizes and hashes only. It did not read worksheets or formulas. This inventory replaces it for structure and formula purposes.

## Corpus

43 Excel workbooks, plus bilingual manuals (PDF and DOCX) under `FINAL Bilingual Manuals`. Manuals were not parsed in this pass. Formula detail below covers only the two live finance workbooks. Every other workbook is listed so the later phases have a source map, and is not approved for implementation.

| Area | Files | This pass |
|---|---|---|
| 01 Master — Owner & Finance | 2 live workbooks | Full sheet, column, and formula inspection |
| 02 Flowers Sales Operations | 12 workbooks, including private seller files, one file named DO NOT USE, archives, and test copies | Filename inventory only |
| 03 Events Sales Operations | 13 workbooks, including private seller files, backups, a sandbox, and archives | Filename inventory only |
| 04 Marketing Operations | 1 workbook | Filename inventory only |
| 05 Partner Control | 1 workbook | Filename inventory only |
| 06 Manager Controls | 6 workbooks, including sandbox, test, archive, and one Arabic monthly log | Filename inventory only |
| Individual Seller Input — Private | 8 workbooks, including archives and one dummy order | Filename inventory only |

## Finance Operations — LIVE

File: `data/01 Master — Owner & Finance-20261129T172433Z-1-001/01 Master — Owner & Finance/P&L — Finance Operations — LIVE.xlsx`

No chart sheets. No defined names. No sheet passwords. No Excel external-link parts. Google Sheets dependencies are embedded as `IMPORTRANGE` text inside formulas. Workbook spelling uses both **Ossos** and **Ososs**.

| Order | Worksheet | Visibility | Role | Rows with source data |
|---|---|---|---|---|
| 1 | START HERE — Finance | Hidden | Operating instructions. No formulas. | Instruction block A1:C22 |
| 2 | Finance Signoff — LIVE | Visible | Exception queue imported from Google Sheets, plus two local formulas | 51 cached exception rows. Resolution notes and Reviewed are empty |
| 3 | Ososs Orders Import — LIVE | Hidden | Derived union of Flowers and Events. Not an independent paste table, despite the instruction sheet | 444 stacked invoice rows in the cache |
| 4 | Ossos Flowers Import — LIVE | Visible | Invoice import source and local gross-profit formulas | 427 invoice rows, 425 distinct invoice numbers |
| 5 | Ossos Events Import — LIVE | Visible | Same column layout and the same three formulas as Flowers | 17 invoice rows, no shared invoice numbers with Flowers |
| 6 | Ososs Chocolate Import — LIVE | Visible | Chocolate **line** import. Different columns and formulas | 169 product lines, 69 distinct invoices, all of which also exist on Flowers |
| 7 | Missing Invoice Control — LIVE | Visible | Reconciliation report. Source columns come from an external Google sheet | 440 cached ledger rows |

Row 10 on the Events sheet is empty. Array formulas skip a blank invoice number, so the hole does not change the counts.

## Owner Finance & Payroll — LIVE

File: `data/01 Master — Owner & Finance-20261129T172433Z-1-001/01 Master — Owner & Finance/P&L — Owner Finance & Payroll — LIVE.xlsx`

No chart sheets. No defined names. No sheet passwords. Confidential payroll inputs are not stored in the Google import sheet; that sheet’s salary, addition, deduction, approval, status, and transfer columns are labeled `OWNER PAYROLL ONLY`.

| Order | Worksheet | Visibility | Role |
|---|---|---|---|
| 1 | Owner Payroll — LIVE | Visible | Owner entry and local payroll formulas. About 325 employee-month rows are pulled from the import sheet by row position |
| 2 | Owner Month-End — LIVE | Visible | Display projection of selected Month-End Source columns |
| 3 | Import — Payroll Source | Visible | Cached `IMPORTRANGE` of external `Payroll Transfer` |
| 4 | Import — Month-End Source | Visible | Cached `IMPORTRANGE` of external `Month-End Control` |
| 5 | Acceptance Test — Backend Payro | Hidden | Six synthetic payroll scenarios. The sheet name is truncated by Excel’s 31-character limit |
| 6 | Acceptance Test — Full Company | Hidden | Ten synthetic gate scenarios plus a pass-rate row |

## What each Finance Operations sheet is

| Worksheet | Classification |
|---|---|
| START HERE — Finance | Hidden configuration / instructions. Not a data page |
| Ossos Flowers Import — LIVE | Operational import and data-entry page |
| Ossos Events Import — LIVE | Same page as Flowers, with a department value of Events |
| Ososs Chocolate Import — LIVE | Separate operational import page. Line grain, not invoice grain |
| Ososs Orders Import — LIVE | Calculated view of Flowers plus Events. Hidden. Do not build a second paste target |
| Finance Signoff — LIVE | Later finance review page. Blocked on an external exceptions sheet |
| Missing Invoice Control — LIVE | Later reconciliation report. Blocked on an external ledger |

## External Google spreadsheet

Every `IMPORTRANGE` in both workbooks points at spreadsheet id `1VSU3Iz28EFcIzaTPBRuSmIKFReWHaFoRn4Q_MSvPKw8`. That file is not in `data/`.

Tabs referenced from these two workbooks, and not present locally:

| External tab | Used by |
|---|---|
| Finance Exceptions | Finance Signoff columns A:I |
| Import - Flowers Central | Signoff order-date fallback, by lead id |
| Import - Events Central | Signoff order-date fallback, by lead id |
| Finance Order GP Ledger | Missing Invoice Control columns A:E and G |
| Manager Approval — LIVE | Missing Invoice Control column F |
| Payroll Transfer | Owner workbook, Import — Payroll Source |
| Month-End Control | Owner workbook, Import — Month-End Source |

Cached values from those tabs are stored inside `IFERROR(__xludf.DUMMYFUNCTION(...), cached)` cells. A cached value is the last value Google Sheets calculated before export. It is not proof that the external formula is still correct, and it cannot be recalculated from this folder.
