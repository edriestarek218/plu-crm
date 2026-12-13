import ExcelJS from "exceljs";
import { and, eq, sql } from "drizzle-orm";
import { HEADER_TO_FIELD, REQUIRED_HEADERS, RESERVED_SOURCE_HEADERS } from "@/lib/import-headers";
import { percentageFromExcelValue } from "@/lib/percentage";
import { hasGrant, type Session } from "./access";
import { saveConfigurableValue, validateFieldValue } from "./columns";
import { currentDb, withTenant } from "./tenant";
import { auditEvents, datasets, fieldPermissions, fields, importBatchRows, importBatches, importFieldMappings, salesInvoices } from "./db/schema";
import { decideMatch, storedCopies } from "./finance/import-identity";
import { recalculateDataset } from "./invoices";

export { HEADER_TO_FIELD };

export const LEGACY_OSOSS_SHEETS = {
  Flowers: "Ossos Flowers Import — LIVE",
  Events: "Ossos Events Import — LIVE",
} as const;

const DECIMAL_FIELDS = new Set([
  "subtotal",
  "totalDiscount",
  "deliveryCustomerCharge",
  "amount",
  "materialPackagingCost",
  "osossProvisionalNetProfit",
  "actualDeliveryExpense",
  "otherDirectExpenses",
]);

export type ParsedImportRow = {
  sourceRow: number;
  payload: Record<string, string | null>;
  errors: string[];
};

function cellText(value: ExcelJS.CellValue): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "number") return String(value);
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  }
  if (typeof value === "object" && value && "result" in value) {
    return cellText(value.result as ExcelJS.CellValue);
  }
  if (typeof value === "object" && value && "text" in value) {
    return cellText(String(value.text));
  }
  return String(value);
}

export async function parseInvoiceWorkbook(
  buffer: Buffer,
  extras: { header: string; fieldKey: string; dataType?: string }[] = [],
  sourceSheetName?: string,
): Promise<{ headerError?: string; rows: ParsedImportRow[] }> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  const sheet = sourceSheetName ? workbook.getWorksheet(sourceSheetName) : workbook.worksheets[0];
  if (!sheet) return { headerError: sourceSheetName ? `Missing source sheet: ${sourceSheetName}` : "The workbook has no worksheet.", rows: [] };
  return parseInvoiceWorksheet(sheet, extras);
}

/** Parse a selected legacy source sheet without changing the workbook or committing rows. */
export function parseInvoiceWorksheet(
  sheet: ExcelJS.Worksheet,
  extras: { header: string; fieldKey: string; dataType?: string }[] = [],
): { headerError?: string; rows: ParsedImportRow[] } {
  const headerRow = sheet.getRow(1);
  const columns = new Map<string, number>();
  headerRow.eachCell((cell, col) => {
    const text = cellText(cell.value);
    if (text) columns.set(text, col);
  });
  const missing = REQUIRED_HEADERS.filter((header) => !columns.has(header));
  if (missing.length) {
    return { headerError: `Missing columns: ${missing.join(", ")}`, rows: [] };
  }
  const rows: ParsedImportRow[] = [];
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const payload: Record<string, string | null> = {};
    let any = false;
    for (const [header, field] of Object.entries(HEADER_TO_FIELD)) {
      const col = columns.get(header);
      const value = col ? cellText(row.getCell(col).value) : null;
      if (value !== null) any = true;
      payload[field] = value;
    }
    for (const extra of extras) {
      if (RESERVED_SOURCE_HEADERS.has(extra.header) || !columns.has(extra.header)) continue;
      const cell = row.getCell(columns.get(extra.header) ?? 0);
      const value = extra.dataType === "percentage" ? percentageFromExcelValue(cell.value, cell.numFmt) : cellText(cell.value);
      if (value !== null) any = true;
      payload[`extra:${extra.fieldKey}`] = value;
    }
    if (!any) continue;
    const errors: string[] = [];
    if (!payload.invoiceNumber) errors.push("Invoice Number is required.");
    for (const field of DECIMAL_FIELDS) {
      const value = payload[field];
      if (value !== null && !/^-?\d+(\.\d+)?$/.test(value)) errors.push(`${field} must be a number or blank.`);
    }
    if (payload.orderDate && !/^\d{4}-\d{2}-\d{2}$/.test(payload.orderDate)) {
      errors.push("Order Date must be a date.");
    }
    rows.push({ sourceRow: rowNumber, payload, errors });
  }
  return { rows };
}

