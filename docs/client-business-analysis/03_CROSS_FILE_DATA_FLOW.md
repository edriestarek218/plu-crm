# 03 — Cross-File Data Flow

How the client's workbooks are wired together, reconstructed from the `IMPORTRANGE`, `QUERY`, `FILTER`, `VSTACK`, `XLOOKUP`, `COUNTIFS`/`SUMIFS` formulas and the `CONNECT …` authorisation sheets found inside the exports. Spreadsheet IDs are the Google Sheets document keys embedded in the formulas; they identify which exported workbook a feed points at. Where the export kept only cached values (Google drops some array formulas on export) the direction is inferred from identical IDs and headers and is marked *(cached)*.

## 1. Spreadsheet ID → workbook map

| Google Sheets ID | Workbook in `data/` | Status |
| --- | --- | --- |
| `1VSU3Iz28EFcIzaTPBRuSmIKFReWHaFoRn4Q_MSvPKw8` | **W30 `P&L — Manager Controls.xlsx`** (tabs requested: Finance Exceptions, Finance Order GP Ledger, Flowers Live Output, Flowers Missing Follow-up — LIVE, Import - Flowers/Events Central, Payroll Transfer, Month-End Control, Verification Output, Verified GP Gate, Marketing dashboard source) | Present. Earlier PLU docs recorded this ID as missing (D16/MS-4); that was wrong |
| `1IqKxwAlTSO0Rn_oSlmyTgQ6RE2MXT1X_Je11VVocDoM` | W03 `P&L — Flowers Sales Operations — LIVE.xlsx` | Present |
| `1Lo_JJnHUoI9s98bQav98TGBIphdi6PhDIJW7FdYQzx8` | W15 `P&L — Events Sales Operations — NEW.xlsx` | Present |
| `1Ot3mgChXFdwWHWpSG5IevI7-bJm-1yfOH-qKiFT481U` | Old Events Central (pre-"NEW"), still listed in W30 `CONNECT CENTRAL FEEDS` r3 and used by archive/test MC copies | **Not exported — stale authorisation row; live data comes from `1Lo_JJ…` (Events KPI Evidence Feed formula, EV-CENT IDs in Import - Events Central)** |
| `1TOS_52pRUDBAurZ6jeBuBaYsqC6z1fj4oFQOYNvlqXw` | W01 `P&L — Finance Operations — LIVE.xlsx` | Present |
| `1Ty-l6amTARarbm4vL39iptT2QiWABB4wwDHDsr5K2Yk` | W04 `P&L — Mohamed — Monthly Operations Input.xlsx` | Present |
| `1HujFLzW60ALtIxB9ucdYy5f2Uv9aivUarYRbYZImiwc` | W16 `P&L — Aya — Monthly Operations Input.xlsx` | Present |
| `1bzR2EdCWSv17bZowK5Rj7vwrXtHhvoxLSyUSSh7tkaE` | W31 `P&L — Ahmed Halaby — سجل التشغيل الشهري.xlsx` | Present |
| `1WHnjirQ4kP5YB6-RhWfCIz7ZSBNgO60IZFKhVrQp49Y` | Osama — Monthly Operations Log (Warehouse; also source of `Floristry Supply Waste Feed`) | **Not exported (B-04)** |
| `13c8OHMb5iVpmlf41YYrsjU9t8b1b2kqOab8WvVWDyiE` | Salma — Monthly Operations Log | **Not exported (B-04)** |
| `18tw0T2cLDjilOvp4dIG7wPfZvL8eN-j_c594rv59IF8` | Amr — Monthly Finance Operations Log | **Not exported (B-04)** |
| `1nzXIHNDMTiGOy7vAHVr4VwJVp9FHDuNjd2uBWrGjHpM` | W05 Flowers — Radwa | Present |
| `1oBkOEepidxLqoS_0Au7Q2-7voxTaQ-TTsADyTLv8tVM` | W06 Flowers — Mai | Present |
| `1f7CyIzRZToWrp7kjxXzrP8eUSFkRtKjzXEAY9PgoW6k` | W07 Flowers — Abd El Rahman | Present |
| `1c60aCYABFipMQJFKUHaBgku5VanVamJNltGDHYGiUBM` | W08 Flowers — Adham | Present |
| `1_bE8n1rjZLVpPDeOUL-2h6xmsvaV-kwHSZuQpKRIzVQ` | W09 PRIVATE — Flowers — Malak | Present |
| `1GbisqyXYMKHEJpSPbb5qgO1FHILXKUQ5VpMLjHbxCJw` | W17 Events — Aya | Present |
| `1aYWLUMx82BKKIONs2sAbpXwP0cAly-B3DJsraUnvXSg` | W19 Events — Malak | Present |
| `1UX-r999AtINok5ZsFG5sg7SAuOkcY45Hgm7wB2H0g78` | W18 Events — Ethar | Present |
| `1QW-AaomeLSjxrWb1ZJp1gIr1L-E0Nw0wgHC_S6q_T0Q` | Marketing `Lead Registry` source used by `Import - Marketing` in central/private files | **Not exported.** W28 `P&L — Marketing Operations.xlsx` has a `Lead Registry` sheet with the expected headers but the ID differs → either a separate "attribution output" sheet or an older Marketing file (B-04) |
| `1S6wriTW…`, `1962mcq2…`, `13W85W5f…`, `1emG0o2b…`, `1hFx7-FL…`, `1aI-14dz…` (Flowers) · `17OcTlN_…`, `1lqembLb…`, `1Ju4dTKF…`, `1Cy45Kpe…` (Events/MC) | Pre-cutover private seller files / old central files | Referenced only by ARCHIVE / DO NOT USE / TEST workbooks. Historical (B-05) |

