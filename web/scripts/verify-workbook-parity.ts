/**
 * Read-only parity check between the client workbooks and PLU.
 *
 * Compares the cached results Excel/Sheets stored in each formula column with
 * what PLU stores or calculates, and labels each value as imported or calculated.
 * Writes counts and invoice numbers only: no names, salaries or customer details.
 *
 * Usage: npx tsx scripts/verify-workbook-parity.ts [output.json]
 */
import fs from "node:fs";
import path from "node:path";
import Decimal from "decimal.js";
import ExcelJS from "exceljs";
import postgres from "postgres";
import { calculateCompanyGateStatus, acceptanceBackendMultiplier, calculateAcceptancePayroll, calculateLivePayroll } from "../src/server/payroll/engine";

const ROOT = path.resolve(process.cwd(), "../../data/01 Master — Owner & Finance-20261129T172433Z-1-001/01 Master — Owner & Finance");
const FINANCE = path.join(ROOT, "P&L — Finance Operations — LIVE.xlsx");
const OWNER = path.join(ROOT, "P&L — Owner Finance & Payroll — LIVE.xlsx");
const OUTPUT = path.resolve(process.argv[2] ?? "../docs/finalization/workbook-parity.json");

function uncached(value: ExcelJS.CellValue) {
  return Boolean(value && typeof value === "object" && ("formula" in value || "sharedFormula" in value) && !("result" in value && (value as { result?: unknown }).result !== undefined));
}

function raw(value: ExcelJS.CellValue): unknown {
  if (value && typeof value === "object" && ("formula" in value || "sharedFormula" in value)) return (value as { result?: unknown }).result ?? null;
  if (value && typeof value === "object" && "result" in value) return (value as { result: unknown }).result;
  if (value && typeof value === "object" && "richText" in value) return (value as { richText: Array<{ text: string }> }).richText.map((part) => part.text).join("");
  if (value && typeof value === "object" && "text" in value) return (value as { text: string }).text;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return value;
}

function text(value: ExcelJS.CellValue) {
  const v = raw(value);
  if (v === null || v === undefined) return "";
  return String(v).trim();
}

function num(value: ExcelJS.CellValue): string | null {
  const v = raw(value);
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return new Decimal(v).toFixed();
  const s = String(v).trim();
  return /^-?\d+(\.\d+)?$/.test(s) ? new Decimal(s).toFixed() : null;
}

