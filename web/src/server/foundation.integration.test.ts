import { technicalSession } from "@/test/technical-session";
import ExcelJS from "exceljs";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { AccessError, type Session } from "@/server/access";
import { appDatabaseUrl, sql as appSql, db } from "@/server/db";
import { TENANT_GRANTS } from "@/server/permissions";
import { authenticate } from "@/server/auth";
import {
  currentCalculations,
  datasets,
  fields,
  formulaTestCases,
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
import { referencedFields, parseFormula } from "@/server/formula/parser";
import {
  changeFieldDataType,
  createField,
  publishFormula,
  saveDraft,
  updateFieldPresentation,
} from "@/server/formula-admin";
import { commitImport, stageImport } from "@/server/import-workbook";
import { crossDepartmentInvoiceReviews, invoiceMetrics, listInvoices, recalculateAll, updateManualCosts } from "@/server/invoices";

const databaseUrl = process.env.DATABASE_URL ?? "";
let devOrg = "";
let labOrg = "";

async function workbook(rows: (string | number | null)[][]) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Flowers");
  sheet.addRow([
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
    "Actual delivery expense",
    "Other direct expenses",
  ]);
  for (const row of rows) sheet.addRow(row);
  return Buffer.from(await book.xlsx.writeBuffer());
}

beforeAll(async () => {
  if (!databaseUrl.endsWith("/plu_test")) {
    throw new Error(`Refusing to run foundation tests against ${databaseUrl}`);
  }
  const maintainer = postgres(databaseUrl.replace(/\/plu_test$/, "/postgres"), { max: 1 });
  const found = await maintainer`select 1 from pg_database where datname = 'plu_test'`;
  if (found.length === 0) await maintainer.unsafe("CREATE DATABASE plu_test");
  await maintainer.end({ timeout: 5 });
  const admin = postgres(databaseUrl, { max: 1 });
  try {
    await admin.unsafe(
      "CREATE ROLE plu_app LOGIN PASSWORD 'plu-app-dev-password' NOSUPERUSER NOBYPASSRLS NOCREATEDB",
    );
  } catch (error) {
    if (!String(error).includes("already exists")) throw error;
  }
  await migrate(drizzle(admin), { migrationsFolder: "drizzle" });
  const orgs = await admin<{ key: string; id: string }[]>`
    select key, id from organizations where key in ('plu-dev', 'isolation-lab')
  `;
  devOrg = orgs.find((org) => org.key === "plu-dev")?.id ?? "";
  labOrg = orgs.find((org) => org.key === "isolation-lab")?.id ?? "";
  if (!devOrg || !labOrg) throw new Error("Tenant foundation did not create both organizations.");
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

  const [ownerRole] = await db.insert(roles).values({ code: "owner" }).returning();
  const [financeRole] = await db.insert(roles).values({ code: "finance" }).returning();
  const [salesRole] = await db.insert(roles).values({ code: "sales" }).returning();
  const passwordHash = await bcrypt.hash("test-password", 4);
  const inserted = await db
    .insert(users)
    .values([
      { email: "owner@test.plu", name: "Owner", passwordHash },
      { email: "finance@test.plu", name: "Finance", passwordHash },
      { email: "sales@test.plu", name: "Sales", passwordHash },
    ])
    .returning();
  const byEmail = Object.fromEntries(inserted.map((user) => [user.email, user]));
  await db.insert(userRoles).values([
    { userId: byEmail["owner@test.plu"].id, roleId: ownerRole.id },
    { userId: byEmail["finance@test.plu"].id, roleId: financeRole.id },
    { userId: byEmail["sales@test.plu"].id, roleId: salesRole.id },
  ]);
  await db.insert(organizationMemberships).values([
    { organizationId: devOrg, userId: byEmail["owner@test.plu"].id },
    { organizationId: devOrg, userId: byEmail["finance@test.plu"].id },
    { organizationId: devOrg, userId: byEmail["sales@test.plu"].id },
  ]);
  const roleByCode = { owner: ownerRole.id, finance: financeRole.id, sales: salesRole.id };
  await db.insert(permissionGrants).values(
    (["owner", "finance", "sales"] as const).flatMap((code) =>
      TENANT_GRANTS[code].map(([resource, action]) => ({
        organizationId: devOrg,
        roleId: roleByCode[code],
        resource,
        action,
      })),
    ),
  );
  const [dataset] = await db.insert(datasets).values({ key: "sales_invoice", name: "Sales invoices" }).returning();
  const fieldDefs = [
    ["department", "text", "context", "Department", 10],
    ["invoice_number", "text", "imported", "Invoice Number", 20],
    ["lead_id", "text", "imported", "Lead ID", 30],
    ["order_date", "date", "imported", "Order Date", 40],
    ["subtotal", "decimal", "imported", "subtotal", 50],
    ["total_discount", "decimal", "imported", "total_discount", 60],
    ["delivery_customer_charge", "decimal", "imported", "delivery_cost (customer charge)", 70],
    ["amount", "decimal", "imported", "amount", 80],
    ["material_packaging_cost", "decimal", "imported", "total_cost (materials + packaging)", 90],
    ["ososs_provisional_net_profit", "decimal", "imported", "net_profit (Ososs provisional)", 100],
    ["ososs_customer_id", "text", "imported", "Ossos Customer ID", 110],
    ["duplicate_count", "integer", "calculated", "Duplicate count (Auto)", 120],
    ["calculated_gp", "decimal", "calculated", "Calculated GP (Auto)", 130],
    ["exception_status", "text", "calculated", "Exception / Review (Auto)", 140],
    ["actual_delivery_expense", "decimal", "manual", "Actual delivery expense", 150],
    ["other_direct_expenses", "decimal", "manual", "Other direct expenses", 160],
  ] as const;
  await db.insert(fields).values(
    fieldDefs.map(([key, dataType, sourceKind, label, sortOrder]) => ({
      datasetId: dataset.id,
      key,
      dataType,
      sourceKind,
      label,
      sortOrder,
    })),
  );
  for (const [key, output] of [
    ["EQ-FIN-DUP-001", "duplicate_count"],
    ["EQ-FIN-GP-001", "calculated_gp"],
    ["EQ-FIN-STATUS-001", "exception_status"],
  ] as const) {
    const [formula] = await db
      .insert(formulas)
      .values({ datasetId: dataset.id, key, name: key, outputFieldKey: output, status: "published" })
      .returning();
    const expression = PUBLISHED_EXPRESSIONS[key];
    const [version] = await db
      .insert(formulaVersions)
      .values({
        formulaId: formula.id,
        version: 1,
        expression,
        originalFormula: expression,
        sourceWorkbook: "P&L — Finance Operations — LIVE.xlsx",
        sourceSheet: "Ossos Flowers Import — LIVE",
        sourceCell: "K2",
        status: "published",
      })
      .returning();
    await db.update(formulas).set({ publishedVersionId: version.id }).where(eq(formulas.id, formula.id));
    const refs = referencedFields(parseFormula(expression));
    if (refs.length) {
      const { formulaDependencies } = await import("@/server/db/schema");
      await db.insert(formulaDependencies).values(refs.map((fieldKey) => ({ versionId: version.id, fieldKey })));
    }
  }
  const [gp] = await db.select().from(formulas).where(eq(formulas.key, "EQ-FIN-GP-001"));
  await db.insert(formulaTestCases).values({
    formulaId: gp.id,
    description: "Ready invoice",
    expectedOutput: "550",
    inputs: {
      row: {
        department: "Flowers",
        invoice_number: "A",
        lead_id: "L",
        amount: "1000",
        material_packaging_cost: "400",
        actual_delivery_expense: "50",
        other_direct_expenses: "0",
      },
    },
  });
}, 60_000);

