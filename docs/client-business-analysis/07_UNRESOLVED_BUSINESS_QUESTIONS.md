# 07 — Unresolved Business Questions and Blockers

Questions that the client files answer inconsistently or not at all. None of them was resolved by assumption in `05`/`06`; each is tagged with where the conflict sits and what decision unblocks it. IDs Q-nn are referenced from the other deliverables; B-nn are source blockers from `01` §5.

## 1. Policy conflicts between the JD draft (D01) and the live workbooks

| ID | Question | Evidence A | Evidence B | Impact if unanswered |
| --- | --- | --- | --- | --- |
| Q-01 | **Which commission policy is current?** | W30 `Payout Rules`: % of *verified GP*, bands from 80 % (Flowers 0.5–1.25 %, Events 0.75–1.75 %) — the formulas that feed `Employee Payout Summary` and `Payroll Transfer` today | D01 (modified 3 Dec 2026): % of a *target commission amount*, tiers from 85 % (50–150 %), team-leader 50/50 split — "proposal" | PLU `/me/commission` currently implements D01's draft tiers; the live sheets implement GP bands. One must be retired |
| Q-02 | **Is Malak a Sales Team Leader?** | D01 lists her as Sales Team Leader over Ethar/Radwa/Mai | W30 `Employee Ownership Control`: "Events Seller / Partner Coordination Lead… From Nov onward she is not Flowers Sales Manager"; Launch Audit r4 "Malak has no Flowers approval duty"; W02 role label still "Flowers Sales Manager / Events Seller" | Determines her role template, visibility of Flowers leads and whether a team-commission exists ("no team commission", Launch Audit r17) |
| Q-03 | **Do sellers sell across both departments?** | D01 "selling across the portfolio" | Live files: Flowers sellers have only Flowers files; Events sellers only Events; Malak's Flowers file is overflow with no KPI | Decides whether department is a lead attribute or a user attribute |
| Q-04 | **Abd El Rahman's role** | D01: Operations team member, no approval authority | W07, W30: Flowers Salesperson with 250k target and commission | KPI matrix and target |
| Q-05 | **Who operationally approves Aya's own Events sales?** | D22: "Aya is the Events operational approver"; she is also a seller with a 240k target | No rule found for self-approval; owner review listed as her reviewer for the *manager* KPI only | Segregation-of-duties rule in approvals |
| Q-06 | **KPI weights for sales roles** | D01 Sales Executive 35/15/10/10/10/5/5/5/5 (loaded in PLU `draft-sets.ts`) | W30 `Flowers KPI Calculation` / `Events KPI Calculation` use different components (high-value, chocolate, self-generated, external growth, client experience…) | Which KPI set becomes "active" in `/performance/kpis` |
| Q-07 | **Target figures** | D01 illustrative: Malak 200k, Ethar 180k, Radwa 160k, Mai 160k | Live Nov-2026: Radwa/Mai/Abd 250k, Adham 150k, Aya/Malak 240k, Ethar 170k; dept Flowers 750k, Events 650k | Seed values for `sales_targets` |

## 2. Gaps and inconsistencies inside the live workbooks

