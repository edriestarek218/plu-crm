# PLU client requirements coverage

Date: 2026-12-04. Scope: `plu/` (application) and `flower/data/` (client Drive export).

This file lists what the client's workbooks and manuals ask for, what PLU does today, and what is left. It is written only from files that were read in this pass. It does not add requirements. Where the evidence is incomplete the cell says **Pending**.

## 1. Method and evidence rules

| Rule | Detail |
| --- | --- |
| Evidence read | `data/reports/inventory.md`, `plu/audit-raw/phase00_operational.txt`, `plu/audit-raw/manuals/*.txt` (13 Oct 2026 DOCX extracts), and the docs listed in section 8 |
| Workbooks | Sheet names, header rows and formula counts come from `plu/audit-raw/phase00_operational.txt` and `plu/docs/WORKBOOK_INVENTORY.md`. The `.xlsx` files were not re-opened in this pass |
| Code | Status is taken from `plu/web/src`, `plu/web/drizzle` and the phase records. Paths are cited per row |
| Tests | "Verified" means a phase record documents a passing test or browser run for that behavior. No tests were re-run in this pass. The working tree has uncommitted redesign changes that were not re-verified (see `PLU_COMPLETE_PRODUCT_AUDIT.md`) |
| Not inferred | If no document or code names a field, rule or page, it is listed as a gap, not as a requirement |

### Classification legend

| Class | Meaning |
| --- | --- |
| Original client requirement | Stated in a client workbook sheet/column/formula or a 13 Oct 2026 manual |
| Standard CRM | Normal CRM capability that the workbooks do not describe in those words |
| ScorTech enhancement | Proposed or built by the product team beyond the workbooks (for example Equation Studio, Data Exchange) |
| Production engineering | Security, reliability, performance or operations work with no workbook source |
| ERP responsibility | Owned by the ERP per `plu/docs/CRM_ERP_OWNERSHIP_MATRIX.md` |
| Optional | Mentioned as a possibility, not required by any source |
| Unnecessary duplication | The workbook repeats the same data in another sheet or file. PLU keeps one record |
| Pending client confirmation | Source conflict or missing source. A decision is recorded as open |

Implementation status words used in the tables: **Implemented and verified**, **Implemented, not independently verified**, **Partial**, **Stored only** (data kept, no rule), **Blocked**, **Not started**.

## 2. Source inventory

`data/reports/inventory.md` (generated 2026-12-01, metadata only) lists 79 files, 24.9 MB: 43 xlsx, 17 docx, 18 pdf, 1 json. By area: Flowers Sales Operations 12, Events Sales Operations 13, Marketing 1, Partner Control 1, Manager Controls 6, Master Owner & Finance 2, FINAL Bilingual Manuals 35, Individual Seller Input — Private 8, root 1. It reports 0 exact duplicate groups. That report is metadata only, and its `Next step` section says content profiling needed a recorded owner approval.

`plu/audit-raw/phase00_operational.txt` covers 19 non-archive candidate workbooks: 269 sheets, 148 hidden and 121 visible.

| Workbook (non-archive) | Sheets | Notes |
| --- | ---: | --- |
| `P&L — Finance Operations — LIVE.xlsx` | 7 | Formula-audited in full |
| `P&L — Owner Finance & Payroll — LIVE.xlsx` | 6 | Formula-audited. Payroll blocked |
| `P&L — Flowers Sales Operations — LIVE.xlsx` | 22 | Structure inventoried. Phase 09 traceability read it |
| `P&L — Events Sales Operations — NEW.xlsx` | 32 | Structure inventoried. Phase 09 traceability read it |
| `P&L — Marketing Operations.xlsx` | 23 | Structure inventoried. No page |
| `P&L — Partner Control.xlsx` | 2 | Structure inventoried. No page |
| `P&L — Manager Controls.xlsx` | 85 | Structure inventoried. No page |
| `P&L — Mohamed — Monthly Operations Input.xlsx` | 7 | Flowers manager input |
| `P&L — Aya — Monthly Operations Input.xlsx` | 4 | Events manager input |
| `P&L — Ahmed Halaby — سجل التشغيل الشهري.xlsx` | 5 | Arabic production log |
| Flowers private seller files (Abd El Rahman, Adham, Mai, Radwa, Malak) and Events private seller files (Aya, Ethar, Malak) | 7–11 each | Private views of the same leads |
| `PRIVATE TEMPLATE — Flowers Seller 4.xlsx` | 6 | Template |

Archive, backup, recovery, sandbox, TEST ONLY and DO NOT USE files are history or fixtures, not requirements (`PHASE_00_DISCOVERY.md`, "Source authority"). The 13 Oct 2026 Common manual says the same.

Workbook-level totals recorded by Phase 01 and Phase 02A (`PHASE_02A_DATASET_AND_FORMULA_CATALOG.md`): 689 worksheets, 204 distinct titles, 833,934 formula cells, 961 formula skeletons, 32 named business equations, 3 published equations, 18 unique business datasets, 12 workflows.

## 3. Missing sources

These were requested or referenced and are not in the workspace. Nothing was invented for them.

