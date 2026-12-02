# Phase 02A — Dataset consolidation and formula classification

Phase 02A is a catalog. It does not add operational pages, does not publish new equations, and does not change `EQ-FIN-DUP-001`, `EQ-FIN-GP-001`, or `EQ-FIN-STATUS-001`.

The running application, database, tenant isolation, shell, authentication, invoice ledger, Column Manager, and Equation Studio are unchanged.

## Result of consolidation

| Before | After consolidation |
| --- | ---: |
| Worksheets | 689 source worksheets, unchanged |
| Distinct worksheet titles | 204 |
| Worksheet classes from Phase 01 | 7 source classes, not pages |
| Unique business datasets | 18 |
| Employee-specific copies | views of those datasets, not new datasets |
| Business workflows | 12 |
| Application pages implemented | 4 |
| Application pages proposed and not built | 14 |
| Formula cells | 833,934 |
| Formula skeletons | 961, including 1 unrecoverable cache shell |
| Skeletons with a recoverable expression | 960 |
| Shapes that differ only by the sheet they point at | 28 |
| Named business equations | 32 |
| Published equations | 3 |
| Newly published equations | 0 |

A worksheet is not a page. A formula skeleton is not a business equation. Repeated seller, department, and archive copies collapse into the datasets and pages below.

Traceability for every skeleton, including up to twelve workbook and worksheet locations and an example cell, is in `plu/audit-raw/phase02a_formulas.json`.

## 1. Workbook coverage, consolidated

The Phase 01 class counts still describe the source files:

| Source class | Worksheets | Distinct titles | What it becomes |
| --- | ---: | ---: | --- |
| Dataset worksheets | 151 | 37 | Rows in one of the 18 datasets, or a view of one |
| Operational worksheets | 271 | 89 | Tabs on a workflow page, or a queue |
| Reports | 57 | 13 | Read-only tabs on KPI, finance, or month-end |
| Private employee views | 116 | 35 | The same dataset filtered by employee permission |
| Formula sheets | 13 | 3 | KPI calculation tabs, not separate products |
| Reference sheets | 34 | 10 | Reference dataset |
| Test worksheets | 47 | 17 | Acceptance fixtures, not production rules |

Repeated structures:

- Flowers and Events use the same invoice columns. Department is a field, not a second ledger.
- Lead Tracker, Lead Entry, My Leads, Assigned Leads, and the private lead feeds are one lead dataset with different permissions and entry points.
- Follow-up Log, Follow-up Entry, Follow-up Queue, and private follow-up feeds are one append-only follow-up dataset.
- KPI evidence, KPI calculation, and payout summary repeat for Flowers, Events, floristry, and each manager workbook. The calculation is shared. The department and employee are inputs.
- Seller workbooks named for Adham, Mai, Radwa, Abd El Rahman, Malak, Aya, and Ethar are private views. They are not extra datasets.
- `LIVE`, `NEW`, archive, backup, and test-copy workbooks repeat the same sheets. Archive and test copies are not approved requirements.
- `Ososs Orders Import` stacks Flowers and Events. It is a view of sales invoices, not a third invoice dataset.

## 2. Unique business datasets

| Dataset | Department rule | Employee rule | Implemented |
| --- | --- | --- | --- |
| Organization, department, employee, role | Shared | Membership and grants | Yes |
| Sales invoice | Flowers and Events share one table | Not an owner of the row | Yes |
| Chocolate sales line | Not part of invoice gross profit | Salesperson is an attribute | No |
| Finance exception | Comes from the external exception queue | Finance and Owner | No |
| Invoice reconciliation | Compares sales invoices with the external ledger | Finance and Owner | No |
| Lead | Flowers or Events on the lead | Assigned employee sees only their permissioned rows | No |
| Follow-up | Inherited from the lead | Append-only; private feeds are views | No |
| Contact history | Inherited from the lead | Same permission as the lead | No |
| Sales task and shift evidence | Flowers, Events, or floristry | Seller records their own evidence | No |
| KPI evidence and score | Department score, then employee score | Employee sees their own evidence | No |
| Order accuracy | Department log | Reviewer is a role, not a copy | No |
| Attendance and handover | Department | Employee row | No |
| Owner payroll result | Department on the payroll row | Owner only. Platform admin is excluded | No |
| Owner month-end result | Department and month | Owner only | No |
| Marketing activity and attribution | Not split by Flowers or Events until a lead exists | Marketing role | No |
| Partner opportunity | Separate from the lead until a decision links them | Partner Control role, not yet granted | No |
| Manager review | Department month | The named manager inputs are views | No |
| Reference lists and thresholds | Shared | Read by the calculation that cites them | No |