| ID | Question | Evidence | Needed decision |
| --- | --- | --- | --- |
| Q-08 | Which incentive amounts may a manager see? | `Payroll Transfer` hides salary but shows `Sales Variable Pay`/`Backend Bonus` per employee; Manager Controls is owner + Marwa only, managers never open it | Define whether Mohamed/Aya see their team's commission/bonus amounts in the CRM |
| Q-09 | Should backend staff (florists, media, warehouse) have CRM logins? | Manuals: "do not need Manager Controls access"; evidence entered by reviewer | If yes: read-only own scorecard; if no: employees without accounts (supported) |
| Q-10 | When does an employee see their own computed commission/bonus? | Launch Audit r24 "payroll blocks retained… await Amr reviewed upload"; no sheet shows sellers their payout | Release point (after owner approval? after transfer?) |
| Q-11 | Can an employee see exception-log entries written about them? | `Manager Input — *` are hidden sheets; positive records exist (Radwa praise) | Visibility rule for positive/negative records |
| Q-12 | **Active roster for Nov-2026** | Launch Audit r21: Shahd/Youssef overlap unresolved; Menna "COVERED despite reported departure"; Adham on sick leave; "Seller 4" placeholder | Confirm employment dates before seeding users |
| Q-13 | Who is "Nour"? | Appears only in Marketing deliverable owner list; not in roster or payroll | Add or drop |
| Q-14 | **Subscription offer tracking** | Pre-cutover seller files had `Subscription Offered? / Subscription Interest / Subscription Next Action` + `Flowers Subscription Interest` sheet; dropped in live files; W04 `Task Standards` still has the "offer monthly subscriptions" task; W29 pipeline has "Flower Subscriptions" | Keep as lead fields, as a task only, or drop |
| Q-15 | **Individual vs department Flowers targets** | 250k + 250k + 250k + 150k = 900k; `Month-End Control` Flowers target 750k (Events sums correctly to 650k) | Confirm whether individual targets are deliberately stretched or Adham's ramp target is different |
| Q-16 | **Payroll-cycle date driver (D10)** | `Finance Signoff` uses Order/Reference Date with `DAY>25 → next month`; `Flowers Finance KPI Bridge` uses *Financial Completion Date*; `Payroll Cycle Control` text: "Flowers use the reviewed Ossos…" | Which date assigns an invoice to a cycle; also whether Events partial payments wait for 100 % payment (E2 scenario says pending) |
| Q-17 | **Finance approval semantics for exceptions** | Launch Audit r25: reviewed upload = approval; `Finance Signoff` still has `Finance Reviewed?` Yes/No per exception; `Manager Approval (Legacy — not required)` | Confirm: implicit approval for READY rows, explicit for exception rows only |
| Q-18 | Google-review KPI start | W15 `Events Extended KPI` note "Google review KPI starts when the salesperson…" (truncated); W03 `Google Review Link Sent Rate` present | Start date / rule |
| Q-19 | Attribution go-live | W28 `Go-Live = NOT READY`, "AWAITING REAL PER-LEAD PLATFORM EVIDENCE", CAC/ROAS "NOT LIVE" | Whether the CRM should wait for the registry design or implement the queue now |
| Q-20 | Profitability safeguard behaviour | `Month-End Control` 8 % / 7 % margin bands "Review prospectively if safeguard triggered" | Does a triggered safeguard block incentives, or only flag? |
| Q-21 | Month lock mechanics | Launch Audit r16: lock "does not dynamically freeze all seller/source rows", corrections via `Correction Log` | Which records become read-only at lock (leads? invoices? follow-ups?) |
| Q-22 | Pure-website orders | Flowers acceptance F1: "Pure Website order → Department only; no individual attribution"; `KPI Evidence` has `Pure Website` vs `Sales-Assisted Website` columns; website channel exists in lead entry | Rule for `Sales Assistance Evidence` to convert a website order into an attributable one |
| Q-23 | Partner Control trigger when the seller forgets the flag | D21: closure must not be corrected by changing the Sales lead "unless the original Sales entry itself was wrong" | Who may set the flag retroactively |
| Q-24 | Invoice formats outside `#INV-26-####` | Ethar's `#INV-CASH-26005`, `2536722`; Flowers `Order Type` PR/Complimentary have no invoice | Accept cash/PR references? Validation rule |
| Q-25 | Events partial payment and refunds | SANDBOX `Scenario Register`: "Refund/cancellation" NOT RUN; Launch Audit r6 "partially paid stays pending" | Refund handling in verified revenue/GP |
| Q-26 | Dina | Named as Flowers seller in 13 Oct manual; no file, roster or payroll row | Was she hired? |

## 3. Source blockers (cannot be resolved from the export)

