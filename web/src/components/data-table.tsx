"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  type Column,
  type ColumnDef,
  type ColumnFiltersState,
  type ColumnOrderState,
  type ColumnPinningState,
  type ColumnSizingState,
  type FilterFn,
  type RowSelectionState,
  type SortingState,
  type VisibilityState,
  flexRender,
  getCoreRowModel,
  getFacetedUniqueValues,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpDown, Bookmark, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Columns3,
  Download, Eye, EyeOff, ListFilter, MoreHorizontal, MoreVertical, Pin, PinOff, RotateCcw, Search, SlidersHorizontal, Trash2, Upload, X,
} from "lucide-react";
import { deleteTableViewAction, saveTableViewAction } from "@/app/table-actions";
import { IconButton } from "@/components/ui/icon-button";
import { Popover } from "@/components/ui/popover";
import { MAX_SELECTED_EXPORT, PAGE_SIZES, rangeValue, selectValues, tableQueryParams, type TableQuery } from "@/lib/table-query";
import type { TableViewState } from "@/server/table-views";

export type TableCell = string | number | null;
export type FilterKind = "text" | "select" | "number" | "date";
export type TableColumn = {
  key: string;
  label: string;
  kind?: "text" | "number" | "money" | "percent" | "date" | "status";
  filter?: FilterKind;
  /** Choices for select filters. Client tables fall back to the values present in the data. */
  options?: { value: string; label: string }[];
  sortable?: boolean;
  hidden?: boolean;
  /** Offered in the filter panel only; never rendered as a column. */
  filterOnly?: boolean;
  width?: number;
};
export type RowAction = { label: string; href: string };
export type TableRow = { id: string; href?: string; cells: Record<string, TableCell>; actions?: RowAction[] };
export type SavedTableView = { id: string; name: string; state: TableViewState; readonly?: boolean };
export type ExportScope = "filtered" | "selected" | "all";
export type TableExport =
  /** Backend route: honours format, scope, ids and columns, and keeps its legacy no-parameter form. */
  | { mode: "server"; href: string; formats: ("xlsx" | "csv")[]; filename?: string }
  /** CSV built in the browser from the complete dataset the page loaded. */
  | { mode: "client"; filename: string };
/** Shared import entry. Without `href` (no import permission) only the template is offered. */
export type TableImport = { href?: string; templateHref?: string; label?: string };
export type BulkAction = { key: string; label: string; /** `{ids}` is replaced with the selected ids. */ href: string; max?: number };

