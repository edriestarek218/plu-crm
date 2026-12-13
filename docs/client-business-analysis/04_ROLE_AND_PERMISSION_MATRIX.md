# 04 — Role and Permission Matrix

Derived from who actually writes which sheet (data validations, protected ranges described in `Launch Audit`, `CONNECT` sheets, manuals) rather than from department names. **Confirmed** = stated in a workbook/manual; **Inferred** = follows from the file structure but is not written down; **Proposed** = recommendation for the CRM that needs owner approval.

## 1. People and roles (roster from `Employee Ownership Control — LIVE`, W30 sheet 64, 25 employees)

| Person | Department / function | Role (live) | Reviewer / approver | Files written today | Role conflicts to resolve |
| --- | --- | --- | --- | --- | --- |
| Owner (unnamed in files; "Petals & Leaves owner") | Ownership | Owner | — | W02 (all manual cells), W30 `Owner Sign-off`, `Owner Approved?`, `Backend KPI Review` owner column, `Month-End Control` targets | — |
| Marwa ("eng marwa") | System maintenance | Workbook administrator (writer on every central file) | Owner | Structure of W03, W15, W28, W30 | Appears as a Sales Owner in Malak's Events data (DQ-07); not in payroll roster → technical role, not a business role |
| Radwa, Mai, Abd El Rahman | Flowers Sales | Flowers Salesperson | Mohamed Amin | Own W05/W06/W07 (`Lead Entry`, `Follow-up Log`, `My Shift Tasks` I–M) | JD draft (D01) makes Abd El Rahman an Operations member without approval authority — contradicts live files |
| Adham | Flowers Sales | Flowers Salesperson (ramp, joined 26 Oct 2026; on sick leave per Launch Audit r20) | Mohamed Amin | W08 | Not in manuals or D01; target 150k vs 250k peers; ramp "needs approval" |
| Dina | Flowers Sales | Named in 13 Oct Flowers manual only | — | none exported | Roster conflict (B-06) |
| Malak | Events + Collaboration & Gifts | Events Seller / Partner Coordination Lead; Flowers overflow only | Aya (Events), Owner (partner) | W19 (`Lead Entry`, `Assigned Lead Updates`, follow-ups), W29 (`Invoice — ENTER`, Malak columns), W09 (overflow) | D01 calls her Sales Team Leader; W02 role label says Flowers Sales Manager; Launch Audit r4: her Flowers Central Drive permission still to be revoked |
| Aya | Events | Events Manager **and** Events Seller | Owner (management), self-exempt for own leads? (not stated — Q-05) | W17, W16, W15 central entry (`Events Lead Entry`, `Event Date Change Control` approval, `Operational Incident Log` verification) | Dual role: her personal sales reward is separate from management reward (D22) |
| Ethar | Events | Events Salesperson | Aya | W18 (+ legacy `follow up old`) | — |
| Mohamed Amin | Operations | Operations Manager (Flowers sales + operations approver) | Owner | W04 (all sheets), W30 `Manager Confirmation — Mohamed`; reader of W03/W15 | D01 says "Flowers technical lead"; manuals' *Flowers Sales Manager* KPI table unused |
| Amr | Finance | Finance / Accounting Head | Owner | W01 (Ossos paste, N:O costs, `Finance Reviewed?`), W29 `Finance Handover? — Amr`, `Partner Reconciliation`, own log (not exported), `Marketing Campaign Spend → Finance Verified?` | — |
| Ahmed Halaby | Production | Production Manager / Head Florist | Owner | W31 (Arabic sheets), `Manager Confirmation — Ahmed` | — |
| Mostafa Ali, Hesham | Floristry | Senior Florist | Ahmed | none (evidence entered by Ahmed) | — |
| Mahmoud Gamal, Moh Askary, Maged | Floristry | Assistant Florist | Ahmed | none | — |
| Asaad, Othman | Floristry | Helper | Ahmed | none | — |
| Salma | Marketing | Marketing Manager | Owner | W28 (all control sheets), own log (not exported) | — |
| Mostafa Amin | Media | Photographer & Technical Media Lead | Salma | W28 `TEAM — Marketing Deliverables` own rows (Team Status) | — |
| Youssef, Shahd | Media | Content Creator | Salma (aesthetic) + Mostafa Amin (technical) | W28 own deliverable rows | Launch Audit r21: "confirm whether both are active or Shahd replaced Youssef" |
| Sama, Menna | Media | Graphic Designer | Salma | W28 own rows | Menna "reported departure" but still COVERED |
| Eyad | PR | PR | Salma | W28 `PR — Opportunities`, own rows | — |
| Osama | Warehouse | Warehouse Staff | Owner | W29 `Warehouse Handover? — Osama`, own log (not exported) | Manual: Malak records the status "unless direct Warehouse access is formally assigned" |
| Nour | — | Appears only in Marketing deliverable owner list | — | — | Not in roster; probably former/freelance (Q-13) |

