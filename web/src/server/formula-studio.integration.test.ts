import { technicalSession } from "@/test/technical-session";
import ExcelJS from "exceljs";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import bcrypt from "bcryptjs";
import { afterAll, beforeAll, expect, it } from "vitest";
import { displayFieldText } from "@/lib/field-display";
import type { Session } from "@/server/access";
import { createCalculatedField, createDataset, createField, loadOperationalInvoiceColumns, saveConfigurableValue, saveInvoiceFieldValues, updateFieldPresentation } from "@/server/columns";
import { db, sql as appSql } from "@/server/db";
import {
  calculationResults,
  currentCalculations,
  datasets,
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
import {
  addFormulaTestCase,
  approveFormula,
  createDraftEquation,
  lockCalculationPeriod,
  publishFormula,
  saveDraft,
} from "@/server/formula-admin";
import { PUBLISHED_EXPRESSIONS } from "@/server/formula/engine";
import { parseFormula, referencedFields } from "@/server/formula/parser";
import { commitImport, stageImport } from "@/server/import-workbook";
import { recalculateAll } from "@/server/invoices";
import { TENANT_GRANTS } from "@/server/permissions";
import { currentDb, withTenant } from "@/server/tenant";

const databaseUrl = process.env.DATABASE_URL ?? "";
let devOrg = "";
let labOrg = "";

beforeAll(async () => {
  if (!databaseUrl.endsWith("/plu_test")) throw new Error(`Refusing to run formula tests against ${databaseUrl}`);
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
  const insertedRoles = await db.insert(roles).values([{ code: "owner" }, { code: "finance" }, { code: "platform_administrator" }]).returning();
  const roleId = Object.fromEntries(insertedRoles.map((role) => [role.code, role.id]));
  const inserted = await db
    .insert(users)
    .values([
      { email: "owner@formula.plu", name: "Owner", passwordHash },
      { email: "finance@formula.plu", name: "Finance", passwordHash },
      { email: "admin@formula.plu", name: "Platform Administrator", passwordHash },
    ])
    .returning();
  const byEmail = Object.fromEntries(inserted.map((user) => [user.email, user]));
  await db.insert(userRoles).values([
    { userId: byEmail["owner@formula.plu"].id, roleId: roleId.owner },
    { userId: byEmail["finance@formula.plu"].id, roleId: roleId.finance },
    { userId: byEmail["admin@formula.plu"].id, roleId: roleId.platform_administrator },
  ]);
  await db.insert(organizationMemberships).values([
    { organizationId: devOrg, userId: byEmail["owner@formula.plu"].id },
    { organizationId: devOrg, userId: byEmail["finance@formula.plu"].id },
  ]);
  await db.insert(permissionGrants).values(
    (["owner", "finance"] as const).flatMap((code) =>
      TENANT_GRANTS[code].map(([resource, action]) => ({ organizationId: devOrg, roleId: roleId[code], resource, action })),
    ),
  );
  await appSql`select set_config('app.current_org', ${labOrg}, false)`;
  await db.insert(organizationMemberships).values({ organizationId: labOrg, userId: byEmail["owner@formula.plu"].id });
  await db.insert(permissionGrants).values(
    TENANT_GRANTS.owner.map(([resource, action]) => ({ organizationId: labOrg, roleId: roleId.owner, resource, action })),
  );
  await appSql`select set_config('app.current_org', ${devOrg}, false)`;
  const [dataset] = await db.insert(datasets).values({ key: "sales_invoice", name: "Sales invoices" }).returning();
  await db.insert(fields).values([
    ["department", "text", "context", "Department"],
    ["invoice_number", "text", "imported", "Invoice Number"],
    ["lead_id", "text", "imported", "Lead ID"],
    ["order_date", "date", "imported", "Order Date"],
    ["amount", "decimal", "imported", "amount"],
    ["material_packaging_cost", "decimal", "imported", "Materials"],
    ["actual_delivery_expense", "decimal", "manual", "Actual delivery expense"],
    ["other_direct_expenses", "decimal", "manual", "Other direct expenses"],
    ["duplicate_count", "integer", "calculated", "Duplicate count"],
    ["calculated_gp", "decimal", "calculated", "Calculated GP"],
    ["exception_status", "text", "calculated", "Exception status"],
  ].map(([key, dataType, sourceKind, label], index) => ({
    datasetId: dataset.id,
    key,
    dataType,
    sourceKind,
    label,
    sortOrder: (index + 1) * 10,
  })));
  for (const [key, output] of [
    ["EQ-FIN-DUP-001", "duplicate_count"],
    ["EQ-FIN-GP-001", "calculated_gp"],
    ["EQ-FIN-STATUS-001", "exception_status"],
  ] as const) {
    const [formula] = await db.insert(formulas).values({ datasetId: dataset.id, key, name: key, outputFieldKey: output, status: "published" }).returning();
    const expression = PUBLISHED_EXPRESSIONS[key];
    const [version] = await db
      .insert(formulaVersions)
      .values({ formulaId: formula.id, version: 1, expression, originalFormula: expression, sourceWorkbook: "P&L — Finance Operations — LIVE.xlsx", sourceSheet: "Flowers import", sourceCell: "L2", status: "published" })
      .returning();
    await db.update(formulas).set({ publishedVersionId: version.id }).where(eq(formulas.id, formula.id));
    const refs = referencedFields(parseFormula(expression));
    if (refs.length) await db.insert(formulaDependencies).values(refs.map((fieldKey) => ({ versionId: version.id, fieldKey })));
  }
  await db.insert(salesInvoices).values([
    invoice("#INV-GP", "2024-06-15", "7676.8", "1473.708", "420", "0"),
    invoice("#INV-LOCK", "2024-01-15", "1000", "400", "50", "0"),
    invoice("#INV-OPEN", "2024-02-01", "1000", "400", "50", "0"),
  ]);
  await recalculateAll();
}, 60_000);

afterAll(async () => {
  await appSql.end({ timeout: 5 });
});

function invoice(invoiceNumber: string, orderDate: string, amount: string, material: string, delivery: string, other: string) {
  return {
    department: "Flowers",
    invoiceNumber,
    leadId: "L",
    orderDate,
    amount,
    materialPackagingCost: material,
    actualDeliveryExpense: delivery,
    otherDirectExpenses: other,
    sourceSheet: "Flowers import",
    sourceRow: 2,
  };
}

function session(email: string, role: "owner" | "finance", userId: string, organizationId = devOrg): Session {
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

async function people() {
  const rows = await db.select().from(users);
  return Object.fromEntries(rows.map((user) => [user.email, user]));
}

it("keeps the published gross profit and ignores a draft", async () => {
  const accounts = await people();
  const owner = session("owner@formula.plu", "owner", accounts["owner@formula.plu"].id);
  const finance = session("finance@formula.plu", "finance", accounts["finance@formula.plu"].id);
  const admin: Session = {
    userId: accounts["admin@formula.plu"].id,
    email: "admin@formula.plu",
    name: "Platform Administrator",
    roles: ["platform_administrator"],
    organizationId: null,
    organizationName: null,
    synthetic: true,
    grants: ["platform.dashboard:read"],
  };
  const [gpInvoice] = await db.select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, "#INV-GP"));
  const before = await db.select().from(currentCalculations).where(eq(currentCalculations.invoiceId, gpInvoice.id));
  expect(before.find((item) => item.fieldKey === "calculated_gp")?.resultNumeric).toBe("5783.0920");
  expect(PUBLISHED_EXPRESSIONS["EQ-FIN-GP-001"]).toContain("amount - material_packaging_cost - actual_delivery_expense - other_direct_expenses");
  const draft = await saveDraft(technicalSession(owner), "EQ-FIN-GP-001", "if invoice_number is blank then blank else 1");
  expect(draft.ok).toBe(true);
  await recalculateAll();
  const after = await db.select().from(currentCalculations).where(eq(currentCalculations.invoiceId, gpInvoice.id));
  expect(after.find((item) => item.fieldKey === "calculated_gp")?.resultNumeric).toBe("5783.0920");
  const [formula] = await db.select().from(formulas).where(eq(formulas.key, "EQ-FIN-GP-001"));
  const [published] = await db.select().from(formulaVersions).where(eq(formulaVersions.id, formula.publishedVersionId!));
  expect(published.expression).toBe(PUBLISHED_EXPRESSIONS["EQ-FIN-GP-001"]);
  expect(published.status).toBe("published");
  expect((await publishFormula(finance, "EQ-FIN-GP-001", published.id)).ok).toBe(false);
  const adminAttempt = await publishFormula(admin, "EQ-FIN-GP-001", published.id);
  expect(adminAttempt.ok).toBe(false);
  if (!draft.ok || adminAttempt.ok) return;
  const early = await publishFormula(technicalSession(owner), "EQ-FIN-GP-001", draft.versionId);
  expect(early.ok).toBe(false);
  if (!early.ok) expect(early.error).toMatch(/approved/i);
});

