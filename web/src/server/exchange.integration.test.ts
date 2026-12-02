import ExcelJS from "exceljs";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Session } from "@/server/access";
import { db, sql as appSql } from "@/server/db";
import {
  currentCalculations,
  datasets,
  exchangeJobRows,
  exchangeProfileFields,
  fieldPermissions,
  fieldValues,
  fields,
  formulaDependencies,
  formulaVersions,
  formulas,
  organizationMemberships,
  permissionGrants,
  roles,
  salesInvoices,
  userRoles,
  users,
} from "@/server/db/schema";
import { PUBLISHED_EXPRESSIONS } from "@/server/formula/engine";
import { parseFormula, referencedFields } from "@/server/formula/parser";
import { recalculateAll, recalculateDataset } from "@/server/invoices";
import { TENANT_GRANTS } from "@/server/permissions";
import { currentDb, withTenant } from "@/server/tenant";
import {
  confirmExchangeImport,
  exchangeJobDetail,
  exportDataset,
  listExchangeJobs,
  saveExchangeProfile,
  stageExchangeImport,
} from "@/server/exchange/service";

const databaseUrl = process.env.DATABASE_URL ?? "";
let devOrg = "";
let labOrg = "";
let owner: Session;
let finance: Session;
let sales: Session;
let lab: Session;
let rateFieldId = "";

function person(userId: string, email: string, role: "owner" | "finance" | "sales", organizationId: string): Session {
  return {
    userId,
    email,
    name: role,
    roles: [role],
    organizationId,
    organizationName: "PLU",
    synthetic: true,
    grants: TENANT_GRANTS[role].map(([resource, action]) => `${resource}:${action}`),
  };
}

async function profile(name: string, mappings: { sourceHeader: string; fieldKey: string; required?: boolean }[], extra?: Partial<{ fileFormat: "xlsx" | "csv"; worksheet: string; headerRow: number; importMode: "create" | "update" | "upsert"; defaults: Record<string, string> }>) {
  const saved = await saveExchangeProfile(owner, {
    name,
    sourceLabel: name,
    fileFormat: extra?.fileFormat ?? "csv",
    datasetKey: "sales_invoice",
    headerRow: extra?.headerRow ?? 1,
    worksheet: extra?.worksheet ?? "",
    identityFields: ["department", "invoice_number"],
    defaults: extra?.defaults ?? {},
    importMode: extra?.importMode ?? "upsert",
    mappings: mappings.map((mapping) => ({ ...mapping, required: mapping.required ?? false })),
  });
  if (!saved.ok) throw new Error(saved.error);
  return saved;
}

async function stage(profileId: string, fileName: string, body: string | Buffer) {
  const buffer = typeof body === "string" ? Buffer.from(body) : body;
  const staged = await stageExchangeImport(owner, profileId, fileName, buffer);
  if (!staged.ok) throw new Error(staged.error);
  return staged;
}

async function countInvoices(number?: string) {
  const rows = await withTenant(owner, () => currentDb().select().from(salesInvoices));
  return number ? rows.filter((row) => row.invoiceNumber === number).length : rows.length;
}

async function invoiceByNumber(number: string, department = "Flowers") {
  const rows = await withTenant(owner, () => currentDb().select().from(salesInvoices));
  const invoice = rows.find((row) => row.invoiceNumber === number && row.department === department);
  if (!invoice) throw new Error(`Missing ${department} ${number}`);
  return invoice;
}

async function workbook(build: (book: ExcelJS.Workbook) => void) {
  const book = new ExcelJS.Workbook();
  build(book);
  return Buffer.from(await book.xlsx.writeBuffer());
}

