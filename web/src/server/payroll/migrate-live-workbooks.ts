/**
 * Safe migration from the two LIVE Owner & Finance workbooks.
 *
 * - Imports Flowers/Events invoices (idempotent on org+department+invoice_number+source fingerprint; the sheet row is
 *   provenance only, so reordering or inserting workbook rows never updates the wrong invoice). Insert-only: a changed or
 *   repeated row is stored as a new copy and surfaces in Finance → Review queue → Duplicate resolution.
 * - Imports chocolate A–F and calculates G/H locally (never into invoice GP)
 * - Imports Owner Payroll roster shells (no invented salaries)
 * - Imports Owner Month-End historical source aggregates
 * - Quarantines ambiguous rows
 * - Acceptance-test sheets are never imported as production transactions
 *
 * Usage:
 *   npx tsx src/server/payroll/migrate-live-workbooks.ts --dry-run
 *   npx tsx src/server/payroll/migrate-live-workbooks.ts --commit
 */
import fs from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { appDatabaseUrl } from "../db";
import * as schema from "../db/schema";
import {
  chocolateSalesLines,
  employees,
  expectedInvoices,
  importQuarantineRows,
  ownerMonthEndRows,
  ownerPayrollRows,
  salesInvoices,
} from "../db/schema";
import { decideMatch, storedCopies } from "../finance/import-identity";
import { calculateLivePayroll, chocolateBoxesTraysRevenue, chocolateLineTotal } from "./engine";

const FINANCE_XLSX = path.resolve(
  process.cwd(),
  "../../data/01 Master — Owner & Finance-20261129T172433Z-1-001/01 Master — Owner & Finance/P&L — Finance Operations — LIVE.xlsx",
);
const OWNER_XLSX = path.resolve(
  process.cwd(),
  "../../data/01 Master — Owner & Finance-20261129T172433Z-1-001/01 Master — Owner & Finance/P&L — Owner Finance & Payroll — LIVE.xlsx",
);

type Counters = {
  eligible: number;
  imported: number;
  alreadyExisting: number;
  duplicates: number;
  quarantined: number;
  rejected: number;
};

function emptyCounters(): Counters {
  return { eligible: 0, imported: 0, alreadyExisting: 0, duplicates: 0, quarantined: 0, rejected: 0 };
}

function cellText(value: ExcelJS.CellValue): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "number") return String(value);
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed || trimmed.startsWith("=")) return null;
    return trimmed;
  }
  if (typeof value === "object" && value && "result" in value) {
    return cellText((value as { result: ExcelJS.CellValue }).result);
  }
  if (typeof value === "object" && value && "text" in value) {
    const text = String((value as { text: string }).text ?? "").trim();
    if (!text || text.startsWith("=") || text.includes("DUMMYFUNCTION") || text.includes("COMPUTED_VALUE")) return null;
    return text;
  }
  if (typeof value === "object" && value && "formula" in value) return null;
  return String(value);
}

function cellMoney(value: ExcelJS.CellValue): string | null {
  const text = cellText(value);
  if (text === null) return null;
  if (!/^-?\d+(\.\d+)?$/.test(text)) return null;
  return text;
}

function isDummySpill(value: ExcelJS.CellValue): boolean {
  if (typeof value === "string" && (value.includes("DUMMYFUNCTION") || value.includes("IMPORTRANGE") || value.startsWith("="))) {
    return true;
  }
  if (typeof value === "object" && value && "formula" in value) {
    const formula = String((value as { formula?: string }).formula ?? "");
    return formula.includes("DUMMYFUNCTION") || formula.includes("IMPORTRANGE") || formula.includes("COMPUTED_VALUE");
  }
  return false;
}

async function bindOrg(sqlClient: ReturnType<typeof postgres>) {
  const rows = await sqlClient<{ id: string }[]>`select app_organization_id('plu-dev') as id`;
  const id = rows[0]?.id;
  if (!id) throw new Error("plu-dev organization missing. Run migrations and seed first.");
  await sqlClient`select set_config('app.current_org', ${id}, false)`;
  return id;
}

