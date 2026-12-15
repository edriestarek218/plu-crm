import bcrypt from "bcryptjs";
import { and, desc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import ExcelJS from "exceljs";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Session } from "@/server/access";
import { db, sql as appSql } from "@/server/db";
import {
  auditEvents,
  currentCalculations,
  datasets,
  expectedInvoices,
  financeApprovals,
  financeExceptions,
  formulaDependencies,
  formulaVersions,
  formulas,
  invoiceDuplicateEvents,
  invoiceDuplicateGroups,
  organizationMemberships,
  permissionGrants,
  reconciliationCases,
  roles,
  salesInvoices,
  userRoles,
  users,
} from "@/server/db/schema";
import { rebuildReconciliation, reviewInvoice, syncFinanceExceptions } from "@/server/finance/controls";
import {
  approvalEligibility,
  differingFields,
  financialTotals,
  listDuplicateGroups,
  noteDuplicateGroup,
  reopenDuplicateGroup,
  resolveDuplicateGroup,
} from "@/server/finance/duplicates";
import { decideMatch, sourceFingerprint } from "@/server/finance/import-identity";
import { PUBLISHED_EXPRESSIONS } from "@/server/formula/engine";
import { parseFormula, referencedFields } from "@/server/formula/parser";
import { commitImport, stageImport } from "@/server/import-workbook";
import { recalculateAll } from "@/server/invoices";
import { TENANT_GRANTS } from "@/server/permissions";
import { currentDb, withTenant } from "@/server/tenant";

const databaseUrl = process.env.DATABASE_URL ?? "";
let devOrg = "";
let owner: Session;
let finance: Session;
let sales: Session;

function person(userId: string, email: string, role: keyof typeof TENANT_GRANTS, organizationId: string): Session {
  return {
    userId, email, name: role, roles: [role], organizationId, organizationName: "PLU", synthetic: true,
    grants: TENANT_GRANTS[role].map(([resource, action]) => `${resource}:${action}`),
  };
}

/** Mirrors the two live Flowers rows that were reported in D-1 (amounts and costs only; nothing is decided by date). */
const COPY_ROW_14 = { department: "Flowers", invoiceNumber: "#INV-DUP-2292", leadId: "", orderDate: "2026-10-23", subtotal: "3850", totalDiscount: "462", deliveryCustomerCharge: "0", amount: "3388", materialPackagingCost: "686.82", actualDeliveryExpense: "0", otherDirectExpenses: "0", osossCustomerId: "C-2292", sourceSheet: "Ossos Flowers Import — LIVE", sourceRow: 14 };
const COPY_ROW_426 = { department: "Flowers", invoiceNumber: "#INV-DUP-2292", leadId: "FL-RAD-00125", orderDate: "2026-10-31", subtotal: "5050", totalDiscount: "462", deliveryCustomerCharge: "462", amount: "4588", materialPackagingCost: "1750.63", actualDeliveryExpense: "462", otherDirectExpenses: "0", osossCustomerId: "C-2292", sourceSheet: "Ossos Flowers Import — LIVE", sourceRow: 426 };
const SINGLE = { department: "Flowers", invoiceNumber: "#INV-SINGLE-1", leadId: "FL-OK-1", orderDate: "2026-10-20", subtotal: "1000", totalDiscount: "0", deliveryCustomerCharge: "0", amount: "1000", materialPackagingCost: "300", actualDeliveryExpense: "50", otherDirectExpenses: "0", osossCustomerId: "C-1", sourceSheet: "Ossos Flowers Import — LIVE", sourceRow: 40 };

async function workbook(rows: (string | number | null)[][]) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Flowers");
  sheet.addRow(["Invoice Number", "Lead ID", "Order Date", "subtotal", "total_discount", "delivery_cost (customer charge)", "amount", "total_cost (materials + packaging)", "net_profit (Ososs provisional)", "Ossos Customer ID", "Actual delivery expense", "Other direct expenses"]);
  for (const row of rows) sheet.addRow(row);
  return Buffer.from(await book.xlsx.writeBuffer());
}

