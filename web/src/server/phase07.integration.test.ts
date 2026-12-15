import { technicalSession } from "@/test/technical-session";
import bcrypt from "bcryptjs";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, expect, it } from "vitest";
import { omitConfidentialFinanceColumns, type Session } from "@/server/access";
import { saveConfigurableValue } from "@/server/columns";
import { db, sql as appSql } from "@/server/db";
import {
  chocolateSalesLines,
  currentCalculations,
  datasets,
  expectedInvoices,
  fields,
  financeApprovals,
  financeExceptions,
  formulaDependencies,
  formulaVersions,
  formulas,
  jobs,
  organizationMemberships,
  permissionGrants,
  reconciliationCases,
  roles,
  salesInvoices,
  userRoles,
  users,
} from "@/server/db/schema";
import { eventVisible, listExceptions, rebuildReconciliation, resolveException, reviewInvoice, syncFinanceExceptions } from "@/server/finance/controls";
import { prepareFinanceRows, writeFinanceRow } from "@/server/finance/exchange";
import { PUBLISHED_EXPRESSIONS } from "@/server/formula/engine";
import { parseFormula, referencedFields } from "@/server/formula/parser";
import { claimNextJob, enqueueJob, finishJob, renewLease } from "@/server/jobs/queue";
import { executeClaimedJob } from "@/server/jobs/run";
import { recalculateAll, updateManualCosts } from "@/server/invoices";
import { TENANT_GRANTS } from "@/server/permissions";
import { currentDb, withTenant } from "@/server/tenant";

const databaseUrl = process.env.DATABASE_URL ?? "";
let devOrg = "";
let labOrg = "";
let owner: Session;
let finance: Session;
let sales: Session;

function person(userId: string, email: string, role: keyof typeof TENANT_GRANTS, organizationId: string): Session {
  return {
    userId, email, name: role, roles: [role], organizationId, organizationName: "PLU", synthetic: true,
    grants: TENANT_GRANTS[role].map(([resource, action]) => `${resource}:${action}`),
  };
}