| ID | Missing source | Evidence | Consequence |
| --- | --- | --- | --- |
| MS-1 | `07 Individual Monthly Results` folder | `PHASE_00_DISCOVERY.md` P0-1, "Documents that are not in this workspace". `data/` has folders 01 to 06, FINAL Bilingual Manuals, Individual Seller Input — Private and an empty LIVE FINAL shell (MS-2). There is no `07` folder | Individual monthly results dataset is undefined. `PHASE_02A` marks "Monthly results: Not designed". Monthly figures that exist live inside Manager Controls, seller files and the owner workbook |
| MS-2 | `LIVE FINAL — 13 Oct 2026 — Revised Tab-by-Tab & Column-by-Column Manuals` (incomplete export) | `data/LIVE FINAL — 13 Oct 2026 — Revised Tab-by-Tab & Column-by-Column Manuals-20261129T172341Z-1-001/` exists. It holds one nested folder of the same name and 0 files, checked in this pass. `PHASE_00_DISCOVERY.md` says "No folder", which is not exact: the folder shell is present and empty. `data/reports/inventory.md` lists no file from it. `PHASE_00` P0-4: every manual filename in `FINAL Bilingual Manuals` says ARCHIVE | Column-by-column manual detail is read only from the tables inside the 13 Oct archive-named DOCX files. A newer LIVE FINAL set is not available. The Drive export needs to be repeated |
| MS-3 | `FINAL LIVE Activation Training Pack` | Same section | No training content to trace |
| MS-4 | Live Google spreadsheet `1VSU3Iz28EFcIzaTPBRuSmIKFReWHaFoRn4Q_MSvPKw8` | `WORKBOOK_INVENTORY.md`, `CROSS_WORKBOOK_INTEGRATION.md`, decision D16. Tabs: Finance Exceptions, Import - Flowers Central, Import - Events Central, Finance Order GP Ledger, Manager Approval — LIVE, Payroll Transfer, Month-End Control | Signoff, missing-invoice control, payroll and month-end cannot be rebuilt from formulas. Only cached `IFERROR(__xludf.DUMMYFUNCTION(...))` values exist |
| MS-5 | Other Google spreadsheets referenced by `IMPORTRANGE` in Flowers LIVE (`Import - Marketing`, `CONNECT PRIVATE FILES`) and Events NEW | `phase00_operational.txt` (rows with `importrange`), `PHASE_09_SOURCE_TRACEABILITY.md` "Archived bilingual manuals remain superseded. External spreadsheets ... were not in the local data folder" | Cross-workbook feeds are unrecovered |
| MS-6 | `P&L — Finance Operations — LIVE(1).xlsx` | `WORKBOOK_COVERAGE_MATRIX.md` ("`LIVE(1).xlsx` was not found") | Reconfirmation used the single `LIVE.xlsx` |
| MS-7 | Sheets named Finance Order GP Ledger and Manager Approval — LIVE inside the Finance workbook | `PHASE_07_FINANCE_TRACEABILITY.md` header. They exist only in Manager Controls (`phase00_operational.txt`) and as external imports in Finance | Finance copies are external |
| MS-8 | A named sheet "Finance Exceptions" in Finance Operations LIVE | `PHASE_07_FINANCE_TRACEABILITY.md`: there is no worksheet by that name there. A 52-row `Finance Exceptions` sheet exists in Manager Controls (`phase00_operational.txt`) | Priority values HIGH and CHECK exist only as cached values (D14) |
| MS-9 | Incomplete or archive-named "LIVE FINAL" manuals | All eight 13 Oct manuals in `plu/audit-raw/manuals/` are `ARCHIVE_` files. The Events 13 Oct DOCX marked "superseded" was not used | Manual rules are the newest present, not confirmed as the final LIVE set |
| MS-10 | Customer master sheet | `PHASE_00` P0-7. Client name is free text. Phone / WhatsApp is an AUTO column on follow-up | No source defines customer identity beyond Lead ID and Invoice / Order No. |
| MS-11 | Seller roster for Flowers | `PHASE_00` P0-2. Manual names Radwa, Mai, Abd El Rahman and Dina. Files exist for Radwa, Mai, Abd El Rahman, Adham, Malak. No Dina workbook | Roster not settled |
| MS-12 | Real client data in the application | `PHASE_04_COMPLETE_CRM.md`: real customer files were not imported. Review database `plu` has 0 invoices, customers, leads | Parity of PLU against live data is not demonstrated beyond the synthetic fixture and the audit-time workbook parity (`TEST_RESULTS.md`) |
| MS-13 | Files in `Individual Seller Input — Private` | `inventory.md`: 8 files, all `marked_private`. Names show 6 pre-cutover archives, 1 template, 1 TEST ONLY dummy | The live private seller files are in `02 Flowers Sales Operations` and `03 Events Sales Operations` subfolders, not in this folder |

## 4. Coverage by requirement area

Columns: ID, source (document, worksheet, column or cell), business purpose, current implementation, remaining gap, classification.

### 4.1 Flowers Sales Operations

Sources: `P&L — Flowers Sales Operations — LIVE.xlsx` (22 sheets), private seller files, `02_Flowers_Sales_Manual_Bilingual` (13 Oct).