**Roles that are not separate roles.** "Flowers Sales Manager" (manual table) — retired, folded into Operations Manager. "Sales Team Leader" (D01) — proposal only. Florists, helpers, content creators, designers, PR, warehouse — *evidence subjects* of the backend KPI, not system users in the current operating model ("Staff do not need Manager Controls access", D24/D25/D26). Whether they should get CRM accounts (e.g. to see their own scorecard) is a product decision (Q-09).

## 2. Role → responsibilities → data (confirmed from files)

| Role | Creates (manual) | Receives (AUTO) | Sees | Must not see | Approves | Reports it reads |
| --- | --- | --- | --- | --- | --- | --- |
| Flowers Salesperson | Leads (23 fields), follow-ups, task outcomes (actual qty, applicable qty, compliance, comment) | Lead ID, status, follow-up alerts, effective next follow-up, task list, task score, target table | Own leads/follow-ups/tasks only ("each active seller file has only owner + that named seller", Launch Audit r10); own phone numbers | Other sellers' leads (Launch Audit r9 "Mai received none of Radwa data"); GP, cost, commission amounts, payroll; full marketing registry | nothing | `My Target`, `Follow-up Queue — AUTO`, `My Shift Tasks` |
| Events Salesperson (Ethar; Aya & Malak when selling) | Private leads, assigned-lead updates (12 fields), follow-ups, contact history, quick notes, handover/closure fields, legacy re-activation list | Assigned leads routed by Sales Owner, phone, consolidated feedback, target | Own + assigned leads | Other sellers' leads; finance values ("Sales — unverified" comment); payroll | nothing | `My Leads`, `My Target`, follow-up due list |
| Malak (overflow + partner) | Same as Events seller; Flowers overflow leads (no KPI); Partner Control invoice, coordination, reconciliation, growth pipeline | Partner Lead ID / Order Date from Finance, closure status | Partner orders (invoice, partner, item), her own leads | Other sellers' leads; salary | Partner Control closure (control owner) | Partner Control, Growth pipeline |
| Events Manager (Aya) | Central lead intake, date-change decisions (`Aya Approved?`, `Calendar Updated?`, `Final Confirmed Date`), incident verification, operations exceptions log, monthly confirmation | Event selector, action alerts, KPI feeds | All Events leads, follow-ups, closures, incidents, Events KPI evidence; Events department results | Flowers seller detail (reader only on Flowers? — Launch Audit r13 lists Mohamed as reader of Events, Aya not of Flowers); salary | Events operational approval ("Aya reviews Events before Finance; Aya is not Finance approver") | Events KPI, Operations KPI, Follow-up Schedule |
| Operations Manager (Mohamed) | Shift roster, task standards & targets, task exceptions/rulings, operations exceptions log, monthly confirmation | Missing follow-up list, task control, seller task outcomes | All Flowers leads (reader of Flowers Central), Events (reader), floristry? (no) | Salary, backend bonus amounts of others? (not stated — Q-08); Marketing registry | Flowers operational approval ("sole Flowers operational approver"); task N/A approvals | Flowers Seller Task Control, Missing Follow-up |
| Finance (Amr) | Ossos imports (A:I), direct expenses (N:O), chocolate import, exception resolution + `Finance Reviewed?`, partner finance handover & reconciliation, campaign spend verification, own exceptions log | Duplicate counts, Calculated GP, exception flags, reconciliation status, payroll-cycle label | All invoices/orders of both departments with costs & GP; lead id, salesperson, client | Salaries (explicitly: Finance role has no salary grants anywhere) | Finance verification = reviewed upload ("no second approval") | Finance Signoff, Missing Invoice Control |
| Production Manager (Ahmed) | Daily work distribution, shift checks, monthly exceptions (Arabic), monthly confirmation | Reference lists (invoices/clients), KPI results | Orders/events references, florist roster | Sales values, GP, payroll | Floristry evidence (reviewer) | — |
| Marketing Manager (Salma) | Campaigns, spend, PR opportunities, deliverables assignment & approval, lead registry verification, attribution triage decisions, own exceptions log | Attribution queue, evidence proposals, KPI evidence, CAC/ROAS | Lead id, channel, source note, campaign id, client, owner of *all* leads; marketing spend; department revenue/GP for ROAS (dashboard) | Finance per-invoice costs; payroll; seller follow-up notes | Attribution verification, deliverable approval | Marketing Control, Business Dashboard |
| Marketing team members | Own deliverable rows (`Team Status`), PR rows (Eyad) | assignments | own tasks | leads data (not needed) | nothing | — |
| Warehouse (Osama) | Partner warehouse handover confirmation; own log | — | Partner orders (item/gift) | sales/finance values | nothing | — |
| Owner | Salary, additions, deductions, transfer date/ref; targets; owner sign-off; KPI owner approval; 110/120 % exceptional approvals; month lock; correction log decisions | Everything | Everything | — | Final approvals, payroll | All |
| Workbook administrator (Marwa) | Sheet structure, formulas, protections, access grants | — | Structure of all files (and, today, their data) | — | — | — |

