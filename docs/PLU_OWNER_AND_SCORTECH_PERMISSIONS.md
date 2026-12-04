# PLU Owner and ScorTech technical permissions

Date: 2026-12-04. Source of truth: `web/src/server/permissions.ts`, `web/src/server/access.ts`, `web/src/server/auth.ts`, `web/src/server/admin/directory.ts`, `web/drizzle/0013_studio_access.sql`, `web/src/server/studio-access.test.ts`. The general matrix is `ROLE_PERMISSION_MATRIX.md`. This page covers only the split between the client's Owner and the ScorTech technical role.

## Two different principals

| | Owner (`owner`) | ScorTech technical (`scortech_technical`) |
| --- | --- | --- |
| Who | The client's business owner. Seeded tenant role | A ScorTech identity provisioned per tenant for managed customization |
| Purpose | Run the business and manage staff access | Maintain columns, equations and calculation configuration |
| Business data (customers, leads, conversations, tickets, invoices, sales) | Yes, tenant-wide scope | No. Every business grant check fails for this role |
| Employee and role administration | `organization.users:read` and `:write` | None |
| Studio (`/studio/*`) | No | `studio:read`, `studio:write` |
| Publish an equation | No | `formula:publish` |
| Configure finance calculations | No | `finance.calculations:configure` |
| Payroll | No grant exists for anyone | No grant exists for anyone |
| Appears in the client's user directory | Yes | No. `accessDirectory` removes technical people and the technical role |

The technical resources are exactly `studio`, `formula` and `finance.calculations` (`technicalResource` in `access.ts`).

## How the separation is enforced

Three independent layers. Any one is enough to stop an Owner reaching Studio.

1. **Seeded grants.** `TENANT_GRANTS.owner` in `permissions.ts` lists no `studio`, `formula` or `finance.calculations` entry. Migration `0013` inserts those four grants only for `scortech_technical`, for every existing organization.
2. **Session loading.** `sessionFromAccess` in `auth.ts` keeps only technical rows for a session whose roles include the technical role, and drops technical-resource rows for every other session. A stale row in `permission_grants` that gives an Owner `studio:read` is discarded when the session is built.
3. **Grant check.** `hasGrant` returns false when `technicalResource(resource)` and "session has the technical role" disagree. A business session fails every technical check. A technical session fails every business check, even if a stale business grant string is pushed onto it.

`canManageStudio` additionally needs an organization id, `studio:write` and `formula:publish`. Every Studio server function (`columns.ts`, `formula-admin.ts`) starts with `canManageStudio`, so hiding a link is not the control.

`studio-access.test.ts` asserts: an owner session carrying legacy `studio:*` grants is denied (`canManageStudio` false, `hasGrant(..., "studio", "read")` false) while `organization.users:write` still works; a technical session cannot see finance (`canSeeFinance` false) even with a stale `finance.invoices:read`; a technical session without an organization cannot manage Studio.

## Provisioning the technical role

Migration `0013` registers the role and its grants. It assigns the role to no account. ScorTech must create a dedicated identity, give it membership in the approved organization, and assign `scortech_technical`. The client's administrators cannot do this:

- `createMember` and `assignRole` reject `scortech_technical` and `platform_administrator`.
- `setMemberActive`, `assignRole`, `resetMemberAccess`, `assignPlacement` and `endMemberSessions` all stop on `protectedAccount`, which is true for either of those roles. An Owner cannot reset a technical account's password, deactivate it, move it, or end its sessions.

Background work that recalculates finance (`finance.recalculate` in `jobs/queue.ts`) is allowed for `formula:publish` or `finance.calculations:configure`. The worker session in `jobs/run.ts` carries those grants explicitly.

## What the Owner controls

At `/admin/access`, with `organization.users:write`:

- Create accounts (active-seat limit from `organizations.active_user_limit`, default 15), deactivate and activate, issue temporary credentials, end sessions, set department and team.
- Assign one role per person. A new assignment replaces the old one.
- Keep at least one active owner. Deactivating or re-roling the last owner is refused.
- Create custom roles. See below.

At `/admin/supervision` (new): any user with `crm.conversations:tenant` or `organization.users:read` can open the page. What it shows is limited again by tenant-wide visibility for each record type. See `PLU_EMPLOYEE_PERFORMANCE_REGISTRY.md`.

## Custom roles cannot escalate to Studio

`createCustomRole` in `directory.ts`:

1. Requires `organization.users:write`.
2. Rejects the request if any requested grant is a technical resource, or is not already in the creator's own `session.grants`. Error text: "You can grant only permissions your own role already has."
3. Creates a role whose code starts `custom.<organization prefix>.` and is scoped to the organization.

Why Studio stays out of reach:

- The form lists only the creator's own grants. A business user's grants contain no technical entry (layer 2 above).
- The server check rejects a technical grant even if the request is crafted by hand.
- A custom role is not the technical role, so layer 3 returns false for every technical resource even if a row were inserted directly.
- `assignRole` and `createMember` refuse the technical role and the platform administrator role. A custom role cannot be made to inherit from them.
- A custom role is bounded by its creator: the Owner can hand out only what the Owner has, and the Owner has no Studio grant.

A custom role may copy `tenant`, `department`, `assign` or `write` grants the Owner holds. That is allowed escalation within the client's own business data, not an escalation to Studio.

## Platform administrator

`platform_administrator` has `platform.dashboard:read` and no tenant grant. It has no organization and cannot read tenant records. It is neither Owner nor technical.

## Documents that disagree with the code

`ROLE_PERMISSION_MATRIX.md` was updated on 2026-12-04 so Studio, formula publish, and finance calculation configuration are empty for Owner and noted as ScorTech-only (`scortech_technical`, migration `0013`). That matches `permissions.ts`, `access.ts`, and `studio-access.test.ts`. `PLU_NAVIGATION_AND_ROLE_EXPERIENCE.md` already matched the code.

## Open items

- Whether and when ScorTech provisions a technical identity per client is undecided (`PLU_COMPLETE_PRODUCT_AUDIT.md` open redesign questions).
- New tenants need the four technical grants provisioned explicitly. Migration `0013` only covers organizations that already exist.
- Role and permission changes by an Owner are recorded with `noteChange("role" | "user", ...)` for the change feed. A dedicated audit report of role changes was not found.
