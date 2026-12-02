import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { AccessError, canSeeFinance, hasGrant, type Session } from "./access";
import { writeCalculatedFieldValue } from "./columns";
import { db } from "./db";
import { currentDb, withTenant } from "./tenant";
import {
  auditEvents,
  calculationPeriodLocks,
  calculationResultHistory,
  calculationResults,
  calculationSnapshots,
  currentCalculations,
  datasets,
  fieldValues,
  fields,
  formulaDependencies,
  formulaVersions,
  formulas,
  salesInvoices,
} from "./db/schema";
import { calculateRows, type FormulaDef } from "./formula/engine";

const dup = alias(currentCalculations, "dup");
const gp = alias(currentCalculations, "gp");
const status = alias(currentCalculations, "status");

export type InvoiceRecord = typeof salesInvoices.$inferSelect;

const FIELD_TO_COLUMN = {
  department: "department",
  invoice_number: "invoiceNumber",
  lead_id: "leadId",
  order_date: "orderDate",
  subtotal: "subtotal",
  total_discount: "totalDiscount",
  delivery_customer_charge: "deliveryCustomerCharge",
  amount: "amount",
  material_packaging_cost: "materialPackagingCost",
  ososs_provisional_net_profit: "osossProvisionalNetProfit",
  ososs_customer_id: "osossCustomerId",
  actual_delivery_expense: "actualDeliveryExpense",
  other_direct_expenses: "otherDirectExpenses",
} as const;

export function invoiceToFormulaRow(invoice: InvoiceRecord): Record<string, string | null> {
  return {
    department: invoice.department,
    invoice_number: invoice.invoiceNumber,
    lead_id: invoice.leadId,
    order_date: invoice.orderDate,
    subtotal: invoice.subtotal,
    total_discount: invoice.totalDiscount,
    delivery_customer_charge: invoice.deliveryCustomerCharge,
    amount: invoice.amount,
    material_packaging_cost: invoice.materialPackagingCost,
    ososs_provisional_net_profit: invoice.osossProvisionalNetProfit,
    ososs_customer_id: invoice.osossCustomerId,
    actual_delivery_expense: invoice.actualDeliveryExpense,
    other_direct_expenses: invoice.otherDirectExpenses,
  };
}

export async function loadPublishedFormulas(executor: typeof db = currentDb()): Promise<FormulaDef[]> {
  const rows = await executor
    .select({
      key: formulas.key,
      outputFieldKey: formulas.outputFieldKey,
      expression: formulaVersions.expression,
      versionId: formulaVersions.id,
      publishedVersionId: formulas.publishedVersionId,
    })
    .from(formulas)
    .innerJoin(formulaVersions, eq(formulaVersions.id, formulas.publishedVersionId));
  return rows.map((row) => ({
    key: row.key,
    outputFieldKey: row.outputFieldKey,
    expression: row.expression,
    versionId: row.versionId,
  }));
}

const LEDGER_RESULTS = new Set(["duplicate_count", "calculated_gp", "exception_status"]);

export async function recalculateAll(executor: typeof db = currentDb()) {
  await recalculateDataset("sales_invoice", executor);
}

