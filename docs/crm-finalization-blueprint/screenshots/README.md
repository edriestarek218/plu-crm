# Current-state screenshots (2026-12-08)

Captured read-only from the local dev server (`npm run dev`, seeded demo organisation "PLU Development") with Playwright Chromium at 1440×900, signed in as the seeded accounts in `web/src/server/db/seed.ts`. No data was changed; navigation only.

- `capture-report.json` — 73 role/route captures: role, route, HTTP status, final URL, `h1`, file name. All returned 200.
- `<role>-home.png` — landing `/` per role (owner, finance, sales, salesmanager, support, opsmanager, marketing, employee, tech).
- `owner-<route>.png` — every business route as owner (viewport), e.g. `owner-crm-leads.png`, `owner-finance-invoices.png`, `owner-owner-payroll.png`.
- `owner-<route>-full.png` — full-page captures of long pages (`admin-access`, `sales`, `operations`, `finance`, `analytics`, `crm-customers`, `owner-month-end`, `finance-signoff`, `performance`).
- `owner-crm-inbox-conversation.png` — three-pane inbox with a real inbound WhatsApp conversation (Arabic), used in `05_WHATSAPP_AI_EXTRACTION.md`.
- `owner-crm-ticket-detail.png` — ticket TK-00002 auto-created from WhatsApp with rules-based extraction ("Still needed: delivery date, city, budget").
- `owner-finance-invoice-detail.png` — invoice record page.
- `owner-crm-leads-rtl.png` — Arabic/RTL rendering of the leads page (only navigation is localised today).
- `owner-crm-inbox-mobile.png` — 390×844 inbox.
- `tech-studio-*.png` — protected Studio pages as `scortech_technical`.

Earlier captures remain in `docs/screenshots/` and `docs/finalization/screenshots/roles/`. These serve as the "before" set for milestone 1 (`07_IMPLEMENTATION_SEQUENCE.md` §4).
