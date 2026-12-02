# Phase 00 — Product discovery and architecture

Date: 2026-12-02.
Status: discovery complete. No new product code in this phase.
Working name: PLU. The brief uses both “ScoreTech” and “Scortech”. The attribution stays configurable. Neither spelling is treated as a cleared legal mark.

Petals & Leaves is the first tenant. It is not the product schema.

## Decision

Keep the existing `plu/` workspace. Do not reset it, and do not create a second application.

Build PLU as one modular monolith with four layers:

1. Platform: one organization per client, authentication, and server-enforced permissions.
2. Universal CRM: parties, leads, pipeline, history, tasks, inbox, tickets, and external document references.
3. Configuration: stable field keys, a restricted formula engine, validation, reference lists, page layout, and history.
4. Tenant extensions: Petals & Leaves commercial verification, KPI, commission, payroll, partner control, and marketing attribution.

The database is one shared schema. Every business row carries `organization_id`. Departments are data, not databases.

External systems enter through XLSX and CSV mapping profiles. A source-system name may appear inside a mapping profile and in source documentation. It does not appear in core table or column names, and it does not appear in general-purpose screens.

## What was inspected

43 workbooks under `data/` were opened read-only, including hidden sheets. The six operational masters have no defined names. Data validations, header rows, and formula text were recorded in `plu/audit-raw/phase00_structure.json`.

The 13 October 2026 bilingual manuals were read from the DOCX files. Those are the newest manuals in the folder. The events manual file whose name says “superseded” was not used. PDF twins were not treated as a second set of rules.

The two finance LIVE workbooks already had a cell-level formula catalog. That catalog still stands. A later string-only scan undercounted their formulas because Excel stores the invoice calculations as array formulas. Flowers import `K2` and `L2` were opened again and are array formulas, not cached numbers.

Archive, test, sandbox, backup, recovery, and “DO NOT USE” files were inventoried and are not operating sources. The 13 October common manual says the same thing.

## Documents that are not in this workspace

These were requested and were not found. Nothing from them was invented.

| Requested set | What exists instead |
|---|---|
| 07 Individual Monthly Results | No folder. Monthly results that do exist are sheets inside Manager Controls, seller files, and the owner workbook |
| LIVE FINAL — 13 Oct 2026 — Revised Tab-by-Tab & Column-by-Column Manuals | No folder. The 13 October manuals inside `FINAL Bilingual Manuals` contain some column tables, and every file in that folder is named ARCHIVE |
| FINAL LIVE Activation Training Pack | No folder |

Google spreadsheets referenced by `IMPORTRANGE` are also absent. Cached `IFERROR(__xludf.DUMMYFUNCTION(...), cached)` cells are the last exported value. They are not formulas PLU can recalculate. The finance external spreadsheet id already recorded in `WORKBOOK_INVENTORY.md` remains unresolved.

## Product boundary

PLU stores customers, commercial activity, follow-up, approval, evidence, and references to documents that another system issued.

PLU does not keep an accounting ledger, a stock ledger, a purchasing cycle, payment execution, or official invoice generation. Warehouse and production manuals describe evidence, handover, and KPI review. Those become dated evidence and approval steps. They do not become inventory or procurement modules.

Finance KPI lines for cash reconciliation and inventory accuracy are evidence categories. The supporting report stays outside PLU. PLU stores the evidence reference and the review result.

Imported invoice amounts and the three published gross-profit formulas are client calculations on imported commercial facts. They are not an accounting system. Chocolate line revenue is not an input to invoice gross profit. That separation is already in the formula catalog and stays.

## Source authority

| Source | Use |
|---|---|
| 13 Oct 2026 manuals, except the superseded events DOCX | Current operating rules and role boundaries |
| Files whose names say LIVE, and that are not also test or archive | Current operating workbooks |
| `P&L — Events Sales Operations — NEW.xlsx` | Only non-archive events central workbook. The manual calls this the central LIVE file. The filename does not |
| Private seller files that are not archive, backup, or test | Current seller input. Each seller file is a private view, not a second lead model |
| `P&L — Manager Controls.xlsx` | Approval, KPI, month close, and payroll transfer. Hidden sheets included |
| `P&L — Marketing Operations.xlsx` | Attribution and campaign evidence |
| `P&L — Partner Control.xlsx` | Collaboration-gift control and a growth pipeline |
| `P&L — Ahmed Halaby — سجل التشغيل الشهري.xlsx` | Production evidence log |
| Archive, TEST, SANDBOX, BACKUP, RECOVERY, DO NOT USE, superseded | History or fixtures only |

