import { NextResponse } from "next/server";
import { csvCell } from "@/lib/format";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listTickets } from "@/server/crm/tickets";
import { workbookBuffer } from "@/server/exchange/service";

export async function GET(request: Request) {
  const session = await getSession();
  if (!session || !hasGrant(session, "crm.tickets", "export")) return new NextResponse("Forbidden", { status: 403 });
  const format = new URL(request.url).searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
  const rows: string[][] = [];
  let page = 1;
  let pageCount = 1;
  do {
    const listed = await listTickets(session, { page });
    if (!listed) return new NextResponse("Forbidden", { status: 403 });
    pageCount = listed.pageCount;
    for (const { ticket, customerName } of listed.rows) rows.push([ticket.ticketNumber, ticket.subject, customerName ?? "", ticket.status, ticket.priority, ticket.dueOn ?? ""]);
    page += 1;
  } while (page <= pageCount);
  const headers = ["Ticket number", "Subject", "Customer", "Status", "Priority", "Due"];
  if (format === "xlsx") {
    const body = await workbookBuffer(headers, headers.map(() => ({ dataType: "text" })), rows, "Tickets");
    return new NextResponse(new Uint8Array(body), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": "attachment; filename=\"tickets.xlsx\"" } });
  }
  const csv = [headers, ...rows].map((line) => line.map((value) => csvCell(value)).join(",")).join("\n");
  return new NextResponse(`\uFEFF${csv}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=\"tickets.csv\"" } });
}
