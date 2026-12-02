import { NextResponse } from "next/server";
import { csvCell } from "@/lib/format";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listContacts } from "@/server/crm/customers";
import { workbookBuffer } from "@/server/exchange/service";

export async function GET(request: Request) {
  const session = await getSession();
  if (!session || !hasGrant(session, "crm.customers", "export")) return new NextResponse("Forbidden", { status: 403 });
  const format = new URL(request.url).searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
  const rows: string[][] = [];
  let page = 1;
  let pageCount = 1;
  do {
    const listed = await listContacts(session, { page });
    if (!listed) return new NextResponse("Forbidden", { status: 403 });
    pageCount = listed.pageCount;
    for (const { contact, customer } of listed.rows) rows.push([contact.name, contact.jobTitle, customer.displayName, contact.email ?? "", contact.phone ?? "", contact.isPrimary ? "yes" : ""]);
    page += 1;
  } while (page <= pageCount);
  const headers = ["Name", "Role", "Customer", "Email", "Phone", "Primary"];
  if (format === "xlsx") {
    const body = await workbookBuffer(headers, headers.map(() => ({ dataType: "text" })), rows, "Contacts");
    return new NextResponse(new Uint8Array(body), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": "attachment; filename=\"contacts.xlsx\"" } });
  }
  const csv = [headers, ...rows].map((line) => line.map((value) => csvCell(value)).join(",")).join("\n");
  return new NextResponse(`\uFEFF${csv}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=\"contacts.csv\"" } });
}
