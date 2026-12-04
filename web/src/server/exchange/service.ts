import { createHash } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import ExcelJS from "exceljs";
import { csvCell } from "@/lib/format";
import { HEADER_TO_FIELD } from "@/lib/import-headers";
import { displayFieldText } from "@/lib/field-display";
import { percentageFromExcelValue, percentagePointsToExcelFraction } from "@/lib/percentage";
import { hasGrant, type Session } from "../access";
import { datasetCapabilities, importableDatasetKeys } from "../datasets/capabilities";
import { saveConfigurableValue, validateFieldValue, loadOperationalInvoiceColumns } from "../columns";
import { currentDb, withTenant } from "../tenant";
import {
  calculationPeriodLocks,
  datasets,
  exchangeJobRows,
  exchangeJobs,
  exchangeProfileEvents,
  exchangeProfileFields,
  exchangeProfiles,
  fields,
  salesInvoices,
} from "../db/schema";
import { recalculateDataset } from "../invoices";
import { CLEAR_TOKEN, EXCHANGE_FILE_BYTES, datasetContract } from "./contracts";
import { readSourceTable, type SourceCell } from "./parse";

const LEDGER: Record<string, keyof typeof salesInvoices.$inferInsert> = {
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
};

type Mapping = { sourceHeader: string; fieldKey: string; required: boolean };
type Prepared = { sourceRow: number; values: Record<string, string | null>; action: string; reason: string; matchId: string | null; matchCount: number };

export function canExchange(session: Session, mode: "import" | "export") {
  if (!session.organizationId) return false;
  if (mode === "import") return hasGrant(session, "import", "commit");
  return hasGrant(session, "finance.invoices", "export");
}

export async function saveExchangeProfile(
  session: Session,
  input: {
    name: string;
    sourceLabel: string;
    fileFormat: "xlsx" | "csv";
    datasetKey: string;
    headerRow: number;
    worksheet: string;
    identityFields: string[];
    defaults: Record<string, string>;
    importMode: "create" | "update" | "upsert";
    mappings: Mapping[];
  },
) {
  if (!canExchange(session, "import")) return { ok: false as const, error: "Forbidden" };
  const contract = datasetContract(input.datasetKey);
  if (!contract?.enabled) return { ok: false as const, error: "That dataset is not available for import." };
  const name = input.name.trim();
  if (!name) return { ok: false as const, error: "Name the mapping profile." };
  const mappings = input.mappings.filter((item) => item.sourceHeader.trim() && item.fieldKey);
  if (!mappings.length) return { ok: false as const, error: "Map at least one source column." };
  return withTenant(session, async () => {
    const catalog = await importableFields(input.datasetKey);
    const virtual = new Set(["id", "external_source", "external_id", "customer_id", "lead_id", "business_number", "imported_lead_id"]);
    for (const mapping of mappings) {
      const field = catalog.find((item) => item.key === mapping.fieldKey);
      if (!field && !virtual.has(mapping.fieldKey)) return { ok: false as const, error: `Column ${mapping.fieldKey} cannot be imported.` };
      if (field?.sourceKind === "calculated") return { ok: false as const, error: "Calculated columns cannot be imported." };
    }
    const sets = contract.identitySets ?? [contract.identity];
    const identity = input.identityFields.filter((key, index, all) => key && all.indexOf(key) === index);
    const chosen = sets.find((set) => set.length === identity.length && set.every((key) => identity.includes(key)));
    if (!chosen) return { ok: false as const, error: "Choose one supported identity for this dataset." };
    const [existing] = await currentDb().select().from(exchangeProfiles).where(eq(exchangeProfiles.name, name)).limit(1);
    const version = existing ? existing.version + 1 : 1;
    const values = {
      datasetKey: input.datasetKey,
      sourceLabel: input.sourceLabel.trim(),
      fileFormat: input.fileFormat,
      headerRow: Math.max(1, input.headerRow || 1),
      worksheet: input.worksheet.trim(),
      identityFields: chosen,
      defaults: input.defaults,
      importMode: input.importMode,
      version,
      updatedAt: new Date(),
    };
    const profile = existing
      ? (await currentDb().update(exchangeProfiles).set(values).where(eq(exchangeProfiles.id, existing.id)).returning())[0]
      : (await currentDb().insert(exchangeProfiles).values({ name, createdBy: session.userId, ...values }).returning())[0];
    await currentDb().insert(exchangeProfileFields).values(mappings.map((mapping) => ({
      profileId: profile.id,
      version,
      sourceHeader: mapping.sourceHeader.trim(),
      fieldKey: mapping.fieldKey,
      required: mapping.required,
    })));
    await currentDb().insert(exchangeProfileEvents).values({ profileId: profile.id, version, actorId: session.userId, action: existing ? "revise" : "create" });
    return { ok: true as const, id: profile.id, version };
  });
}

