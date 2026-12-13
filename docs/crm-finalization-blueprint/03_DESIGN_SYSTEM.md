# 03 — Design System and Application Shell

Builds on `docs/PLU_DESIGN_SYSTEM.md` and `docs/PLU_PREMIUM_SAAS_DESIGN_SYSTEM.md` (both remain valid) and on the implementation in `web/src/app/globals.css` and `web/src/components/shell.tsx`. This document specifies the finalised shell and the component set that every page in `02` depends on. It is the content of **implementation milestone 1** (`07_IMPLEMENTATION_SEQUENCE.md` §1).

## 1. Brand identity to preserve

| Element | Current value (source) | Decision |
| --- | --- | --- |
| Rail colour | `--emerald #142c26` (`globals.css`) | PRESERVE |
| Canvas | `--canvas #f7f7f2`, paper `#f4f1e9` | PRESERVE |
| Accent | champagne gold `#c6ac79`, rail active `#ffebbc` / `#344b41` | PRESERVE |
| Display face | Fraunces (headings, metric values) | PRESERVE |
| Text face | IBM Plex Sans; Arabic fallback Tahoma | PRESERVE; add a proper Arabic face (IBM Plex Sans Arabic) — OPTIONAL, licence check |
| Wordmark | "PLU" serif in rail, "Powered by ScorTech" | PRESERVE; product name from `brand_settings.productName` already wired |
| Radii / control height | `--radius 10px`, `--surface-radius 16px`, `--control 38px` | PRESERVE |
| Motion | `--motion 180ms`, `--motion-fast 120ms`, reduced-motion respected | PRESERVE |

Design direction: refined enterprise SaaS. Fewer boxes: one surface per logical region, borders only where two regions touch, colour only for state (status pills, alerts) and the single gold accent.

## 2. Token consolidation (IMPROVE)

Today two token systems coexist: Tailwind `@theme` colours (`--color-leaf`, `--color-line` …) and hand-written vars (`--emerald`, `--sage`, `--quiet` …). Rule for finalisation: **one semantic layer**, aliases kept for backward compatibility during migration.

```
--surface-canvas    #f7f7f2    page background
--surface-raised    #ffffff    cards, tables, drawers
--surface-sunken    #f4f1e9    inset areas (table header, code, file drop)
--surface-brand     #142c26    rail, dark cards
--text-primary      #202421
--text-secondary    #53655d    (= --quiet)
--text-on-brand     #ffffff / #e9d9b8 (wordmark)
--border-subtle     #dce2dc    (= --line)
--border-strong     #a8b4a2    (= --sage)
--accent            #c6ac79
--state-success     #2f6b4f    (new; today success reuses emerald)
--state-warning     #8a5a12    (= --color-amber)
--state-danger      #8d2f2f
--state-info        #3b5b73    (new; for "pending approval" and extraction states)
--focus             #56806d
```

Type scale (unchanged values, named): `display-1` 36/40 Fraunces (page h1), `display-2` 28 Fraunces tabular (metric), `title` 19/600, `body` 14/20, `small` 13, `micro` 12 uppercase tracking .12em (eyebrows, table headers).

Spacing: 4-pt grid; page padding 32px desktop / 16px mobile; section gap 24px; card padding 20px.

## 3. Component inventory

