# Phase 01 — CRM foundation and application shell

Phase 01 is complete and stopped. Phase 02 has not started.

This phase adds the shared tenant foundation, enforced isolation, login, the luxury shell, and a role-specific dashboard. It keeps the existing invoice ledger, import, Column Manager, Equation Studio, and the three published invoice formulas.

## Implemented now

- One PostgreSQL database, two synthetic organizations: `plu-dev` (PLU Development) and `isolation-lab` (Isolation Test).
- Users, memberships, roles, permission grants, departments, employee identities, brand settings, audit events, external source references, and import field mappings.
- Existing development invoices, formulas, and page configuration backfilled onto `plu-dev`.
- Row Level Security on tenant-owned tables, applied to the non-superuser role `plu_app`. The application also checks membership before opening a tenant transaction.
- Login and logout. The session cookie stores identity only. Roles and grants are reloaded from the database on each request.
- Authenticated shell: organization context, role-aware navigation, breadcrumbs, sidebar collapse, English LTR and Arabic RTL, desktop, tablet, and mobile.
- Dashboard at `/`. Invoice metrics appear only for a role that can read `finance.invoices`, and only from `sales_invoices` and `current_calculations`.
- Existing invoice, column, and equation pages sit inside the shell. Their published expressions were not edited.

## Not implemented

Customers, Leads, Tickets, Unified Inbox, Chocolate import, Finance Signoff, Missing Invoice Control, Owner Payroll, Marketing workflows, Partner Control, Manager Controls, messaging, and AI agents remain on the roadmap. They are not linked in the application.

Archived manuals are not approved requirements. Conflicting payroll formulas were not activated.

## Corrected workbook scan

The scanner in `plu/audit-raw/scan_workbooks.py` opened all 43 workbooks, including hidden sheets. The earlier string-only count missed `ArrayFormula` objects. `defined_names.keys()` is the installed openpyxl API; the previous `.definedName` call failed on every file.

| Check | Result |
| --- | --- |
| Workbooks | 43 |
| Sheets | 689 |
| Hidden sheets | 360 |
| Ordinary string formulas | 736,776 |
| ArrayFormula objects | 97,158 |
| Google Sheets export wrappers | 444,256 |
| Data validations | 642 |
| Acceptance-test sheets | 23 |
| Defined names | 0 |
| Excel external link parts | 0 |

Cross-workbook dependencies are `IMPORTRANGE` calls inside Google wrappers, not Excel external links. Cached `DUMMYFUNCTION` / `COMPUTED_VALUE` cells are not local formulas. Flowers and Events invoice sheets hold 3 array formulas each and 0 string formulas.

Detail is in `plu/audit-raw/phase00_corrected_counts.json`.

## Missing-source register

These sources are not on disk. They were not invented.

| Missing source | Status |
| --- | --- |
| 07 Individual Monthly Results | Absent |
| LIVE FINAL — 13 October revised tab-by-tab and column-by-column manuals | Absent. The newest manuals on disk are 13 October 2026 bilingual DOCXs inside FINAL Bilingual Manuals, and every filename says ARCHIVE. |
| FINAL LIVE Activation Training Pack | Absent |

The external Google spreadsheet `1VSU3Iz28EFcIzaTPBRuSmIKFReWHaFoRn4Q_MSvPKw8` is also absent. Acceptance-test sheets, including the hidden payroll fixtures, stay fixtures. They do not publish payroll formulas.

## Database

Migration `plu/web/drizzle/0002_tenant_foundation.sql` ran on the development database and is covered by a fresh-database path and an upgrade path.

The upgrade test builds a database from `0000` and `0001` only, inserts a user and invoice `#INV-PRESERVED`, then applies `0002`. The row remains, with amount `12.5000`, and `organization_id` equals the `plu-dev` organization.

`plu` is a superuser and bypasses row security, so it is used only to create the role and run migrations. The application connects as `plu_app` (`NOSUPERUSER`, `NOBYPASSRLS`). Create that role with `node scripts/ensure-app-role.mjs` before migrating. `CREATE ROLE` cannot run inside the migration transaction.

```mermaid
erDiagram
  organizations ||--o{ organization_memberships : has
  users ||--o{ organization_memberships : joins
  users ||--o{ user_roles : has
  roles ||--o{ user_roles : assigned
  roles ||--o{ permission_grants : grants
  organizations ||--o{ permission_grants : scopes
  organizations ||--o{ departments : has
  organizations ||--|| brand_settings : brands
  organizations ||--o{ employees : employs
  users ||--o| employees : may_identify
  departments ||--o{ employees : places
  organizations ||--o{ datasets : owns
  datasets ||--o{ fields : contains
  datasets ||--o{ formulas : calculates
  datasets ||--o{ page_configs : presents
  datasets ||--o{ import_field_mappings : maps
  formulas ||--o{ formula_versions : versions
  formula_versions ||--o{ formula_dependencies : reads
  formulas ||--o{ formula_test_cases : tests
  formula_test_cases ||--o{ formula_test_results : results
  organizations ||--o{ sales_invoices : owns
  organizations ||--o{ import_batches : imports
  import_batches ||--o{ import_batch_rows : stages
  sales_invoices ||--o{ current_calculations : calculates
  sales_invoices ||--o{ calculation_snapshots : snapshots
  organizations ||--o{ external_source_references : cites
  organizations ||--o{ audit_events : records
```

Tenant-owned business tables carry `organization_id`, defaulted to `app_current_org()`, with a foreign key to `organizations`. Dataset, formula, and page keys are unique per organization, not globally. Invoice number stays non-unique inside a department. A new index covers `(organization_id, department, invoice_number)`.

`audit_events.organization_id` may be null for a platform action. `permission_grants.organization_id` is null only for the platform grant.