function readInvoiceRow(row: ExcelJS.Row) {
  return {
    invoiceNumber: cellText(row.getCell(1).value),
    leadId: cellText(row.getCell(2).value),
    orderDate: cellText(row.getCell(3).value),
    subtotal: cellMoney(row.getCell(4).value),
    totalDiscount: cellMoney(row.getCell(5).value),
    deliveryCustomerCharge: cellMoney(row.getCell(6).value),
    amount: cellMoney(row.getCell(7).value),
    materialPackagingCost: cellMoney(row.getCell(8).value),
    osossProvisionalNetProfit: cellMoney(row.getCell(9).value),
    osossCustomerId: cellText(row.getCell(10).value),
    actualDeliveryExpense: cellMoney(row.getCell(14).value),
    otherDirectExpenses: cellMoney(row.getCell(15).value),
  };
}

type InvoicePreview = {
  sheet: string; row: number; department: string; invoiceNumber: string; leadId: string; orderDate: string; amount: string;
  storedCopies: number; action: string; reason: string;
};
const invoicePreview: InvoicePreview[] = [];

function reportLine(source: string, c: Counters, status: string) {
  return `| ${source} | ${c.eligible} | ${c.imported} | ${c.alreadyExisting} | ${c.duplicates} | ${c.quarantined} | ${c.rejected} | ${status} |`;
}