beforeAll(async () => {
  if (!databaseUrl.endsWith("/plu_test")) throw new Error(`Refusing to run phase 07 tests against ${databaseUrl}`);
  const admin = postgres(databaseUrl, { max: 1 });
  await migrate(drizzle(admin), { migrationsFolder: "drizzle" });
  const orgs = await admin<{ key: string; id: string }[]>`select key, id from organizations where key in ('plu-dev', 'isolation-lab')`;
  devOrg = orgs.find((org) => org.key === "plu-dev")?.id ?? "";
  labOrg = orgs.find((org) => org.key === "isolation-lab")?.id ?? "";
  await admin`TRUNCATE TABLE
    finance_exception_events, finance_exceptions, reconciliation_cases, expected_invoices, chocolate_sales_lines, finance_approvals,
    employees, organization_memberships, permission_grants, user_roles, users, roles
    RESTART IDENTITY CASCADE`;
  await admin`TRUNCATE TABLE sales_invoices RESTART IDENTITY CASCADE`;
  await admin.end({ timeout: 5 });
  await appSql`select set_config('app.current_org', ${devOrg}, false)`;
  const passwordHash = await bcrypt.hash("test-password", 4);
  const insertedRoles = await db.insert(roles).values([{ code: "owner" }, { code: "finance" }, { code: "sales" }]).returning();
  const roleId = Object.fromEntries(insertedRoles.map((role) => [role.code, role.id]));
  const inserted = await db.insert(users).values([
    { email: "owner@phase07.plu", name: "Owner", passwordHash },
    { email: "finance@phase07.plu", name: "Finance", passwordHash },
    { email: "sales@phase07.plu", name: "Sales", passwordHash },
  ]).returning();
  const byEmail = Object.fromEntries(inserted.map((user) => [user.email, user]));
  await db.insert(userRoles).values(["owner", "finance", "sales"].map((code) => ({ userId: byEmail[`${code}@phase07.plu`].id, roleId: roleId[code] })));
  await db.insert(organizationMemberships).values(["owner", "finance", "sales"].map((code) => ({ organizationId: devOrg, userId: byEmail[`${code}@phase07.plu`].id })));
  await db.insert(permissionGrants).values((["owner", "finance", "sales"] as const).flatMap((code) => TENANT_GRANTS[code].map(([resource, action]) => ({ organizationId: devOrg, roleId: roleId[code], resource, action }))));
  owner = person(byEmail["owner@phase07.plu"].id, "owner@phase07.plu", "owner", devOrg);
  finance = person(byEmail["finance@phase07.plu"].id, "finance@phase07.plu", "finance", devOrg);
  sales = person(byEmail["sales@phase07.plu"].id, "sales@phase07.plu", "sales", devOrg);
  const [datasetRow] = await db.select().from(datasets).where(eq(datasets.key, "sales_invoice")).limit(1);
  const [createdDataset] = datasetRow
    ? [datasetRow]
    : await db.insert(datasets).values({ key: "sales_invoice", name: "Sales invoices" }).returning();
  for (const [key, output] of [["EQ-FIN-DUP-001", "duplicate_count"], ["EQ-FIN-GP-001", "calculated_gp"], ["EQ-FIN-STATUS-001", "exception_status"]] as const) {
    const [found] = await db.select().from(formulas).where(and(eq(formulas.organizationId, devOrg), eq(formulas.key, key))).limit(1);
    const formula = found ?? (await db.insert(formulas).values({
      organizationId: devOrg, datasetId: createdDataset.id, key, name: key, outputFieldKey: output, status: "published",
    }).returning())[0];
    const [published] = formula.publishedVersionId
      ? await db.select().from(formulaVersions).where(eq(formulaVersions.id, formula.publishedVersionId)).limit(1)
      : [];
    if (published) continue;
    const expression = PUBLISHED_EXPRESSIONS[key];
    const [latest] = await db.select({ version: formulaVersions.version }).from(formulaVersions).where(eq(formulaVersions.formulaId, formula.id)).orderBy(sql`${formulaVersions.version} desc`).limit(1);
    const [version] = await db.insert(formulaVersions).values({
      formulaId: formula.id, version: (latest?.version ?? 0) + 1, expression, originalFormula: expression, sourceWorkbook: "P&L — Finance Operations — LIVE.xlsx", sourceSheet: "Ossos Flowers Import — LIVE", sourceCell: "L2", status: "published",
    }).returning();
    await db.update(formulas).set({ publishedVersionId: version.id, status: "published", outputFieldKey: output }).where(eq(formulas.id, formula.id));
    const refs = referencedFields(parseFormula(expression));
    if (refs.length) await db.insert(formulaDependencies).values(refs.map((fieldKey) => ({ versionId: version.id, fieldKey })));
  }
}, 60_000);

afterAll(async () => {
  await appSql.end({ timeout: 5 });
});

it("hides cost and gross profit columns when those grants are absent", () => {
  const columns = [{ fieldKey: "invoice_number" }, { fieldKey: "material_packaging_cost" }, { fieldKey: "calculated_gp" }];
  const reader = { ...finance, grants: finance.grants.filter((grant) => grant !== "finance.costs:read" && grant !== "finance.gross_profit:read") };
  expect(omitConfidentialFinanceColumns(reader, columns).map((column) => column.fieldKey)).toEqual(["invoice_number"]);
  expect(omitConfidentialFinanceColumns(finance, columns)).toHaveLength(3);
});