| Component | Exists today | Finalisation |
| --- | --- | --- |
| `Shell` (rail, bar, drawers) | `shell.tsx` | Rebuild per §4 |
| `PageHeader` | ad hoc markup per page (X-08) | NEW shared |
| `Tabs` (page-level) | `finance-nav.tsx`, `sales-nav.tsx`, `operations-nav.tsx` | Replace with `PageHeader.tabs` |
| `MetricCard`, `MetricGrid`, `AttentionList`, `DashSection` | CSS classes `.metric`, `.metric-link`, `.attention-list`, `.dash-section` in `globals.css`, used in `page.tsx` | Promote to components with definition tooltip and drill-down props |
| `DataTable` | `data-table.tsx` | Extend per `04` |
| `ExportMenu`, `ImportWizard` | none (links/buttons) | NEW per `04` §5 |
| `FilterBar` / `FilterPopover` / `FilterChips` | partial inside DataTable | NEW per `04` §3 |
| `Drawer` (record detail / form) | `form-drawer.tsx`, `<dialog class="form-drawer">` | Promote; sizes sm/md/lg; focus trap already from `<dialog>` |
| `RecordLayout` (two-column detail) | ad hoc | NEW (§5.4) |
| `StatusPill` | `.pill[data-status]` | Keep; map vocabularies (A7, C2, C5, payroll chain) to `tone` |
| `Timeline` | ad hoc lists (history sections) | NEW shared |
| `Charts` | `charts.tsx` | Keep; add empty/pending state |
| `Composer` | `inbox/message-composer.tsx` | Keep; add attachment list, template hint |
| `SegmentedControl` | inline buttons (All/Flowers/Events; Table/Board) | NEW shared |
| `SubmitButton`, `IdempotencyField`, `DirtyWatcher`, `LiveRefresh` | exist | PRESERVE |
| `RecordSearch` | `record-search.tsx` | Reuse for global search |
| `EmptyState`, `ErrorState`, `PendingState` | copy inline | NEW; PendingState used for APPROVAL-gated metrics |
| `Avatar` | inline `<b class="avatar">` | Promote |

## 4. Application shell specification

### 4.1 Layout

```
┌──rail 70px (expands to 250px on hover/pin)──┬──────────────────────────────────────────┐
│ PLU wordmark                                │ top bar 56px                             │
│                                             │ [≡] Org / Group / Page    [Search ⌘K] 🔔 [AR/EN] [workspace ▾] (avatar)│
│ ▣ Home                                      ├──────────────────────────────────────────┤
│ ▣ Work            ▸ (group)                 │ PageHeader                               │
│ ▣ Customers                                 │ eyebrow · h1 · scope sentence · actions  │
│ ▣ Sales           ▸                         │ tabs (optional)                          │
│ ▣ Service         ▸                         ├──────────────────────────────────────────┤
│ ▣ Operations      ▸                         │ content (max-width 1440, padding 32)     │
│ ▣ Finance         ▸                         │                                          │
│ ▣ People          ▸                         │                                          │
│ ▣ Owner           ▸                         │                                          │
│ ▣ Reports                                   │                                          │
│ ▣ Settings        ▸                         │                                          │
│ ▣ Studio (tech)                             │                                          │
│ ─────────────                               │                                          │
│ 📌 pin · (avatar) name                      │                                          │
└─────────────────────────────────────────────┴──────────────────────────────────────────┘
```

Behaviour to PRESERVE from `shell.tsx`/`globals.css`: rail expands on hover, `:has(:focus-visible)` and pin (`plu_sidebar` cookie via `setSidebarAction`); active group highlight with gold inset bar (mirrored in RTL); mobile `<dialog class="drawer app-rail">`; skip link; `aria-current="page"`.

### 4.2 Declarative navigation (IMPROVE, replaces `layout.tsx` branches)

```ts
// server/navigation.ts (new)
type NavItem = { href: string; label: MsgKey; grants: Array<[resource, action]>; anyOf?: boolean };
type NavGroup = { key: "home"|"work"|"customers"|"sales"|"service"|"operations"|"marketing"|"partners"|"finance"|"people"|"owner"|"reports"|"settings"|"studio"; icon: IconName; label: MsgKey; items: NavItem[] };
export const NAV_GROUPS: NavGroup[] = [...];
export function visibleNavigation(session: Session): NavGroup[]  // filters items by hasGrant, drops empty groups
```