export async function stageExchangeImport(session: Session, profileId: string, fileName: string, buffer: Buffer) {
  if (!canExchange(session, "import")) return { ok: false as const, error: "Forbidden" };
  if (buffer.length > EXCHANGE_FILE_BYTES) return { ok: false as const, error: "The file is larger than 5 MB." };
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".xlsm") || lower.endsWith(".xlsb")) return { ok: false as const, error: "This workbook type is not accepted." };
  return withTenant(session, async () => {
    const loaded = await loadProfile(profileId);
    if (!loaded) return { ok: false as const, error: "Mapping profile was not found." };
    const datasetKey = loaded.profile.datasetKey;
    const writeGrant = datasetKey === "customer" || datasetKey === "contact" ? ["crm.customers", "crm.contacts"] : datasetKey === "lead" ? ["crm.leads"] : datasetKey === "task" ? ["crm.tasks"] : datasetKey === "follow_up" ? ["crm.followups"] : [];
    if (datasetKey === "customer" && !hasGrant(session, "crm.customers", "write")) return { ok: false as const, error: "Forbidden" };
    if (datasetKey === "contact" && !hasGrant(session, "crm.contacts", "write")) return { ok: false as const, error: "Forbidden" };
    if (datasetKey === "lead" && !hasGrant(session, "crm.leads", "write")) return { ok: false as const, error: "Forbidden" };
    if (datasetKey === "task" && !hasGrant(session, "crm.tasks", "write")) return { ok: false as const, error: "Forbidden" };
    if (datasetKey === "follow_up" && !hasGrant(session, "crm.followups", "write")) return { ok: false as const, error: "Forbidden" };
    if (datasetKey === "external_order_ref" && !hasGrant(session, "sales.orders", "write")) return { ok: false as const, error: "Forbidden" };
    if (!importableDatasetKeys().includes(datasetKey) || !datasetCapabilities(datasetKey).import) return { ok: false as const, error: "That dataset is not available for import." };
    void writeGrant;
    await currentDb().delete(exchangeJobRows).where(sql`job_id in (select id from exchange_jobs where status = 'preview' and created_at < now() - interval '24 hours')`);
    await currentDb().delete(exchangeJobs).where(sql`status = 'preview' and created_at < now() - interval '24 hours'`);
    const table = await readSourceTable(buffer, loaded.profile.fileFormat === "csv" ? "csv" : "xlsx", loaded.profile.worksheet, loaded.profile.headerRow);
    if (table.error) return { ok: false as const, error: table.error };
    const financeDataset = loaded.profile.datasetKey === "chocolate_sales_line" || loaded.profile.datasetKey === "expected_invoice";
    const prepared = loaded.profile.datasetKey === "sales_invoice"
      ? await prepareRows(loaded.profile, loaded.mappings, table.rows)
      : financeDataset
        ? await (await import("../finance/exchange")).prepareFinanceRows(loaded.profile, loaded.mappings, table.rows)
        : loaded.profile.datasetKey === "external_order_ref"
          ? await (await import("../sales/exchange")).prepareOrderRows(loaded.profile, loaded.mappings, table.rows)
          : await (await import("../crm/exchange")).prepareCrmRows(loaded.profile, loaded.mappings, table.rows);
    const summary = summarize(prepared);
    const [job] = await currentDb().insert(exchangeJobs).values({
      datasetKey: loaded.profile.datasetKey,
      profileId: loaded.profile.id,
      profileVersion: loaded.profile.version,
      actorId: session.userId,
      direction: "import",
      fileName: fileName.slice(0, 180),
      fileToken: createHash("sha256").update(buffer).digest("hex"),
      sourceLabel: loaded.profile.sourceLabel,
      importMode: loaded.profile.importMode,
      status: "preview",
      summary,
      errors: prepared.filter((row) => row.reason).map((row) => ({ row: row.sourceRow, reason: row.reason })),
      calculationStatus: "not-run",
    }).returning();
    if (prepared.length) {
      await currentDb().insert(exchangeJobRows).values(prepared.map((row) => ({
        jobId: job.id,
        sourceRow: row.sourceRow,
        payload: row.values,
        action: row.action,
        reason: row.reason,
        matchCount: row.matchCount,
      })));
    }
    return { ok: true as const, jobId: job.id, summary };
  });
}

