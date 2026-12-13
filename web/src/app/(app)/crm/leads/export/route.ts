import { NextResponse } from "next/server";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { MAX_PAGE_SIZE, listLeads } from "@/server/crm/leads";
import { exportRequest, exportResponse } from "@/server/crm/list-export";
import { collectRows, LEAD_COLUMNS, leadCells, leadListQuery, leadTableQuery } from "@/server/crm/list-tables";

const LEGACY_COLUMNS = ["business_number", "title", "customer", "stage", "status", "estimated_value"];

export async function GET(request: Request) {
  const session = await getSession();
  if (!session || !hasGrant(session, "crm.leads", "export")) return new NextResponse("Forbidden", { status: 403 });
  const request_ = exportRequest(new URL(request.url), LEAD_COLUMNS, LEGACY_COLUMNS);
  if (request_.tooManyIds) return new NextResponse("Too many selected records for one export.", { status: 400 });
  const table = leadTableQuery(request_.searchParams);
  const base = request_.scope === "filtered" ? leadListQuery(table) : request_.scope === "selected" ? { ids: request_.ids } : {};
  const rows = await collectRows((page) => listLeads(session, { ...base, sort: request_.scope === "all" ? null : table.sort, page, pageSize: MAX_PAGE_SIZE }));
  if (!rows) return new NextResponse("Forbidden", { status: 403 });
  return exportResponse({
    format: request_.format,
    filename: request_.scope === "all" ? "leads" : `leads-${request_.scope}`,
    sheet: "Leads",
    columns: request_.columns,
    rows: rows.map(leadCells),
  });
}