it("imports an Excel percentage format as points and leaves a plain fraction alone", async () => {
  const accounts = await people();
  const owner = session("owner@formula.plu", "owner", accounts["owner@formula.plu"].id);
  const percent = await createField(technicalSession(owner), { key: "fee_rate", label: "Fee rate", dataType: "percentage", sourceKind: "manual", description: "" });
  const plain = await createField(technicalSession(owner), { key: "plain_rate", label: "Plain rate", dataType: "percentage", sourceKind: "manual", description: "" });
  expect(percent.ok && plain.ok).toBe(true);
  if (!percent.ok || !plain.ok) return;
  for (const [id, header] of [[percent.id, "Fee rate"], [plain.id, "Plain rate"]] as const) {
    expect((await updateFieldPresentation(technicalSession(owner), id, { label: header, description: "", sortOrder: 200, hidden: false, required: false, archived: false, importHeader: header })).ok).toBe(true);
  }
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Flowers");
  sheet.addRow(["Invoice Number", "Lead ID", "Order Date", "subtotal", "total_discount", "delivery_cost (customer charge)", "amount", "total_cost (materials + packaging)", "net_profit (Ososs provisional)", "Ossos Customer ID", "Fee rate", "Plain rate"]);
  const row = sheet.addRow(["#INV-RATE", "L", "2024-06-15", 1, 0, 0, 10, 1, 9, "C", 0.125, 0.125]);
  row.getCell(11).numFmt = "0.00%";
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  const staged = await stageImport(owner, "Flowers", "rates.xlsx", buffer);
  expect(staged.ok).toBe(true);
  if (!staged.ok) return;
  expect(staged.rows[0]?.errors ?? []).toEqual([]);
  expect((await commitImport(owner, staged.batchId)).ok).toBe(true);
  const [imported] = await db.select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, "#INV-RATE"));
  const values = await db.select().from(fieldValues).where(eq(fieldValues.recordId, imported.id));
  expect(values.find((item) => item.fieldId === percent.id)?.valueDecimal).toBe("12.5000");
  expect(values.find((item) => item.fieldId === plain.id)?.valueDecimal).toBe("0.1250");
  expect(displayFieldText("percentage", "12.5000")).toBe("12.5%");
  expect(displayFieldText("percentage", "0.1250")).toBe("0.125%");
});

