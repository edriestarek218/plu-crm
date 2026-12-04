import { technicalSession } from "@/test/technical-session";
import { randomUUID } from "node:crypto";
import ExcelJS from "exceljs";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import bcrypt from "bcryptjs";
import { afterAll, beforeAll, expect, it } from "vitest";
import { displayFieldText } from "@/lib/field-display";
import { AccessError, type Session } from "@/server/access";
import {
  canReadField,
  changeFieldDataType,
  createDataset,
  createField,
  deleteField,
  loadOperationalInvoiceColumns,
  moveField,
  saveConfigurableValue,
  saveInvoiceFieldValues,
  updateFieldPresentation,
} from "@/server/columns";
import { appDatabaseUrl, db, sql as appSql } from "@/server/db";
import {
  currentCalculations,
  datasets,
  fieldRevisions,
  fieldValues,
  fields,
  formulaDependencies,
  formulaVersions,
  formulas,
  organizationMemberships,
  roles,
  permissionGrants,
  salesInvoices,
  userRoles,
  users,
} from "@/server/db/schema";
import { PUBLISHED_EXPRESSIONS } from "@/server/formula/engine";
import { parseFormula, referencedFields } from "@/server/formula/parser";
import { TENANT_GRANTS } from "@/server/permissions";
import { commitImport, stageImport } from "@/server/import-workbook";
import { recalculateAll } from "@/server/invoices";

const databaseUrl = process.env.DATABASE_URL ?? "";
let devOrg = "";
let labOrg = "";

