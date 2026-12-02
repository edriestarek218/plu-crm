# Role and permission matrix

Enforcement is in the service functions, not only in the page redirect. `listInvoices`, `updateManualCosts`, `stageImport`, and `commitImport` reject a session that is not Owner or Finance. `saveDraft`, `publishFormula`, `updateFieldPresentation`, `changeFieldDataType`, and `createField` reject a session that is not Owner. The database tests call those functions directly.

| Capability | Owner | Finance | Flower sales | Event sales | Marketing | Manager | Partner | Seller (individual) |
|---|---|---|---|---|---|---|---|---|
| Configuration Studio | Yes | No | No | No | No | No | No | No |
| Publish a formula | Yes | No | No | No | No | No | No | No |
| View sales invoices, costs, and GP | Yes | Yes | No | No | No | No | No | No |
| Import Flowers or Events invoices | Yes | Yes | No | No | No | No | No | No |
| Edit actual delivery and other direct expenses | Yes | Yes | No | No | No | No | No | No |
| Export this page | Yes | Yes | No | No | No | No | No | No |
| Owner payroll and month-end | Yes | No | No | No | No | No | No | No |
| Edit a published formula in place | No | No | No | No | No | No | No | No |

Finance does not receive Owner Finance & Payroll. An administrator flag, if one is added later, does not grant payroll. Payroll remains a separate permission even for Owner’s other operators.

Sales roles are denied this dataset, not merely a subset of columns. The page’s reason for existing is cost and gross profit. A reduced column set for sales is a later decision (D7), and the default is no access.

Import and export use the same field permission as the page. Export writes values, never formulas, so a spreadsheet does not execute imported text as a formula.

Individual seller files stay isolated to that person when those workbooks are implemented. This matrix does not open them.