beforeAll(async () => {
  if (!databaseUrl.endsWith("/plu_test")) throw new Error(`Refusing to run exchange tests against ${databaseUrl}`);
  const admin = postgres(databaseUrl, { max: 1 });
  await migrate(drizzle(admin), { migrationsFolder: "drizzle" });
  const orgs = await admin<{ key: string; id: string }[]>`select key, id from organizations where key in ('plu-dev', 'isolation-lab')`;
  devOrg = orgs.find((org) => org.key === "plu-dev")?.id ?? "";
  labOrg = orgs.find((org) => org.key === "isolation-lab")?.id ?? "";
  await admin`TRUNCATE TABLE
    customer_activities, customer_external_refs, contacts, customers,
    exchange_job_rows, exchange_jobs, exchange_profile_fields, exchange_profile_events, exchange_profiles,
    field_values, field_permissions, field_revisions,
    calculation_snapshots, current_calculations, calculation_results, calculation_result_history, calculation_period_locks,
    formula_test_results, formula_dependencies, formula_test_cases, formula_versions, formulas,
    import_batch_rows, sales_invoices, import_batches, audit_events, page_configs, fields, datasets,
    import_field_mappings, external_source_references, employees, organization_memberships, permission_grants,
    user_roles, users, roles
    RESTART IDENTITY CASCADE`;
  await admin.end({ timeout: 5 });
  await appSql`select set_config('app.current_org', ${devOrg}, false)`;
  const passwordHash = await bcrypt.hash("test-password", 4);
  const insertedRoles = await db.insert(roles).values([{ code: "owner" }, { code: "finance" }, { code: "sales" }]).returning();
  const roleId = Object.fromEntries(insertedRoles.map((role) => [role.code, role.id]));
  const inserted = await db.insert(users).values([
    { email: "owner@exchange.plu", name: "Owner", passwordHash },
    { email: "finance@exchange.plu", name: "Finance", passwordHash },
    { email: "sales@exchange.plu", name: "Sales", passwordHash },
  ]).returning();
  const byEmail = Object.fromEntries(inserted.map((user) => [user.email, user]));
  await db.insert(userRoles).values([
    { userId: byEmail["owner@exchange.plu"].id, roleId: roleId.owner },
    { userId: byEmail["finance@exchange.plu"].id, roleId: roleId.finance },
    { userId: byEmail["sales@exchange.plu"].id, roleId: roleId.sales },
  ]);
  await db.insert(organizationMemberships).values([
    { organizationId: devOrg, userId: byEmail["owner@exchange.plu"].id },
    { organizationId: devOrg, userId: byEmail["finance@exchange.plu"].id },
    { organizationId: devOrg, userId: byEmail["sales@exchange.plu"].id },
  ]);
  await db.insert(permissionGrants).values(
    (["owner", "finance", "sales"] as const).flatMap((code) => TENANT_GRANTS[code].map(([resource, action]) => ({ organizationId: devOrg, roleId: roleId[code], resource, action }))),
  );
  await appSql`select set_config('app.current_org', ${labOrg}, false)`;
  await db.insert(organizationMemberships).values({ organizationId: labOrg, userId: byEmail["owner@exchange.plu"].id });
  await db.insert(permissionGrants).values(TENANT_GRANTS.owner.map(([resource, action]) => ({ organizationId: labOrg, roleId: roleId.owner, resource, action })));
  await appSql`select set_config('app.current_org', ${devOrg}, false)`;
  owner = person(byEmail["owner@exchange.plu"].id, "owner@exchange.plu", "owner", devOrg);
  finance = person(byEmail["finance@exchange.plu"].id, "finance@exchange.plu", "finance", devOrg);
  sales = person(byEmail["sales@exchange.plu"].id, "sales@exchange.plu", "sales", devOrg);
  lab = person(byEmail["owner@exchange.plu"].id, "owner@exchange.plu", "owner", labOrg);
  const [dataset] = await db.insert(datasets).values({ key: "sales_invoice", name: "Sales invoices" }).returning();
  const insertedFields = await db.insert(fields).values([
    ["department", "text", "context", "Department"],
    ["invoice_number", "text", "imported", "Invoice Number"],
    ["lead_id", "text", "imported", "Lead ID"],
    ["order_date", "date", "imported", "Order Date"],
    ["amount", "currency", "imported", "amount"],
    ["material_packaging_cost", "decimal", "imported", "Materials"],
    ["actual_delivery_expense", "decimal", "manual", "Actual delivery expense"],
    ["other_direct_expenses", "decimal", "manual", "Other direct expenses"],
    ["duplicate_count", "integer", "calculated", "Duplicate count"],
    ["calculated_gp", "decimal", "calculated", "Calculated GP"],
    ["exception_status", "text", "calculated", "Exception status"],
    ["commission_rate", "percentage", "manual", "Commission rate"],
    ["secret_note", "text", "manual", "Secret note"],
  ].map(([key, dataType, sourceKind, label], index) => ({ datasetId: dataset.id, key, dataType, sourceKind, label, sortOrder: (index + 1) * 10 }))).returning();
  rateFieldId = insertedFields.find((field) => field.key === "commission_rate")?.id ?? "";
  const secret = insertedFields.find((field) => field.key === "secret_note");
  if (secret) {
    await db.insert(fieldPermissions).values([
      { fieldId: secret.id, roleCode: "owner", canRead: true, canWrite: true },
      { fieldId: secret.id, roleCode: "finance", canRead: false, canWrite: false },
    ]);
  }
  for (const [key, output] of [
    ["EQ-FIN-DUP-001", "duplicate_count"],
    ["EQ-FIN-GP-001", "calculated_gp"],
    ["EQ-FIN-STATUS-001", "exception_status"],
  ] as const) {
    const [formula] = await db.insert(formulas).values({ datasetId: dataset.id, key, name: key, outputFieldKey: output, status: "published" }).returning();
    const expression = PUBLISHED_EXPRESSIONS[key];
    const [version] = await db.insert(formulaVersions).values({
      formulaId: formula.id,
      version: 1,
      expression,
      originalFormula: expression,
      sourceWorkbook: "P&L — Finance Operations — LIVE.xlsx",
      sourceSheet: "Flowers import",
      sourceCell: "L2",
      status: "published",
    }).returning();
    await db.update(formulas).set({ publishedVersionId: version.id }).where(eq(formulas.id, formula.id));
    const refs = referencedFields(parseFormula(expression));
    if (refs.length) await db.insert(formulaDependencies).values(refs.map((fieldKey) => ({ versionId: version.id, fieldKey })));
  }
  await db.insert(salesInvoices).values({
    department: "Flowers",
    invoiceNumber: "#INV-SAMPLE-500",
    orderDate: "2024-06-15",
    amount: "7676.8000",
    materialPackagingCost: "1473.7080",
    actualDeliveryExpense: "420.0000",
    otherDirectExpenses: "0.0000",
    sourceSheet: "Flowers import",
    sourceRow: 2,
  });
  await withTenant(owner, () => recalculateAll(currentDb()));
}, 60_000);