beforeAll(async () => {
  if (!databaseUrl.endsWith("/plu_test")) throw new Error(`Refusing to run column tests against ${databaseUrl}`);
  const admin = postgres(databaseUrl, { max: 1 });
  await migrate(drizzle(admin), { migrationsFolder: "drizzle" });
  const orgs = await admin<{ key: string; id: string }[]>`select key, id from organizations where key in ('plu-dev', 'isolation-lab')`;
  devOrg = orgs.find((org) => org.key === "plu-dev")?.id ?? "";
  labOrg = orgs.find((org) => org.key === "isolation-lab")?.id ?? "";
  await admin`TRUNCATE TABLE
    customer_activities, customer_external_refs, contacts, customers,
    exchange_job_rows, exchange_jobs, exchange_profile_fields, exchange_profile_events, exchange_profiles,
    field_values, field_permissions, field_revisions,
    calculation_snapshots, current_calculations, formula_test_results, formula_dependencies,
    formula_test_cases, formula_versions, formulas, import_batch_rows, sales_invoices,
    import_batches, audit_events, page_configs, fields, datasets, import_field_mappings,
    external_source_references, employees, organization_memberships, permission_grants,
    user_roles, users, roles
    RESTART IDENTITY CASCADE`;
  await admin.end({ timeout: 5 });
  await appSql`select set_config('app.current_org', ${devOrg}, false)`;
  const passwordHash = await bcrypt.hash("test-password", 4);
  const insertedRoles = await db.insert(roles).values([{ code: "owner" }, { code: "finance" }, { code: "sales" }, { code: "marketing" }, { code: "platform_administrator" }]).returning();
  const roleId = Object.fromEntries(insertedRoles.map((role) => [role.code, role.id]));
  const inserted = await db
    .insert(users)
    .values([
      { email: "owner@columns.plu", name: "Owner", passwordHash },
      { email: "finance@columns.plu", name: "Finance", passwordHash },
      { email: "sales@columns.plu", name: "Sales", passwordHash },
      { email: "marketing@columns.plu", name: "Marketing", passwordHash },
      { email: "admin@columns.plu", name: "Platform Administrator", passwordHash },
    ])
    .returning();
  const byEmail = Object.fromEntries(inserted.map((user) => [user.email, user]));
  await db.insert(userRoles).values([
    { userId: byEmail["owner@columns.plu"].id, roleId: roleId.owner },
    { userId: byEmail["finance@columns.plu"].id, roleId: roleId.finance },
    { userId: byEmail["sales@columns.plu"].id, roleId: roleId.sales },
    { userId: byEmail["marketing@columns.plu"].id, roleId: roleId.marketing },
    { userId: byEmail["admin@columns.plu"].id, roleId: roleId.platform_administrator },
  ]);
  await db.insert(organizationMemberships).values([
    { organizationId: devOrg, userId: byEmail["owner@columns.plu"].id },
    { organizationId: devOrg, userId: byEmail["finance@columns.plu"].id },
    { organizationId: devOrg, userId: byEmail["sales@columns.plu"].id },
    { organizationId: devOrg, userId: byEmail["marketing@columns.plu"].id },
  ]);
  await db.insert(permissionGrants).values(
    (["owner", "finance", "sales", "marketing"] as const).flatMap((code) =>
      TENANT_GRANTS[code].map(([resource, action]) => ({
        organizationId: devOrg,
        roleId: roleId[code],
        resource,
        action,
      })),
    ),
  );
  await appSql`select set_config('app.current_org', ${labOrg}, false)`;
  await db.insert(organizationMemberships).values({ organizationId: labOrg, userId: byEmail["owner@columns.plu"].id });
  await db.insert(permissionGrants).values(
    TENANT_GRANTS.owner.map(([resource, action]) => ({
      organizationId: labOrg,
      roleId: roleId.owner,
      resource,
      action,
    })),
  );
  await appSql`select set_config('app.current_org', ${devOrg}, false)`;
  const [dataset] = await db.insert(datasets).values({ key: "sales_invoice", name: "Sales invoices" }).returning();
  await db.insert(fields).values([
    { datasetId: dataset.id, key: "invoice_number", dataType: "text", sourceKind: "imported", label: "Invoice Number", sortOrder: 10, required: true, protected: true },
    { datasetId: dataset.id, key: "amount", dataType: "decimal", sourceKind: "imported", label: "amount", sortOrder: 20 },
    { datasetId: dataset.id, key: "material_packaging_cost", dataType: "decimal", sourceKind: "imported", label: "Materials", sortOrder: 30 },
    { datasetId: dataset.id, key: "actual_delivery_expense", dataType: "decimal", sourceKind: "manual", label: "Actual delivery expense", sortOrder: 40 },
    { datasetId: dataset.id, key: "other_direct_expenses", dataType: "decimal", sourceKind: "manual", label: "Other direct expenses", sortOrder: 50 },
    { datasetId: dataset.id, key: "calculated_gp", dataType: "decimal", sourceKind: "calculated", label: "Calculated GP", sortOrder: 60 },
  ]);
  const [formula] = await db
    .insert(formulas)
    .values({ datasetId: dataset.id, key: "EQ-FIN-GP-001", name: "Calculated gross profit", outputFieldKey: "calculated_gp", status: "published" })
    .returning();
  const expression = PUBLISHED_EXPRESSIONS["EQ-FIN-GP-001"];
  const [version] = await db
    .insert(formulaVersions)
    .values({
      formulaId: formula.id,
      version: 1,
      expression,
      originalFormula: expression,
      sourceWorkbook: "P&L — Finance Operations — LIVE.xlsx",
      sourceSheet: "Flowers import",
      sourceCell: "L2",
      status: "published",
    })
    .returning();
  await db.update(formulas).set({ publishedVersionId: version.id }).where(eq(formulas.id, formula.id));
  const refs = referencedFields(parseFormula(expression));
  if (refs.length) await db.insert(formulaDependencies).values(refs.map((fieldKey) => ({ versionId: version.id, fieldKey })));
  await db.insert(salesInvoices).values({
    department: "Flowers",
    invoiceNumber: "#INV-COL",
    leadId: "L",
    amount: "1000",
    materialPackagingCost: "400",
    actualDeliveryExpense: "50",
    otherDirectExpenses: "0",
    sourceSheet: "Flowers import",
    sourceRow: 2,
  });
  await recalculateAll();
}, 60_000);

afterAll(async () => {
  await appSql.end({ timeout: 5 });
});

function session(email: string, role: "owner" | "finance" | "sales" | "marketing", userId: string, organizationId = devOrg): Session {
  return {
    userId,
    email,
    name: role,
    roles: [role],
    organizationId,
    organizationName: "PLU Development",
    synthetic: true,
    grants: TENANT_GRANTS[role].map(([resource, action]) => `${resource}:${action}`),
  };
}

async function accounts() {
  const rows = await db.select().from(users);
  return Object.fromEntries(rows.map((user) => [user.email, user]));
}