| ID | Source | Business purpose | Current implementation | Remaining gap | Class |
| --- | --- | --- | --- | --- | --- |
| FL-1 | Sales Lead Entry A:N (Lead ID, Created Date, Entry Channel, Discovery / Source Note, Campaign ID, Client / Contact, Salesperson, Lead Status, Next Follow-up Due, Invoice / Order No., Lost Reason, Sales Assistance Evidence, Google Review Evidence, Notes). Seller `Lead Entry` has 23 columns including Order Date, Chocolate / Premium Chocolate / Toppers-Balloons / Collaboration Gift Attached?, Transaction / Order Value EGP | Register every genuine lead. One Lead ID is one master lead | Partial. `leads` table with business id `LD-#####`, imported lead id, source, tags, priority, estimated value, department, owner. `web/src/server/crm/leads.ts`, `web/src/server/db/schema.ts`, routes `/crm/leads`, `/crm/leads/new`, `/crm/leads/[id]`. Verified in `PHASE_04_COMPLETE_CRM.md` (Vitest, Playwright) | Workbook-specific fields (Entry Channel list, Campaign ID, the four attachment flags, Google Review evidence, Sales Assistance evidence) are not configured. A code search for those labels in `web/src/server` returns nothing. Column Manager can add them (`web/src/server/datasets/capabilities.ts`), but no source records that it was done | Original client requirement |
| FL-2 | Lead Tracker G Qualification Status, H Lead Status, Close Date | Track stage and close | Partial. Default pipeline stages New, In progress, Proposal, Won, Lost with stage history and mandatory reason on Lost. `PHASE_04` states these are a CRM default, not client policy | Client stage list not recovered. Qualification Status has no field. Close Date is not a field (stage event timestamps only) | Pending client confirmation |
| FL-3 | Follow-up Log (15 cols: Lead ID, Department, Salesperson, Due, Completed, On Time?, Outcome, Next Follow-up Due, Evidence Reference, Notes, Task Status, AUTO columns). Seller `Follow-up Log` (11 cols) | Append-only follow-up history. A new contact adds a row | Implemented and verified for append-only rows: `follow_ups`, `web/src/server/crm/work.ts` `recordFollowUp`, `/crm/follow-ups`. Phase 04 Playwright records two follow-ups | `On Time?`, alert and Action Required AUTO columns are not republished (`PHASE_09_SOURCE_TRACEABILITY.md`). No dedicated Evidence Reference column is documented | Original client requirement |
| FL-4 | Lead Tracker L Net Revenue, M Actual GP, N Website Attribution, Finance Verified? | Show verified revenue and GP per lead | Partial by design. Net revenue and GP stay finance inputs. An invoice never moves a lead to Won (`FINANCE_BUSINESS_DECISION_REGISTER.md` F-APP-8). Invoice references link through `document_references` (`web/src/server/crm/documents.ts`) and are hidden without `finance.invoices:read` | Website Attribution (Pure Website / Sales-Assisted) not modelled. Finance Verified? is not shown on the lead | Original client requirement |
| FL-5 | Lead Entry H "Ossos Invoice No. digits only" displays `#INV-26-####`; Manual: Lead ID and Invoice / Order No. are the main links | Link sales, finance, manager controls | Implemented, Phase 09 test result not recorded. `external_order_refs` (migration `0012_phase09.sql`), `web/src/server/sales/operations.ts`, `/sales/orders`. Status stays `requested` until the caller marks the response authoritative | `PHASE_09_SALES_OPERATIONS.md` has no Vitest or Playwright result line. `docs/integration/INTEGRATION_TEST_PLAN.md` lists the tests. Run result is Pending | Original client requirement |
| FL-6 | Private seller files (Radwa, Mai, Abd El Rahman, Adham, Malak, template). `CONNECT PRIVATE FILES`, `Private Lead Feed` (38 cols), `Private Follow-up Feed`, `Seller Feed`, `IMPORT — Mai`, `IMPORT - Malak` | Seller sees own work. Central file consolidates | Seller visibility is "assigned only" by role scope (`PHASE_04`, `ROLE_PERMISSION_MATRIX.md`). The feeds are intentionally not copied: one lead, one follow-up history (`PHASE_00`) | Private files not imported. Roster conflict MS-11 | Unnecessary duplication (feeds). Pending client confirmation (roster) |
| FL-7 | Mohamed Monthly Operations Input: Monthly Operations Log (28 cols), Daily Sales Task Assignment, Missing Follow-up — LIVE, Seller Task Exceptions, Task Standards, Seller Task Feed — LIVE. Seller `My Shift Tasks` (23 cols, Task Key AUTO, Date, Shift, Area, Task, Measure), `Task Detail Feed`, `Follow-up Queue — AUTO` | Daily task standards and missing follow-up detection | Partial. Generic `tasks` (`createTask`, `completeTask`, `/crm/tasks`). Verified in Phase 04 Playwright | Shift, area, measure, task standards, daily assignment and missing-follow-up detection are not modelled. `PHASE_09` covers evidence storage only | Original client requirement |
| FL-8 | Order Accuracy Log (18 cols), Order Accuracy KPI | Count sales-responsibility errors | Partial. Evidence types stored in `operational_evidence`, `/sales/evidence`, `reviewEvidence`. No score | Scores unpublished. Cost impact and refund fields deliberately kept out of the sales form (`PHASE_09_SOURCE_TRACEABILITY.md`) | Original client requirement |
| FL-9 | KPI Evidence (23 cols), Follow-up KPI, Attendance & Handover KPI | Monthly sales KPI inputs | Not started as scores. `PHASE_09_SOURCE_TRACEABILITY.md`: "Weights and rates are not approved equations." Open item S1 in `docs/integration/OPEN_DECISIONS.md` | KPI equations unpublished | Pending client confirmation |
| FL-10 | Flowers Follow-up Action Queue (8 cols), Follow-up Queue — AUTO | Daily follow-up worklists | Implemented as list views on `/crm/follow-ups` and `/crm/tasks` (`listFollowUps`, `listTasks` with a `view` parameter) | None recorded | Standard CRM |
| FL-11 | Import - Marketing, Import - Manager Controls, Finance & Approval Input | Pull other workbooks into the sales file | Not copied. Finance approval is the Phase 07 workspace. No second approval engine | None | Unnecessary duplication |
| FL-12 | `PRIVATE — Flowers — Malak.xlsx` hidden sheet `Flowers Subscription Interest` (Lead ID, Assigned Salesperson, Offered?, Interest, Next Action) | Track refill / subscription interest from follow-ups | Not started. No doc maps this sheet | Pending | Pending client confirmation |
| FL-13 | Manual: "Malak ... has no individual Flowers target/KPI" | Do not assign Flowers targets to Malak | Targets are stored per employee or department only when a person enters them (`sales_targets`, `/sales/targets`). No rule blocks a Malak flowers target | Rule not enforced | Original client requirement |

### 4.2 Events Sales Operations

Sources: `P&L — Events Sales Operations — NEW.xlsx` (32 sheets), seller files Aya, Ethar, Malak, `P&L — Aya — Monthly Operations Input.xlsx`, `03_Events_Sales_Manual_Bilingual`.