afterAll(async () => {
  await appSql.end({ timeout: 5 });
});

function session(email: string, role: "owner" | "finance" | "sales", userId: string, organizationId = devOrg): Session {
  return {
    userId,
    email,
    name: role,
    roles: [role],
    organizationId,
    organizationName: organizationId === devOrg ? "PLU Development" : "Isolation Test",
    synthetic: true,
    grants: TENANT_GRANTS[role].map(([resource, action]) => `${resource}:${action}`),
  };
}

async function people() {
  const rows = await db.select().from(users);
  return Object.fromEntries(rows.map((user) => [user.email, user]));
}

it("re-import preserves manual delivery and other expenses and does not add a second row", async () => {
  const accounts = await people();
  const finance = session("finance@test.plu", "finance", accounts["finance@test.plu"].id);
  const first = await stageImport(
    finance,
    "Flowers",
    "first.xlsx",
    await workbook([["#INV-RE", "LEAD", "2026-10-01", 100, 0, 20, 100, 40, 40, "C1", 20, 7]]),
  );
  expect(first.ok).toBe(true);
  if (!first.ok) return;
  expect((await commitImport(finance, first.batchId)).ok).toBe(true);
  const second = await stageImport(
    finance,
    "Flowers",
    "second.xlsx",
    await workbook([["#INV-RE", "LEAD-2", "2026-10-02", 100, 0, 20, 80, 30, 30, "C1", null, null]]),
  );
  expect(second.ok).toBe(true);
  if (!second.ok) return;
  expect((await commitImport(finance, second.batchId)).ok).toBe(true);
  const rows = await db.select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, "#INV-RE"));
  expect(rows).toHaveLength(1);
  expect(rows[0].amount).toBe("80.0000");
  expect(rows[0].actualDeliveryExpense).toBe("20.0000");
  expect(rows[0].otherDirectExpenses).toBe("7.0000");
  expect(rows[0].leadId).toBe("LEAD-2");
});

