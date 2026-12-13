import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import ExcelJS from "exceljs";

const sourceRoot = resolve(process.argv[2] ?? "../../data");
const output = resolve(process.argv[3] ?? "../docs/WORKBOOK_DIRECT_AUDIT.json");

function filesUnder(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
    const file = join(dir, item.name);
    return item.isDirectory() ? filesUnder(file) : [file];
  });
}

function sourceClass(file) {
  const name = basename(file);
  if (/^(ARCHIVE|BACKUP|PRE-REPAIR|RECOVERY SNAPSHOT)/i.test(name)) return "archive";
  if (/^(TEST|SANDBOX|DO NOT USE|Copy of)|TEST COPY|Dummy Order/i.test(name)) return "test-or-duplicate";
  if (/TEMPLATE/i.test(name)) return "template";
  return "current";
}

const report = [];
for (const file of filesUnder(sourceRoot).filter((file) => /\.xlsx$/i.test(file)).sort()) {
  const workbook = new ExcelJS.Workbook();
  const entry = {
    path: file.slice(sourceRoot.length + 1),
    class: sourceClass(file),
    sha256: createHash("sha256").update(readFileSync(file)).digest("hex"),
    sheets: [],
  };
  try {
    await workbook.xlsx.readFile(file);
    for (const sheet of workbook.worksheets) {
      let formulas = 0;
      let populatedRows = 0;
      const candidateHeaders = [];
      sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
        let populated = false;
        const texts = [];
        row.eachCell({ includeEmpty: false }, (cell) => {
          populated = true;
          if (cell.type === ExcelJS.ValueType.Formula) formulas += 1;
          if (rowNumber <= 10 && typeof cell.value === "string" && cell.value.trim()) {
            texts.push(cell.value.trim().slice(0, 100));
          }
        });
        if (populated) populatedRows += 1;
        if (rowNumber <= 10 && texts.length >= 3) candidateHeaders.push({ row: rowNumber, labels: texts.slice(0, 35) });
      });
      entry.sheets.push({
        name: sheet.name,
        state: sheet.state,
        rows: sheet.rowCount,
        populatedRows,
        columns: sheet.columnCount,
        formulaCells: formulas,
        candidateHeaders: candidateHeaders.slice(0, 2),
      });
    }
  } catch (error) {
    entry.error = error instanceof Error ? error.message : String(error);
  }
  report.push(entry);
}
writeFileSync(output, JSON.stringify({ generatedAt: new Date().toISOString(), sourceRoot, files: report }, null, 2));
console.log(JSON.stringify({ output, files: report.length, current: report.filter((file) => file.class === "current").length, unreadable: report.filter((file) => file.error).length }));