it("publishes a calculated column on an isolated dataset and on the invoice page", async () => {
  const accounts = await people();
  const owner = session("owner@formula.plu", "owner", accounts["owner@formula.plu"].id);
  const finance = session("finance@formula.plu", "finance", accounts["finance@formula.plu"].id);
  const lab = session("owner@formula.plu", "owner", accounts["owner@formula.plu"].id, labOrg);
  const dataset = await createDataset(technicalSession(owner), { key: "studio_probe", name: "Studio probe" });
  expect(dataset.ok).toBe(true);
  const input = await createField(technicalSession(owner), { datasetKey: "studio_probe", key: "probe_amount", label: "Probe amount", dataType: "decimal", sourceKind: "manual", description: "" });
  expect(input.ok).toBe(true);
  if (!input.ok) return;
  const recordId = crypto.randomUUID();
  expect((await saveConfigurableValue(owner, input.id, recordId, "10")).ok).toBe(true);
  const untested = await createDraftEquation(technicalSession(owner), {
    datasetKey: "studio_probe",
    key: "EQ-PROBE-001",
    name: "Probe double",
    description: "Studio probe. Not a business rule.",
    expression: "if probe_amount is blank then blank else probe_amount * 2",
    newOutput: { key: "probe_double", label: "Probe double", dataType: "decimal" },
  });
  expect(untested.ok).toBe(true);
  if (!untested.ok) return;
  const tooSoon = await approveFormula(technicalSession(owner), untested.key, untested.versionId, "too soon");
  expect(tooSoon.ok).toBe(false);
  if (!tooSoon.ok) expect(tooSoon.error).toMatch(/test/i);
  expect((await addFormulaTestCase(technicalSession(owner), untested.key, { description: "Double ten", expected: "20", row: { probe_amount: "10" } })).ok).toBe(true);
  expect((await approveFormula(technicalSession(owner), untested.key, untested.versionId, "Probe only")).ok).toBe(true);
  const financeAttempt = await publishFormula(finance, untested.key, untested.versionId);
  expect(financeAttempt.ok).toBe(false);
  if (!financeAttempt.ok) expect(financeAttempt.error).toBe("Forbidden");
  expect((await publishFormula(technicalSession(owner), untested.key, untested.versionId)).ok).toBe(true);
  const [doubled] = await db.select().from(fieldValues).where(eq(fieldValues.recordId, recordId));
  const stored = (await db.select().from(fieldValues).where(eq(fieldValues.recordId, recordId))).find((row) => row.valueDecimal === "20.0000");
  expect(stored?.valueDecimal).toBe("20.0000");
  expect(doubled).toBeTruthy();
  const [output] = await db.select().from(fields).where(eq(fields.key, "probe_double"));
  expect(output.key).toBe("probe_double");
  const renamed = await updateFieldPresentation(technicalSession(owner), output.id, { label: "Probe result", description: "", sortOrder: output.sortOrder, hidden: false, required: false, archived: false });
  expect(renamed.ok).toBe(true);
  const [still] = await db.select().from(fields).where(eq(fields.id, output.id));
  expect(still.key).toBe("probe_double");
  expect(still.label).toBe("Probe result");
  const trace = await db.select().from(calculationResults).where(eq(calculationResults.recordId, recordId));
  expect(trace.some((row) => row.status === "ok" && row.resultNumeric === "20.0000")).toBe(true);
  const versions = await db.select().from(formulaVersions).where(eq(formulaVersions.formulaId, (await db.select().from(formulas).where(eq(formulas.key, "EQ-PROBE-001")))[0].id));
  expect(versions.some((version) => version.status === "published")).toBe(true);
  const seen = await withTenant(lab, () => currentDb().select().from(formulas));
  expect(seen.some((formula) => formula.key === "EQ-PROBE-001")).toBe(false);

  expect((await createField(technicalSession(owner), { datasetKey: "studio_probe", key: "note_text", label: "Note", dataType: "text", sourceKind: "manual", description: "" })).ok).toBe(true);
  const blocked = await createDraftEquation(technicalSession(owner), {
    datasetKey: "studio_probe",
    key: "EQ-PROBE-BAD",
    name: "Bad",
    description: "",
    expression: "if note_text is blank then blank else note_text + 1",
    newOutput: { key: "probe_bad", label: "Bad", dataType: "decimal" },
  });
  expect(blocked.ok).toBe(false);
  expect((await createCalculatedField(technicalSession(owner), { datasetKey: "studio_probe", key: "probe_left", label: "Left", dataType: "decimal", description: "" })).ok).toBe(true);
  expect((await createCalculatedField(technicalSession(owner), { datasetKey: "studio_probe", key: "probe_right", label: "Right", dataType: "decimal", description: "" })).ok).toBe(true);
  const left = await createDraftEquation(technicalSession(owner), {
    datasetKey: "studio_probe",
    key: "EQ-PROBE-LEFT",
    name: "Left",
    description: "",
    expression: "if probe_right is blank then blank else probe_right",
    outputFieldKey: "probe_left",
  });
  const right = await createDraftEquation(technicalSession(owner), {
    datasetKey: "studio_probe",
    key: "EQ-PROBE-RIGHT",
    name: "Right",
    description: "",
    expression: "if probe_left is blank then blank else probe_left",
    outputFieldKey: "probe_right",
  });
  expect(left.ok).toBe(true);
  expect(right.ok).toBe(false);

  const secret = await createField(technicalSession(owner), {
    key: "probe_secret",
    label: "Probe secret",
    dataType: "decimal",
    sourceKind: "manual",
    description: "",
    permissions: [{ roleCode: "owner", canRead: true, canWrite: true }],
  });
  expect(secret.ok).toBe(true);
  if (!secret.ok) return;
  const echo = await createDraftEquation(technicalSession(owner), {
    datasetKey: "sales_invoice",
    key: "EQ-PROBE-ECHO",
    name: "Probe echo",
    description: "Studio probe. Not a financial rule.",
    expression: "if probe_secret is blank then blank else probe_secret",
    newOutput: {
      key: "probe_echo",
      label: "Probe echo",
      dataType: "decimal",
      permissions: [
        { roleCode: "owner", canRead: true, canWrite: false },
        { roleCode: "finance", canRead: true, canWrite: false },
      ],
    },
  });
  expect(echo.ok).toBe(true);
  if (!echo.ok) return;
  await addFormulaTestCase(technicalSession(owner), echo.key, { description: "Copies 4", expected: "4", row: { probe_secret: "4" } });
  expect((await approveFormula(technicalSession(owner), echo.key, echo.versionId, "Probe")).ok).toBe(true);
  expect((await publishFormula(technicalSession(owner), echo.key, echo.versionId)).ok).toBe(true);
  const repeat = await publishFormula(technicalSession(owner), echo.key, echo.versionId);
  expect(repeat.ok).toBe(false);
  if (!repeat.ok) expect(repeat.error).toMatch(/approved/i);
  const [gpInvoice] = await db.select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, "#INV-GP"));
  expect((await saveConfigurableValue(owner, secret.id, gpInvoice.id, "42")).ok).toBe(true);
  const refreshed = await loadOperationalInvoiceColumns(owner, [gpInvoice.id]);
  expect(refreshed.values[gpInvoice.id].probe_echo).toBe("42");
  await recalculateAll();
  const ownerColumns = await loadOperationalInvoiceColumns(owner, [gpInvoice.id]);
  const financeColumns = await loadOperationalInvoiceColumns(finance, [gpInvoice.id]);
  expect(ownerColumns.columns.some((column) => column.fieldKey === "probe_echo" && column.editable === false)).toBe(true);
  expect(ownerColumns.values[gpInvoice.id].probe_echo).toBe("42");
  expect(financeColumns.columns.some((column) => column.fieldKey === "probe_echo")).toBe(false);
  expect(Object.values(financeColumns.values).flatMap((row) => Object.values(row)).join("|")).not.toContain("42");
  const [echoField] = await db.select().from(fields).where(eq(fields.key, "probe_echo"));
  expect((await saveInvoiceFieldValues(owner, gpInvoice.id, [{ fieldId: echoField.id, raw: "99" }])).ok).toBe(false);
  const gp = await db.select().from(currentCalculations).where(eq(currentCalculations.invoiceId, gpInvoice.id));
  expect(gp.find((item) => item.fieldKey === "calculated_gp")?.resultNumeric).toBe("5783.0920");
});