it("adds, renames, reorders, and hides a column without changing a published result", async () => {
  const people = await accounts();
  const owner = session("owner@columns.plu", "owner", people["owner@columns.plu"].id);
  const before = await db.select().from(currentCalculations);
  const gp = before.find((item) => item.fieldKey === "calculated_gp")?.resultNumeric;
  const created = await createField(technicalSession(owner), { key: "internal_note", label: "Internal note", labelAr: "ملاحظة", dataType: "text", sourceKind: "manual", description: "Owner note" });
  expect(created.ok).toBe(true);
  if (!created.ok) return;
  const [amount] = await db.select().from(fields).where(eq(fields.key, "amount"));
  const renamed = await updateFieldPresentation(technicalSession(owner), amount.id, {
    label: "Imported amount",
    description: amount.description,
    sortOrder: amount.sortOrder,
    hidden: false,
    required: false,
    archived: false,
  });
  expect(renamed.ok).toBe(true);
  const [stillAmount] = await db.select().from(fields).where(eq(fields.id, amount.id));
  expect(stillAmount.key).toBe("amount");
  expect(stillAmount.label).toBe("Imported amount");
  await recalculateAll();
  const after = await db.select().from(currentCalculations);
  expect(after.find((item) => item.fieldKey === "calculated_gp")?.resultNumeric).toBe(gp);
  expect(PUBLISHED_EXPRESSIONS["EQ-FIN-GP-001"]).toContain("amount");
  const moved = await moveField(technicalSession(owner), created.id, "up");
  expect(moved.ok).toBe(true);
  const [note] = await db.select().from(fields).where(eq(fields.id, created.id));
  expect(note.sortOrder).toBeLessThan(70);
  const hidden = await updateFieldPresentation(technicalSession(owner), created.id, {
    label: note.label,
    description: note.description,
    sortOrder: note.sortOrder,
    hidden: true,
    required: false,
    archived: false,
  });
  expect(hidden.ok).toBe(true);
  const history = await db.select().from(fieldRevisions).where(eq(fieldRevisions.fieldId, created.id));
  expect(history.length).toBeGreaterThan(0);
});

it("rejects unauthorized configuration, referenced deletion, and unsafe type changes", async () => {
  const people = await accounts();
  const owner = session("owner@columns.plu", "owner", people["owner@columns.plu"].id);
  const finance = session("finance@columns.plu", "finance", people["finance@columns.plu"].id);
  const sales = session("sales@columns.plu", "sales", people["sales@columns.plu"].id);
  const marketing = session("marketing@columns.plu", "marketing", people["marketing@columns.plu"].id);
  const platform: Session = {
    userId: people["admin@columns.plu"].id,
    email: "admin@columns.plu",
    name: "Platform Administrator",
    roles: ["platform_administrator"],
    organizationId: null,
    organizationName: null,
    synthetic: false,
    grants: ["platform.dashboard:read"],
  };
  expect((await createField(finance, { key: "finance_note", label: "Nope", dataType: "text", sourceKind: "manual", description: "" })).ok).toBe(false);
  expect((await createField(sales, { key: "sales_note", label: "Nope", dataType: "text", sourceKind: "manual", description: "" })).ok).toBe(false);
  expect((await createField(marketing, { key: "marketing_note", label: "Nope", dataType: "text", sourceKind: "manual", description: "" })).ok).toBe(false);
  expect((await updateFieldPresentation(platform, people["owner@columns.plu"].id, { label: "x", description: "", sortOrder: 1, hidden: false, required: false, archived: false })).ok).toBe(false);
  const [amount] = await db.select().from(fields).where(eq(fields.key, "amount"));
  expect((await deleteField(technicalSession(owner), amount.id)).ok).toBe(false);
  expect((await updateFieldPresentation(technicalSession(owner), amount.id, { label: amount.label, description: "", sortOrder: amount.sortOrder, hidden: false, required: false, archived: true })).ok).toBe(false);
  expect((await changeFieldDataType(technicalSession(owner), amount.id, "integer")).ok).toBe(false);
  const [invoiceNumber] = await db.select().from(fields).where(eq(fields.key, "invoice_number"));
  expect((await updateFieldPresentation(technicalSession(owner), invoiceNumber.id, { label: invoiceNumber.label, description: "", sortOrder: invoiceNumber.sortOrder, hidden: true, required: true, archived: false })).ok).toBe(false);
  const [still] = await db.select().from(fields).where(eq(fields.id, amount.id));
  expect(still.archived).toBe(false);
  expect(still.dataType).toBe("decimal");
});