`07 Individual Monthly Results` would be a report over payroll, KPI, and seller activity. That folder is not on disk, so that dataset is not defined.

## 3. Application sitemap

Implemented pages, and the worksheets they already replace:

| Page | Path | Worksheets consolidated |
| --- | --- | --- |
| Dashboard | `/` | No workbook dashboard. Metrics come from authorized invoice rows only |
| Sales invoices | `/finance/invoices` | `Ossos Flowers Import — LIVE`, `Ossos Events Import — LIVE`, and the orders stack as a view |
| Column Manager | `/studio/columns` | Column headers of the invoice sheets |
| Equation Studio | `/studio/equations` | Flowers and Events array formulas K2, L2, and M2 |

Proposed pages. None of these are built in this phase.

| Proposed page | Tabs | Worksheets it would consolidate | Permission |
| --- | --- | --- | --- |
| Leads | Registry, entry, assigned, my leads | Lead Tracker, Lead Entry, Sales Lead Entry, Events Lead Entry, ID Registry, My Leads, Assigned Leads, Private Lead Feed | Sales sees assigned leads. Owner and the relevant manager see the department |
| Follow-ups | Log, queue, schedule | Follow-up Log, Follow-up Entry, Follow-up Queue, Follow-up Schedule, private follow-up feeds | Same as the lead. Append-only |
| Finance signoff | Exceptions, action, cycle | Finance Signoff — LIVE, Finance Exceptions | Finance and Owner. Blocked by external source and open decisions D11–D14 |
| Missing invoices | Queue, match, attention | Missing Invoice Control — LIVE | Finance and Owner. Blocked by D15 |
| Chocolate lines | Lines | Ososs Chocolate Import — LIVE, Chocolate Invoice Summary | Finance. Not part of gross profit |
| Owner payroll | Payroll, source, status | Owner Payroll — LIVE, Import — Payroll Source, Payroll Transfer, Employee Payout Summary | Owner only |
| Owner month-end | Close, lock | Owner Month-End — LIVE, Import — Month-End Source, Month-End Control, Closed Months | Owner only |
| KPI and incentives | Evidence, score, reward | KPI Evidence, KPI Calculation, Payout Rules, KPI Score Control, floristry calculation feeds | Manager for the department. Employee sees their own evidence. Owner approves |
| Marketing | Campaigns, spend, attribution | Campaign & Source, Campaign Spend, Marketing KPI Evidence, Attribution Queue, Digital Evidence Import, Platform Import | Marketing |
| Partner control | Pipeline | Partner Control, Growth Opportunity Pipeline, PR — Opportunities | Not granted yet |
| Manager controls | Input, confirmation, approval | Manager Input, Manager Confirmation, Manager Approval, Monthly Sign-off, Backend KPI | Manager for their own input. Owner reads the result |
| Seller workspace | My leads, my tasks, my target | My Leads, My Target, My Shift Tasks, seller task sheets, private seller imports | The signed-in employee |
| Monthly results | Not designed | 07 Individual Monthly Results, which is missing | Blocked |
| Customers, Unified Inbox, Tickets | Not in the workbooks | No source worksheet. They stay on the roadmap | Not designed in this phase |

Flowers Sales Operations and Events Sales Operations are department filters on leads, follow-ups, tasks, and invoices. They are not two more applications.

Configuration remains Column Manager and Equation Studio. Import and export stay a capability of a dataset, not a separate product area.

## 4. Formula classification

Classification used the original expression when the skeleton had replaced quoted labels, then the worksheet family. A skeleton can contain a lookup and still be a KPI rule. The mechanism counts are therefore a second axis, not a second set of 961 formulas.