function sameNumber(a: string | null, b: string | null, tolerance = "0.005") {
  if (a === null || b === null) return a === b;
  return new Decimal(a).minus(b).abs().lte(tolerance);
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL ?? "postgresql://plu:plu-dev-password@localhost:5433/plu";
  const sql = postgres(databaseUrl, { max: 1 });
  const [org] = await sql<{ id: string }[]>`select app_organization_id('plu-dev') as id`;
  const report: Record<string, unknown> = { generatedAt: new Date().toISOString(), database: databaseUrl.replace(/\/\/[^@]+@/, "//***@"), sections: [] as unknown[] };
  const sections = report.sections as unknown[];

  const finance = new ExcelJS.Workbook();
  await finance.xlsx.readFile(FINANCE);
  for (const [sheetName, department] of [["Ossos Flowers Import — LIVE", "Flowers"], ["Ossos Events Import — LIVE", "Events"]] as const) {
    const sheet = finance.getWorksheet(sheetName)!;
    const stored = await sql<{ invoice_number: string; source_row: number; amount: string | null; dup: string | null; gp: string | null; status: string | null }[]>`
      select i.invoice_number, i.source_row, i.amount::text,
        (select c.result_numeric::text from current_calculations c where c.invoice_id = i.id and c.field_key = 'duplicate_count') dup,
        (select c.result_numeric::text from current_calculations c where c.invoice_id = i.id and c.field_key = 'calculated_gp') gp,
        (select c.result_text from current_calculations c where c.invoice_id = i.id and c.field_key = 'exception_status') status
      from sales_invoices i where i.organization_id = ${org.id} and i.department = ${department} and i.source_sheet = ${sheetName}`;
    const byRow = new Map(stored.map((row) => [row.source_row, row]));
    const result = { rows: 0, matchedRows: 0, amountWorkbook: new Decimal(0), amountStored: new Decimal(0), duplicateCount: { match: 0, mismatch: [] as string[] }, calculatedGp: { match: 0, mismatch: [] as string[], blankBoth: 0 }, status: { match: 0, mismatch: [] as string[] }, missingInPlu: [] as string[] };
    for (let r = 2; r <= sheet.rowCount; r += 1) {
      const row = sheet.getRow(r);
      const invoice = text(row.getCell(1).value);
      if (!invoice || invoice.startsWith("=") || invoice.includes("DUMMYFUNCTION")) continue;
      result.rows += 1;
      const amount = num(row.getCell(7).value);
      if (amount) result.amountWorkbook = result.amountWorkbook.plus(amount);
      const db = byRow.get(r);
      if (!db) { result.missingInPlu.push(invoice); continue; }
      result.matchedRows += 1;
      if (db.amount) result.amountStored = result.amountStored.plus(db.amount);
      const dup = num(row.getCell(11).value);
      if (sameNumber(dup, db.dup ? new Decimal(db.dup).toFixed() : null)) result.duplicateCount.match += 1; else result.duplicateCount.mismatch.push(`${invoice} (row ${r}): workbook ${dup ?? "blank"} vs PLU ${db.dup ?? "blank"}`);
      const gp = num(row.getCell(12).value);
      const gpDb = db.gp ? new Decimal(db.gp).toFixed() : null;
      if (gp === null && gpDb === null) result.calculatedGp.blankBoth += 1;
      if (sameNumber(gp, gpDb)) result.calculatedGp.match += 1; else result.calculatedGp.mismatch.push(`${invoice} (row ${r}): workbook ${gp ?? "blank"} vs PLU ${gpDb ?? "blank"}`);
      const status = text(row.getCell(13).value);
      if (status === (db.status ?? "")) result.status.match += 1; else result.status.mismatch.push(`${invoice} (row ${r}): workbook "${status}" vs PLU "${db.status ?? ""}"`);
    }
    sections.push({
      source: `P&L — Finance Operations — LIVE.xlsx › ${sheetName}`,
      equations: ["EQ-FIN-DUP-001 (K)", "EQ-FIN-GP-001 (L)", "EQ-FIN-STATUS-001 (M)"],
      provenance: { imported: "A–J, N, O (stored as imported)", calculated: "K, L, M recalculated by PLU's published equations; workbook values are cached results" },
      ...result,
      amountWorkbook: result.amountWorkbook.toFixed(4),
      amountStored: result.amountStored.toFixed(4),
      storedRowsNotInWorkbook: stored.length - result.matchedRows,
    });
  }

  const owner = new ExcelJS.Workbook();
  await owner.xlsx.readFile(OWNER);
  {
    const sheet = owner.getWorksheet("Owner Payroll — LIVE")!;
    const stored = await sql<{ source_row: number; final_payroll: string | null; payroll_status: string; owner_approval: string }[]>`
      select source_row, final_payroll::text, payroll_status, owner_approval from owner_payroll_rows where organization_id = ${org.id} and source_sheet = 'Owner Payroll — LIVE'`;
    const byRow = new Map(stored.map((row) => [row.source_row, row]));
    const out = { rows: 0, storedRows: stored.length, finalPayroll: { match: 0, mismatch: 0, workbookNotRecalculated: [] as number[] }, status: { match: 0, mismatch: 0, examples: [] as string[] }, ownerApproval: { match: 0, mismatch: 0, workbookNotRecalculated: 0 }, engineVsWorkbook: { match: 0, mismatch: 0 }, cachedStatusBlank: 0 };
    for (let r = 2; r <= Math.min(sheet.rowCount, 1000); r += 1) {
      const row = sheet.getRow(r);
      const employee = text(row.getCell(3).value);
      if (!employee) continue;
      out.rows += 1;
      const db = byRow.get(r);
      const finalWb = num(row.getCell(10).value);
      const statusWb = text(row.getCell(14).value);
      const approvalWb = text(row.getCell(13).value);
      if (!statusWb) out.cachedStatusBlank += 1;
      const engine = calculateLivePayroll({
        employeeName: employee, salaryPayable: num(row.getCell(5).value), approvedAdditions: num(row.getCell(6).value), approvedDeductions: num(row.getCell(7).value),
        salesVariablePay: num(row.getCell(8).value), backendBonus: num(row.getCell(9).value), monthLocked: text(row.getCell(11).value), incentiveVerified: text(row.getCell(12).value),
        transferDate: text(row.getCell(15).value) || null, transferReference: text(row.getCell(16).value) || null,
      });
      const finalUncached = uncached(row.getCell(10).value) && finalWb === null;
      if (engine.payrollStatus === statusWb && (finalUncached || sameNumber(engine.finalPayroll, finalWb))) out.engineVsWorkbook.match += 1; else out.engineVsWorkbook.mismatch += 1;
      if (!db) continue;
      if (finalUncached && db.final_payroll !== null) out.finalPayroll.workbookNotRecalculated.push(r);
      else if (sameNumber(db.final_payroll, finalWb)) out.finalPayroll.match += 1; else out.finalPayroll.mismatch += 1;
      if (db.payroll_status === statusWb) out.status.match += 1; else { out.status.mismatch += 1; if (out.status.examples.length < 5) out.status.examples.push(`row ${r}: workbook "${statusWb}" vs PLU "${db.payroll_status}"`); }
      if ((uncached(row.getCell(13).value) || row.getCell(13).value === null) && !approvalWb && db.owner_approval) out.ownerApproval.workbookNotRecalculated += 1;
      else if (db.owner_approval === approvalWb) out.ownerApproval.match += 1; else out.ownerApproval.mismatch += 1;
    }
    sections.push({
      source: "P&L — Owner Finance & Payroll — LIVE.xlsx › Owner Payroll — LIVE",
      equations: ["EQ-PAY-002 final payroll (J)", "EQ-PAY-003 owner approval (M)", "EQ-PAY-004 payroll status (N)"],
      provenance: { imported: "A–I, K, L, O, P, Q", calculated: "J, M, N by PLU's live payroll engine" },
      note: "Counts only. Individual payroll values are confidential and not written to this report.",
      ...out,
    });
  }

  {
    const sheet = owner.getWorksheet("Acceptance Test — Backend Payro")!;
    const cases: unknown[] = [];
    for (let r = 2; r <= sheet.rowCount; r += 1) {
      const row = sheet.getRow(r);
      const scenario = text(row.getCell(1).value);
      if (!scenario) continue;
      const score = num(row.getCell(2).value);
      const multiplier = score === null ? null : acceptanceBackendMultiplier(Number(score));
      const base = num(row.getCell(3).value);
      const bonus = multiplier === null || base === null ? null : new Decimal(base).mul(multiplier).toDecimalPlaces(2).toFixed(2);
      const calc = calculateAcceptancePayroll({
        salaryPayable: num(row.getCell(6).value), additions: num(row.getCell(7).value), deductions: num(row.getCell(8).value), salesVariable: num(row.getCell(9).value), backendBonus: bonus,
        monthLocked: text(row.getCell(10).value), incentiveVerified: text(row.getCell(11).value), ownerApproval: text(row.getCell(12).value), transferDate: text(row.getCell(13).value) || null, transferReference: text(row.getCell(14).value) || null,
      });
      cases.push({
        scenario,
        multiplier: { workbook: num(row.getCell(4).value), plu: multiplier === null ? null : String(multiplier), match: sameNumber(num(row.getCell(4).value), multiplier === null ? null : String(multiplier)) },
        backendBonus: { workbook: num(row.getCell(5).value), plu: bonus, match: sameNumber(num(row.getCell(5).value), bonus) },
        finalPayable: { workbook: num(row.getCell(15).value), plu: calc.finalPayable, match: sameNumber(num(row.getCell(15).value), calc.finalPayable) },
        status: { workbook: text(row.getCell(16).value), expected: text(row.getCell(17).value), plu: calc.status, match: calc.status === text(row.getCell(17).value) },
        workbookPass: text(row.getCell(18).value),
      });
    }
    sections.push({ source: "P&L — Owner Finance & Payroll — LIVE.xlsx › Acceptance Test — Backend Payro (hidden)", note: "Synthetic acceptance fixture. Uses the acceptance formula set (owner approval gate, ROUND 2), which differs from the live sheet (decision D17).", cases });
  }

  {
    const sheet = owner.getWorksheet("Acceptance Test — Full Company")!;
    const cases: unknown[] = [];
    for (let r = 2; r <= sheet.rowCount; r += 1) {
      const row = sheet.getRow(r);
      const stage = text(row.getCell(1).value);
      if (!stage || stage === "Control") continue;
      const plu = calculateCompanyGateStatus({ stage, managerGate: text(row.getCell(7).value), financeGate: text(row.getCell(8).value), monthLocked: text(row.getCell(9).value), incentiveVerified: text(row.getCell(10).value), ownerApproval: text(row.getCell(11).value) });
      const expectedVariable = num(row.getCell(5).value);
      const calculatedVariable = num(row.getCell(6).value);
      cases.push({ stage, row: r, expectedStatus: text(row.getCell(12).value), workbookStatus: text(row.getCell(13).value), plu, statusMatch: plu === text(row.getCell(12).value), variable: { expected: expectedVariable, workbook: calculatedVariable }, workbookPass: text(row.getCell(14).value) });
    }
    sections.push({ source: "P&L — Owner Finance & Payroll — LIVE.xlsx › Acceptance Test — Full Company (hidden)", note: "Synthetic gate cases. Variable pay amounts here are fixture inputs, not PLU calculations.", cases });
  }

  {
    const sheet = owner.getWorksheet("Owner Month-End — LIVE")!;
    const stored = await sql<{ source_row: number; target: string | null; revenue: string | null; achievement: string | null; variable: string | null }[]>`
      select source_row, target_egp::text target, verified_revenue_egp::text revenue, achievement_pct::text achievement, total_variable_pay_egp::text variable from owner_month_end_rows where organization_id = ${org.id}`;
    const byRow = new Map(stored.map((row) => [row.source_row, row]));
    const out = { rows: 0, storedRows: stored.length, target: 0, revenue: 0, variable: 0, achievementRecomputed: { match: 0, mismatch: 0, notComputable: 0 }, mismatches: [] as string[] };
    for (let r = 2; r <= Math.min(sheet.rowCount, 200); r += 1) {
      const row = sheet.getRow(r);
      if (!text(row.getCell(2).value)) continue;
      out.rows += 1;
      const db = byRow.get(r);
      if (!db) { out.mismatches.push(`row ${r} not stored`); continue; }
      if (sameNumber(db.target, num(row.getCell(3).value))) out.target += 1; else out.mismatches.push(`row ${r} target`);
      if (sameNumber(db.revenue, num(row.getCell(4).value))) out.revenue += 1; else out.mismatches.push(`row ${r} revenue`);
      if (sameNumber(db.variable, num(row.getCell(10).value))) out.variable += 1; else out.mismatches.push(`row ${r} variable pay`);
      const target = num(row.getCell(3).value);
      const revenue = num(row.getCell(4).value);
      const achievement = num(row.getCell(5).value);
      if (!target || !revenue || achievement === null || new Decimal(target).eq(0)) out.achievementRecomputed.notComputable += 1;
      else if (sameNumber(new Decimal(revenue).div(target).toFixed(6), achievement, "0.0001")) out.achievementRecomputed.match += 1;
      else out.achievementRecomputed.mismatch += 1;
    }
    sections.push({ source: "P&L — Owner Finance & Payroll — LIVE.xlsx › Owner Month-End — LIVE", provenance: { imported: "All columns are stored as imported source aggregates (value_provenance = imported_source)", calculated: "Achievement % is re-derived here as revenue ÷ target to check the workbook's own arithmetic" }, ...out });
  }

  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  fs.writeFileSync(OUTPUT, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, (key, value) => (Array.isArray(value) && value.length > 8 && typeof value[0] === "string" ? [...value.slice(0, 8), `… ${value.length - 8} more`] : value), 2));
  await sql.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