export async function cancelExchangePreview(session: Session, jobId: string) {
  if (!canExchange(session, "import")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [job] = await currentDb().update(exchangeJobs).set({ status: "cancelled" }).where(and(eq(exchangeJobs.id, jobId), eq(exchangeJobs.status, "preview"))).returning();
    if (!job) return { ok: false as const, error: "That preview is no longer open." };
    await currentDb().delete(exchangeJobRows).where(eq(exchangeJobRows.jobId, jobId));
    return { ok: true as const };
  });
}

const ASYNC_IMPORT_ROWS = 250;

export async function confirmExchangeImport(session: Session, jobId: string, idempotencyKey?: string) {
  if (!canExchange(session, "import")) return { ok: false as const, error: "Forbidden" };
  const { reserveIdempotency, finishIdempotency } = await import("../ops/changes");
  return withTenant(session, async () => {
    const reserved = await reserveIdempotency(session, "exchange.confirm", idempotencyKey, jobId);
    if (!reserved.fresh) {
      if (reserved.conflict) return { ok: false as const, error: "This confirmation was already submitted for a different import." };
      return { ok: true as const, rows: 0, replayed: true };
    }
    const [existing] = await currentDb().select().from(exchangeJobs).where(eq(exchangeJobs.id, jobId)).limit(1);
    if (!existing || (existing.status !== "preview" && existing.status !== "queued")) return { ok: false as const, error: "This import is not waiting for confirmation." };
    const stagedCount = await currentDb().select({ n: sql<number>`count(*)::int` }).from(exchangeJobRows).where(eq(exchangeJobRows.jobId, jobId));
    if (existing.status === "preview" && Number(stagedCount[0]?.n ?? 0) > ASYNC_IMPORT_ROWS) {
      await currentDb().update(exchangeJobs).set({ status: "queued" }).where(and(eq(exchangeJobs.id, jobId), eq(exchangeJobs.status, "preview")));
      const { enqueueJob } = await import("../jobs/queue");
      const queued = await enqueueJob(session, "finance.import", `exchange:${jobId}`, { exchangeJobId: jobId });
      if (!queued.ok) return queued;
      await finishIdempotency(session, "exchange.confirm", idempotencyKey, jobId);
      return { ok: true as const, rows: 0, queued: true, backgroundJobId: queued.id };
    }
    const [claimed] = await currentDb().update(exchangeJobs).set({ status: "committing" }).where(and(eq(exchangeJobs.id, jobId), sql`${exchangeJobs.status} in ('preview', 'queued')`)).returning();
    if (!claimed) return { ok: false as const, error: "This import is not waiting for confirmation." };
    const denied = (claimed.datasetKey === "customer" && !hasGrant(session, "crm.customers", "write"))
      || (claimed.datasetKey === "contact" && !hasGrant(session, "crm.contacts", "write"))
      || (claimed.datasetKey === "lead" && !hasGrant(session, "crm.leads", "write"))
      || (claimed.datasetKey === "task" && !hasGrant(session, "crm.tasks", "write"))
      || (claimed.datasetKey === "follow_up" && !hasGrant(session, "crm.followups", "write"))
      || (claimed.datasetKey === "external_order_ref" && !hasGrant(session, "sales.orders", "write"));
    if (denied) {
      await currentDb().update(exchangeJobs).set({ status: existing.status }).where(eq(exchangeJobs.id, jobId));
      return { ok: false as const, error: "Forbidden" };
    }
    const staged = await currentDb().select().from(exchangeJobRows).where(eq(exchangeJobRows.jobId, jobId));
    if (staged.some((row) => row.action === "reject" || row.action === "duplicate" || row.action === "ambiguous" || row.action === "review")) {
      await currentDb().update(exchangeJobs).set({ status: "preview" }).where(eq(exchangeJobs.id, jobId));
      return { ok: false as const, error: "Rejected rows are still in this file. Nothing was saved." };
    }
    const touched: string[] = [];
    const changed = new Set<string>();
    for (const row of staged) {
      if (row.action === "unchanged") continue;
      const values = row.payload ?? {};
      const recordId = claimed.datasetKey === "sales_invoice"
        ? await writeInvoice(session, values, row.action)
        : claimed.datasetKey === "chocolate_sales_line" || claimed.datasetKey === "expected_invoice"
          ? await (await import("../finance/exchange")).writeFinanceRow(session, claimed.datasetKey, values, row.action)
          : claimed.datasetKey === "external_order_ref"
            ? await (await import("../sales/exchange")).writeOrderRow(session, values)
            : await (await import("../crm/exchange")).writeCrmRow(session, claimed.datasetKey, values, row.action);
      touched.push(recordId);
      Object.keys(values).forEach((key) => changed.add(key));
    }
    await currentDb().delete(exchangeJobRows).where(eq(exchangeJobRows.jobId, jobId));
    const stats = touched.length && claimed.datasetKey === "sales_invoice"
      ? await recalculateDataset("sales_invoice", currentDb(), { recordIds: touched, changedFields: [...changed] })
      : null;
    if (touched.length && claimed.datasetKey === "sales_invoice") {
      const { syncFinanceExceptions, linkInvoiceIdentities } = await import("../finance/controls");
      await syncFinanceExceptions(touched);
      await linkInvoiceIdentities(touched);
    }
    if (touched.length && claimed.datasetKey === "chocolate_sales_line") {
      await (await import("../finance/exchange")).relateChocolateHeaders(touched);
    }
    await currentDb().update(exchangeJobs).set({
      status: "committed",
      calculationStatus: stats ? "completed" : "not-required",
      payloadDeletedAt: new Date(),
    }).where(eq(exchangeJobs.id, jobId));
    await finishIdempotency(session, "exchange.confirm", idempotencyKey, jobId);
    return { ok: true as const, rows: touched.length };
  });
}