| Business class | Skeletons | Cells |
| --- | ---: | ---: |
| Unsupported or unrecoverable expressions | 1 | 432,552 |
| KPI calculations | 309 | 249,901 |
| Sales performance | 174 | 93,560 |
| Acceptance tests | 124 | 2,327 |
| Legacy formulas | 58 | 2,220 |
| Marketing performance | 50 | 4,248 |
| Payroll calculations | 38 | 9,678 |
| Lookup operations that did not match a business family | 34 | 251 |
| Approval conditions | 31 | 10,178 |
| Spreadsheet presentation logic | 29 | 4,058 |
| Status and validation rules | 29 | 2,296 |
| Aggregations that did not match a business family | 22 | 1,620 |
| Incentive calculations | 18 | 3,474 |
| External imports | 17 | 292 |
| Partner calculations | 16 | 16,984 |
| Financial arithmetic | 11 | 295 |

Mechanism, counted separately: 323 lookup skeletons, 243 aggregations, 252 rules, 91 arithmetic skeletons, and 52 presentation skeletons.

Twenty-eight shapes are the same formula pointed at a different sheet. Replacing the sheet name collapses them. That is structural equivalence only. It does not mean the business result is approved. Direct cell copies such as `='Some Sheet'!B2` are presentation or legacy spill, not new arithmetic.

The invoice duplicate count is `EQ-FIN-DUP-001`. It is an array formula on two sheets, so it is a handful of formula anchors rather than hundreds of copied cells. Skeletons whose cached label contains “DUPLICATE” were classed as status rules so they would not be counted twice as a new duplicate equation.

## 5. Business Equation Catalog

Status meanings: Discovered, Under review, Independently validated, Blocked by missing source, Blocked by conflicting business rules, Unsupported, Approved, Published.

Only the three invoice equations are Published. Nothing in this phase moves a Discovered equation to Approved or Published.

### Published and independently validated

These expressions were re-read against `PUBLISHED_EXPRESSIONS` and the engine tests. Nine engine tests passed. Behavior was not changed.

| ID | Name | Source | Missing value | Rounding | Isolation | Status |
| --- | --- | --- | --- | --- | --- | --- |
| EQ-FIN-DUP-001 | Duplicate count | Flowers and Events `K2`. `COUNTIF` of invoice number on that sheet | Blank invoice stays blank | None | Count is inside the current organization and department. RLS hides other organizations | Published |
| EQ-FIN-GP-001 | Calculated gross profit | Flowers and Events `L2`. `G - H - N - O` | Any blank input stays blank. Zero is subtracted | None. `numeric(18,4)`. Float residue is not the business result | Same organization as the invoice row | Published |
| EQ-FIN-STATUS-001 | Exception status | Flowers and Events `M2` | Blank invoice stays blank. Priority is duplicate, missing lead, incomplete costs, negative GP, ready | None | Reads only the current organization's calculations | Published |

`EQ-FIN-STATUS-001` depends on `EQ-FIN-DUP-001` and `EQ-FIN-GP-001`. The engine rejects a cycle. A draft does not replace the published version. Chocolate is not an input.

### Discovered, not published

| ID | Name | Source | Readiness |
| --- | --- | --- | --- |
| EQ-FIN-CHOC-001 | Chocolate line revenue | Chocolate `G2`. Quantity times net sales | Discovered. Blank quantity or price stays blank. Do not add it to gross profit |
| EQ-FIN-CHOC-002 | Boxes and trays revenue | Chocolate `H2`. Same product when the name matches `box` or `tray`, otherwise 0 | Discovered. English regex is decision D19 |
| EQ-FIN-ACTION-001 | Signoff action text | Signoff `J2` | Discovered. A duplicate exception falls through to “Review exception” |
| EQ-FIN-CYCLE-001 | Payroll cycle label | Signoff `N2`. Day greater than 25 rolls to the next month | Discovered. Conflicts with START HERE, decision D10 |
| EQ-FIN-ORDERS-001 | Orders stack | Orders `A2` | Discovered view. Do not create a second invoice table |
| EQ-FIN-ORDERS-DATE-001 | Orders date lookup | Orders `O2` | Discovered. Exact invoice match. Flowers before Events. Different from EQ-FIN-DATE-001 |
| EQ-PAY-001 | Payroll positional copy | Owner Payroll H, I, K, L | Discovered. Copies by row position, not by employee key. Decision D18 |
| EQ-PAY-005 | Month-end display spill | Owner Month-End `A2` | Discovered. No new arithmetic |

