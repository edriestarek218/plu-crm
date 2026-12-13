import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { displayFieldText } from "@/lib/field-display";
import { csvCell, formatDecimal } from "@/lib/format";
import { hasGrant, omitConfidentialFinanceColumns } from "@/server/access";
import { canSeeFinance, getSession } from "@/server/auth";
import { loadOperationalInvoiceColumns } from "@/server/columns";
import { invoiceListQueryFromRequest } from "@/server/finance/export-query";
import { listInvoices } from "@/server/invoices";

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session || !canSeeFinance(session) || !hasGrant(session, "finance.invoices", "export")) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  const filters = invoiceListQueryFromRequest(request);
  const first = await listInvoices(session, { ...filters, page: 1 });
  const rows = [...first.rows];
  for (let page = 2; page <= first.pageCount; page += 1) {
    const chunk = await listInvoices(session, { ...filters, page });
    rows.push(...chunk.rows);
    if (chunk.rows.length < first.pageSize) break;
  }
  const operational = await loadOperationalInvoiceColumns(session, rows.map((row) => row.invoice.id));
  const columns = omitConfidentialFinanceColumns(session, operational.columns);
  const lines = [columns.map((column) => csvCell(column.label)).join(",")];
  for (const row of rows) {
    lines.push(
      columns
        .map((column) => csvCell(column.storage === "value" ? displayFieldText(column.dataType, operational.values[row.invoice.id]?.[column.fieldKey] ?? "") : ledgerExport(row, column.key, column.numeric)))
        .join(","),
    );
  }
  return new NextResponse(lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": "attachment; filename=\"sales-invoices.csv\"",
    },
  });
}

function ledgerExport(
  row: Awaited<ReturnType<typeof listInvoices>>["rows"][number],
  key: string,
  numeric: boolean,
) {
  if (key === "duplicateCount") return formatDecimal(row.duplicateCount);
  if (key === "calculatedGp") return formatDecimal(row.calculatedGp);
  if (key === "exceptionStatus") return row.exceptionStatus ?? "";
  const invoice = row.invoice as unknown as Record<string, string | null | undefined>;
  const value = invoice[key] ?? "";
  return numeric ? formatDecimal(value) : value;
}