async function writeInvoice(session: Session, values: Record<string, string | null>, action: string) {
  const database = currentDb();
  const department = values.department ?? "";
  const invoiceNumber = values.invoice_number ?? "";
  const matches = await database.select().from(salesInvoices).where(and(eq(salesInvoices.department, department), eq(salesInvoices.invoiceNumber, invoiceNumber)));
  if (action === "create" || matches.length === 0) {
    const [inserted] = await database.insert(salesInvoices).values({
      department,
      invoiceNumber,
      leadId: values.lead_id ?? null,
      orderDate: values.order_date ?? null,
      subtotal: values.subtotal ?? null,
      totalDiscount: values.total_discount ?? null,
      deliveryCustomerCharge: values.delivery_customer_charge ?? null,
      amount: values.amount ?? null,
      materialPackagingCost: values.material_packaging_cost ?? null,
      osossProvisionalNetProfit: values.ososs_provisional_net_profit ?? null,
      osossCustomerId: values.ososs_customer_id ?? null,
      actualDeliveryExpense: values.actual_delivery_expense ?? null,
      otherDirectExpenses: values.other_direct_expenses ?? null,
      sourceSheet: "Data exchange",
      sourceRow: null,
    }).returning({ id: salesInvoices.id });
    await writeCustom(session, inserted.id, values);
    return inserted.id;
  }
  const existing = matches[0];
  const patch: Record<string, string | null> = { updatedAt: new Date().toISOString() };
  for (const [key, column] of Object.entries(LEDGER)) {
    if (!(key in values) || key === "department" || key === "invoice_number") continue;
    patch[column] = values[key];
  }
  delete patch.updatedAt;
  if (Object.keys(patch).length) {
    await database.update(salesInvoices).set({ ...patch, recordVersion: sql`${salesInvoices.recordVersion} + 1`, updatedAt: new Date() }).where(eq(salesInvoices.id, existing.id));
    const { supersedeApprovalIfMaterial } = await import("../finance/controls");
    await supersedeApprovalIfMaterial(existing.id, Object.keys(values));
  }
  await writeCustom(session, existing.id, values);
  return existing.id;
}