it("skips invoices inside a locked date range", async () => {
  const accounts = await people();
  const owner = session("owner@formula.plu", "owner", accounts["owner@formula.plu"].id);
  const [lockedInvoice] = await db.select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, "#INV-LOCK"));
  const [openInvoice] = await db.select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, "#INV-OPEN"));
  expect((await db.select().from(currentCalculations).where(eq(currentCalculations.invoiceId, lockedInvoice.id))).find((item) => item.fieldKey === "calculated_gp")?.resultNumeric).toBe("550.0000");
  expect((await lockCalculationPeriod(technicalSession(owner), { datasetKey: "sales_invoice", periodStart: "2024-01-01", periodEnd: "2024-01-31", note: "Probe lock" })).ok).toBe(true);
  await db.update(salesInvoices).set({ otherDirectExpenses: "10" }).where(eq(salesInvoices.id, lockedInvoice.id));
  await db.update(salesInvoices).set({ otherDirectExpenses: "10" }).where(eq(salesInvoices.id, openInvoice.id));
  await recalculateAll();
  const lockedGp = await db.select().from(currentCalculations).where(eq(currentCalculations.invoiceId, lockedInvoice.id));
  const openGp = await db.select().from(currentCalculations).where(eq(currentCalculations.invoiceId, openInvoice.id));
  expect(lockedGp.find((item) => item.fieldKey === "calculated_gp")?.resultNumeric).toBe("550.0000");
  expect(openGp.find((item) => item.fieldKey === "calculated_gp")?.resultNumeric).toBe("540.0000");
  const [gpInvoice] = await db.select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, "#INV-GP"));
  const preserved = await db.select().from(currentCalculations).where(eq(currentCalculations.invoiceId, gpInvoice.id));
  expect(preserved.find((item) => item.fieldKey === "calculated_gp")?.resultNumeric).toBe("5783.0920");
});

it("recalculates a hundred extra invoice rows and keeps the verified gross profit", async () => {
  const rows = Array.from({ length: 100 }, (_, index) => invoice(`#INV-BENCH-${index}`, "2024-03-01", "100", "40", "10", "0"));
  await db.insert(salesInvoices).values(rows);
  const started = performance.now();
  await recalculateAll();
  const elapsed = performance.now() - started;
  console.log(`CALC_BENCH_MS ${elapsed.toFixed(0)} formulas=3 rows=104`);
  const [gpInvoice] = await db.select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, "#INV-GP"));
  const preserved = await db.select().from(currentCalculations).where(eq(currentCalculations.invoiceId, gpInvoice.id));
  expect(preserved.find((item) => item.fieldKey === "calculated_gp")?.resultNumeric).toBe("5783.0920");
  const [published] = await db
    .select({ expression: formulaVersions.expression })
    .from(formulaVersions)
    .innerJoin(formulas, eq(formulas.publishedVersionId, formulaVersions.id))
    .where(eq(formulas.key, "EQ-FIN-GP-001"));
  expect(published.expression).toBe(PUBLISHED_EXPRESSIONS["EQ-FIN-GP-001"]);
  expect(elapsed).toBeLessThan(20_000);
}, 30_000);
