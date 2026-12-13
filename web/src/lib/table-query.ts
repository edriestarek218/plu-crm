// URL-encoded table state shared by server-mode tables, their pages and their export routes.
// q=<search> · f.<column>=<value> · sort=<column>|-<column> · page=<n> · size=<n>
//   text filters: substring · select filters: values joined by "|" · number/date filters: "<min>..<max>"

export type TableSort = { id: string; desc: boolean };
export type TableQuery = { q: string; filters: Record<string, string>; sort: TableSort | null; page: number; pageSize: number };
export type SearchParamsLike = Record<string, string | string[] | undefined>;

export const PAGE_SIZES = [10, 25, 50, 100] as const;
export const MAX_SELECTED_EXPORT = 200;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export function parseTableQuery(
  params: SearchParamsLike,
  options: { filters: string[]; sorts: string[]; defaultSort?: TableSort | null; defaultPageSize?: number; legacy?: Record<string, string> },
): TableQuery {
  const filters: Record<string, string> = {};
  for (const [legacy, key] of Object.entries(options.legacy ?? {})) {
    const value = first(params[legacy])?.trim();
    if (value && options.filters.includes(key)) filters[key] = value;
  }
  for (const key of options.filters) {
    const value = first(params[`f.${key}`])?.trim();
    if (value) filters[key] = value.slice(0, 500);
  }
  const rawSort = first(params.sort) ?? "";
  const sortId = rawSort.replace(/^-/, "");
  const sort = sortId && options.sorts.includes(sortId) ? { id: sortId, desc: rawSort.startsWith("-") } : options.defaultSort ?? null;
  const size = Number(first(params.size));
  const pageSize = (PAGE_SIZES as readonly number[]).includes(size) ? size : options.defaultPageSize ?? 25;
  const page = Math.max(1, Math.floor(Number(first(params.page)) || 1));
  return { q: (first(params.q) ?? "").trim().slice(0, 200), filters, sort, page, pageSize };
}

export function tableQueryParams(query: Partial<TableQuery>, extra: Record<string, string> = {}) {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  for (const [key, value] of Object.entries(query.filters ?? {})) if (value) params.set(`f.${key}`, value);
  if (query.sort) params.set("sort", `${query.sort.desc ? "-" : ""}${query.sort.id}`);
  if (query.page && query.page > 1) params.set("page", String(query.page));
  if (query.pageSize && query.pageSize !== 25) params.set("size", String(query.pageSize));
  for (const [key, value] of Object.entries(extra)) if (value) params.set(key, value);
  return params;
}

export function selectValues(value: string | undefined) {
  return (value ?? "").split("|").map((part) => part.trim()).filter(Boolean);
}

export function rangeValue(value: string | undefined) {
  const [min = "", max = ""] = (value ?? "").split("..");
  return { min: min.trim(), max: max.trim() };
}

export function numberRange(value: string | undefined) {
  const { min, max } = rangeValue(value);
  const num = (text: string) => (/^-?\d+(\.\d+)?$/.test(text) ? text : undefined);
  return { min: num(min), max: num(max) };
}

export function dateRange(value: string | undefined) {
  const { min, max } = rangeValue(value);
  const day = (text: string) => (/^\d{4}-\d{2}-\d{2}$/.test(text) ? text : undefined);
  return { from: day(min), to: day(max) };
}
