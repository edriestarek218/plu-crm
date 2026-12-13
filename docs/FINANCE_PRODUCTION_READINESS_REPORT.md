# PLU Finance — Production Readiness Report

Date: 2026-12-07  
Scope: Excel parity, live-data preservation, premium UX gaps, equations, exceptions/recon/signoff, tests

gstack routed verification to `/verify` (Windows skill binaries unavailable in this environment; tests run directly).

---

## 1. Excel → system parity matrix

| Requirement | Source | System status | Notes |
|---|---|---|---|
| Flowers/Events invoice ledger fields A–J + manual costs + calculated K/L/M | Ossos Import sheets | **Implemented** | Shared `/finance/invoices` ledger |
| Duplicate count (dept-scoped) | EQ-FIN-DUP-001 | **Implemented** | Published expression unchanged |
| Calculated GP = amount − materials − delivery − other; blank≠0 | EQ-FIN-GP-001 | **Implemented** | Unit tests cover blank vs zero |
| Exception priority DUP → lead → incomplete → negative → READY | EQ-FIN-STATUS-001 | **Implemented** | |
| Chocolate product lines separate; not in invoice GP | Chocolate sheet | **Implemented** | `/finance/chocolate`; G/H local |
| Expected invoices / missing control | Missing Invoice Control | **Partial → improved** | Manager approval treated as legacy |
| Reconciliation match + lead/amount mismatch | Missing control instructions | **Implemented** | Normalized `#` refs; states: missing/matched/ambiguous/lead_mismatch/amount_mismatch/resolved |
| Explicit finance approval (not READY/match) | START HERE / Signoff | **Implemented** | `/finance/signoff` + detail page |
| Financial completion date ≠ review date | START HERE / D10 | **Controlled pending** | Column exists; never auto-filled; UI labels pending |
| Owner payroll / month-end confidential | Owner workbook | **Implemented** | Backend grants `owner.payroll` / `owner.month_end` |
| Draft KPI commission bands | KPI Word doc | **Not activated** | Policy decision preserved |
| Finance Signoff Google spill (51 rows) | Signoff sheet | **Blocked (D16)** | External IMPORTRANGE; app uses explicit approvals instead |
| Day-25 payroll cycle label | Signoff N2 | **Blocked (D10)** | Conflicts with financial completion rule |
| Advanced table: full column resize/reorder/saved prefs | UX req | **Partial** | Search/filter/sort/page/column visibility/export filters work; resize/reorder/saved prefs still limited |
| Exchange multi-step import wizard polish | `/exchange` | **Partial** | Existing exchange pipeline retained; ledger upload still works |

---

## 2. Data discrepancies (exact causes)

Live DB verified 2026-12-07 (`plu` on `:5433`): **442 invoices** (425 Flowers + 17 Events), **437 expected**, **169 chocolate**, **38 open exceptions**, **0** financial completion dates.

| Discrepancy | Cause |
|---|---|
| Workbook 444 invoice source rows → CRM 442 | Flowers sheet has **2 in-file duplicate invoice numbers**. Canonical ledger stores unique `(department, invoice_number)`. |
| Duplicate #1 | `#INV-26-2292` appears at Flowers rows **14** and **426** (dup amount **4588**). |
| Duplicate #2 | `#INV-26-2261` appears at Flowers rows **34** and **428** (dup amount **3260**). |
| Naive Excel amount sum vs CRM | Counting both duplicate rows inflates the sum (~8148 delta vs unique ledger). CRM sum uses unique invoices. |
| Expected 441 recoverable → CRM 437 | Migration: **4** expected identities **already existed**; no silent drop of new unique keys. |
| Signoff “51 exception records” vs CRM | Google spill / IMPORTRANGE source not local (D16). Not imported. Explicit `finance_approvals` model used instead. |
| Duplicate evidence | In-file duplicates were counted during migration (`duplicates: 2`). EQ-FIN-DUP still flags same-number peers when both exist in the ledger; these two cases collapsed to one row each under unique identity. |

**Data preservation:** No truncate/reseed of production `sales_invoices` / expected / chocolate / payroll. Current counts unchanged after this upgrade pass.

---

## 3. Defects found → fixes implemented

| Defect | Fix |
|---|---|
| CSV/Excel export ignored query filters | `export/route.ts` + `excel/route.ts` pass `invoiceListQueryFromRequest` |
| Finance home cards lacked drill-down filters | Live flowers/events/missing/pending counts + filtered hrefs |
| No real invoice detail surface | `/finance/invoices/[id]` with revenue/cost/GP/exceptions/approvals/activity |
| `getInvoiceDetail` only scanned page 1 | Summary built from `current_calculations` for the id |
| Reconciliation ignored lead mismatch & `#` prefix | Normalize refs; set `lead_mismatch` / `amount_mismatch` |
| Missing exception categories | `lead_id_mismatch`, `revenue_mismatch`, `missing_ososs_invoice` synced after rebuild |
| Exceptions UI lacked invoice links / filters | Category/status filters + open invoice links |
| Signoff lacked pending/approved filter & completion clarity | Review chips + pending completion label |
| Toolbar export omitted sort params | Sort/dir included in export URLs |