| ID | Source | Business purpose | Current implementation | Remaining gap | Class |
| --- | --- | --- | --- | --- | --- |
| EV-1 | Events Lead Entry (23 cols), Lead Tracker (28 cols), Effective Central Leads, My Leads, Assigned Leads, Assigned Lead Updates | Private or centrally created leads, assigned by Sales Owner | Partial. Same `leads` table filtered by the Events department. Assignment through `updateLead` (owner grant `crm.leads:assign`) | No Sales Owner versus Execution Owner fields. A code search for those terms returns nothing, while the manual says "use the correct Sales Owner and Execution Owner" | Original client requirement |
| EV-2 | Events Follow-up, Follow-up Entry, Follow-up Log, Contact History — ENTRY / ALL, Quick Notes — by Lead ID | Preserve contact history | Partial. `follow_ups`, customer notes (`addNote` in `web/src/server/crm/customers.ts`), internal notes (`addInternalNote` in `web/src/server/crm/tickets.ts`) | Quick Notes keyed by Lead ID attach to the customer, not the lead (no lead-note function found in `server/crm/leads.ts`) | Original client requirement |
| EV-3 | Event Handover & Closure (16 cols), Event Closure (17 cols), Private Event Closure Feed | Closure evidence per event | Partial. `operational_handovers` (pending or complete plus note), `/sales/handover`, `recordHandover` | "Payment confirmed" is not a payment engine. Closure column set is not mapped one for one | Original client requirement |
| EV-4 | Event Date Change Control (15 cols), Aya `Date Change Control` (17 cols) | Control and approve date changes | Partial. A request can be recorded as evidence (`PHASE_09_SOURCE_TRACEABILITY.md`) | No calendar or approval engine. Person-named approval columns are not roles (S2) | Pending client confirmation |
| EV-5 | Operational Incident Log (15 cols) | Client incident evidence | Partial. Evidence with review outcome. Not a ticket (`PHASE_00` P0-8) | Automatic KPI caps unpublished | Original client requirement |
| EV-6 | KPI Evidence, Operations KPI, Events Extended KPI, Follow-up KPI | Events KPI | Not started as scores (S1) | Unpublished | Pending client confirmation |
| EV-7 | Event Selector LIVE, Aya Event Selector Feed | Unknown purpose beyond the sheet names | No document maps these sheets | Pending analysis | Pending client confirmation |
| EV-8 | Events Import in Finance (`Ossos Events Import — LIVE`) | Events invoices | Implemented and verified on the shared `sales_invoices` ledger (see 4.8) | None | Original client requirement |
| EV-9 | Import - Aya Private, Import - Malak Private, Import - Ethar Private, Import - * Follow-ups, Import - * Assigned Updates, Private Lead Feed, Private Follow-up Feed | Feed central from private files | Not copied | None | Unnecessary duplication |

### 4.3 Marketing

Source: `P&L — Marketing Operations.xlsx` (23 sheets): SALMA — Marketing Control, Marketing Business Dashboard, START HERE — Roles, Campaign & Source, Campaign Spend, PR — Opportunities, TEAM — Marketing Deliverables, Marketing KPI Evidence, Lead Registry, Acquisition Evidence — AUTO, Digital Evidence Import, Attribution Implementation, Attribution Acceptance Test, Attribution Triage — AUTO, READ ME - Attribution, Attribution Queue, Queue Import - Flowers / Events, Marketing Daily Input, Platform Import — Manual, 2027 guide, budget and monthly plan. Manual: `06_Marketing_Media_PR_Manual_Bilingual`.

| ID | Source | Business purpose | Current implementation | Remaining gap | Class |
| --- | --- | --- | --- | --- | --- |
| MK-1 | Lead Registry (11 cols), Attribution Queue, Attribution Triage | Marketing verifies attribution on the existing lead without overwriting the seller's source note | Not started. Marketing role can read leads (`ROLE_PERMISSION_MATRIX.md`). Leads carry `source` and customers carry `acquisition_source` | No attribution record, queue or verification fields | Original client requirement |
| MK-2 | Campaign & Source (13 cols), Campaign Spend (12 cols), Campaign ID on Lead Entry | Campaign list and spend | Not started. No campaign table found in `web/src/server/db/schema.ts` | No page | Original client requirement |
| MK-3 | Marketing KPI Evidence, Marketing Daily Input, Digital Evidence Import, Platform Import — Manual | Marketing KPIs (qualified leads, cost per lead, plan delivery, conversion contribution per the Management and Marketing manuals) | Not started. Marketing performance formulas: 50 skeletons in `PHASE_02A` | KPI equations unpublished | Pending client confirmation |
| MK-4 | PR — Opportunities, TEAM — Marketing Deliverables | PR and deliverable trackers | Not started | No page | Original client requirement |
| MK-5 | 2027 guide, 2027 Marketing Budget, 2027 Monthly Plan, Marketing Business Dashboard | Planning and dashboard | Not started | `PHASE_00` lists 2027 guides as documentation | Optional |
| MK-6 | `Import - Marketing` in Flowers and Events workbooks | Pull verified attribution into sales files | Not copied. External feed (MS-5) | Unrecovered | Unnecessary duplication |

Sheet structure is inventoried. No formula-level audit of this workbook is recorded in the docs. Phase 09 states marketing imports stayed blocked.

### 4.4 Manager Controls

Sources: `P&L — Manager Controls.xlsx` (85 sheets), Mohamed and Aya monthly input files, `04_Management_Manual_Bilingual`.

