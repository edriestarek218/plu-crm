import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, expect, it } from "vitest";
import { analyticsReport } from "@/server/analytics/metrics";
import { type Session } from "@/server/access";
import { sql as appSql } from "@/server/db";
import { db } from "@/server/db";
import {
  customerExternalRefs,
  customers,
  departments,
  employees,
  externalOrderRefs,
  integrationOutbox,
  jobs,
  leads,
  organizationMemberships,
  permissionGrants,
  pipelineStages,
  pipelines,
  roles,
  salesTargets,
  userRoles,
  users,
} from "@/server/db/schema";
import { eventVisible } from "@/server/finance/controls";
import { claimNextJob, enqueueJob } from "@/server/jobs/queue";
import { executeClaimedJob } from "@/server/jobs/run";
import { TENANT_GRANTS } from "@/server/permissions";
import { currentDb, withTenant } from "@/server/tenant";
import { listExternalOrders, matchCustomerReference, recordEvidence, recordExternalOrder, recordHandover, reviewEvidence, saveTarget } from "@/server/sales/operations";
import { globalRoles } from "@/test/roles";

const databaseUrl = process.env.DATABASE_URL ?? "";
let devOrg = "";
let labOrg = "";
let owner: Session;
let sales: Session;
let finance: Session;
const stamp = Date.now().toString(36);

function person(userId: string, email: string, role: keyof typeof TENANT_GRANTS, organizationId: string): Session {
  return {
    userId, email, name: role, roles: [role], organizationId, organizationName: "PLU", synthetic: true,
    grants: TENANT_GRANTS[role].map(([resource, action]) => `${resource}:${action}`),
  };
}

beforeAll(async () => {
  if (!databaseUrl.endsWith("/plu_test")) throw new Error(`Refusing to run phase 09 tests against ${databaseUrl}`);
  const admin = postgres(databaseUrl, { max: 1 });
  await migrate(drizzle(admin), { migrationsFolder: "drizzle" });
  const orgs = await admin<{ key: string; id: string }[]>`select key, id from organizations where key in ('plu-dev', 'isolation-lab')`;
  devOrg = orgs.find((org) => org.key === "plu-dev")?.id ?? "";
  labOrg = orgs.find((org) => org.key === "isolation-lab")?.id ?? "";
  await admin`select set_config('app.current_org', ${devOrg}, false)`;
  await admin`delete from leads where business_number like 'LD-P9-%'`;
  await admin`delete from jobs where idempotency_key = 'phase09-reconcile'`;
  await admin`TRUNCATE TABLE external_order_refs, operational_evidence, operational_handovers, sales_targets, integration_outbox RESTART IDENTITY CASCADE`;
  await admin`delete from organization_memberships where user_id in (select id from users where email like '%@phase09.plu')`;
  await admin`delete from user_roles where user_id in (select id from users where email like '%@phase09.plu')`;
  await admin`delete from employees where user_id in (select id from users where email like '%@phase09.plu')`;
  await admin`delete from users where email like '%@phase09.plu'`;
  await admin.end({ timeout: 5 });
  await appSql`select set_config('app.current_org', ${devOrg}, false)`;
  const passwordHash = await bcrypt.hash("test-password", 4);
  await globalRoles(["owner", "finance", "sales"]);
  const insertedRoles = await db.select().from(roles);
  const roleId = Object.fromEntries(insertedRoles.map((role) => [role.code, role.id]));
  const inserted = await db.insert(users).values([
    { email: "owner@phase09.plu", name: "Owner", passwordHash },
    { email: "finance@phase09.plu", name: "Finance", passwordHash },
    { email: "sales@phase09.plu", name: "Sales", passwordHash },
  ]).returning();
  const byEmail = Object.fromEntries(inserted.map((user) => [user.email, user]));
  await db.insert(userRoles).values(["owner", "finance", "sales"].map((code) => ({ userId: byEmail[`${code}@phase09.plu`].id, roleId: roleId[code] })));
  await db.insert(organizationMemberships).values(["owner", "finance", "sales"].map((code) => ({ organizationId: devOrg, userId: byEmail[`${code}@phase09.plu`].id })));
  await db.insert(permissionGrants).values((["owner", "finance", "sales"] as const).flatMap((code) => TENANT_GRANTS[code].map(([resource, action]) => ({ organizationId: devOrg, roleId: roleId[code], resource, action })))).onConflictDoNothing();
  owner = person(byEmail["owner@phase09.plu"].id, "owner@phase09.plu", "owner", devOrg);
  finance = person(byEmail["finance@phase09.plu"].id, "finance@phase09.plu", "finance", devOrg);
  sales = person(byEmail["sales@phase09.plu"].id, "sales@phase09.plu", "sales", devOrg);
}, 60_000);

afterAll(async () => {
  await appSql.end({ timeout: 5 });
});