afterAll(async () => {
  await appSql.end({ timeout: 5 });
});

it("keeps the published gross profit on the isolated sample invoice", async () => {
  const invoice = await invoiceByNumber("#INV-SAMPLE-500");
  const stored = await withTenant(owner, () => currentDb().select().from(currentCalculations).where(eq(currentCalculations.invoiceId, invoice.id)));
  expect(stored.find((row) => row.fieldKey === "calculated_gp")?.resultNumeric).toBe("5783.0920");
});

it("imports three different source formats into the same invoice dataset", async () => {
  const english = await profile("English export", [
    { sourceHeader: "Invoice Number", fieldKey: "invoice_number" },
    { sourceHeader: "Department", fieldKey: "department" },
    { sourceHeader: "Amount", fieldKey: "amount" },
    { sourceHeader: "Materials", fieldKey: "material_packaging_cost" },
    { sourceHeader: "Delivery", fieldKey: "actual_delivery_expense" },
    { sourceHeader: "Other", fieldKey: "other_direct_expenses" },
  ]);
  const arabic = await profile("Arabic export", [
    { sourceHeader: "رقم الفاتورة", fieldKey: "invoice_number" },
    { sourceHeader: "القسم", fieldKey: "department" },
    { sourceHeader: "المبلغ", fieldKey: "amount" },
  ]);
  const branch = await profile("Branch export", [
    { sourceHeader: "Inv No", fieldKey: "invoice_number" },
    { sourceHeader: "Branch", fieldKey: "department" },
    { sourceHeader: "Net", fieldKey: "amount" },
  ]);
  const first = await stage(english.id, "english.csv", "Invoice Number,Department,Amount,Materials,Delivery,Other\nEN-1,Flowers,\"$1,234.50\",10,5,0\n");
  expect(first.summary.create).toBe(1);
  expect((await confirmExchangeImport(owner, first.jobId)).ok).toBe(true);
  const created = await invoiceByNumber("EN-1");
  expect(created.amount).toBe("1234.5000");
  const gp = await withTenant(owner, () => currentDb().select().from(currentCalculations).where(eq(currentCalculations.invoiceId, created.id)));
  expect(gp.find((row) => row.fieldKey === "calculated_gp")?.resultNumeric).toBe("1219.5000");
  const second = await stage(arabic.id, "arabic.csv", "رقم الفاتورة,القسم,المبلغ\nAR-1,Events,80\n");
  expect((await confirmExchangeImport(owner, second.jobId)).ok).toBe(true);
  expect((await invoiceByNumber("AR-1", "Events")).department).toBe("Events");
  const third = await stage(branch.id, "branch.csv", "Inv No,Branch,Net\nBR-1,Flowers,15\n");
  expect((await confirmExchangeImport(owner, third.jobId)).ok).toBe(true);
  expect((await invoiceByNumber("BR-1")).amount).toBe("15.0000");
  expect(await countInvoices("EN-1")).toBe(1);
});