| ID | Source | Business purpose | Current implementation | Remaining gap | Class |
| --- | --- | --- | --- | --- | --- |
| MC-1 | Manager Lead Review (26 cols), Record Verification (22 cols), Manager Approval — LIVE, Manager Approval Queue — AUTO | Manager reviews lead and follow-up records before finance. Mohamed approves Flowers, Aya approves Events. Neither approves finance | Partial. Role `manager` reads department leads, tickets and evidence (`ROLE_PERMISSION_MATRIX.md`). No manager review or verification record | No manager verified state on leads. Person-named approvals are not roles (S2) | Original client requirement |
| MC-2 | Monthly Sign-off (28 cols), Manager Input — Mohamed/Aya/Ahmed/Osama/Salma/Amr (997 rows each), Manager Confirmation — * | Monthly manager input and confirmation | Not started | No page. Missing monthly source MS-1 | Original client requirement |
| MC-3 | Backend KPI — LIVE, Backend KPI Review — LIVE, Backend KPI Matrix, Backend KPI Thresholds, KPI Score Control, KPI Completeness Control — LIVE, Floristry KPI Calculation | Backend and management KPI scoring with evidence. 100% is the job standard. 110% and 120% need documented exception and Owner approval where the KPI is Exceptional only | Not started. `PHASE_00` lists KPI evidence and score as owner-controlled | KPI equations unpublished (KPI calculations are 309 skeletons, `PHASE_02A`) | Pending client confirmation |
| MC-4 | Month-End Control, Closed Months, Payroll Cycle Control, November Close Readiness — LIVE | Close the month. Closed periods do not recalculate | Not started. No period lock table (`CROSS_WORKBOOK_INTEGRATION.md` "Closed periods"). `calculation_period_locks` exists for date-range calculation locks only (`PHASE_03`) | Period ownership undecided (D10, S7) | Pending client confirmation |
| MC-5 | Employee Payout Summary, Payout Rules, Commission Reconciliation — AUTO, Seller Ramp Control | Commission rules | Not started | Payroll and commission are not assigned to any owner (`CRM_ERP_OWNERSHIP_MATRIX.md`) | Pending client confirmation |
| MC-6 | Flowers Seller Task Control — LIVE, Seller Task Detail, Task KPI Evidence, Missing Follow-up, Daily Evidence Register (28 cols), Invoice Evidence Match, Finance Date Reconciliation | Seller task evidence and invoice matching | Not started beyond the generic task and evidence stores | Not mapped | Original client requirement |
| MC-7 | Import - Flowers Central, Import - Events Central, Finance LIVE — Orders/Signoff/Chocolate Feed, Ososs Chocolate Import, Finance Order GP Ledger, Finance Exceptions | Copies of other workbooks' data | One ledger in PLU | None | Unnecessary duplication |
| MC-8 | `ARCHIVE TEST - *` sheets, `Acceptance Test — Managers`, Launch Audit | Historical and test | Test fixtures only | None | Unnecessary duplication |
| MC-9 | Manual: Aya Events Manager KPI is separate from personal events sales reward. Malak Flowers Manager KPI is separate from Events seller KPI | Keep rewards separate | No KPI exists, so not applicable yet | Rule must be honored when KPIs are built | Original client requirement |

### 4.5 Partner Control

Source: `P&L — Partner Control.xlsx`: `Partner Control` (26 cols) and `Growth Opportunity Pipeline` (22 cols). Manuals 02, 04, 07, 08 describe the collaboration-gift procedure.

| ID | Source | Business purpose | Current implementation | Remaining gap | Class |
| --- | --- | --- | --- | --- | --- |
| PC-1 | Flowers Lead Entry "Collaboration Gift Attached?" | Sales marks the gift once. Sales does not re-enter the order | Not started. The flag is not a configured lead field (see FL-1) | Flag and case creation missing | Original client requirement |
| PC-2 | Partner Control: Partner, Partner Item / Gift, Order Coordination Complete?, Exception?, Closure Due, Closed?. Finance Handover? and Partner Reconciliation? (Amr), Warehouse Handover (Osama). Malak owns the case | Close a partner case with named confirmations | Not started. `PHASE_04` lists partner opportunities as out of scope. No role grants exist for Partner Control (`PHASE_02A` "Not granted yet") | No case object, no owner grants | Original client requirement |
| PC-3 | Growth Opportunity Pipeline | Separate growth pipeline | Not started. Whether a partner opportunity becomes a lead is unresolved (`PHASE_04` "Unresolved") | Decision missing | Pending client confirmation |

### 4.6 Individual Monthly Results

| ID | Source | Business purpose | Current implementation | Remaining gap | Class |
| --- | --- | --- | --- | --- | --- |
| IM-1 | `07 Individual Monthly Results` (missing, MS-1) | A per-person monthly report over payroll, KPI and seller activity (`PHASE_02A` section 2) | Not started | Source folder not available. Dataset undefined | Pending client confirmation |
| IM-2 | Owner Month-End — LIVE (14 cols: Target, Verified Revenue, Achievement %, Commissionable GP, KPI Score %, KPI Reward, Sales Commission, Total Variable Pay, Post-Incentive Net Profit and Margin, Owner Approved?, Month Locked?) | Owner month result view | Not started. Columns are an external cache (`WORKBOOK_COVERAGE_MATRIX.md`) | External month-end math unrecovered | Pending client confirmation |
| IM-3 | Sales targets (`My Target` sheet in seller files, for example "November sales target EGP 250,000") | Seller target | Partial. Versioned drafts, approval keeps the row, `/sales/targets`, `web/src/server/sales/operations.ts` | Achievement is not calculated. Period assignment stays `pending_approval` (D10) | Original client requirement |

### 4.7 Seller Private (individual seller input)

| ID | Source | Business purpose | Current implementation | Remaining gap | Class |
| --- | --- | --- | --- | --- | --- |
| SP-1 | `Individual Seller Input — Private` folder (8 files: 6 pre-cutover archives, 1 template, 1 TEST ONLY dummy) | History and templates | Not loaded. Archives are history (`PHASE_00`) | None required | Unnecessary duplication |
| SP-2 | Live private seller files in `02 Flowers Sales Operations/LIVE — Flowers Private Seller Files` and `03 Events Sales Operations/LIVE — Events Private Seller Files` | Seller privacy as a permission, not a copy | Implemented as record scope (assigned only) in `web/src/server/crm/leads.ts` `leadVisible`, `PHASE_04`. Verified: Playwright confirms sales and finance are refused the other role's records | Files not imported (`PHASE_09_SOURCE_TRACEABILITY.md`) | Original client requirement |
| SP-3 | Events private seller feeds use Aya, Ethar and Malak. Events recovery and "pre-repair backup" files dated 2026-11-22 | Data integrity repair history | Not used as sources | Not applicable | Unnecessary duplication |

### 4.8 Finance Operations

Source: `P&L — Finance Operations — LIVE.xlsx`. Detail is in `WORKBOOK_COVERAGE_MATRIX.md`, `PHASE_07_FINANCE_TRACEABILITY.md`, `FORMULA_CATALOG.md` and `FINANCE_BUSINESS_DECISION_REGISTER.md`.