async function importRows(session: Session, name: string, rows: (string | number | null)[][]) {
  const staged = await stageImport(session, "Flowers", name, await workbook(rows));
  if (!staged.ok) throw new Error(staged.error);
  const committed = await commitImport(session, staged.batchId);
  if (!committed.ok) throw new Error(committed.error);
  return committed as { ok: true; unchanged: number; revised: number; newCopies: number };
}

async function copies(invoiceNumber: string) {
  return withTenant(owner, () => currentDb().select().from(salesInvoices).where(eq(salesInvoices.invoiceNumber, invoiceNumber)).orderBy(salesInvoices.sourceRow, salesInvoices.createdAt));
}

beforeAll(async () => {
  if (!databaseUrl.endsWith("/plu_test")) throw new Error(`Refusing to run duplicate tests against ${databaseUrl}`);
  const admin = postgres(databaseUrl, { max: 1 });
  await migrate(drizzle(admin), { migrationsFolder: "drizzle" });
  const orgs = await admin<{ key: string; id: string }[]>`select key, id from organizations where key = 'plu-dev'`;
  devOrg = orgs[0]?.id ?? "";
  await admin`TRUNCATE TABLE
    invoice_duplicate_events, invoice_duplicate_groups, finance_exception_events, finance_exceptions, reconciliation_cases, expected_invoices, finance_approvals,
    import_batch_rows, import_batches, employees, organization_memberships, permission_grants, user_roles, users, roles
    RESTART IDENTITY CASCADE`;
  await admin`TRUNCATE TABLE sales_invoices RESTART IDENTITY CASCADE`;
  await admin.end({ timeout: 5 });
  await appSql`select set_config('app.current_org', ${devOrg}, false)`;
  const passwordHash = await bcrypt.hash("test-password", 4);
  const insertedRoles = await db.insert(roles).values([{ code: "owner" }, { code: "finance" }, { code: "sales" }]).returning();
  const roleId = Object.fromEntries(insertedRoles.map((role) => [role.code, role.id]));
  const inserted = await db.insert(users).values([
    { email: "owner@dup.plu", name: "Owner", passwordHash },
    { email: "finance@dup.plu", name: "Finance", passwordHash },
    { email: "sales@dup.plu", name: "Sales", passwordHash },
  ]).returning();
  const byEmail = Object.fromEntries(inserted.map((user) => [user.email, user]));
  await db.insert(userRoles).values(["owner", "finance", "sales"].map((code) => ({ userId: byEmail[`${code}@dup.plu`].id, roleId: roleId[code] })));
  await db.insert(organizationMemberships).values(["owner", "finance", "sales"].map((code) => ({ organizationId: devOrg, userId: byEmail[`${code}@dup.plu`].id })));
  await db.insert(permissionGrants).values((["owner", "finance", "sales"] as const).flatMap((code) => TENANT_GRANTS[code].map(([resource, action]) => ({ organizationId: devOrg, roleId: roleId[code], resource, action }))));
  owner = person(byEmail["owner@dup.plu"].id, "owner@dup.plu", "owner", devOrg);
  finance = person(byEmail["finance@dup.plu"].id, "finance@dup.plu", "finance", devOrg);
  sales = person(byEmail["sales@dup.plu"].id, "sales@dup.plu", "sales", devOrg);
  const [datasetRow] = await db.select().from(datasets).where(eq(datasets.key, "sales_invoice")).limit(1);
  const dataset = datasetRow ?? (await db.insert(datasets).values({ key: "sales_invoice", name: "Sales invoices" }).returning())[0];
  for (const [key, output] of [["EQ-FIN-DUP-001", "duplicate_count"], ["EQ-FIN-GP-001", "calculated_gp"], ["EQ-FIN-STATUS-001", "exception_status"]] as const) {
    const [found] = await db.select().from(formulas).where(and(eq(formulas.organizationId, devOrg), eq(formulas.key, key))).limit(1);
    const formula = found ?? (await db.insert(formulas).values({ organizationId: devOrg, datasetId: dataset.id, key, name: key, outputFieldKey: output, status: "published" }).returning())[0];
    const [published] = formula.publishedVersionId ? await db.select().from(formulaVersions).where(eq(formulaVersions.id, formula.publishedVersionId)).limit(1) : [];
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
  await withTenant(owner, async () => {
    await currentDb().insert(salesInvoices).values([COPY_ROW_14, COPY_ROW_426, SINGLE]);
    await recalculateAll();
    await syncFinanceExceptions();
  });
}, 60_000);

afterAll(async () => {
  await appSql.end({ timeout: 5 });
});

describe("duplicate groups", () => {
  it("groups the copies, highlights every differing field and blocks approval of each copy while unresolved", async () => {
    const groups = await listDuplicateGroups(finance, { status: "open" });
    expect(groups).not.toBeNull();
    expect(groups).toHaveLength(1);
    const [view] = groups!;
    expect(view.group.department).toBe("Flowers");
    expect(view.group.invoiceNumber).toBe("#INV-DUP-2292");
    expect(view.group.status).toBe("unresolved");
    expect(view.group.memberCount).toBe(2);
    expect(view.group.effectiveCount).toBe(2);
    expect(view.members.map((member) => member.invoice.sourceRow)).toEqual([14, 426]);
    expect(view.members.every((member) => member.duplicateCount === 2)).toBe(true);
    expect(view.members.map((member) => member.calculatedGp)).toEqual(["2701.1800", "2375.3700"]);
    expect(view.differingFields).toEqual(expect.arrayContaining(["leadId", "orderDate", "subtotal", "deliveryCustomerCharge", "amount", "materialPackagingCost", "actualDeliveryExpense", "directCosts", "calculatedGp", "sourceRow"]));
    expect(view.differingFields).not.toContain("osossCustomerId");
    expect(view.differingFields).not.toContain("totalDiscount");
    for (const member of view.members) {
      expect(view.eligibility[member.invoice.id].eligible).toBe(false);
      expect(view.eligibility[member.invoice.id].reason).toMatch(/resolve the duplicate group/);
    }
    // The published source-level count still says 2 for both copies and is untouched.
    const dupCalcs = await withTenant(owner, () => currentDb().select().from(currentCalculations).where(eq(currentCalculations.fieldKey, "duplicate_count")));
    expect(dupCalcs.filter((row) => view.members.some((member) => member.invoice.id === row.invoiceId)).map((row) => row.resultNumeric)).toEqual(["2.0000", "2.0000"]);

    const [, complete] = view.members;
    const blocked = await reviewInvoice(finance, { invoiceId: complete.invoice.id, action: "approved", expectedVersion: complete.invoice.recordVersion, notes: "try", idempotencyKey: "dup-approve-blocked" });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error).toMatch(/Finance must resolve the duplicate group/);
    expect(await listDuplicateGroups(sales, {})).toBeNull();

    const totals = await financialTotals(finance);
    expect(totals?.imported.invoices).toBe(3);
    expect(totals?.imported.amount).toBe("8976.0000");
    expect(totals?.blocked.invoices).toBe(2);
    expect(totals?.eligible.invoices).toBe(1);
    expect(totals?.verified.invoices).toBe(0);
    expect(totals?.excluded.invoices).toBe(0);
  });

  it("refuses a resolution without reason, without evidence, with no valid copy or with two valid copies", async () => {
    const [view] = (await listDuplicateGroups(finance, { status: "open" }))!;
    const [a, b] = view.members.map((member) => member.invoice.id);
    const base = { groupId: view.group.id, expectedVersion: view.group.recordVersion };
    const noReason = await resolveDuplicateGroup(finance, { ...base, decisions: [{ invoiceId: a, disposition: "void" }, { invoiceId: b, disposition: "valid" }], reason: "short", evidence: "Ossos order 2292" });
    expect(noReason.ok).toBe(false);
    const noEvidence = await resolveDuplicateGroup(finance, { ...base, decisions: [{ invoiceId: a, disposition: "void" }, { invoiceId: b, disposition: "valid" }], reason: "Row 426 matches the Ossos order", evidence: "  " });
    expect(noEvidence.ok).toBe(false);
    const twoValid = await resolveDuplicateGroup(finance, { ...base, decisions: [{ invoiceId: a, disposition: "valid" }, { invoiceId: b, disposition: "valid" }], reason: "Both look right to me today", evidence: "none" });
    expect(twoValid.ok).toBe(false);
    if (!twoValid.ok) expect(twoValid.error).toMatch(/Exactly one copy/);
    const partial = await resolveDuplicateGroup(finance, { ...base, decisions: [{ invoiceId: b, disposition: "valid" }], reason: "Only decided one of them", evidence: "Ossos order 2292" });
    expect(partial.ok).toBe(false);
    const forbidden = await resolveDuplicateGroup(sales, { ...base, decisions: [{ invoiceId: a, disposition: "void" }, { invoiceId: b, disposition: "valid" }], reason: "Sales should not do this", evidence: "n/a" });
    expect(forbidden.ok).toBe(false);
    const unchanged = await listDuplicateGroups(finance, { status: "open" });
    expect(unchanged![0].group.status).toBe("unresolved");
    expect(unchanged![0].members.every((member) => member.invoice.disposition === "active")).toBe(true);
  });

  it("records a note and leaves the group unresolved and blocked", async () => {
    const [view] = (await listDuplicateGroups(finance, { status: "open" }))!;
    const noted = await noteDuplicateGroup(finance, { groupId: view.group.id, expectedVersion: view.group.recordVersion, note: "Awaiting Ossos confirmation of order 2292" });
    expect(noted.ok).toBe(true);
    const [after] = (await listDuplicateGroups(finance, { status: "open" }))!;
    expect(after.group.status).toBe("unresolved");
    expect(after.group.note).toBe("Awaiting Ossos confirmation of order 2292");
    expect(after.events.some((event) => event.action === "note")).toBe(true);
    const stale = await noteDuplicateGroup(finance, { groupId: view.group.id, expectedVersion: view.group.recordVersion, note: "stale version" });
    expect(stale.ok).toBe(false);
  });

  it("voids one copy, keeps the valid copy blocked until a separate finance approval, and excludes the void copy from totals", async () => {
    const [view] = (await listDuplicateGroups(finance, { status: "open" }))!;
    const row14 = view.members.find((member) => member.invoice.sourceRow === 14)!.invoice;
    const row426 = view.members.find((member) => member.invoice.sourceRow === 426)!.invoice;
    const resolved = await resolveDuplicateGroup(finance, {
      groupId: view.group.id,
      expectedVersion: view.group.recordVersion,
      decisions: [{ invoiceId: row14.id, disposition: "void" }, { invoiceId: row426.id, disposition: "valid" }],
      reason: "Test fixture: row 426 carries the lead and the delivery charge recorded in Ossos; row 14 is an incomplete earlier export.",
      evidence: "Ossos order 2292 export + lead FL-RAD-00125",
    });
    expect(resolved.ok).toBe(true);

    const after = await copies("#INV-DUP-2292");
    expect(after.find((row) => row.id === row14.id)?.disposition).toBe("void");
    expect(after.find((row) => row.id === row426.id)?.disposition).toBe("valid");
    expect(after.every((row) => row.dispositionReason.length > 10 && row.dispositionEvidence.includes("Ossos order 2292") && row.dispositionBy === finance.userId)).toBe(true);
    const [resolvedView] = (await listDuplicateGroups(finance, { status: "resolved" }))!;
    expect(resolvedView.group.status).toBe("resolved");
    expect(resolvedView.group.effectiveCount).toBe(1);
    expect(resolvedView.events.map((event) => event.action)).toEqual(expect.arrayContaining(["resolved", "disposition:void", "disposition:valid", "note"]));
    expect(await listDuplicateGroups(finance, { status: "open" })).toHaveLength(0);

    // EQ-FIN-DUP-001 still counts both rows; the effective count is 1 and only the valid copy is eligible.
    const dupCalcs = await withTenant(owner, () => currentDb().select().from(currentCalculations).where(and(eq(currentCalculations.fieldKey, "duplicate_count"), eq(currentCalculations.invoiceId, row426.id))));
    expect(dupCalcs[0].resultNumeric).toBe("2.0000");
    const validEligibility = await withTenant(finance, () => approvalEligibility(after.find((row) => row.id === row426.id)!));
    expect(validEligibility).toMatchObject({ eligible: true, effectiveDuplicateCount: 1, groupStatus: "resolved", disposition: "valid" });
    const voidEligibility = await withTenant(finance, () => approvalEligibility(after.find((row) => row.id === row14.id)!));
    expect(voidEligibility.eligible).toBe(false);

    // Duplicate exceptions close for the valid copy; every exception on the void copy closes with the void note.
    const exceptions = await withTenant(finance, () => currentDb().select().from(financeExceptions));
    const validDup = exceptions.find((row) => row.invoiceId === row426.id && row.category === "duplicate_invoice");
    expect(validDup?.status).toBe("resolved");
    expect(exceptions.filter((row) => row.invoiceId === row14.id).every((row) => row.status === "resolved")).toBe(true);
    expect(exceptions.find((row) => row.invoiceId === row14.id && row.category === "missing_lead_id")?.resolutionNotes).toMatch(/voided or superseded/);

    // Resolution is not approval: the valid copy is still awaiting review and the void copy cannot be reviewed.
    expect(after.find((row) => row.id === row426.id)?.reviewState).toBe("awaiting_finance_review");
    const voidReview = await reviewInvoice(finance, { invoiceId: row14.id, action: "approved", expectedVersion: after.find((row) => row.id === row14.id)!.recordVersion, notes: "x", idempotencyKey: "dup-void-approve" });
    expect(voidReview.ok).toBe(false);
    if (!voidReview.ok) expect(voidReview.error).toMatch(/voided/);
    const beforeTotals = await financialTotals(finance);
    expect(beforeTotals?.excluded).toEqual({ invoices: 1, amount: "3388.0000" });
    expect(beforeTotals?.blocked.invoices).toBe(0);
    expect(beforeTotals?.eligible.invoices).toBe(2);
    expect(beforeTotals?.verified.invoices).toBe(0);

    const approve = await reviewInvoice(finance, { invoiceId: row426.id, action: "approved", expectedVersion: after.find((row) => row.id === row426.id)!.recordVersion, notes: "Separate approval after duplicate resolution", idempotencyKey: "dup-valid-approve" });
    expect(approve.ok).toBe(true);
    const totals = await financialTotals(finance);
    expect(totals?.imported.invoices).toBe(3);
    expect(totals?.imported.amount).toBe("8976.0000");
    expect(totals?.excluded).toEqual({ invoices: 1, amount: "3388.0000" });
    expect(totals?.eligible.invoices).toBe(2);
    expect(totals?.eligible.amount).toBe("5588.0000");
    expect(totals?.verified).toMatchObject({ invoices: 1, amount: "4588.0000" });
    const approval = await withTenant(finance, () => currentDb().select().from(financeApprovals).where(eq(financeApprovals.subjectId, row426.id)).orderBy(desc(financeApprovals.createdAt)).limit(1));
    expect(approval[0].resultSnapshot).toMatchObject({ duplicate_count: "2.0000", effective_duplicate_count: 1, disposition: "valid" });
  });

  it("matches the valid copy once a duplicate group is resolved", async () => {
    const valid = (await copies("#INV-DUP-2292")).find((row) => row.disposition === "valid")!;
    const [expected] = await withTenant(finance, () => currentDb().insert(expectedInvoices).values({
      department: valid.department, expectedReference: "#INV-DUP-2292", leadReference: valid.leadId, expectedAmount: valid.amount, sourceSystem: "Missing Invoice Control — test",
    }).returning());
    expect((await rebuildReconciliation(finance)).ok).toBe(true);
    const [found] = await withTenant(finance, () => currentDb().select().from(reconciliationCases).where(eq(reconciliationCases.expectedInvoiceId, expected.id)));
    expect(found).toMatchObject({ state: "matched", matchCount: 1, salesInvoiceId: valid.id });
  });

  it("reopens the group automatically when a new copy is imported and supersedes the approval", async () => {
    const before = await copies("#INV-DUP-2292");
    const valid = before.find((row) => row.disposition === "valid")!;
    expect(valid.reviewState).toBe("approved");
    const outcome = await importRows(finance, "third-copy.xlsx", [["#INV-DUP-2292", "FL-RAD-00125", "2026-11-02", 5050, 462, 462, 4600, 1750.63, 0, "C-2292", null, null]]);
    expect(outcome.newCopies).toBe(1);
    const after = await copies("#INV-DUP-2292");
    expect(after).toHaveLength(3);
    expect(after.find((row) => row.id === valid.id)?.reviewState).toBe("awaiting_finance_review");
    const [group] = (await listDuplicateGroups(finance, { status: "open" }))!;
    expect(group.group.status).toBe("reopened");
    expect(group.group.memberCount).toBe(3);
    expect(group.group.effectiveCount).toBe(2);
    expect(group.events.some((event) => event.action === "reopened")).toBe(true);
    const superseded = await withTenant(finance, () => currentDb().select().from(financeApprovals).where(and(eq(financeApprovals.subjectId, valid.id), eq(financeApprovals.state, "superseded"))));
    expect(superseded).toHaveLength(1);
    const blockedAgain = await reviewInvoice(finance, { invoiceId: valid.id, action: "approved", expectedVersion: after.find((row) => row.id === valid.id)!.recordVersion, notes: "again", idempotencyKey: "dup-valid-reapprove" });
    expect(blockedAgain.ok).toBe(false);

    // Supersede the new revision copy, keep the valid record, void stays void; then a manual reopen returns everything to active.
    const third = after.find((row) => row.id !== valid.id && row.disposition !== "void")!;
    const voided = after.find((row) => row.disposition === "void")!;
    const again = await resolveDuplicateGroup(owner, {
      groupId: group.group.id,
      expectedVersion: group.group.recordVersion,
      decisions: [{ invoiceId: valid.id, disposition: "valid" }, { invoiceId: third.id, disposition: "superseded" }, { invoiceId: voided.id, disposition: "void" }],
      reason: "Test fixture: the re-exported row repeats the same order; the first valid record stands.",
      evidence: "Ossos order 2292 re-export",
    });
    expect(again.ok).toBe(true);
    const resolvedCopies = await copies("#INV-DUP-2292");
    expect(resolvedCopies.find((row) => row.id === third.id)).toMatchObject({ disposition: "superseded", supersededByInvoiceId: valid.id });
    const [resolvedGroup] = (await listDuplicateGroups(owner, { status: "resolved" }))!;
    const reopened = await reopenDuplicateGroup(finance, { groupId: resolvedGroup.group.id, expectedVersion: resolvedGroup.group.recordVersion, reason: "Customer disputes the order; re-check all copies." });
    expect(reopened.ok).toBe(true);
    const reopenedCopies = await copies("#INV-DUP-2292");
    expect(reopenedCopies.every((row) => row.disposition === "active" && row.supersededByInvoiceId === null)).toBe(true);
    const [reopenedGroup] = (await listDuplicateGroups(owner, { status: "open" }))!;
    expect(reopenedGroup.group.status).toBe("reopened");
    expect(reopenedGroup.events.filter((event) => event.action === "reopened")).toHaveLength(2);
    const history = await withTenant(owner, () => currentDb().select().from(invoiceDuplicateEvents).where(eq(invoiceDuplicateEvents.groupId, reopenedGroup.group.id)));
    expect(history.length).toBeGreaterThanOrEqual(10);
    const audit = await withTenant(owner, () => currentDb().select().from(auditEvents).where(sql`${auditEvents.action} like 'duplicate-%'`));
    expect(audit.length).toBeGreaterThanOrEqual(6);
    const groupsTable = await withTenant(owner, () => currentDb().select().from(invoiceDuplicateGroups));
    expect(groupsTable).toHaveLength(1);
  });
});