## 3. Record-level visibility rules (confirmed)

| Rule | Source |
| --- | --- |
| A seller sees only records where Sales Owner / Lead Owner = self (private file = one seller + owner) | Launch Audit r9–r11; manuals "use their own private file" |
| Centrally created Events leads become visible to the seller only after routing (`where Col9 = <seller>`) | W15 `Effective Central Leads`, W17–19 `Assigned Leads` |
| Managers see their department's records (Mohamed: Flowers writer? no — *reader*; Aya: Events writer) and are reader of the other department's central file | Launch Audit r13 |
| Finance sees all orders of both departments but no lead notes beyond what the ledger carries | W01 columns |
| Marketing sees lead/channel/source/campaign/owner fields of all leads, filtered to exclude finance values; sellers receive only *their own* attribution rows back ("full-registry exposure removed") | W28 queue imports; Launch Audit r9 |
| Nobody but the owner sees salary/additions/deductions/transfer; Manager Controls stores "no salary data" | W30 `Payroll Transfer` headers; D20 "Payroll is owner-only" |
| GP, direct costs, commission amounts are Finance/Manager-Controls/owner data; sellers see targets and achievement levels but not GP | Seller files contain no GP column; `My Target` is revenue-based |
| Sales value entered by a seller is "unverified" until Finance verifies; verified values flow back read-only | W15 `Private Lead Feed` AD comment |
| Backend staff (florists, media, warehouse) have no system access; their reviewer enters evidence | D24, D25, D26 |

## 4. Approval authority (confirmed)

