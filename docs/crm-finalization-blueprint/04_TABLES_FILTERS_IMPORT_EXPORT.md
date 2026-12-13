# 04 — Reusable Data Tables, Filters, Import and Export

Specifies the single table system every list page adopts, and the unified Export / Import actions. Baseline: `web/src/components/data-table.tsx` (TanStack Table v8, 18 KB), `server/table-views.ts` (`saved_views`), `server/crm/views.ts` (filter memory), `server/exchange/*` (import/export engine), eight bespoke export routes, `finance/invoices/invoice-grid.tsx`, `owner/payroll/payroll-board.tsx`.

## 1. What exists and what to keep

| Capability | Today | Decision |
| --- | --- | --- |
| Sorting (multi-type) | `sortingFn basic/alphanumeric`, `sortUndefined last` | PRESERVE |
| Global search | `<input type="search">` client-side over loaded rows | IMPROVE → server-side when the page is paginated server-side |
| Column filters | text `contains` / select `equals`, rendered as a second header row | IMPROVE → header filter icon + popover (§3) |
| Column visibility / order / pinning / sizing | present (`Columns3` popover, `Pin`, resize handle, `columnOrder`) | PRESERVE; add drag-to-reorder (OPTIONAL) |
| Saved views | personal, layout only (`saved_views.datasetKey = table:<viewKey>`) | IMPROVE → store filters + sorting + columns in one view; keep personal; add "shared with role" (OPTIONAL, needs `saved_views.sharedRole` column) |
| CSV export | client-side from filtered rows (`exportCsv`) | REPLACE by `ExportMenu` calling server export (keeps permissions) |
| Row drawer | `<dialog class="form-drawer">` with `dl` of cells + "Open full record" | PRESERVE; extend with tabs |
| Pagination | client-side (`getPaginationRowModel`), 25/page | IMPROVE → server pagination adapter for large tables (invoices 442+, leads) |
| Selection / bulk | none | NEW |
| Inline edit | none (payroll has Edit drawer) | NEW, opt-in per column |
| Keyboard | native focus only | NEW model (§6) |
| Mobile | horizontal scroll | NEW card fallback |

Server-side filtering already exists per entity (`listLeads`, `listCustomers`, `listTickets`, `listInbox`, `listInvoices`, `listExceptions`, `listTargets`…). The table must send its filter state to those functions — **every filter is connected to real authorised filtering**, never to a client-side approximation when the dataset is paginated.

## 2. Architecture

```
<DataTable
  viewKey="crm.leads"                       // saved views key (exists)
  columns={LEAD_COLUMNS}                    // ColumnSpec[] (type, filter type, renderer, permission)
  source={{ mode: "server", action: queryLeadsAction }}   // or { mode: "client", rows }
  initialState={fromSearchParams(params)}   // URL is the source of truth for filters/sort/page
  selection="multi" | "single" | "none"
  rowActions={(row) => [...]}               // contextual menu items (grant-filtered by caller)
  bulkActions={[...]}
  export={{ datasetKey: "lead", action: exportAction }}
  detail={{ render: (row) => <LeadDrawer id={row.id}/> }}
  editing={{ columns: ["nextFollowUp","priority"], action: inlineUpdateAction }}
/>
```

