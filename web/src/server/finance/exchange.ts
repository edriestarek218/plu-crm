import { and, eq, sql } from "drizzle-orm";
import type { Session } from "../access";
import { chocolateSalesLines, expectedInvoices, salesInvoices } from "../db/schema";
import { chocolateBoxesTraysRevenue, chocolateLineTotal } from "../payroll/engine";
import type { SourceCell } from "../exchange/parse";
import { currentDb } from "../tenant";

type Mapping = { sourceHeader: string; fieldKey: string; required: boolean };
type Profile = { datasetKey: string; headerRow: number; identityFields: string[]; defaults: Record<string, string>; importMode: string };
export type PreparedFinance = { sourceRow: number; values: Record<string, string | null>; action: string; reason: string; matchId: string | null; matchCount: number };

const DECIMAL = new Set(["quantity", "net_sales", "expected_amount"]);

function decimal(raw: string | null) {
  if (raw === null || raw.trim() === "") return { value: null as string | null };
  if (!/^-?\d+(\.\d+)?$/.test(raw.trim())) return { error: "Enter a number, or leave the cell blank." };
  return { value: raw.trim() };
}

export async function prepareFinanceRows(profile: Profile, mappings: Mapping[], table: SourceCell[][]): Promise<PreparedFinance[]> {
  if (table.length === 0) return [];
  const headers = table[0].map((cell) => cell.text ?? "");
  const prepared: PreparedFinance[] = [];
  const seen = new Map<string, number>();
  for (let index = 1; index < table.length; index += 1) {
    const source = table[index];
    if (source.every((cell) => cell.text === null)) continue;
    const values: Record<string, string | null> = { ...profile.defaults };
    const problems: string[] = [];
    for (const mapping of mappings) {
      const column = headers.indexOf(mapping.sourceHeader);
      const cell = column >= 0 ? source[column] : undefined;
      const text = cell?.text ?? null;
      if (DECIMAL.has(mapping.fieldKey)) {
        const parsed = decimal(text);
        if (parsed.error) problems.push(`${mapping.sourceHeader}: ${parsed.error}`);
        else values[mapping.fieldKey] = parsed.value ?? null;
      } else if (text !== null) values[mapping.fieldKey] = text;
      if (mapping.required && !values[mapping.fieldKey]) problems.push(`${mapping.sourceHeader} is required.`);
    }
    if (!values.external_line_key && profile.datasetKey === "chocolate_sales_line") values.external_line_key = String(index + profile.headerRow);
    if (!values.department && profile.datasetKey === "chocolate_sales_line") values.department = "Chocolate";
    for (const key of profile.identityFields) if (!values[key]) problems.push(`${key} is required to identify the record.`);
    const identity = profile.identityFields.map((key) => values[key] ?? "").join("\u0000");
    seen.set(identity, (seen.get(identity) ?? 0) + 1);
    const matches = problems.length ? [] : await matchFinance(profile.datasetKey, values);
    let action = matches.length > 1 ? "ambiguous" : matches.length === 1 ? "update" : "create";
    if ((seen.get(identity) ?? 0) > 1) action = "duplicate";
    if (problems.length) action = "reject";
    prepared.push({
      sourceRow: index + profile.headerRow,
      values,
      action,
      reason: problems[0] ?? (action === "duplicate" ? "This identity appears more than once in the file." : action === "ambiguous" ? "More than one stored record matches this identity." : ""),
      matchId: matches.length === 1 ? matches[0] : null,
      matchCount: matches.length,
    });
  }
  return prepared;
}

async function matchFinance(datasetKey: string, values: Record<string, string | null>) {
  if (datasetKey === "chocolate_sales_line") {
    const rows = await currentDb().select({ id: chocolateSalesLines.id }).from(chocolateSalesLines).where(and(
      eq(chocolateSalesLines.department, values.department || "Chocolate"),
      eq(chocolateSalesLines.invoiceNumber, values.invoice_number ?? ""),
      eq(chocolateSalesLines.externalLineKey, values.external_line_key ?? ""),
    ));
    return rows.map((row) => row.id);
  }
  const rows = await currentDb().select({ id: expectedInvoices.id }).from(expectedInvoices).where(and(
    eq(expectedInvoices.department, values.department ?? ""),
    eq(expectedInvoices.expectedReference, values.expected_reference ?? ""),
  ));
  return rows.map((row) => row.id);
}