it("rejects an invalid import without writing the invoice", async () => {
  const accounts = await people();
  const finance = session("finance@test.plu", "finance", accounts["finance@test.plu"].id);
  const staged = await stageImport(
    finance,
    "Flowers",
    "bad.xlsx",
    await workbook([["#INV-BAD", "L", "2026-10-01", 1, 0, 0, "not-a-number", 1, 0, "C", 0, 0]]),
  );
  expect(staged.ok).toBe(true);
  if (!staged.ok) return;
  const committed = await commitImport(finance, staged.batchId);
  expect(committed.ok).toBe(false);
  const rows = await db.select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, "#INV-BAD"));
  expect(rows).toHaveLength(0);
});

it("keeps a blank delivery blank and stores the exact decimal", async () => {
  const accounts = await people();
  const finance = session("finance@test.plu", "finance", accounts["finance@test.plu"].id);
  const staged = await stageImport(
    finance,
    "Flowers",
    "exact.xlsx",
    await workbook([["#INV-EXACT", "L", "2026-10-01", 7676.8, 0, 420, 7676.8, 1473.708, 0, "C", null, 0]]),
  );
  if (!staged.ok) throw new Error(staged.error);
  expect((await commitImport(finance, staged.batchId)).ok).toBe(true);
  const [invoice] = await db.select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, "#INV-EXACT"));
  expect(invoice.amount).toBe("7676.8000");
  expect(invoice.actualDeliveryExpense).toBeNull();
  const calculations = await db.select().from(currentCalculations).where(eq(currentCalculations.invoiceId, invoice.id));
  const profit = calculations.find((item) => item.fieldKey === "calculated_gp");
  expect(profit?.resultNumeric).toBeNull();
  expect(profit?.resultNumeric).not.toBe("0.0000");
  expect(profit?.inputSnapshot).toMatchObject({ amount: "7676.8000", actual_delivery_expense: null });
});