Grant mapping is exactly the current one from `layout.tsx` (no permission change): e.g. Inbox ← `crm.conversations:read`; Finance ← `finance.invoices:read`; Payroll ← `owner.payroll:read`; Studio ← `studio:read`. New groups Marketing/Partners appear only once their modules (07 topics 13/14) exist and introduce grants `marketing.attribution`, `partners.orders` (schema change listed there).

Breadcrumb = Organisation › Group › Page › (record title). `visibleNavigation` is also the source for breadcrumb and global search.

### 4.3 Workspace switching for multi-role employees (NEW)

- Session already carries `roles[]` (e.g. Aya: `sales_manager` + `sales`; Amr: `finance` + optional `manager`).
- Top-bar control "Workspace ▾" lists the *groups* the session can see, plus "All". Choosing one filters the rail to that group set and sets the landing page to that group's home. Stored in cookie `plu_workspace` (like `plu_sidebar`), never in permissions.
- Switching never changes grants or scope; it is a view filter only. A page reached by URL outside the selected workspace still renders (permission decides, not the switcher).

### 4.4 Page header (NEW)

```
<PageHeader eyebrow="Sales" title="Leads" count={128} scope="One lead is one record…"
  primary={<Link href="/crm/leads/new">Create lead</Link>}
  secondary={[<ExportMenu …/>, <ImportButton …/>]}
  tabs={[{href:"/crm/leads",label:"Table"},{href:"/crm/pipeline",label:"Board"}]} />
```
Rules: one primary action max; secondary actions as icon+label buttons; tabs are `<nav aria-label="Sections">` links with `aria-current`.

### 4.5 Global search (IMPROVE X-06)

- Trigger: top-bar button and `Ctrl/⌘+K`.
- Scope: navigation items (existing) + records: customers (`listCustomers q`), leads (`listLeads q`), tickets (`listTickets q`), conversations (`listInbox q`), invoices (`invoices.ts` search). Each provider runs under the session's scope; results grouped by entity with "Open" and quick actions.
- Backend: one server action `globalSearchAction(q)` fanning out to the existing list functions with `page=1, limit=5`; no new table.

### 4.6 Notification centre (IMPROVE X-07)

- Bell shows unread count (`notifications where readAt is null`), popover lists latest 10 with mark-read (`markNotificationReadAction`) and "View all" → `/crm/notifications`.
- Live update via existing `/api/events` SSE + `LiveRefresh`.

### 4.7 Profile menu

Existing dialog (name, role label, change password, sign out) becomes a popover with: name, roles (chips), organisation, language toggle (moves here from bar on narrow screens), "Pin navigation", Change password, Sign out. Backed by existing `logoutAction`, `setDirectionAction`, `setSidebarAction`.

### 4.8 Responsive behaviour

| Breakpoint | Rail | Bar | Tables | Three-pane inbox |
| --- | --- | --- | --- | --- |
| ≥ 1280 | hover-expand / pinned | full | all columns, pinning | 3 panes |
| 768–1279 | collapsed icons; pin disabled | search icon only | horizontal scroll, pinned first column | 2 panes, details as overlay (exists) |
| < 768 | drawer (`mobile-trigger`) | title + menu | card list fallback (`DataTable` `mobile="cards"`) | 1 pane per step with back |

### 4.9 Arabic / RTL

- Existing: `plu_dir` cookie, `dir=rtl` on `<html>`, mirrored rail accents, Arabic nav labels map in `shell.tsx`.
- Finalisation: message catalogue `messages/{en,ar}.json` keyed by `MsgKey`; `t()` helper available to server components (reads cookie) and client components (context). All `PageHeader`, table headers, status pills, empty states and form labels go through `t()`. Numbers stay Latin digits with `tabular-nums`; dates via `Intl.DateTimeFormat(locale, {timeZone: org.timezone})`.
- Acceptance: `/crm/leads`, `/crm/inbox`, `/owner/payroll`, `/finance/invoices` render fully in Arabic with mirrored layout (today only nav mirrors — see `screenshots/owner-crm-leads-rtl.png`).

