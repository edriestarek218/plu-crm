import ExcelJS from "exceljs";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { formatDecimal } from "@/lib/format";
import { percentagePointsToExcelFraction } from "@/lib/percentage";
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
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Sales invoices");
  sheet.addRow(columns.map((column) => column.label));
  for (const row of rows) {
    const line = sheet.addRow(
      columns.map((column) => {
        if (column.storage === "value") return operational.values[row.invoice.id]?.[column.fieldKey] ?? "";
        return ledgerExport(row, column.key, column.numeric);
      }),
    );
    columns.forEach((column, index) => {
      if (column.dataType !== "percentage" || column.storage !== "value") return;
      const points = operational.values[row.invoice.id]?.[column.fieldKey] ?? "";
      const cell = line.getCell(index + 1);
      if (!points) {
        cell.value = null;
        return;
      }
      cell.value = Number(percentagePointsToExcelFraction(points));
      cell.numFmt = "0.####%";
    });
  }
  const buffer = await workbook.xlsx.writeBuffer();
  return new NextResponse(Buffer.from(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": "attachment; filename=\"sales-invoices.xlsx\"",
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