it("flags same-department duplicates and only reviews a cross-department match", async () => {
  const accounts = await people();
  const finance = session("finance@test.plu", "finance", accounts["finance@test.plu"].id);
  const flowers = await stageImport(
    finance,
    "Flowers",
    "dup.xlsx",
    await workbook([
      ["#INV-DUP", "L1", "2026-10-01", 100, 0, 0, 100, 10, 90, "C", 0, 0],
      ["#INV-DUP", "L2", "2026-10-01", 100, 0, 0, 100, 10, 90, "C", 0, 0],
    ]),
  );
  if (!flowers.ok) throw new Error(flowers.error);
  expect((await commitImport(finance, flowers.batchId)).ok).toBe(true);
  const events = await stageImport(
    finance,
    "Events",
    "cross.xlsx",
    await workbook([["#INV-RE", "EV", "2026-10-01", 50, 0, 0, 50, 10, 40, "E", 0, 0]]),
  );
  if (!events.ok) throw new Error(events.error);
  expect((await commitImport(finance, events.batchId)).ok).toBe(true);
  const duplicates = await db.select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, "#INV-DUP"));
  expect(duplicates).toHaveLength(2);
  const statuses = await db.select().from(currentCalculations);
  const dupStatus = statuses.filter((item) => duplicates.some((row) => row.id === item.invoiceId) && item.fieldKey === "exception_status");
  expect(dupStatus.map((item) => item.resultText).sort()).toEqual(["DUPLICATE INVOICE", "DUPLICATE INVOICE"]);
  const reviews = await crossDepartmentInvoiceReviews(finance);
  expect(reviews).toEqual([{ invoiceNumber: "#INV-RE", departments: ["Events", "Flowers"] }]);
  const reRows = await db.select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, "#INV-RE"));
  const reCounts = statuses.filter(
    (item) => item.fieldKey === "duplicate_count" && reRows.some((row) => row.id === item.invoiceId),
  );
  expect(reCounts.map((item) => item.resultNumeric).sort()).toEqual(["1.0000", "1.0000"]);
});

it("refuses sales access to reads, saves, imports, and configuration", async () => {
  const accounts = await people();
  const sales = session("sales@test.plu", "sales", accounts["sales@test.plu"].id);
  const finance = session("finance@test.plu", "finance", accounts["finance@test.plu"].id);
  const owner = session("owner@test.plu", "owner", accounts["owner@test.plu"].id);
  const [invoice] = await db.select().from(salesInvoices).limit(1);
  await expect(listInvoices(sales, {})).rejects.toBeInstanceOf(AccessError);
  const save = await updateManualCosts(sales, invoice.id, { actualDeliveryExpense: "99", otherDirectExpenses: "99", expectedVersion: invoice.recordVersion });
  expect(save.ok).toBe(false);
  const [unchanged] = await db.select().from(salesInvoices).where(eq(salesInvoices.id, invoice.id));
  expect(unchanged.actualDeliveryExpense).toBe(invoice.actualDeliveryExpense);
  expect(unchanged.otherDirectExpenses).toBe(invoice.otherDirectExpenses);
  const imported = await stageImport(sales, "Flowers", "nope.xlsx", await workbook([]));
  expect(imported.ok).toBe(false);
  const [field] = await db.select().from(fields).where(eq(fields.key, "lead_id"));
  expect((await updateFieldPresentation(finance, field.id, { label: "Nope", description: "", sortOrder: 30, hidden: false, required: false, archived: false })).ok).toBe(false);
  expect((await saveDraft(finance, "EQ-FIN-GP-001", "if invoice_number is blank then blank else amount")).ok).toBe(false);
  expect((await publishFormula(sales, "EQ-FIN-GP-001", "00000000-0000-0000-0000-000000000000")).ok).toBe(false);
  expect((await createField(finance, { key: "blocked_note", label: "Blocked", dataType: "text", sourceKind: "manual", description: "" })).ok).toBe(false);
  const created = await createField(technicalSession(owner), { key: "internal_note", label: "Internal note", dataType: "text", sourceKind: "manual", description: "Owner note" });
  expect(created.ok).toBe(true);
  const renamed = await updateFieldPresentation(technicalSession(owner), field.id, { label: "Lead reference", description: field.description, sortOrder: field.sortOrder, hidden: false, required: false, archived: false });
  expect(renamed.ok).toBe(true);
  const [lead] = await db.select().from(fields).where(eq(fields.id, field.id));
  expect(lead.key).toBe("lead_id");
  expect(lead.label).toBe("Lead reference");
});