### Under review or blocked

| ID | Name | Status | Why it is not approved |
| --- | --- | --- | --- |
| EQ-FIN-DATE-001 | Signoff date | Blocked by missing source and conflicting rules | Local invoice match can be described. The lead-id fallback uses an external sheet. Decision D11 |
| EQ-FIN-MISS-001 | Reconciliation status | Under review | Cached match count was not recalculated. The formula never writes `OSSOS MATCHED — FINANCE REVIEW` |
| EQ-FIN-MISS-002 | Attention counters | Blocked by conflicting business rules | `F3` counts a status the status formula does not produce. Decision D15 |
| EQ-FIN-MISS-003 | Signoff value lookup | Blocked by conflicting business rules | Header says Finance Approved. The formula returns a sales value. Decision D12 |
| EQ-PAY-002 | Final payroll | Blocked by conflicting business rules | Live formula uses `N()` and `MAX(0)` and does not require owner approval. Decision D17 |
| EQ-PAY-003 | Owner approval flag | Blocked by conflicting business rules | Sets Yes when salary is entered. That is not a separate owner decision |
| EQ-PAY-004 | Payroll status | Blocked by conflicting business rules | Live status has no owner-approval branch. The acceptance test does |
| EQ-EXT-001 through EQ-EXT-010 | External imports | Blocked by missing source | `IMPORTRANGE` of spreadsheet `1VSU3Iz28EFcIzaTPBRuSmIKFReWHaFoRn4Q_MSvPKw8`, which is not in the source folder |
| EQ-TEST-KPI-001, EQ-TEST-PAY-001, EQ-TEST-STATUS-001, EQ-TEST-CO-001 | Acceptance fixtures | Discovered as tests | They disagree with live payroll. They are not production rules |

No payroll equation is Approved or Published.

Dependency order for the invoice page is fixed: duplicate count and gross profit have no formula dependencies, and exception status depends on both. Signoff date depends on the invoice datasets and, in the unapproved branch, on the missing external workbook. Payroll amount depends on the external payroll import plus entered salary. Month-end display depends on the external month-end sheet and adds no arithmetic.

## 6. Unrecoverable calculations

432,552 cells are `IFERROR(__xludf.DUMMYFUNCTION("COMPUTED_VALUE"), …)`. The original Google expression was not exported. This catalog does not invent a replacement.

Affected surfaces, from the workbook scan:

| Surface | What is missing | Recovery |
| --- | --- | --- |
| Finance Signoff | Most spill cells beside the few reconstructed formulas | Action text, cycle label, and the reconstructed date formula were recovered from formula anchors. Priority HIGH and CHECK was not recovered. Decision D14 |
| Ososs Orders Import | Cached stack and date values | The stack and the date lookup were recovered from anchors. Cached values are not a second formula |
| Chocolate import | Cached line amounts | EQ-FIN-CHOC-001 and EQ-FIN-CHOC-002 were recovered from anchors |
| Missing Invoice Control | Cached reconciliation rows | Status, counters, and the signoff lookup were recovered from anchors. The match count itself is imported |
| Payroll Source and Month-End Source | Entire imported grids | Headers survive in the cache. The arithmetic that produced the external columns does not. EQ-EXT-009 and EQ-EXT-010 |
| Seller, marketing, KPI, and partner sheets | Repeated cache spills | No second workbook in this folder contains the missing Google expressions |

Recovered source logic is only the expressions quoted in the catalog. A proposed replacement would be a new equation and would need approval. None is proposed here.

Where recovery is impossible, the required source is one of: the external spreadsheet above, the missing LIVE FINAL column-by-column manual, or the missing activation training pack. Archived manuals are not that source.

## 7. Validation plan

