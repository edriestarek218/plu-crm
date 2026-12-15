# Phase 5: Admin and security, implementation plan

**Goal:** Close the Phase 5 rows of [`TECH_PLAN_GAP_CLOSURE.md`](../../TECH_PLAN_GAP_CLOSURE.md) §5: B104, O77, B90, B105, B106 and O81, plus security headers.

**Architecture:** One migration, `0027_admin_security.sql`. Sessions already live in `auth_sessions` with a `sid` claim in the JWT (`getSession` does one indexed lookup); this phase adds IP and user agent, owner listing and revocation. Files and backups write to local disk. The worker gains two platform ticks: the daily backup and outbox delivery.

**Spec:** `TECH_PLAN_GAP_CLOSURE.md` §5, Phase 5. The Global Constraints there apply.

## Decisions taken here (reversible)

- **Old tokens without `sid`** are treated as logged out (already the behaviour of `getSession`). Users sign in once more.
- **Login history** goes to `audit_events` as `auth.login.succeeded`, `auth.login.failed` (reason: `bad_password`, `inactive`, `password_expired`), `auth.logout` and `auth.session.revoked`, in each organization the user belongs to. An unknown email is stored with no organization and no identifier, because people sometimes type a password into the email field. The password is never stored.
- **Brand:** `brand_settings` gains `primary_color`, `accent_color` (`#rrggbb`) and an uploaded logo (PNG, JPEG or WebP up to 512 KB, checked by magic bytes; SVG is refused because it can carry script). The shell overrides `--emerald` and `--color-gold`.
- **Files:** stored under `PLU_FILE_STORAGE_DIR` (default `web/storage/files`) as `<uuid>`. The type comes from the extension allowlist, never from the browser. The limit is `PLU_FILE_MAX_MB` (default 20). Folder access is per role: `read` or `write`. `files:admin` (owner) manages folders and sees all. Uploads go through `POST /api/files` (a route handler, because server actions cap bodies at 1 MB). Downloads go through `GET /api/files/[id]` as attachments with `nosniff`. Delete is soft.
- **Backups:** `pg_dump --format=custom` with the maintainer `DATABASE_URL` (RLS would make a `plu_app` dump incomplete) into `PLU_BACKUP_DIR` (default `web/storage/backups`). Retention is `PLU_BACKUP_RETENTION_DAYS` (default 14). The worker runs one when none has succeeded in 24 h. "Run backup now" queues a run that the worker picks up. Only `organization.backups:run` (owner) can queue one.
- **Roles RLS (B106):** `roles` has a nullable `organization_id`. Global rows stay readable by everyone, and tenant rows are readable and writable only in their organization. `auth.ts` reads role codes through a new `SECURITY DEFINER` function `app_user_roles`, so custom roles still load at sign-in.
- **Integration tokens (O81):** `plu_` plus 32 random bytes, stored as a sha256 hash. Scopes are grant keys the creator holds. At use time the scopes are intersected with the creator's current grants, so a token never outlives its creator's access. Cookie sessions keep working on `/api/integration/v1/*`.
- **Outbox delivery:** one endpoint per deployment (`PLU_OUTBOX_WEBHOOK_URL`, optional HMAC `PLU_OUTBOX_WEBHOOK_SECRET`). Backoff is 30 s × 2^attempts, capped at 6 h. After 8 attempts a row is `failed` until an owner retries it.

## Migration `0027_admin_security.sql`

- `auth_sessions`: `ip`, `user_agent`.
- `brand_settings`: `primary_color`, `accent_color`, `logo_file`, `logo_content_type`.
- `file_folders`, `file_folder_grants`, `stored_files`: tenant RLS and GRANT to `plu_app`.
- `integration_tokens`: tenant RLS, plus `app_integration_token(hash)` (SECURITY DEFINER; looks a token up by hash and touches `last_used_at` at most once a minute).
- `integration_outbox`: `delivery_status`, `attempts`, `next_attempt_at`, `last_error`, `delivered_at`.
- `backup_runs`: a platform table, with no organization and so no tenant RLS. One queued or running run at a time.
- `roles`: RLS, plus `app_user_roles(user)`.
- Grants: owner gets `organization.security` read/write, `organization.backups` read/run, `integration.tokens:admin` and `files` read/admin; every other role gets `files:read`.

## Tasks

| # | Task | Where | Test (`phase5.integration.test.ts`) |
|---|---|---|---|
| 1 | Migration and schema | `db/schema.ts` | roles RLS; custom role still loads |
| 2 | Login audit, sessions, revoke (B104) | `auth.ts`, `admin/security.ts` | success and failure rows, no password; revoked session's next `getSession` is null |
| 3 | Brand (O77) | `admin/branding.ts`, shell | bad hex refused; SVG logo refused |
| 4 | Files (B90) | `files.ts`, `/api/files` | folder grants; extension allowlist; size limit; uuid storage name |
| 5 | Backups (B105) | `admin/backups.ts`, worker | fake runner success and failure; retention; grant |
| 6 | Tokens and outbox (O81) | `integration/tokens.ts`, `integration/outbox-delivery.ts` | bearer works and revokes; scope escalation refused; backoff then delivery |
| 7 | Headers | `next.config.ts` | `next build` |
| 8 | UI | `/admin/security/*`, `/admin/backups`, `/admin/integrations`, `/files`, `/settings/organization` | — |

## Review Focus

1. **A revoked session** must be refused on its next request, including server actions. `getSession` checks `revoked_at`.
2. **A file named `../../x.pdf`** must be stored as a uuid, and the name kept only as metadata.
3. **A token whose creator lost a grant** must lose that scope too.
4. **A `plu_app` connection** must not delete or change a global role.