it("validates required values and types, archives without deleting history, and isolates tenants", async () => {
  const people = await accounts();
  const owner = session("owner@columns.plu", "owner", people["owner@columns.plu"].id);
  const finance = session("finance@columns.plu", "finance", people["finance@columns.plu"].id);
  const created = await createField(technicalSession(owner), {
    key: "bonus_points",
    label: "Bonus points",
    dataType: "integer",
    sourceKind: "manual",
    description: "Whole points",
    required: true,
    permissions: [
      { roleCode: "owner", canRead: true, canWrite: true },
      { roleCode: "finance", canRead: true, canWrite: false },
    ],
  });
  expect(created.ok).toBe(true);
  if (!created.ok) return;
  const recordId = randomUUID();
  expect((await saveConfigurableValue(owner, created.id, recordId, "")).ok).toBe(false);
  expect((await saveConfigurableValue(owner, created.id, recordId, "1.5")).ok).toBe(false);
  expect((await saveConfigurableValue(finance, created.id, recordId, "2")).ok).toBe(false);
  expect((await saveConfigurableValue(owner, created.id, recordId, "2")).ok).toBe(true);
  const [stored] = await db.select().from(fieldValues).where(eq(fieldValues.fieldId, created.id));
  expect(stored.valueInteger).toBe(2);
  expect(stored.valueText).toBeNull();
  expect(await canReadField(finance, created.id)).toBe(true);
  expect(await canReadField(session("sales@columns.plu", "sales", people["sales@columns.plu"].id), created.id)).toBe(false);
  const promoted = await changeFieldDataType(technicalSession(owner), created.id, "decimal");
  expect(promoted.ok).toBe(true);
  const blocked = await changeFieldDataType(technicalSession(owner), created.id, "text");
  expect(blocked.ok).toBe(false);
  const [promotedField] = await db.select().from(fields).where(eq(fields.id, created.id));
  expect(promotedField.dataType).toBe("decimal");
  const empty = await createField(technicalSession(owner), { key: "empty_text", label: "Empty text", dataType: "text", sourceKind: "manual", description: "" });
  expect(empty.ok).toBe(true);
  if (!empty.ok) return;
  expect((await changeFieldDataType(technicalSession(owner), empty.id, "integer")).ok).toBe(false);
  expect((await changeFieldDataType(technicalSession(owner), empty.id, "integer", { approvedMigration: true })).ok).toBe(true);
  const [retyped] = await db.select().from(fields).where(eq(fields.id, empty.id));
  expect(retyped.dataType).toBe("integer");
  const archived = await updateFieldPresentation(technicalSession(owner), retyped.id, { label: retyped.label, description: "", sortOrder: retyped.sortOrder, hidden: false, required: false, archived: true });
  expect(archived.ok).toBe(true);
  const [archivedRow] = await db.select().from(fields).where(eq(fields.id, retyped.id));
  expect(archivedRow.archived).toBe(true);
  expect((await deleteField(technicalSession(owner), created.id)).error).toMatch(/archived/i);
  const [kept] = await db.select().from(fieldValues).where(eq(fieldValues.fieldId, created.id));
  expect(kept.valueDecimal).toBe("2.0000");
  const lab = session("owner@columns.plu", "owner", people["owner@columns.plu"].id, labOrg);
  const dataset = await createDataset(technicalSession(lab), { key: "customer_profile", name: "Customers", nameAr: "العملاء" });
  expect(dataset.ok).toBe(true);
  const labField = await createField(technicalSession(lab), { datasetKey: "customer_profile", key: "profile_note", label: "Profile note", dataType: "text", sourceKind: "manual", description: "" });
  expect(labField.ok).toBe(true);
  if (!labField.ok) return;
  expect(await canReadField(owner, labField.id)).toBe(false);
  expect(await canReadField(lab, created.id)).toBe(false);
  const hidden = await db.select().from(fields).where(eq(fields.key, "profile_note"));
  expect(hidden).toHaveLength(0);
});