async function writeCustom(session: Session, recordId: string, values: Record<string, string | null>) {
  const catalog = await importableFields("sales_invoice");
  for (const [key, value] of Object.entries(values)) {
    if (key in LEDGER) continue;
    const field = catalog.find((item) => item.key === key);
    if (!field) continue;
    const saved = await saveConfigurableValue(session, field.id, recordId, value ?? "", { viaImport: true, skipRecalc: true });
    if (!saved.ok) throw new Error(saved.error);
  }
}

async function prepareRows(
  profile: typeof exchangeProfiles.$inferSelect,
  mappings: Mapping[],
  table: SourceCell[][],
): Promise<Prepared[]> {
  if (table.length === 0) return [];
  const headers = table[0].map((cell) => cell.text ?? "");
  const catalog = await importableFields(profile.datasetKey);
  const locks = await currentDb().select().from(calculationPeriodLocks).where(eq(calculationPeriodLocks.datasetKey, profile.datasetKey));
  const invoices = await currentDb().select().from(salesInvoices);
  const byIdentity = new Map<string, typeof invoices>();
  for (const invoice of invoices) {
    const key = `${invoice.department}\u0000${invoice.invoiceNumber}`;
    byIdentity.set(key, [...(byIdentity.get(key) ?? []), invoice]);
  }
  const seen = new Map<string, number>();
  const prepared: Prepared[] = [];
  for (let index = 1; index < table.length; index += 1) {
    const source = table[index];
    if (source.every((cell) => cell.text === null)) continue;
    const values: Record<string, string | null> = { ...profile.defaults };
    const problems: string[] = [];
    for (const mapping of mappings) {
      const column = headers.indexOf(mapping.sourceHeader);
      const cell = column >= 0 ? source[column] : undefined;
      const field = catalog.find((item) => item.key === mapping.fieldKey);
      if (!field) {
        problems.push(`${mapping.fieldKey} cannot be imported.`);
        continue;
      }
      const converted = convertCell(field, cell);
      if (converted.error) problems.push(`${mapping.sourceHeader}: ${converted.error}`);
      if (mapping.required && (converted.value === null || converted.value === "")) problems.push(`${mapping.sourceHeader} is required.`);
      if (converted.value === undefined) continue;
      values[mapping.fieldKey] = converted.value;
    }
    for (const key of profile.identityFields) {
      if (!values[key]) problems.push(`${key} is required to identify the record.`);
    }
    if (values.department && values.department !== "Flowers" && values.department !== "Events") {
      problems.push("Department must be Flowers or Events.");
    }
    const identity = profile.identityFields.map((key) => values[key] ?? "").join("\u0000");
    seen.set(identity, (seen.get(identity) ?? 0) + 1);
    const matches = byIdentity.get(identity) ?? [];
    const orderDate = values.order_date ?? matches[0]?.orderDate ?? null;
    if (orderDate && locks.some((lock) => orderDate >= String(lock.periodStart).slice(0, 10) && orderDate <= String(lock.periodEnd).slice(0, 10))) {
      problems.push("This order date is inside a locked calculation period.");
    }
    let action = "create";
    if (matches.length > 1) action = "ambiguous";
    else if (matches.length === 1 && profile.importMode === "create") action = "reject";
    else if (matches.length === 0 && profile.importMode === "update") action = "reject";
    else if (matches.length === 1) action = sameValues(matches[0], values) ? "unchanged" : "update";
    if ((seen.get(identity) ?? 0) > 1) action = "duplicate";
    if (problems.length) action = "reject";
    let reason = problems[0] ?? "";
    if (!reason && action === "duplicate") reason = "This identity appears more than once in the file.";
    if (!reason && action === "ambiguous") reason = "More than one stored record matches this identity.";
    if (!reason && action === "reject" && matches.length === 1) reason = "Create-only import found an existing record.";
    if (!reason && action === "reject" && matches.length === 0) reason = "Update-only import found no record.";
    prepared.push({ sourceRow: index + profile.headerRow, values, action, reason, matchId: matches.length === 1 ? matches[0].id : null, matchCount: matches.length });
  }
  for (const row of prepared) {
    const identity = profile.identityFields.map((key) => row.values[key] ?? "").join("\u0000");
    if ((seen.get(identity) ?? 0) > 1 && row.action !== "reject") {
      row.action = "duplicate";
      row.reason = "This identity appears more than once in the file.";
    }
  }
  return prepared;
}