it("keeps a repeated import from creating another invoice", async () => {
  const saved = await profile("Repeat export", [
    { sourceHeader: "Invoice Number", fieldKey: "invoice_number" },
    { sourceHeader: "Department", fieldKey: "department" },
    { sourceHeader: "Amount", fieldKey: "amount" },
  ]);
  const body = "\uFEFFInvoice Number,Department,Amount\n00123,Flowers,10.125\n";
  const first = await stage(saved.id, "repeat.csv", body);
  expect((await confirmExchangeImport(owner, first.jobId)).ok).toBe(true);
  const again = await stage(saved.id, "repeat.csv", body);
  expect(again.summary.unchanged).toBe(1);
  expect((await confirmExchangeImport(owner, again.jobId)).ok).toBe(true);
  expect(await countInvoices("00123")).toBe(1);
  expect((await invoiceByNumber("00123")).amount).toBe("10.1250");
});

it("reads a chosen worksheet and a later header row", async () => {
  const saved = await profile("Worksheet export", [
    { sourceHeader: "Invoice Number", fieldKey: "invoice_number" },
    { sourceHeader: "Department", fieldKey: "department" },
    { sourceHeader: "Amount", fieldKey: "amount" },
  ], { fileFormat: "xlsx", worksheet: "Invoices", headerRow: 2 });
  const buffer = await workbook((book) => {
    book.addWorksheet("Notes").addRow(["Do not import this"]);
    const sheet = book.addWorksheet("Invoices");
    sheet.addRow(["Title only"]);
    sheet.addRow(["Invoice Number", "Department", "Amount"]);
    sheet.addRow(["WS-1", "Flowers", 10]);
    sheet.addRow([null, null, null]);
    sheet.addRow(["WS-2", "Events", 20]);
  });
  const staged = await stage(saved.id, "sheets.xlsx", buffer);
  expect(staged.summary.create).toBe(2);
  expect((await confirmExchangeImport(owner, staged.jobId)).ok).toBe(true);
  expect(await countInvoices("WS-1")).toBe(1);
  expect(await countInvoices("WS-2")).toBe(1);
});

it("round-trips percentage cells and leaves a plain number as points", async () => {
  const saved = await profile("Rate export", [
    { sourceHeader: "Invoice Number", fieldKey: "invoice_number" },
    { sourceHeader: "Department", fieldKey: "department" },
    { sourceHeader: "Rate", fieldKey: "commission_rate" },
  ], { fileFormat: "xlsx" });
  const buffer = await workbook((book) => {
    const sheet = book.addWorksheet("Rates");
    sheet.addRow(["Invoice Number", "Department", "Rate"]);
    sheet.addRow(["PCT-1", "Flowers", 0.125]);
    sheet.getCell("C2").numFmt = "0.00%";
    sheet.addRow(["PCT-2", "Flowers", 0.125]);
  });
  const staged = await stage(saved.id, "rates.xlsx", buffer);
  expect((await confirmExchangeImport(owner, staged.jobId)).ok).toBe(true);
  const formatted = await invoiceByNumber("PCT-1");
  const plain = await invoiceByNumber("PCT-2");
  const values = await withTenant(owner, () => currentDb().select().from(fieldValues));
  expect(values.find((row) => row.recordId === formatted.id && row.fieldId === rateFieldId)?.valueDecimal).toBe("12.5000");
  expect(values.find((row) => row.recordId === plain.id && row.fieldId === rateFieldId)?.valueDecimal).toBe("0.1250");
  const csv = await profile("Rate csv", [
    { sourceHeader: "Invoice Number", fieldKey: "invoice_number" },
    { sourceHeader: "Department", fieldKey: "department" },
    { sourceHeader: "Rate", fieldKey: "commission_rate" },
  ]);
  const csvStage = await stage(csv.id, "rates.csv", "Invoice Number,Department,Rate\nPCT-3,Flowers,12.5%\n");
  expect((await confirmExchangeImport(owner, csvStage.jobId)).ok).toBe(true);
  const fromCsv = await invoiceByNumber("PCT-3");
  const stored = await withTenant(owner, () => currentDb().select().from(fieldValues));
  expect(stored.find((row) => row.recordId === fromCsv.id && row.fieldId === rateFieldId)?.valueDecimal).toBe("12.5000");
});

