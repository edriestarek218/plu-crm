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
import { aggregationGroupKeys, calculateRows, type FormulaDef } from "./formula/engine";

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

export type RecalcScope = {
  recordIds?: string[];
  changedFields?: string[];
};

export type RecalcStats = {
  queries: number;
  calculations: number;
  persistedRows: number;
  persistedResults: number;
};

export async function recalculateAll(executor: typeof db = currentDb()) {
  return recalculateDataset("sales_invoice", executor);
}

export async function recalculateDataset(
  datasetKey: string,
  executor: typeof db = currentDb(),
  scope?: RecalcScope,
): Promise<RecalcStats> {
  const stats: RecalcStats = { queries: 0, calculations: 0, persistedRows: 0, persistedResults: 0 };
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
  stats.queries += 1;
  if (published.length === 0) return stats;
  const prepared = await prepareRecords(executor, datasetKey);
  stats.queries += 4;
  if (prepared.records.length === 0) return stats;
  const defs: FormulaDef[] = published.map((formula) => ({
    key: formula.key,
    outputFieldKey: formula.outputFieldKey,
    expression: formula.expression,
    versionId: formula.versionId,
  }));
  const only = affectedIndexes(prepared.ids, prepared.records, defs, scope);
  const results = calculateRows(defs, prepared.records, prepared.fieldTypes, { freeze: prepared.freeze, only });
  stats.calculations = results.reduce((sum, row) => sum + row.length, 0);
  const dependencies = await executor
    .select()
    .from(formulaDependencies)
    .where(inArray(formulaDependencies.versionId, published.map((formula) => formula.versionId)));
  stats.queries += 1;
  const inputs = new Map<string, string[]>();
  for (const dependency of dependencies) {
    inputs.set(dependency.versionId, [...(inputs.get(dependency.versionId) ?? []), dependency.fieldKey]);
  }
  const ledgerRows: (typeof currentCalculations.$inferInsert)[] = [];
  const snapshotRows: (typeof calculationSnapshots.$inferInsert)[] = [];
  const resultRows: (typeof calculationResults.$inferInsert)[] = [];
  const historyRows: (typeof calculationResultHistory.$inferInsert)[] = [];
  const persisted = new Set<number>();
  for (let index = 0; index < prepared.records.length; index += 1) {
    if (prepared.freeze[index] || results[index].length === 0) continue;
    for (const result of results[index]) {
      const formula = published.find((item) => item.versionId === result.versionId && item.outputFieldKey === result.fieldKey);
      if (!formula) continue;
      persisted.add(index);
      const snapshot = Object.fromEntries((inputs.get(result.versionId) ?? []).map((key) => [key, prepared.records[index][key] ?? null]));
      let status = result.status;
      let errorMessage = result.error ?? null;
      if (result.status === "ok" && datasetKey === "sales_invoice" && LEDGER_RESULTS.has(result.fieldKey)) {
        const row = {
          invoiceId: prepared.ids[index],
          fieldKey: result.fieldKey,
          formulaVersionId: result.versionId,
          resultNumeric: result.numeric,
          resultText: result.text,
          inputSnapshot: snapshot,
        };
        ledgerRows.push(row);
        snapshotRows.push(row);
      }
      if (result.status === "ok" && !LEDGER_RESULTS.has(result.fieldKey)) {
        const field = prepared.calculatedFields.find((item) => item.key === result.fieldKey);
        if (field) {
          const written = await writeCalculatedFieldValue(executor, field, prepared.ids[index], result.text ?? result.numeric);
          stats.queries += 2;
          if (!written.ok) {
            status = "error";
            errorMessage = written.error;
          }
        }
      }
      const stored = {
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
      };
      resultRows.push(stored);
      historyRows.push(stored);
    }
  }
  stats.persistedRows = persisted.size;
  stats.persistedResults = resultRows.length;
  stats.queries += await flushCalculations(executor, ledgerRows, snapshotRows, resultRows, historyRows);
  return stats;
}

function affectedIndexes(
  ids: string[],
  records: Record<string, string | null>[],
  defs: FormulaDef[],
  scope?: RecalcScope,
) {
  if (!scope?.recordIds) return undefined;
  const wanted = new Set(scope.recordIds);
  const selected = new Set<number>();
  ids.forEach((id, index) => {
    if (wanted.has(id)) selected.add(index);
  });
  const groups = defs.flatMap((formula) => aggregationGroupKeys(formula.expression));
  const relevant = !scope.changedFields || groups.some((keys) => keys.some((key) => scope.changedFields?.includes(key)));
  if (!relevant || groups.length === 0) return selected;
  const tuples = new Set<string>();
  for (const index of selected) {
    for (const keys of groups) tuples.add(keys.map((key) => records[index][key] ?? "").join("\u0000"));
  }
  records.forEach((record, index) => {
    for (const keys of groups) {
      if (tuples.has(keys.map((key) => record[key] ?? "").join("\u0000"))) selected.add(index);
    }
  });
  return selected;
}

