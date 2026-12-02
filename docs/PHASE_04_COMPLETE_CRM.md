# Phase 04 — Customers, leads, pipeline, and relationship management

Date: 2026-12-02.

Phase 04A remains the accepted customer and contact core. This record covers that core plus the rest of Phase 04: leads, the sales pipeline, tasks, follow-ups, relationship navigation, and the shared configuration and exchange paths those records use.

Unified Inbox, tickets, conversations, message delivery, WhatsApp, Instagram, Messenger, external AI, ERP connectors, payroll, and additional financial equations are not in this phase.

## What is implemented

- Customer and contact directories, profiles, notes, activity, and external customer references. A contact belongs to exactly one customer. Import does not merge two customers because their names, emails, or phones match; a repeated email is a review row and the file is rejected.
- Contact custom fields are edited on the customer profile. Customer custom fields are edited on the overview. Lead custom fields are edited on the lead profile. Calculated columns stay off for these datasets.
- Customers, contacts, and leads export as CSV and XLSX. Export requires the matching export grant.
- One lead table. Flowers and Events are department filters and, where those departments exist, separate pipeline configurations. They are not copies of the lead.
- A lead has an internal id, a business Lead ID (`LD-00001` and onward), and an optional imported Lead ID. An invoice number is a document reference, not the lead’s identity.
- Lead entry can use an existing customer the user is allowed to see, or create a customer from a name. One exact email or phone match reuses that customer. More than one match is rejected. This reuse is only for lead entry. Customer file import still does not merge.
- Pipeline board and table, stage history, drag-and-drop, and a stage menu that does not require dragging. A move to a lost stage requires a reason. Any other stage in the same pipeline is allowed. Stage names shipped with the migration are a configurable CRM default, not a verified Petals & Leaves policy.
- Tasks and append-only follow-ups. A second follow-up inserts another row. It does not replace the first. No external reminder is sent.
- Customer profile sections for leads, tasks, and follow-ups use the same customer id and only rows the user may read.
- Dashboard counts come from the database for the signed-in role. Estimated pipeline value is labeled as an estimate. Won and lost counts use the last 30 days. There is no conversion rate.
- Column Manager, Equation Studio, and Data Exchange stay the shared configuration tools. Eligible datasets are customers, contacts, leads, tasks, follow-ups, and sales invoices.

## Source alignment

Verified from the Phase 00 and Phase 02A records, not treated as new policy:

- One Lead ID is one lead. Flowers and Events describe the same lead, filtered by department.
- A follow-up is a new row. It does not replace the lead.
- An invoice or order number is an external document. A lead can exist with no invoice. An imported invoice can lack a lead id.
- Private seller files, central trackers, and manager sheets are views of the same leads and follow-ups.
- Marketing attribution does not overwrite the seller’s source note. Partner opportunity stays a separate case.
- Sales sees assigned leads. The owner and the relevant manager see the department.

Unresolved, and not invented here: client stage names, KPI and payroll formulas, a reporting timezone other than UTC, and whether a partner opportunity later becomes a lead.

## Data model

Migration `0007_crm_relationships`. Organization ownership is on every tenant table. Child rows reference a parent with `(id, organization_id)`, so a row cannot point at another tenant’s customer, lead, pipeline, stage, or invoice.

```mermaid
erDiagram
  organizations ||--o{ customers : owns
  organizations ||--o{ pipelines : owns
  customers ||--o{ contacts : has
  customers ||--o{ leads : has
  pipelines ||--o{ pipeline_stages : has
  pipelines ||--o{ leads : contains
  pipeline_stages ||--o{ leads : current
  leads ||--o{ lead_stage_events : history
  leads ||--o{ tasks : work
  customers ||--o{ tasks : work
  leads ||--o{ follow_ups : history
  customers ||--o{ follow_ups : history
  customers ||--o{ document_references : refs
  leads ||--o{ document_references : refs
  sales_invoices ||--o{ document_references : optional
  users ||--o{ saved_views : prefers
```

`customer_activities` can point at a lead, task, or follow-up. Notes stay `kind = note`. System rows record create, assignment, stage, task, and follow-up events.

`document_references` stores source label, document type, external id, optional customer, optional lead, optional invoice, reference date, imported value, and provenance. The unique key is organization, source, document type, and external id. An invoice link is stored only when the user can read invoices and exactly one invoice id matches. Names and amounts are not used as a match. Imported value and the invoice id are omitted from the response unless the session has `finance.invoices:read`.

`lead_counters` allocates the business Lead ID inside the tenant. `organizations.reporting_timezone` defaults to `UTC`. Due dates use that zone. There is no settings screen for it yet.

Default pipeline key `default`, plus a department pipeline when a department key is `flowers` or `events`. Stages on each pipeline: New, In progress, Proposal, Won, Lost. The page states that these names are the CRM default.

## Dataset capabilities

`src/server/datasets/capabilities.ts` is the gate for custom fields, calculation outputs, import, export, and operational editing.

| Dataset | Custom fields | Calculations | Import | Export | Operational edit |
| --- | --- | --- | --- | --- | --- |
| sales_invoice | yes | yes | yes | yes | yes |
| customer, contact, lead, task, follow_up | yes | no | yes | yes | yes |
| Any other key, including an isolated formula test | yes | yes | no | no | no |

No customer, lead, task, or follow-up equation is published.

## Permissions

Record visibility is applied in the query, not only in the page. Row security remains organization-scoped.