it("keeps an order requested until an authoritative source confirms it", async () => {
  const blocked = await recordExternalOrder(sales, { sourceSystem: "erp", externalOrderId: `P9-1-${stamp}`, orderStatus: "confirmed", department: "Flowers" });
  expect(blocked.ok).toBe(false);
  const created = await recordExternalOrder(sales, { sourceSystem: "erp", externalOrderId: `P9-1-${stamp}`, department: "Flowers", idempotencyKey: `p9-create-${stamp}` });
  expect(created.ok).toBe(true);
  const replay = await recordExternalOrder(sales, { sourceSystem: "erp", externalOrderId: `P9-1-${stamp}`, department: "Flowers", idempotencyKey: `p9-create-${stamp}` });
  expect(replay.ok && replay.replayed).toBe(true);
  const confirmed = await recordExternalOrder(owner, { sourceSystem: "erp", externalOrderId: `P9-1-${stamp}`, orderStatus: "confirmed", authoritative: true, expectedVersion: 1 });
  expect(confirmed.ok).toBe(true);
  const again = await recordExternalOrder(owner, { sourceSystem: "erp", externalOrderId: `P9-1-${stamp}`, orderStatus: "confirmed", authoritative: true, idempotencyKey: `p9-confirm-${stamp}` });
  const duplicateEvent = await recordExternalOrder(owner, { sourceSystem: "erp", externalOrderId: `P9-1-${stamp}`, orderStatus: "confirmed", authoritative: true, idempotencyKey: `p9-confirm-${stamp}` });
  expect(duplicateEvent.ok && duplicateEvent.replayed).toBe(true);
  const visible = await listExternalOrders(sales);
  expect(visible?.some((row) => row.externalOrderId === `P9-1-${stamp}` && row.orderStatus === "confirmed" && row.authoritative)).toBe(true);
  void again;
  const hidden = await withTenant(owner, async () => currentDb().select().from(integrationOutbox).where(eq(integrationOutbox.entityType, "external_order")));
  expect(hidden.some((row) => JSON.stringify(row.payload).includes("calculated_gp"))).toBe(false);
});

it("does not merge an ambiguous customer name and does not link a name without confirmation", async () => {
  await withTenant(owner, async () => {
    await currentDb().insert(customers).values([{ displayName: "Shared Name" }, { displayName: "Shared Name" }]);
    await currentDb().insert(customers).values({ displayName: "Only Name" });
    const [exact] = await currentDb().insert(customers).values({ displayName: "Exact Ref" }).returning();
    await currentDb().insert(customerExternalRefs).values({ customerId: exact.id, sourceLabel: "erp", externalId: `CUST-${stamp}`, entityType: "customer" });
  });
  const ambiguous = await matchCustomerReference(owner, { displayName: "Shared Name" });
  expect(ambiguous.ok && ambiguous.state).toBe("ambiguous");
  const named = await recordExternalOrder(owner, { sourceSystem: "erp", externalOrderId: `P9-NAME-${stamp}`, customerName: "Only Name" });
  expect(named.ok).toBe(false);
  const exact = await recordExternalOrder(owner, { sourceSystem: "erp", externalOrderId: `P9-EXACT-${stamp}`, externalCustomerSource: "erp", externalCustomerId: `CUST-${stamp}` });
  expect(exact.ok).toBe(true);
  const stored = await listExternalOrders(owner);
  expect(stored?.find((row) => row.externalOrderId === `P9-EXACT-${stamp}`)?.customerId).toBeTruthy();
});

it("keeps another organization's order reference invisible", async () => {
  const admin = postgres(databaseUrl.replace(/\/\/[^@]+@/, "//plu_app:plu-app-dev-password@"), { max: 1 });
  await admin.begin(async (tx) => {
    await tx`select set_config('app.current_org', ${labOrg}, true)`;
    await tx`insert into external_order_refs (source_system, external_order_id, department) values ('erp', 'LAB-ONLY', 'Events')`;
  });
  await admin.end({ timeout: 5 });
  const rows = await listExternalOrders(owner);
  expect(rows?.some((row) => row.externalOrderId === "LAB-ONLY")).toBe(false);
});

it("preserves an approved target when a later version is saved", async () => {
  const denied = await saveTarget(sales, { scope: "department", department: "Flowers", periodLabel: "2026-11", targetType: "follow_ups", targetValue: "12" });
  expect(denied.ok).toBe(false);
  const first = await saveTarget(owner, { scope: "department", department: "Flowers", periodLabel: "2026-11", targetType: "follow_ups", targetValue: "12" });
  expect(first.ok).toBe(true);
  if (first.ok) {
    const { approveTarget } = await import("@/server/sales/operations");
    expect((await approveTarget(owner, { id: first.id, expectedVersion: 1 })).ok).toBe(true);
  }
  const second = await saveTarget(owner, { scope: "department", department: "Flowers", periodLabel: "2026-11", targetType: "follow_ups", targetValue: "15" });
  expect(second.ok).toBe(true);
  const rows = await withTenant(owner, async () => currentDb().select().from(salesTargets));
  const approved = rows.find((row) => row.version === 1);
  expect(approved?.status).toBe("approved");
  expect(approved?.targetValue).toMatch(/^12(\.0+)?$/);
  expect(rows.find((row) => row.version === 2)?.targetValue).toMatch(/^15(\.0+)?$/);
});