async function main() {
  const commit = process.argv.includes("--commit");
  const dryRun = !commit;
  const financePath = process.env.PLU_FINANCE_XLSX || FINANCE_XLSX;
  const ownerPath = process.env.PLU_OWNER_XLSX || OWNER_XLSX;
  if (!fs.existsSync(financePath)) throw new Error(`Missing finance workbook: ${financePath}`);
  if (!fs.existsSync(ownerPath)) throw new Error(`Missing owner workbook: ${ownerPath}`);

  const client = postgres(appDatabaseUrl(), { max: 1 });
  const db = drizzle(client, { schema });
  const orgId = await bindOrg(client);

  const reconciliation: string[] = [
    "| Source | Eligible Records | Imported | Already Existing | Duplicates | Quarantined | Rejected | Reconciliation Status |",
    "|---|---:|---:|---:|---:|---:|---:|---|",
  ];
  const financial: Array<{ metric: string; excel: string; crm: string; diff: string; explanation: string; status: string }> = [];

  const batch = { id: dryRun ? "dry-run" : crypto.randomUUID() };

  // --- Flowers / Events invoices ---
  const financeWb = new ExcelJS.Workbook();
  await financeWb.xlsx.readFile(financePath);
  for (const [sheetName, department] of [
    ["Ossos Flowers Import — LIVE", "Flowers"],
    ["Ossos Events Import — LIVE", "Events"],
  ] as const) {
    const sheet = financeWb.getWorksheet(sheetName);
    const counters = emptyCounters();
    let amountSum = 0;
    if (!sheet) {
      counters.rejected += 1;
      reconciliation.push(reportLine(`${sheetName}`, counters, "Missing sheet"));
      continue;
    }
    // Pass 1: read every eligible row so the matcher knows how often each invoice number occurs in the workbook.
    type SourceRow = { r: number; values: ReturnType<typeof readInvoiceRow> };
    const sourceRows: SourceRow[] = [];
    const occurrences = new Map<string, number>();
    const seen = new Set<string>();
    for (let r = 2; r <= sheet.rowCount; r += 1) {
      const row = sheet.getRow(r);
      const invoiceNumber = cellText(row.getCell(1).value);
      if (!invoiceNumber) continue;
      if (isDummySpill(row.getCell(1).value)) {
        counters.rejected += 1;
        continue;
      }
      counters.eligible += 1;
      const key = `${department}::${invoiceNumber}`;
      if (seen.has(key)) counters.duplicates += 1;
      seen.add(key);
      occurrences.set(invoiceNumber, (occurrences.get(invoiceNumber) ?? 0) + 1);
      const values = readInvoiceRow(row);
      if (values.amount) amountSum += Number(values.amount);
      sourceRows.push({ r, values });
    }

    // Pass 2: match by source fingerprint, never by sheet row. This script is insert-only: an unchanged row is skipped,
    // every other row is stored as a new copy with its provenance and lands in Duplicate Resolution if the number repeats.
    const consumed = new Set<string>();
    for (const { r, values } of sourceRows) {
      const copies = (await storedCopies(db, department, values.invoiceNumber!, orgId)).filter((copy) => !consumed.has(copy.id));
      const match = decideMatch(values, copies, occurrences.get(values.invoiceNumber!) ?? 1);
      if (match.action === "unchanged" && match.existing) {
        consumed.add(match.existing.id);
        counters.alreadyExisting += 1;
        if (!dryRun && !match.existing.sourceFingerprint) {
          await db.update(salesInvoices).set({ sourceFingerprint: match.fingerprint }).where(eq(salesInvoices.id, match.existing.id));
        }
        continue;
      }
      invoicePreview.push({
        sheet: sheetName,
        row: r,
        department,
        invoiceNumber: values.invoiceNumber!,
        leadId: values.leadId ?? "",
        orderDate: values.orderDate ?? "",
        amount: values.amount ?? "",
        storedCopies: copies.length,
        action: match.action === "revised" ? "new copy (differs from the single stored copy; stored separately, not updated)" : "new copy",
        reason: match.reason,
      });
      if (dryRun) {
        counters.imported += 1;
        continue;
      }
      const [inserted] = await db.insert(salesInvoices).values({
        organizationId: orgId,
        department,
        invoiceNumber: values.invoiceNumber!,
        leadId: values.leadId,
        orderDate: values.orderDate,
        subtotal: values.subtotal,
        totalDiscount: values.totalDiscount,
        deliveryCustomerCharge: values.deliveryCustomerCharge,
        amount: values.amount,
        materialPackagingCost: values.materialPackagingCost,
        osossProvisionalNetProfit: values.osossProvisionalNetProfit,
        osossCustomerId: values.osossCustomerId,
        actualDeliveryExpense: values.actualDeliveryExpense,
        otherDirectExpenses: values.otherDirectExpenses,
        importBatchId: null,
        sourceSheet: sheetName,
        sourceRow: r,
        sourceSystem: "ososs-live-xlsx",
        sourceFingerprint: match.fingerprint,
        sourceImportedAt: new Date(),
      }).returning({ id: salesInvoices.id });
      if (inserted) consumed.add(inserted.id);
      counters.imported += 1;
    }
    financial.push({
      metric: `${department} invoice amount sum`,
      excel: amountSum.toFixed(4),
      crm: dryRun ? "(dry-run)" : "see post-import",
      diff: dryRun ? "n/a" : "pending",
      explanation: "Sum of imported amount column G for eligible non-formula rows",
      status: dryRun ? "Dry run" : "Imported",
    });
    reconciliation.push(reportLine(sheetName, counters, counters.rejected ? "Partial" : "OK"));
  }

  // --- Chocolate lines ---
  {
    const sheet = financeWb.getWorksheet("Ososs Chocolate Import — LIVE");
    const counters = emptyCounters();
    if (sheet) {
      for (let r = 2; r <= Math.min(sheet.rowCount, 6000); r += 1) {
        const row = sheet.getRow(r);
        const invoiceNumber = cellText(row.getCell(1).value);
        const productName = cellText(row.getCell(3).value) ?? "";
        if (!invoiceNumber || !productName) continue;
        if (isDummySpill(row.getCell(1).value)) {
          counters.rejected += 1;
          continue;
        }
        counters.eligible += 1;
        const quantity = cellMoney(row.getCell(4).value);
        const netSales = cellMoney(row.getCell(5).value);
        const externalLineKey = `live-choc-${r}`;
        const existing = await db
          .select({ id: chocolateSalesLines.id })
          .from(chocolateSalesLines)
          .where(
            and(
              eq(chocolateSalesLines.organizationId, orgId),
              eq(chocolateSalesLines.department, "Chocolate"),
              eq(chocolateSalesLines.invoiceNumber, invoiceNumber),
              eq(chocolateSalesLines.externalLineKey, externalLineKey),
            ),
          )
          .limit(1);
        if (existing.length) {
          counters.alreadyExisting += 1;
          continue;
        }
        if (dryRun) {
          counters.imported += 1;
          continue;
        }
        await db.insert(chocolateSalesLines).values({
          organizationId: orgId,
          department: "Chocolate",
          invoiceNumber,
          leadReference: cellText(row.getCell(2).value),
          productName,
          quantity,
          netSales,
          salesperson: cellText(row.getCell(6).value) ?? "",
          lineTotal: chocolateLineTotal(quantity, netSales),
          boxesTraysRevenue: chocolateBoxesTraysRevenue(productName, quantity, netSales),
          externalLineKey,
          importBatchId: null,
          sourceSheet: "Ososs Chocolate Import — LIVE",
          sourceRow: r,
        });
        counters.imported += 1;
      }
    }
    reconciliation.push(reportLine("Ososs Chocolate Import — LIVE", counters, "OK — G/H calculated locally, not invoice GP"));
  }

  // --- Missing invoice control cached fallbacks (only when IMPORTRANGE fallback values exist) ---
  {
    const sheet = financeWb.getWorksheet("Missing Invoice Control — LIVE");
    const counters = emptyCounters();
    if (sheet) {
      for (let r = 5; r <= Math.min(sheet.rowCount, 1513); r += 1) {
        const row = sheet.getRow(r);
        const invoice = cellText(row.getCell(1).value);
        const department = cellText(row.getCell(3).value);
        if (!invoice || !department) continue;
        // Prefer cached IFERROR fallback results already resolved by Excel when present as plain values.
        if (isDummySpill(row.getCell(1).value) && !cellText(row.getCell(1).value)) {
          counters.rejected += 1;
          if (!dryRun) {
            await db.insert(importQuarantineRows).values({
              organizationId: orgId,
              importBatchId: null,
              sourceWorkbook: "P&L — Finance Operations — LIVE.xlsx",
              sourceSheet: "Missing Invoice Control — LIVE",
              sourceRow: r,
              entityHint: "expected_invoice",
              payload: { note: "External IMPORTRANGE without recoverable local value" },
              reason: "Missing Invoice Control depends on external Google sheet (D16).",
            });
            counters.quarantined += 1;
          } else {
            counters.quarantined += 1;
          }
          continue;
        }
        counters.eligible += 1;
        const existing = await db
          .select({ id: expectedInvoices.id })
          .from(expectedInvoices)
          .where(
            and(
              eq(expectedInvoices.organizationId, orgId),
              eq(expectedInvoices.department, department),
              eq(expectedInvoices.expectedReference, invoice),
            ),
          )
          .limit(1);
        if (existing.length) {
          counters.alreadyExisting += 1;
          continue;
        }
        if (dryRun) {
          counters.imported += 1;
          continue;
        }
        await db.insert(expectedInvoices).values({
          organizationId: orgId,
          department,
          expectedReference: invoice,
          leadReference: cellText(row.getCell(2).value),
          salesperson: cellText(row.getCell(4).value) ?? "",
          expectedAmount: cellMoney(row.getCell(5).value),
          managerApprovalReference: cellText(row.getCell(6).value),
          importedMatchCount: cellMoney(row.getCell(7).value) ? Number(cellMoney(row.getCell(7).value)) : null,
          sourceSystem: "missing-invoice-control-live",
          sourceSheet: "Missing Invoice Control — LIVE",
          sourceRow: r,
        });
        counters.imported += 1;
      }
    }
    reconciliation.push(reportLine("Missing Invoice Control — LIVE", counters, "External rows quarantined when unrecovered"));
  }

  // --- Owner payroll roster (no invented salaries) ---
  const ownerWb = new ExcelJS.Workbook();
  await ownerWb.xlsx.readFile(ownerPath);
  {
    const sheet = ownerWb.getWorksheet("Owner Payroll — LIVE");
    const counters = emptyCounters();
    const employeeNames = new Set<string>();
    if (sheet) {
      let lastMonth: string | null = null;
      for (let r = 2; r <= Math.min(sheet.rowCount, 1000); r += 1) {
        const row = sheet.getRow(r);
        const employeeName = cellText(row.getCell(3).value);
        if (!employeeName) continue;
        const monthRaw: string | null = cellText(row.getCell(1).value) ?? lastMonth;
        if (monthRaw) lastMonth = monthRaw;
        const periodMonth = monthRaw;
        const department = cellText(row.getCell(2).value) ?? "";
        const roleLabel = cellText(row.getCell(4).value) ?? "";
        if (!periodMonth) {
          counters.quarantined += 1;
          if (!dryRun) {
            await db.insert(importQuarantineRows).values({
              organizationId: orgId,
              importBatchId: null,
              sourceWorkbook: "P&L — Owner Finance & Payroll — LIVE.xlsx",
              sourceSheet: "Owner Payroll — LIVE",
              sourceRow: r,
              entityHint: "owner_payroll_rows",
              payload: { employeeName, department },
              reason: "Payroll month could not be resolved (array spill on first row).",
            });
          }
          continue;
        }
        counters.eligible += 1;
        employeeNames.add(employeeName);

        // Ensure employee master exists (name only; no fabricated salary).
        if (!dryRun) {
          const [foundEmp] = await db
            .select()
            .from(employees)
            .where(and(eq(employees.organizationId, orgId), eq(employees.displayName, employeeName)))
            .limit(1);
          if (!foundEmp) {
            await db.insert(employees).values({
              organizationId: orgId,
              displayName: employeeName,
              confidential: true,
            });
          }
        }

        const salaryPayable = cellMoney(row.getCell(5).value);
        const approvedAdditions = cellMoney(row.getCell(6).value);
        const approvedDeductions = cellMoney(row.getCell(7).value);
        // H/I/K/L are positional Excel copies from Import — Payroll Source (D18). Do not invent; store only plain recovered values.
        const salesVariablePay = cellMoney(row.getCell(8).value);
        const backendBonus = cellMoney(row.getCell(9).value);
        const monthLocked = cellText(row.getCell(11).value) ?? "";
        const incentiveVerified = cellText(row.getCell(12).value) ?? "";
        const transferDate = cellText(row.getCell(15).value);
        const transferReference = cellText(row.getCell(16).value) ?? "";
        const notes = cellText(row.getCell(17).value) ?? "";
        const calc = calculateLivePayroll({
          employeeName,
          salaryPayable,
          approvedAdditions,
          approvedDeductions,
          salesVariablePay,
          backendBonus,
          monthLocked,
          incentiveVerified,
          transferDate,
          transferReference,
        });

        const existing = await db
          .select({ id: ownerPayrollRows.id })
          .from(ownerPayrollRows)
          .where(
            and(
              eq(ownerPayrollRows.organizationId, orgId),
              eq(ownerPayrollRows.periodMonth, periodMonth),
              eq(ownerPayrollRows.department, department),
              eq(ownerPayrollRows.employeeName, employeeName),
            ),
          )
          .limit(1);
        if (existing.length) {
          counters.alreadyExisting += 1;
          continue;
        }
        if (dryRun) {
          counters.imported += 1;
          continue;
        }
        const [emp] = await db
          .select()
          .from(employees)
          .where(and(eq(employees.organizationId, orgId), eq(employees.displayName, employeeName)))
          .limit(1);
        await db.insert(ownerPayrollRows).values({
          organizationId: orgId,
          employeeId: emp?.id,
          periodMonth,
          department,
          employeeName,
          roleLabel,
          salaryPayable,
          approvedAdditions,
          approvedDeductions,
          salesVariablePay,
          backendBonus,
          finalPayroll: calc.finalPayroll,
          monthLocked,
          incentiveVerified,
          ownerApproval: calc.ownerApproval,
          payrollStatus: calc.payrollStatus,
          transferDate,
          transferReference,
          notes,
          sourceWorkbook: "P&L — Owner Finance & Payroll — LIVE.xlsx",
          sourceSheet: "Owner Payroll — LIVE",
          sourceRow: r,
          importBatchId: null,
          validationStatus: salaryPayable ? "valid" : "shell_no_salary",
        });
        counters.imported += 1;
      }
    }
    reconciliation.push(
      reportLine(
        "Owner Payroll — LIVE",
        counters,
        `Roster only where salaries blank; ${employeeNames.size} distinct employees. Acceptance sheets excluded.`,
      ),
    );
  }

  // --- Owner month-end historical aggregates ---
  {
    const sheet = ownerWb.getWorksheet("Owner Month-End — LIVE");
    const counters = emptyCounters();
    let lastMonth: string | null = null;
    if (sheet) {
      for (let r = 2; r <= Math.min(sheet.rowCount, 200); r += 1) {
        const row = sheet.getRow(r);
        const department = cellText(row.getCell(2).value);
        if (!department) continue;
        const monthRaw: string | null = cellText(row.getCell(1).value) ?? lastMonth;
        if (monthRaw) lastMonth = monthRaw;
        if (!monthRaw) {
          counters.quarantined += 1;
          continue;
        }
        counters.eligible += 1;
        const controlStatus = cellText(row.getCell(14).value) ?? "";
        const monthLocked = controlStatus.toLowerCase().includes("locked") ? "Yes" : controlStatus.startsWith("Yes") ? "Yes" : "No";
        const existing = await db
          .select({ id: ownerMonthEndRows.id })
          .from(ownerMonthEndRows)
          .where(
            and(
              eq(ownerMonthEndRows.organizationId, orgId),
              eq(ownerMonthEndRows.periodMonth, monthRaw),
              eq(ownerMonthEndRows.department, department),
            ),
          )
          .limit(1);
        if (existing.length) {
          counters.alreadyExisting += 1;
          continue;
        }
        if (dryRun) {
          counters.imported += 1;
          continue;
        }
        await db.insert(ownerMonthEndRows).values({
          organizationId: orgId,
          periodMonth: monthRaw,
          department,
          targetEgp: cellMoney(row.getCell(3).value),
          verifiedRevenueEgp: cellMoney(row.getCell(4).value),
          achievementPct: cellMoney(row.getCell(5).value),
          commissionableGpEgp: cellMoney(row.getCell(6).value),
          kpiScorePct: cellMoney(row.getCell(7).value),
          kpiRewardEgp: cellMoney(row.getCell(8).value),
          salesCommissionEgp: cellMoney(row.getCell(9).value),
          totalVariablePayEgp: cellMoney(row.getCell(10).value),
          postIncentiveNetProfitEgp: cellMoney(row.getCell(11).value),
          postIncentiveMarginPct: cellMoney(row.getCell(12).value),
          ownerApprovedSource: cellText(row.getCell(13).value) ?? "",
          controlStatus,
          monthLocked,
          sourceWorkbook: "P&L — Owner Finance & Payroll — LIVE.xlsx",
          sourceSheet: "Owner Month-End — LIVE",
          sourceRow: r,
          importBatchId: null,
          valueProvenance: "imported_source",
        });
        counters.imported += 1;
      }
    }
    reconciliation.push(reportLine("Owner Month-End — LIVE", counters, "Historical aggregates preserved as source values"));
  }

  // Explicitly excluded sources
  reconciliation.push(
    reportLine("Acceptance Test — Backend Payro", emptyCounters(), "Excluded — synthetic acceptance fixture"),
  );
  reconciliation.push(
    reportLine("Acceptance Test — Full Company", emptyCounters(), "Excluded — synthetic acceptance fixture"),
  );
  reconciliation.push(
    reportLine("Import — Payroll Source / Month-End Source", emptyCounters(), "Excluded — external IMPORTRANGE cache (D16)"),
  );
  reconciliation.push(
    reportLine("Finance Signoff — LIVE spill", emptyCounters(), "Partial — app uses explicit approvals; Google spill not imported"),
  );

  if (!dryRun) {
    const [inv] = await db
      .select({
        count: sql<number>`count(*)::int`,
        amount: sql<string>`coalesce(sum(${salesInvoices.amount}),0)::text`,
      })
      .from(salesInvoices)
      .where(eq(salesInvoices.organizationId, orgId));
    financial.push({
      metric: "CRM sales_invoices count",
      excel: "444 eligible Flowers+Events",
      crm: String(inv?.count ?? 0),
      diff: String((inv?.count ?? 0) - 444),
      explanation: "Flowers 427 + Events 17 from LIVE workbook",
      status: (inv?.count ?? 0) >= 444 ? "OK" : "Review",
    });
    financial.push({
      metric: "CRM sales_invoices amount sum",
      excel: "2097364.0500 (1273356.05 + 824008)",
      crm: inv?.amount ?? "0",
      diff: "see explanation",
      explanation: "Compare only eligible imported amounts; blank costs do not invent GP",
      status: "Compare",
    });
  }

  const outDir = path.resolve(process.cwd(), "../docs");
  const reportPath = path.join(outDir, "LIVE_WORKBOOK_MIGRATION_REPORT.md");
  const financialTable = [
    "| Metric | Excel Source Value | CRM Value | Difference | Explanation | Status |",
    "|---|---:|---:|---:|---|---|",
    ...financial.map(
      (row) => `| ${row.metric} | ${row.excel} | ${row.crm} | ${row.diff} | ${row.explanation} | ${row.status} |`,
    ),
  ];
  const body = [
    `# LIVE workbook migration report`,
    ``,
    `Generated: ${new Date().toISOString()}`,
    `Mode: ${dryRun ? "dry-run" : "commit"}`,
    `Organization: plu-dev (${orgId})`,
    `Batch: ${batch.id}`,
    ``,
    `## Record reconciliation`,
    ``,
    ...reconciliation,
    ``,
    `## Financial reconciliation`,
    ``,
    ...financialTable,
    ``,
    `## Invoice rows that would be ${dryRun ? "inserted" : "inserted (committed)"}`,
    ``,
    invoicePreview.length === 0 ? `None — every eligible workbook row already has an identical stored copy.` : `| Sheet | Row | Department | Invoice | Lead ID | Order date | Amount | Stored copies | Action | Why |`,
    ...(invoicePreview.length === 0 ? [] : [`|---|---:|---|---|---|---|---:|---:|---|---|`]),
    ...invoicePreview.map((row) => `| ${row.sheet} | ${row.row} | ${row.department} | ${row.invoiceNumber} | ${row.leadId} | ${row.orderDate} | ${row.amount} | ${row.storedCopies} | ${row.action} | ${row.reason} |`),
    ``,
    `## Notes`,
    ``,
    `- Acceptance test sheets were not imported as production data.`,
    `- Payroll salaries were not invented; blank salary shells keep status SALARY PAYABLE MISSING.`,
    `- Live payroll formulas (EQ-PAY-002/003/004) are authoritative. Acceptance formulas remain test-only (D17).`,
    `- Payroll variable/lock fields are keyed by month+department+employee, not Excel row position (D18 fix).`,
    `- Chocolate line totals are calculated for the chocolate module only and are not added to invoice GP.`,
    `- Finance Signoff Google spill and external IMPORTRANGE tabs remain blocked by D16 where unrecovered.`,
    `- Invoice rows match on department + invoice number + source fingerprint (sha256 of the Ossos columns A–J). The sheet row is stored as provenance only.`,
    `- Repeated invoice numbers are stored as separate copies; approval stays blocked until Finance resolves them in Duplicate resolution.`,
    ``,
  ].join("\n");
  fs.writeFileSync(reportPath, body, "utf8");
  console.log(body);
  console.log(`\nWrote ${reportPath}`);
  await client.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