| ID | Source | Business purpose | Current implementation | Remaining gap | Class |
| --- | --- | --- | --- | --- | --- |
| FN-1 | Ossos Flowers Import — LIVE and Ossos Events Import — LIVE, A:O | Invoice import and gross profit | Implemented and verified. One `sales_invoices` ledger with department. `web/src/app/(app)/finance/invoices/`, `web/src/server/invoices.ts`. Equations EQ-FIN-DUP-001, EQ-FIN-GP-001, EQ-FIN-STATUS-001 published. GP assertion `5783.0920` repeated in Phase 07 records. Workbook parity: 426 of 426 Flowers duplicate counts and 16 of 16 Events (`TEST_RESULTS.md`) | Live data not loaded (MS-12) | Original client requirement |
| FN-2 | Ososs Chocolate Import — LIVE A:H (169 cached product lines across 69 invoices) | Chocolate product lines | Partial. A:F stored at `/finance/chocolate` (dataset `chocolate_sales_line`) | G line total (D times E) and H boxes and trays are not published (D6 follow-up, D19, F-APP-4). English `box\|tray` rule | Pending client confirmation |
| FN-3 | Ososs Orders Import — LIVE (hidden, A:O) | Stacked view of Flowers and Events | Covered by the invoice grid department filter. No second table | None | Unnecessary duplication |
| FN-4 | Finance Signoff — LIVE (A:N, 1,454 formulas) and the Finance Signoff manual section | Finance verifies financial completion | Partial. Explicit review and approval at `/finance/signoff`, table `finance_approvals`, gate F-APP-1, supersede F-APP-2 | The workbook sheet is an external exception queue. Manual describes an entry table. Layout conflict (P0-5). D10 to D14 open. Reporting period stays pending | Pending client confirmation |
| FN-5 | Missing Invoice Control — LIVE (A:I) | Reconciliation | Partial. Expected invoices and reconciliation cases (`/finance/missing-invoices`, `/finance/reconciliation`). Match rule is same department plus exact reference (F-APP-5) | Status list conflict D15. External source D16. Column H Finance Approved? blocked | Pending client confirmation |
| FN-6 | Finance exceptions (Manager Controls `Finance Exceptions` and the Signoff A:I spill) | Exception queue | Partial. Four rules open exceptions (duplicate, missing lead, incomplete costs, negative GP). `/finance/exceptions` | Lead mismatch, revenue mismatch and priority HIGH and CHECK not recovered (D14, F-APP-3) | Pending client confirmation |
| FN-7 | START HERE — Finance (hidden) | Import rules and signoff rules | Rules 1 to 13 in `BUSINESS_RULES.md` implemented. Approval timing rules are partly enforced | Completion-date rule conflicts with the day-25 cycle formula (D10) | Original client requirement |
| FN-8 | Finance KPI lines: cash and payment reconciliation, inventory accuracy, closing accuracy (`04` and `08` manuals) | Evidence categories | Evidence storage only. `PHASE_00` treats these as evidence references, not modules | No KPI score | ERP responsibility (inventory) and Pending client confirmation (score) |
| FN-9 | Financial reports (no source sheet) | Counts of exceptions and approvals | Implemented. `/finance/reports`, `finance.analytics:read`, metric registry in `ANALYTICS_METRIC_REGISTRY.md` | None | ScorTech enhancement |

### 4.9 Owner Finance and Payroll

Source: `P&L — Owner Finance & Payroll — LIVE.xlsx`.

| ID | Source | Business purpose | Current implementation | Remaining gap | Class |
| --- | --- | --- | --- | --- | --- |
| OF-1 | Owner Payroll — LIVE (A:Q) | Owner-only payroll entry and totals | Not started. No payroll grant exists for any role, including owner (`ROLE_PERMISSION_MATRIX.md`) | D17 (live formula versus acceptance sheet) and D18 (`ROW()-1` joins) | Pending client confirmation |
| OF-2 | Owner Month-End — LIVE (A:N) | Month-end view | Not started | External source | Pending client confirmation |
| OF-3 | Import — Payroll Source (A:Q), Import — Month-End Source (A:X) | External caches | Not a page. Import source only | External (MS-4) | Unnecessary duplication |
| OF-4 | Acceptance Test — Backend Payro (6 scenarios), Acceptance Test — Full Company (10 scenarios) | Payroll test fixtures | Not pages. Acceptance sheets disagree with live formula | Fixture use only after D17 | Pending client confirmation |
| OF-5 | Rule: payroll is owner-only. Employees and managers do not enter salary, final approval or transfer | Confidentiality | Enforced by omission. `payroll` is granted to no role. Administrators do not receive salary fields (`PHASE_00`, `ROLE_PERMISSION_MATRIX.md`) | The owner workspace does not exist | Original client requirement |

### 4.10 Bilingual manuals

Sources: `data/FINAL Bilingual Manuals/` (35 files: 17 docx, 18 pdf, none named LIVE FINAL) and `plu/audit-raw/manuals/` (eight 13 Oct DOCX extracts: Common, Flowers, Events, Management, Production Floristry, Marketing Media PR, Warehouse, Finance Operations).

| ID | Source | Business purpose | Current implementation | Remaining gap | Class |
| --- | --- | --- | --- | --- | --- |
| BM-1 | All manuals are English and Arabic | Staff read the rules in either language | Partial. RTL layout, Arabic nav labels and Arabic dataset labels (`web/src/components/shell.tsx`, `PHASE_07_FINANCE_TRACEABILITY.md`) | Workbook labels are English. Arabic labels are display text, not a recovered translation (D20). Arabic labels are blank in places | Original client requirement |
| BM-2 | Common manual: DD/MM/YYYY dates, MMM-YYYY months, never edit Auto fields | Entry convention | Import reads slash dates day-first (`PHASE_03_DATA_EXCHANGE.md`). Calculated fields cannot be mapped or edited. UI date display format was not checked in this pass | Pending verification of display format | Original client requirement |
| BM-3 | Common manual: first 3 months are a calibration period. Rules are reviewed between periods | Change control | Equation Studio drafts do not change results until published. No calibration period concept | None needed until KPIs exist | Original client requirement |
| BM-4 | Manuals 02 to 08 role KPI tables (Operations, Events, Flowers Sales, Finance head, Marketing, Production, Warehouse) | Scoring weights and evidence | Not started | KPI engine unpublished | Pending client confirmation |
| BM-5 | Manuals: use LIVE files only, archive and test files are not operating files | Source authority | Applied in `PHASE_00` "Source authority" | None | Original client requirement |
| BM-6 | Role-filtered help center of the 13 Oct manuals (`PHASE_00` workspace table "Help") | In-app guidance | Not started. No help route under `web/src/app/(app)` | Page missing | ScorTech enhancement |
| BM-7 | Events 13 Oct DOCX marked "superseded" | Older rules | Not used | None | Unnecessary duplication |
| BM-8 | PDF twins | Same rules as DOCX | Not treated as a second set (`PHASE_00`) | PDFs not parsed | Unnecessary duplication |