export async function recalculateDataset(datasetKey: string, executor: typeof db = currentDb()) {
  const published = await executor
    .select({
      key: formulas.key,
      outputFieldKey: formulas.outputFieldKey,
      expression: formulaVersions.expression,
      versionId: formulaVersions.id,
      formulaId: formulas.id,
    })
    .from(formulas)
    .innerJoin(formulaVersions, eq(formulaVersions.id, formulas.publishedVersionId))
    .innerJoin(datasets, eq(datasets.id, formulas.datasetId))
    .where(eq(datasets.key, datasetKey));
  if (published.length === 0) return;
  const prepared = await prepareRecords(executor, datasetKey);
  if (prepared.records.length === 0) return;
  const defs: FormulaDef[] = published.map((formula) => ({
    key: formula.key,
    outputFieldKey: formula.outputFieldKey,
    expression: formula.expression,
    versionId: formula.versionId,
  }));
  const results = calculateRows(defs, prepared.records, prepared.fieldTypes, { freeze: prepared.freeze });
  const dependencies = await executor
    .select()
    .from(formulaDependencies)
    .where(inArray(formulaDependencies.versionId, published.map((formula) => formula.versionId)));
  const inputs = new Map<string, string[]>();
  for (const dependency of dependencies) {
    inputs.set(dependency.versionId, [...(inputs.get(dependency.versionId) ?? []), dependency.fieldKey]);
  }
  for (let index = 0; index < prepared.records.length; index += 1) {
    if (prepared.freeze[index]) continue;
    for (const result of results[index]) {
      const formula = published.find((item) => item.versionId === result.versionId && item.outputFieldKey === result.fieldKey);
      if (!formula) continue;
      const snapshot = Object.fromEntries((inputs.get(result.versionId) ?? []).map((key) => [key, prepared.records[index][key] ?? null]));
      if (result.status === "ok" && datasetKey === "sales_invoice" && LEDGER_RESULTS.has(result.fieldKey)) {
        await executor
          .insert(currentCalculations)
          .values({
            invoiceId: prepared.ids[index],
            fieldKey: result.fieldKey,
            formulaVersionId: result.versionId,
            resultNumeric: result.numeric,
            resultText: result.text,
            inputSnapshot: snapshot,
          })
          .onConflictDoUpdate({
            target: [currentCalculations.invoiceId, currentCalculations.fieldKey],
            set: {
              formulaVersionId: result.versionId,
              resultNumeric: result.numeric,
              resultText: result.text,
              inputSnapshot: snapshot,
              calculatedAt: new Date(),
            },
          });
        await executor.insert(calculationSnapshots).values({
          invoiceId: prepared.ids[index],
          fieldKey: result.fieldKey,
          formulaVersionId: result.versionId,
          resultNumeric: result.numeric,
          resultText: result.text,
          inputSnapshot: snapshot,
        });
      }
      let status = result.status;
      let errorMessage = result.error ?? null;
      if (result.status === "ok" && !LEDGER_RESULTS.has(result.fieldKey)) {
        const field = prepared.calculatedFields.find((item) => item.key === result.fieldKey);
        if (field) {
          const written = await writeCalculatedFieldValue(executor, field, prepared.ids[index], result.text ?? result.numeric);
          if (!written.ok) {
            status = "error";
            errorMessage = written.error;
          }
        }
      }
      await executor
        .insert(calculationResults)
        .values({
          organizationId: prepared.organizationIds[index],
          datasetKey,
          recordId: prepared.ids[index],
          formulaId: formula.formulaId,
          formulaVersionId: result.versionId,
          fieldKey: result.fieldKey,
          resultNumeric: status === "ok" ? result.numeric : null,
          resultText: status === "ok" ? result.text : null,
          status,
          errorMessage,
          inputSnapshot: snapshot,
        })
        .onConflictDoUpdate({
          target: [calculationResults.organizationId, calculationResults.datasetKey, calculationResults.recordId, calculationResults.fieldKey],
          set: {
            formulaId: formula.formulaId,
            formulaVersionId: result.versionId,
            resultNumeric: status === "ok" ? result.numeric : null,
            resultText: status === "ok" ? result.text : null,
            status,
            errorMessage,
            inputSnapshot: snapshot,
            calculatedAt: new Date(),
          },
        });
      await executor.insert(calculationResultHistory).values({
        organizationId: prepared.organizationIds[index],
        datasetKey,
        recordId: prepared.ids[index],
        formulaId: formula.formulaId,
        formulaVersionId: result.versionId,
        fieldKey: result.fieldKey,
        resultNumeric: status === "ok" ? result.numeric : null,
        resultText: status === "ok" ? result.text : null,
        status,
        errorMessage,
        inputSnapshot: snapshot,
      });
    }
  }
}