- **URL state**: `?q=&f.status=open&f.department=Flowers&sort=-createdAt&page=2&cols=…&view=<id>`. Server components read it, call the list function, render first page server-side (fast first paint, deep-linkable, works without JS as today's forms do).
- **Query adapter**: `TableQuery = { q, filters: Record<key, FilterValue>, sort: {id, desc}[], page, pageSize }` → each list function gains an overload accepting `TableQuery` (mapping to its existing parameters). No new SQL layer.
- **ColumnSpec** adds: `type: text|number|money|percent|date|datetime|status|enum|boolean|person|link|tags`, `filter: text|enum|multi-enum|number-range|date-range|boolean|person`, `enumSource` (static list or `choices` loader), `permission?: [resource, action]` (column omitted when the session lacks it — e.g. GP columns need `finance.gross_profit:read`), `editable?`, `render?`.

## 3. Filtering UX

### 3.1 Toolbar
```
[🔍 Search…           ] [⚲ Filters (2)] [☰ Columns] [★ Views ▾] [⬇ Export ▾] [⬆ Import]      128 records
[status: Open ×] [department: Flowers ×] [Clear all]
```
- One search box (X-01). Placeholder names the searchable fields ("Search lead id, title, customer").
- **Filters** button opens an advanced popover listing all filterable columns (type-specific controls), with "Apply" and "Reset"; badge shows active count.
- **Chips** row shows active filters; each removable; "Clear all" resets to the view's defaults.

### 3.2 Column header
```
Lead ID  ⇅ ⚲ ⋮
```
- `⇅` sort toggle (icons `ArrowUpDown`/`ArrowUp`/`ArrowDown`, `aria-sort`), `⚲` filter icon (filled when active) opening the type-specific popover anchored to the header, `⋮` column menu (Pin left/right, Hide, Autosize, Reset width, Group by — OPTIONAL).
- Every icon has `title` + `aria-label` (existing pattern in `data-table.tsx`).

### 3.3 Type-specific popovers
| Type | Control |
| --- | --- |
| text | contains / equals / starts with + input |
| enum / status | checkbox list with search; faceted counts from `getFacetedUniqueValues` (client) or `facets` returned by the server |
| multi-enum (tags) | same, any/all toggle |
| number / money / percent | min–max inputs; presets (= 0, > 0, negative) |
| date / datetime | presets (Today, This cycle 26→25 when C10 approved, This month, Last 30 days, Custom range) + two date inputs; respects organisation timezone |
| boolean | Yes / No / Any |
| person | employee picker (`targetEmployees` / department scoped) + "Me" + "Unassigned" |

### 3.4 Saved views
- View = name + `{ filters, sort, columns (visibility/order/pinning/sizing), pageSize }`. Stored in `saved_views` (existing table; `filters` JSON already free-form). Replaces the two parallel mechanisms (`crm/views.ts` and `table-views.ts`).
- Default views shipped per page (code, not DB): Leads → "My open", "Overdue follow-up", "Won this cycle"; Tickets → "Needs info", "Unassigned"; Invoices → "Exceptions", "Pending costs"; Inbox → existing INBOX_VIEWS.

## 4. Rows, selection, actions, editing

- **Selection**: checkbox column (header = page/all-filtered toggle with count), `aria-selected`, shift-click range.
- **Bulk bar** appears above the table when ≥ 1 selected: entity-specific actions, each mapped to a server action that re-checks grants per row (e.g. Assign leads → `crm.leads:assign`; Mark tasks complete → `crm.tasks:write`; Resolve exceptions → `finance.exceptions:resolve`). Partial failures are reported per row.
- **Row menu ⋮**: Open, Open in drawer, entity actions (Record follow-up, Move stage, Assign, Archive…), Copy id/link. Rendered items are grant-filtered server-side when the page builds `rowActions`.
- **Inline editing** (opt-in): enum/date/person/number cells; Enter saves via server action with `recordVersion`; conflict shows "Changed by someone else — reload". Initial candidates: lead `nextFollowUp`, `priority`, `assignedEmployeeId`; ticket `status`, `priority`, `assignedEmployeeId`; invoice manual cost fields (already editable on detail; inline is OPTIONAL).
- **Detail drawer**: lazy loads the record (`getLead`, `getTicket`…) and shows the record page's summary + tabs; "Open full record".

## 5. Unified Export and Import

### 5.1 Export menu (one per page, replaces X-02)
```
⬇ Export ▾
  Format      ● Excel (.xlsx)   ○ CSV
  Rows        ○ Selected (12)   ● Filtered (128)   ○ All I can see (1,204)
  Columns     ● Visible         ○ All permitted
  Headers     ● PLU labels      ○ Profile: <exchange profile> ▾
  [Download]
```
- Backend: one route `POST /exchange/export/file` (today GET with format/department/from/to/profileId) accepting `{ datasetKey, format, scope: {ids | query}, columns, profileId }`. It calls the same list function used by the table with the same `TableQuery` → identical rows; applies `columnSpec.permission`; writes via existing `exchange/service.ts` writers (CSV percent-as-points, XLSX fraction + format, identifier-as-text, formula-prefix escape — PRESERVE these rules).
- The eight bespoke `*/export/route.ts` handlers become thin wrappers over this service (or redirect) so old links keep working.
- Audit: an `exchange_events` row per export (dataset, scope, row count, user) — table exists.

### 5.2 Import wizard (one entry per page with `import:commit`)
```
Step 1 Upload      file (.xlsx/.csv) · dataset preselected from page · target sheet picker for workbooks
Step 2 Map         source header → PLU field; auto-match from exchange profile; save as profile (versioned)
Step 3 Validate    row-level results (accepted / rejected / warnings), reasons, download rejected rows
Step 4 Preview     changes table (new / updated / unchanged / cleared) using today's rules: blank keeps, "(clear)" removes, zero is a number
Step 5 Confirm     summary; [Confirm import] (writes) / [Cancel] (discards staged job)
```
- Backend unchanged: `stageImportAction` → `exchangeJobDetail` → `confirmImportAction` / `cancelImportAction`; 24 h expiry; `import_quarantine_rows` for rejected rows; profiles stay vendor-independent (`exchange_profiles` keyed by source label, not by Ossos/WooCommerce).
- Finance invoice workbook upload (`importAction`/`commitImportAction` in `invoices` page) is folded into the same wizard with dataset `sales_invoice` and sheet selection; result must be byte-for-byte the same stored rows (integration test `phase07`).
- Historical imports remain visible in `/exchange/history` (`exchange_jobs`, `import_batches`) — PRESERVE.

### 5.3 Templates
"Empty template" links (`/exchange/template?dataset=lead`) move into the Import button menu ("Download template").

## 6. Keyboard and accessibility model

- `role="grid"` only when inline editing is on; otherwise `<table>` semantics with `aria-sort`, `scope="col"`.
- Arrow keys move between cells (grid mode), Enter opens drawer / starts edit, Space toggles selection, `Shift+Space` selects row, `Ctrl+A` selects page, Escape cancels edit/closes popover, `/` focuses search.
- Visible focus ring on cells; sticky header and pinned columns keep `aria-colindex` accurate.
- Loading: skeleton rows with `aria-busy`; empty: single sentence + action; error: inline alert with retry.

## 7. Adoption plan (per page → `07` topic 3 and module topics)

| Page | Today | Target |
| --- | --- | --- |
| `/crm/leads`, `/crm/customers`, `/performance`, `/owner/month-end` | DataTable + server form | DataTable (server mode), remove form |
| `/finance/invoices` | `invoice-grid.tsx` | DataTable with column groups + Studio-driven `ColumnSpec` from `page_configs` (keeps Column manager authority) |
| `/owner/payroll` | `payroll-board.tsx` | DataTable + Edit drawer; month chips become a date-range preset strip |
| tickets, contacts, tasks, follow-ups, orders, evidence, handover, targets, incidents, date changes, exceptions, reconciliation, missing invoices, chocolate, access members, history, profiles, jobs | plain `<table>` | DataTable (server mode where paginated) |
| inbox directory | custom list | stays a list (not a table) but reuses FilterPopover/Chips |

## 8. Tests

- Unit: `TableQuery` ↔ URL serialisation; column permission filtering; export column selection; CSV/XLSX writers (existing tests in `exchange`).
- Component: filter popovers per type; chips removal; keyboard model; saved view round trip.
- Integration (DB): for each adopted page, `list*(TableQuery)` returns same rows as today's parameters; export file row count = filtered count; a session without `finance.gross_profit:read` never receives GP columns in UI *or* file.
- E2E (Playwright, existing setup in `web/`): leads filter → export → open file; invoice import wizard round trip equals legacy upload.
