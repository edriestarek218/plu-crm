import { NextResponse } from "next/server";
import { csvCell } from "@/lib/format";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listLeads } from "@/server/crm/leads";
import { workbookBuffer } from "@/server/exchange/service";

export async function GET(request: Request) {
  const session = await getSession();
  if (!session || !hasGrant(session, "crm.leads", "export")) return new NextResponse("Forbidden", { status: 403 });
  const format = new URL(request.url).searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
  const rows: string[][] = [];
  let page = 1;
  let pageCount = 1;
  do {
    const listed = await listLeads(session, { page });
    if (!listed) return new NextResponse("Forbidden", { status: 403 });
    pageCount = listed.pageCount;
    for (const { lead, customerName, stageName } of listed.rows) rows.push([lead.businessNumber, lead.title, customerName, stageName, lead.status, lead.estimatedValue ?? ""]);
    page += 1;
  } while (page <= pageCount);
  const headers = ["Lead ID", "Title", "Customer", "Stage", "Status", "Estimated value"];
  if (format === "xlsx") {
    const body = await workbookBuffer(headers, headers.map(() => ({ dataType: "text" })), rows, "Leads");
    return new NextResponse(new Uint8Array(body), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": "attachment; filename=\"leads.xlsx\"" } });
  }
  const csv = [headers, ...rows].map((line) => line.map((value) => csvCell(value)).join(",")).join("\n");
  return new NextResponse(`\uFEFF${csv}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=\"leads.csv\"" } });
}
