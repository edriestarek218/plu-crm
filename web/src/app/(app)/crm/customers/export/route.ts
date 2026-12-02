import { NextResponse } from "next/server";
import { csvCell } from "@/lib/format";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listCustomers } from "@/server/crm/customers";

export async function GET() {
  const session = await getSession();
  if (!session || !hasGrant(session, "crm.customers", "export")) return new NextResponse("Forbidden", { status: 403 });
  const lines = ["Display name,Kind,Status,Email,Phone"];
  let page = 1;
  let pageCount = 1;
  do {
    const listed = await listCustomers(session, { page });
    if (!listed) return new NextResponse("Forbidden", { status: 403 });
    pageCount = listed.pageCount;
    for (const customer of listed.rows) {
      lines.push([customer.displayName, customer.kind, customer.status, customer.email ?? "", customer.phone ?? ""].map((value) => csvCell(value)).join(","));
    }
    page += 1;
  } while (page <= pageCount);
  return new NextResponse(`\uFEFF${lines.join("\n")}`, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=\"customers.csv\"" },
  });
}