## Conflicts that stay open

| ID | Fact in the files | Consequence |
|---|---|---|
| P0-1 | Three requested folders are absent | Individual monthly results, the tab-by-tab manual set, and the training pack cannot be traced |
| P0-2 | The flowers manual names Radwa, Mai, Abd El Rahman, and Dina. The live private files are Radwa, Mai, Abd El Rahman, Adham, and Malak. There is no Dina workbook | Seller roster is not settled. Adham is not deleted and Dina is not invented |
| P0-3 | Events central file is named NEW | It is the candidate master, with the name mismatch recorded |
| P0-4 | Every manual filename says ARCHIVE, including 13 October | 13 October is still the newest set present. A newer “LIVE FINAL” set is not here |
| P0-5 | Finance signoff in the manual is an entry table: invoice, lead, department, approved, date, evidence, notes. The live signoff sheet is an exception queue fed from outside, with conflicting header and validation types (D11–D14) | Signoff is not a page until one layout is chosen |
| P0-6 | Current columns `ososs_provisional_net_profit` and `ososs_customer_id` name a source system | Allowed only as existing debt. A later approved migration renames them to neutral external-reference fields and keeps the old labels in the mapping profile |
| P0-7 | Client name is free text. Phone / WhatsApp appears as an auto column on follow-up. No customer master sheet was found | Do not merge people by name |
| P0-8 | Events has an Operational Incident Log. Nothing in the manuals defines a ticket | Incidents stay a client evidence log. Universal tickets are a separate object |
| D10–D20 | Already recorded payroll, signoff, chocolate-language, and translation conflicts | Those formulas stay unpublished |

The brief spells the vendor “ScoreTech” in the title and “Scortech” in the attribution line. The product stores the attribution as configuration. This phase does not choose a spelling.

## How the business actually links records

The 13 October manuals name two links: Lead ID, and Invoice / Order No.

- One Lead ID is one master lead. Flowers and events both say this.
- Follow-up is append-only. A new contact adds a row. It does not replace the lead and it does not create another lead.
- An invoice number is an external document reference. It is not the lead’s identity. Finance already has two flowers rows for the same invoice number. Both are kept.
- A lead can exist with no invoice. An imported invoice can lack a lead id. The current status formula labels that `MISSING LEAD ID`.
- The external customer id on an invoice import is a source-system identifier. It is not a PLU contact id.
- Partner Control is a separate case, opened when flowers Lead Entry says Collaboration Gift Attached. Sales does not re-enter the order there. Malak owns the case. Finance and warehouse confirm their own steps. Closure does not rewrite the lead.
- Marketing verifies attribution on the existing lead. It does not overwrite the seller’s source note to force a match.
- Manager review, finance verification, and owner approval are different acts. Aya approves events operations and does not approve finance. Mohamed approves flowers operations. Amr verifies finance. Payroll approval is owner-only.
- Malak’s flowers overflow has no individual flowers target. Her events selling and her manager KPI are separate rewards. Aya’s events sales reward and events manager KPI are separate.

Private files, central trackers, seller feeds, and manager import sheets are repeated views of the same leads and follow-ups. PLU keeps one lead and one follow-up history. Imports carry provenance. They do not create a second lead table per seller or per department.

## Requirement classification

| Object | Class | Where it lives |
|---|---|---|
| Lead Entry, Follow-up Log, client name, channel, next action | Operational data | Universal lead, contact, and activity. Petals fields are extension columns |
| Invoice number, amounts, external customer id, chocolate lines | Imported data | External document reference plus a Petals commercial dataset |
| Duplicate count, calculated gross profit, review status | Calculated data | Published client formulas. Already in the engine |
| KPI scores, commission, salary, additions, deductions, transfer | Confidential calculated and operational data | Owner workspace. Not granted by an administrator role |
| Campaign list, task standards, KPI matrix, reference lists, dropdowns | Reference data and configuration | Configuration studio and reference lists |
| Private file, central tracker, seller feed, manager import of the same lead | Duplicate representation | One record, many import profiles |
| Archive, backup, pre-cutover, recovery snapshot | Historical data | Retained on disk. Not loaded as current truth |
| Manager verified, finance verified, owner approved, partner closed, month closed | Approval workflow | Explicit status history. Closed periods do not recalculate |
| KPI evidence sheets, month-end, missing-invoice control, attribution queue | Report | Built from stored facts after the inputs exist |
| Acceptance Test sheets | Automated test | Fixtures. Not pages |
| START HERE, READ ME, 2027 guides, manuals | Documentation | Role-scoped help |
| `IMPORTRANGE` caches and `COMPUTED_VALUE` spills | Unresolved external calculation | Provenance only. Not published |