it("keeps published gross profit while a draft exists and blocks a bad publish", async () => {
  const accounts = await people();
  const owner = session("owner@test.plu", "owner", accounts["owner@test.plu"].id);
  const [beforeFormula] = await db.select().from(formulas).where(eq(formulas.key, "EQ-FIN-GP-001"));
  const [sample] = await db.select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, "#INV-RE"));
  const before = await db.select().from(currentCalculations).where(eq(currentCalculations.invoiceId, sample.id));
  const beforeGp = before.find((item) => item.fieldKey === "calculated_gp")?.resultNumeric;
  const draft = await saveDraft(technicalSession(owner), "EQ-FIN-GP-001", "if invoice_number is blank then blank else amount");
  expect(draft.ok).toBe(true);
  if (!draft.ok) return;
  await recalculateAll();
  const after = await db.select().from(currentCalculations).where(eq(currentCalculations.invoiceId, sample.id));
  expect(after.find((item) => item.fieldKey === "calculated_gp")?.resultNumeric).toBe(beforeGp);
  const published = await publishFormula(technicalSession(owner), "EQ-FIN-GP-001", draft.versionId);
  expect(published.ok).toBe(false);
  const [still] = await db.select().from(formulas).where(eq(formulas.id, beforeFormula.id));
  expect(still.publishedVersionId).toBe(beforeFormula.publishedVersionId);
  const invalid = await saveDraft(technicalSession(owner), "EQ-FIN-GP-001", "amount +");
  expect(invalid.ok).toBe(false);
  const cycle = await saveDraft(technicalSession(owner), "EQ-FIN-DUP-001", "if exception_status is blank then 0 else 1");
  expect(cycle.ok).toBe(false);
});

it("refuses to archive or retype a column a published formula uses", async () => {
  const accounts = await people();
  const owner = session("owner@test.plu", "owner", accounts["owner@test.plu"].id);
  const [amount] = await db.select().from(fields).where(eq(fields.key, "amount"));
  const archived = await updateFieldPresentation(technicalSession(owner), amount.id, {
    label: amount.label,
    description: amount.description,
    sortOrder: amount.sortOrder,
    hidden: false,
    required: false,
    archived: true,
  });
  expect(archived.ok).toBe(false);
  const retyped = await changeFieldDataType(technicalSession(owner), amount.id, "integer");
  expect(retyped.ok).toBe(false);
  const [still] = await db.select().from(fields).where(eq(fields.id, amount.id));
  expect(still.dataType).toBe("decimal");
  expect(still.archived).toBe(false);
  await db.update(salesInvoices).set({ subtotal: "10.5000" }).where(eq(salesInvoices.invoiceNumber, "#INV-EXACT"));
  const [subtotal] = await db.select().from(fields).where(eq(fields.key, "subtotal"));
  const fraction = await changeFieldDataType(technicalSession(owner), subtotal.id, "integer");
  expect(fraction.ok).toBe(false);
  const [subtotalStill] = await db.select().from(fields).where(eq(fields.id, subtotal.id));
  expect(subtotalStill.dataType).toBe("decimal");
});

it("enforces foreign keys, unique keys, rollback, and a second connection", async () => {
  const accounts = await people();
  await expect(
    db.insert(users).values({ email: "owner@test.plu", name: "Again", passwordHash: "x" }),
  ).rejects.toThrow();
  const [version] = await db.select().from(formulaVersions).limit(1);
  await expect(
    db.insert(currentCalculations).values({
      invoiceId: "00000000-0000-0000-0000-000000000099",
      fieldKey: "calculated_gp",
      formulaVersionId: version.id,
      resultNumeric: "1",
    }),
  ).rejects.toThrow();
  await expect(
    appSql.begin(async (trx) => {
      await trx`insert into users (email, name, password_hash) values ('rollback@test.plu', 'Rollback', 'x')`;
      throw new Error("rollback");
    }),
  ).rejects.toThrow("rollback");
  const rolled = await db.select().from(users).where(eq(users.email, "rollback@test.plu"));
  expect(rolled).toHaveLength(0);
  const other = postgres(appDatabaseUrl(), { max: 1 });
  const hidden = await other`select count(*)::int as count from sales_invoices where invoice_number = ${"#INV-RE"}`;
  expect(Number(hidden[0].count)).toBe(0);
  await other`select set_config('app.current_org', ${devOrg}, false)`;
  const seen = await other`select count(*)::int as count from sales_invoices where invoice_number = ${"#INV-RE"}`;
  expect(Number(seen[0].count)).toBe(2);
  await other.end({ timeout: 5 });
  await Promise.all([
    db.insert(salesInvoices).values({
      department: "Flowers",
      invoiceNumber: "#INV-CON-A",
      sourceSheet: "Ossos Flowers Import — LIVE",
      amount: "1.0000",
    }),
    db.insert(salesInvoices).values({
      department: "Flowers",
      invoiceNumber: "#INV-CON-B",
      sourceSheet: "Ossos Flowers Import — LIVE",
      amount: "2.0000",
    }),
  ]);
  const concurrent = await db.select().from(salesInvoices);
  const created = concurrent.filter((row) => row.invoiceNumber === "#INV-CON-A" || row.invoiceNumber === "#INV-CON-B");
  expect(created).toHaveLength(2);
});

