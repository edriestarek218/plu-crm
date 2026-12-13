# 08 — Client Business Master Context

A self-contained briefing for a product architect who has never seen the client's spreadsheets. It summarises how Petals & Leaves runs today, what the CRM (PLU) must do, and what is still undecided. Detail and evidence are in `01`–`07` of this folder; this document stands alone.

## 1. The business

**Petals & Leaves** is a Cairo flower and events company with two revenue departments and a shared back office:

- **Flowers** — retail and corporate flower orders (shop "gallery" and "workstation" counters, website/app/InstaShop orders, WhatsApp/Instagram/phone orders), add-ons (chocolate, premium chocolate, toppers/balloons, partner "collaboration gifts"). Four sellers: Radwa, Mai, Abd El Rahman, Adham (joined 26 Oct 2026). Nov-2026 department target EGP 750,000; individual targets 250k/250k/250k/150k.
- **Events** — weddings, engagements, corporate and hotel events, internal or at external venues. Three sellers: Aya (also Events Manager), Ethar, Malak (also owns partner coordination). Nov-2026 department target EGP 650,000; individual 240k/240k/170k.
- **Back office** — Operations (Mohamed Amin, Operations Manager, approves Flowers), Finance (Amr, Finance/Accounting Head), Production & Floristry (Ahmed Halaby + 7 florists/helpers), Marketing/Media/PR (Salma + Mostafa Amin, Youssef, Shahd, Sama, Menna, Eyad), Warehouse (Osama), the Owner, and a workbook administrator (Marwa).
- **External systems** — *Ossos* issues invoices (`#INV-26-####`) and exports orders with cost and provisional profit; WooCommerce powers the website; Meta/Google/TikTok ads.

25 employees are on payroll (roster in `04` §1). Payroll and incentives run on a **26th→25th cycle** (Oct-2026 exceptionally 1–25 Oct; Nov-2026 = 26 Oct–25 Nov), accounting stays on calendar months. Finance review by the 28th, owner review by the 30th/31st, transfer on the 1st.

## 2. How work flows today (Google Sheets, since the 13 Oct 2026 "cutover")

