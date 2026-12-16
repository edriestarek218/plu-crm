# PLU

**PLU is a multi-tenant CRM and commercial-operations platform.** It replaces the operational Excel workbooks a business runs on with one web application. Every permission is enforced on the server, every number shows where it came from, and nothing is invented.

The first tenant is **Petals & Leaves**, a flowers and events business. Their workbooks and job descriptions shaped the requirements. These include the Ossos sales invoice import, finance signoff, owner payroll, month-end, marketing operations, partner control, and the KPI and commission document. The schema underneath is a general product schema, and the tenant-specific logic sits on top of it.

![Owner executive overview](docs/finalization/screenshots/roles/owner-landing.png)

> All screenshots in this README come from local development or test databases. They show synthetic records ("Verify Customer 01", "#INV-SAMPLE-100", "Van question 201773"). Screens that would show real customer conversations or employee salaries are described in text only.

---

## Contents

1. [What PLU is, and what it is not](#1-what-plu-is-and-what-it-is-not)
2. [Project status](#2-project-status)
3. [A tour of the application](#3-a-tour-of-the-application)
4. [Roles and what each one sees](#4-roles-and-what-each-one-sees)
5. [Key business flows](#5-key-business-flows)
6. [Finance rules and published equations](#6-finance-rules-and-published-equations)
7. [Architecture](#7-architecture)
8. [Repository layout](#8-repository-layout)
9. [Data model](#9-data-model)
10. [Getting started](#10-getting-started)
11. [Configuration](#11-configuration)
12. [Databases](#12-databases)
13. [Testing](#13-testing)
14. [Background worker](#14-background-worker)
15. [HTTP API](#15-http-api)
16. [Rust backend (in progress)](#16-rust-backend-in-progress)
17. [Workbook audit tools](#17-workbook-audit-tools)
18. [Open decisions and known gaps](#18-open-decisions-and-known-gaps)
19. [Troubleshooting](#19-troubleshooting)
20. [Documentation map](#20-documentation-map)
21. [Engineering guardrails](#21-engineering-guardrails)

---

## 1. What PLU is, and what it is not

### The problem it solves

Before PLU, the business ran on separate spreadsheets. Sales pasted invoice exports into one workbook, finance checked them in another, the owner kept payroll and month-end in a third, and marketing and partner orders each had their own sheet. Formulas were copied between files, duplicate invoices slipped through, and anyone with the file could see everything, including salaries.

PLU puts all of this in one application:

- **One customer and lead record** shared by sales, support, marketing and finance.
- **One inbox** for customer conversations, starting with WhatsApp.
- **One invoice ledger**, with the client's finance formulas implemented exactly and reviewed by people.
- **Role-based workspaces**, so each person signs in to the work they own and is refused everything else.
- **Import and export** in XLSX and CSV, so the business can keep exchanging files with other systems.

### What PLU deliberately does not do

PLU is **not** an accounting, inventory, procurement or payment system. It stores commercial facts, evidence, approvals, and references to documents that other systems issue, such as the ERP. It never reserves stock, confirms a payment, or issues an invoice. See [`docs/CRM_ERP_OWNERSHIP_MATRIX.md`](docs/CRM_ERP_OWNERSHIP_MATRIX.md).

### Principles you will see on every screen

| Principle | What it means in practice |
| --- | --- |
| **Blank is not zero** | A missing cost leaves gross profit blank. It is never treated as 0. |
| **Nothing is invented** | If the client has not approved a formula, PLU does not calculate it. KPI scores without data say "No data". |
| **Imported vs calculated** | Every figure is labelled as copied from a workbook (imported) or computed by PLU (calculated). |
| **Estimates are not revenue** | Pipeline value is an estimate and is never added to verified revenue. |
| **Server-enforced access** | Hiding a link is not security. Every service function checks the caller's grants and record scope. |
| **Humans approve** | Imports preview before they commit. Finance approves invoices one by one. WhatsApp messages never create records by themselves. |
| **Separation of duties** | The person who submits a KPI set, target or reconciliation cannot also approve it. |

---

## 2. Project status

| Area | State |
| --- | --- |
| Next.js app with a TypeScript server layer | **Operational.** This is the business authority today. |
| PostgreSQL schema (Drizzle migrations `0000` to `0029`) | Operational. Row-level security is forced on tenant tables. |
| Gap closure phases 1–7 (2026-12-16) | Implemented: customer data and pipeline editor, tasks/calendar/requests/automation, email and campaigns, sessions/files/backups/integration tokens, JD operations and draft commission, and the equation library (E5–E107). Plans in [`docs/plans/`](docs/plans/). |
| CRM, inbox, tickets, data exchange, finance, sales ops, admin, analytics | Implemented. Phases 01 to 09 are recorded in `docs/PHASE_*.md`. |
| Role workspaces, KPIs, operations, marketing, partner control | Implemented in the finalization pass. See [`docs/finalization/FINAL_ACCEPTANCE_REPORT.md`](docs/finalization/FINAL_ACCEPTANCE_REPORT.md). |
| Owner payroll and month-end | Implemented. Payroll uses the live Owner Payroll formulas, and month-end values are imported, not recomputed. |
| Duplicate invoice resolution | Implemented and tested on isolated databases. Applying it to the live data is waiting for approval (decision D-1). |
| New app shell, data tables, global search | Milestone 1 implemented. See [`docs/crm-finalization-blueprint/M1_IMPLEMENTATION_REPORT.md`](docs/crm-finalization-blueprint/M1_IMPLEMENTATION_REPORT.md). |
| WhatsApp Cloud API | Adapter, webhook and order intake exist. It runs in **extraction-only mode**: messages are stored and analysed, but nothing is created or sent automatically. |
| LLM providers (xAI Grok, Groq) | Off by default. Grok can be turned on for order extraction only. |
| Rust/Axum backend in `backend/` | **Scaffold only.** It is not authoritative. |
| Month lock, KPI weights and targets, commission bands | Waiting on client decisions. See [Open decisions](#18-open-decisions-and-known-gaps). |

The acceptance report traces 78 requirements from the client files. As of 2026-12-08, 41 are implemented and verified, 14 are partially implemented with the gap listed, 10 need business approval, 4 are missing, 2 are blocked by missing data, and 6 are outside scope.

---

## 3. A tour of the application

### 3.1 Signing in and finding your way

People sign in with an email and password. The login page and the whole application can switch between English and Arabic, and Arabic flips the layout to right-to-left.

![Sign-in page](docs/screenshots/login.png)

After sign-in, each person lands on **their own workspace**. The owner lands on the executive overview, finance on the finance home, support on the inbox, and so on (see [Roles](#4-roles-and-what-each-one-sees)). The shell around every page has:

- **A navigation rail** grouped into Dashboard, My Work, Customers, Sales, Service, Marketing, Partners, Operations, Finance, Owner, Employees, Reports, Studio and Settings. Each person only sees the groups their role allows.
- **Breadcrumbs** that read Organisation › Group › Page.
- **Global search** (Ctrl/⌘ K or `/`). It finds pages plus customers, contacts, leads, tickets and conversations, and only returns records the person is allowed to open.
- **A notification bell** with an unread badge, the latest 8 items and "Mark read".
- **A profile menu** with the language toggle, password change, sign out, and a **workspace switcher** for people who hold more than one role. Switching only narrows the menu. It never grants or removes access.

New accounts get a temporary password and must change it at first sign-in (`/account/password`). Opening a page you are not allowed to see sends you to `/denied`.

### 3.2 Dashboards and the owner's executive overview

`/` is a role-aware home page with attention items, customer, sales and service activity, team counts, and the financial results the person is allowed to see.

The owner's **Executive overview** (`/owner`, shown at the top of this README) brings together:

- the latest verified revenue and targets from the imported month-end sheet,
- the invoice ledger, with how many are finance-approved, how many have open exceptions, and how many duplicate copies are excluded,
- active and suspended people, and open leads and tickets,
- a chart of invoice calculation status (`READY`, `DUPLICATE INVOICE`, `MISSING LEAD ID`, `INCOMPLETE DIRECT COSTS`), finance review progress, and employees by department.

Nothing on that page is estimated, and individual salaries stay on the payroll page.

### 3.3 Customers and contacts

`/crm/customers` and `/crm/contacts` hold the customer master. A customer is either a business or an individual. The customer profile (`/crm/customers/[id]`) shows everything related to that customer: leads, conversations, tickets, tasks and activity.

![Customers list](docs/screenshots/phase04a-customers-desktop.png)

Customers, leads, month-end and performance use the shared **advanced data table**. The other list pages are moving to it in later milestones. It provides:

- one search box, typed filters on every column (text, select, number range, date range), and removable filter chips,
- sorting, paging, and column show/hide, reorder, pin and resize,
- **personal saved views** stored on the server,
- row selection with a bulk bar that only offers actions the person's grants allow,
- a detail drawer with keyboard support (Enter opens it, Space selects, arrow keys move between rows).

Search, filters and sorting run on the server across **every record the person can access**, not just the rows on screen. The filter state lives in the URL, so a filtered view can be bookmarked or shared.

**Export** offers Excel or CSV, for the current results, the selected rows (up to 200) or all records, with either the visible columns or all permitted columns. The server re-runs the same scoped query, so an export never contains records or fields the person cannot see. CSV cells that start with `= + - @` are escaped so the file can't run spreadsheet formulas.

### 3.4 Leads and the sales pipeline

A **lead** is one sales opportunity. Flowers and Events are pipelines, not copies of the lead. `/crm/leads` is the table view and `/crm/pipeline` is a board with the stages New, In progress, Proposal, Won and Lost. Leads can be moved by drag and drop, or with a "Move without dragging" select for keyboard users.

<p>
  <img src="docs/screenshots/redesign/after/crm-pipeline.png" alt="Pipeline board" width="49%" />
  <img src="docs/screenshots/phase04-leads-rtl.png" alt="Leads table in Arabic (RTL)" width="49%" />
</p>

The pipeline shows an **estimated open value**. It is labelled as an estimate and is never counted as revenue. The stage names are a configurable default, not a client policy.

### 3.5 My work, tasks and follow-ups

- **My Work** (`/crm/my-work`) is a personal queue of what is due today and overdue.
- **Tasks** (`/crm/tasks`) are things to do.
- **Follow-ups** (`/crm/follow-ups`) are contact attempts. Each attempt stays in history.
- **Notifications** (`/crm/notifications`) is the full notification list.

Due dates use the organization's reporting timezone, which the owner sets at `/settings/organization`. The database stores everything in UTC.

![My Work for a newly created account](docs/finalization/screenshots/roles/owner-demo-3-new-person-signed-in.png)

### 3.6 Unified inbox and tickets

The **Unified Inbox** (`/crm/inbox`) is the shared conversation queue for customer service. It has three panes: the conversation list with Active, Mine, Unassigned, Waiting and Unread views; the message thread; and a context panel with the customer, ownership, handling mode, status and related tickets.

<p>
  <img src="docs/finalization/screenshots/roles/support-landing.png" alt="Unified inbox" width="49%" />
  <img src="docs/screenshots/phase05-ticket-desktop.png" alt="Ticket detail with history" width="49%" />
</p>

**Conversation ownership** decides who may reply. An agent can **claim** a conversation, **transfer** it to a colleague, **release** it, or a manager can **take over**. Internal notes are kept separate from customer messages and are never exported. Only WhatsApp has a live inbound integration today. Other channels can be recorded manually, and delivery is never simulated.

**Tickets** (`/crm/tickets`) track complaints and service requests through New, In progress, Resolved and Reopened, with priority, assignee, due date, resolution summary and reopen reason. Every change is written to the ticket history. A ticket can be linked to conversations and tasks.

### 3.7 WhatsApp intake and order requests

When WhatsApp is connected, Meta delivers each customer message to `/api/webhooks/whatsapp`. The flow is designed so that **automation suggests and people decide**:

```mermaid
flowchart LR
    A["Customer sends a WhatsApp message"] --> B["Webhook verifies the Meta signature"]
    B --> C["Message stored once, by provider ID"]
    C --> D["Conversation appears in the Unified Inbox"]
    C --> E["Worker stages an extraction"]
    E --> F{"Grok configured?"}
    F -- yes --> G["xAI Grok reads the current and recent messages"]
    F -- no --> H["Local Arabic and English rules"]
    G -- "provider or schema error" --> H
    G --> I["Extracted fields"]
    H --> I
    I --> J{"Intent"}
    J -- order_request --> K["Unreviewed order request in Sales > Orders"]
    J -- "inquiry, support, other" --> L["Kept on the conversation for staff"]
    K --> M["Staff review, confirm product, or close"]
```

The extractor classifies each message as an `order_request`, `inquiry`, `support` request or `other`. It also captures the department (Flowers, Events, Other), whether the customer is a business or an individual, and the product, quantity, delivery date, city, budget and currency. It does not make up a SKU, price, date or identity. Anything not stated in the text stays blank. Later messages enrich the same request instead of creating a second order, and Meta retries are deduplicated.

**Safety defaults.** `EXTRACTION_ONLY_MODE` is on by default. While it is on, an inbound message **never** creates or changes a customer, contact, lead, ticket or order, and automatic tickets, AI replies and AI handling modes are all refused on the server. The inbox only offers "Unassigned" and "Human handling" as handling modes. Staff create tickets and leads from a conversation by hand.

Details: [`docs/PLU_UNIFIED_INBOX_ORDER_INTAKE.md`](docs/PLU_UNIFIED_INBOX_ORDER_INTAKE.md), [`docs/crm-finalization-blueprint/05_WHATSAPP_AI_EXTRACTION.md`](docs/crm-finalization-blueprint/05_WHATSAPP_AI_EXTRACTION.md), [`docs/PLU_AI_HUMAN_TAKEOVER_ARCHITECTURE.md`](docs/PLU_AI_HUMAN_TAKEOVER_ARCHITECTURE.md).

### 3.8 Sales operations

The Sales workspace (`/sales`) has tabs for Overview, Order references, Evidence, Handover, Targets, Events and Flowers.

<p>
  <img src="docs/screenshots/redesign/after/sales-orders.png" alt="Order references" width="49%" />
  <img src="docs/finalization/screenshots/roles/salesmanager-targets.png" alt="Sales targets" width="49%" />
</p>

- **Order references** record what an external system (for example the ERP) says about an order. The status stays "Requested" until that source confirms it. WhatsApp order requests are reviewed here as well.
- **Evidence** records what happened operationally. It does not calculate a score, reward or payroll amount.
- **Handover** tracks completion and attached evidence. It does not move stock or confirm payment.
- **Targets** are stored values per employee or department and period. A sales manager drafts a target and **only the owner approves it**. Approving keeps that version, and a later change adds a new version. Approved targets feed the target KPIs.

### 3.9 Finance

Finance is the deepest part of PLU. It implements the client's finance workbook rules exactly and adds a human review layer. The tabs are Home, Invoice ledger, Review queue, Approvals and Trends.

![Finance home](docs/finalization/screenshots/roles/finance-landing.png)

**Finance home** (`/finance`) shows live counts: invoices per department, open exceptions, unresolved duplicate groups, missing expected invoices, unmatched reconciliation cases, pending and approved records, and chocolate product lines. Each card opens the matching list with filters applied.

**Invoice ledger** (`/finance/invoices`) is one shared ledger for Flowers and Events. Each row is an invoice. Each column is labelled **Imported**, **Calculated** or manual. Finance uploads the Ossos workbook per department, previews it, and commits. Calculated columns in the file are ignored and recalculated by PLU.

![Invoice ledger](docs/finalization/screenshots/roles/finance-invoices.png)

The last row in the screenshot, `#INV-SAMPLE-500`, is the regression case. Its calculated gross profit must always be **5783.092**.

Other finance pages:

| Page | Route | Purpose |
| --- | --- | --- |
| Invoice detail | `/finance/invoices/[id]` | Every field with its provenance, the calculation result and the review history |
| Exceptions | `/finance/exceptions` | Rule-based exceptions that need action |
| Duplicate resolution | `/finance/exceptions/duplicates` | Side-by-side comparison of duplicate invoice copies (below) |
| Missing invoices | `/finance/missing-invoices` | Expected invoices from an explicit import that have no ledger match. A missing row never creates one. |
| Reconciliation | `/finance/reconciliation` | Reconciliation cases. Large scans run on the worker. |
| Signoff | `/finance/signoff` | The review queue and explicit, per-invoice finance approval |
| Trends | `/finance/reports` | Period-based finance metrics |
| Chocolate | `/finance/chocolate` | A separate product-line list. It is never added to invoice gross profit. |

**Duplicate resolution.** When the same invoice number appears more than once in a department, PLU keeps every copy and shows them side by side, with a "differs" badge on each field that doesn't match. Finance marks exactly one copy as valid and the others as **superseded** or **void**, with a written reason and evidence. Until a group is resolved, no copy can be approved. Void and superseded copies are excluded from verified totals, KPIs, commission previews and owner figures. Reopening a group adds to the history and never erases it.

![Duplicate resolution](docs/screenshots/finance-duplicate-resolved.png)

### 3.10 Owner: payroll and month-end

These pages are **owner only**. Finance roles cannot see salaries.

- **Payroll** (`/owner/payroll`) imports the Owner Payroll sheet and applies its live formulas. You pick a month, scan the team, and edit one row at a time. Rows show statuses such as "Incentive not verified" and "Approved – not transferred". PLU's payroll engine matches the workbook on all 325 imported rows. There is no screenshot here because the page shows real employee names and salaries.
- **Month-end** (`/owner/month-end`) shows department targets, verified revenue, achievement, commissionable gross profit and variable pay from the Owner Month-End sheet. These are **imported historical values** and are not recalculated. A line chart compares each month's target with verified revenue across all departments.

### 3.11 Employees, KPIs and performance

<p>
  <img src="docs/finalization/screenshots/roles/owner-kpi-set-detail.png" alt="KPI policies" width="49%" />
  <img src="docs/finalization/screenshots/roles/table-saved-view-drawer.png" alt="Scorecards with detail drawer" width="49%" />
</p>

- **KPI policies** (`/performance/kpis`): each role has a versioned KPI set that moves through draft, in review, approved, active and retired. The draft sets for Sales Executive, Sales Team Leader and Operations were loaded from the client's job-description document. They **stay drafts** until the owner approves the weights and targets. The person who submits a set cannot approve it.
- **Scorecards** (`/performance`, `/performance/[employeeId]`) measure each person from CRM records for the period: follow-ups, leads, tasks, handovers and finance-approved invoices. An item without data or a manager rating is **excluded and shown as such**, never assumed. The page always shows how much of the total weight was actually measured. Only an active set produces an official score.
- **Snapshots** freeze a scorecard and must be reviewed by a second person.
- Confidential payroll employees are excluded from scorecards and target pickers.

**My workspace** (`/me`) is each employee's personal page, grouped into Sell, Serve and Plan:

![My Performance](docs/finalization/screenshots/roles/sales-my-performance.png)

- **My Performance** shows my KPI items, actuals, targets, the measured weight, and my current workload.
- **My Closed Deals**: attribution stays with the assigned employee even after a customer is later transferred.
- **My Monthly Results** shows my figures per month.
- **My Commission** is a **hypothetical preview** that uses only the numbers I enter and the draft tiers. It is never written to payroll.

### 3.12 Operations

The Operations workspace (`/operations`) follows the client's operations workbook. It has tabs for Overview, Incident log, Date changes, Handover and Evidence.

![Operational incident log](docs/finalization/screenshots/roles/opsmanager-incidents.png)

- **Incident log** (`/operations/incidents`): log an incident with its severity, and whether it was preventable, substantiated, a client complaint, or had a financial impact. The workbook's KPI cap is 100% for Minor, 70% for Major and 0% for Critical. It only applies when the incident is both preventable and substantiated, and only after a manager verifies it.
- **Event date changes** (`/operations/date-changes`): an operations member requests a date change, the system checks for conflicts, and an operations manager approves it.
- **Structured handover** (`/sales/handover/[id]`, JD §4.4): Sales fills the brief (customer, order number, service, specification, quantity, date and time, location, approved price and discount, payment, special requirements) and submits it. Operations accepts it or returns it with a list of gaps. Nobody reviews their own submission.
- **Quality and technical approval** (`/operations/quality`, JD §4.2, §4.5): per-department approval by holders of `operations.technical_approval` in that department or a manager-appointed alternate; never automatic, never by the requester. Flowers and Events checklists (pass, fail or N/A) cannot be completed with a required item unanswered; managers edit the templates.
- **Materials and waste** (`/operations/materials`, JD §4.3): consumption, waste, damage and extra-cost entries, verified by a manager. Verified waste feeds E65; the ratio stays blank because supply purchases are ERP data.
- **Training** (`/operations/training`): competencies per employee with level, target date and status, signed off by a manager.
- **Daily update** (`/daily-update`, JD §6): one end-of-day update per person per day; reviewers see their department and who is missing.
- **Commission draft and queries** (`/me/commission`, `/sales/commission`, JD §3): target commission on employee targets, the E92–E94 draft (tiers, target commission × multiplier, 50/50 team-leader split) labelled "Draft — needs owner approval (Q-01). Not payable." and never written to payroll, and a query process (open → answered → resolved or rejected, or withdrawn).

### 3.13 Marketing

`/marketing` follows the client's Marketing Operations workbook.

![Campaigns and attribution](docs/finalization/screenshots/roles/marketing-landing.png)

- **Campaigns** carry the client's Campaign ID, channel, department, status and budget.
- **Monthly spend** is entered with evidence and **verified by finance** before it counts.
- **Lead registry**: each lead gets one verified acquisition source.
- **Cost per lead** uses only verified spend and verified attributions. It stays blank until both exist.
- **Outreach** (`/marketing/outreach`): message templates (approval recorded by the owner), saved audiences that only reach consenting, live customers, and WhatsApp or email campaign sends run by the background worker, one message per customer per send, with sent / delivered / read / failed counts. WhatsApp campaigns also need the owner's switch.

### 3.14 Partner control

`/partners` has one case per partner order, following the client's Partner Control sheet. Each case needs four confirmations, each from the role that owns that step: order coordination (sales), finance handover (finance), warehouse handover (operations), and partner reconciliation. Reconciliation comes last and must be confirmed by someone other than the finance confirmer. A case closes only when all four are in and no exception is open. It is due at the end of its month.

![Partner cases](docs/finalization/screenshots/roles/opsmember-partner-cases.png)

### 3.15 Data exchange (import and export)

`/exchange` moves data in and out through **saved mapping profiles**. A profile says which file column maps to which PLU field.

<p>
  <img src="docs/screenshots/redesign/after/exchange.png" alt="Import and export" width="49%" />
  <img src="docs/screenshots/phase03-import-preview.png" alt="Import preview" width="49%" />
</p>

1. Choose a dataset (sales invoices, customers, contacts, leads, tasks, follow-ups) and a mapping profile.
2. Upload an XLSX or CSV file and validate it.
3. Review the **preview**. Rejected rows are listed with reasons and can be downloaded.
4. Commit only when nothing is rejected.

Import rules: a blank cell keeps the stored value, `(clear)` removes it, and zero is a real number. An unused preview expires after 24 hours, and cancelling writes nothing. Every job is listed in **History** (`/exchange/history`) with an error download. **Profiles** (`/exchange/profiles`) and **Export** (`/exchange/export`) complete the workspace.

### 3.16 Analytics

`/analytics` shows counts for a chosen period (for example, the last 30 days) compared with the previous period of the same length: customers, leads, tickets, conversations and tasks created. The counts only include records the viewer can open. They are activity counts, not employee scores or revenue.

![Analytics](docs/screenshots/redesign/after/analytics.png)

### 3.17 Administration

![Employees and access](docs/finalization/screenshots/roles/owner-demo-1-account-created.png)

- **Employees and access** (`/admin/access`): the owner creates accounts with a temporary password, assigns roles, places people in departments and teams under a manager, and suspends accounts. Owners can create **custom roles**, but only with grants the owner already holds. The owner can never grant technical (ScorTech) rights. Each organization has an active-account limit, 15 by default, which is enforced under a database lock.
- **Background jobs** (`/admin/operations`): queued work, progress and completed operations, with worker controls.
- **Supervision** (`/admin/supervision`): one employee's assigned conversations, leads and tasks with event counts for a period. These are counts, not scores.
- **Organization settings** (`/settings/organization`): the reporting timezone.

### 3.18 Studio: columns and equations

Studio is restricted to the **ScorTech technical** role. Even the owner cannot open it. This keeps changes to finance calculations in technical hands.

![Equation studio: a draft with its dependencies, expression builder and test cases](docs/screenshots/phase02c-studio.png)

- **Column manager** (`/studio/columns`): one catalogue configures the columns of every dataset. Labels can change in English or Arabic, but the internal key stays the same, so a published equation keeps reading the same field. Each column has a type, validation, default, display order, access rules, and required, hidden, archived and read-only flags. Archiving hides a column and keeps its values.
- **Equation studio** (`/studio/equations`): equations are drafted, tested, approved and then published. **A draft never changes a result.** Published equations are never edited in place.
- **Formula coverage** (`/studio/coverage`): all 961 formula skeletons found in the client workbooks (833,934 formula cells), grouped by class. None of them is published unless the client has approved its expression.

### 3.19 Mobile, tablet and Arabic

Every page is responsive from 390 px phones up. Tables scroll horizontally, and the rail becomes a drawer. Arabic switches the document to right-to-left. The navigation and shell are translated, page bodies are still in English, and amounts always stay left-to-right.

<p>
  <img src="docs/screenshots/phase04a-customers-mobile.png" alt="Customers on mobile" width="24%" />
  <img src="docs/screenshots/phase05-inbox-mobile.png" alt="Inbox conversation on mobile" width="24%" />
  <img src="docs/screenshots/phase04-pipeline-tablet.png" alt="Pipeline on tablet" width="48%" />
</p>

More screenshots are in [`docs/finalization/screenshots/roles/`](docs/finalization/screenshots/roles/) (each role's workspace) and [`docs/screenshots/`](docs/screenshots/) (every phase, plus RTL, tablet and mobile views). The captures in `docs/crm-finalization-blueprint/screenshots/` are git-ignored because they were taken against the database that holds live client data.

---

## 4. Roles and what each one sees

Permissions are **grants** checked inside service functions, plus a **record scope** (own records, department, or whole tenant). Roles are defined in `web/src/server/permissions.ts`. The full matrix is in [`docs/ROLE_PERMISSION_MATRIX.md`](docs/ROLE_PERMISSION_MATRIX.md).

| Role | Lands on | Can open | Is refused |
| --- | --- | --- | --- |
| **Owner** | `/owner` | Everything in the tenant: payroll, month-end, finance, sales, KPIs, operations, access, marketing, partners | Studio |
| **Finance** | `/finance` | Invoices, review queue, approvals, marketing (read and verify spend), partners (finance handover) | Payroll, month-end, KPIs, operations, access, Studio |
| **Sales Manager** | `/sales` | Targets (draft only), scorecards, KPI policies, leads, date changes, campaigns (read), partners (coordination) | Owner, finance, access, Studio, operations incidents |
| **Sales** | `/crm/my-work` | Own leads and customers, own performance, commission preview | Owner, finance, KPI policies, operations, access, marketing, partners, Studio |
| **Operations Manager** | `/operations` | Incidents (verify), date changes (approve), scorecards, partners (warehouse) | Owner, finance, access, marketing, Studio |
| **Operations Member** | `/operations` | Log incidents, request date changes, partners (warehouse) | Owner, finance, KPI policies, access, marketing, Studio |
| **Manager** (department) | `/sales` | Department leads, customers, scorecards | Owner, finance, operations, marketing, partners, Studio |
| **Customer Support** | `/crm/inbox` | Inbox, tickets, customers | Owner, finance, scorecards, operations, marketing, partners, Studio |
| **Marketing** | `/marketing` | Campaigns, spend entry, lead registry, leads | Owner, finance, partners, access, Studio |
| **Employee** | `/me` | Own workspace and assigned work | Owner, finance, operations, access, marketing, partners, Studio |
| **ScorTech Technical** | `/studio/equations` | Columns, equations, coverage | Every business workspace |
| **Platform Admin** | Platform dashboard | Platform only. No organization membership. | All tenant business data |

Sales staff never see cost or gross profit. Only the owner holds `owner.payroll` and `owner.month_end`.

---

## 5. Key business flows

### From conversation to verified revenue

```mermaid
flowchart LR
    A["WhatsApp or manual conversation"] --> B["Customer and lead"]
    B --> C["Pipeline: New to Won"]
    C --> D["Order reference from the ERP"]
    D --> E["Ossos invoice imported"]
    E --> F["Published equations calculate GP and status"]
    F --> G["Finance review and approval"]
    G --> H["Verified revenue, KPIs, month-end"]
```

Only finance-approved, non-duplicate invoices count as verified. Pipeline estimates never do.

### Invoice import and review

```mermaid
flowchart TD
    A["Upload Ossos workbook per department"] --> B["Preview: rejected rows listed"]
    B -- "nothing rejected" --> C["Commit: insert-only by source fingerprint"]
    C --> D["Recalculate EQ-FIN-DUP-001, EQ-FIN-GP-001, EQ-FIN-STATUS-001"]
    D --> E{"exception_status"}
    E -- READY --> F["Review queue"]
    E -- "DUPLICATE INVOICE" --> G["Duplicate resolution"]
    E -- "MISSING LEAD ID, INCOMPLETE DIRECT COSTS, NEGATIVE GP" --> H["Exceptions"]
    G -- "one valid copy chosen" --> F
    H --> F
    F --> I["Explicit finance approval"]
```

Re-importing a reordered workbook changes nothing. A changed row becomes an audited revision and supersedes its earlier approval. A repeated invoice number becomes a new copy and is never applied as an update.

### KPI set lifecycle

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> InReview: submit
    InReview --> Approved: approve (different person)
    Approved --> Active: activate
    Active --> Retired: newer version activated
    InReview --> Draft: send back
```

---

## 6. Finance rules and published equations

PLU calculates exactly **three** published equations, taken from the client's finance workbook. Every other dashboard figure is a stored count or an imported value.

| Key | Output | Rule |
| --- | --- | --- |
| `EQ-FIN-DUP-001` | `duplicate_count` | Number of rows with the same invoice number in the same department |
| `EQ-FIN-GP-001` | `calculated_gp` | `amount − material_packaging_cost − actual_delivery_expense − other_direct_expenses`. Blank if any input is blank. |
| `EQ-FIN-STATUS-001` | `exception_status` | First match, in this order: `DUPLICATE INVOICE`, `MISSING LEAD ID`, `INCOMPLETE DIRECT COSTS`, `NEGATIVE GP — REVIEW`, `READY` |

Rules that matter when you read a result:

- **Blank is not zero.** A missing cost leaves gross profit blank.
- Money is stored as `numeric(18,4)` and calculated with `decimal.js`. The engine does not round.
- Flowers and Events share one ledger, and duplicate counts stay inside one department.
- **Locked periods** freeze results so they are not recalculated.
- Published equations are protected. Studio drafts never change a result until they are approved and published.
- **Regression value:** the reference gross-profit case must stay **`5783.0920`**. Unit, integration and end-to-end tests all assert it.

The engine lives in `web/src/server/formula/` (parser, AST, checker, evaluator). Details are in [`docs/PLU_EQUATION_INVENTORY.md`](docs/PLU_EQUATION_INVENTORY.md), [`docs/FORMULA_CATALOG.md`](docs/FORMULA_CATALOG.md) and [`docs/OPEN_BUSINESS_DECISIONS.md`](docs/OPEN_BUSINESS_DECISIONS.md) (approved decisions D1 to D9).

---

## 7. Architecture

PLU is a **modular monolith** with four layers:

1. **Platform:** organizations (tenants), authentication, sessions, and server-enforced role-based access control.
2. **Universal CRM:** customers, contacts, leads, pipelines, tasks, follow-ups, inbox, tickets, and external document references.
3. **Configuration:** stable field keys, a restricted formula engine, validation, reference lists, page layout, and version history.
4. **Tenant extensions:** Petals & Leaves finance controls, payroll and month-end, sales operations, KPIs, operations, marketing and partner control.

### Current runtime

```mermaid
flowchart LR
    B["Browser"] --> N["Next.js 16: App Router, Server Actions, route handlers"]
    N --> P[("PostgreSQL 16")]
    W["TypeScript worker: durable jobs, WhatsApp intake"] --> P
    M["Meta WhatsApp Cloud API"] -- webhook --> N
    W -. "optional" .-> X["xAI Grok"]
    N -- "SSE /api/events" --> B
```

### How a request is handled

1. The session cookie (a JWT signed with `AUTH_SECRET`, using `jose`) identifies the user and organization.
2. A Server Action or route handler calls a service function in `web/src/server/`.
3. The service checks the caller's **grant** and **record scope** first.
4. The service opens a transaction, sets `app.current_org` for the tenant (`web/src/server/tenant.ts`), and runs its queries as the restricted database role `plu_app`. **Row-level security** on tenant tables blocks cross-tenant reads even if a query is wrong.
5. Mutations carry a **record version** for optimistic concurrency (`expected_version`) and an **idempotency key**, so double submits are safe.
6. The change is written to `audit_events` and `change_events`. The tenant change stream at `/api/events` (server-sent events) refreshes other open screens.

### Target runtime (Rust migration)

```text
browser ──► Next.js frontend ──► Rust Axum API  (/api/v1)        ──► PostgreSQL
                              └► Rust SSE       (/api/v1/events)
Rust worker ──► PostgreSQL durable jobs
```

Next.js keeps server-side rendering, routing and UI state. Rust takes over auth, sessions, business mutations, jobs, integrations and equation authority. See [`docs/PLU_RUST_AXUM_ARCHITECTURE.md`](docs/PLU_RUST_AXUM_ARCHITECTURE.md).

### Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js 16.4, React 19.3, Tailwind CSS 4, Radix UI, TanStack Table, lucide-react |
| Server (current) | Next.js Server Actions and route handlers, Drizzle ORM, `postgres` driver, Zod 4, `jose` (JWT), bcryptjs |
| Numbers | `decimal.js` with four-decimal storage (`numeric(18,4)`) |
| Files | ExcelJS for XLSX import and export, plus CSV |
| Database | PostgreSQL 16 with row-level security |
| Tests | Vitest (unit and integration), Playwright (end-to-end) |
| Backend (target) | Rust 1.84, Axum 0.8, Tokio, SQLx, Tower HTTP, utoipa (OpenAPI) |
| Containers | Docker Compose, Node 24 slim images |
| Design | Fraunces (display), IBM Plex Sans and IBM Plex Sans Arabic (body). Colours: Emerald `#142C26`, Champagne `#C6AC79`, Canvas `#F7F7F2`, Paper `#F4F1E9`. |

> **Note for contributors:** `web/` runs a Next.js version with breaking changes compared to older releases. Read [`web/AGENTS.md`](web/AGENTS.md) and the guides in `web/node_modules/next/dist/docs/` before changing framework-level code.

---

## 8. Repository layout

```text
plu/
├── web/                         Next.js app (UI + current TypeScript backend)
│   ├── src/app/
│   │   ├── (app)/               Authenticated pages, one folder per workspace:
│   │   │                        crm, sales, finance, owner, performance, me,
│   │   │                        operations, marketing, partners, exchange,
│   │   │                        analytics, admin, settings, studio
│   │   ├── api/                 health, events (SSE), webhooks/whatsapp, integration/v1
│   │   ├── login, denied, account/password
│   │   └── *-actions.ts         Server Actions per area
│   ├── src/server/              Business logic (all permission checks live here)
│   │   ├── auth, tenant, permissions, navigation, search
│   │   ├── crm/                 customers, leads, inbox, tickets, WhatsApp, order intake
│   │   ├── finance/             controls, duplicates, import identity, export
│   │   ├── formula/             parser, AST, checker, evaluator
│   │   ├── payroll/             engine, service, live workbook migration
│   │   ├── performance/         KPI sets, metrics, scoring
│   │   ├── operations/, marketing/, partners/, compensation/, owner/
│   │   ├── exchange/, datasets/, analytics/, admin/, jobs/, ops/, integration/
│   │   └── db/                  schema.ts, seed.ts
│   ├── src/components/          Shell, data table, inbox, boards, charts, forms, UI primitives
│   ├── src/lib/                 Client-safe helpers (formatting, i18n, table query, columns)
│   ├── src/scripts/             worker.ts, recalculate.ts, import verification
│   ├── drizzle/                 SQL migrations 0000–0023 + metadata
│   ├── e2e/                     Playwright specs
│   ├── scripts/                 DB role setup, load test, UX audit, workbook parity, WhatsApp tools
│   └── Dockerfile               Multi-stage: migrate / build / runner
├── backend/                     Rust workspace (Axum API + worker), migration target
│   └── crates/                  api, core, database, integrations, worker, test-support
├── contracts/                   openapi.yaml for the Rust /api/v1 target
├── docs/                        Architecture, phases, business rules, audits, screenshots
│   ├── integration/             CRM-to-ERP handover pack
│   ├── crm-finalization-blueprint/  Product structure, page specs, design system, milestones
│   ├── finalization/            Acceptance report, traceability, role matrix
│   ├── client-business-analysis/    Analysis of every client file
│   └── product-discovery/       Feature catalogue, module inventory, gap analysis
├── tools/                       Read-only Python workbook extraction and parity scripts
├── scripts/                     profile_sources.py (structure-only source profiling)
├── audit-raw/                   Generated workbook extracts (git-ignored)
└── docker-compose.yml           Postgres + migrate + web + WhatsApp worker
```

---

## 9. Data model

All tenants share one schema. Every business row carries `organization_id`. Departments (Flowers, Events and others) are data, not separate databases. The source of truth is `web/src/server/db/schema.ts`.

| Domain | Main tables |
| --- | --- |
| Platform and access | `organizations`, `users`, `auth_sessions`, `roles`, `user_roles`, `organization_memberships`, `permission_grants`, `departments`, `teams`, `employees` |
| Customers and sales | `customers`, `contacts`, `customer_activities`, `customer_external_refs`, `pipelines`, `pipeline_stages`, `leads`, `lead_stage_events`, `tasks`, `follow_ups`, `saved_views` |
| Communication | `channels`, `conversations`, `messages`, `message_attachments`, `communication_identities`, `conversation_events`, `internal_notes`, `notifications`, `whatsapp_order_requests`, `ai_dispatch_jobs` |
| Tickets | `tickets`, `ticket_events`, `ticket_categories`, `ticket_statuses`, `ticket_priorities`, `ticket_extraction_jobs`, `ticket_field_provenance`, `ticket_conversation_links` |
| Configuration and formulas | `datasets`, `fields`, `field_values`, `field_permissions`, `field_revisions`, `formulas`, `formula_versions`, `formula_dependencies`, `formula_test_cases`, `page_configs` |
| Calculations | `current_calculations`, `calculation_results`, `calculation_result_history`, `calculation_snapshots`, `calculation_period_locks` |
| Finance | `sales_invoices`, `invoice_duplicate_groups`, `invoice_duplicate_events`, `finance_exceptions`, `finance_approvals`, `expected_invoices`, `reconciliation_cases`, `chocolate_sales_lines` |
| Owner | `owner_payroll_rows`, `owner_month_end_rows` |
| Sales operations | `external_order_refs`, `operational_evidence`, `operational_handovers`, `sales_targets` |
| Performance | `kpi_sets`, `kpi_items`, `kpi_events`, `kpi_snapshots` |
| Operations, marketing, partners | `operational_incidents`, `event_date_changes`, `marketing_campaigns`, `marketing_spend`, `lead_attributions`, `partner_cases` |
| Import and export | `import_batches`, `import_batch_rows`, `import_field_mappings`, `import_quarantine_rows`, `exchange_profiles`, `exchange_jobs`, `exchange_job_rows` |
| Engineering | `jobs`, `idempotency_keys`, `change_events`, `audit_events`, `integration_outbox`, `rate_buckets` |

Schema references: [`docs/DATABASE_DESIGN.md`](docs/DATABASE_DESIGN.md), [`docs/DATABASE_ERD.md`](docs/DATABASE_ERD.md), [`docs/DATA_DICTIONARY.md`](docs/DATA_DICTIONARY.md), [`docs/integration/RELATIONAL_SCHEMA.md`](docs/integration/RELATIONAL_SCHEMA.md).

---

## 10. Getting started

### Prerequisites

- **Node.js 24** (matches the Docker image) and npm
- **Docker Desktop** for PostgreSQL 16. Any local Postgres 16 on port `5433` also works.
- Optional: **Rust 1.84** via `rustup`, only for `backend/`
- Optional: **Python 3** with `openpyxl`, only for `tools/`

### Option A: the full stack with Docker Compose

```bash
docker compose up --build
```

| Service | Purpose | Address |
| --- | --- | --- |
| `db` | PostgreSQL 16 (`plu` / `plu-dev-password`, database `plu`) | `127.0.0.1:5433` |
| `migrate` | Creates the app role, runs Drizzle migrations, seeds data, then exits | — |
| `web` | Production Next.js build | <http://127.0.0.1:3200> |
| `whatsapp-worker` | Long-running worker in WhatsApp-only watch mode | — |

Starting the stack does not create a public webhook or connect any provider. In Compose, WhatsApp order intake defaults to on, but it only stages extractions because `EXTRACTION_ONLY_MODE` stays on.

### Option B: local development

```bash
# 1. Start only the database
docker compose up -d db

# 2. Install and configure the web app
cd web
npm install
cp .env.example .env.local      # then set AUTH_SECRET to a long random string

# 3. Create the app role, migrate, and seed
node scripts/ensure-app-role.mjs
npm run db:migrate
npm run db:seed

# 4. Run
npm run dev                      # http://localhost:3000
```

### Seed accounts (synthetic, local only)

| Email | Password | Role |
| --- | --- | --- |
| `owner@plu.local` | `owner-plu-dev` | Owner |
| `finance@plu.local` | `finance-plu-dev` | Finance |
| `sales@plu.local` | `sales-plu-dev` | Sales |
| `salesmanager@plu.local` | `salesmanager-plu-dev` | Sales Manager |
| `marketing@plu.local` | `marketing-plu-dev` | Marketing |
| `manager@plu.local` | `manager-plu-dev` | Manager |
| `support@plu.local` | `support-plu-dev` | Customer Support |
| `employee@plu.local` | `employee-plu-dev` | Employee |
| `opsmanager@plu.local` | `opsmanager-plu-dev` | Operations Manager |
| `opsmember@plu.local` | `opsmember-plu-dev` | Operations Member |
| `tech@plu.local` | `tech-plu-dev` | ScorTech Technical |
| `admin@plu.local` | `admin-plu-dev` | Platform Admin (no organization) |

> These credentials, `plu-dev-password`, and `dev-only-plu-auth-secret-change-me` are **local development defaults only**. Replace all of them before deploying anywhere shared.

A good first walkthrough: sign in as `owner@plu.local` for the executive overview, as `finance@plu.local` to import and review invoices, as `support@plu.local` for the inbox, and as `tech@plu.local` for Studio.

### First real owner account

There is no public sign-up. On a database without seed accounts, create the first owner once from `web/`:

```bash
DATABASE_URL=postgresql://plu:<password>@localhost:5433/plu npx tsx scripts/create-owner.mts --name "Your Name" --email you@example.com [--org plu-dev]
```

It prints a temporary password once (valid 24 hours, must be changed at first sign-in) and refuses an email that already exists. Everyone else is then created in the app under **Employees → Access**.

### npm scripts (`web/`)

| Script | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and serve |
| `npm run lint` | ESLint |
| `npm test` | Vitest (unit and integration, against `plu_test`) |
| `npm run db:generate` | Generate a Drizzle migration from `src/server/db/schema.ts` |
| `npm run db:migrate` | Apply migrations |
| `npm run db:seed` | Seed the organization, roles, accounts and published equations |
| `npm run worker` | Run queued jobs once, then exit |
| `npm run migrate:live-workbooks` | Dry run of the live workbook migration (payroll, month-end, invoices). Use `:commit` to write. |

---

## 11. Configuration

The web app reads `web/.env.local`. The template is [`web/.env.example`](web/.env.example). Docker Compose substitutes `${...}` values from a git-ignored `.env` next to `docker-compose.yml`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://plu:plu-dev-password@localhost:5433/plu` | Admin and migration connection |
| `APP_DATABASE_URL` | Derived from `DATABASE_URL` as role `plu_app` (development only; required in production) | Least-privilege runtime connection |
| `AUTH_SECRET` | — (required) | JWT signing secret. In production it must be at least 32 characters and not the development default, or the server refuses to start a session. |
| `PLU_ALLOW_DEV_SECRETS` | unset | `true` allows the development `AUTH_SECRET` and `plu_app` password in a production build. Set only by the local Compose stack and the e2e suite. |
| `AUTH_COOKIE_SECURE` | `true` in production | Set to `false` for plain-HTTP local runs |
| `PLU_FILE_STORAGE_DIR` | `web/storage/files` (`/app/storage/files` in Compose, volume `plu-files`) | Uploaded files and logos, each stored under a uuid name |
| `PLU_FILE_MAX_MB` | `20` | Largest accepted upload |
| `PLU_BACKUP_DIR` | `web/storage/backups` (`/app/storage/backups` in Compose, volume `plu-backups`) | Where the worker writes daily `pg_dump` files. `pg_dump` 16 must be on the worker's `PATH`. See [`docs/runbooks/BACKUP_RESTORE.md`](docs/runbooks/BACKUP_RESTORE.md). |
| `PLU_BACKUP_RETENTION_DAYS` | `14` | Older `plu-*.dump` files are deleted after each successful backup |
| `PLU_OUTBOX_WEBHOOK_URL` | unset | The worker posts `integration_outbox` events here; unset leaves them pending |
| `PLU_OUTBOX_WEBHOOK_SECRET` | unset | When set, each delivery carries `X-PLU-Signature: sha256=<HMAC of the body>` |
| `EXTRACTION_ONLY_MODE` | `true` | Store inbound messages and stage extraction only. While on, auto-tickets and every AI feature are forced off. |
| `WHATSAPP_ENABLED` | `false` | Master switch for the WhatsApp Cloud API |
| `WHATSAPP_RECEIVE_ENABLED` | `true` | Accept inbound webhooks when enabled |
| `WHATSAPP_MANUAL_REPLY_ENABLED` | `false` | Allow agents to send replies |
| `WHATSAPP_EXTRACTION_ENABLED` | `true` | Stage extraction for inbound messages |
| `WHATSAPP_ORDER_INTAKE_ENABLED` | `false` (`true` in Compose) | Stage draft order requests from message text |
| `WHATSAPP_AUTO_TICKET_ENABLED` | `false` | Legacy auto-ticket path. Also needs `EXTRACTION_ONLY_MODE=false`. |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `META_APP_SECRET`, `WEBHOOK_VERIFY_TOKEN` | empty | Meta credentials. The webhook is `GET/POST /api/webhooks/whatsapp` and must be reachable over public HTTPS. |
| `WHATSAPP_GRAPH_VERSION` | `v21.0` | Graph API version |
| `WHATSAPP_ORGANIZATION_KEY` | `plu-dev` | Organization that receives inbound conversations |
| `WHATSAPP_GROK_ENABLED`, `XAI_MODEL`, `XAI_API_KEY` | `false`, `grok-4.7`, empty | Optional xAI extraction for order intake |
| `EMAIL_ENABLED` | `false` | Must be `true` to send email (inbox replies and email campaigns). When off, sending is refused with a message, never dropped. |
| `SMTP_URL`, `EMAIL_FROM` | empty | Any SMTP provider, e.g. `smtps://user:pass@smtp.example.com:465`, and the From address. Both are required to send. |
| `EMAIL_INBOUND_SECRET` | empty | Shared secret for `POST /api/email/inbound` (header `x-plu-inbound-secret`). Empty refuses all inbound mail. |
| `EMAIL_ORGANIZATION_KEY` | `plu-dev` | Organization that receives inbound email |
| `AI_EXTRACTION_ENABLED`, `AI_TICKET_POPULATION_ENABLED`, `AI_AUTO_REPLY_ENABLED`, `AI_COPILOT_ENABLED`, `GROQ_ENABLED`, `GROQ_API_KEY` | `false` | Other AI features. All stay off until approved. |

Web tuning: `PLU_POOL_MAX` (connection pool size), `PLU_STATEMENT_TIMEOUT` (query timeout), `PLU_SEED_FIXTURES` (demo data for `npm run db:seed`), `TEST_DATABASE_URL` (tests).

Rust backend variables: `PLU_API_BIND` (default `127.0.0.1:8080`), `PLU_POOL_MAX` (10), `PLU_POOL_ACQUIRE_TIMEOUT_SECS` (10), `PLU_STATEMENT_TIMEOUT_MS` (90000), and `APP_DATABASE_URL` / `DATABASE_URL`.

Never commit `.env`, `.env.local`, credentials or client workbooks. `.gitignore` already excludes `*.xlsx`, `audit-raw/`, keys and secrets.

### Before production

| Item | Where it comes from |
| --- | --- |
| `AUTH_SECRET` | Generate it: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| Database passwords | Chosen by you (self-hosted: `POSTGRES_PASSWORD`, then `ALTER ROLE plu_app PASSWORD '...'`) or issued by a hosted provider. Put them in `DATABASE_URL` and `APP_DATABASE_URL`. |
| Email | An SMTP provider with inbound webhooks (e.g. Postmark or Mailgun) gives `SMTP_URL`; add its SPF/DKIM records to your domain. Inbound mail needs a small adapter from the provider's format to `POST /api/email/inbound`. |
| WhatsApp | Meta Business app: access token, phone number ID, app secret, and your own webhook verify token. |
| Backups | Copy `PLU_BACKUP_DIR` off the server. |
| Docker images | Rebuild and test (`docker compose build`): Phase 5 changed the Dockerfile and volumes. |
| `PLU_ALLOW_DEV_SECRETS` | Unset. `AUTH_COOKIE_SECURE` unset (secure cookies) behind HTTPS. |

---

## 12. Databases

Keep these databases separate. Never load fixtures into the review database.

| Database | Used by |
| --- | --- |
| `plu` | Local review and development |
| `plu_test` | Vitest (override with `TEST_DATABASE_URL`) |
| `plu_e2e` | Playwright |
| `plu_load` | HTTP load measurements |

The runtime connects as the restricted role `plu_app`, and migrations run as `plu`. `web/scripts/ensure-app-role.mjs` creates the role. Take a `pg_dump` before migrating any database that holds real data.

---

## 13. Testing

```bash
cd web

# Unit + integration (needs Postgres on :5433 with plu_test)
npm test

# End-to-end: builds the app and serves it on :3100 against plu_e2e
npm run build
npx playwright test
```

- Vitest runs serially (`maxWorkers: 1`). Tests that need Postgres are named `*.integration.test.ts`. Pure unit tests (the formula engine, percentages, periods, ownership, navigation, AI handling) run without a database.
- Playwright uses Chromium. Set `PLU_BROWSER_CHANNEL=msedge` (or another installed channel) if the bundled Chromium isn't installed.
- Specs cover customers, CRM, exchange, invoices, duplicates, every phase, and `roles.spec.ts`, which signs in as every role and checks what each one can open and is refused.
- Last recorded results (2026-12-16): `tsc` clean, ESLint 0 errors, Vitest 49 files and 305 tests passed, production build succeeded (97 pages). Playwright was not re-run for the gap-closure pages.
- Earlier (2026-12-08): Vitest 37 files and 204 tests passed. In the latest full Playwright run, 10 specs failed because the shared helper in `e2e/workspace.ts` still looks for the old "Search workspaces" button that the new shell replaced. The helper needs updating. It is not an application defect.
- Load testing: `web/scripts/http-load.mjs`. Earlier results are in `docs/phase0*-http-load*.json` and [`docs/CONCURRENCY_AND_LOAD_TEST_REPORT.md`](docs/CONCURRENCY_AND_LOAD_TEST_REPORT.md).
- Workbook parity (read-only): `npx tsx scripts/verify-workbook-parity.ts`, output in [`docs/finalization/workbook-parity.json`](docs/finalization/workbook-parity.json).

---

## 14. Background worker

`web/src/scripts/worker.ts` runs durable jobs from the Postgres-backed queue in `web/src/server/jobs/`, such as recalculation, imports, reconciliation scans and WhatsApp intake.

```bash
npm run worker                                            # claim one job per organization, then exit
npx tsx src/scripts/worker.ts --watch                     # keep polling
npx tsx src/scripts/worker.ts --watch --whatsapp-only     # WhatsApp intake only (used by Docker Compose)
```

Recalculation writes current results and history in batches. One measured run of the three published equations over 10,000 invoices took about 37 seconds.

---

## 15. HTTP API

Most of the UI uses Server Actions, which are not a public API. The public HTTP surface is:

| Route | Status |
| --- | --- |
| `GET /api/health` | Health check |
| `GET /api/events` | Authenticated tenant change stream (server-sent events) |
| `GET/POST /api/webhooks/whatsapp` | Meta webhook (disabled unless `WHATSAPP_ENABLED=true`) |
| `POST /api/email/inbound` | Inbound email as JSON `{ from, to, subject, text, messageId }`, authenticated by `x-plu-inbound-secret` |
| `/api/integration/v1/customers` | **Implemented** (cookie session) |
| `/api/integration/v1/orders` | **Implemented** (cookie session) |
| `/api/integration/v1/products`, `prices`, `stock`, `payments`, `costs` | Proposed contracts for the ERP partner. **Not implemented.** |

Page-level export routes such as `/crm/customers/export` and `/finance/invoices/export` require a session and the export grant.

Contracts:

- [`docs/integration/openapi.yaml`](docs/integration/openapi.yaml): integration API for the current TypeScript backend
- [`contracts/openapi.yaml`](contracts/openapi.yaml): the Rust `/api/v1` target

The ERP handover pack starts at [`docs/integration/README.md`](docs/integration/README.md).

---

## 16. Rust backend (in progress)

`backend/` is a Cargo workspace for moving the authoritative backend to Rust.

| Crate | Responsibility |
| --- | --- |
| `api` | Axum router, middleware (request ID, timeout, compression, body limit, panic catch), SSE, OpenAPI/Swagger |
| `core` | Domain types and invariants (auth, conversations, finance) |
| `database` | SQLx pool and per-transaction tenant context (`app.current_org`, statement timeout) |
| `integrations` | Provider-independent adapters, with fake and live implementations behind feature flags |
| `worker` | Background job execution and lease renewal |
| `test-support` | Parity fixtures and DB-backed integration setup |

```bash
cd backend
cargo build
cargo run -p plu-api        # http://127.0.0.1:8080/api/v1/health, Swagger UI at /swagger
```

Current endpoints are `GET /api/v1/health`, `POST /api/v1/conversations/claim` (a placeholder that returns `accepted: false`), and `GET /api/v1/events`.

**Do not** run the Rust and TypeScript mutation paths, or their workers, against the same data at the same time. The cutover plan is in [`docs/PLU_CUTOVER_AND_ROLLBACK.md`](docs/PLU_CUTOVER_AND_ROLLBACK.md). The Drizzle migration chain stays the schema of record ([`docs/PLU_DATABASE_MIGRATION_STRATEGY.md`](docs/PLU_DATABASE_MIGRATION_STRATEGY.md)).

---

## 17. Workbook audit tools

The Python scripts in `tools/` and `scripts/` inspect the client's source workbooks **read-only**. They extract structure, validations and formula text, and check parity with the engine. They never modify the source files. Some contain hard-coded local paths to the client data folder, so update those before running them.

| Script | Purpose |
| --- | --- |
| `scripts/profile_sources.py <data_dir> <out_json>` | Structure-only profile of the sources. Writes no cell values or personal data. |
| `tools/extract_workbook.py` | Sheet structure, validations, names and formula patterns |
| `tools/extract_real_formulas.py` | Non-cached formulas, instruction text, parity checks |
| `tools/reconfirm_sheets.py` | Reconfirm headers and formulas |
| `tools/parity_extra.py` | Additional parity checks, with no invented rules |
| `tools/summarize_audit.py` | Compact summary of the extracts in `audit-raw/` |

Output goes to `audit-raw/`, which is git-ignored because it is derived from client files.

---

## 18. Open decisions and known gaps

These items are waiting on the client, not on engineering. Nothing has been guessed in the meantime.

| ID | Item | What is needed |
| --- | --- | --- |
| D-1 | Two Flowers invoices have second copies in the workbook that are missing from the live database | Approval of migration `0022` and the insert-only re-import, then finance's decision per duplicate group. See [`docs/finalization/DUPLICATE_RESOLUTION_LIVE_PLAN.md`](docs/finalization/DUPLICATE_RESOLUTION_LIVE_PLAN.md). |
| D10 | Month lock and owner approval of a month | Which date closes the month. The completion-date rule and the day-25 cycle formula conflict. |
| KPI | Weights and targets in the draft KPI sets | Owner approval before any set is activated |
| MK-3 | Marketing KPIs and the meaning of "qualified lead" | A definition from the client |
| PC-3 | Growth opportunity pipeline | Whether a partner opportunity counts as a lead |
| MC-2 | Monthly manager sign-off | The `07 Individual Monthly Results` source file |
| D6 | Chocolate line-total formulas | Approval to publish `EQ-FIN-CHOC-001` and `EQ-FIN-CHOC-002` |
| BM-1 | Arabic | Shell and layout are RTL. Page bodies are still English. |
| Access | The generic Employee template can read the inbox, leads and tickets | Owner review before narrowing it |

Gap closure is tracked in [`TECH_PLAN_GAP_CLOSURE.md`](TECH_PLAN_GAP_CLOSURE.md). Phase 1 (defects) is recorded in [`docs/finalization/PHASE1_GAP_FIXES.md`](docs/finalization/PHASE1_GAP_FIXES.md); phases 2–7 in [`docs/plans/`](docs/plans/).

Still open after gap closure:

- **Business decisions:** commission policy (Q-01), which date puts an invoice in a month (Q-16), owner payroll approval (Q-17), the 8% / 7% margin warnings (Q-20), month lock (Q-21), KPI weights and ramp targets, and "qualified lead". The related screens show "draft" until decided.
- **Data not captured yet:** website-order flag; chocolate, topper and gift add-ons; attendance, event closure, shift task standards, florist assignments; supply purchases (from the ERP).
- **Built but not shown:** 42 equations are implemented and tested in `web/src/server/equations/` but not yet on any dashboard or report.
- **Skipped on purpose:** full Arabic translation of page text, email template variables and bounce tracking, technical-approval notifications, per-file access rules (access is per folder), purging deleted files from disk.
- **Out of scope:** invoices, stock, POS and payments belong to the ERP.

Not built yet: subscription interest (FL-12), the PR tracker (MK-4), and in-app help (BM-6). The full list is in [`docs/finalization/REQUIREMENTS_TRACEABILITY_MATRIX.md`](docs/finalization/REQUIREMENTS_TRACEABILITY_MATRIX.md) and [`docs/OPEN_BUSINESS_DECISIONS.md`](docs/OPEN_BUSINESS_DECISIONS.md).

---

## 19. Troubleshooting

| Symptom | Fix |
| --- | --- |
| Sign-in succeeds but you are sent back to the login page on `http://` | Set `AUTH_COOKIE_SECURE=false` for plain-HTTP local runs. |
| `docker compose up` fails on port `5433` or `3200` | Another Postgres or app is using the port. Stop it or change the host port in `docker-compose.yml`. |
| `web` container exits right away | Check `docker compose logs migrate`. The web service only starts after migrations finish successfully. |
| Playwright says Chromium is not installed | Run `npx playwright install chromium`, or set `PLU_BROWSER_CHANNEL=msedge`. |
| Integration tests touch the wrong data | Make sure `TEST_DATABASE_URL` points at `plu_test`, never `plu`. |
| `ENOSPC` during builds or tests | The disk is full. Clear `web/.next` and check other large caches on the drive. |
| WhatsApp messages do not arrive | The webhook must be public HTTPS and registered with Meta, and `WHATSAPP_ENABLED=true`. See [`docs/PLU_WHATSAPP_READINESS_REPORT.md`](docs/PLU_WHATSAPP_READINESS_REPORT.md). |

---

## 20. Documentation map

`docs/` is the project's record of decisions. Good starting points:

| Topic | Documents |
| --- | --- |
| Product overview | `product-discovery/PLU_SYSTEM_OVERVIEW.md`, `product-discovery/PLU_CRM_FULL_FEATURE_CATALOG.md`, `PLU_COMPLETE_PRODUCT_AUDIT.md` |
| Client business analysis | `client-business-analysis/01_…` to `08_CLIENT_BUSINESS_MASTER_CONTEXT.md` |
| Page-by-page specification | `crm-finalization-blueprint/01_PRODUCT_STRUCTURE.md` to `08_ACCEPTANCE_CHECKLIST.md` |
| Acceptance | `finalization/FINAL_ACCEPTANCE_REPORT.md`, `finalization/REQUIREMENTS_TRACEABILITY_MATRIX.md`, `PLU_ACCEPTANCE_REPORT.md` |
| Phase records | `PHASE_00_DISCOVERY.md` to `PHASE_09_SALES_OPERATIONS.md` |
| Business rules | `BUSINESS_RULES.md`, `OPEN_BUSINESS_DECISIONS.md`, `FINANCE_BUSINESS_DECISION_REGISTER.md` |
| Workbooks and formulas | `WORKBOOK_INVENTORY.md`, `WORKBOOK_COLUMN_MAPPING.md`, `FORMULA_CATALOG.md`, `FORMULA_DEPENDENCY_MAP.md` |
| Data | `DATABASE_DESIGN.md`, `DATABASE_ERD.md`, `DATA_DICTIONARY.md` |
| Permissions | `ROLE_PERMISSION_MATRIX.md`, `PLU_OWNER_AND_SCORTECH_PERMISSIONS.md`, `PLU_EMPLOYEE_DATA_VISIBILITY_MATRIX.md` |
| Inbox and AI | `PLU_CONVERSATION_OWNERSHIP.md`, `PLU_AI_HUMAN_TAKEOVER_ARCHITECTURE.md`, `PLU_UNIFIED_INBOX_ORDER_INTAKE.md` |
| KPIs and compensation | `PLU_EMPLOYEE_PERFORMANCE_REGISTRY.md`, `PLU_SALES_KPI_REGISTRY.md`, `PLU_COMMISSION_ENGINE.md` |
| Design | `crm-finalization-blueprint/03_DESIGN_SYSTEM.md`, `PLU_PREMIUM_SAAS_DESIGN_SYSTEM.md`, `PLU_NAVIGATION_AND_ROLE_EXPERIENCE.md` |
| Engineering | `PRODUCTION_ENGINEERING_STANDARDS.md`, `CACHE_AND_WORKER_ARCHITECTURE.md`, `LOCAL_RESOURCE_SIZING.md` |
| Rust migration | `PLU_RUST_AXUM_ARCHITECTURE.md`, `PLU_RUST_WORKER_ARCHITECTURE.md`, `PLU_BACKEND_MIGRATION_INVENTORY.md`, `PLU_API_CONTRACTS.md` |
| Roadmap | `PLU_REVISED_ROADMAP.md`, `crm-finalization-blueprint/07_IMPLEMENTATION_SEQUENCE.md` |

---

## 21. Engineering guardrails

These rules apply to every change:

1. **Do not change published equations.** The gross-profit regression value `5783.0920` must keep passing.
2. **Do not invent business rules.** KPI weights, commission, month lock and sign-off rules stay unpublished until the client approves them.
3. **Tenant isolation everywhere.** Every business query runs inside the tenant context, and permission checks belong in the service layer.
4. **Blank is not zero** in any financial calculation.
5. **Live integrations stay off.** WhatsApp sending and LLM providers stay disabled until credentials, ownership checks on every send path, and dedicated tests are approved.
6. **No client data in git.** Workbooks, extracts and real customer or employee records stay out of the repository. Test data is synthetic. See [`docs/PLU_TEST_DATA_PROVENANCE.md`](docs/PLU_TEST_DATA_PROVENANCE.md).
7. **Keep databases separate.** Never use the `plu` review database for fixtures, and back up before any live migration.

---

## License

Proprietary. All rights reserved. The Rust workspace is marked `UNLICENSED`.
