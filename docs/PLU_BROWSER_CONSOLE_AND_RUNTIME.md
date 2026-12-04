# PLU browser console and runtime notes

Date: 2026-12-04. Upgrade-cycle observations for interactive and automated browser checks.

## Redesign capture already on disk

A prior redesign capture produced:

| Path | Role |
| --- | --- |
| `docs/screenshots/redesign/after/observations.json` | Per-route status, heading, viewport width, `domReadyMs`, request count |
| `docs/screenshots/redesign/after/*.png` | Desktop (and some tablet/mobile) screenshots |
| `docs/screenshots/redesign/before/*.png` | Limited before images (login, dashboard) |

`observations.json` is evidence that those routes were opened in a browser session that could reach the app. It is **not** a substitute for a fresh console audit on the current tree, and it is **not** a performance acceptance result (`domReadyMs` is single-session navigation timing, not multi-user p95).

Notable row from that file: `/admin/access` recorded **HTTP 500** while other listed routes returned 200. Re-verify that path when the stack is up.

## Automated browser verification requirements

Playwright specs under `web/e2e/` and any UX audit script expect:

1. **PostgreSQL** reachable (compose service `db` / host port **5433**), migrations applied, seed or fixture data as required by `global-setup`.
2. **Application process** running (local `next` or compose `web`, typically host port **3200**).
3. Valid session cookies for the roles the specs sign in as (setup creates them against the DB).

Without app + DB, Playwright must not be reported as passed or failed for this cycle — it was **not re-run**. Integration Vitest is likewise blocked.

Docker Desktop was unavailable during this upgrade cycle; `localhost:5433` did not accept connections when checked for documentation. Start Docker, bring up Postgres, then re-run:

- `npx vitest run` (full suite)
- `npx playwright test` from `web/`
- Optional: re-capture routes into a new `observations.json` if comparing console errors or HTTP statuses

## Console checks to perform when live

With the app authenticated as Owner (and separately as Sales / Finance / ScorTech technical):

1. Open each workspace destination from the rail; confirm no uncaught client exceptions in the browser console for happy-path loads.
2. Confirm Studio routes deny Owner and allow a provisioned `scortech_technical` session.
3. Inbox: claim / reply / takeover flows against fake AI only (no live Groq).
4. Confirm `/admin/access` no longer returns 500 (or file a bug with stack from server logs).
5. RTL / Arabic pass on at least dashboard, inbox, and invoices if language switch is used.

Do not treat missing console noise on a cold screenshot folder as proof the current process is clean — run the live app.