async function flushCalculations(
  executor: typeof db,
  ledgerRows: (typeof currentCalculations.$inferInsert)[],
  snapshotRows: (typeof calculationSnapshots.$inferInsert)[],
  resultRows: (typeof calculationResults.$inferInsert)[],
  historyRows: (typeof calculationResultHistory.$inferInsert)[],
) {
  let queries = 0;
  const calculatedAt = new Date();
  for (const chunk of chunks(ledgerRows, 400)) {
    await executor
      .insert(currentCalculations)
      .values(chunk)
      .onConflictDoUpdate({
        target: [currentCalculations.invoiceId, currentCalculations.fieldKey],
        set: {
          formulaVersionId: sql`excluded.formula_version_id`,
          resultNumeric: sql`excluded.result_numeric`,
          resultText: sql`excluded.result_text`,
          inputSnapshot: sql`excluded.input_snapshot`,
          calculatedAt,
        },
      });
    queries += 1;
  }
  for (const chunk of chunks(snapshotRows, 400)) {
    await executor.insert(calculationSnapshots).values(chunk);
    queries += 1;
  }
  for (const chunk of chunks(resultRows, 400)) {
    await executor
      .insert(calculationResults)
      .values(chunk)
      .onConflictDoUpdate({
        target: [calculationResults.organizationId, calculationResults.datasetKey, calculationResults.recordId, calculationResults.fieldKey],
        set: {
          formulaId: sql`excluded.formula_id`,
          formulaVersionId: sql`excluded.formula_version_id`,
          resultNumeric: sql`excluded.result_numeric`,
          resultText: sql`excluded.result_text`,
          status: sql`excluded.status`,
          errorMessage: sql`excluded.error_message`,
          inputSnapshot: sql`excluded.input_snapshot`,
          calculatedAt,
        },
      });
    queries += 1;
  }
  for (const chunk of chunks(historyRows, 400)) {
    await executor.insert(calculationResultHistory).values(chunk);
    queries += 1;
  }
  return queries;
}