| Equation | Required tests before any future approval | Now |
| --- | --- | --- |
| EQ-FIN-DUP-001 | Same department counts. Another department does not. Blank invoice stays blank | Passing, already published |
| EQ-FIN-GP-001 | Blank stays blank. Zero is subtracted. `5783.092` is exact. No rounding | Passing, already published |
| EQ-FIN-STATUS-001 | Priority order, including duplicate over negative GP | Passing, already published |
| Chocolate pair | Blank inputs stay blank. Non-matching product is 0 only for EQ-FIN-CHOC-002. Neither changes invoice GP | Not started |
| Signoff action and cycle | Each exception label, and the day-25 boundary | Not started. D10 and D13 stay open |
| Reconciliation | Counters must count only statuses the status rule can write | Blocked by D15 |
| Payroll | Live rule and acceptance rule must not both be implemented | Blocked by D17 |

Tenant isolation for the published calculations is the existing rule: formulas, invoices, and `current_calculations` are readable only inside `app.current_org` by `plu_app`. This phase did not reopen that design.

## 8. Calculation infrastructure the catalog actually needs

The current engine is enough for the three published equations: row logic, blank distinct from zero, decimal arithmetic, a same-dataset conditional count, dependency ordering, tests, and a published version that a draft cannot replace.

Later verified equations need capabilities the engine does not have yet. They are not to be built by copying Excel.

| Capability | First equation that needs it | Not required yet |
| --- | --- | --- |
| Row expression | Published invoice equations | Already present |
| Same-dataset aggregate | EQ-FIN-DUP-001 | Already present as `count_where` |
| Cross-dataset lookup | EQ-FIN-ORDERS-DATE-001, EQ-FIN-MISS-003 | Do not add until one of those is approved |
| Conditional status rule | EQ-FIN-STATUS-001 | Already present for the published priority |
| Date and period | EQ-FIN-CYCLE-001 | Blocked until D10 chooses the date |
| Employee aggregation | KPI and payroll | No employee-level equation is approved |
| Department aggregation | KPI score and month-end | Same |
| Approval gate | Payroll and month lock | Must be a stored decision, not a formula that sets Yes |
| Reference data | KPI thresholds, payout rules | Reference dataset is not loaded |
| Historical snapshot | Invoice recalculation | `calculation_snapshots` already stores invoice runs |
| External import | EQ-EXT-001 through EQ-EXT-010 | An import profile, not a formula |
| Regex classification | EQ-FIN-CHOC-002 | Only if that equation is approved |

Spreadsheet presentation, row-number copies, and `COMPUTED_VALUE` caches are not engine features.

## 9. Proposed studio changes

Not implemented.

Column Manager, when more than one dataset exists:

- Choose the dataset. Invoice remains the only dataset until the next phase.
- Keep spreadsheet headers in the import mapping, including the current Ososs labels.
- Show which published equation reads a field.
- Record who may see the field. Owner payroll fields stay off every other role, including platform administration.

Equation Studio:

- Keep the status list from this catalog. A discovered equation cannot be published from the studio.
- Show source workbook, sheet, and cell on the equation.
- Show the dependency order.
- Require the validation tests in this document before a status can become Approved.
- Do not add payroll, signoff, or chocolate expressions to the published set in this phase.

## 10. Roadmap

| Phase | Scope | State |
| --- | --- | --- |
| 01 | Tenant foundation, shell, invoice ledger, studio | Accepted for continued development, still under visual review |
| 02A | This catalog | Complete. No new pages |
| 02B | Not started. Would approve one blocked equation family and add only the engine capability that family needs | Waiting for approval |
| Later, in roadmap order | Customers, leads and follow-ups, inbox, tickets, finance signoff, missing invoices, chocolate, owner payroll, month-end, KPI, marketing, partner control, manager controls, seller workspace, monthly results | Not started. Each waits for its source conflicts to close |

Missing sources and conflicts that remain open:

- 07 Individual Monthly Results.
- LIVE FINAL revised tab-by-tab and column-by-column manuals.
- FINAL LIVE Activation Training Pack.
- The manuals on disk are ARCHIVE. They are not the approved requirements.
- Flowers manual names Dina. The files have Adham and no Dina workbook.
- Events central file is named NEW, not LIVE.
- Payroll live formulas and payroll acceptance tests disagree. Neither is activated.
- External spreadsheet `1VSU3Iz28EFcIzaTPBRuSmIKFReWHaFoRn4Q_MSvPKw8` is absent.
- Decisions D10 through D20 stay open.

Phase 02B, 02C, and 02D are not defined as implementation work and have not been started.