describe("import identity", () => {
  it("fingerprints source columns, not the sheet row, and never updates when the match is ambiguous", () => {
    const base = { invoiceNumber: "#X", leadId: "L", orderDate: "2026-10-01", subtotal: "100", totalDiscount: "0", deliveryCustomerCharge: "0", amount: "100", materialPackagingCost: "10", osossProvisionalNetProfit: "90", osossCustomerId: "C" };
    expect(sourceFingerprint(base)).toBe(sourceFingerprint({ ...base, amount: 100, subtotal: "100.0000" }));
    expect(sourceFingerprint(base)).not.toBe(sourceFingerprint({ ...base, amount: "101" }));
    const stored = { ...base, id: "a", sourceRow: 5, sourceFingerprint: sourceFingerprint(base) } as unknown as Parameters<typeof decideMatch>[1][number];
    expect(decideMatch(base, [stored], 1).action).toBe("unchanged");
    expect(decideMatch({ ...base, amount: "101" }, [stored], 1).action).toBe("revised");
    expect(decideMatch({ ...base, amount: "101" }, [stored], 2).action).toBe("new_copy");
    expect(decideMatch({ ...base, amount: "101" }, [stored, { ...stored, id: "b" }], 1).action).toBe("new_copy");
    expect(decideMatch(base, [], 1).action).toBe("new_copy");
  });

  it("re-imports a reordered workbook with an inserted row without changing existing invoices", async () => {
    const rows: (string | number | null)[][] = [
      ["#INV-ORD-1", "L1", "2026-10-01", 100, 0, 0, 100, 10, 90, "C1", 5, 0],
      ["#INV-ORD-2", "L2", "2026-10-02", 200, 0, 0, 200, 20, 180, "C2", 5, 0],
      ["#INV-ORD-3", "L3", "2026-10-03", 300, 0, 0, 300, 30, 270, "C3", 5, 0],
    ];
    const first = await importRows(finance, "order-1.xlsx", rows);
    expect(first).toMatchObject({ unchanged: 0, revised: 0, newCopies: 3 });
    const before = await Promise.all(["#INV-ORD-1", "#INV-ORD-2", "#INV-ORD-3"].map(copies));
    expect(before.map((list) => list[0].sourceRow)).toEqual([2, 3, 4]);

    const reordered = [rows[2], ["#INV-ORD-NEW", "L9", "2026-10-04", 50, 0, 0, 50, 5, 45, "C9", 0, 0], rows[0], rows[1]];
    const second = await importRows(finance, "order-2.xlsx", reordered);
    expect(second).toMatchObject({ unchanged: 3, revised: 0, newCopies: 1 });
    for (const number of ["#INV-ORD-1", "#INV-ORD-2", "#INV-ORD-3"]) {
      const list = await copies(number);
      expect(list).toHaveLength(1);
      const original = before.find((item) => item[0].invoiceNumber === number)![0];
      expect(list[0].id).toBe(original.id);
      expect(list[0].amount).toBe(original.amount);
      expect(list[0].leadId).toBe(original.leadId);
      expect(list[0].sourceRow).toBe(original.sourceRow);
      expect(list[0].sourceFingerprint).toBe(sourceFingerprint({ ...original }));
    }
    expect(await copies("#INV-ORD-NEW")).toHaveLength(1);
    const groups = await listDuplicateGroups(finance, { status: "all" });
    expect(groups!.some((view) => view.group.invoiceNumber.startsWith("#INV-ORD"))).toBe(false);
  });

  it("updates a revised single invoice and supersedes its approval, but stores a repeated number as a new copy", async () => {
    await importRows(finance, "rev-1.xlsx", [["#INV-REV-1", "L1", "2026-10-01", 100, 0, 0, 100, 10, 90, "C1", 5, 0]]);
    const [original] = await copies("#INV-REV-1");
    const approved = await reviewInvoice(finance, { invoiceId: original.id, action: "approved", expectedVersion: original.recordVersion, notes: "ok", idempotencyKey: "rev-approve" });
    expect(approved.ok).toBe(true);
    const revised = await importRows(finance, "rev-2.xlsx", [["#INV-REV-1", "L1", "2026-10-01", 120, 0, 0, 120, 10, 110, "C1", null, null]]);
    expect(revised).toMatchObject({ unchanged: 0, revised: 1, newCopies: 0 });
    const afterRevision = await copies("#INV-REV-1");
    expect(afterRevision).toHaveLength(1);
    expect(afterRevision[0].id).toBe(original.id);
    expect(afterRevision[0].amount).toBe("120.0000");
    expect(afterRevision[0].actualDeliveryExpense).toBe("5.0000");
    expect(afterRevision[0].reviewState).toBe("awaiting_finance_review");
    const revisionAudit = await withTenant(finance, () => currentDb().select().from(auditEvents).where(and(eq(auditEvents.action, "import-revised-invoice"), eq(auditEvents.entityId, original.id))));
    expect(revisionAudit).toHaveLength(1);
    expect(revisionAudit[0].before).toMatchObject({ amount: "100.0000" });

    // The same number twice in one workbook: the matching row is unchanged, the other becomes a second copy in a duplicate group.
    const duplicated = await importRows(finance, "rev-3.xlsx", [
      ["#INV-REV-1", "L1", "2026-10-01", 120, 0, 0, 120, 10, 110, "C1", null, null],
      ["#INV-REV-1", "L1-B", "2026-10-05", 120, 0, 0, 120, 10, 110, "C1", null, null],
    ]);
    expect(duplicated).toMatchObject({ unchanged: 1, revised: 0, newCopies: 1 });
    const afterDuplicate = await copies("#INV-REV-1");
    expect(afterDuplicate).toHaveLength(2);
    expect(afterDuplicate.find((row) => row.id === original.id)?.amount).toBe("120.0000");
    const group = (await listDuplicateGroups(finance, { status: "open" }))!.find((view) => view.group.invoiceNumber === "#INV-REV-1");
    expect(group?.group.status).toBe("unresolved");
    expect(group?.differingFields).toEqual(expect.arrayContaining(["leadId", "orderDate"]));

    // Re-importing the identical two-row workbook changes nothing and adds nothing.
    const repeat = await importRows(finance, "rev-4.xlsx", [
      ["#INV-REV-1", "L1", "2026-10-01", 120, 0, 0, 120, 10, 110, "C1", null, null],
      ["#INV-REV-1", "L1-B", "2026-10-05", 120, 0, 0, 120, 10, 110, "C1", null, null],
    ]);
    expect(repeat).toMatchObject({ unchanged: 2, revised: 0, newCopies: 0 });
    expect(await copies("#INV-REV-1")).toHaveLength(2);

    // With two stored copies, a changed row is never an update: it becomes a third copy for Finance to resolve.
    const third = await importRows(finance, "rev-5.xlsx", [["#INV-REV-1", "L1", "2026-10-01", 125, 0, 0, 125, 10, 115, "C1", null, null]]);
    expect(third).toMatchObject({ unchanged: 0, revised: 0, newCopies: 1 });
    expect(await copies("#INV-REV-1")).toHaveLength(3);
    expect(differingFields((await listDuplicateGroups(finance, { status: "open" }))!.find((view) => view.group.invoiceNumber === "#INV-REV-1")!.members)).toContain("amount");
  });
});
