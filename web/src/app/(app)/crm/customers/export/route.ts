import { NextResponse } from "next/server";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { MAX_PAGE_SIZE, listCustomers } from "@/server/crm/customers";
import { exportRequest, exportResponse } from "@/server/crm/list-export";
import { collectRows, customerCells, customerExportColumns, customerListQuery, customerTableQuery } from "@/server/crm/list-tables";

const LEGACY_COLUMNS = ["name", "kind", "status", "email", "phone"];

export async function GET(request: Request) {
  const session = await getSession();
  if (!session || !hasGrant(session, "crm.customers", "export")) return new NextResponse("Forbidden", { status: 403 });
  const url = new URL(request.url);
  const probe = await listCustomers(session, { page: 1, pageSize: 1 });
  if (!probe) return new NextResponse("Forbidden", { status: 403 });
  const request_ = exportRequest(url, customerExportColumns(probe), LEGACY_COLUMNS);
  if (request_.tooManyIds) return new NextResponse("Too many selected records for one export.", { status: 400 });
  const table = customerTableQuery(request_.searchParams);
  const base = request_.scope === "filtered" ? customerListQuery(table) : request_.scope === "selected" ? { ids: request_.ids } : {};
  const fetched: { listed: NonNullable<typeof probe>; row: NonNullable<typeof probe>["rows"][number] }[] = [];
  const rows = await collectRows(async (page) => {
    const listed = await listCustomers(session, { ...base, sort: request_.scope === "all" ? null : table.sort, page, pageSize: MAX_PAGE_SIZE });
    if (listed) for (const row of listed.rows) fetched.push({ listed, row });
    return listed;
  });
  if (!rows) return new NextResponse("Forbidden", { status: 403 });
  return exportResponse({
    format: request_.format,
    filename: request_.scope === "all" ? "customers" : `customers-${request_.scope}`,
    sheet: "Customers",
    columns: request_.columns,
    rows: fetched.map(({ listed, row }) => customerCells(listed, row)),
  });
}
