# Phase 02B.1 — Operational columns

Date: 2026-12-02. Phase 02C later kept this percentage-point storage and added the Excel conversion. No stored percentage was rewritten.

The sales invoice page now reads its columns from the dataset catalog. Adding, renaming, reordering, hiding, or archiving a column changes that grid. A hidden or archived column leaves its stored value in `field_values`. Ledger amounts, costs, and the three published equations stay on the invoice row and were not rewritten.

Manual columns can be typed in the grid when the role has write access. Required values, types, options, and read-only flags are enforced on the server. Finance can see a column only when that field grants read, and cannot save it without write. A value for another organization is not visible.

Import still requires the original invoice headers. A configurable column is imported only when an owner sets a spreadsheet header that is not one of those original headers. A blank extra cell does not clear a stored value. Export follows the visible catalog labels and order, and omits columns the role cannot read.

Percentage columns store the number that was typed, to 4 decimal places, and the grid shows it with a percent sign. 12.5 is stored as 12.5000 and shown as 12.5%. Excel percentage formats in the source workbooks store a fraction, as in the catalog literal `70%`. None of the published invoice equations read a percentage column, so no calculation was changed.

## Tests

Vitest: 27 passed, including the operational column, permission, archive, percentage, explicit-import, and gross-profit cases.

Playwright on `plu_e2e`: 7 passed. The new test signs in as the owner, adds a column, saves a value, reloads, renames and reorders it, checks that finance can read the value and cannot edit it, hides and archives it, and checks that sales cannot open the ledger. The published gross profit figure 5783.092 was still on the page. The review database `plu` was not given sample invoices.

Screenshot: `plu/docs/screenshots/phase02b1-operational.png`, from the isolated test database.

## Limitations

Datasets other than sales invoices still have no operational page. A configurable value is not copied onto `sales_invoices`. The browser column chooser is temporary; catalog hide and archive are the saved visibility.