1. **A seller registers every genuine lead in a private Google Sheet** that only the seller and the owner can open. Flowers lead ids are `FL-RAD-00001`-style per seller; Events private leads `EV-AYA-…`; ids come from a registry and are never reused. The seller records channel, what the customer said about how they found the company, client, phone, next follow-up date, event date (Events), notes, and later the Ossos invoice digits, order date and order value (which the system labels "Sales — unverified"). Flowers sellers also tick four add-on flags (chocolate, premium chocolate, toppers, collaboration gift) and the order type (Paid Sale / PR / Complimentary).
2. **Central Events leads** (enquiries that reach the company rather than a seller) are typed by Aya into the central Events workbook, which assigns a Sales Owner by **round-robin** (Aya → Ethar → Malak). The lead appears in that seller's private file as an "assigned lead"; the seller updates it through a write-back tab and the central file merges the seller's values over its own.
3. **Follow-ups are an append-only log** (due, completed, method, outcome, next due, evidence). Queues show each seller what is due/overdue; a manager list shows leads that have no follow-up date at all.
4. **Flowers sellers get daily tasks.** Mohamed keeps a shift roster (morning/afternoon/night/long shifts, who is at the gallery vs workstation) and a list of 15 task standards with targets (e.g. offer chocolate, upload gallery photos, collect Google review, identify repeat customers and offer subscriptions). A formula explodes roster × standards into per-seller daily tasks; the seller records actual/applicable quantities or compliance; the system scores them; Mohamed rules on disputes (e.g. approved late arrival).
5. **Events operations** add: a handover/closure record per event (100 % payment, readiness, handover, closure on time, client feedback, Google-review link), a **date-change control** (request → conflict check against other won events on that date → Aya approval → calendar updated → confirmed), and an **incident log** (type, severity, preventable, substantiated; Major caps the operations KPI at 70 %, Critical at 0 %, only when manager-verified).
6. **Managers keep exception logs, not approval lists.** Mohamed, Aya, Ahmed (in Arabic), Osama, Salma and Amr each have a single monthly log of positive/negative/neutral records about employees and operations, plus a monthly confirmation that the review is complete. Approval of records is implicit: Mohamed is the sole Flowers operational approver, Aya the Events approver; Finance never approves KPIs; the owner approves everything final.
7. **Finance verifies money.** Amr pastes the Ossos order export (invoice, lead id, date, subtotal, discount, delivery charge, amount, cost, provisional profit, customer id) into the Finance workbook and types actual delivery and other direct expenses. Formulas compute GP and an exception (`READY`, `MISSING LEAD ID`, `DUPLICATE INVOICE`, `INCOMPLETE DIRECT COSTS`, `NEGATIVE GP — REVIEW`). A reviewed upload **is** the finance approval; only mismatches between sales and Ossos (missing invoice, lead-id mismatch, revenue mismatch) go to a signoff queue where Amr records a resolution and `Finance Reviewed? = Yes`. Chocolate lines are imported separately for the chocolate KPI.
8. **Manager Controls (owner + administrator only) is the engine.** It joins seller records with finance records into a verification chain (`SELLER ENTRY → MANAGER VERIFIED → FINANCE VERIFIED → FINANCIALLY COMPLETED`), computes department and individual achievement, **sales commission** (commissionable GP = max(0, GP) of financially completed orders × band: Flowers 0 / 0.50 / 0.65 / 0.80 / 1.00 / 1.25 %, Events 0 / 0.75 / 1.00 / 1.25 / 1.50 / 1.75 % at <80 / 80 / 90 / 100 / 110 / 120 % of target), **sales KPI scores** (Flowers: revenue, high-value orders ≥10K, chocolate/add-on rates, after-sales feedback & review links, follow-up compliance, order accuracy, attendance; Events: revenue, GP %, AOV, self-generated opportunities, external-venue growth, follow-up, operations, client experience), and **backend KPI bonuses** for the 18 non-sales staff plus the management matrices of Aya (Events Manager) and Malak (Partner Coordination) (13 role matrices with weights and 70–120 % thresholds; reviewer enters evidence monthly, owner approves; bonus = base 1,500/750/500/300 EGP × multiplier 0–1.2). It also holds the roster, the payroll cycle calendar, closed-month locks and a correction log.
9. **The owner pays.** An owner-only workbook receives variable pay and bonus per employee, the owner types salary, additions and deductions, and final payroll = max(0, salary + additions − deductions + variable pay + bonus) only when the month is locked and incentives verified; transfer date and reference are recorded. **No salary figure exists anywhere else.**
10. **Marketing** receives every lead's id, channel, source note, campaign id and owner (no money), triages acquisition evidence, and is building a verified-source registry; campaign spend is verified by Finance; the team tracks deliverables and PR opportunities. Attribution is "NOT READY" for go-live.
11. **Partner gifts**: when a Flowers seller ticks "Collaboration Gift Attached", Malak opens a Partner Control row (invoice, partner, item), Amr ticks finance handover and reconciliation, Osama ticks warehouse handover; the row auto-closes at month end when all steps are done.

Manuals (13 Oct 2026, bilingual) fix the ground rules: use LIVE files only; never edit formula/auto fields, correct the source; DD/MM/YYYY dates; MMM-YYYY months; Lead ID and Invoice No. are the only cross-links; Sales never sees GP/commission/payroll; Finance never changes Sales flags; Marketing never overwrites Sales source notes; 100 % = the job standard, 110/120 % only for documented exceptional results approved by the owner.

## 3. What the CRM must become

The spreadsheets implement one logical system with **seven authoritative stores** and ~60 derived views. The CRM should implement the stores and compute the views:

| Store | Content | Writers |
| --- | --- | --- |
| Leads (+ follow-ups, notes, contact history, Events closure) | one record per lead with department-specific fields, permanent id, owner, origin (private/central), status vocabulary | sellers; Events manager for central intake |
| Invoices / orders (Ossos import + Finance costs + GP + exceptions + approvals) | per invoice, linked to lead by invoice number | Finance |
| Operations (exception logs, incidents, date changes, shift roster, task standards, generated seller tasks & rulings, production assignments & shift checks, partner control) | per department | managers; sellers for task outcomes |
| Performance (KPI matrices with versions/thresholds, monthly evidence & review, scores, completeness) | per role × employee × cycle | reviewers, owner |
| Compensation rules & results (targets, ramp, commission bands, reward bands, backend bases) | owner-maintained settings + cycle results | owner, system |
| Month-end & payroll (owner-only) | department results, sign-offs, lock, corrections, payroll rows | owner |
| Marketing (attribution queue, verified source, campaigns & spend, PR, deliverables) | | Salma & team, Finance for spend |

Design rules that follow from the files: role-based workspaces, **no per-employee pages or tables** (every private file is the same schema filtered by owner); records bound to user accounts, not names; invoice as the finance key and lead id as the sales key with explicit exception handling; append-only history; period = payroll cycle for incentives; salary visible to the owner only; ScorTech's technical configuration role kept separate from any business role the owner can delegate.

## 4. State of the PLU build (verified 2026-12-08, read-only)

PLU (Next.js + PostgreSQL/Drizzle, migrations 0000–0020) already has: invoice import with the exact Ossos exception formula and manual cost fields (verified by unit tests); finance exceptions/reconciliation/approval entities; incidents and date-change workflows with the sheet's cap and status rules (verified); owner payroll with the live formula set (verified); owner-only payroll grants and a hard-separated ScorTech technical role (verified); leads/follow-ups/tasks/customers with own/department/tenant scoping; multi-role accounts; KPI set versioning and scorecards; targets with approval.

Gaps against the client files (85 requirement rows: 9 fully verified, 10 implemented-unverified, 31 partial, 26 missing, 3 awaiting business approval, 1 blocked, rest historical/out of scope):

- Lead model lacks the Flowers add-on flags, order type, invoice digits, order date, evidence fields, Events field set, central round-robin and per-owner id prefixes.
- No exception logs, monthly confirmations, shift roster, task standards/generated tasks, production module, partner control, marketing module (beyond a read-only role).
- KPI sets and commission tiers were loaded from the **JD discussion draft** (3 Dec 2026), which contradicts the live `Payout Rules` and KPI engines; the owner must choose (Q-01, Q-06, Q-07 in `07`).
- Invoices are never assigned to a payroll cycle (`reportingPeriod` is null, decision D10/Q-16), so target achievement and commission previews cannot produce numbers yet.
- Month-end rows are imported history, not computed; no lock workflow, correction log or cycle calendar.
- Integration tests exist but were not executed in this pass; 57 unit tests pass.

## 5. Open decisions the owner must make before build completes

Top of the list (full set in `07`): current commission policy and KPI weights (draft vs live sheets); Malak's role; which date drives the payroll cycle; Nov-2026 roster (Shahd/Youssef, Menna, Adham, Dina, Seller 4); whether backend staff get logins; when employees see their computed incentive; subscription tracking; Flowers individual targets (900k) vs department target (750k); lock semantics; refund handling.

## 6. Sources that are missing

The newest "LIVE FINAL" manuals folder is empty; three manager log sheets (Osama, Salma, Amr), the marketing registry source sheet and a retired Events Central id are referenced but not exported; a "07 Individual Monthly Results" folder and a training pack named in earlier work do not exist in the export. Their structure is known from receiving sheets; their content was not assumed.

## 7. How this analysis was produced

All 87 files under `data/` were hashed and opened: 43 workbooks / 689 worksheets read programmatically (headers, formulas incl. Google-Sheets export wrappers, validations, conditional formats, comments, hidden states), 18 DOCX and 18 PDF read in full, archives and backups diffed against live files, IMPORTRANGE ids resolved to files, and the PLU source (`src/server/**`, routes, schema, migrations) inspected read-only, with DB-free unit tests executed for verification evidence. No application code or data was modified.