## 2. Feed-by-feed relationship table (live files only)

| # | From (authoritative source) | To (dependent view) | Mechanism | Key | What moves |
| --- | --- | --- | --- | --- | --- |
| F1 | W05–W09 private `Lead Entry` A:W | W03 `IMPORT — <seller>` → `Private Lead Feed` → `Lead Tracker`, `Seller Feed` | IMPORTRANGE + VSTACK | Lead ID (`FL-xxx-#####`) | Every Flowers lead, seller-entered fields, flags, transaction value |
| F2 | W05–W09 private `Follow-up Log` | W03 `Private Follow-up Feed` → `Follow-up Log`, `Follow-up KPI`, `Flowers Follow-up Action Queue` | IMPORTRANGE + VSTACK | Lead ID + Due | Follow-ups (history preserved) |
| F3 | W03 `Private Lead Feed` | W30 `Import - Flowers Central` → `Record Verification`, `Finance Order GP Ledger`, `Flowers KPI Evidence Feed`, `Flowers Missing Follow-up — LIVE` | IMPORTRANGE *(cached)* | Lead ID, Invoice | Sales-side record for verification |
| F4 | W03 `KPI Evidence`, `Order Accuracy KPI`, `Attendance & Handover KPI` | W30 `Flowers KPI Evidence Feed`, `Flowers Accuracy Feed`, `Flowers Attendance Feed` → `Flowers KPI Calculation` → `KPI Score Control` | IMPORTRANGE | Month + Salesperson | Monthly KPI inputs |
| F5 | W30 `Flowers Live Output` | W03 `Import - Manager Controls` → `Lead Tracker` (Net Revenue, Actual GP, Finance/Manager Verified, Financially Completed, Chocolate/Boxes, Google Review Link) | IMPORTRANGE | Lead ID + Invoice | Verified finance values back to the department view (col K `#REF!`, DQ-01) |
| F6 | W30 `Flowers Missing Follow-up — LIVE` | W04 `Missing Follow-up — LIVE` | IMPORTRANGE | Lead ID | Mohamed's chase list |
| F7 | W04 `Daily Sales Task Assignment` × `Task Standards` → `Seller Task Feed — LIVE` | W05–W08 `My Shift Tasks` | QUERY(IMPORTRANGE) where seller = me | Date \| Shift \| Seller \| Task | Daily tasks per seller |
| F8 | W05–W08 `Task Detail Feed` | W30 `Flowers Seller Task Detail — LIVE` → `Flowers Seller Task Control`, `Flowers Task KPI Evidence`, `Flowers Daily Evidence Register` | IMPORTRANGE | Month \| Seller \| Task Key | Seller task outcomes |
| F9 | W04 `Seller Task Exceptions` | W30 `Flowers Seller Task Exceptions` | IMPORTRANGE | Task Key | Mohamed's rulings |
| F10 | W04 `Monthly Operations Log` | W30 `Manager Input — Mohamed` → `Manager Exception Control — LIVE` → Backend KPI evidence | IMPORTRANGE *(cached)* | System Ref `OPS-yyyymm-###` | Flowers/operations exceptions |
| F11 | W17–W19 private `Lead Entry`, `Follow-up Log`, `Assigned Lead Updates`, `Contact History — ENTRY`, `Event Closure` | W15 `Import - <seller> Private / Follow-ups / Assigned Updates`, `Contact History — ALL`, `Private Event Closure Feed` | IMPORTRANGE + QUERY/VSTACK | Lead ID (`EV-<seller>-…`, `EV-CENT-…`) | Seller-entered Events data |
| F12 | W15 `Events Lead Entry` ⊕ `Import - * Assigned Updates` → `Effective Central Leads` | W17–W19 `Assigned Leads` → `My Leads` | QUERY(IMPORTRANGE) where `Col9 = <seller>` | Lead ID | Centrally created leads routed to their Sales Owner (round-robin) with the seller's own overrides applied |
| F13 | W15 `Events Lead Entry` T `Phone` | W17–W19 `My Leads` V `Phone` | IMPORTRANGE | Lead ID | Phone shown read-only to seller |
| F14 | W15 `Private Lead Feed`, `KPI Evidence`, `Operations KPI`, `Events Extended KPI` | W30 `Import - Events Central`, `Events KPI Evidence Feed`, `Events Extended KPI Feed` → `Events KPI Calculation` | IMPORTRANGE | Lead ID / Month + Salesperson | Events records and KPI inputs |
| F15 | W30 `Verification Output` | W15 `Import - Manager Controls` → `Lead Tracker` (Finance/Manager verified, Approved GP, Final Control Status) | IMPORTRANGE | Invoice + Lead ID | Control results back to Events view |
| F16 | W15 `Aya Event Selector Feed` | W16 `Event Selector LIVE` → `Monthly Operations Log` dropdown | IMPORTRANGE | "Date \| Location" | Won events for Aya's log |
| F17 | W16 `Monthly Operations Log`, `Date Change Control` | W30 `Manager Input — Aya`; W15 `Event Date Change Control` *(same structure; direction cached)* | IMPORTRANGE | System Ref / Change ID | Events exceptions, date changes |
| F18 | W31 `توزيع الشغل اليومي`, `فحص الوردية اليومي`, `سجل التشغيل الشهري` | W30 `Floristry Assignment Feed`, `Floristry Shift Check Feed`, `Manager Input — Ahmed` → `Floristry KPI Calculation` → Backend KPI | IMPORTRANGE | Date + Reference ID + names | Florist job participation, shift checks, exceptions |
| F19 | W30 `Import - Flowers/Events Central` (invoice, client) | W31 `Reference Lists` | IMPORTRANGE | Invoice / Lead ID | Dropdown values for Ahmed |
| F20 | Osama / Salma / Amr log workbooks (**not exported**) | W30 `Manager Input — Osama/Salma/Amr`, `Floristry Supply Waste Feed` | IMPORTRANGE | — | Warehouse/marketing/finance exceptions, flower waste EGP — **blocked** |
| F21 | W01 `Ososs Orders Import — LIVE`, `Finance Signoff — LIVE`, `Ososs Chocolate Import — LIVE` | W30 `Finance LIVE — Orders Feed`, `Finance LIVE — Signoff Feed`, `Finance LIVE — Chocolate Feed` → `Finance Order GP Ledger`, `Verified GP Gate`, `Stable Finance GP`, `Chocolate Invoice Summary` | IMPORTRANGE | Invoice (`#INV-26-####`) ↔ Lead ID | Ossos revenue/cost, Amr's review decisions, chocolate lines |
| F22 | W30 `Finance Exceptions`, `Finance Order GP Ledger` | W01 `Finance Signoff — LIVE`, `Missing Invoice Control — LIVE` | FILTER(IMPORTRANGE) | Invoice | Exceptions for Amr to resolve; reconciliation status |
| F23 | W01 `Ososs Orders Import — LIVE` | W29 `Partner Control` (Lead ID, Order Date by invoice), `Growth Opportunity Pipeline` (Realized Revenue/GP) | IMPORTRANGE + XLOOKUP/SUMIF | Invoice | Finance truth for partner orders |
| F24 | W30 `Payroll Transfer`, `Month-End Control` | W02 `Import — Payroll Source`, `Import — Month-End Source` → `Owner Payroll — LIVE`, `Owner Month-End — LIVE` | IMPORTRANGE | Month + Dept + Employee | Variable pay, backend bonus, lock & verification flags, department results |
| F25 | W03 `Seller Feed`, W15 `Seller Feed` | W28 `Queue Import - Flowers / Events` → `Attribution Queue`, `Attribution Triage — AUTO`, `Acquisition Evidence — AUTO`, `Marketing KPI Evidence` | IMPORTRANGE | Lead ID | Lead id, channel, source note, campaign id, owner (no finance values) |
| F26 | Marketing `Lead Registry` (ID `1QW-…`, **not exported**) | W03/W15 `Import - Marketing` → `Lead Tracker` attribution columns | IMPORTRANGE | Lead ID | Verified acquisition source — **blocked**; currently empty/`#REF!` |
| F27 | W30 `Month-End Control` / `Payroll Transfer` | W28 `Marketing Business Dashboard` | IMPORTRANGE | Month | Revenue/GP for CAC/ROAS (shows "NOT YET VERIFIED") |
| F28 | W30 `Payout Rules`, `Payroll Cycle Control`, `Backend KPI Matrix — LIVE` | W30 internal: `Employee Payout Summary`, `KPI Score Control`, `Backend KPI — LIVE`, `Commission Reconciliation — AUTO` | LOOKUP bands, SUMIFS by cycle window `EOMONTH(M,-2)+26 … EOMONTH(M,-1)+25` | Month, Dept, Employee | Commission %, KPI reward, backend bonus |
| F29 | W01/W03/W05–W08 | seller `My Target` sheets | Manual (typed by management) | — | Individual targets (no formula link; Q-15) |