export async function stageImport(session: Session, department: "Flowers" | "Events", fileName: string, buffer: Buffer) {
  if (!hasGrant(session, "import", "commit")) return { ok: false as const, error: "Forbidden" as const };
  return withTenant(session, () => stageImportInTenant(session, department, fileName, buffer));
}

/** Stages the named source tab for review; committing remains the existing separate approval step. */
export async function stageLegacyOsossImport(session: Session, department: "Flowers" | "Events", fileName: string, buffer: Buffer) {
  if (!hasGrant(session, "import", "commit")) return { ok: false as const, error: "Forbidden" as const };
  return withTenant(session, () => stageImportInTenant(session, department, fileName, buffer, LEGACY_OSOSS_SHEETS[department]));
}

async function explicitImportColumns() {
  const mappings = await currentDb()
    .select()
    .from(importFieldMappings)
    .where(eq(importFieldMappings.sourceWorkbook, "explicit"));
  const extras = [];
  for (const mapping of mappings) {
    if (RESERVED_SOURCE_HEADERS.has(mapping.sourceHeader)) continue;
    const [row] = await currentDb()
      .select({ field: fields })
      .from(fields)
      .innerJoin(datasets, eq(datasets.id, fields.datasetId))
      .where(and(eq(datasets.key, "sales_invoice"), eq(fields.key, mapping.canonicalFieldKey)))
      .limit(1);
    const field = row?.field;
    if (!field || field.archived || field.sourceKind === "calculated") continue;
    extras.push({ header: mapping.sourceHeader, field });
  }
  return extras;
}

