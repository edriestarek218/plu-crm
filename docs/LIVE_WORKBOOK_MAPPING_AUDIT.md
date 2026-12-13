# CRM Data Mapping Audit — Finance Operations + Owner Finance & Payroll LIVE

Date: 2026-12-07

## A. Workbook analysis

### P&L — Finance Operations — LIVE.xlsx

| Worksheet | Visibility | Classification | Purpose |
|---|---|---|---|
| START HERE — Finance | Hidden | Instructions | Operating notes; completion-date vs cycle-date conflict (D10) |
| Finance Signoff — LIVE | Visible | Exception queue + local formulas | Signoff queue; mostly Google spill; app uses explicit approvals |
| Ososs Orders Import — LIVE | Hidden | Derived stack | QUERY/VSTACK of Flowers+Events; not a paste target |
| Ossos Flowers Import — LIVE | Visible | Transactional import | 427 real invoice rows |
| Ossos Events Import — LIVE | Visible | Transactional import | 17 real invoice rows |
| Ososs Chocolate Import — LIVE | Visible | Transactional product lines | ~169 real product rows among formula grid |
| Missing Invoice Control — LIVE | Visible | Reconciliation + external IMPORTRANGE | Expected invoices; external ledger blocked (D16) |

### P&L — Owner Finance & Payroll — LIVE.xlsx

| Worksheet | Visibility | Classification | Purpose |
|---|---|---|---|
| Owner Payroll — LIVE | Visible | Operational payroll entry | 325 employee-month shells; salaries blank in source |
| Owner Month-End — LIVE | Visible | Historical aggregates | Department month targets/revenue/variable pay |
| Import — Payroll Source | Visible | External IMPORTRANGE cache | No salary stored; blocked D16 |
| Import — Month-End Source | Visible | External IMPORTRANGE cache | Blocked D16 |
| Acceptance Test — Backend Payro | Hidden | Synthetic acceptance fixture | Do not import as production |
| Acceptance Test — Full Company | Hidden | Synthetic acceptance fixture | Do not import as production |

### Genuine vs non-genuine

| Source | Classification |
|---|---|
| Flowers/Events invoice A–J values | Confirmed business invoice extracts (eligible import) |
| Chocolate product rows with invoice+product | Reliably identifiable product lines |
| Owner payroll employee/dept/role/month | Master roster shells; salaries not present |
| Month-end Oct/Nov figures | Historical source aggregates (preserve, do not invent) |
| Acceptance tests | Synthetic fixtures only |
| IMPORTRANGE / DUMMYFUNCTION spills | Not genuine recoverable rows without external Google sheet |

## B. Mapping matrix (summary)

| Source Workbook | Worksheet | Source Field or Rule | Existing Implementation | Target Entity | Target Field | Mapping Status | Required Action |
|---|---|---|---|---|---|---|---|
| Finance Ops | Flowers/Events Import | A–O invoice + GP trio | Phase 07 ledger + EQ-FIN-DUP/GP/STATUS | sales_invoices / current_calculations | mapped columns | Fully Mapped | Import LIVE rows |
| Finance Ops | Orders Import | Stacked A–O | Same ledger view | sales_invoices | — | Fully Mapped | No second table |
| Finance Ops | Chocolate A–F | Product lines | chocolate_sales_lines | chocolate_sales_lines | A–F | Fully Mapped | Import + show |
| Finance Ops | Chocolate G | qty × net | line_total calculated | chocolate_sales_lines | line_total | Fully Mapped | Never feed invoice GP |
| Finance Ops | Chocolate H | box\|tray revenue | boxes_trays_revenue | chocolate_sales_lines | boxes_trays_revenue | Fully Mapped | English regex (D19) |
| Finance Ops | Missing Invoice | A–I expected | expected_invoices + reconciliation | expected_invoices | mapped | Partially Mapped | Quarantine unrecovered IMPORTRANGE |
| Finance Ops | Signoff | Review/approve | finance_approvals | finance_approvals | actions | Partially Mapped | Day-25 cycle still blocked (D10) |
| Finance Ops | START HERE | Completion date rule | documented conflict | — | — | Requires Business Clarification | D10 |
| Owner | Payroll A–Q | Live EQ-PAY-002/003/004 | owner_payroll_rows + engine | owner_payroll_rows | all | Fully Mapped | Owner-only RBAC |
| Owner | Payroll H/I/K/L | Positional INDEX | keyed month+dept+employee | owner_payroll_rows | variable/lock fields | Incorrectly Mapped → Fixed | D18 relational key |
| Owner | Month-End A–N | Historical aggregates | owner_month_end_rows | owner_month_end_rows | all | Fully Mapped | Source provenance retained |
| Owner | Acceptance Backend | Conflicting gates | engine acceptance path | tests only | — | Conflicting Requirements | D17 documented |
| Owner | Import sources | IMPORTRANGE | quarantine | import_quarantine_rows | — | Missing external SoT | D16 |

Full field-level invoice/chocolate/expected traceability remains in `PHASE_07_FINANCE_TRACEABILITY.md`.

## C. Technical changes this cycle

- Migration `0017_owner_payroll_month_end.sql`
- Schema: `owner_payroll_rows`, `owner_month_end_rows`, `import_quarantine_rows`, chocolate `line_total` / `boxes_trays_revenue`
- Backend: `server/payroll/engine.ts`, `service.ts`, `migrate-live-workbooks.ts`
- Permissions: owner-only `owner.payroll` / `owner.month_end`
- UI: `/owner/payroll`, `/owner/month-end`; chocolate columns; nav links
- Tests: `server/payroll/engine.test.ts` (live + acceptance + chocolate)

## D. Decision resolutions applied

| ID | Resolution in this implementation |
|---|---|
| D17 | Live Owner Payroll formulas are operational authority. Acceptance formulas remain executable tests only. |
| D18 | Payroll identity is `period_month + department + employee_name`, not Excel row position. |
| D6 follow-up | Chocolate G/H calculated for chocolate module only; not published into invoice GP. |
| D16 | Unrecovered IMPORTRANGE rows go to quarantine; not invented. |

## E. Still blocked / clarification

- D10 payroll-cycle label vs financial completion date
- D11–D15 signoff priority / missing-invoice auto-approval text
- External Google spreadsheet `1VSU3Iz28EFcIzaTPBRuSmIKFReWHaFoRn4Q_MSvPKw8` not in `data/`
- Commission band publication beyond stored month-end source values
- No salaries existed in LIVE payroll sheet — shells imported without fabricating pay

## F. Operational commands

```bash
cd plu
docker compose up --build -d
cd web
npm install
npm run db:migrate
npm run db:seed
npm run migrate:live-workbooks          # dry-run
npm run migrate:live-workbooks:commit   # after dry-run review
npm test -- src/server/payroll/engine.test.ts
npm run dev
```

App URL (compose): http://localhost:3200  
Seed owner: `owner@plu.local` / `owner-plu-dev`
