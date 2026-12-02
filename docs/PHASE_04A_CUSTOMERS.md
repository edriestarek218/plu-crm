# Phase 04A — Customers, contacts, and profiles

Date: 2026-12-02.

This file records Phase 04A as it was accepted. The completed relationship model, including leads, is in `PHASE_04_COMPLETE_CRM.md`.

Phase 03 stays the accepted Data Exchange baseline. This phase adds the customer and contact core inside the same application. Leads, the sales pipeline, inbox, tickets, WhatsApp, AI agents, ERP connectors, and new financial equations are not in this phase.

## Contact model

A contact belongs to exactly one customer. `contacts.customer_id` is required. A business can have many contacts. A second phone number or email is another contact on the same customer, not a second customer. A person who also buys as an individual is a separate customer record. There is no many-to-many contact relationship and no automatic merge.

## Identity

The original email and phone are stored. Matching uses a normalized copy: email is trimmed and lowercased; a phone keeps a leading `+`, and a `00` prefix becomes `+`. No country code is invented. Arabic and English names are ordinary text.

Import identity is one of:

- Customer: internal id, or external source plus external id.
- Contact: internal id, or customer id plus email, or customer id plus phone.

A new customer whose normalized email or phone already belongs to a customer is marked for review and is not merged. The whole file is rejected. The same external source and external id updates that one customer. Names are not identity.

## External references

`customer_external_refs` stores organization, customer, source label, external id, entity type, and provenance. One customer can have several sources. The names are not tied to any ERP. Field-level provenance remains in `external_source_references`.

## Tables

Migration `0006_customers`.

- `customers` — id, organization, kind (`individual` or `business`), display name, status, email, phone, normalized copies, preferred language, assigned employee, department, acquisition source, tags, communication preferences, archived time, created by, timestamps.
- `contacts` — id, organization, customer, name, role, email, phone, normalized copies, primary flag, communication preferences, archived time, created by, timestamps.
- `customer_external_refs` — unique on organization, source, entity type, and external id.
- `customer_activities` — `kind` is `system` or `note`. Notes are written by people. System rows record create, update, assignment, archive, import, contact changes, and references. Both keep the actor and the time.

Custom fields reuse `fields` and `field_values`. Display name, kind, contact customer, and contact name are protected system fields. Calculated columns stay on sales invoices.

Row security is organization-scoped. Sales also sees only customers assigned to them or in their department. Support and the owner see the tenant. Finance has no customer grants. A platform administrator has no tenant business-data grant.

## Source alignment

The workbook discovery found no customer master sheet. Client name on the sales workbooks is free text. The invoice external customer id stays an invoice source reference. It is not the PLU customer id. No Flowers, Events, Marketing, Partner, or Finance column was promoted into the core customer table beyond the reusable name, phone, email, language, source, and tags already required by the CRM. Client-specific columns belong in Column Manager.

## Permission matrix

| Action | Owner | Sales | Support | Finance | Platform admin |
| --- | --- | --- | --- | --- | --- |
| List and open customers | Tenant | Assigned or same department | Tenant | No | No |
| Create and edit | Yes | Within that scope | No | No | No |
| Archive customer | Yes | No | No | No | No |
| Export customers | Yes | No | No | No | No |
| Contacts | Read and write | Read and write in scope | Read | No | No |
| Notes | Read and write | Read and write in scope | Read and write | No | No |
| Activity | Read | Read in scope | Read | No | No |
| Import customers or contacts | Yes | No | No | No | No |
| Custom fields | Configure | Read and write granted fields | Read granted fields | No | No |

Direct profile URLs and the export route use the same checks.

## Pages

- `/crm/customers` — count, search, kind, status, assignee, department, archive filter, 25-row pages, custom columns that Column Manager has not hidden, create, export, import, empty template.
- `/crm/customers/new` — a name is enough.
- `/crm/customers/[id]` — overview, contacts, notes, activity, external references. Leads, external orders, invoices, tickets, conversations, and tasks are listed as not available.
- `/crm/contacts` — search, customer link, role, primary flag, archive.
- Dashboard customer and contact counts come from the same scoped query. Zero is a stored count.

## Exchange

Customers and contacts are enabled datasets. Empty templates download as `customers-template.csv` and `contacts-template.csv`. Mapping profiles choose the dataset and one supported identity. Calculated fields cannot be mapped. Finance can still import invoices and cannot import customers.

## Review database

Migration `0006` is applied to `plu`. After that migration the stored counts are 0 sales invoices, 0 customers, and 0 contacts. No sample customers were inserted. The screenshots are from the isolated browser database `plu_e2e`, which is marked synthetic.

## Tests

Vitest, 2 December 2026: the full suite was 65 passed and 1 failed. The failure was an over-broad block that also stopped calculated columns on an isolated non-customer dataset. The block now applies to `customer` and `contact` only. Re-running the formula studio file and the customer file passed, 11 tests. With the other nine files from the full run, that is 66 tests passing.

The customer file covers Arabic names, international phones, individual and business records, several contacts with one primary, sales assignment scope, archive, cross-tenant denial, external-id update without a second row, email duplicate review, finance blocked from customer import and custom fields, contact import against an unknown customer, and a custom field value.

Playwright: the eight invoice tests passed in the full browser run. The exchange test and the customer test then passed after locator and sidebar fixes. The customer test creates a record, adds a primary contact, checks desktop, tablet, mobile, and Arabic RTL, opens the contacts directory, and confirms a sales user cannot open an unassigned profile and finance cannot open the directory.

Screenshots: `plu/docs/screenshots/phase04a-profile-desktop.png`, `phase04a-customers-desktop.png`, `phase04a-customers-tablet.png`, `phase04a-customers-mobile.png`, `phase04a-customers-rtl.png`, `phase04a-contacts.png`.

## Remaining limitations

- A contact custom field can be configured and imported. The contact card does not yet edit it.
- Customer export is CSV. The invoice export remains the XLSX and CSV center.
- Import is still all or nothing. A review row blocks the file.
- Abandoned import previews are removed on confirm, not by a timer.
- Sales with no employee row see no customers.
- Unassigned customers are visible to tenant-scoped roles only.
- Local development fallbacks for the database URL and the application role password remain in server code. Production must set `DATABASE_URL` and `APP_DATABASE_URL`.
- There is no destructive merge.
- Leads, pipeline, inbox, tickets, messaging, AI, and ERP connectors are not started.