const money = new Intl.NumberFormat("en-AE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const number = new Intl.NumberFormat("en-AE", { maximumFractionDigits: 2 });

function display(value: TableCell, kind: TableColumn["kind"]) {
  if (value === null || value === "") return "—";
  if (typeof value === "number") {
    if (kind === "money") return money.format(value);
    if (kind === "percent") return `${number.format(value)}%`;
    return number.format(value);
  }
  return value;
}

const typedFilter = (kind: FilterKind | undefined): FilterFn<TableRow> => (row, id, filter) => {
  const raw = String(filter ?? "");
  if (!raw) return true;
  const value = row.getValue(id);
  if (kind === "select") return selectValues(raw).includes(String(value ?? ""));
  if (kind === "number") {
    const { min, max } = rangeValue(raw);
    if (value === null || value === undefined || value === "") return false;
    const n = Number(value);
    return (min === "" || n >= Number(min)) && (max === "" || n <= Number(max));
  }
  if (kind === "date") {
    const { min, max } = rangeValue(raw);
    const day = String(value ?? "").slice(0, 10);
    if (!day) return false;
    return (min === "" || day >= min) && (max === "" || day <= max);
  }
  return String(value ?? "").toLowerCase().includes(raw.trim().toLowerCase());
};

const globalContains: FilterFn<TableRow> = (row, id, filter) => {
  const needle = String(filter ?? "").trim().toLowerCase();
  return !needle || String(row.getValue(id) ?? "").toLowerCase().includes(needle);
};

function filterSummary(column: TableColumn, raw: string) {
  if (column.filter === "select") {
    const labels = selectValues(raw).map((value) => column.options?.find((option) => option.value === value)?.label ?? value);
    return labels.length > 2 ? `${labels.slice(0, 2).join(", ")} +${labels.length - 2}` : labels.join(", ");
  }
  if (column.filter === "number" || column.filter === "date") {
    const { min, max } = rangeValue(raw);
    if (min && max) return `${min} – ${max}`;
    return min ? `≥ ${min}` : `≤ ${max}`;
  }
  return `“${raw}”`;
}

export function DataTable({
  viewKey,
  columns: allColumns,
  rows,
  views: initialViews = [],
  pageSize = 25,
  emptyMessage = "No records yet.",
  drawerTitle = "Record details",
  server,
  selectable = false,
  exportConfig,
  importConfig,
  bulkActions = [],
  actions,
  notice,
}: {
  viewKey: string;
  columns: TableColumn[];
  rows: TableRow[];
  views?: SavedTableView[];
  pageSize?: number;
  emptyMessage?: string;
  drawerTitle?: string;
  /** Server mode: rows are one page; search, filters, sort and paging run in the database via the URL. */
  server?: { query: TableQuery; total: number };
  selectable?: boolean;
  exportConfig?: TableExport;
  importConfig?: TableImport;
  bulkActions?: BulkAction[];
  actions?: React.ReactNode;
  notice?: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const columns = useMemo(() => allColumns.filter((c) => !c.filterOnly), [allColumns]);
  // Filter-only fields need a backend; client tables can filter only rendered columns.
  const filterable = useMemo(() => (server ? allColumns : columns).filter((c) => c.filter), [server, allColumns, columns]);
  const byKey = useMemo(() => new Map(allColumns.map((c) => [c.key, c])), [allColumns]);
  const data = rows;
  const typing = useRef(false);

  const defaults = useMemo<Required<TableViewState>>(() => ({
    sorting: [],
    columnFilters: [],
    globalFilter: "",
    columnVisibility: Object.fromEntries(columns.filter((c) => c.hidden).map((c) => [c.key, false])),
    columnOrder: columns.map((c) => c.key),
    columnPinning: { left: [], right: [] },
    columnSizing: {},
    pageSize,
  }), [columns, pageSize]);

  const query = server?.query;
  const [clientSorting, setClientSorting] = useState<SortingState>(defaults.sorting);
  const [clientFilters, setClientFilters] = useState<ColumnFiltersState>(defaults.columnFilters);
  const [clientGlobal, setClientGlobal] = useState(defaults.globalFilter);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(defaults.columnVisibility);
  const [columnOrder, setColumnOrder] = useState<ColumnOrderState>(defaults.columnOrder);
  const [columnPinning, setColumnPinning] = useState<ColumnPinningState>(defaults.columnPinning);
  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>(defaults.columnSizing);
  const [clientPagination, setClientPagination] = useState({ pageIndex: 0, pageSize });
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [views, setViews] = useState(initialViews);
  const [activeView, setActiveView] = useState("");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const [navigating, startNavigation] = useTransition();
  const [selected, setSelected] = useState<TableRow | null>(null);
  const [searchText, setSearchText] = useState(query?.q ?? "");
  const drawer = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLTableSectionElement>(null);

  const sorting: SortingState = query ? (query.sort ? [query.sort] : []) : clientSorting;
  const columnFilters: ColumnFiltersState = query ? Object.entries(query.filters).map(([id, value]) => ({ id, value })) : clientFilters;
  const globalFilter = query ? query.q : clientGlobal;
  const pagination = query ? { pageIndex: query.page - 1, pageSize: query.pageSize } : clientPagination;

  function navigate(next: Partial<TableQuery>) {
    if (!query) return;
    const merged: TableQuery = { ...query, page: 1, ...next };
    const params = tableQueryParams(merged);
    startNavigation(() => router.replace(params.size ? `${pathname}?${params}` : pathname, { scroll: false }));
  }

  useEffect(() => {
    if (!query || !typing.current) return;
    const value = searchText.trim();
    if (value === query.q) return;
    const timer = setTimeout(() => { typing.current = false; navigate({ q: value }); }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText]);

  function setFilter(id: string, value: string | undefined) {
    if (query) {
      const filters = { ...query.filters };
      if (value) filters[id] = value;
      else delete filters[id];
      navigate({ filters });
      return;
    }
    setClientFilters((prev) => [...prev.filter((f) => f.id !== id), ...(value ? [{ id, value }] : [])]);
    setClientPagination((p) => ({ ...p, pageIndex: 0 }));
  }

  function setSort(id: string, desc: boolean | null) {
    if (query) return navigate({ sort: desc === null ? null : { id, desc } });
    setClientSorting(desc === null ? [] : [{ id, desc }]);
  }

  function clearFilters() {
    setSearchText("");
    if (query) return navigate({ q: "", filters: {} });
    setClientFilters([]);
    setClientGlobal("");
  }

  const columnDefs = useMemo<ColumnDef<TableRow>[]>(() => [
    ...(selectable ? [{
      id: "__select",
      size: 40,
      minSize: 40,
      enableResizing: false,
      enableSorting: false,
      enableHiding: false,
      header: ({ table }) => (
        <input
          type="checkbox"
          aria-label="Select all rows on this page"
          checked={table.getIsAllPageRowsSelected()}
          ref={(el) => { if (el) el.indeterminate = table.getIsSomePageRowsSelected() && !table.getIsAllPageRowsSelected(); }}
          onChange={table.getToggleAllPageRowsSelectedHandler()}
        />
      ),
      cell: ({ row }) => (
        <input type="checkbox" aria-label={`Select row ${row.index + 1}`} checked={row.getIsSelected()} onChange={row.getToggleSelectedHandler()} onClick={(e) => e.stopPropagation()} />
      ),
    } satisfies ColumnDef<TableRow>] : []),
    ...columns.map((c): ColumnDef<TableRow> => ({
      id: c.key,
      header: c.label,
      accessorFn: (row) => row.cells[c.key] ?? undefined,
      sortUndefined: "last",
      enableSorting: c.sortable !== false,
      sortingFn: c.kind && ["number", "money", "percent"].includes(c.kind) ? "basic" : "alphanumeric",
      filterFn: typedFilter(c.filter),
      enableColumnFilter: Boolean(c.filter),
      // Room for the label plus the sort, filter and options icons.
      size: Math.max(c.width ?? 160, Math.ceil(c.label.length * 7.5) + 108),
      minSize: 70,
      cell: (info) => {
        const value = info.getValue() as TableCell | undefined;
        const option = value === null || value === undefined ? undefined : c.options?.find((o) => o.value === String(value));
        if (c.kind === "status" && value) return <span className="pill" data-status={String(value).toLowerCase()}>{option?.label ?? value}</span>;
        return option ? option.label : display(value ?? null, c.kind);
      },
    })),
    {
      id: "__actions",
      size: 48,
      minSize: 48,
      enableResizing: false,
      enableSorting: false,
      enableHiding: false,
      header: () => <span className="sr-only">Row actions</span>,
      cell: ({ row }) => <RowMenu row={row.original} onQuickView={() => open(row.original)} />,
    },
  ], [columns, selectable]);

  const table = useReactTable({
    data,
    columns: columnDefs,
    getRowId: (row) => row.id,
    state: {
      sorting, columnFilters, globalFilter, columnVisibility, columnOrder: ["__select", ...columnOrder, "__actions"], columnSizing, pagination, rowSelection,
      // The selection checkbox stays first even when data columns are pinned.
      columnPinning: { left: selectable ? ["__select", ...(columnPinning.left ?? []).filter((id) => id !== "__select")] : columnPinning.left, right: columnPinning.right },
    },
    manualSorting: Boolean(query),
    manualFiltering: Boolean(query),
    manualPagination: Boolean(query),
    rowCount: server?.total,
    enableRowSelection: selectable,
    onRowSelectionChange: setRowSelection,
    onSortingChange: (updater) => {
      const next = typeof updater === "function" ? updater(sorting) : updater;
      if (query) navigate({ sort: next[0] ? { id: next[0].id, desc: next[0].desc } : null });
      else setClientSorting(next);
    },
    onGlobalFilterChange: (value) => { setClientGlobal(String(value ?? "")); setClientPagination((p) => ({ ...p, pageIndex: 0 })); },
    onColumnVisibilityChange: setColumnVisibility,
    onColumnOrderChange: (updater) => setColumnOrder((prev) => (typeof updater === "function" ? updater(prev) : updater).filter((id) => !id.startsWith("__"))),
    onColumnPinningChange: setColumnPinning,
    onColumnSizingChange: setColumnSizing,
    onPaginationChange: (updater) => {
      const next = typeof updater === "function" ? updater(pagination) : updater;
      if (query) navigate({ page: next.pageIndex + 1, pageSize: next.pageSize });
      else setClientPagination(next);
    },
    globalFilterFn: globalContains,
    columnResizeMode: "onChange",
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
  });

  function snapshot(): TableViewState {
    return {
      sorting,
      columnFilters: columnFilters.map((f) => ({ id: f.id, value: String(f.value ?? "") })),
      globalFilter,
      columnVisibility,
      columnOrder,
      columnPinning,
      columnSizing,
      pageSize: pagination.pageSize,
    };
  }

  function apply(state: TableViewState) {
    const known = (ids: string[] = []) => ids.filter((id) => byKey.has(id));
    const sort = (state.sorting ?? []).filter((s) => byKey.has(s.id) && byKey.get(s.id)?.sortable !== false);
    const filters = (state.columnFilters ?? []).filter((f) => byKey.get(f.id)?.filter && f.value);
    setColumnVisibility({ ...defaults.columnVisibility, ...(state.columnVisibility ?? {}) });
    const order = known(state.columnOrder).filter((id) => !byKey.get(id)?.filterOnly);
    setColumnOrder([...order, ...defaults.columnOrder.filter((id) => !order.includes(id))]);
    setColumnPinning({ left: known(state.columnPinning?.left), right: known(state.columnPinning?.right) });
    setColumnSizing(state.columnSizing ?? {});
    setSearchText(state.globalFilter ?? "");
    if (query) {
      const size = (PAGE_SIZES as readonly number[]).includes(state.pageSize ?? 0) ? state.pageSize! : query.pageSize;
      navigate({ q: state.globalFilter ?? "", filters: Object.fromEntries(filters.map((f) => [f.id, String(f.value)])), sort: sort[0] ?? null, pageSize: size });
      return;
    }
    setClientSorting(sort);
    setClientFilters(filters);
    setClientGlobal(state.globalFilter ?? "");
    setClientPagination({ pageIndex: 0, pageSize: state.pageSize ?? pageSize });
  }

  function chooseView(id: string) {
    setActiveView(id);
    setMessage("");
    const view = views.find((v) => v.id === id);
    apply(view ? view.state : defaults);
  }

  function saveView(name: string) {
    startTransition(async () => {
      const result = await saveTableViewAction(viewKey, name, JSON.stringify(snapshot()));
      if (!result.ok) { setMessage(result.error); return; }
      setViews([...initialViews.filter((v) => v.readonly), ...result.views]);
      setActiveView(result.views.find((v) => v.name === name)?.id ?? "");
      setMessage(`Saved view “${name}”.`);
    });
  }

  function deleteView(id: string) {
    const current = views.find((v) => v.id === id);
    if (!current || current.readonly || !window.confirm(`Delete the saved view “${current.name}”?`)) return;
    startTransition(async () => {
      const result = await deleteTableViewAction(viewKey, current.id);
      if (!result.ok) { setMessage(result.error); return; }
      setViews([...initialViews.filter((v) => v.readonly), ...result.views]);
      if (activeView === id) { setActiveView(""); apply(defaults); }
      setMessage(`Deleted view “${current.name}”.`);
    });
  }

  function move(id: string, by: -1 | 1) {
    const order = [...columnOrder];
    const from = order.indexOf(id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= order.length) return;
    [order[from], order[to]] = [order[to], order[from]];
    setColumnOrder(order);
  }

  function open(row: TableRow) {
    setSelected(row);
    drawer.current?.showModal();
  }

  function onRowKey(event: React.KeyboardEvent<HTMLTableRowElement>, row: TableRow, toggle: () => void) {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter") { event.preventDefault(); open(row); }
    if (event.key === " " && selectable) { event.preventDefault(); toggle(); }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const sibling = (event.key === "ArrowDown" ? event.currentTarget.nextElementSibling : event.currentTarget.previousElementSibling) as HTMLElement | null;
      sibling?.focus();
    }
  }

  const selectedIds = Object.keys(rowSelection).filter((id) => rowSelection[id]);
  const filteredCount = query ? server!.total : table.getFilteredRowModel().rows.length;
  const totalCount = query ? server!.total : rows.length;
  const pageCount = Math.max(table.getPageCount(), 1);
  const activeFilters = columnFilters.filter((f) => byKey.get(f.id));
  // Display order: pinned-start, centre, pinned-end — exports follow what is on screen.
  const visibleColumns = [...table.getLeftVisibleLeafColumns(), ...table.getCenterVisibleLeafColumns(), ...table.getRightVisibleLeafColumns()].filter((c) => !c.id.startsWith("__"));
  const first = filteredCount ? pagination.pageIndex * pagination.pageSize + 1 : 0;
  const last = Math.min(filteredCount, (pagination.pageIndex + 1) * pagination.pageSize);

  function clientCsv(scope: ExportScope, columnScope: "visible" | "all") {
    const cols = columnScope === "visible" ? visibleColumns.map((c) => byKey.get(c.id)!) : columns;
    const source = scope === "all" ? table.getCoreRowModel().rows : table.getFilteredRowModel().rows;
    const picked = scope === "selected" ? source.filter((r) => rowSelection[r.id]) : source;
    const escape = (value: unknown) => {
      const text = String(value ?? "");
      return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
    };
    const lines = [cols.map((c) => escape(c.label)).join(",")];
    for (const row of picked) lines.push(cols.map((c) => escape(row.original.cells[c.key])).join(","));
    const url = URL.createObjectURL(new Blob([`\uFEFF${lines.join("\n")}`], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${exportConfig?.mode === "client" ? exportConfig.filename : viewKey}${scope === "all" ? "" : `-${scope}`}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function serverExportHref(format: "xlsx" | "csv", scope: ExportScope, columnScope: "visible" | "all") {
    if (exportConfig?.mode !== "server") return "#";
    const params = scope === "filtered" && query ? tableQueryParams({ ...query, page: 1 }) : new URLSearchParams();
    params.delete("page");
    params.delete("size");
    params.set("format", format);
    params.set("scope", scope);
    if (scope === "selected") params.set("ids", selectedIds.join(","));
    params.set("columns", columnScope === "all" ? "all" : visibleColumns.map((c) => c.id).join(","));
    return `${exportConfig.href}?${params}`;
  }

  return (
    <div className="data-table" data-pending={navigating || undefined}>
      <div className="dt-toolbar" role="toolbar" aria-label="Table tools">
        <label className="dt-search">
          <Search aria-hidden="true" />
          <span className="sr-only">Search</span>
          <input
            type="search"
            placeholder="Search"
            value={query ? searchText : clientGlobal}
            onChange={(e) => {
              if (!query) return table.setGlobalFilter(e.target.value);
              typing.current = true;
              setSearchText(e.target.value);
            }}
            onKeyDown={(e) => { if (e.key === "Enter" && query) { typing.current = false; navigate({ q: searchText.trim() }); } }}
          />
        </label>
        {filterable.length ? (
          <Popover label="Filters" className="dt-filter-panel" trigger={(props) => (
            <IconButton {...props} label={activeFilters.length ? `Filters (${activeFilters.length} active)` : "Filters"} active={activeFilters.length > 0}>
              <SlidersHorizontal aria-hidden="true" />{activeFilters.length ? <span className="dt-badge">{activeFilters.length}</span> : null}
            </IconButton>
          )}>
            {(close) => <FilterPanel columns={filterable} filters={columnFilters} rows={data} onApply={(id, value) => setFilter(id, value)} onDone={close} />}
          </Popover>
        ) : null}
        <Popover label="Saved views" className="dt-views-panel" trigger={(props) => (
          <IconButton {...props} label={activeView ? `Saved views: ${views.find((v) => v.id === activeView)?.name ?? ""}` : "Saved views"} active={Boolean(activeView)}><Bookmark aria-hidden="true" /></IconButton>
        )}>
          {(close) => <ViewsPanel views={views} active={activeView} pending={pending} onChoose={(id) => { chooseView(id); close(); }} onSave={saveView} onDelete={deleteView} />}
        </Popover>
        <Popover label="Columns" className="dt-columns-panel" trigger={(props) => <IconButton {...props} label="Columns"><Columns3 aria-hidden="true" /></IconButton>}>
          <div className="popover-head"><strong>Columns</strong><span className="muted">{visibleColumns.length} of {columns.length} shown</span></div>
          <div className="dt-check-list">
            {table.getAllLeafColumns().filter((column) => !column.id.startsWith("__")).map((column) => (
              <label key={column.id} className="dt-check">
                <input type="checkbox" checked={column.getIsVisible()} onChange={column.getToggleVisibilityHandler()} disabled={column.getIsVisible() && visibleColumns.length === 1} />
                {byKey.get(column.id)?.label}
              </label>
            ))}
          </div>
        </Popover>
        <IconButton label="Reset layout and filters" onClick={() => { setActiveView(""); apply(defaults); }}><RotateCcw aria-hidden="true" /></IconButton>
        <span className="dt-count" aria-live="polite">
          {navigating ? "Updating…" : filteredCount === totalCount && !activeFilters.length && !globalFilter ? `${totalCount} records` : `${filteredCount} of ${query ? "matching" : totalCount} records`}
        </span>
        <div className="dt-toolbar-end">
          {exportConfig ? (
            <ExportMenu
              config={exportConfig}
              filteredCount={filteredCount}
              totalCount={totalCount}
              selectedCount={selectedIds.length}
              filtered={Boolean(activeFilters.length || globalFilter)}
              serverHref={serverExportHref}
              onClientExport={clientCsv}
            />
          ) : null}
          {importConfig ? <ImportMenu config={importConfig} /> : null}
          {actions}
        </div>
      </div>

      {activeFilters.length || globalFilter ? (
        <div className="dt-chips" aria-label="Active filters">
          {globalFilter ? <span className="chip">Search: “{globalFilter}”<button type="button" aria-label="Remove search" data-tip="Remove" onClick={() => { setSearchText(""); if (query) navigate({ q: "" }); else setClientGlobal(""); }}><X aria-hidden="true" /></button></span> : null}
          {activeFilters.map((f) => {
            const column = byKey.get(f.id)!;
            return <span key={f.id} className="chip">{column.label}: {filterSummary(column, String(f.value))}<button type="button" aria-label={`Remove ${column.label} filter`} data-tip="Remove" onClick={() => setFilter(f.id, undefined)}><X aria-hidden="true" /></button></span>;
          })}
          <button type="button" className="link-btn" onClick={clearFilters}>Clear all</button>
        </div>
      ) : null}

      {selectable && selectedIds.length ? (
        <div className="dt-bulk" role="region" aria-label="Bulk actions">
          <strong>{selectedIds.length} selected</strong>
          {bulkActions.map((action) => {
            const tooMany = selectedIds.length > (action.max ?? MAX_SELECTED_EXPORT);
            return tooMany
              ? <span key={action.key} className="muted">{action.label}: select at most {action.max ?? MAX_SELECTED_EXPORT}</span>
              : <a key={action.key} className="btn" data-variant="quiet" href={action.href.replace("{ids}", selectedIds.join(","))} download>{action.label}</a>;
          })}
          <button type="button" className="link-btn" onClick={() => setRowSelection({})}>Clear selection</button>
        </div>
      ) : null}
      {message ? <p className="dt-message" role="status">{message}</p> : null}
      {notice}

      <div className="dt-scroll">
        <table style={{ width: table.getTotalSize() }}>
          <thead>
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => {
                  const column = byKey.get(header.column.id);
                  const sorted = header.column.getIsSorted();
                  const filterValue = columnFilters.find((f) => f.id === header.column.id)?.value;
                  return (
                    <th key={header.id} style={{ width: header.getSize(), ...pinStyle(header.column) }} aria-sort={column ? sortAria(sorted) : undefined} data-col={header.column.id}>
                      {column ? (
                        <div className="dt-head">
                          <span className="dt-head-label">{column.label}</span>
                          {header.column.getCanSort() ? (
                            <IconButton
                              className="dt-head-icon"
                              label={sorted === "asc" ? `Sorted ascending by ${column.label}; sort descending` : sorted === "desc" ? `Sorted descending by ${column.label}; clear sort` : `Sort by ${column.label}`}
                              active={Boolean(sorted)}
                              onClick={() => setSort(header.column.id, sorted === "asc" ? true : sorted === "desc" ? null : false)}
                            >
                              {sorted === "asc" ? <ArrowUp aria-hidden="true" /> : sorted === "desc" ? <ArrowDown aria-hidden="true" /> : <ArrowUpDown aria-hidden="true" />}
                            </IconButton>
                          ) : null}
                          {column.filter ? (
                            <Popover label={`Filter ${column.label}`} className="dt-filter-pop" trigger={(props) => (
                              <IconButton {...props} className="dt-head-icon" label={filterValue ? `Filter ${column.label} (active)` : `Filter ${column.label}`} active={Boolean(filterValue)}><ListFilter aria-hidden="true" /></IconButton>
                            )}>
                              {(close) => <FilterEditor column={column} value={String(filterValue ?? "")} rows={data} onApply={(value) => { setFilter(column.key, value); close(); }} />}
                            </Popover>
                          ) : null}
                          <Popover label={`${column.label} column options`} role="menu" align="end" trigger={(props) => (
                            <IconButton {...props} className="dt-head-icon" label={`${column.label} column options`}><MoreVertical aria-hidden="true" /></IconButton>
                          )}>
                            {(close) => <div className="dt-menu-list">
                              {header.column.getCanSort() ? <>
                                <button type="button" role="menuitem" onClick={() => { setSort(header.column.id, false); close(); }}><ArrowUp aria-hidden="true" /> Sort ascending</button>
                                <button type="button" role="menuitem" onClick={() => { setSort(header.column.id, true); close(); }}><ArrowDown aria-hidden="true" /> Sort descending</button>
                              </> : null}
                              {header.column.getIsPinned()
                                ? <button type="button" role="menuitem" onClick={() => { header.column.pin(false); close(); }}><PinOff aria-hidden="true" /> Unpin</button>
                                : <button type="button" role="menuitem" onClick={() => { header.column.pin("left"); close(); }}><Pin aria-hidden="true" /> Pin to start</button>}
                              <button type="button" role="menuitem" onClick={() => move(header.column.id, -1)}><ArrowLeft aria-hidden="true" /> Move earlier</button>
                              <button type="button" role="menuitem" onClick={() => move(header.column.id, 1)}><ArrowRight aria-hidden="true" /> Move later</button>
                              <button type="button" role="menuitem" onClick={() => { header.column.toggleVisibility(false); close(); }} disabled={visibleColumns.length === 1}><EyeOff aria-hidden="true" /> Hide column</button>
                            </div>}
                          </Popover>
                        </div>
                      ) : flexRender(header.column.columnDef.header, header.getContext())}
                      {header.column.getCanResize() && column ? (
                        <span
                          className="dt-resizer"
                          data-resizing={header.column.getIsResizing() || undefined}
                          onMouseDown={header.getResizeHandler()}
                          onTouchStart={header.getResizeHandler()}
                          onDoubleClick={() => header.column.resetSize()}
                          role="separator"
                          aria-orientation="vertical"
                          aria-label={`Resize ${column.label}`}
                          title={`Resize ${column.label} (double-click to reset)`}
                        />
                      ) : null}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody ref={body}>
            {table.getRowModel().rows.map((row) => (
              <tr
                key={row.id}
                tabIndex={0}
                aria-selected={selectable ? row.getIsSelected() : undefined}
                onClick={() => open(row.original)}
                onKeyDown={(e) => onRowKey(e, row.original, () => row.toggleSelected())}
              >
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} style={{ width: cell.column.getSize(), ...pinStyle(cell.column) }} data-kind={byKey.get(cell.column.id)?.kind} data-col={cell.column.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!table.getRowModel().rows.length ? (
          <div className="dt-empty">
            <p>{totalCount || activeFilters.length || globalFilter ? "No records match these filters." : emptyMessage}</p>
            {activeFilters.length || globalFilter ? <button type="button" className="btn" data-variant="quiet" onClick={clearFilters}>Clear filters</button> : null}
          </div>
        ) : null}
      </div>

      <div className="dt-pager">
        <label>Rows
          <select aria-label="Rows per page" value={pagination.pageSize} onChange={(e) => table.setPageSize(Number(e.target.value))}>
            {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
        <span>{first}–{last} of {filteredCount}</span>
        <IconButton label="First page" onClick={() => table.firstPage()} disabled={!table.getCanPreviousPage()}><ChevronsLeft aria-hidden="true" /></IconButton>
        <IconButton label="Previous page" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()}><ChevronLeft aria-hidden="true" /></IconButton>
        <span className="muted">Page {pagination.pageIndex + 1} of {pageCount}</span>
        <IconButton label="Next page" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}><ChevronRight aria-hidden="true" /></IconButton>
        <IconButton label="Last page" onClick={() => table.lastPage()} disabled={!table.getCanNextPage()}><ChevronsRight aria-hidden="true" /></IconButton>
      </div>

      <dialog ref={drawer} className="form-drawer" aria-label={drawerTitle} onClose={() => setSelected(null)}>
        <div className="dialog-head"><h2>{drawerTitle}</h2><IconButton label="Close" onClick={() => drawer.current?.close()}><X aria-hidden="true" /></IconButton></div>
        {selected ? (
          <>
            <dl className="dt-detail">
              {columns.map((c) => (
                <div key={c.key}><dt>{c.label}</dt><dd>{display(selected.cells[c.key] ?? null, c.kind)}</dd></div>
              ))}
            </dl>
            {selected.href ? <p><Link className="primary" href={selected.href}>Open full record</Link></p> : null}
          </>
        ) : null}
      </dialog>
    </div>
  );
}

function RowMenu({ row, onQuickView }: { row: TableRow; onQuickView: () => void }) {
  return (
    <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <Popover label="Row actions" role="menu" align="end" trigger={(props) => <IconButton {...props} className="dt-row-menu" label="Row actions"><MoreHorizontal aria-hidden="true" /></IconButton>}>
        {(close) => <div className="dt-menu-list">
          <button type="button" role="menuitem" onClick={() => { close(); onQuickView(); }}><Eye aria-hidden="true" /> Quick view</button>
          {row.href ? <Link role="menuitem" href={row.href}><ArrowRight aria-hidden="true" /> Open record</Link> : null}
          {row.actions?.map((action) => <Link key={action.href} role="menuitem" href={action.href}>{action.label}</Link>)}
        </div>}
      </Popover>
    </div>
  );
}

function optionsFor(column: TableColumn, rows: TableRow[]) {
  if (column.options) return column.options;
  const values = [...new Set(rows.map((row) => row.cells[column.key]).filter((v) => v !== null && v !== undefined && v !== "").map(String))].sort();
  return values.map((value) => ({ value, label: value }));
}

function FilterEditor({ column, value, rows, onApply }: { column: TableColumn; value: string; rows: TableRow[]; onApply: (value: string | undefined) => void }) {
  const [text, setText] = useState(column.filter === "text" ? value : "");
  const [picked, setPicked] = useState<string[]>(column.filter === "select" ? selectValues(value) : []);
  const initialRange = rangeValue(value);
  const [min, setMin] = useState(initialRange.min);
  const [max, setMax] = useState(initialRange.max);
  const options = column.filter === "select" ? optionsFor(column, rows) : [];
  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (column.filter === "select") onApply(picked.length ? picked.join("|") : undefined);
    else if (column.filter === "number" || column.filter === "date") onApply(min || max ? `${min}..${max}` : undefined);
    else onApply(text.trim() || undefined);
  }
  const inputType = column.filter === "date" ? "date" : "number";
  return (
    <form className="dt-filter-form" onSubmit={submit}>
      <p className="popover-head"><strong>{column.label}</strong><span className="muted">{column.filter === "select" ? "Any of" : column.filter === "text" ? "Contains" : "Range"}</span></p>
      {column.filter === "select" ? (
        <div className="dt-check-list">
          {options.length ? options.map((option) => (
            <label key={option.value} className="dt-check">
              <input type="checkbox" checked={picked.includes(option.value)} onChange={(e) => setPicked((prev) => e.target.checked ? [...prev, option.value] : prev.filter((v) => v !== option.value))} />
              {option.label}
            </label>
          )) : <p className="muted">No values to choose from.</p>}
        </div>
      ) : column.filter === "number" || column.filter === "date" ? (
        <div className="dt-range">
          <label>{column.filter === "date" ? "From" : "Min"}<input type={inputType} step="any" value={min} onChange={(e) => setMin(e.target.value)} /></label>
          <label>{column.filter === "date" ? "To" : "Max"}<input type={inputType} step="any" value={max} onChange={(e) => setMax(e.target.value)} /></label>
        </div>
      ) : (
        <input type="text" aria-label={`${column.label} contains`} placeholder="Contains…" value={text} onChange={(e) => setText(e.target.value)} />
      )}
      <div className="dt-filter-actions">
        <button type="button" className="link-btn" onClick={() => onApply(undefined)}>Clear</button>
        <button type="submit" className="btn">Apply</button>
      </div>
    </form>
  );
}

function FilterPanel({ columns, filters, rows, onApply, onDone }: {
  columns: TableColumn[]; filters: ColumnFiltersState; rows: TableRow[]; onApply: (id: string, value: string | undefined) => void; onDone: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const column = columns.find((c) => c.key === editing);
  if (column) {
    return (
      <div>
        <button type="button" className="link-btn dt-back" onClick={() => setEditing(null)}><ChevronLeft aria-hidden="true" /> All filters</button>
        <FilterEditor column={column} value={String(filters.find((f) => f.id === column.key)?.value ?? "")} rows={rows} onApply={(value) => { onApply(column.key, value); onDone(); }} />
      </div>
    );
  }
  return (
    <div className="dt-menu-list">
      <p className="popover-head"><strong>Filters</strong></p>
      {columns.map((c) => {
        const active = filters.find((f) => f.id === c.key)?.value;
        return (
          <button key={c.key} type="button" onClick={() => setEditing(c.key)} data-active={active ? true : undefined}>
            <ListFilter aria-hidden="true" /> {c.label}
            {active ? <span className="muted dt-menu-hint">{filterSummary(c, String(active))}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

function ViewsPanel({ views, active, pending, onChoose, onSave, onDelete }: {
  views: SavedTableView[]; active: string; pending: boolean; onChoose: (id: string) => void; onSave: (name: string) => void; onDelete: (id: string) => void;
}) {
  const [name, setName] = useState(views.find((v) => v.id === active && !v.readonly)?.name ?? "");
  return (
    <div className="dt-views">
      <p className="popover-head"><strong>Saved views</strong><span className="muted">Personal</span></p>
      <div className="dt-menu-list">
        <button type="button" aria-pressed={!active} onClick={() => onChoose("")}>Default view</button>
        {views.map((view) => (
          <div key={view.id} className="dt-view-row">
            <button type="button" aria-pressed={active === view.id} onClick={() => onChoose(view.id)}>{view.name}</button>
            {!view.readonly ? <IconButton label={`Delete view ${view.name}`} disabled={pending} onClick={() => onDelete(view.id)}><Trash2 aria-hidden="true" /></IconButton> : <span className="muted" title="Saved with the earlier filter form">Earlier</span>}
          </div>
        ))}
      </div>
      <form className="dt-save-view" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onSave(name.trim()); }}>
        <label className="sr-only" htmlFor="dt-view-name">View name</label>
        <input id="dt-view-name" placeholder="Name this view" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="btn" disabled={pending || !name.trim()}>Save view</button>
      </form>
    </div>
  );
}

function ExportMenu({ config, filteredCount, totalCount, selectedCount, filtered, serverHref, onClientExport }: {
  config: TableExport; filteredCount: number; totalCount: number; selectedCount: number; filtered: boolean;
  serverHref: (format: "xlsx" | "csv", scope: ExportScope, columns: "visible" | "all") => string;
  onClientExport: (scope: ExportScope, columns: "visible" | "all") => void;
}) {
  const formats = config.mode === "server" ? config.formats : (["csv"] as const);
  const [format, setFormat] = useState<"xlsx" | "csv">(formats[0]);
  const [chosenScope, setScope] = useState<ExportScope>();
  const scope = chosenScope ?? (filtered ? "filtered" : "all");
  const [columnScope, setColumnScope] = useState<"visible" | "all">("visible");
  const tooMany = scope === "selected" && selectedCount > MAX_SELECTED_EXPORT;
  const empty = scope === "selected" ? selectedCount === 0 : scope === "filtered" ? filteredCount === 0 : totalCount === 0;
  return (
    <Popover label="Export" align="end" className="dt-export-panel" trigger={(props) => (
      <button type="button" {...props} className="btn" data-variant="quiet"><Download aria-hidden="true" /> Export</button>
    )}>
      {(close) => <div className="dt-export">
        <p className="popover-head"><strong>Export</strong><span className="muted">Only records and columns you can see</span></p>
        {formats.length > 1 ? (
          <fieldset><legend>Format</legend>
            {formats.map((f) => <label key={f} className="dt-check"><input type="radio" name="dt-format" checked={format === f} onChange={() => setFormat(f)} />{f === "xlsx" ? "Excel (.xlsx)" : "CSV (.csv)"}</label>)}
          </fieldset>
        ) : <p className="muted dt-export-note">CSV (.csv)</p>}
        <fieldset><legend>Records</legend>
          <label className="dt-check"><input type="radio" name="dt-scope" checked={scope === "filtered"} onChange={() => setScope("filtered")} />Current results ({filteredCount})</label>
          <label className="dt-check" data-disabled={!selectedCount || undefined}><input type="radio" name="dt-scope" checked={scope === "selected"} disabled={!selectedCount} onChange={() => setScope("selected")} />Selected rows ({selectedCount})</label>
          <label className="dt-check"><input type="radio" name="dt-scope" checked={scope === "all"} onChange={() => setScope("all")} />All records ({totalCount === filteredCount || config.mode === "client" ? totalCount : "all you can access"})</label>
        </fieldset>
        <fieldset><legend>Columns</legend>
          <label className="dt-check"><input type="radio" name="dt-columns" checked={columnScope === "visible"} onChange={() => setColumnScope("visible")} />Visible columns</label>
          <label className="dt-check"><input type="radio" name="dt-columns" checked={columnScope === "all"} onChange={() => setColumnScope("all")} />All permitted columns</label>
        </fieldset>
        {tooMany ? <p className="notice" data-tone="warn">Select at most {MAX_SELECTED_EXPORT} rows to export a selection.</p> : null}
        <div className="dt-filter-actions">
          {config.mode === "server" ? (
            <a className="btn" aria-disabled={empty || tooMany || undefined} href={empty || tooMany ? undefined : serverHref(format, scope, columnScope)} onClick={(e) => { if (empty || tooMany) e.preventDefault(); else close(); }} download>
              <Download aria-hidden="true" /> Download
            </a>
          ) : (
            <button type="button" className="btn" disabled={empty} onClick={() => { onClientExport(scope, columnScope); close(); }}><Download aria-hidden="true" /> Download</button>
          )}
        </div>
      </div>}
    </Popover>
  );
}

function ImportMenu({ config }: { config: TableImport }) {
  if (!config.href && !config.templateHref) return null;
  const label = config.label ?? (config.href ? "Import" : "Template");
  return (
    <Popover label={label} align="end" role="menu" trigger={(props) => (
      <button type="button" {...props} className="btn" data-variant="quiet"><Upload aria-hidden="true" /> {label}</button>
    )}>
      <div className="dt-menu-list">
        {config.href ? <Link role="menuitem" href={config.href}><Upload aria-hidden="true" /> Import a file</Link> : null}
        {config.templateHref ? <a role="menuitem" href={config.templateHref} download><Download aria-hidden="true" /> Download empty template</a> : null}
      </div>
    </Popover>
  );
}

function pinStyle(column: Column<TableRow, unknown>): React.CSSProperties {
  const pinned = column.getIsPinned();
  if (!pinned) return {};
  return {
    position: "sticky",
    insetInlineStart: pinned === "left" ? column.getStart("left") : undefined,
    insetInlineEnd: pinned === "right" ? column.getAfter("right") : undefined,
    zIndex: 1,
    background: "var(--surface, #fff)",
  };
}

function sortAria(sorted: false | "asc" | "desc") {
  return sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : "none";
}
