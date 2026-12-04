# PLU equation inventory

Date: 2026-12-04. This extends `docs/integration/EQUATION_INVENTORY.md` (the short list for integrators) and `PRODUCT_SCOPE_AND_EQUATION_INVENTORY.md`. It adds the expressions, inputs, consumers and the gaps between them. Sources: `web/src/server/formula/engine.ts`, `db/seed.ts`, `finance/controls.ts`, `invoices.ts`, `access.ts`.

## What counts as a published equation

Three equations are published. They are the only equations PLU calculates for finance. They live in `PUBLISHED_EXPRESSIONS` and `PUBLISHED_FORMULA_KEYS` (`formula/engine.ts`), are seeded from the client workbook (`db/seed.ts`), and are protected: a failure in one of them throws instead of storing an error result, and the Equation Studio refuses to take their output fields (`PROTECTED_OUTPUTS` in `formula-admin.ts`).

Nothing else on the dashboard, in analytics, or in team performance is an equation. Those are counts (`PLU_DASHBOARD_METRIC_REGISTRY.md`, `PLU_EMPLOYEE_PERFORMANCE_REGISTRY.md`).

## Published equations

| Key | Output field | Workbook cell | Rule |
| --- | --- | --- | --- |
| EQ-FIN-DUP-001 | `duplicate_count` | K2 | If `invoice_number` is blank, blank. Otherwise the count of rows with the same invoice number in the same `department` |
| EQ-FIN-GP-001 | `calculated_gp` | L2 | If `invoice_number` is blank, blank. If `amount`, `material_packaging_cost`, `actual_delivery_expense` or `other_direct_expenses` is blank, blank. Otherwise `amount - material_packaging_cost - actual_delivery_expense - other_direct_expenses` |
| EQ-FIN-STATUS-001 | `exception_status` | M2 | If `invoice_number` is blank, blank. Then in this order: `duplicate_count > 1` gives DUPLICATE INVOICE, blank `lead_id` gives MISSING LEAD ID, blank `calculated_gp` gives INCOMPLETE DIRECT COSTS, `calculated_gp < 0` gives NEGATIVE GP — REVIEW, otherwise READY |

Handling that matters to anyone reading a result:

- Blank is not zero. A missing cost leaves gross profit blank, never 0.
- Numbers use `decimal.js` and are stored with four decimals (`toFixed(4)`), numeric scale 18,4. No rounding step is applied.
- The status equation reads the other two outputs, so `orderFormulas` calculates duplicate count and gross profit first. A cycle is rejected (`detectCycle`).
- Invoices whose order date falls inside a locked period are frozen. Their results are skipped, not recalculated (`freeze` in `invoices.ts`).

## Checked result 5783.0920

The published gross profit case is the single reference value the client's workbook gave. The seed stores it as test case expected output `5783.092` (`db/seed.ts`), and the tests assert the stored decimal `5783.0920`:

| Where | What it checks |
| --- | --- |
| `formula/engine.test.ts` | Engine output for the case |
| `phase07.integration.test.ts`, `exchange.integration.test.ts`, `formula-studio.integration.test.ts` | The stored `current_calculations` value after write, import, export and equation version changes |
| `e2e/invoices.spec.ts`, `e2e/exchange.spec.ts` | The value `5783.092` visible in the invoice screens |

The display drops the trailing zero. The stored value keeps four decimals. 5783.0920 is a regression check for the engine. It is not a reported business total and appears on no dashboard.

## Consumers