export async function writeFinanceRow(_session: Session, datasetKey: string, values: Record<string, string | null>, action: string) {
  if (datasetKey === "chocolate_sales_line") return writeChocolate(values, action);
  return writeExpected(values, action);
}

async function writeChocolate(values: Record<string, string | null>, action: string) {
  const department = values.department || "Chocolate";
  const invoiceNumber = values.invoice_number ?? "";
  const externalLineKey = values.external_line_key ?? "";
  const [header] = await currentDb().select({ id: salesInvoices.id }).from(salesInvoices).where(and(eq(salesInvoices.department, department), eq(salesInvoices.invoiceNumber, invoiceNumber))).limit(1);
  const quantity = values.quantity ?? null;
  const netSales = values.net_sales ?? null;
  const productName = values.product_name ?? "";
  const stored = {
    department,
    invoiceNumber,
    salesInvoiceId: header?.id ?? null,
    leadReference: values.lead_id ?? null,
    productName,
    quantity,
    netSales,
    salesperson: values.salesperson ?? "",
    lineTotal: chocolateLineTotal(quantity, netSales),
    boxesTraysRevenue: chocolateBoxesTraysRevenue(productName, quantity, netSales),
    externalLineKey,
    sourceSheet: "Ososs Chocolate Import — LIVE",
    updatedAt: new Date(),
  };
  if (action === "update") {
    const [updated] = await currentDb().update(chocolateSalesLines).set({ ...stored, recordVersion: sql`${chocolateSalesLines.recordVersion} + 1` }).where(and(
      eq(chocolateSalesLines.department, department),
      eq(chocolateSalesLines.invoiceNumber, invoiceNumber),
      eq(chocolateSalesLines.externalLineKey, externalLineKey),
    )).returning({ id: chocolateSalesLines.id });
    if (updated) return updated.id;
  }
  const [created] = await currentDb().insert(chocolateSalesLines).values(stored).returning({ id: chocolateSalesLines.id });
  return created.id;
}

async function writeExpected(values: Record<string, string | null>, action: string) {
  const stored = {
    department: values.department ?? "",
    expectedReference: values.expected_reference ?? "",
    leadReference: values.lead_id ?? values.lead_reference ?? null,
    salesperson: values.salesperson ?? "",
    expectedAmount: values.expected_amount ?? null,
    expectedOn: values.expected_on || null,
    managerApprovalReference: values.manager_approval_reference ?? null,
    importedMatchCount: values.imported_match_count ? Number(values.imported_match_count) : null,
    sourceSystem: values.source_system ?? "Missing Invoice Control — LIVE",
    sourceSheet: "Missing Invoice Control — LIVE",
    updatedAt: new Date(),
  };
  if (action === "update") {
    const [updated] = await currentDb().update(expectedInvoices).set({ ...stored, recordVersion: sql`${expectedInvoices.recordVersion} + 1` }).where(and(
      eq(expectedInvoices.department, stored.department),
      eq(expectedInvoices.expectedReference, stored.expectedReference),
    )).returning({ id: expectedInvoices.id });
    if (updated) return updated.id;
  }
  const [created] = await currentDb().insert(expectedInvoices).values(stored).returning({ id: expectedInvoices.id });
  return created.id;
}

export async function relateChocolateHeaders(ids: string[]) {
  if (!ids.length) return;
  await currentDb().execute(sql`
    update chocolate_sales_lines line set sales_invoice_id = invoice.id
    from sales_invoices invoice
    where line.id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})
      and invoice.organization_id = line.organization_id
      and invoice.department = line.department
      and invoice.invoice_number = line.invoice_number
  `);
}