it("rejects a file that repeats an identity and saves nothing from it", async () => {
  const before = await countInvoices();
  const saved = await profile("Duplicate file", [
    { sourceHeader: "Invoice Number", fieldKey: "invoice_number" },
    { sourceHeader: "Department", fieldKey: "department" },
  ]);
  const staged = await stage(saved.id, "dup.csv", "Invoice Number,Department\nDUP-1,Flowers\nDUP-1,Flowers\n");
  expect(staged.summary.duplicate).toBe(2);
  const confirmed = await confirmExchangeImport(owner, staged.jobId);
  expect(confirmed.ok).toBe(false);
  expect(await countInvoices()).toBe(before);
  expect(await countInvoices("DUP-1")).toBe(0);
});

it("rejects an ambiguous match and a create that already exists", async () => {
  await withTenant(owner, () => currentDb().insert(salesInvoices).values([
    { department: "Flowers", invoiceNumber: "AMB-1", sourceSheet: "Data exchange", sourceRow: 1 },
    { department: "Flowers", invoiceNumber: "AMB-1", sourceSheet: "Data exchange", sourceRow: 2 },
  ]));
  const saved = await profile("Ambiguous file", [
    { sourceHeader: "Invoice Number", fieldKey: "invoice_number" },
    { sourceHeader: "Department", fieldKey: "department" },
    { sourceHeader: "Amount", fieldKey: "amount" },
  ], { importMode: "update" });
  const staged = await stage(saved.id, "amb.csv", "Invoice Number,Department,Amount\nAMB-1,Flowers,9\n");
  expect(staged.summary.ambiguous).toBe(1);
  expect((await confirmExchangeImport(owner, staged.jobId)).ok).toBe(false);
  const createOnly = await profile("Create only", [
    { sourceHeader: "Invoice Number", fieldKey: "invoice_number" },
    { sourceHeader: "Department", fieldKey: "department" },
  ], { importMode: "create" });
  const existing = await stage(createOnly.id, "exists.csv", "Invoice Number,Department\nEN-1,Flowers\n");
  expect(existing.summary.reject).toBe(1);
  expect((await confirmExchangeImport(owner, existing.jobId)).ok).toBe(false);
});

it("preserves an unmapped manual cost and clears one only when asked", async () => {
  const full = await profile("Costs", [
    { sourceHeader: "Invoice Number", fieldKey: "invoice_number" },
    { sourceHeader: "Department", fieldKey: "department" },
    { sourceHeader: "Amount", fieldKey: "amount" },
    { sourceHeader: "Materials", fieldKey: "material_packaging_cost" },
    { sourceHeader: "Delivery", fieldKey: "actual_delivery_expense" },
    { sourceHeader: "Other", fieldKey: "other_direct_expenses" },
  ]);
  const created = await stage(full.id, "costs.csv", "Invoice Number,Department,Amount,Materials,Delivery,Other\nMAN-1,Flowers,100,10,15,2\n");
  expect((await confirmExchangeImport(owner, created.jobId)).ok).toBe(true);
  const amountOnly = await profile("Amount only", [
    { sourceHeader: "Invoice Number", fieldKey: "invoice_number" },
    { sourceHeader: "Department", fieldKey: "department" },
    { sourceHeader: "Amount", fieldKey: "amount" },
  ]);
  const updated = await stage(amountOnly.id, "amount.csv", "Invoice Number,Department,Amount\nMAN-1,Flowers,110\n");
  expect(updated.summary.update).toBe(1);
  expect((await confirmExchangeImport(owner, updated.jobId)).ok).toBe(true);
  const kept = await invoiceByNumber("MAN-1");
  expect(kept.amount).toBe("110.0000");
  expect(kept.actualDeliveryExpense).toBe("15.0000");
  expect(kept.otherDirectExpenses).toBe("2.0000");
  const clearing = await profile("Clear delivery", [
    { sourceHeader: "Invoice Number", fieldKey: "invoice_number" },
    { sourceHeader: "Department", fieldKey: "department" },
    { sourceHeader: "Delivery", fieldKey: "actual_delivery_expense" },
  ]);
  const cleared = await stage(clearing.id, "clear.csv", "Invoice Number,Department,Delivery\nMAN-1,Flowers,(clear)\n");
  expect((await confirmExchangeImport(owner, cleared.jobId)).ok).toBe(true);
  expect((await invoiceByNumber("MAN-1")).actualDeliveryExpense).toBeNull();
  const zero = await stage(clearing.id, "zero.csv", "Invoice Number,Department,Delivery\nMAN-1,Flowers,0\n");
  expect((await confirmExchangeImport(owner, zero.jobId)).ok).toBe(true);
  expect((await invoiceByNumber("MAN-1")).actualDeliveryExpense).toBe("0.0000");
});