async function prepareRecords(executor: typeof db, datasetKey: string) {
  const [dataset] = await executor.select().from(datasets).where(eq(datasets.key, datasetKey)).limit(1);
  const fieldRows = dataset ? await executor.select().from(fields).where(eq(fields.datasetId, dataset.id)) : [];
  const fieldTypes = Object.fromEntries(fieldRows.map((field) => [field.key, field.dataType]));
  const calculatedFields = fieldRows.filter((field) => field.sourceKind === "calculated");
  const locks = await executor.select().from(calculationPeriodLocks).where(eq(calculationPeriodLocks.datasetKey, datasetKey));
  if (datasetKey === "sales_invoice") {
    const invoices = await executor.select().from(salesInvoices);
    const ids = invoices.map((invoice) => invoice.id);
    const stored = ids.length && fieldRows.length
      ? await executor.select().from(fieldValues).where(inArray(fieldValues.fieldId, fieldRows.map((field) => field.id)))
      : [];
    const byRecord = valuesByRecord(stored, fieldRows);
    const current = ids.length ? await executor.select().from(currentCalculations).where(inArray(currentCalculations.invoiceId, ids)) : [];
    const records = invoices.map((invoice) => {
      const row = { ...invoiceToFormulaRow(invoice), ...(byRecord.get(invoice.id) ?? {}) };
      for (const item of current.filter((calculation) => calculation.invoiceId === invoice.id)) {
        row[item.fieldKey] = item.resultNumeric ?? item.resultText;
      }
      return row;
    });
    const freeze = invoices.map((invoice) =>
      locks.some((lock) => {
        const start = String(lock.periodStart).slice(0, 10);
        const end = String(lock.periodEnd).slice(0, 10);
        return invoice.orderDate !== null && invoice.orderDate >= start && invoice.orderDate <= end;
      }),
    );
    return {
      ids,
      organizationIds: invoices.map((invoice) => invoice.organizationId),
      records,
      freeze,
      fieldTypes,
      calculatedFields,
    };
  }
  const stored = fieldRows.length
    ? await executor.select().from(fieldValues).where(inArray(fieldValues.fieldId, fieldRows.map((field) => field.id)))
    : [];
  const byRecord = valuesByRecord(stored, fieldRows);
  const ids = [...byRecord.keys()];
  const orgByRecord = new Map(stored.map((row) => [row.recordId, row.organizationId]));
  return {
    ids,
    organizationIds: ids.map((id) => orgByRecord.get(id) ?? ""),
    records: ids.map((id) => byRecord.get(id) ?? {}),
    freeze: ids.map(() => false),
    fieldTypes,
    calculatedFields,
  };
}

function valuesByRecord(
  stored: (typeof fieldValues.$inferSelect)[],
  fieldRows: (typeof fields.$inferSelect)[],
) {
  const keys = new Map(fieldRows.map((field) => [field.id, field.key]));
  const grouped = new Map<string, Record<string, string | null>>();
  for (const row of stored) {
    const key = keys.get(row.fieldId);
    if (!key) continue;
    const record = grouped.get(row.recordId) ?? {};
    record[key] =
      row.valueText ??
      row.valueLongText ??
      (row.valueInteger !== null && row.valueInteger !== undefined ? String(row.valueInteger) : null) ??
      row.valueDecimal ??
      (row.valueBoolean === null || row.valueBoolean === undefined ? null : row.valueBoolean ? "true" : "false") ??
      row.valueDate ??
      (row.valueTimestamp ? row.valueTimestamp.toISOString() : null);
    grouped.set(row.recordId, record);
  }
  return grouped;
}