function equivalent(left: unknown, right: string) {
  if (String(left ?? "") === right) return true;
  if (left === null || left === undefined || left === "") return right === "";
  if (/^-?\d+(\.\d+)?$/.test(String(left)) && /^-?\d+(\.\d+)?$/.test(right)) return Number(left) === Number(right);
  return false;
}

function sameValues(invoice: typeof salesInvoices.$inferSelect, values: Record<string, string | null>) {
  for (const [key, column] of Object.entries(LEDGER)) {
    if (!(key in values)) continue;
    if (values[key] === null) return false;
    const current = invoice[column as keyof typeof invoice];
    if (!equivalent(current, values[key] ?? "")) return false;
  }
  if (Object.keys(values).some((key) => !(key in LEDGER))) return false;
  return true;
}

export function convertCell(
  field: { key: string; dataType: string; required: boolean; options: string[]; validation: Record<string, unknown> },
  cell: SourceCell | undefined,
): { value?: string | null; error?: string } {
  if (!cell || cell.text === null || cell.text === "") return { value: undefined };
  if (cell.text === CLEAR_TOKEN) return { value: null };
  if (field.dataType === "percentage") {
    const points = percentageFromExcelValue(cell.number ?? cell.text, cell.numFmt);
    const checked = validateFieldValue(field, points);
    return checked.ok ? { value: checked.empty ? null : checked.value } : { error: checked.error };
  }
  if (field.dataType === "boolean") {
    const token = cell.text.toLowerCase();
    if (["true", "yes", "1"].includes(token)) return { value: "true" };
    if (["false", "no", "0"].includes(token)) return { value: "false" };
    return { error: "Enter yes or no." };
  }
  let text = cell.text;
  if (field.dataType === "currency" || field.dataType === "decimal") text = text.replace(/[$€£¥]/g, "").replace(/,/g, "").trim();
  if (field.dataType === "date") {
    const slash = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (slash) text = `${slash[3]}-${slash[2].padStart(2, "0")}-${slash[1].padStart(2, "0")}`;
  }
  const checked = validateFieldValue(field, text);
  if (!checked.ok) return { error: checked.error };
  return { value: checked.empty ? null : checked.value };
}