| Decision | Authority | Evidence |
| --- | --- | --- |
| Flowers record operationally OK (lead/order/follow-up compliance) | Mohamed Amin (sole) | D23, `Closed Months` header "Flowers: Mohamed" |
| Events record operationally OK | Aya | D22/D23, `Closed Months` "Events: Aya" |
| Finance verification of revenue/cost/GP | Amr — the reviewed Ossos upload *is* the approval; exceptions need `Finance Reviewed? = Yes` | Launch Audit r22/r25, W01 signoff |
| Manager approval of invoice rows (`Manager Approval — LIVE`) | Legacy — "Manager Approval (Legacy — not required)" | W01 sheet 7 col F |
| Event date change | Aya (`Aya Approved?`) + no calendar conflict + evidence + calendar updated | W15 sheet 14 |
| Incident counts as KPI exception | Manager Verified + preventable + substantiated | W15 sheet 15 |
| Order-accuracy error counts | Preventable + Sales-attributable + Manager Verified | W03 sheet 10 |
| Seller task N/A or dispute | Mohamed (`Manager Result`) | W04 sheet 4 |
| Backend KPI result | Reviewer verifies evidence → Owner approves | W30 sheet 34 |
| 110 % / 120 % "Exceptional only" scores | Owner | D20–D27 |
| Month close / lock | Dept approver sign-off + Finance verification + Owner approval → automatic lock | W30 sheet 20 |
| Corrections after lock | Correction Log, owner decision | W30 sheet 19 |
| Targets (department, individual, ramp, task targets) | Owner (Flowers task targets proposed by system, "Owner / approval" column) | W30 sheets 7, 9, 21, 83 |
| Salary / payroll release / transfer | Owner only | W02 |
| Attribution verification | Salma (Marketing); Finance verifies spend | W28 |
| Partner order closure | Malak (control owner) after Amr + Osama steps | W29 |

## 5. Individual employee files → one shared feature

Classification of every per-person file (requirement §5):

| File(s) | Classification | Unique columns / formulas / permissions | Would anything be lost in a shared feature? | Recommendation |
| --- | --- | --- | --- | --- |
| W05–W08 Flowers sellers | Personal **entry interface** + filtered view + target scorecard (`My Target`) + task interface | Only: seller constant, ID prefix, target figure, phone column position | No. All four have the same validations, CF and formulas | One **Leads** module with ownership filter; one **My Work** page (follow-up queue, shift tasks, target progress); Lead IDs issued per owner prefix from a counter table |
| W09 Malak Flowers overflow | Entry interface with **no KPI/target** | Flag "no individual target or sales KPI" | Only the flag | Same Leads module; a per-user setting `eligible_for_flowers_kpi = false`, department attribution still counts |
| W17–W19 Events sellers | Personal entry interface + filtered view of central leads + write-back form (`Assigned Lead Updates`) + target + quick notes + contact history | Aya: recovery audit sheets (historical); Ethar: `follow up old` legacy list and extra channel "follow up old" | Recovery sheets are not needed (CRM has audit history); Ethar's 85 legacy clients need a one-time import as contacts/leads tagged `legacy-2024` | Same Leads module; "assigned vs self-created" is a field (`origin = central/private`), not a separate screen; the write-back form disappears because the seller edits the lead directly within permitted fields |
| W16 Aya operations input | Manager **workflow** (exceptions, date changes) | Event selector dropdown; action alerts | No | Operations module: Incident/Exception log + Date Change workflow with role-based approval |
| W04 Mohamed operations input | Manager **workflow** (exceptions, shift roster, task standards, rulings) | Task feed generator | No — the generator is a scheduled job | Operations module: shift roster + task standards (settings) + daily tasks + exception log |
| W31 Ahmed | Manager workflow in Arabic | Arabic labels, florist participant lists | No (i18n) | Operations module (Production): job assignment, shift check, exception log |
| `Manager Input — <name>` ×6, `Manager Confirmation — <name>` ×6 in W30 | Filtered views of the same exception log structure + monthly attestation | None | No | One **Exception Log** entity with `department`, `recorded_by`; one **Monthly Confirmation** record per manager per month |
| `IMPORT — <seller>` ×5, `Import - <seller> Private/Follow-ups/Assigned Updates` ×9 | Import plumbing | None | No | Not needed — single database |
| W20–W25 backups/tests | Historical / test | — | — | Not migrated; lesson: notes keyed to lead id |
| W36–W43 archives/template | Historical / template | Subscription columns (W39–W41) | Possibly (Q-14) | Decide whether "Subscription offered / interest" becomes lead fields |

Conclusion: **no genuine per-employee functionality exists**. Every employee-named artefact is (a) the same schema filtered by name, (b) a manager's workflow that differs by department, or (c) a backup. The CRM needs role workspaces per *role*, not per person; user-specific visibility is a data filter.

