import { NextResponse } from "next/server";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { canExchange, templateCsv } from "@/server/exchange/service";

export async function GET(request: Request) {
  const session = await getSession();
  const dataset = new URL(request.url).searchParams.get("dataset") ?? "sales_invoice";
  const allowed = session && (canExchange(session, "import") || (dataset === "customer" && hasGrant(session, "crm.customers", "read")) || (dataset === "contact" && hasGrant(session, "crm.contacts", "read")));
  if (!allowed) return new NextResponse("Forbidden", { status: 403 });
  const fileName = dataset === "customer" ? "customers-template.csv" : dataset === "contact" ? "contacts-template.csv" : "sales-invoices-template.csv";
  return new NextResponse(await templateCsv(dataset), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName}"`,
    },
  });
}