function summarize(rows: Prepared[]) {
  const count = (action: string) => rows.filter((row) => row.action === action).length;
  return {
    total: rows.length,
    valid: rows.filter((row) => !row.reason).length,
    create: count("create"),
    update: count("update"),
    unchanged: count("unchanged"),
    reject: count("reject"),
    duplicate: count("duplicate"),
    ambiguous: count("ambiguous"),
    review: count("review"),
  };
}

async function loadProfile(profileId: string) {
  const [profile] = await currentDb().select().from(exchangeProfiles).where(eq(exchangeProfiles.id, profileId)).limit(1);
  if (!profile) return null;
  const mappings = await currentDb().select().from(exchangeProfileFields).where(and(eq(exchangeProfileFields.profileId, profile.id), eq(exchangeProfileFields.version, profile.version)));
  return { profile, mappings };
}

async function importableFields(datasetKey: string) {
  const [dataset] = await currentDb().select().from(datasets).where(eq(datasets.key, datasetKey)).limit(1);
  if (!dataset) return [];
  return currentDb().select().from(fields).where(and(eq(fields.datasetId, dataset.id), eq(fields.archived, false)));
}

export async function listExchangeProfiles(session: Session) {
  if (!session.organizationId || (!canExchange(session, "import") && !canExchange(session, "export"))) return [];
  return withTenant(session, () => currentDb().select().from(exchangeProfiles).orderBy(desc(exchangeProfiles.updatedAt)));
}

export async function listExchangeJobs(session: Session) {
  if (!session.organizationId || (!canExchange(session, "import") && !canExchange(session, "export"))) return [];
  return withTenant(session, () => currentDb().select().from(exchangeJobs).orderBy(desc(exchangeJobs.createdAt)));
}

export async function exchangeJobDetail(session: Session, jobId: string) {
  if (!canExchange(session, "import") && !canExchange(session, "export")) return null;
  return withTenant(session, async () => {
    const [job] = await currentDb().select().from(exchangeJobs).where(eq(exchangeJobs.id, jobId)).limit(1);
    if (!job) return null;
    const rows = job.payloadDeletedAt ? [] : await currentDb().select().from(exchangeJobRows).where(eq(exchangeJobRows.jobId, jobId));
    return { job, rows };
  });
}

export async function exportDataset(
  session: Session,
  input: { format: "xlsx" | "csv"; department?: string; from?: string; to?: string; profileId?: string },
) {
  if (!canExchange(session, "export")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const { listInvoices } = await import("../invoices");
    const first = await listInvoices(session, { page: 1, department: input.department || undefined });
    const visible = [...first.rows];
    for (let page = 2; page <= first.pageCount; page += 1) visible.push(...(await listInvoices(session, { page, department: input.department || undefined })).rows);
    const dated = visible.filter((row) => {
      const orderDate = row.invoice.orderDate ?? "";
      if (input.from && orderDate && orderDate < input.from) return false;
      if (input.to && orderDate && orderDate > input.to) return false;
      return true;
    });
    const operational = await loadOperationalInvoiceColumns(session, dated.map((row) => row.invoice.id));
    const { omitConfidentialFinanceColumns } = await import("../access");
    const columns = omitConfidentialFinanceColumns(session, operational.columns);
    const profile = input.profileId ? await loadProfile(input.profileId) : null;
    const headers = columns.map((column) => profile?.mappings.find((mapping) => mapping.fieldKey === column.fieldKey)?.sourceHeader ?? column.label);
    const lines = dated.map((row) => columns.map((column) => {
      const raw = column.storage === "value" ? operational.values[row.invoice.id]?.[column.fieldKey] ?? "" : ledgerText(row, column.fieldKey);
      return column.dataType === "percentage" ? displayFieldText("percentage", raw) : raw ?? "";
    }));
    const body = input.format === "csv" ? Buffer.from(`\uFEFF${[headers.map(csvCell).join(","), ...lines.map((line) => line.map((value) => csvCell(value ?? "")).join(","))].join("\n")}`, "utf8") : await workbookBuffer(headers, columns, lines);
    await currentDb().insert(exchangeJobs).values({
      datasetKey: "sales_invoice",
      profileId: profile?.profile.id,
      profileVersion: profile?.profile.version,
      actorId: session.userId,
      direction: "export",
      fileName: `sales-invoices.${input.format}`,
      sourceLabel: profile?.profile.sourceLabel ?? "",
      status: "exported",
      summary: { total: dated.length },
      calculationStatus: "not-run",
      payloadDeletedAt: new Date(),
    });
    return { ok: true as const, body, contentType: input.format === "csv" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", fileName: `sales-invoices.${input.format}` };
  });
}