| Role | Customers | Leads | Pipeline | Tasks and follow-ups | Invoices |
| --- | --- | --- | --- | --- | --- |
| Owner | Whole tenant, including export and archive | Whole tenant, including assign, export, and archive | Read and write | Read and write | Read and write |
| Sales | Assigned, or the same department | Assigned only | Read, and move a lead they can write | Read and write on those records | None |
| Manager | Assigned, or the same department | Assigned, or the same department | Read | Read | None |
| Customer support | Whole tenant, notes | Whole tenant, read | Read | Read and write | None |
| Marketing | None | Whole tenant, read | None | None | None |
| Finance | None | None | None | None | Read, write, and export |
| Employee | Assigned only | Assigned only | None | Read and write on assigned work | None |
| Platform administrator | No tenant business data | No tenant business data | No tenant business data | No tenant business data | No tenant business data |

A field the role cannot read is dropped from custom-field forms, saved views, and exports that go through field permissions. An owner-only custom field cannot be overwritten by sales. Sales does not receive invoice cost or gross profit by opening a customer or a lead.

## Routes

- `/crm/customers`, `/crm/customers/new`, `/crm/customers/[id]`, exports for customers and contacts
- `/crm/leads`, `/crm/leads/new`, `/crm/leads/[id]`, `/crm/leads/export`
- `/crm/pipeline`
- `/crm/tasks`
- `/crm/follow-ups`
- `/` dashboard
- `/studio/columns` for every registered dataset
- `/exchange/import`, `/exchange/profiles`, `/exchange/template?dataset=`

Tickets, conversations, messages, and Unified Inbox are named on the customer profile as not available.

## Exchange

Customers, contacts, leads, tasks, and follow-ups use the existing XLSX and CSV pipeline: mapping profiles, stable field keys, preview, confirm, and history. Identity for a lead is the internal id, the business Lead ID, or the imported Lead ID. A lead, task, or follow-up row without a resolvable customer or lead is rejected. Calculated fields cannot be mapped. Confirmation is all-or-nothing. Cancel discards an open preview and writes nothing. A preview that is still open after 24 hours is deleted the next time a file is staged.

Empty templates are available for the same datasets. Real Petals & Leaves customer files were not imported.

Directory export for tasks and follow-ups is not a separate download on those pages. Their import templates and mapping profiles are available. The generic export center is still the invoice workbook.

## Saved views

An ordinary user can save the current lead search and status under the name “Mine”. It is loaded on the next visit and does not override a filter in the address bar. Stored column keys are kept only when the user can read that field. The lead directory still shows Lead ID, title, customer, stage, and status. It does not yet offer a personal column picker.

## Performance

Measured in the integrated Vitest run on the isolated test database.

Lead set of 102 rows:

- Search list: 12 ms
- Pipeline board: 24 ms
- Dashboard aggregate: 24 ms

The board reads at most 300 lead cards. Stage counts and the open-value total are separate SQL aggregates. Directories page 25 rows. The customer and lead pickers on forms are limited to 200 customers and 100 recent leads.

The three published invoice equations, same run:

| Rows | Time | Queries | Calculations |
| --- | --- | --- | --- |
| 100 | 434 ms | 10 | 300 |
| 1,000 | 2,577 ms | 38 | 3,000 |
| 10,000 | 37,708 ms | 306 | 30,000 |

Query shape is unchanged from the earlier calculation work. Wall time moves between runs; this is the measurement from the final regression.

## Tests

One Vitest run and one Playwright run, both after the Phase 04 code.

Vitest: 11 files, 68 tests, passed. Duration 178.09 seconds. The published gross profit `5783.0920` is still asserted. The finance column payload is checked by stored values, so a UUID that happens to contain the digits 42 no longer fails that assertion.

Playwright, production build, port 3100, database `plu_e2e`: 11 tests, passed, 44.1 seconds. The new browser test creates a customer custom field, a customer, a contact, a lead, moves the lead to In progress, records a task and two follow-ups, opens them from the customer profile, checks the dashboard, downloads the customer CSV and XLSX, and confirms sales and finance are refused the other role’s records.

The browser demo was refreshed. After `plu-postgres` was restarted, the review database was still empty and the `plu_e2e` demo rows were still present.

## Review database

Migration `0007_crm_relationships` is applied to database `plu`. Counts after the migration and after the Postgres restart:

| Table | Rows |
| --- | --- |
| sales_invoices | 0 |
| customers | 0 |
| contacts | 0 |
| leads | 0 |
| tasks | 0 |
| follow_ups | 0 |

Empty screenshots: `plu/docs/screenshots/review/`. Working screenshots from `plu_e2e`: `plu/docs/screenshots/phase04-*.png`.

## Git

The previous local checkpoint is `4dc8aa0`, which holds Phase 03 and Phase 04A together. This phase is a further local checkpoint on `main`. It is not pushed.

## Limitations

- Default stages are not client policy. The reporting timezone is UTC until an owner sets `organizations.reporting_timezone`. There is no screen for that setting.
- There is no separate transition matrix. A lost stage requires a reason. Other moves inside the same pipeline are accepted.
- Sales can change the assignee on a lead they are already allowed to open, because lead write includes that update.
- Managers can read a department pipeline and cannot move a stage.
- Marketing can read every lead, including the estimated value, and cannot open the customer directory or invoice costs.
- The lead and task pickers are capped. A larger tenant needs search on those forms.
- Personal column order is stored and permission-filtered. The directory does not yet render a personal column arrangement.
- Task and follow-up directory downloads are not separate from the import templates.
- Import confirmation remains all-or-nothing. A preview expires when the next file is staged after 24 hours, or immediately when cancelled.
- Partner opportunities, payroll, month-end, and unpublished KPI formulas stay out.
- Local Docker passwords remain in development source, seed, and browser setup. Production must set `DATABASE_URL` and `APP_DATABASE_URL`.
- The development organization still shows its synthetic banner and the name PLU Development, so the empty review screen is not mistaken for client performance. Account passwords are not shown in the interface.
- Phase 05 is not started.