## 3. Shared identifiers

| Key | Format | Issued by | Used in |
| --- | --- | --- | --- |
| Flowers Lead ID | `FL-RAD-00001` … (`RAD`, `MAI`, `ABD`, `ADH`, `MAL`) | Private `Lead Entry` + `ID Registry` (never reused) | All Flowers sheets, Manager Controls, Finance `Lead ID`, Marketing queue, Ahmed reference lists |
| Events Lead ID | `EV-CENT-#####` (central), `EV-AYA-#####`, `EV-ETHAR-P-#####`, `EV-MALAK-P-#####` | Central `Events Lead Entry` (row-based) or private `ID Registry` | All Events sheets, Manager Controls, Finance, Aya selector |
| Invoice / Order No. | Ossos `#INV-26-####` — sellers enter digits only; displayed with prefix | Ossos (external) | Finance imports, GP ledger, Partner Control, seller lead rows, chocolate lines |
| Payroll cycle / Month | `MMM-YYYY`; cycle = 26th prev month → 25th | `Payroll Cycle Control` | KPI windows, payout, payroll |
| Employee name | Free text constant per file ("Radwa", "Abd El Rahman", "Mohamed Amin") | Roster `Employee Ownership Control` | Every per-person formula (`where Col4='Radwa'`) — a CRM must replace this with user ids |
| System Ref / Incident / Change IDs | `OPS-yyyymm-###`, `INC-####`, `DATECHG-####`, `GO-#####`, `T-####` | Formula counters in each log | Manager inputs, incident/date-change control, pipeline, marketing tasks |
| Task Key | `Month|Seller|Task Key` | `Seller Task Feed — LIVE` | Task system |

