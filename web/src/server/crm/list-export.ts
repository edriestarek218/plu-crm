import { NextResponse } from "next/server";
import { csvCell } from "@/lib/format";
import { MAX_SELECTED_EXPORT } from "@/lib/table-query";
import { workbookBuffer } from "../exchange/service";
import type { ListColumn } from "./list-tables";

export type ExportScope = "all" | "filtered" | "selected";

/**
 * Export parameters. With none of scope/columns/ids the request is a legacy export:
 * every authorized record with the original fixed columns.
 */
export function exportRequest(url: URL, permitted: ListColumn[], legacyKeys: string[]) {
  const params = url.searchParams;
  const format = params.get("format") === "xlsx" ? "xlsx" as const : "csv" as const;
  const scopeParam = params.get("scope");
  const scope: ExportScope = scopeParam === "filtered" || scopeParam === "selected" ? scopeParam : "all";
  const ids = (params.get("ids") ?? "").split(",").map((id) => id.trim()).filter(Boolean);
  const requested = (params.get("columns") ?? "").split(",").map((key) => key.trim()).filter(Boolean);
  const allowed = new Map(permitted.map((column) => [column.key, column]));
  const keys = requested.includes("all")
    ? permitted.map((column) => column.key)
    : (requested.length ? requested : legacyKeys).filter((key) => allowed.has(key));
  return {
    format,
    scope,
    ids,
    tooManyIds: ids.length > MAX_SELECTED_EXPORT,
    columns: (keys.length ? keys : legacyKeys).map((key) => allowed.get(key)).filter((column): column is ListColumn => Boolean(column)),
    searchParams: Object.fromEntries(params.entries()),
  };
}

export async function exportResponse(input: {
  format: "csv" | "xlsx";
  filename: string;
  sheet: string;
  columns: ListColumn[];
  rows: Record<string, string | number | null>[];
}) {
  const headers = input.columns.map((column) => column.label);
  const lines = input.rows.map((row) => input.columns.map((column) => {
    const value = row[column.key];
    return value === null || value === undefined ? "" : String(value);
  }));
  if (input.format === "xlsx") {
    const body = await workbookBuffer(headers, headers.map(() => ({ dataType: "text" })), lines, input.sheet);
    return new NextResponse(new Uint8Array(body), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${input.filename}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  }
  const csv = [headers, ...lines].map((line) => line.map((value) => csvCell(value)).join(",")).join("\n");
  return new NextResponse(`\uFEFF${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${input.filename}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