export async function previewDataset(
  datasetKey: string,
  overrides: FormulaDef[],
) {
  const executor = currentDb();
  const published = await executor
    .select({
      key: formulas.key,
      outputFieldKey: formulas.outputFieldKey,
      expression: formulaVersions.expression,
      versionId: formulaVersions.id,
    })
    .from(formulas)
    .innerJoin(formulaVersions, eq(formulaVersions.id, formulas.publishedVersionId))
    .innerJoin(datasets, eq(datasets.id, formulas.datasetId))
    .where(eq(datasets.key, datasetKey));
  const defs: FormulaDef[] = published.map((formula) => ({ ...formula }));
  for (const override of overrides) {
    const index = defs.findIndex((formula) => formula.key === override.key);
    if (index >= 0) defs[index] = { ...defs[index], expression: override.expression, outputFieldKey: override.outputFieldKey };
    else defs.push(override);
  }
  const prepared = await prepareRecords(executor, datasetKey);
  if (defs.length === 0 || prepared.records.length === 0) return { changed: 0, locked: 0, rows: [] as PreviewRow[] };
  const before = prepared.records.map((record) => ({ ...record }));
  const results = calculateRows(defs, prepared.records, prepared.fieldTypes, { freeze: prepared.freeze });
  const rows: PreviewRow[] = [];
  let changed = 0;
  for (let index = 0; index < prepared.records.length; index += 1) {
    if (prepared.freeze[index]) continue;
    for (const result of results[index]) {
      if (result.status === "skipped") continue;
      const next = result.status === "error" ? result.error ?? "error" : result.text ?? result.numeric ?? "blank";
      const previous = before[index][result.fieldKey] ?? "blank";
      if (previous === next) continue;
      changed += 1;
      if (rows.length < 8) rows.push({ recordId: prepared.ids[index], fieldKey: result.fieldKey, before: previous, after: next });
    }
  }
  return { changed, locked: prepared.freeze.filter(Boolean).length, rows };
}

type PreviewRow = { recordId: string; fieldKey: string; before: string | null; after: string };

export type InvoiceListQuery = {
  q?: string;
  department?: string;
  status?: string;
  sort?: string;
  dir?: string;
  page?: number;
};

export async function invoiceMetrics(session: Session) {
  if (!canSeeFinance(session)) return null;
  return withTenant(session, async () => {
    const database = currentDb();
    const [totals] = await database.select({ count: sql<number>`count(*)::int` }).from(salesInvoices);
    const statuses = await database
      .select({
        label: currentCalculations.resultText,
        count: sql<number>`count(*)::int`,
      })
      .from(currentCalculations)
      .where(eq(currentCalculations.fieldKey, "exception_status"))
      .groupBy(currentCalculations.resultText);
    const [published] = await database
      .select({ count: sql<number>`count(*)::int` })
      .from(formulas)
      .where(eq(formulas.status, "published"));
    return {
      invoiceCount: Number(totals?.count ?? 0),
      publishedFormulas: Number(published?.count ?? 0),
      statuses: statuses.map((row) => ({ label: row.label, count: Number(row.count) })),
    };
  });
}

export async function listInvoices(session: Session, query: InvoiceListQuery) {
  if (!canSeeFinance(session) || !session.organizationId) throw new AccessError();
  return withTenant(session, () => listInvoicesInTenant(session, query));
}

async function listInvoicesInTenant(session: Session, query: InvoiceListQuery) {
  const database = currentDb();
  const pageSize = 25;
  const page = Math.max(1, query.page ?? 1);
  const filters = [];
  if (query.q) {
    const needle = `%${query.q}%`;
    filters.push(or(ilike(salesInvoices.invoiceNumber, needle), ilike(salesInvoices.leadId, needle)));
  }
  if (query.department === "Flowers" || query.department === "Events") {
    filters.push(eq(salesInvoices.department, query.department));
  }
  if (query.status) filters.push(eq(status.resultText, query.status));
  filters.push(eq(salesInvoices.organizationId, session.organizationId!));
  const where = and(...filters);

  const sortKey = query.sort ?? "invoice_number";
  const direction = query.dir === "desc" ? desc : asc;
  const sortColumn =
    sortKey === "calculated_gp"
      ? gp.resultNumeric
      : sortKey === "duplicate_count"
        ? dup.resultNumeric
        : sortKey === "exception_status"
          ? status.resultText
          : sortKey === "order_date"
            ? salesInvoices.orderDate
            : sortKey === "amount"
              ? salesInvoices.amount
              : sortKey === "department"
                ? salesInvoices.department
                : salesInvoices.invoiceNumber;

  const base = database
    .select({
      invoice: salesInvoices,
      duplicateCount: dup.resultNumeric,
      calculatedGp: gp.resultNumeric,
      exceptionStatus: status.resultText,
      formulaVersionId: gp.formulaVersionId,
    })
    .from(salesInvoices)
    .leftJoin(dup, and(eq(dup.invoiceId, salesInvoices.id), eq(dup.fieldKey, "duplicate_count")))
    .leftJoin(gp, and(eq(gp.invoiceId, salesInvoices.id), eq(gp.fieldKey, "calculated_gp")))
    .leftJoin(status, and(eq(status.invoiceId, salesInvoices.id), eq(status.fieldKey, "exception_status")))
    .where(where);

  const rows = await base
    .orderBy(direction(sortColumn))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const [{ count }] = await database
    .select({ count: sql<number>`count(*)::int` })
    .from(salesInvoices)
    .leftJoin(status, and(eq(status.invoiceId, salesInvoices.id), eq(status.fieldKey, "exception_status")))
    .where(where);
  return { rows, page, pageSize, total: count, pageCount: Math.max(1, Math.ceil(count / pageSize)) };
}