function chunks<T>(rows: T[], size: number) {
  const groups: T[][] = [];
  for (let index = 0; index < rows.length; index += size) groups.push(rows.slice(index, index + size));
  return groups;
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
  if (!canSeeFinance(session) || !session.organizationId) return null;
  return withTenant(session, async () => {
    const database = currentDb();
    // Count each ledger row once, including rows without a calculated status.
    const statuses = await database
      .select({
        label: status.resultText,
        count: sql<number>`count(*)::int`,
      })
      .from(salesInvoices)
      .leftJoin(status, and(eq(status.invoiceId, salesInvoices.id), eq(status.fieldKey, "exception_status")))
      .where(eq(salesInvoices.organizationId, session.organizationId!))
      .groupBy(status.resultText);
    const [published] = await database
      .select({ count: sql<number>`count(*)::int` })
      .from(formulas)
      .where(eq(formulas.status, "published"));
    return {
      invoiceCount: statuses.reduce((total, row) => total + Number(row.count), 0),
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
  const seeGrossProfit = hasGrant(session, "finance.gross_profit", "read");
  const seeCosts = hasGrant(session, "finance.costs", "read");
  const visible = rows.map((row) => ({
    ...row,
    calculatedGp: seeGrossProfit ? row.calculatedGp : null,
    invoice: {
      ...row.invoice,
      materialPackagingCost: seeCosts ? row.invoice.materialPackagingCost : null,
      actualDeliveryExpense: seeCosts ? row.invoice.actualDeliveryExpense : null,
      otherDirectExpenses: seeCosts ? row.invoice.otherDirectExpenses : null,
      osossProvisionalNetProfit: seeCosts ? row.invoice.osossProvisionalNetProfit : null,
      importedProvisionalNet: seeCosts ? row.invoice.importedProvisionalNet : null,
    },
  }));
  return { rows: visible, page, pageSize, total: count, pageCount: Math.max(1, Math.ceil(count / pageSize)) };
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

function scrubFinanceAudit(value: unknown, seeGrossProfit: boolean) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const copy = { ...(value as Record<string, unknown>) };
  for (const key of ["material_packaging_cost", "actual_delivery_expense", "other_direct_expenses", "ososs_provisional_net_profit", "imported_provisional_net"]) delete copy[key];
  if (!seeGrossProfit) delete copy.calculated_gp;
  return copy;
}

export async function getInvoiceDetail(session: Session, id: string) {
  if (!canSeeFinance(session)) throw new AccessError();
  return withTenant(session, async () => {
  const database = currentDb();
  const [stored] = await database.select().from(salesInvoices).where(eq(salesInvoices.id, id)).limit(1);
  if (!stored) return null;
  const seeCosts = hasGrant(session, "finance.costs", "read");
  const seeGrossProfit = hasGrant(session, "finance.gross_profit", "read");
  const invoice = seeCosts
    ? stored
    : {
        ...stored,
        materialPackagingCost: null,
        actualDeliveryExpense: null,
        otherDirectExpenses: null,
        osossProvisionalNetProfit: null,
        importedProvisionalNet: null,
      };
  const calculations = (await database.select().from(currentCalculations).where(eq(currentCalculations.invoiceId, id))).map((row) => {
    const hideGrossProfit = row.fieldKey === "calculated_gp" && !seeGrossProfit;
    return {
      ...row,
      resultNumeric: hideGrossProfit ? null : row.resultNumeric,
      resultText: hideGrossProfit ? null : row.resultText,
      inputSnapshot: seeCosts ? row.inputSnapshot : {},
    };
  });
  const summary = {
    invoice,
    duplicateCount: calculations.find((row) => row.fieldKey === "duplicate_count")?.resultNumeric ?? null,
    calculatedGp: seeGrossProfit ? calculations.find((row) => row.fieldKey === "calculated_gp")?.resultNumeric ?? null : null,
    exceptionStatus: calculations.find((row) => row.fieldKey === "exception_status")?.resultText ?? null,
  };
  const activity = (await database
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.entityId, id))
    .orderBy(desc(auditEvents.createdAt))
    .limit(8)).map((event) => ({
    ...event,
    before: seeCosts ? event.before : scrubFinanceAudit(event.before, seeGrossProfit),
    after: seeCosts ? event.after : scrubFinanceAudit(event.after, seeGrossProfit),
  }));
  return { invoice, calculations, activity, summary };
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
  input: { actualDeliveryExpense: string; otherDirectExpenses: string; expectedVersion: number },
) {
  if (!canSeeFinance(session) || !hasGrant(session, "finance.costs", "write")) return { ok: false as const, error: "Forbidden" };
  if (!Number.isInteger(input.expectedVersion)) return { ok: false as const, conflict: true, error: "Reload this invoice before saving. The record version is missing." };
  return withTenant(session, () => updateManualCostsInTenant(session, invoiceId, input));
}

async function updateManualCostsInTenant(
  session: Session,
  invoiceId: string,
  input: { actualDeliveryExpense: string; otherDirectExpenses: string; expectedVersion: number },
) {
  const database = currentDb();
  const actual = parseDecimalInput(input.actualDeliveryExpense);
  const other = parseDecimalInput(input.otherDirectExpenses);
  if (!actual.ok) return { ok: false as const, error: actual.error };
  if (!other.ok) return { ok: false as const, error: other.error };
  const [before] = await database.select().from(salesInvoices).where(eq(salesInvoices.id, invoiceId)).limit(1);
  if (!before) return { ok: false as const, error: "Invoice was not found." };
  const [updated] = await database
    .update(salesInvoices)
    .set({
      actualDeliveryExpense: actual.value,
      otherDirectExpenses: other.value,
      recordVersion: sql`${salesInvoices.recordVersion} + 1`,
      updatedAt: new Date(),
    })
    .where(and(eq(salesInvoices.id, invoiceId), eq(salesInvoices.recordVersion, input.expectedVersion)))
    .returning();
  if (!updated) return { ok: false as const, conflict: true, error: "Someone else saved this record. Reload it, keep your notes, and apply the change again." };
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
  await recalculateDataset("sales_invoice", database, {
    recordIds: [invoiceId],
    changedFields: ["actual_delivery_expense", "other_direct_expenses"],
  });
  const { syncFinanceExceptions, supersedeApprovalIfMaterial } = await import("./finance/controls");
  await supersedeApprovalIfMaterial(invoiceId, ["actual_delivery_expense", "other_direct_expenses"]);
  await syncFinanceExceptions([invoiceId]);
  const { noteChange } = await import("./ops/changes");
  await noteChange("invoice", invoiceId, "costs", updated.recordVersion);
  return { ok: true as const };
}