async function stageImportInTenant(session: Session, department: "Flowers" | "Events", fileName: string, buffer: Buffer, sourceSheetName?: string) {
  const database = currentDb();
  const extras = await explicitImportColumns();
  const parsed = await parseInvoiceWorkbook(
    buffer,
    extras.map((item) => ({ header: item.header, fieldKey: item.field.key, dataType: item.field.dataType })),
    sourceSheetName,
  );
  for (const row of parsed.rows) {
    for (const item of extras) {
      const key = `extra:${item.field.key}`;
      if (!(key in row.payload)) continue;
      const grants = await database.select().from(fieldPermissions).where(eq(fieldPermissions.fieldId, item.field.id));
      const canWrite = grants.length === 0 || grants.some((grant) => session.roles.includes(grant.roleCode) && grant.canWrite);
      if (!canWrite) {
        row.errors.push(`You cannot import “${item.header}”.`);
        continue;
      }
      const parsedValue = validateFieldValue(item.field, row.payload[key]);
      if (!parsedValue.ok) row.errors.push(`${item.header}: ${parsedValue.error}`);
    }
  }
  const [batch] = await database
    .insert(importBatches)
    .values({ actorId: session.userId, department, fileName, status: parsed.headerError ? "rejected" : "staging" })
    .returning();
  if (parsed.headerError) {
    return { ok: true as const, batchId: batch.id, headerError: parsed.headerError, rows: [] as ParsedImportRow[] };
  }
  const counts = new Map<string, number>();
  for (const row of parsed.rows) {
    const key = row.payload.invoiceNumber ?? "";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const staged = [];
  for (const row of parsed.rows) {
    const invoiceNumber = row.payload.invoiceNumber ?? "";
    const [{ count }] = invoiceNumber
      ? await database
          .select({ count: sql<number>`count(*)::int` })
          .from(salesInvoices)
          .where(and(eq(salesInvoices.department, department), eq(salesInvoices.invoiceNumber, invoiceNumber)))
      : [{ count: 0 }];
    staged.push({
      batchId: batch.id,
      sourceRow: row.sourceRow,
      payload: row.payload,
      errors: row.errors,
      duplicateInFile: (counts.get(invoiceNumber) ?? 0) > 1,
      existingCount: count,
    });
  }
  if (staged.length) await database.insert(importBatchRows).values(staged);
  return { ok: true as const, batchId: batch.id, headerError: undefined, rows: staged };
}

export async function commitImport(session: Session, batchId: string, idempotencyKey?: string, options?: { synchronous?: boolean }) {
  if (!hasGrant(session, "import", "commit") && !hasGrant(session, "finance.invoices", "import")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, () => commitImportInTenant(session, batchId, idempotencyKey, options));
}

async function commitImportInTenant(session: Session, batchId: string, idempotencyKey?: string, options?: { synchronous?: boolean }) {
  const database = currentDb();
  const [batch] = await database.select().from(importBatches).where(eq(importBatches.id, batchId)).limit(1);
  const waiting = batch?.status === "staging" || (options?.synchronous && batch?.status === "queued");
  if (!batch || !waiting) return { ok: false as const, error: "This import is not waiting to be committed." };
  const rows = await database.select().from(importBatchRows).where(eq(importBatchRows.batchId, batchId));
  const typeErrors = rows.filter((row) => (row.errors as string[]).length > 0);
  if (typeErrors.length) {
    return { ok: false as const, error: "Fix the invalid rows before committing. Nothing was saved." };
  }
  const { reserveIdempotency, finishIdempotency } = await import("./ops/changes");
  const reserved = await reserveIdempotency(session, "import.commit", idempotencyKey, batchId);
  if (!reserved.fresh) {
    if (reserved.conflict) return { ok: false as const, error: "This confirmation was already submitted for a different import." };
    return { ok: true as const, replayed: true };
  }
  if (!options?.synchronous && rows.length > 250) {
    const { enqueueJob } = await import("./jobs/queue");
    await database.update(importBatches).set({ status: "queued" }).where(eq(importBatches.id, batchId));
    const queued = await enqueueJob(session, "finance.import", `batch:${batchId}`, { batchId });
    if (!queued.ok) return queued;
    await finishIdempotency(session, "import.commit", idempotencyKey, batchId);
    return { ok: true as const, queued: true, backgroundJobId: queued.id };
  }
  const touched: string[] = [];
  const outcome = { unchanged: 0, revised: 0, newCopies: 0 };
  const occurrences = new Map<string, number>();
  for (const row of rows) {
    const number = (row.payload as Record<string, string | null>).invoiceNumber ?? "";
    occurrences.set(number, (occurrences.get(number) ?? 0) + 1);
  }
  // Rows already consumed by a match in this batch cannot be matched again (two identical workbook rows → one unchanged + one new copy).
  const consumed = new Set<string>();
  for (const row of rows) {
      const payload = row.payload as Record<string, string | null>;
      const invoiceNumber = payload.invoiceNumber ?? "";
      const copies = (await storedCopies(database, batch.department, invoiceNumber)).filter((copy) => !consumed.has(copy.id));
      const match = decideMatch(payload, copies, occurrences.get(invoiceNumber) ?? 1);
      let invoiceId = match.existing?.id ?? "";
      if (match.existing) consumed.add(match.existing.id);
      if (match.action === "unchanged" && match.existing) {
        outcome.unchanged += 1;
        const existing = match.existing;
        const manual = {
          actualDeliveryExpense: payload.actualDeliveryExpense ?? existing.actualDeliveryExpense,
          otherDirectExpenses: payload.otherDirectExpenses ?? existing.otherDirectExpenses,
        };
        await database.update(salesInvoices).set({
          ...manual,
          sourceFingerprint: match.fingerprint,
          sourceImportedAt: existing.sourceImportedAt ?? new Date(),
          updatedAt: new Date(),
        }).where(eq(salesInvoices.id, existing.id));
        if (manual.actualDeliveryExpense !== existing.actualDeliveryExpense || manual.otherDirectExpenses !== existing.otherDirectExpenses) {
          const { supersedeApprovalIfMaterial } = await import("./finance/controls");
          await supersedeApprovalIfMaterial(existing.id, ["actual_delivery_expense", "other_direct_expenses"]);
        }
      } else if (match.action === "revised" && match.existing) {
        outcome.revised += 1;
        const existing = match.existing;
        await database
          .update(salesInvoices)
          .set({
            leadId: payload.leadId,
            orderDate: payload.orderDate,
            subtotal: payload.subtotal,
            totalDiscount: payload.totalDiscount,
            deliveryCustomerCharge: payload.deliveryCustomerCharge,
            amount: payload.amount,
            materialPackagingCost: payload.materialPackagingCost,
            osossProvisionalNetProfit: payload.osossProvisionalNetProfit,
            osossCustomerId: payload.osossCustomerId,
            actualDeliveryExpense: payload.actualDeliveryExpense ?? existing.actualDeliveryExpense,
            otherDirectExpenses: payload.otherDirectExpenses ?? existing.otherDirectExpenses,
            importBatchId: batch.id,
            sourceRow: row.sourceRow,
            sourceFingerprint: match.fingerprint,
            sourceImportedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(salesInvoices.id, existing.id));
        await database.insert(auditEvents).values({
          actorId: session.userId,
          action: "import-revised-invoice",
          entity: "sales_invoice",
          entityId: existing.id,
          before: { fingerprint: existing.sourceFingerprint, amount: existing.amount, lead_id: existing.leadId, order_date: existing.orderDate, material_packaging_cost: existing.materialPackagingCost, source_row: existing.sourceRow },
          after: { fingerprint: match.fingerprint, amount: payload.amount, lead_id: payload.leadId, order_date: payload.orderDate, material_packaging_cost: payload.materialPackagingCost, source_row: row.sourceRow, batch_id: batch.id },
        });
        const { supersedeApprovalIfMaterial } = await import("./finance/controls");
        await supersedeApprovalIfMaterial(existing.id, ["amount", "material_packaging_cost"]);
      } else {
        outcome.newCopies += 1;
        const [inserted] = await database.insert(salesInvoices).values({
          department: batch.department,
          invoiceNumber: payload.invoiceNumber ?? "",
          leadId: payload.leadId,
          orderDate: payload.orderDate,
          subtotal: payload.subtotal,
          totalDiscount: payload.totalDiscount,
          deliveryCustomerCharge: payload.deliveryCustomerCharge,
          amount: payload.amount,
          materialPackagingCost: payload.materialPackagingCost,
          osossProvisionalNetProfit: payload.osossProvisionalNetProfit,
          osossCustomerId: payload.osossCustomerId,
          actualDeliveryExpense: payload.actualDeliveryExpense,
          otherDirectExpenses: payload.otherDirectExpenses,
          importBatchId: batch.id,
          sourceSheet: batch.department === "Flowers" ? "Ossos Flowers Import — LIVE" : "Ossos Events Import — LIVE",
          sourceRow: row.sourceRow,
          sourceFingerprint: match.fingerprint,
          sourceImportedAt: new Date(),
        })
          .returning({ id: salesInvoices.id });
        if (!inserted) throw new Error("The invoice row was not stored.");
        invoiceId = inserted.id;
        consumed.add(invoiceId);
      }
      touched.push(invoiceId);
      for (const [key, value] of Object.entries(payload)) {
        if (!key.startsWith("extra:") || value === null || value === "") continue;
        const [field] = await database
          .select({ id: fields.id })
          .from(fields)
          .innerJoin(datasets, eq(datasets.id, fields.datasetId))
          .where(and(eq(datasets.key, "sales_invoice"), eq(fields.key, key.slice(6))))
          .limit(1);
        if (!field) throw new Error(`Import column ${key.slice(6)} was not found.`);
        const saved = await saveConfigurableValue(session, field.id, invoiceId, value, { viaImport: true });
        if (!saved.ok) throw new Error(saved.error);
      }
    }
  await database.update(importBatches).set({ status: "committed" }).where(eq(importBatches.id, batchId));
    await database.insert(auditEvents).values({
      actorId: session.userId,
      action: "commit-import",
      entity: "import_batch",
      entityId: batchId,
      after: { department: batch.department, rows: rows.length, fileName: batch.fileName, ...outcome },
    });
  await recalculateDataset("sales_invoice", database, {
    recordIds: touched,
    changedFields: ["department", "invoice_number", "amount", "material_packaging_cost", "actual_delivery_expense", "other_direct_expenses"],
  });
  const { syncFinanceExceptions, linkInvoiceIdentities } = await import("./finance/controls");
  await syncFinanceExceptions(touched);
  await linkInvoiceIdentities(touched);
  await finishIdempotency(session, "import.commit", idempotencyKey, batchId);
  return { ok: true as const, ...outcome };
}