## Tenant isolation

`withTenant` checks `app_user_access(user)` before it opens a transaction. That function is `SECURITY DEFINER` and returns a row only when the user is a member and the role has a grant in that organization. Inside the transaction the application sets `app.current_org` with `set_config(..., true)`, so the setting ends with the transaction.

Policies use `FORCE ROW LEVEL SECURITY`. A second connection as `plu_app` with no organization set sees zero invoice rows. The same connection, after the organization is set, sees that tenant’s rows. A session whose organization id is spoofed to `isolation-lab` is rejected for read, write, import, and the invoice export path, because the finance test user is not a member there.

The platform administrator has no membership. The only platform grant is `platform.dashboard:read`. There is no payroll grant anywhere.

## Roles

| Role | Dashboard | Invoices | Import | Export | Studio | Publish formulas | Platform home | Payroll |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Owner | yes | read, write | yes | yes | read, write | yes | no | no |
| Finance | yes | read, write | yes | yes | no | no | no | no |
| Sales | yes | no | no | no | no | no | no | no |
| Marketing | yes | no | no | no | no | no | no | no |
| Manager | yes | no | no | no | no | no | no | no |
| Customer Support | yes | no | no | no | no | no | no | no |
| Employee | yes | no | no | no | no | no | no | no |
| Platform Administrator | platform only | no | no | no | no | no | yes | no |

Grants are rows in `permission_grants`, so a later phase can add a resource without giving it to every role. Platform grants use a null organization id and are not tenant business permissions.

Development passwords are in `plu/web/.env.example`. They are synthetic.

## Navigation

Implemented and shown only when the signed-in role has the grant:

| Workspace | Page | Path | Grant |
| --- | --- | --- | --- |
| Overview | Dashboard | `/` | any signed-in user |
| Finance | Sales invoices | `/finance/invoices` | `finance.invoices:read` |
| Configuration | Columns | `/studio/columns` | `studio:read` |
| Configuration | Equations | `/studio/equations` | `studio:read` |

Direct unauthorized URLs redirect to `/denied`. Sidebar collapse is stored in `plu_sidebar` and survives refresh. Direction is stored in `plu_dir`.

Future pages stay in this document only: Unified Inbox, Tickets, Customers, Leads, Marketing, Owner Payroll, Partner Control, Manager Controls.

## Design

| Token | Value |
| --- | --- |
| Deep Emerald | `#142C26` |
| Champagne Gold | `#C6AC79` |
| Warm Ivory | `#F4F1E9` |
| Charcoal | `#202421` |
| Muted Sage | `#A8B4A2` |
| Porcelain | `#FFFFFF` |

The working product name is PLU. The attribution line is exactly `Powered by Scortech`. Both are stored in `brand_settings` and can be changed per organization. `name_legally_cleared` is false, and the login screen says the name and mark have not been legally cleared. Display type is Fraunces. Body type is IBM Plex Sans, with IBM Plex Sans Arabic for Arabic text.

## Invoice field names

Canonical columns still use the current names, including `ososs_customer_id` and `ososs_provisional_net_profit`. This phase does not rename them and does not connect to any ERP.

`import_field_mappings` keeps the spreadsheet headers and columns A–O from `P&L — Finance Operations — LIVE.xlsx`, sheets `Ossos Flowers Import — LIVE` and `Ossos Events Import — LIVE`. A later non-destructive migration can add neutral columns (`external_customer_ref`, `external_provisional_net`), copy values, and switch the import profile. The original headers stay in the mapping table.

## Dashboard metrics

For Owner and Finance, the dashboard reads:

- invoice row count from `sales_invoices`
- exception counts from `current_calculations` where `field_key = 'exception_status'`

The query runs only after `finance.invoices:read` and inside the tenant transaction. The banner states that the organization is synthetic and the figures are not client performance. Sales, Marketing, Manager, Customer Support, Employee, and Platform Administrator see an unavailable state. No customer, ticket, payroll, or marketing numbers are shown.

## Tests

Vitest, 22 passed:

- formula engine, 9
- invoice columns, 1
- foundation, 11, including calculation regression, import regression, cross-tenant read, write, and import rejection, platform admin without invoice access, login failure, and dashboard counts
- upgrade from the pre-tenant schema, 1, including data preservation and `plu-dev` ownership

Playwright, 6 passed: finance gross profit and manual cost, duplicate filter, sales denial of the ledger and export, owner formula tests, import rejection, and the screenshot pass. That pass covers login, Owner, Finance, and Sales dashboards, the invoice ledger, columns, equations, collapsed sidebar after refresh, Arabic RTL, English LTR, tablet, and mobile.

Screenshots are in `plu/docs/screenshots/`: `login.png`, `dashboard-owner.png`, `dashboard-finance.png`, `dashboard-sales.png`, `finance-invoices.png`, `finance-invoices-duplicates.png`, `finance-invoices-rtl.png`, `studio-equations.png`, `studio-columns.png`, `sidebar-collapsed.png`, `tablet-columns.png`, `mobile-columns.png`, `sales-denied.png`, `import-rejected.png`.

## Blockers

- The three missing sources above are still absent.
- Payroll formula conflicts stay open and unpublished.
- Seller-file identity conflicts stay open: the flowers manual names Dina, while the files have Adham and no Dina workbook. The events central file is named NEW, not LIVE.
- Finance Signoff in the manual is an entry table. The live sheet is an external exception queue. It was not implemented.
- `ososs_*` column names remain until a separate rename review.
- The invoice page title is still the stored source label `Ossos sales invoice import`, so the existing ledger stays recognizable. The shell and login do not present that label as the product name.
- Development passwords and the `plu_app` password are local-only.