## Universal CRM core

These objects have their own stable identifiers. A customer can have many leads, conversations, and tickets. A message does not create a ticket.

| Object | Identity | Petals source, when one exists |
|---|---|---|
| Organization | Tenant id | Petals & Leaves is the first tenant |
| User, team, department | Stable ids | Roles named in the manuals |
| Account | Company id | No company master in the files. The object exists for later tenants |
| Contact | Contact id | Client / Contact text, until a real person record is created. No automatic merge |
| Lead | Lead id | Flowers and events Lead Entry |
| Opportunity | Opportunity id | Growth Opportunity Pipeline and PR opportunities are client pipelines, not the only pipeline |
| Pipeline and stage | Configuration | Lead status values differ by workbook. Stages are configured, not hardcoded from one sheet |
| Follow-up and task | Activity id | Follow-up logs and shift-task sheets |
| Conversation and message | Separate ids | No inbox sheet exists. Channels are dropdown values and evidence references |
| Ticket | Ticket id | Not the incident log and not one-per-message |
| External order reference | Reference id plus source key | Invoice / Order No. |
| External invoice reference | Reference id plus source key | Same number, typed as an invoice reference. PLU does not issue the invoice |
| Note and evidence | Append-only | Quick notes, evidence reference, correction log |
| Audit event | Event id | Already started for the invoice page |

Inbox and tickets are designed now and built as local records before any messaging provider. WhatsApp, Instagram, Messenger, and automatic customer replies stay out of the foundation phases. Entry Channel may store the word WhatsApp as a fact the seller typed. That is not a channel connection.

## Petals & Leaves extension

Extension datasets hang off the core by lead id and external document reference. They are not columns on a universal customer table.

| Extension | Grain | Rule already read |
|---|---|---|
| Commercial invoice import | One row per imported invoice, per department | Flowers and events share a shape. Duplicates stay. Amount is imported. Gross profit is `amount - material - actual delivery - other direct`, and any blank input leaves the result blank |
| Chocolate lines | Product line | Quantity times net sales. Box/tray is a separate line measure. Not added to invoice gross profit |
| Finance verification | One review of a lead plus invoice reference | Distinct from owner payroll approval |
| Partner case | One control case | Collaboration flag on the lead. Handover steps have different owners |
| Marketing attribution | One verification of a lead | Seller source note is preserved |
| KPI evidence and score | Person, month, indicator | 100% is the job standard. 110% and 120% need documented exception and owner approval when the indicator says exceptional only |
| Commission and payroll | Person, month | Owner-only. Live payroll formulas and the acceptance sheet disagree (D17, D18). Unpublished |
| Month close | Period | `Closed Months` exists. Approved payroll and a closed period are not recalculated because a formula later changes |
| Production and warehouse evidence | Dated log or handover | Arabic production log and warehouse handover confirmation. Not stock |

Seller privacy is a permission: a seller reads and writes their own leads. A manager reads the team. Finance reads commercial verification. Owner-finance reads payroll. Those are grants, not copies of the table.

## Data exchange

Canonical records inside PLU. Mapping profiles outside them.

A profile stores the file shape, the external field names, the canonical keys, type checks, and the deduplication key. The flowers invoice profile may label the source “Ossos” or “Ososs”. Both spellings occur in the workbooks. The profile keeps the historical name. The canonical fields do not.

Each imported row keeps batch, file name, sheet, row number, actor, and external ids. Preview happens before commit. Blank stays null. Zero stays zero. Text is not coerced to zero. Re-import of an invoice updates imported columns and leaves a blank manual cell on delivery or other direct expense as already stored. That rule is D3 and stays.

If two stored rows share a department and invoice number, automatic matching stops and asks which row is being updated. That case is in the flowers file.

## Configuration studio

The studio is a restricted workspace, separate from seller and finance entry.

- Column manager: add, rename, hide, reorder, archive. The key does not change when the label changes. Archive is refused while a published formula depends on the field.
- Equation studio: edits a draft. The original spreadsheet expression and its cell address stay beside the restricted expression.
- Formula testing: publish is a separate act after tests pass. A passing test does not publish itself.
- Validation rules and reference lists: dropdowns from the workbooks become lists, not code.
- Page configuration: which fields, which order, who can edit.
- Roles and permissions.
- Configuration history: who published which version.

