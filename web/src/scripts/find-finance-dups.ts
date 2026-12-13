import ExcelJS from "exceljs";
import path from "path";

const file = path.resolve(
  "c:/Users/Abdallah/Downloads/flower/data/01 Master — Owner & Finance-20261129T172433Z-1-001/01 Master — Owner & Finance/P&L — Finance Operations — LIVE.xlsx",
);

function cellText(value: ExcelJS.CellValue): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "object" && value !== null && "formula" in value) {
    const formula = String((value as { formula?: string }).formula ?? "");
    if (formula.includes("DUMMYFUNCTION")) return null;
    const result = (value as { result?: ExcelJS.CellValue }).result;
    return cellText(result ?? null);
  }
  if (typeof value === "object" && value !== null && "text" in value) {
    const text = String((value as { text: string }).text).trim();
    return text || null;
  }
  const text = String(value).trim();
  return text || null;
}

async function main() {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  for (const [sheetName, department] of [
    ["Ossos Flowers Import — LIVE", "Flowers"],
    ["Ossos Events Import — LIVE", "Events"],
  ] as const) {
    const sheet = wb.getWorksheet(sheetName);
    if (!sheet) {
      console.log({ sheetName, missing: true });
      continue;
    }
    const seen = new Map<string, number>();
    const dups: Array<Record<string, unknown>> = [];
    let eligible = 0;
    for (let r = 2; r <= sheet.rowCount; r += 1) {
      const invoice = cellText(sheet.getRow(r).getCell(1).value);
      if (!invoice) continue;
      eligible += 1;
      const key = `${department}::${invoice}`;
      if (seen.has(key)) {
        dups.push({
          department,
          invoice,
          firstRow: seen.get(key),
          dupRow: r,
          amount: cellText(sheet.getRow(r).getCell(7).value),
        });
      } else {
        seen.set(key, r);
      }
    }
    console.log(JSON.stringify({ sheetName, eligible, unique: seen.size, duplicates: dups }, null, 2));
  }

  const miss = wb.getWorksheet("Missing Invoice Control — LIVE");
  const seenE = new Map<string, number>();
  let eligible = 0;
  const inFileDups: string[] = [];
  if (miss) {
    for (let r = 2; r <= miss.rowCount; r += 1) {
      const department = cellText(miss.getRow(r).getCell(1).value);
      const reference = cellText(miss.getRow(r).getCell(2).value);
      if (!department || !reference) continue;
      eligible += 1;
      const key = `${department}::${reference}`;
      if (seenE.has(key)) inFileDups.push(key);
      else seenE.set(key, r);
    }
  }
  console.log(JSON.stringify({ missingEligible: eligible, uniqueExpected: seenE.size, inFileDupKeys: inFileDups }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