function ledgerText(row: { invoice: Record<string, unknown>; duplicateCount: unknown; calculatedGp: unknown; exceptionStatus: unknown }, key: string) {
  if (key === "duplicate_count") return row.duplicateCount === null || row.duplicateCount === undefined ? "" : String(row.duplicateCount);
  if (key === "calculated_gp") return row.calculatedGp === null || row.calculatedGp === undefined ? "" : String(row.calculatedGp);
  if (key === "exception_status") return String(row.exceptionStatus ?? "");
  const column = LEDGER[key];
  const value = column ? row.invoice[column] : "";
  return value === null || value === undefined ? "" : String(value);
}

export async function workbookBuffer(headers: string[], columns: { dataType: string }[], lines: (string | null)[][], sheetName = "Export") {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName.slice(0, 31));
  sheet.addRow(headers);
  lines.forEach((line) => {
    const row = sheet.addRow(line.map((value, index) => {
      if (columns[index]?.dataType === "percentage" && value) return Number(percentagePointsToExcelFraction(value.replace("%", "")));
      if (!value) return value;
      return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    }));
    line.forEach((value, index) => {
      if (columns[index]?.dataType === "percentage" && value) row.getCell(index + 1).numFmt = "0.####%";
    });
  });
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export async function templateCsv(datasetKey = "sales_invoice") {
  if (datasetKey === "customer") return "Display name,Kind,Email,Phone,Preferred language,Acquisition source,Tags,External source,External ID";
  if (datasetKey === "contact") return "Customer ID,Name,Role,Email,Phone,Primary";
  if (datasetKey === "lead") return "Imported lead ID,Title,Customer ID,Source,Estimated value";
  if (datasetKey === "task") return "Title,Customer ID,Lead ID,Due,Priority";
  if (datasetKey === "follow_up") return "Lead ID,Customer ID,Date,Method,Outcome,Notes";
  if (datasetKey === "ticket") return "Ticket number,Subject,Description,Customer ID,Status,Priority";
  if (datasetKey === "conversation") return "Conversation ID,Subject,Customer ID,Status,Priority";
  if (datasetKey === "message") return "Conversation ID,Direction,Body,External reference";
  if (datasetKey === "chocolate_sales_line") return "Invoice Number,Lead ID,Product Name,Quantity,Net Sales EGP,Salesperson";
  if (datasetKey === "expected_invoice") return "Invoice,Lead ID,Department,Salesperson,Sales Value,Manager Approval (Legacy — not required),Ossos Match Count";
  if (datasetKey === "external_order_ref") return "Source system,External order ID,Department,Order date,Authorized value,Order status,Execution status,Invoice reference,Source version,Authoritative";
  return ["Department", ...Object.keys(HEADER_TO_FIELD)].join(",");
}

export async function importFieldChoices(session: Session, datasetKey = "sales_invoice") {
  if (!canExchange(session, "import")) return [];
  return withTenant(session, async () =>
    (await importableFields(datasetKey))
      .filter((field) => field.sourceKind !== "calculated")
      .map((field) => ({ key: field.key, label: field.label })),
  );
}