The formula language is an expression tree. It allows field references, blank tests, comparison, and/or, if, decimal arithmetic, and constrained aggregates that the engine can prove. It rejects `eval`, SQL, arbitrary scripts, `IMPORTRANGE`, and volatile spreadsheet functions. Cross-dataset lookup is added only when a specific approved formula needs it, as a named operation with tests, not as a general spreadsheet.

Unresolved financial expressions are not published. Cached Google results are not used as the expected answer unless the inputs and the expression are both in the local file and the result is recomputed in decimal arithmetic.

## Security

Authentication stays server-side. Every read, write, import, export, calculation, and formula publication checks the actor, the organization, and the permission.

Permissions are separate for workspace, page, record, field, action, and export. An administrator can manage users without receiving salary, incentive, or owner-payroll fields. Owner finance is a different workspace from finance operations.

Synthetic data is the default seed. Private seller workbooks are not loaded until a phase explicitly approves that import, and then only through a profile, into the owning tenant.

## Navigation and visual system

The dashboard is the landing page. A workspace switcher and a role-based sidebar follow. Flowers and events invoice rows stay one grid with a department filter, which the current invoice page already does. Identical data does not get a second page.

Proposed workspaces, not built in this phase:

| Workspace | Who | Contents |
|---|---|---|
| Dashboard | Signed-in user | Work waiting on that user |
| Customers and pipeline | Sales, managers | Contacts, leads, follow-ups, tasks |
| Inbox and tickets | Later, local only | Conversations and tickets |
| Flowers / Events | Sellers and the operational approver | Views over the same leads |
| Finance operations | Finance and owner | Imported commercial documents and verification |
| Marketing | Marketing | Attribution and campaign evidence |
| Partner control | Named control owner, finance, warehouse | Cases |
| Manager controls | Managers | Review and KPI evidence, without salary |
| Owner finance | Owner grant only | Payroll and closed periods |
| Help | Role-filtered | 13 October manuals |
| Configuration studio | Configuration grant | Columns, equations, permissions |

Palette, once the shell is approved: Deep Emerald `#142C26`, Champagne Gold `#C6AC79`, Warm Ivory `#F4F1E9`, Charcoal `#202421`, Muted Sage `#A8B4A2`, Porcelain `#FFFFFF`. Gold is a restrained accent. Operational type is a sans. Brand headings are editorial. English is LTR and Arabic is RTL. Layout is desktop, tablet, and mobile.

## Existing implementation

The invoice page, column manager, equation studio, decimal formula engine, and PostgreSQL schema are real and tested. They cover one client dataset: imported sales invoices for two departments, three published formulas, and owner versus finance versus sales access.

They are not yet the CRM in this brief.

| Already true | Still required |
|---|---|
| One invoice grid for Flowers and Events | Tenant id on every row |
| Stable field keys and published formula versions | Neutral names for the two source-system columns |
| Null preserved, decimal arithmetic, draft does not change published results | Permission grants below the role level, including a confidential grant an administrator does not receive |
| Import batch and audit events for invoices | Mapping profiles for arbitrary XLSX and CSV |
| Server rejection of sales users on finance actions | Contacts, leads, follow-ups, tasks, inbox, tickets |
| | Dashboard as the home page, workspace switcher, help center |

The invoice page stays. It is not rebuilt in the next phase and it is not treated as the data model for leads.

## Phase sequence

Each later phase is one slice and waits for its own approval.

| Phase | One outcome | Stop before |
|---|---|---|
| 00 | This architecture | Any new feature |
| 01 | Tenant, permission grants, configurable branding, and a role-based dashboard. Synthetic organization only | Leads, imports, payroll, inbox providers |
| 02 | Contacts, leads, and append-only follow-ups, with Petals lead fields as configuration | Bulk load of private workbooks |
| 03 | Mapping profiles, preview, provenance, and a neutral rename of the two source-system invoice columns | New finance pages |
| 04 onward | One approved client page at a time | Chocolate, signoff, payroll, and the other extensions until each phase is approved |

Chocolate remains the next finance page only after the platform can hold it as an extension. It is not Phase 01. Payroll and month-end stay blocked on D17 and D18.

## Traceability

Sheet-level inventory: `plu/audit-raw/phase00_structure.json` and `plu/audit-raw/phase00_operational.txt`.
Manual extracts: `plu/audit-raw/manuals/`.
Finance equations already verified: `plu/docs/FORMULA_CATALOG.md`.
Prior invoice decisions D1–D9 are implemented. D10–D20 remain open in `plu/docs/OPEN_BUSINESS_DECISIONS.md`.