it("refuses calculated columns, formulas, macros, and an invalid row", async () => {
  const calculated = await saveExchangeProfile(owner, {
    name: "Calculated map",
    sourceLabel: "Calculated map",
    fileFormat: "csv",
    datasetKey: "sales_invoice",
    headerRow: 1,
    worksheet: "",
    identityFields: ["department", "invoice_number"],
    defaults: {},
    importMode: "upsert",
    mappings: [{ sourceHeader: "GP", fieldKey: "calculated_gp", required: false }],
  });
  expect(calculated.ok).toBe(false);
  const saved = await profile("Unsafe", [
    { sourceHeader: "Invoice Number", fieldKey: "invoice_number" },
    { sourceHeader: "Department", fieldKey: "department" },
    { sourceHeader: "Amount", fieldKey: "amount" },
  ], { fileFormat: "xlsx" });
  const formulaFile = await workbook((book) => {
    const sheet = book.addWorksheet("Sheet1");
    sheet.addRow(["Invoice Number", "Department", "Amount"]);
    sheet.getCell("A2").value = { formula: "1+1", result: 2 };
  });
  const formulaStage = await stageExchangeImport(owner, saved.id, "formula.xlsx", formulaFile);
  expect(formulaStage.ok).toBe(false);
  if (!formulaStage.ok) expect(formulaStage.error).toMatch(/formula/i);
  const external = await workbook((book) => {
    const sheet = book.addWorksheet("Sheet1");
    sheet.getCell("A1").value = { formula: "'[other.xlsx]Sheet1'!A1", result: "x" };
  });
  const externalStage = await stageExchangeImport(owner, saved.id, "external.xlsx", external);
  expect(externalStage.ok).toBe(false);
  const macro = await stageExchangeImport(owner, saved.id, "macro.xlsx", Buffer.from("vbaProject"));
  expect(macro.ok).toBe(false);
  const before = await countInvoices();
  const csv = await profile("Invalid amount", [
    { sourceHeader: "Invoice Number", fieldKey: "invoice_number" },
    { sourceHeader: "Department", fieldKey: "department" },
    { sourceHeader: "Amount", fieldKey: "amount" },
  ]);
  const invalid = await stage(csv.id, "bad.csv", "Invoice Number,Department,Amount\nBAD-1,Flowers,not-a-number\nGOOD-1,Flowers,5\n");
  expect(invalid.summary.reject).toBeGreaterThan(0);
  expect((await confirmExchangeImport(owner, invalid.jobId)).ok).toBe(false);
  expect(await countInvoices()).toBe(before);
  const detail = await exchangeJobDetail(owner, invalid.jobId);
  expect(detail?.job.errors.some((error) => error.reason.length > 0)).toBe(true);
});

