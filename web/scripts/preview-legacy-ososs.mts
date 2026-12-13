import { readFile } from "node:fs/promises";
import { previewLegacyOsossFinanceWorkbook } from "../src/server/integration/legacy-ososs";

const source = process.argv[2];
if (!source) throw new Error("Usage: npx tsx scripts/preview-legacy-ososs.mts <finance-workbook.xlsx>");
const preview = await previewLegacyOsossFinanceWorkbook(await readFile(source));
console.log(JSON.stringify({
  sourceSha256: preview.sourceSha256,
  departments: Object.fromEntries(Object.entries(preview.departments).map(([name, result]) => [name, {
    sheet: result.sheet,
    headerError: result.headerError ?? null,
    rows: result.rows.length,
    invalidRows: result.rows.filter((row) => row.errors.length).length,
    duplicateInvoiceNumbers: result.duplicateInvoiceNumbers.length,
  }])),
}, null, 2));