## 5. Layout patterns

### 5.1 List page
PageHeader → (optional MetricStrip, ≤ 4 compact metrics) → DataTable (toolbar: search · Filters · Columns · Views · Export · bulk bar) → pagination. No separate filter form (X-01).

### 5.2 Dashboard page
PageHeader with period controls → DashSections per `PLU_PREMIUM_SAAS_DESIGN_SYSTEM.md` (actions first, money last).

### 5.3 Three-pane page
Only the inbox. Panes are `min-width` constrained; the centre pane is the only one that scrolls the message log; details pane tabs (05 §5).

### 5.4 Record page
```
PageHeader (eyebrow = entity + id, h1 = title, status pill, primary action, row menu ⋮)
┌ main 2/3 ─────────────────────────┐ ┌ aside 1/3 ───────────────────┐
│ Summary fields (dl grid 2 cols)   │ │ Status & assignment form     │
│ Tabs: Activity · Related · Notes  │ │ Related records (links)      │
│ · Documents · History             │ │ Quick actions                │
└───────────────────────────────────┘ └──────────────────────────────┘
```
Applies to lead, customer, ticket, invoice, KPI set, employee scorecard.

### 5.5 Wizard (import)
Stepper header (Upload → Map → Validate → Preview → Confirm), one step visible, Back/Next, summary rail on the right. `04` §5.2.

### 5.6 Forms
Labels above inputs, 38px controls, required marker, inline `role="alert"` errors from server action redirect params (current pattern), `SubmitButton` pending label, `DirtyWatcher` guard, `IdempotencyField` on create forms (PRESERVE).

## 6. State and feedback

| State | Pattern |
| --- | --- |
| Loading | route-level `loading.tsx` (exists); table skeleton rows; `plu-pulse` on metrics |
| Empty | one sentence + one action ("No leads match these filters." + Clear filters) |
| Error | `error.tsx` boundary (exists) + inline alerts |
| Pending approval | `PendingState` with the Q-nn / D-nn reference ("Pending owner decision Q-16: payroll-cycle driver"). Never a number. |
| Permission-hidden | section absent (not greyed) — rule from premium design doc |
| Success | toast region `aria-live="polite"` (new, single instance in shell) |

## 7. Accessibility baseline

Keep: 3px focus ring, skip link, `aria-current`, `<dialog>` semantics, labelled filter inputs. Add: table keyboard model (04 §6), `aria-sort` on headers, visible labels or tooltips for icon-only buttons, Escape closes popovers, reduced-motion already honoured.

## 8. Change list for milestone 1 (shell + design system)

| # | Change | Tag | Files (expected) |
| --- | --- | --- | --- |
| 1 | `server/navigation.ts` with `NAV_GROUPS`, `visibleNavigation`, breadcrumb helper | IMPROVE | new; `app/(app)/layout.tsx` consumes it |
| 2 | `Shell` rebuilt: groups, breadcrumb, workspace switcher, notification popover, profile popover, toast region | IMPROVE | `components/shell/*` |
| 3 | `PageHeader`, `SegmentedControl`, `Drawer`, `RecordLayout`, `Timeline`, `MetricCard`, `EmptyState`, `PendingState`, `StatusPill` | NEW | `components/ui/*` |
| 4 | Token layer + aliases in `globals.css`; remove per-page Tailwind one-offs gradually | IMPROVE | `globals.css` |
| 5 | Message catalogue + `t()`; migrate shell + headers first | IMPROVE | `i18n/*` |
| 6 | Global search action | IMPROVE | `app/search-actions.ts` |
| 7 | Inbox preview bug X-03 | IMPROVE | `server/crm/inbox.ts` |
| 8 | Remove AI handling modes from UI, reject at backend (X-04) | IMPROVE | `components/inbox/format.ts`, `server/crm/inbox.ts setHandlingMode` |

No database change is required for milestone 1 (workspace choice and pin are cookies; `brand_settings` already exists).