it("rolls back a confirmation that fails while writing", async () => {
  const saved = await profile("Rollback", [
    { sourceHeader: "Invoice Number", fieldKey: "invoice_number" },
    { sourceHeader: "Department", fieldKey: "department" },
    { sourceHeader: "Amount", fieldKey: "amount" },
  ]);
  const staged = await stage(saved.id, "roll.csv", "Invoice Number,Department,Amount\nROLL-1,Flowers,8\n");
  await withTenant(owner, async () => {
    const rows = await currentDb().select().from(exchangeJobRows);
    const target = rows.find((row) => row.payload?.invoice_number === "ROLL-1");
    if (!target) throw new Error("staged row missing");
    await currentDb().update(exchangeJobRows).set({ payload: { ...target.payload, amount: "not-a-number" } }).where(eq(exchangeJobRows.id, target.id));
  });
  await expect(confirmExchangeImport(owner, staged.jobId)).rejects.toThrow();
  expect(await countInvoices("ROLL-1")).toBe(0);
  const detail = await exchangeJobDetail(owner, staged.jobId);
  expect(detail?.job.status).toBe("preview");
});

it("lets only one of two confirmations write the file", async () => {
  const saved = await profile("Concurrent", [
    { sourceHeader: "Invoice Number", fieldKey: "invoice_number" },
    { sourceHeader: "Department", fieldKey: "department" },
  ]);
  const staged = await stage(saved.id, "once.csv", "Invoice Number,Department\nONCE-1,Flowers\n");
  const results = await Promise.all([confirmExchangeImport(owner, staged.jobId), confirmExchangeImport(finance, staged.jobId)]);
  expect(results.filter((result) => result.ok).length).toBe(1);
  expect(await countInvoices("ONCE-1")).toBe(1);
});

it("hides another tenant and a confidential field", async () => {
  const jobs = await listExchangeJobs(lab);
  expect(jobs.length).toBe(0);
  const denied = await stageExchangeImport(sales, "missing", "x.csv", Buffer.from("a"));
  expect(denied.ok).toBe(false);
  const exported = await exportDataset(finance, { format: "csv" });
  expect(exported.ok).toBe(true);
  if (exported.ok) {
    const text = exported.body.toString("utf8");
    expect(text).not.toContain("Secret note");
    expect(text).toContain("5783.0920");
    expect(text).toContain("#INV-SAMPLE-500");
  }
  const ownerExport = await exportDataset(owner, { format: "csv" });
  expect(ownerExport.ok).toBe(true);
  if (ownerExport.ok) expect(ownerExport.body.toString("utf8")).toContain("Secret note");
});

it("versions a mapping without dropping the previous field rows", async () => {
  const saved = await profile("Versioned", [{ sourceHeader: "Invoice Number", fieldKey: "invoice_number" }, { sourceHeader: "Department", fieldKey: "department" }]);
  const revised = await profile("Versioned", [{ sourceHeader: "Inv No", fieldKey: "invoice_number" }, { sourceHeader: "Branch", fieldKey: "department" }]);
  expect(revised.version).toBe(saved.version + 1);
  const rows = await withTenant(owner, () => currentDb().select().from(exchangeProfileFields).where(eq(exchangeProfileFields.profileId, saved.id)));
  expect(rows.some((row) => row.version === saved.version && row.sourceHeader === "Invoice Number")).toBe(true);
  expect(rows.some((row) => row.version === revised.version && row.sourceHeader === "Inv No")).toBe(true);
});

it("guards exported cells that a spreadsheet would treat as formulas", async () => {
  const saved = await profile("Lead text", [
    { sourceHeader: "Invoice Number", fieldKey: "invoice_number" },
    { sourceHeader: "Department", fieldKey: "department" },
    { sourceHeader: "Lead", fieldKey: "lead_id" },
  ]);
  const staged = await stage(saved.id, "lead.csv", "Invoice Number,Department,Lead\nLEAD-1,Flowers,=1+1\n");
  expect((await confirmExchangeImport(owner, staged.jobId)).ok).toBe(true);
  const exported = await exportDataset(owner, { format: "csv" });
  expect(exported.ok).toBe(true);
  if (exported.ok) expect(exported.body.toString("utf8")).toContain("'=1+1");
  const denied = await exportDataset(sales, { format: "xlsx" });
  expect(denied.ok).toBe(false);
  const workbookExport = await exportDataset(owner, { format: "xlsx" });
  expect(workbookExport.ok).toBe(true);
  if (!workbookExport.ok) return;
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(workbookExport.body as unknown as Parameters<ExcelJS.Workbook["xlsx"]["load"]>[0]);
  const sheet = book.worksheets[0];
  const header = sheet.getRow(1).values as Array<string | undefined>;
  const rateColumn = header.findIndex((value) => value === "Commission rate");
  const leadColumn = header.findIndex((value) => value === "Lead ID");
  const numberColumn = header.findIndex((value) => value === "Invoice Number");
  expect(rateColumn).toBeGreaterThan(0);
  let formatted = false;
  let guarded = false;
  sheet.eachRow((row, index) => {
    if (index === 1) return;
    if (row.getCell(numberColumn).value === "PCT-1") {
      const rate = row.getCell(rateColumn);
      expect(rate.numFmt).toContain("%");
      expect(rate.value).toBeCloseTo(0.125, 4);
      formatted = true;
    }
    if (row.getCell(leadColumn).value === "'=1+1") guarded = true;
  });
  expect(formatted).toBe(true);
  expect(guarded).toBe(true);
});