export async function crossDepartmentInvoiceReviews(session: Session) {
  if (!canSeeFinance(session)) throw new AccessError();
  return withTenant(session, async () => {
  const rows = await currentDb()
    .select({ invoiceNumber: salesInvoices.invoiceNumber, department: salesInvoices.department })
    .from(salesInvoices);
  const departments = new Map<string, Set<string>>();
  for (const row of rows) {
    const found = departments.get(row.invoiceNumber) ?? new Set<string>();
    found.add(row.department);
    departments.set(row.invoiceNumber, found);
  }
  return [...departments.entries()]
    .filter(([, names]) => names.size > 1)
    .map(([invoiceNumber, names]) => ({ invoiceNumber, departments: [...names].sort() }));
  });
}

export async function getInvoiceDetail(session: Session, id: string) {
  if (!canSeeFinance(session)) throw new AccessError();
  return withTenant(session, async () => {
  const database = currentDb();
  const { rows } = await listInvoices(session, {});
  const match = rows.find((row) => row.invoice.id === id);
  const [invoice] = await database.select().from(salesInvoices).where(eq(salesInvoices.id, id)).limit(1);
  if (!invoice) return null;
  const calculations = await database.select().from(currentCalculations).where(eq(currentCalculations.invoiceId, id));
  const activity = await database
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.entityId, id))
    .orderBy(desc(auditEvents.createdAt))
    .limit(8);
  return { invoice, calculations, activity, summary: match };
  });
}

export function parseDecimalInput(raw: string): { ok: true; value: string | null } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (trimmed === "") return { ok: true, value: null };
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return { ok: false, error: "Enter a number, or leave the cell blank." };
  return { ok: true, value: trimmed };
}

export async function updateManualCosts(
  session: Session,
  invoiceId: string,
  input: { actualDeliveryExpense: string; otherDirectExpenses: string },
) {
  if (!canSeeFinance(session) || !hasGrant(session, "finance.invoices", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, () => updateManualCostsInTenant(session, invoiceId, input));
}

async function updateManualCostsInTenant(
  session: Session,
  invoiceId: string,
  input: { actualDeliveryExpense: string; otherDirectExpenses: string },
) {
  const database = currentDb();
  const actual = parseDecimalInput(input.actualDeliveryExpense);
  const other = parseDecimalInput(input.otherDirectExpenses);
  if (!actual.ok) return { ok: false as const, error: actual.error };
  if (!other.ok) return { ok: false as const, error: other.error };
  const [before] = await database.select().from(salesInvoices).where(eq(salesInvoices.id, invoiceId)).limit(1);
  if (!before) return { ok: false as const, error: "Invoice was not found." };
  await database
    .update(salesInvoices)
    .set({
      actualDeliveryExpense: actual.value,
      otherDirectExpenses: other.value,
      updatedAt: new Date(),
    })
    .where(eq(salesInvoices.id, invoiceId));
  await database.insert(auditEvents).values({
    actorId: session.userId,
    action: "update-manual-costs",
    entity: "sales_invoice",
    entityId: invoiceId,
    before: {
      actual_delivery_expense: before.actualDeliveryExpense,
      other_direct_expenses: before.otherDirectExpenses,
    },
    after: { actual_delivery_expense: actual.value, other_direct_expenses: other.value },
  });
  await recalculateAll(database);
  return { ok: true as const };
}