it("shows a custom column on the invoice grid, keeps its value, and imports only an explicit header", async () => {
  const people = await accounts();
  const owner = session("owner@columns.plu", "owner", people["owner@columns.plu"].id);
  const finance = session("finance@columns.plu", "finance", people["finance@columns.plu"].id);
  const [invoice] = await db.select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, "#INV-COL"));
  const before = await db.select().from(currentCalculations).where(eq(currentCalculations.invoiceId, invoice.id));
  const gp = before.find((item) => item.fieldKey === "calculated_gp")?.resultNumeric;
  const created = await createField(technicalSession(owner), {
    key: "shelf_code",
    label: "Shelf code",
    dataType: "text",
    sourceKind: "manual",
    description: "A configurable column",
    permissions: [
      { roleCode: "owner", canRead: true, canWrite: true },
      { roleCode: "finance", canRead: true, canWrite: false },
    ],
  });
  expect(created.ok).toBe(true);
  if (!created.ok) return;
  const visible = await loadOperationalInvoiceColumns(owner, [invoice.id]);
  expect(visible.columns.map((column) => column.label)).toContain("Shelf code");
  expect(visible.columns.find((column) => column.fieldKey === "shelf_code")?.editable).toBe(true);
  const financeView = await loadOperationalInvoiceColumns(finance, [invoice.id]);
  expect(financeView.columns.find((column) => column.fieldKey === "shelf_code")?.editable).toBe(false);
  const financeWrite = await saveInvoiceFieldValues(finance, invoice.id, [{ fieldId: created.id, raw: "A-1" }]);
  expect(financeWrite.ok).toBe(false);
  if (!financeWrite.ok) expect(financeWrite.error).toBe("Forbidden");
  const direct = await saveConfigurableValue(finance, created.id, invoice.id, "A-1");
  expect(direct.ok).toBe(false);
  if (!direct.ok) expect(direct.error).toBe("Forbidden");
  expect(await db.select().from(fieldValues).where(eq(fieldValues.fieldId, created.id))).toHaveLength(0);
  expect((await saveInvoiceFieldValues(owner, invoice.id, [{ fieldId: created.id, raw: "A-1" }])).ok).toBe(true);
  const renamed = await updateFieldPresentation(technicalSession(owner), created.id, {
    label: "Shelf",
    description: "",
    sortOrder: 1,
    hidden: false,
    required: false,
    archived: false,
    permissions: [
      { roleCode: "owner", canRead: true, canWrite: true },
      { roleCode: "finance", canRead: true, canWrite: false },
    ],
  });
  expect(renamed.ok).toBe(true);
  const afterRename = await loadOperationalInvoiceColumns(owner, [invoice.id]);
  expect(afterRename.columns[0]?.label).toBe("Shelf");
  expect(afterRename.values[invoice.id]?.shelf_code).toBe("A-1");
  const [still] = await db.select().from(fields).where(eq(fields.id, created.id));
  expect(still.key).toBe("shelf_code");
  const hidden = await updateFieldPresentation(technicalSession(owner), created.id, {
    label: "Shelf",
    description: "",
    sortOrder: still.sortOrder,
    hidden: true,
    required: false,
    archived: false,
  });
  expect(hidden.ok).toBe(true);
  expect((await loadOperationalInvoiceColumns(owner, [invoice.id])).columns.some((column) => column.fieldKey === "shelf_code")).toBe(false);
  const [kept] = await db.select().from(fieldValues).where(eq(fieldValues.fieldId, created.id));
  expect(kept.valueText).toBe("A-1");
  const archived = await updateFieldPresentation(technicalSession(owner), created.id, {
    label: "Shelf",
    description: "",
    sortOrder: still.sortOrder,
    hidden: false,
    required: false,
    archived: true,
  });
  expect(archived.ok).toBe(true);
  const [archivedValue] = await db.select().from(fieldValues).where(eq(fieldValues.fieldId, created.id));
  expect(archivedValue.valueText).toBe("A-1");
  const percent = await createField(technicalSession(owner), { key: "bonus_rate", label: "Bonus rate", dataType: "percentage", sourceKind: "manual", description: "" });
  expect(percent.ok).toBe(true);
  if (!percent.ok) return;
  expect((await saveInvoiceFieldValues(owner, invoice.id, [{ fieldId: percent.id, raw: "12.5" }])).ok).toBe(true);
  const [rate] = await db.select().from(fieldValues).where(eq(fieldValues.fieldId, percent.id));
  expect(rate.valueDecimal).toBe("12.5000");
  expect(displayFieldText("percentage", rate.valueDecimal)).toBe("12.5%");
  const blockedHeader = await updateFieldPresentation(technicalSession(owner), percent.id, {
    label: "Bonus rate",
    description: "",
    sortOrder: 80,
    hidden: false,
    required: false,
    archived: false,
    importHeader: "amount",
  });
  expect(blockedHeader.ok).toBe(false);
  const mapped = await updateFieldPresentation(technicalSession(owner), percent.id, {
    label: "Bonus rate",
    description: "",
    sortOrder: 80,
    hidden: false,
    required: false,
    archived: false,
    importHeader: "Bonus rate",
    permissions: [
      { roleCode: "owner", canRead: true, canWrite: true },
      { roleCode: "finance", canRead: true, canWrite: false },
    ],
  });
  expect(mapped.ok).toBe(true);
  const refused = await stageImport(finance, "Flowers", "extra.xlsx", await workbookBuffer("12.5"));
  expect(refused.ok).toBe(true);
  if (!refused.ok || !refused.rows[0]) return;
  expect(refused.rows[0].errors.join(" ")).toMatch(/cannot import/i);
  const staged = await stageImport(owner, "Flowers", "extra.xlsx", await workbookBuffer("15"));
  expect(staged.ok).toBe(true);
  if (!staged.ok) return;
  const committed = await commitImport(owner, staged.batchId);
  expect(committed.ok).toBe(true);
  const [importedInvoice] = await db.select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, "#INV-IMPORT-1"));
  const importedForNew = (await db.select().from(fieldValues).where(eq(fieldValues.recordId, importedInvoice.id))).find((row) => row.fieldId === percent.id);
  expect(importedForNew?.valueDecimal).toBe("15.0000");
  const [originalRate] = await db.select().from(fieldValues).where(eq(fieldValues.recordId, invoice.id));
  const originalPercent = (await db.select().from(fieldValues).where(eq(fieldValues.recordId, invoice.id))).find((row) => row.fieldId === percent.id);
  expect(originalPercent?.valueDecimal).toBe("12.5000");
  const plain = await stageImport(owner, "Flowers", "plain.xlsx", await workbookBuffer(null));
  expect(plain.ok).toBe(true);
  if (!plain.ok) return;
  expect(plain.rows[0]?.errors ?? []).toEqual([]);
  expect((await commitImport(owner, plain.batchId)).ok).toBe(true);
  const keptOriginal = (await db.select().from(fieldValues).where(eq(fieldValues.recordId, invoice.id))).find((row) => row.fieldId === percent.id);
  const keptImport = (await db.select().from(fieldValues).where(eq(fieldValues.recordId, importedInvoice.id))).find((row) => row.fieldId === percent.id);
  expect(keptOriginal?.valueDecimal).toBe("12.5000");
  expect(keptImport?.valueDecimal).toBe("15.0000");
  expect(originalRate).toBeTruthy();
  const after = await db.select().from(currentCalculations).where(eq(currentCalculations.invoiceId, invoice.id));
  expect(after.find((item) => item.fieldKey === "calculated_gp")?.resultNumeric).toBe(gp);
  const lab = session("owner@columns.plu", "owner", people["owner@columns.plu"].id, labOrg);
  const other = await loadOperationalInvoiceColumns(lab, [invoice.id]);
  expect(other.columns.some((column) => column.fieldKey === "shelf_code" || column.fieldKey === "bonus_rate")).toBe(false);
});

async function workbookBuffer(bonus: string | null) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Flowers");
  const headers = [
    "Invoice Number",
    "Lead ID",
    "Order Date",
    "subtotal",
    "total_discount",
    "delivery_cost (customer charge)",
    "amount",
    "total_cost (materials + packaging)",
    "net_profit (Ososs provisional)",
    "Ossos Customer ID",
  ];
  if (bonus !== null) headers.push("Bonus rate");
  sheet.addRow(headers);
  const values = ["#INV-IMPORT-1", "L-1", "2026-11-02", 10, 0, 0, 10, 1, 9, "C-1"];
  if (bonus !== null) values.push(bonus);
  sheet.addRow(values);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
