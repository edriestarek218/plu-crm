import { NextResponse } from "next/server";
import { getSession } from "@/server/auth";
import { listCustomers } from "@/server/crm/customers";
import { listLeads } from "@/server/crm/leads";

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ rows: [], pageCount: 1 }, { status: 401 });
  const url = new URL(request.url);
  const q = url.searchParams.get("q") ?? "";
  const page = Number(url.searchParams.get("page") ?? "1");
  if (url.searchParams.get("kind") === "lead") {
    const listed = await listLeads(session, { q, page });
    if (!listed) return NextResponse.json({ rows: [], pageCount: 1 }, { status: 403 });
    return NextResponse.json({
      rows: listed.rows.map(({ lead, customerName }) => ({ id: lead.id, label: `${lead.businessNumber} · ${lead.title} · ${customerName}` })),
      pageCount: listed.pageCount,
    });
  }
  const listed = await listCustomers(session, { q, page });
  if (!listed) return NextResponse.json({ rows: [], pageCount: 1 }, { status: 403 });
  return NextResponse.json({
    rows: listed.rows.map((customer) => ({ id: customer.id, label: customer.displayName })),
    pageCount: listed.pageCount,
  });
}