it("keeps department-scoped duplicates, blank costs, and the published gross profit", async () => {
  await withTenant(owner, async () => {
    await currentDb().insert(salesInvoices).values([
      { department: "Flowers", invoiceNumber: "DUP-7", leadId: "L-1", amount: "10", materialPackagingCost: "1", actualDeliveryExpense: "1", otherDirectExpenses: "0", sourceSheet: "Ossos Flowers Import — LIVE", sourceRow: 2 },
      { department: "Flowers", invoiceNumber: "DUP-7", leadId: "L-2", amount: "10", materialPackagingCost: "1", actualDeliveryExpense: "1", otherDirectExpenses: "0", sourceSheet: "Ossos Flowers Import — LIVE", sourceRow: 3 },
      { department: "Events", invoiceNumber: "DUP-7", leadId: "L-3", amount: "10", materialPackagingCost: "1", actualDeliveryExpense: "1", otherDirectExpenses: "0", sourceSheet: "Ossos Events Import — LIVE", sourceRow: 2 },
      { department: "Flowers", invoiceNumber: "BLANK-7", leadId: "", amount: "10", materialPackagingCost: null, actualDeliveryExpense: null, otherDirectExpenses: null, sourceSheet: "Ossos Flowers Import — LIVE", sourceRow: 4 },
      { department: "Flowers", invoiceNumber: "#INV-SAMPLE-500", leadId: "L-500", orderDate: "2024-06-15", amount: "7676.8000", materialPackagingCost: "1473.7080", actualDeliveryExpense: "420.0000", otherDirectExpenses: "0.0000", sourceSheet: "Ossos Flowers Import — LIVE", sourceRow: 5 },
      { department: "Flowers", invoiceNumber: "LEAD-MIS-7", leadId: "L-OK", amount: "20", materialPackagingCost: "1", actualDeliveryExpense: "0", otherDirectExpenses: "0", sourceSheet: "Ossos Flowers Import — LIVE", sourceRow: 6 },
    ]);
    await recalculateAll();
    await syncFinanceExceptions();
  });
  const sample = await withTenant(owner, () => currentDb().select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, "#INV-SAMPLE-500")));
  const stored = await withTenant(owner, () => currentDb().select().from(currentCalculations).where(eq(currentCalculations.invoiceId, sample[0].id)));
  expect(stored.find((row) => row.fieldKey === "calculated_gp")?.resultNumeric).toBe("5783.0920");
  const blank = await withTenant(owner, () => currentDb().select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, "BLANK-7")));
  const blankGp = await withTenant(owner, () => currentDb().select().from(currentCalculations).where(eq(currentCalculations.invoiceId, blank[0].id)));
  expect(blankGp.find((row) => row.fieldKey === "calculated_gp")?.resultNumeric ?? null).toBeNull();
  const exceptions = await withTenant(owner, () => currentDb().select().from(financeExceptions));
  const duplicateRows = exceptions.filter((row) => row.category === "duplicate_invoice");
  expect(duplicateRows.length).toBe(2);
  expect(exceptions.some((row) => row.invoiceId === blank[0].id && row.category === "incomplete_costs")).toBe(true);
  expect(exceptions.some((row) => row.invoiceId === blank[0].id && row.category === "missing_lead_id")).toBe(true);
  expect(await listExceptions(sales, {})).toBeNull();
});

it("approves only by an explicit action and supersedes that approval when a cost changes", async () => {
  const [invoice] = await withTenant(finance, () => currentDb().select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, "#INV-SAMPLE-500")));
  const [blank] = await withTenant(finance, () => currentDb().select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, "BLANK-7")));
  const blocked = await reviewInvoice(finance, { invoiceId: blank.id, action: "approved", expectedVersion: blank.recordVersion, notes: "Not complete", idempotencyKey: "approve-incomplete" });
  expect(blocked.ok).toBe(false);
  const saved = await reviewInvoice(finance, { invoiceId: invoice.id, action: "approved", expectedVersion: invoice.recordVersion, notes: "Checked", idempotencyKey: "approve-sample" });
  expect(saved.ok).toBe(true);
  const replay = await reviewInvoice(finance, { invoiceId: invoice.id, action: "approved", expectedVersion: invoice.recordVersion, notes: "Checked", idempotencyKey: "approve-sample" });
  expect(replay.ok).toBe(true);
  const [approved] = await withTenant(finance, () => currentDb().select().from(salesInvoices).where(eq(salesInvoices.id, invoice.id)));
  expect(approved.reviewState).toBe("approved");
  const stale = await updateManualCosts(finance, invoice.id, { actualDeliveryExpense: "421", otherDirectExpenses: "0", expectedVersion: invoice.recordVersion });
  expect(stale.ok).toBe(false);
  const changed = await updateManualCosts(finance, invoice.id, { actualDeliveryExpense: "421", otherDirectExpenses: "0", expectedVersion: approved.recordVersion });
  expect(changed.ok).toBe(true);
  const history = await withTenant(finance, () => currentDb().select().from(financeApprovals).where(eq(financeApprovals.subjectId, invoice.id)));
  expect(history.some((row) => row.action === "approved")).toBe(true);
  expect(history.some((row) => row.action === "superseded")).toBe(true);
  expect(history.find((row) => row.action === "approved")?.inputSnapshot).toMatchObject({ actual_delivery_expense: "420.0000" });
  const [current] = await withTenant(finance, () => currentDb().select().from(salesInvoices).where(eq(salesInvoices.id, invoice.id)));
  expect(current.reviewState).toBe("awaiting_finance_review");
  expect(await reviewInvoice(sales, { invoiceId: invoice.id, action: "approved", expectedVersion: current.recordVersion, notes: "no" })).toMatchObject({ ok: false });
});