it("reads a day-first date as a calendar date", async () => {
  const saved = await profile("Dates", [
    { sourceHeader: "Invoice Number", fieldKey: "invoice_number" },
    { sourceHeader: "Department", fieldKey: "department" },
    { sourceHeader: "Order Date", fieldKey: "order_date" },
  ]);
  const staged = await stage(saved.id, "dates.csv", "Invoice Number,Department,Order Date\nDATE-1,Flowers,15/06/2024\n");
  expect((await confirmExchangeImport(owner, staged.jobId)).ok).toBe(true);
  expect(String((await invoiceByNumber("DATE-1")).orderDate).slice(0, 10)).toBe("2024-06-15");
});

it("measures 100, 1000, and 10000 invoice recalculations", async () => {
  const admin = postgres(databaseUrl, { max: 1 });
  const measurements: { records: number; milliseconds: number; queries: number; calculations: number; persistedRows: number }[] = [];
  for (const size of [100, 1000, 10000]) {
    await admin`delete from current_calculations where invoice_id in (select id from sales_invoices)`;
    await admin`delete from calculation_snapshots where invoice_id in (select id from sales_invoices)`;
    await admin`delete from sales_invoices`;
    for (let offset = 0; offset < size; offset += 500) {
      const chunk = Array.from({ length: Math.min(500, size - offset) }, (_, index) => ({
        department: "Flowers",
        invoiceNumber: `BENCH-${offset + index}`,
        amount: "100.0000",
        materialPackagingCost: "10.0000",
        actualDeliveryExpense: "5.0000",
        otherDirectExpenses: "0.0000",
        sourceSheet: "Benchmark",
        sourceRow: offset + index + 1,
      }));
      await withTenant(owner, () => currentDb().insert(salesInvoices).values(chunk));
    }
    const started = performance.now();
    const stats = await withTenant(owner, () => recalculateDataset("sales_invoice", currentDb()));
    measurements.push({ records: stats.persistedRows, milliseconds: Math.round(performance.now() - started), queries: stats.queries, calculations: stats.calculations, persistedRows: stats.persistedRows });
  }
  await withTenant(owner, () => currentDb().insert(salesInvoices).values({
    department: "Flowers",
    invoiceNumber: "#INV-SAMPLE-500",
    orderDate: "2024-06-15",
    amount: "7676.8000",
    materialPackagingCost: "1473.7080",
    actualDeliveryExpense: "420.0000",
    otherDirectExpenses: "0.0000",
    sourceSheet: "Flowers import",
    sourceRow: 2,
  }));
  await withTenant(owner, () => recalculateAll(currentDb()));
  await admin.end({ timeout: 5 });
  const sample = await invoiceByNumber("#INV-SAMPLE-500");
  const stored = await withTenant(owner, () => currentDb().select().from(currentCalculations).where(eq(currentCalculations.invoiceId, sample.id)));
  expect(stored.find((row) => row.fieldKey === "calculated_gp")?.resultNumeric).toBe("5783.0920");
  console.log(`EXCHANGE_BENCH ${JSON.stringify(measurements)}`);
  expect(measurements.map((row) => row.records)).toEqual([100, 1000, 10000]);
  expect(measurements[0].calculations).toBe(300);
  expect(measurements[1].calculations).toBe(3000);
  expect(measurements[2].calculations).toBe(30000);
}, 180_000);