## 6. Proposed CRM access model (owner-controlled; needs approval where marked)

### 6.1 Principals

| Principal | Kind | Notes |
| --- | --- | --- |
| Owner | business role, tenant scope | Only role with payroll/salary resources and final approvals. At least one active owner required (already enforced in PLU). |
| ScorTech technical | **protected technical role**, separate from business delegation | Columns/equations/calculation configuration only; no business data; cannot be created or modified by the owner (already enforced in PLU `access.ts`). Equivalent to Marwa's current workbook-maintainer function but *without* data visibility. |
| Business roles | templates the owner can clone and adjust | Below |

### 6.2 Role templates (map of today's duties)

| Template | Members today | Resource grants (proposed) |
| --- | --- | --- |
| Sales member (Flowers or Events via department) | Radwa, Mai, Abd El Rahman, Adham, Ethar | leads/follow-ups/contacts/tasks **own**; handover & evidence **own** write; targets **own** read; performance scorecard **own** read; no finance costs/GP, no payroll |
| Events manager | Aya | Sales member grants + leads **department** read/assign; date-change approve; incident verify; operations exception log write; KPI evidence read for department; monthly confirmation |
| Operations manager | Mohamed Amin | leads **department** (Flowers) read, Events read; shift roster, task standards, task rulings; exception log; missing-follow-up queue; monthly confirmation; Flowers operational approval |
| Finance | Amr | invoices import/review/approve, costs, GP, exceptions, reconciliation, chocolate, partner finance step, campaign-spend verification; **no** salary; lead read (id/owner/client only) |
| Production manager | Ahmed Halaby | production assignments, shift checks, exception log (Arabic UI), reference read of orders/events (id, client, date); KPI evidence entry for florists |
| Marketing manager | Salma | marketing module full; leads **tenant read of attribution fields only**; attribution verify; deliverables approve; dashboards (department revenue/GP aggregates) |
| Marketing / PR member | Mostafa Amin, Youssef, Shahd, Sama, Menna, Eyad | own deliverables; PR opportunities (Eyad) |
| Partner coordination | Malak (in addition to Sales member) | Partner Control write; growth pipeline; sees partner orders' invoice/partner/item (not GP) |
| Warehouse | Osama | Partner warehouse-handover step only (+ own exception log) |
| Employee (evidence subject) | florists, helpers | optional login: own scorecard read only (Q-09) |

Multi-responsibility people hold **one account with several role templates** (Aya = Sales member + Events manager; Malak = Sales member + Partner coordination; Mohamed = Operations manager (+ reader)). PLU already supports multiple roles per account (`addMemberRole`/`removeMemberRole`).

### 6.3 Sensitive fields (field-level)

| Field group | Who reads | Who writes |
| --- | --- | --- |
| Salary, additions, deductions, final payroll, transfer | Owner | Owner |
| Sales variable pay, backend bonus, KPI reward amounts | Owner; the employee for **own** amounts only after owner release (Q-10) | System |
| GP, direct costs, Ossos revenue | Owner, Finance; managers see department aggregates; sellers see none | Finance (costs), system (GP) |
| Transaction value (seller-entered) | Seller (own), managers, finance, owner | Seller |
| Phone / client contact | Owner of lead, department manager, finance (via invoice), marketing? (no — not in queue import) | Seller |
| Attribution verified source | Everyone with lead read (read-only), Marketing writes | Marketing |
| Follow-up notes / quick notes | Owner of lead, department manager | Seller |
| Exception logs | Author manager, owner; the named employee? (not stated — Q-11) | Manager |

### 6.4 Not to be inferred

- Department ≠ access: Malak is in "Events" but has Partner Control (cross-department) and *no* Flowers KPI although she has a Flowers file.
- Folder name ≠ privacy: the folder `Individual Seller Input — Private` contains only archives/templates; the real private files sit under the department folders.
- Being a manager ≠ seeing payroll: no manager sees salary; `Payroll Transfer` deliberately has no salary columns.
- Being Finance ≠ approving KPIs: Amr verifies money, not KPI evidence (reviewer = line manager; approver = owner).
