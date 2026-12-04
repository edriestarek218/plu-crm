# Role and permission matrix

Date: 2026-12-03. Grants below are the seeded tenant roles in `web/src/server/permissions.ts`. An owner can add a custom role at `/admin/access`. A custom role receives only grants that owner already has. It cannot include platform administration. A custom role may include `crm.customers:team`. That scope is applied only when the role does not already have department or customer-write access, so the seeded sales and manager roles stay as they are. Multiple roles are not combined: assigning a role replaces the person's role. The owner remains one active seat.

`payroll` is not granted to any role, including owner. Platform administration has `platform.dashboard:read` and no tenant business grant. Grants are checked in the service functions, not only by hiding a link. A published formula is not edited in place. Export writes values, not formulas. Sales, marketing, manager, support, and employee do not receive the invoice dataset.

## Actions in use

The product stores actions per resource. The words in the engineering standard map onto the actions that exist today:

| Standard word | Stored action |
| --- | --- |
| Read | `read` |
| Create and update | `write` |
| Archive | `archive` |
| Assign | `assign` |
| Resolve and reopen | `resolve` on conversations and tickets. Reopen is the same grant plus a required reason |
| Import | `import:commit` |
| Export | `export` |
| Configure | `organization.settings` and `formula:publish` |
| Manage users | `organization.users` read and write |

Financial approval is `finance.approval:write`. Finance review without approval is `finance.review:write`. Equation publication remains `formula:publish`. Calculation configuration for the finance queue is `finance.calculations:configure` and is granted to owner only. There is no payroll grant. Platform administrators do not receive tenant finance grants.

## Record scope

| Role | Scope that changes visibility |
| --- | --- |
| Owner | `tenant` on customers, leads, conversations, and tickets |
| Customer support | `tenant` on customers, leads, conversations, and tickets |
| Marketing | `tenant` on leads only |
| Manager | `department` on customers, leads, conversations, and tickets |
| Sales | Assigned records, and customers in the same department where sales has customer write |
| Employee | Assigned conversations, messages, and tickets. Assigned leads and customers where that is the only matching grant |
| Finance | Invoice, cost, gross profit, exception, reconciliation, review, approval, analytics, and import grants. Finance can read external order references. No CRM communication grants and no calculation-configuration grant |
| Sales operations | Owner sees every sales record. Manager is limited to the department already used for leads. Sales and employees see references they created or leads assigned to them. Sales does not receive cost, gross profit, or target write |

## Seeded grants

| Resource | Owner | Finance | Sales | Marketing | Manager | Support | Employee |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Dashboard read | yes | yes | yes | yes | yes | yes | yes |
| Invoices read, write, export, import | yes | yes | | | | | |
| Costs read and write, gross profit read | yes | yes | | | | | |
| Exceptions read, assign, resolve | yes | yes | | | | | |
| Reconciliation read and write | yes | yes | | | | | |
| Finance review and financial approval | yes | yes | | | | | |
| Finance analytics | yes | yes | | | | | |
| Finance calculation configuration | yes | | | | | | |
| Import commit | yes | yes | | | | | |
| Studio and formula publish | yes | | | | | | |
| Customers read | yes | | yes | | yes | yes | yes |
| Customers write | yes | | yes | | | | |
| Customers archive and export | yes | | | | | | |
| Customer tenant or department | tenant | | | | department | tenant | |
| Leads read | yes | | yes | yes | yes | yes | yes |
| Leads write | yes | | yes | | | | |
| Leads assign, archive, export | yes | | | | | | |
| Lead tenant or department | tenant | | | tenant | department | tenant | |
| Pipeline read | yes | | yes | | yes | yes | |
| Pipeline write | yes | | | | | | |
| Tasks and follow-ups | read, write, assign, export as coded for owner. Sales and support write tasks and follow-ups. Manager reads. Employee reads tasks and writes assigned work | | | | | | |
| Organization settings | yes | | | | | | |
| Organization users | yes | | | | | | |
| Channels | read and write | | | | read | read | |
| Conversations | read, write, assign, resolve, export, tenant | | read, write | | read, department | read, write, assign, resolve, tenant | read |
| Messages | read, write | | read, write | | | read, write | read |
| Tickets | read, write, assign, resolve, export, tenant | | read, write | | read, department | read, write, assign, resolve, tenant | read |
| Notifications read | yes | | yes | | yes | yes | yes |
| Sales operations read | yes | | yes | | yes | | yes |
| Order references read | yes | yes | yes | | yes | | |
| Order references write | yes | | yes | | | | |
| Operational evidence read | yes | | yes | | yes | | |
| Operational evidence write | yes | | yes | | yes | | |
| Sales targets read | yes | | yes | | yes | | |
| Sales targets write | yes | | | | | | |
| Sales analytics read | yes | | | | | | |

Empty cells are not granted. Finance and marketing still see the closed-workspace page on a communication URL.

## Administration rules

- Active accounts are memberships whose user is active. Inactive users are not counted. Platform administrators are not counted. There is no invited state.
- The organization row holds the limit. The default is 15. Two concurrent creates or activations lock on the organization and the second stops when the count is already at the limit.
- The account limit is not a performance capacity. Concurrent sessions and concurrent workload are separate and are reported in the load test document.
- Deactivating a user or replacing that user's role takes effect on the next request because the session is loaded from the database.
- An owner cannot remove the last active owner.
- Passwords are entered into the create form, hashed, and never rendered back.