## 4. Authoritative sources vs dependent views

| Data | Single source of truth | Dependent copies (read-only) |
| --- | --- | --- |
| Lead & follow-up facts (Flowers) | Seller's private `Lead Entry` / `Follow-up Log` | Flowers central `Lead Tracker`, MC `Import - Flowers Central`, Marketing queue |
| Lead facts (Events, seller-created) | Seller's private `Lead Entry` | Events central `Private Lead Feed`, MC |
| Lead facts (Events, central-created) | `Events Lead Entry` **overridden by** the owner's `Assigned Lead Updates` → `Effective Central Leads` | Seller `Assigned Leads` / `My Leads`, MC |
| Revenue, cost, GP, verification | Finance `Ossos … Import — LIVE` (+ Amr's `Finance Reviewed?`) → MC `Verified GP Gate` | Central `Lead Tracker` finance columns, Partner Control, month-end |
| Approval / completion status | MC `Record Verification`, `Verification Output` | Central imports, Finance signoff, payout |
| Commission / KPI / bonus | MC `Payout Rules`, `KPI Score Control`, `Backend KPI — LIVE` | `Payroll Transfer`, Owner payroll, seller `My Target` (manual mirror) |
| Salary, additions, deductions, transfer | Owner `Owner Payroll — LIVE` only | none (by design) |
| Targets | MC `Month-End Control` (dept) and `Employee Payout Summary` (individual) | seller `My Target` (manual copy) |
| Attribution | Marketing `Lead Registry` (not yet live) | Central `Import - Marketing` |
| Roster & roles | MC `Employee Ownership Control — LIVE` | Owner payroll `Role` (stale), manuals |
| Tasks | Mohamed `Daily Sales Task Assignment` + `Task Standards` | Seller `My Shift Tasks`, MC task sheets |
| Floristry evidence | Ahmed's Arabic sheets | MC floristry feeds |

## 5. Data-flow diagram

```mermaid
flowchart LR
  subgraph SELLERS["Sales entry (private files)"]
    FR["W05–W08 Flowers sellers\nLead Entry · Follow-up Log · My Shift Tasks"]
    FM["W09 Malak Flowers overflow"]
    ES["W17–W19 Events sellers\nLead Entry · Assigned Lead Updates · Follow-ups · Contact History"]
  end
  subgraph CENTRAL["Department consolidation"]
    FC["W03 Flowers Central LIVE\nLead Tracker · KPI Evidence · Seller Feed"]
    EC["W15 Events Central NEW\nEvents Lead Entry (round-robin) · Effective Central Leads\nDate Change · Incident Log · KPI sheets"]
  end
  subgraph MGR["Manager inputs"]
    MO["W04 Mohamed\nTask Assignment · Standards · Exceptions"]
    AY["W16 Aya\nOps Log · Date Change"]
    AH["W31 Ahmed Halaby\nDaily work · Shift check · Log"]
    OS["Osama / Salma / Amr logs\n(not exported)"]
  end
  subgraph FIN["Finance"]
    OSS[("Ossos invoicing\n(external)")]
    FL["W01 Finance LIVE\nOssos imports · Direct costs · Signoff"]
  end
  MC["W30 Manager Controls\nRecord Verification · Verified GP Gate\nPayout Rules · KPI engines · Backend KPI\nClosed Months · Payroll Transfer"]
  OWN["W02 Owner Payroll & Month-End\n(salary, approval, transfer)"]
  MK["W28 Marketing\nAttribution queue · Lead Registry · Campaign spend"]
  PC["W29 Partner Control\n(Malak · Amr · Osama)"]

  FR -- "F1/F2 leads, follow-ups" --> FC
  FM --> FC
  MO -- "F7 tasks" --> FR
  FR -- "F8 task outcomes" --> MC
  MO -- "F9/F10 exceptions, rulings" --> MC
  FC -- "F3/F4 records, KPI evidence" --> MC
  MC -- "F5 verified values" --> FC
  MC -- "F6 missing follow-ups" --> MO
  ES -- "F11 private leads, updates" --> EC
  EC -- "F12/F13 assigned leads, phone" --> ES
  EC -- "F14 records, KPI evidence" --> MC
  MC -- "F15 control status" --> EC
  EC -- "F16 won events" --> AY
  AY -- "F17 exceptions, date changes" --> MC
  AH -- "F18 floristry evidence" --> MC
  MC -- "F19 reference lists" --> AH
  OS -. "F20 blocked" .-> MC
  OSS -- "CSV paste" --> FL
  FL -- "F21 orders, signoff, chocolate" --> MC
  MC -- "F22 exceptions, ledger" --> FL
  FL -- "F23 invoice → lead" --> PC
  MC -- "F24 variable pay, locks, month-end" --> OWN
  FC -- "F25 seller feed" --> MK
  EC -- "F25 seller feed" --> MK
  MK -. "F26 Lead Registry (blocked)" .-> FC
  MK -. "F26" .-> EC
  MC -- "F27 revenue/GP" --> MK
```

## 6. Observations that matter for the CRM

1. **Everything funnels through Manager Controls.** It is simultaneously the verification ledger, the rule engine (commission bands, KPI weights, backend matrices), the roster, the cycle calendar and the payroll bridge. In the CRM these are separate concerns: records + statuses (CRM data), configurable rules (owner-maintained settings), roster (accounts/roles), period calendar (settings), payroll bridge (owner-only export).
2. **Every per-person view is a filter.** Seller files, `Import — <seller>`, `where Col4='Radwa'`, `Manager Input — <name>` are all the same data filtered by a name constant. One table + row-level ownership replaces 13 private files and ~40 import sheets.
3. **Identity is by free-text name.** Formulas match "Radwa", "Mohamed Amin", "Abd El Rahman"; Ethar's and Malak's files contain mis-typed owners ("eng marwa"). The CRM must bind records to user accounts.
4. **Invoice is the finance join key; Lead ID is the sales join key.** Mismatches between the two are the main exception class (`MISSING LEAD ID`, `OSSOS / SALES MISMATCH`). The CRM needs an explicit lead ↔ invoice link with exception handling.
5. **Writes back to source are forbidden**; every manual says "correct the source entry or evidence instead". Corrections after a month closes go through `Correction Log`.
6. **Three sources are outside the export** (Osama, Salma, Amr logs; Marketing Lead Registry source; old Events Central ID). Their *structure* is known from the receiving sheets (`Manager Input — <name>` headers: Date, Reference, Area, Employee/Owner, Record Type, Category, What happened, Action, Status, Evidence, System Ref); their *content* is not and must not be assumed.