### 4.11 Hidden calculation sheets

`phase00_operational.txt` lists 148 hidden sheets in the 19 candidate workbooks.

| ID | Source | Business purpose | Current implementation | Remaining gap | Class |
| --- | --- | --- | --- | --- | --- |
| HC-1 | Finance hidden: START HERE, Ososs Orders Import, two Acceptance Test sheets | Instructions, view, fixtures | Re-read. Rules extracted. See FN-3, FN-7, OF-4 | None | Original client requirement |
| HC-2 | Flowers and Events hidden KPI and feed sheets: KPI Evidence (7,988 formulas in Flowers), Follow-up KPI, Order Accuracy Log, Attendance & Handover KPI, Private feeds, Operations KPI, Events Extended KPI | KPI inputs | Inventoried. Not published | S1 | Pending client confirmation |
| HC-3 | Manager Controls hidden sheets (most of 85) | Month-end, payroll transfer, KPI calculation, verification | Inventoried. Not published | D10 to D20, S7 | Pending client confirmation |
| HC-4 | Formula inventory: 961 skeletons, 960 recoverable, 32 named equations, 28 shapes differ only by sheet name, one unrecoverable cache shell (432,552 cells) | Full formula catalog | `PHASE_02A_DATASET_AND_FORMULA_CATALOG.md`, `plu/audit-raw/phase02a_formulas.json`, `/studio/coverage` | Only 3 of 32 named equations are published | Original client requirement |
| HC-5 | Cached `IFERROR(__xludf.DUMMYFUNCTION(...), cached)` cells | Last Google value | Provenance only. Not used as the expected result | Cannot be recalculated | Pending client confirmation |

### 4.12 Acceptance tests (client)

| ID | Source | Business purpose | Current implementation | Remaining gap | Class |
| --- | --- | --- | --- | --- | --- |
| AT-1 | Finance workbook `Acceptance Test — Backend Payro` and `Full Company` | Payroll gate scenarios | Not loaded as fixtures. They conflict with the live payroll formula (D17) | Pending | Pending client confirmation |
| AT-2 | Seller private files `Acceptance Test` (5 cases: lead status, financial completion, net revenue, GP, website attribution, chocolate, collaboration, review, manager and finance verified, expected treatment) | Treatment of KPI edge cases | Not loaded | Pending | Pending client confirmation |
| AT-3 | Marketing `Attribution Acceptance Test` (9 rows), Manager `Acceptance Test — Managers` | Attribution and manager gates | Not loaded | Pending | Pending client confirmation |
| AT-4 | Product acceptance of the three finance equations against the workbook | Parity | Implemented and verified at audit time. `TEST_RESULTS.md` parity section | Parity was not re-counted on the later passes (`FORMULA_CATALOG.md` note) | Original client requirement |
| AT-5 | PLU engineering acceptance (Vitest, Playwright, HTTP load) | Quality | Documented in phase records. Last complete documented run: Phase 07 Vitest 14 files and 80 tests, Playwright 16 tests (`PHASE_07_FINANCE_OPERATIONS.md`). Phase 09 run result not recorded | HTTP 15-user p95 is 756.3 ms against a 500 ms engineering target (`CONCURRENCY_AND_LOAD_TEST_REPORT.md`). The 30-minute soak failed to complete | Production engineering |

### 4.13 Reference tables and lists

| ID | Source | Business purpose | Current implementation | Remaining gap | Class |
| --- | --- | --- | --- | --- | --- |
| RT-1 | Ahmed Halaby `Reference Lists` (12 cols, 5,000 rows); dropdown data validations in Lead Entry (7), Follow-up Log (2) and other sheets | Controlled values | Partial. Ticket categories, statuses and priorities, conversation statuses and pipeline stages are reference rows an owner can rename (`PHASE_05`). No reference list import for workbook dropdowns | Workbook lists not loaded (Entry Channel, Lost Reason, Outcome) | Original client requirement |
| RT-2 | Payout Rules (9 cols), Backend KPI Matrix, Backend KPI Thresholds | KPI weights and thresholds | Not started | Unpublished | Pending client confirmation |
| RT-3 | Task Standards (Mohamed), System KPI Map | Task standard values | Not started | Same as FL-7 | Original client requirement |
| RT-4 | ID Registry (hidden, "Last Issued Sequence") | Lead ID issue per seller file | Replaced by `lead_counters` and `LD-#####` (`PHASE_04`). Imported Lead ID is kept | Source ID formats such as `FL-RAD-#` are imported, not generated | Standard CRM |

### 4.14 Production and warehouse evidence

| ID | Source | Business purpose | Current implementation | Remaining gap | Class |
| --- | --- | --- | --- | --- | --- |
| PW-1 | Ahmed Halaby production log (`سجل التشغيل الشهري`, `توزيع الشغل اليومي`, `فحص الوردية اليومي`), manual 05 | Dated production evidence | Not started as a page. Evidence store exists but is scoped to sales departments (`/sales/evidence`) | No production evidence page | Original client requirement |
| PW-2 | Manual 07 stock accuracy, picking, receiving, damage KPIs | Warehouse KPI evidence | Not started. Stock, GRN and write-off are ERP matters (`PHASE_00` product boundary) | Evidence reference only | ERP responsibility |

## 5. Items that look like requirements but are not in the client workbooks

These were proposed or built by the team. They are not workbook requirements.