it("rejects cross-tenant reads, writes, imports, and exports", async () => {
  const accounts = await people();
  const finance = session("finance@test.plu", "finance", accounts["finance@test.plu"].id);
  const outsider = session("finance@test.plu", "finance", accounts["finance@test.plu"].id, labOrg);
  const [invoice] = await db.select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, "#INV-EXACT"));
  await expect(listInvoices(outsider, {})).rejects.toBeInstanceOf(AccessError);
  await expect(
    updateManualCosts(outsider, invoice.id, { actualDeliveryExpense: "1", otherDirectExpenses: "1", expectedVersion: invoice.recordVersion }),
  ).rejects.toBeInstanceOf(AccessError);
  await expect(
    stageImport(outsider, "Flowers", "other.xlsx", await workbook([["#INV-EXACT", "L", "2026-10-01", 1, 0, 0, 1, 0, 0, "C", 0, 0]])),
  ).rejects.toBeInstanceOf(AccessError);
  const own = await listInvoices(finance, { q: "#INV-EXACT" });
  expect(own.rows.length).toBeGreaterThan(0);
  const [still] = await db.select().from(salesInvoices).where(eq(salesInvoices.id, invoice.id));
  expect(still.actualDeliveryExpense).toBe(invoice.actualDeliveryExpense);
});

it("keeps platform administration out of tenant invoices and payroll", async () => {
  const passwordHash = await bcrypt.hash("test-password", 4);
  const [adminRole] = await db.insert(roles).values({ code: "platform_administrator" }).returning();
  const [adminUser] = await db
    .insert(users)
    .values({ email: "admin@test.plu", name: "Platform", passwordHash })
    .returning();
  await db.insert(userRoles).values({ userId: adminUser.id, roleId: adminRole.id });
  const platform: Session = {
    userId: adminUser.id,
    email: adminUser.email,
    name: adminUser.name,
    roles: ["platform_administrator"],
    organizationId: null,
    organizationName: null,
    synthetic: false,
    grants: ["platform.dashboard:read"],
  };
  expect(platform.grants.join(" ")).not.toContain("payroll");
  await expect(listInvoices(platform, {})).rejects.toBeInstanceOf(AccessError);
  expect(await invoiceMetrics(platform)).toBeNull();
  const signedIn = await authenticate("finance@test.plu", "test-password");
  expect(signedIn?.organizationId).toBe(devOrg);
  expect(await authenticate("finance@test.plu", "wrong-password")).toBeNull();
});

it("counts dashboard metrics from the authorized invoice ledger", async () => {
  const accounts = await people();
  const finance = session("finance@test.plu", "finance", accounts["finance@test.plu"].id);
  const sales = session("sales@test.plu", "sales", accounts["sales@test.plu"].id);
  const before = await invoiceMetrics(finance);
  await db.insert(salesInvoices).values({ organizationId: devOrg, department: "Flowers", invoiceNumber: "#NO-STATUS-YET", sourceSheet: "test" });
  const metrics = await invoiceMetrics(finance);
  expect(metrics?.invoiceCount).toBe(before!.invoiceCount + 1);
  expect(metrics?.invoiceCount).toBe((await listInvoices(finance, {})).total);
  expect(metrics?.statuses.find(({ label }) => label === null)?.count).toBe((before!.statuses.find(({ label }) => label === null)?.count ?? 0) + 1);
  for (const { label, count } of metrics!.statuses) {
    if (label) expect(count).toBe((await listInvoices(finance, { status: label })).total);
  }
  expect(await invoiceMetrics(sales)).toBeNull();
});
