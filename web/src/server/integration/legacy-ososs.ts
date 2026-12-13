import { createHash } from "node:crypto";
import ExcelJS from "exceljs";
import { LEGACY_OSOSS_SHEETS, parseInvoiceWorksheet, type ParsedImportRow } from "../import-workbook";

export type LegacyOsossDepartment = keyof typeof LEGACY_OSOSS_SHEETS;

export type LegacyOsossPreview = {
  sourceSha256: string;
  departments: Record<LegacyOsossDepartment, {
    sheet: string;
    headerError?: string;
    rows: ParsedImportRow[];
    duplicateInvoiceNumbers: string[];
  }>;
};

/**
 * Read the original OSOSS finance workbook into the existing invoice import shape.
 * This is a review-only boundary: it does not create customers, invoices, or database rows.
 */
export async function previewLegacyOsossFinanceWorkbook(buffer: Buffer): Promise<LegacyOsossPreview> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  const departments = {} as LegacyOsossPreview["departments"];

  for (const [department, sheetName] of Object.entries(LEGACY_OSOSS_SHEETS) as [LegacyOsossDepartment, string][]) {
    const sheet = workbook.getWorksheet(sheetName);
    if (!sheet) {
      departments[department] = { sheet: sheetName, headerError: `Missing source sheet: ${sheetName}`, rows: [], duplicateInvoiceNumbers: [] };
      continue;
    }
    const parsed = parseInvoiceWorksheet(sheet);
    const counts = new Map<string, number>();
    for (const row of parsed.rows) {
      const number = row.payload.invoiceNumber?.trim();
      if (number) counts.set(number, (counts.get(number) ?? 0) + 1);
    }
    departments[department] = {
      sheet: sheetName,
      headerError: parsed.headerError,
      rows: parsed.rows,
      duplicateInvoiceNumbers: [...counts].filter(([, count]) => count > 1).map(([number]) => number),
    };
  }

  return { sourceSha256: createHash("sha256").update(buffer).digest("hex"), departments };
}