it("matches expected invoices without treating one match as approval", async () => {
  await withTenant(finance, async () => {
    await currentDb().insert(expectedInvoices).values([
      { department: "Flowers", expectedReference: "#INV-SAMPLE-500", leadReference: "L-500", expectedAmount: "7676.8000", sourceSystem: "Missing Invoice Control — LIVE" },
      { department: "Flowers", expectedReference: "MISSING-7", leadReference: "L-X", expectedAmount: "10.0000", importedMatchCount: 1, sourceSystem: "Missing Invoice Control — LIVE" },
      { department: "Flowers", expectedReference: "DUP-7", expectedAmount: "10.0000", sourceSystem: "Missing Invoice Control — LIVE" },
      { department: "Flowers", expectedReference: "LEAD-MIS-7", leadReference: "L-BAD", expectedAmount: "20.0000", sourceSystem: "Missing Invoice Control — LIVE" },
    ]);
  });
  const scanned = await rebuildReconciliation(finance);
  expect(scanned.ok).toBe(true);
  const cases = await withTenant(finance, () => currentDb().select().from(reconciliationCases));
  expect(cases.find((row) => row.matchCount === 0)?.state).toBe("missing");
  expect(cases.find((row) => row.matchCount > 1)?.state).toBe("ambiguous");
  const one = cases.find((row) => row.matchCount === 1 && row.state === "matched");
  expect(one?.state).toBe("matched");
  const leadMismatch = cases.find((row) => row.state === "lead_mismatch");
  expect(leadMismatch).toBeTruthy();
  const [invoice] = await withTenant(finance, () => currentDb().select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, "#INV-SAMPLE-500")));
  expect(invoice.reviewState).not.toBe("approved");
  const listed = await listExceptions(finance, {});
  expect(listed).not.toBeNull();
  expect(listed?.some((row) => row.category === "missing_ososs_invoice")).toBe(true);
  expect(listed?.some((row) => row.category === "lead_id_mismatch")).toBe(true);
  await appSql`select set_config('app.current_org', ${labOrg}, false)`;
  const hidden = await appSql<{ n: number }[]>`select count(*)::int as n from expected_invoices`;
  expect(Number(hidden[0]?.n ?? 0)).toBe(0);
  await appSql`select set_config('app.current_org', ${devOrg}, false)`;
});

it("stores chocolate lines without multiplying them into invoice revenue", async () => {
  const prepared = await withTenant(finance, () => prepareFinanceRows(
    { datasetKey: "chocolate_sales_line", headerRow: 1, identityFields: ["department", "invoice_number", "external_line_key"], defaults: { department: "Chocolate" }, importMode: "upsert" },
    [
      { sourceHeader: "Invoice Number", fieldKey: "invoice_number", required: true },
      { sourceHeader: "Quantity", fieldKey: "quantity", required: false },
      { sourceHeader: "Net Sales EGP", fieldKey: "net_sales", required: false },
    ],
    [[{ text: "Invoice Number" }, { text: "Quantity" }, { text: "Net Sales EGP" }], [{ text: "CHOC-7" }, { text: "2" }, { text: "500" }]],
  ));
  expect(prepared[0].action).toBe("create");
  await withTenant(finance, () => writeFinanceRow(finance, "chocolate_sales_line", prepared[0].values, prepared[0].action));
  const [line] = await withTenant(finance, () => currentDb().select().from(chocolateSalesLines));
  expect(String(line.quantity)).toMatch(/^2(\.0+)?$/);
  expect(String(line.netSales)).toMatch(/^500(\.0+)?$/);
  const invoices = await withTenant(finance, () => currentDb().select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, "CHOC-7")));
  expect(invoices).toHaveLength(0);
});