| Consumer | Field read | Purpose |
| --- | --- | --- |
| `calculateRows` in `invoices.ts` (create, edit, import) and recalculation | All three | Computes and writes `current_calculations` (one row per invoice and field key) |
| `formula-admin.ts` | Peers of the invoice | Equation Studio preview and version checks |
| `invoices.ts` list and detail | All three | Invoice ledger, filters and sorting by status |
| `invoices.ts` `invoiceMetrics` | `exception_status` | Status counts on the dashboard and Attention items (`attention.invoices.*`, `invoices.status.*`) |
| `finance/controls.ts` `syncFinanceExceptions` | `duplicate_count`, `calculated_gp` | Opens, reopens and resolves `finance_exceptions` records |
| `finance/controls.ts` `financiallyComplete` | `duplicate_count`, `calculated_gp` | Approval gate. Blocks approval of an incomplete or duplicate invoice, needs a note for negative gross profit |
| `finance/controls.ts` approval snapshot | All three, with formula version ids | Stored with each finance approval as `formulaVersions` and `resultSnapshot` |
| `exchange/service.ts` | All three | Export columns |
| `access.ts` and `invoices.ts` | `calculated_gp` | Hidden from viewers without `finance.gross_profit:read` |
| Dashboard finance cards (`finance.exceptions.detected` and `.resolved`) | Indirect | Count `finance_exceptions` rows, which `syncFinanceExceptions` derives from the equations |

## Gaps between the equations and their consumers

1. **Rules copied into SQL.** `syncFinanceExceptions` reads `duplicate_count` and `calculated_gp` from the stored results, but it re-implements the missing-lead and incomplete-costs conditions directly on the invoice columns, and labels them `EQ-FIN-STATUS-001` and `EQ-FIN-GP-001`. `financiallyComplete` repeats the checks in TypeScript. If the published expression changed in a new version, these copies would not follow. Today they match the published text.
2. **Exception severity.** Every exception is stored as `review`. The workbook's HIGH and CHECK values were not recovered (`/finance/exceptions` says so).
3. **Dashboard counts are not gated by gross profit rights.** `invoiceMetrics` needs only `finance.invoices:read`. A viewer without `finance.gross_profit:read` cannot see gross profit values, but the NEGATIVE GP — REVIEW count still shows how many invoices have a negative result. No amount is exposed.
4. **Status labels are matched as text.** The dashboard looks up counts by the label string (for example `NEGATIVE GP — REVIEW`). The em dash is part of the published text. Changing the label in a future version breaks the lookup silently.
5. **Mixed currencies.** Gross profit subtracts raw column values. The equations carry no currency rule, and none was published.

## Unpublished and blocked

These are not calculated anywhere in PLU. They are blocked for the reason shown, not because they were forgotten.

| Topic | State | Blocker |
| --- | --- | --- |
| Chocolate line total, attachment and boxes-and-trays (EQ-FIN-CHOC) | Unpublished | Quantity and net sales are stored as imported and are not multiplied or added to invoice revenue. The source formulas stay unpublished |
| Target achievement | Unpublished | D10: reporting period pending approval. Targets are stored with versions and not scored |
| Order accuracy, follow-up, attendance and handover KPI scores, and weights | Unpublished | The sheets hold scores and weights, but no approved equation was recovered |
| Event availability and calendar status | Unpublished | Source formulas not recovered |
| Signoff action, day-25 assignment | Unpublished | Not source-approved |
| Payroll and commission | Out of scope | Not assigned to PLU |
| ERP price, stock, cost, payment and accounting totals | Out of scope | Owned by the ERP. A future contract may accept an authoritative external value as input. It would not overwrite the published equations |
| Revenue, profit and margin dashboard totals | Not published | No equation approves summing invoices into a total |
| Employee performance score | Not published | See `PLU_EMPLOYEE_PERFORMANCE_REGISTRY.md` |
| Currency conversion of estimated pipeline | Not published | No approved exchange-rate rule |

## Rules for adding an equation

1. Source the expression from an approved client document and record it in `OPEN_BUSINESS_DECISIONS.md` or the finance decision register first.
2. Add it through the Equation Studio as a draft. Publishing is a separate, versioned, permissioned action. Only the technical role may use the Studio (`PLU_OWNER_AND_SCORTECH_PERMISSIONS.md`).
3. Give it a test case with a value that comes from the client, like the 5783.0920 case.
4. List every consumer in this file before the equation reaches a dashboard.
5. Do not add a SQL or TypeScript copy of a rule. Read the stored result.