| ID | Blocker | What is known | What is not | Action |
| --- | --- | --- | --- | --- |
| B-01 | `LIVE FINAL — 13 Oct 2026 — Revised Tab-by-Tab & Column-by-Column Manuals` folder empty | Folder exists; 13 Oct ARCHIVE-named docs contain a LIVE UPDATE block | Whether a later column-by-column manual changes any rule | Re-export from Drive |
| B-02 | `07 Individual Monthly Results` folder absent | Referenced by earlier discovery; monthly results live in W30/W02 | Whether a separate per-employee results file exists | Ask client |
| B-03 | `FINAL LIVE Activation Training Pack` absent | Launch Audit r18 says manuals need update | — | Ask client |
| B-04 | External Google Sheets: Osama log (`1WHnj…`), Salma log (`13c8O…`), Amr log (`18tw0…`), Marketing registry source (`1QW-…`), old Events Central (`1Ot3m…`) | Receiving-sheet headers (Date, Reference, Area, Employee/Owner, Record Type, Category, What happened, Action, Status, Evidence, System Ref; waste EGP) | Row contents, extra columns, validations | Export the three logs; confirm `1QW-…` identity; confirm `1Ot3m…` is retired |
| B-05 | Pre-cutover private/central IDs | Referenced only by archives/tests | — | None needed |
| B-06 | Dina's file | — | — | = Q-26 |
| B-07 | Ossos / WooCommerce | Export formats A:I and chocolate lines; invoice format | API availability, customer ids | Integration decision (outside CRM scope unless requested) |

## 4. Corrections to earlier PLU decision records

| Earlier record | Correction from this pass |
| --- | --- |
| D16 / MS-4 "`1VSU3…` not in `data/`" | It is `P&L — Manager Controls.xlsx`; its formulas are available. Signoff priority (D14), missing-invoice status list (D15), payroll/month-end sources are reconstructible |
| MS-8 "no `Finance Exceptions` sheet" | Exists in W30 (sheet 31, 52 rows) as a FILTER over `Finance Order GP Ledger` |
| D12 "type of signoff K and L" | W01 `Finance Signoff — LIVE`: L = `Finance Reviewed?` List(Yes, No) — confirmed. K is headed `Finance Resolution / Notes` but its validation is a **date** check (`DATEVALUE(K2)`), and the header comments (E1 "Date Amr reviewed…", F1 "verification source", G1 "notes", H1 "reviewer") belong to an older column layout. The sheet carries a stale validation; treat K as free-text notes and ask the client to confirm (added to Q-17) |
| D11 "fallback match by lead id" | Confirmed in formula; the lead-to-many-invoices concern stands (Q-24) |
| D13 "duplicate action text" | `Finance Signoff` exception vocabulary is `MISSING OSOSS INVOICE`, `MISSING OSOSS LEAD ID`, `LEAD ID MISMATCH`, `SALES / OSOSS REVENUE MISMATCH`; `Action Needed` texts: "Check Ossos upload/import; if invoice exists, upload/reconcile…", "Check Lead ID on the Ossos invoice/export…", "Compare Sales Lead ID vs Ossos Lead ID and identify the incorrect…", else "Review exception". No duplicate-specific branch exists in the client file either — D13 stays open |
| D14 "where is review priority defined" | `Review Priority` is computed in W30 `Finance Exceptions` (sheet 31) and imported; all 51 live rows show `HIGH`; the `CHECK` value appears only in cached dashboard cells. The band rule itself is still to be confirmed with Amr |
| MS-11 "no Adham in manuals" | Confirmed; Adham appears only in workbooks (joined 26 Oct 2026, after the 13 Oct manuals) |
| "Commission bands… not implemented. No payroll or month-end table was created" (`OPEN_BUSINESS_DECISIONS.md` last line) | Outdated: `owner_payroll_rows`, `owner_month_end_rows` exist (migration 0017) with live formulas; commission bands still not implemented (draft tiers only) |
