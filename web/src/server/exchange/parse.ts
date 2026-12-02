import ExcelJS from "exceljs";
import { EXCHANGE_COLUMN_LIMIT, EXCHANGE_ROW_LIMIT } from "./contracts";

export type SourceCell = { text: string | null; numFmt?: string; number?: number };

export type SourceTable = {
  sheets: string[];
  rows: SourceCell[][];
  error?: string;
};

export function parseCsv(text: string): string[][] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else quoted = false;
      } else cell += char;
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (char !== "\r") cell += char;
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export async function readSourceTable(
  buffer: Buffer,
  format: "xlsx" | "csv",
  worksheet: string,
  headerRow: number,
): Promise<SourceTable> {
  if (format === "csv") {
    const table = parseCsv(buffer.toString("utf8")).map((row) => row.map((text) => ({ text: text.trim() === "" ? null : text.trim() })));
    return limitTable({ sheets: [], rows: table.slice(Math.max(0, headerRow - 1)) });
  }
  if (buffer.includes(Buffer.from("vbaProject"))) {
    return { sheets: [], rows: [], error: "Macro-enabled workbooks are not accepted." };
  }
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  } catch {
    return { sheets: [], rows: [], error: "The workbook could not be read. Upload an .xlsx file." };
  }
  const sheets = workbook.worksheets.map((sheet) => sheet.name);
  const sheet = worksheet ? workbook.getWorksheet(worksheet) : workbook.worksheets[0];
  if (!sheet) return { sheets, rows: [], error: worksheet ? `Worksheet “${worksheet}” was not found.` : "The workbook has no worksheet." };
  const rows: SourceCell[][] = [];
  for (let rowNumber = headerRow; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const source = sheet.getRow(rowNumber);
    const cells: SourceCell[] = [];
    let width = 0;
    source.eachCell({ includeEmpty: false }, (_cell, column) => {
      width = Math.max(width, column);
    });
    if (width > EXCHANGE_COLUMN_LIMIT) return { sheets, rows: [], error: `A worksheet has more than ${EXCHANGE_COLUMN_LIMIT} columns.` };
    for (let column = 1; column <= width; column += 1) {
      const read = readCell(source.getCell(column));
      if (read.error) return { sheets, rows: [], error: `Row ${rowNumber}: ${read.error}` };
      cells.push({ text: read.text, numFmt: read.numFmt, number: read.number });
    }
    rows.push(cells);
  }
  return limitTable({ sheets, rows });
}

function limitTable(table: SourceTable): SourceTable {
  if (table.rows.length > EXCHANGE_ROW_LIMIT) {
    return { ...table, rows: [], error: `The file has more than ${EXCHANGE_ROW_LIMIT} rows.` };
  }
  return table;
}

function readCell(cell: ExcelJS.Cell): { text: string | null; numFmt?: string; number?: number; error?: string } {
  const value = cell.value;
  if (value && typeof value === "object" && "formula" in value) {
    const formula = String((value as { formula: string }).formula);
    if (formula.includes("[") || /https?:/i.test(formula)) return { text: null, error: "External spreadsheet references are not accepted." };
    return { text: null, error: "Spreadsheet formulas are not imported." };
  }
  if (value === null || value === undefined || value === "") return { text: null, numFmt: cell.numFmt };
  if (value instanceof Date) return { text: value.toISOString().slice(0, 10), numFmt: cell.numFmt };
  if (typeof value === "number") {
    if (cell.numFmt && /[dy]/i.test(cell.numFmt) && !cell.numFmt.includes("%")) {
      return { text: excelSerialDate(value), numFmt: cell.numFmt };
    }
    return { text: String(value), numFmt: cell.numFmt, number: value };
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    return { text: trimmed === "" ? null : trimmed, numFmt: cell.numFmt };
  }
  if (typeof value === "boolean") return { text: value ? "true" : "false", numFmt: cell.numFmt };
  if (typeof value === "object" && value && "text" in value) return { text: String(value.text).trim() || null, numFmt: cell.numFmt };
  if (typeof value === "object" && value && "result" in value) {
    return readCell({ value: (value as { result: ExcelJS.CellValue }).result, numFmt: cell.numFmt } as ExcelJS.Cell);
  }
  return { text: String(value), numFmt: cell.numFmt };
}

function excelSerialDate(serial: number) {
  const epoch = Date.UTC(1899, 11, 30);
  return new Date(epoch + serial * 86400000).toISOString().slice(0, 10);
}