---

## 4. Financial equation validation

Published expressions (unchanged; ScorTech-authorized):

- `EQ-FIN-DUP-001` — department-scoped count  
- `EQ-FIN-GP-001` — blank inputs → blank GP; `0` is valid  
- `EQ-FIN-STATUS-001` — workbook priority order  

**Test results:** `src/server/formula/engine.test.ts` — **13/13 passed** (includes blank≠zero, zero costs, duplicate priority, cross-department non-duplicate, Excel residue `5783.0920`).

---

## 5. UI interactions completed

- Finance home metric cards → filtered destinations  
- Invoice ledger Details → detail page  
- Detail: edit costs, review/approve, CRM lead link when authorized  
- Exceptions: filter, assign, resolve (does not approve), open invoice  
- Reconciliation: state filter, side-by-side expected vs Ossos, resolve, open invoice, rebuild scan  
- Signoff: pending/approved filters, open details, explicit review actions  
- Export CSV/Excel respects active ledger filters  

---

## 6. API / server changes

- `financeOverview` — flowers, events, missingExpected, pendingApprovals  
- `listExceptions` — joins invoice/expected; `open` includes reopened  
- `listReconciliationDetailed` — expected + invoice side-by-side  
- `rebuildReconciliation` — normalized matching + lead/amount states + exception sync  
- `syncFinanceExceptions` — recon-derived categories  
- `getInvoiceDetail` — reliable per-id summary  
- `invoiceListQueryFromRequest` / `normalizeInvoiceRef` helper  
- `saveCostsAction` — optional `returnTo`  

No destructive migrations in this pass. Existing `financial_completion_on` column remains unused as pending evidence field (policy).

---

## 7. Modified files (this pass)

- `web/src/server/finance/controls.ts`
- `web/src/server/finance/export-query.ts`
- `web/src/server/finance/export-query.test.ts`
- `web/src/server/invoices.ts`
- `web/src/server/phase07.integration.test.ts`
- `web/src/app/actions.ts`
- `web/src/app/(app)/finance/page.tsx`
- `web/src/app/(app)/finance/exceptions/page.tsx`
- `web/src/app/(app)/finance/reconciliation/page.tsx`
- `web/src/app/(app)/finance/signoff/page.tsx`
- `web/src/app/(app)/finance/invoices/[id]/page.tsx` (new)
- `web/src/app/(app)/finance/invoices/export/route.ts`
- `web/src/app/(app)/finance/invoices/excel/route.ts`
- `web/src/app/(app)/finance/invoices/invoice-grid.tsx`
- `web/src/components/invoice-toolbar.tsx`
- `web/src/scripts/find-finance-dups.ts` (diagnostic)
- `docs/FINANCE_PRODUCTION_READINESS_REPORT.md` (this file)

---

## 8. Test commands and results

```bash
cd plu/web
$env:DATABASE_URL="postgresql://plu:plu-dev-password@localhost:5433/plu_test"
npm test -- --run src/server/phase07.integration.test.ts src/server/formula/engine.test.ts src/server/finance/export-query.test.ts src/server/payroll/engine.test.ts
```

**Result: 4 files, 30 tests passed** (phase07 includes lead_mismatch + missing_ososs exception assertions).

---

## 9. Remaining blockers / policy decisions

1. **D10** — Do not invent day-25 period assignment; financial completion stays pending without evidence.  
2. **D16** — Finance Signoff Google spill and other IMPORTRANGE caches not locally recoverable.  
3. **Duplicate source rows** `#INV-26-2292` / `#INV-26-2261` — unique ledger kept one row each; confirm with Finance whether quarantine/exception rows should retain the second source payload permanently.  
4. **KPI Word doc** — draft only; do not publish commission bands.  
5. **Advanced grid** — column resize/reorder + persisted user prefs still incomplete.  
6. **Salaries** — owner payroll shells remain blank until owner enters values.  

---

## 10. Verification notes

- Live org counts preserved after changes (442 / 437 / 169) while Postgres was available.  
- KPI commission policy not activated.  
- Automated tests passed against `plu_test`.  
- Browser screenshots blocked at end of run: Docker Desktop failed to start (`connect ECONNREFUSED :5433`). Restart Docker, then capture `/finance`, `/finance/invoices`, `/finance/exceptions`, `/finance/reconciliation`, `/finance/signoff`, and an invoice detail URL.  
- Login: `finance@plu.local` / `finance-plu-dev`.  