it("does not move a lead when an order reference or handover is recorded", async () => {
  const setup = await withTenant(owner, async () => {
    const [department] = await currentDb().insert(departments).values({ organizationId: devOrg, key: `flowers-${stamp}`, name: `Flowers ${stamp}` }).returning();
    const departmentId = department.id;
    const [employee] = await currentDb().insert(employees).values({ organizationId: devOrg, userId: sales.userId, departmentId, displayName: "Sales" }).returning();
    const [customer] = await currentDb().insert(customers).values({ displayName: "Lead Customer" }).returning();
    const [pipeline] = await currentDb().insert(pipelines).values({ key: `flowers-${stamp}`, name: "Flowers", departmentId }).returning();
    const [stage] = await currentDb().insert(pipelineStages).values({ pipelineId: pipeline.id, key: "open", name: "Open", kind: "open" }).returning();
    const [lead] = await currentDb().insert(leads).values({
      businessNumber: `LD-P9-${stamp}`, customerId: customer.id, departmentId, assignedEmployeeId: employee.id, pipelineId: pipeline.id, stageId: stage.id, title: "Sample lead",
    }).returning();
    return lead;
  });
  const order = await recordExternalOrder(sales, { sourceSystem: "erp", externalOrderId: `P9-LEAD-${stamp}`, leadId: setup.id, department: "Flowers", invoiceReference: "INV-REF" });
  expect(order.ok).toBe(true);
  const handover = await recordHandover(sales, { department: "Flowers", leadId: setup.id, status: "complete", note: "Evidence attached", idempotencyKey: `p9-hand-${stamp}` });
  expect(handover.ok).toBe(true);
  const [lead] = await withTenant(owner, async () => currentDb().select().from(leads).where(eq(leads.id, setup.id)));
  expect(lead.status).toBe("open");
  const review = await reviewEvidence(sales, { id: "00000000-0000-0000-0000-000000000000", expectedVersion: 1, outcome: "checked" });
  expect(review.ok).toBe(false);
  const evidence = await recordEvidence(owner, { department: "Flowers", leadId: setup.id, evidenceType: "handover", notes: "Checked", idempotencyKey: `p9-ev-${stamp}` });
  expect(evidence.ok).toBe(true);
  if (evidence.ok) {
    const reviewed = await reviewEvidence(owner, { id: evidence.id, expectedVersion: 1, outcome: "accepted" });
    expect(reviewed.ok).toBe(true);
    const stale = await reviewEvidence(owner, { id: evidence.id, expectedVersion: 1, outcome: "accepted again" });
    expect(stale.ok).toBe(false);
  }
});

it("counts operational activity without publishing a target achievement", async () => {
  const report = await analyticsReport(owner, "this_year");
  const ids = report?.cards.map((card) => card.id) ?? [];
  expect(ids).toContain("orders.references");
  expect(ids).toContain("leads.transitions");
  expect(ids).toContain("sales.evidence");
  expect(ids.some((id) => id.includes("achievement") || id.includes("kpi"))).toBe(false);
  expect(eventVisible(finance.grants, "external_order")).toBe(true);
  expect(eventVisible(finance.grants, "finance_exception")).toBe(true);
  expect(eventVisible(sales.grants, "finance_exception")).toBe(false);
});

it("still completes a fenced finance job after the sales migration", async () => {
  const queued = await enqueueJob(owner, "finance.reconcile", "phase09-reconcile");
  expect(queued.ok).toBe(true);
  let claimed = await claimNextJob(devOrg);
  for (let attempt = 0; claimed && claimed.payload && claimed.job_type !== "finance.reconcile" && attempt < 5; attempt += 1) {
    await executeClaimedJob(claimed);
    claimed = await claimNextJob(devOrg);
  }
  expect(claimed?.job_type).toBe("finance.reconcile");
  if (claimed) await executeClaimedJob(claimed);
  const [done] = await withTenant(owner, async () => currentDb().select().from(jobs).where(eq(jobs.idempotencyKey, "phase09-reconcile")));
  expect(done?.status).toBe("completed");
});

it("rejects a malformed customer or lead id instead of failing in the database", async () => {
  const badCustomer = await recordExternalOrder(sales, { sourceSystem: "erp", externalOrderId: `P9-BAD-C-${stamp}`, customerId: "not-a-uuid" });
  expect(badCustomer).toMatchObject({ ok: false });
  expect((badCustomer as { error: string }).error).toMatch(/customer/i);
  const badLead = await recordExternalOrder(sales, { sourceSystem: "erp", externalOrderId: `P9-BAD-L-${stamp}`, leadId: "LD-123" });
  expect(badLead).toMatchObject({ ok: false });
  expect((badLead as { error: string }).error).toMatch(/lead/i);
});
