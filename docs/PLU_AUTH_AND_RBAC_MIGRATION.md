# PLU auth and RBAC migration

Date: 2026-12-04

## Current authority

Current authentication and authorization authority is TypeScript:

- `web/src/server/auth.ts`
- `web/src/server/access.ts`
- `web/src/server/permissions.ts`
- `web/src/server/ops/passwords.ts`

## Current behavior to preserve

- bcrypt password verification
- JWT session cookie `plu_session`
- DB-backed `authSessions` validation and revocation
- first-login password replacement
- secure cookie controls from `AUTH_COOKIE_SECURE`
- ScorTech technical-role isolation (`scortech_technical`)
- last active Owner protection
- 15-seat entitlement enforcement

## Rust target

Rust becomes the single authority for:

- login/logout
- session issuance and revocation
- password changes and resets
- authorization context
- role and grant resolution
- seat-limit enforcement

## Session migration rule

The safe strategy is controlled reauthentication:

- existing password hashes remain valid
- existing users do not get new identities
- active sessions may be invalidated at cutover if token format changes
- first login after cutover reissues a Rust-owned session

## Technical-role separation

The Rust backend must preserve:

- Owners cannot self-grant Studio powers via custom roles
- ScorTech technical users do not automatically gain business-finance visibility
- technical resources remain separated from tenant business resources

## Current blocker

No Rust toolchain is present locally, so auth/RBAC porting is documented and scaffolded but not compiled or verified.
