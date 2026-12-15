import { dateRange, numberRange, parseTableQuery, selectValues, type SearchParamsLike, type TableQuery } from "@/lib/table-query";
import { CUSTOMER_SORTS, listCustomers, type CustomerListQuery } from "./customers";
import { LEAD_SORTS, listLeads, type LeadListQuery } from "./leads";

/** Column definition shared by a list page and its export route. */
export type ListColumn = { key: string; label: string; type: "text" | "number" | "date" };

export const CUSTOMER_COLUMNS: ListColumn[] = [
  { key: "name", label: "Display name", type: "text" },
  { key: "kind", label: "Kind", type: "text" },
  { key: "status", label: "Status", type: "text" },
  { key: "email", label: "Email", type: "text" },
  { key: "phone", label: "Phone", type: "text" },
  { key: "updated", label: "Updated", type: "date" },
];
export const CUSTOMER_FILTERS = ["name", "kind", "status", "email", "phone", "updated", "assigned", "department", "group", "archived"];
const CUSTOMER_LEGACY = { kind: "kind", status: "status", assigned: "assigned", department: "department", group: "group", archived: "archived" };

export function customerTableQuery(params: SearchParamsLike) {
  return parseTableQuery(params, { filters: CUSTOMER_FILTERS, sorts: [...CUSTOMER_SORTS], defaultSort: null, legacy: CUSTOMER_LEGACY });
}

export function customerListQuery(table: TableQuery): CustomerListQuery {
  const f = table.filters;
  const updated = dateRange(f.updated);
  return {
    q: table.q || undefined,
    kinds: selectValues(f.kind),
    statuses: selectValues(f.status),
    assignedIds: selectValues(f.assigned),
    departments: selectValues(f.department),
    group: selectValues(f.group)?.[0],
    archived: f.archived === "yes" ? "yes" : undefined,
    name: f.name,
    email: f.email,
    phone: f.phone,
    updatedFrom: updated.from,
    updatedTo: updated.to,
    sort: table.sort,
    page: table.page,
    pageSize: table.pageSize,
  };
}

type CustomerList = NonNullable<Awaited<ReturnType<typeof listCustomers>>>;

export function customerCells(listed: CustomerList, customer: CustomerList["rows"][number]): Record<string, string | number | null> {
  return {
    name: customer.displayName,
    kind: customer.kind,
    status: customer.status,
    email: customer.email,
    phone: customer.phone,
    updated: customer.updatedAt.toISOString().slice(0, 10),
    ...Object.fromEntries(listed.columns.map((column) => [`f:${column.id}`, listed.values[customer.id]?.[column.id] ?? null])),
  };
}

/** Built-in columns plus the custom fields this session may read. */
export function customerExportColumns(listed: CustomerList): ListColumn[] {
  return [...CUSTOMER_COLUMNS, ...listed.columns.map((column) => ({ key: `f:${column.id}`, label: column.label, type: "text" as const }))];
}

export const LEAD_COLUMNS: ListColumn[] = [
  { key: "business_number", label: "Lead ID", type: "text" },
  { key: "title", label: "Title", type: "text" },
  { key: "customer", label: "Customer", type: "text" },
  { key: "stage", label: "Stage", type: "text" },
  { key: "status", label: "Status", type: "text" },
  { key: "source", label: "Source", type: "text" },
  { key: "priority", label: "Priority", type: "text" },
  { key: "estimated_value", label: "Estimated value", type: "number" },
  { key: "updated", label: "Updated", type: "date" },
];
export const LEAD_FILTERS = ["business_number", "title", "customer", "stage", "status", "source", "priority", "estimated_value", "pipeline", "department", "archived"];
const LEAD_LEGACY = { status: "status", pipeline: "pipeline", department: "department", archived: "archived", stage: "stage" };

export function leadTableQuery(params: SearchParamsLike, defaults: Record<string, string> = {}) {
  const merged: SearchParamsLike = { ...defaults, ...params };
  return parseTableQuery(merged, { filters: LEAD_FILTERS, sorts: [...LEAD_SORTS], defaultSort: null, legacy: LEAD_LEGACY });
}

export function leadListQuery(table: TableQuery): LeadListQuery {
  const f = table.filters;
  const value = numberRange(f.estimated_value);
  return {
    q: table.q || undefined,
    businessNumber: f.business_number,
    title: f.title,
    customer: f.customer,
    stages: selectValues(f.stage),
    statuses: selectValues(f.status),
    source: f.source,
    priorities: selectValues(f.priority),
    valueMin: value.min,
    valueMax: value.max,
    pipelines: selectValues(f.pipeline),
    departments: selectValues(f.department),
    archived: f.archived === "yes" ? "yes" : undefined,
    sort: table.sort,
    page: table.page,
    pageSize: table.pageSize,
  };
}

type LeadList = NonNullable<Awaited<ReturnType<typeof listLeads>>>;

export function leadCells(row: LeadList["rows"][number]): Record<string, string | number | null> {
  return {
    business_number: row.lead.businessNumber,
    title: row.lead.title,
    customer: row.customerName,
    stage: row.stageName,
    status: row.lead.status,
    source: row.lead.source,
    priority: row.lead.priority,
    estimated_value: row.lead.estimatedValue === null ? null : Number(row.lead.estimatedValue),
    updated: row.lead.updatedAt.toISOString().slice(0, 10),
  };
}

/** Reads every authorized row matching a list query, page by page. */
export async function collectRows<T>(fetchPage: (page: number) => Promise<{ rows: T[]; pageCount: number } | null>) {
  const first = await fetchPage(1);
  if (!first) return null;
  const rows = [...first.rows];
  for (let page = 2; page <= first.pageCount; page += 1) {
    const next = await fetchPage(page);
    if (!next) break;
    rows.push(...next.rows);
  }
  return rows;
}