| Item | Where it exists | Why it is not a workbook requirement | Class |
| --- | --- | --- | --- |
| Unified Inbox, conversations, messages | `web/src/app/(app)/crm/inbox`, `PHASE_05` | `PHASE_00`: "No inbox sheet exists. Channels are dropdown values and evidence references" | Standard CRM |
| Tickets | `/crm/tickets` | `PHASE_00` P0-8: nothing in the manuals defines a ticket | Standard CRM |
| Customers and contacts as first-class records | `/crm/customers`, `/crm/contacts` | `PHASE_00` P0-7: no customer master sheet | Standard CRM |
| WhatsApp Cloud API receive and send | `web/src/server/crm/whatsapp.ts`, `web/src/app/api/webhooks/whatsapp/route.ts` | The workbooks only store the word WhatsApp as an Entry Channel value. The code is uncommitted. Docs still say it is not connected | ScorTech enhancement |
| Column Manager and Equation Studio | `/studio/columns`, `/studio/equations` | Built to hold the client formulas safely | ScorTech enhancement |
| Data Exchange (XLSX and CSV profiles) | `/exchange` | Replaces cross-workbook feeds. Not a client sheet | ScorTech enhancement |
| Analytics page and metric registry | `/analytics` | No workbook dashboard exists for CRM activity (`PHASE_02A`: "No workbook dashboard") | ScorTech enhancement |
| ERP integration routes and outbox | `/api/integration/v1/*`, `integration_outbox` | `docs/integration/` is a handover for an ERP developer | ERP responsibility |
| Tenant model, row level security, 15-user entitlement, custom roles, temporary passwords | `web/src/server/tenant.ts`, `/admin/access` | No workbook source. Platform design | Production engineering |
| ScorTech technical role | `web/drizzle/0013_studio_access.sql`, `PLU_NAVIGATION_AND_ROLE_EXPERIENCE.md` | Managed customization model | ScorTech enhancement |
| Redesign: shell, grouped navigation, design system | `web/src/components/shell.tsx`, `PLU_DESIGN_SYSTEM.md` | Uses palette from the brief in `PHASE_00`. Not a workbook item | ScorTech enhancement |

## 6. Pending client confirmation register

Source: `OPEN_BUSINESS_DECISIONS.md`, `FINANCE_BUSINESS_DECISION_REGISTER.md`, `docs/integration/OPEN_DECISIONS.md`, `PHASE_00_DISCOVERY.md`.

| ID | Question | Blocks |
| --- | --- | --- |
| D6 follow-up | Publish chocolate line total and boxes-and-trays formulas | FN-2 |
| D10 | Which date drives the payroll cycle: order date with day-25 cutoff, or financial completion date | Period assignment, month close, target achievement |
| D11 | May signoff fall back to lead id when an invoice is missing | FN-4 |
| D12 | Type of signoff K and L | FN-4 |
| D13 | Action text for duplicate Ossos invoice | FN-4 |
| D14 | Source of review priority HIGH and CHECK | FN-6 |
| D15 | Official missing-invoice status list | FN-5 |
| D16 | Are the external Google tabs still the system of record | MS-4 and everything that reads it |
| D17 | Which payroll formula wins | OF-1 |
| D18 | Payroll join key to replace `ROW()-1` | OF-1 |
| D19 | Chocolate regex language | FN-2 |
| D20 | Arabic translations | BM-1 |
| S1 | KPI score weights on Flowers and Events | FL-9, EV-6 |
| S2 | Person-named approval columns versus roles | MC-1, EV-4 |
| S3 | Payment, inventory reservation and official invoice belong to the ERP | ERP rows |
| S4 to S5 | ERP authentication and event contract | Integration |
| S6 | ERP database sharing | Integration |
| S7 | Final payroll and accounting-period owner | MC-4, OF-1 |
| P0-2 | Flowers seller roster (Dina, Adham, Malak) | FL-6 |
| P0-5 | Signoff layout: manual entry table or workbook exception queue | FN-4 |
| New | Client stage names for the sales pipeline | FL-2 |
| New | Whether Petals lead fields (FL-1) should be configured now | FL-1, PC-1 |
| New | Whether the WhatsApp integration in the working tree is in scope | Section 5 |

## 7. Summary

- Original workbook requirements that are implemented and verified: the shared sales invoice ledger and its three equations, append-only follow-ups, one-lead model with department filters, seller-private visibility, and the finance exception, signoff and reconciliation stores (subject to the open decisions above).
- Original requirements partially implemented: lead fields, tasks, events closure and handover as evidence, targets, chocolate lines (A:F only).
- Original requirements not started: marketing attribution and campaigns, partner control, manager controls and monthly sign-off, KPI scoring, month-end, payroll, individual monthly results, production evidence, help center.
- The CRM-side objects (customers, inbox, tickets, analytics, WhatsApp) come from the product team, not the workbooks.

## 8. Documents consulted

`plu/docs/WORKBOOK_COVERAGE_MATRIX.md`, `WORKBOOK_INVENTORY.md`, `PHASE_00_DISCOVERY.md`, `PHASE_02A_DATASET_AND_FORMULA_CATALOG.md`, `PHASE_02D_ACCEPTANCE.md`, `PHASE_03_DATA_EXCHANGE.md`, `PHASE_04_COMPLETE_CRM.md`, `PHASE_05_COMPLETE_COMMUNICATIONS.md`, `PHASE_06_ADMIN_ANALYTICS.md`, `PHASE_07_FINANCE_OPERATIONS.md`, `PHASE_07_FINANCE_TRACEABILITY.md`, `PHASE_09_SALES_OPERATIONS.md`, `PHASE_09_SOURCE_TRACEABILITY.md`, `BUSINESS_RULES.md`, `OPEN_BUSINESS_DECISIONS.md`, `FINANCE_BUSINESS_DECISION_REGISTER.md`, `FORMULA_CATALOG.md`, `CRM_ERP_OWNERSHIP_MATRIX.md`, `CROSS_WORKBOOK_INTEGRATION.md`, `ROLE_PERMISSION_MATRIX.md`, `ANALYTICS_METRIC_REGISTRY.md`, `CONCURRENCY_AND_LOAD_TEST_REPORT.md`, `TEST_RESULTS.md`, `docs/integration/*`, `plu/audit-raw/phase00_operational.txt`, `plu/audit-raw/manuals/*.txt`, `data/reports/inventory.md`.