it("renews a lease that outlives the original window and refuses a stale worker commit", async () => {
  const queued = await enqueueJob(technicalSession(owner), "finance.recalculate", `phase07-lease-${Date.now()}`);
  expect(queued.ok).toBe(true);
  if (!queued.ok) return;
  const first = await claimNextJob(devOrg);
  expect(first?.id).toBe(queued.id);
  if (!first) return;
  await appSql`update jobs set lease_until = now() - interval '5 seconds' where id = ${first.id}`;
  expect(await renewLease(devOrg, first.id, first.fence_token)).toBe(true);
  expect(await claimNextJob(devOrg)).toBeNull();
  await appSql`update jobs set lease_until = now() - interval '5 seconds' where id = ${first.id}`;
  const second = await claimNextJob(devOrg);
  expect(second?.id).toBe(first.id);
  expect(second?.fence_token).not.toBe(first.fence_token);
  if (!second) return;
  expect((await finishJob(devOrg, first.id, "completed", "", first.fence_token)).ok).toBe(false);
  await expect(withTenant(owner, () => import("@/server/jobs/queue").then((mod) => mod.guardFence(first.id, first.fence_token)))).rejects.toThrow(/no longer owns/);
  expect((await finishJob(devOrg, second.id, "completed", "", second.fence_token)).ok).toBe(true);
  const [stored] = await withTenant(owner, () => currentDb().select().from(jobs).where(eq(jobs.id, first.id)));
  expect(stored.status).toBe("completed");
  expect(stored.attempts).toBeLessThanOrEqual(stored.maxAttempts);
});

it("runs one recalculation job once and protects a custom field version", async () => {
  const queued = await enqueueJob(technicalSession(owner), "finance.recalculate", `phase07-run-${Date.now()}`);
  expect(queued.ok).toBe(true);
  if (!queued.ok) return;
  const claimed = await claimNextJob(devOrg);
  expect(claimed).not.toBeNull();
  if (!claimed) return;
  await executeClaimedJob(claimed);
  const again = await claimNextJob(devOrg);
  expect(again?.id).not.toBe(claimed.id);
  const [dataset] = await withTenant(owner, () => currentDb().select().from(datasets).where(eq(datasets.key, "sales_invoice")).limit(1));
  const [field] = await withTenant(owner, () => currentDb().insert(fields).values({
    datasetId: dataset.id, key: `note_${Date.now()}`, dataType: "text", sourceKind: "manual", label: "Finance note", sortOrder: 900,
  }).returning());
  const [invoice] = await withTenant(owner, () => currentDb().select().from(salesInvoices).limit(1));
  expect((await saveConfigurableValue(owner, field.id, invoice.id, "first")).ok).toBe(true);
  expect((await saveConfigurableValue(owner, field.id, invoice.id, "stale", { expectedVersion: 0 })).ok).toBe(false);
  expect((await saveConfigurableValue(owner, field.id, invoice.id, "second", { expectedVersion: 1 })).ok).toBe(true);
  expect(eventVisible(sales.grants, "finance_exception")).toBe(false);
  expect(eventVisible(finance.grants, "invoice")).toBe(true);
  expect(eventVisible(["platform.dashboard:read"], "invoice")).toBe(false);
  void sql;
});

it("blocks approval while a lead or revenue mismatch exception is open", async () => {
  const [invoice] = await withTenant(finance, () => currentDb().select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, "#INV-SAMPLE-500")));
  expect(invoice.reviewState).not.toBe("approved");
  const [exception] = await withTenant(finance, () => currentDb().insert(financeExceptions)
    .values({ invoiceId: invoice.id, category: "lead_id_mismatch", sourceRule: "RECON-LEAD", status: "open" })
    .onConflictDoUpdate({ target: [financeExceptions.organizationId, financeExceptions.invoiceId, financeExceptions.category], set: { status: "open", resolvedAt: null } })
    .returning());
  const blocked = await reviewInvoice(finance, { invoiceId: invoice.id, action: "approved", expectedVersion: invoice.recordVersion, notes: "Checked", idempotencyKey: "approve-mismatch-1" });
  expect(blocked.ok).toBe(false);
  expect((blocked as { error: string }).error).toContain("mismatch");
  expect((await resolveException(finance, { id: exception.id, expectedVersion: exception.recordVersion, notes: "Lead confirmed with sales" })).ok).toBe(true);
  const [fresh] = await withTenant(finance, () => currentDb().select().from(salesInvoices).where(eq(salesInvoices.id, invoice.id)));
  const approved = await reviewInvoice(finance, { invoiceId: invoice.id, action: "approved", expectedVersion: fresh.recordVersion, notes: "Checked", idempotencyKey: "approve-mismatch-2" });
  expect(approved.ok).toBe(true);
});
