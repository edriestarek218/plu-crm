import { technicalSession } from "@/test/technical-session";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, expect, it } from "vitest";
import { hasGrant, type Session } from "@/server/access";
import { createField } from "@/server/columns";
import { saveContact, saveContactCustom, saveCustomerCustom } from "@/server/crm/customers";
import { createLead, crmDashboard, getLead, listLeads, moveLeadStage, pipelineBoard, saveLeadCustom } from "@/server/crm/leads";
import { createTask, listFollowUps, listTasks, recordFollowUp, taskCounts } from "@/server/crm/work";
import { db, sql as appSql } from "@/server/db";
import { customers, datasets, departments, employees, followUps, leads, organizationMemberships, permissionGrants, pipelineStages, pipelines, roles, userRoles, users } from "@/server/db/schema";
import { workbookBuffer } from "@/server/exchange/service";
import { TENANT_GRANTS } from "@/server/permissions";
import { currentDb, withTenant } from "@/server/tenant";

const databaseUrl = process.env.DATABASE_URL ?? "";
let devOrg = "";
let owner: Session;
let sales: Session;
let finance: Session;
let lab: Session;
let salesEmployee = "";

function person(userId: string, email: string, role: "owner" | "finance" | "sales", organizationId: string): Session {
  return {
    userId, email, name: role, roles: [role], organizationId, organizationName: "PLU", synthetic: true,
    grants: TENANT_GRANTS[role].map(([resource, action]) => `${resource}:${action}`),
  };
}

beforeAll(async () => {
  if (!databaseUrl.endsWith("/plu_test")) throw new Error(`Refusing to run phase 04 tests against ${databaseUrl}`);
  const admin = postgres(databaseUrl, { max: 1 });
  await migrate(drizzle(admin), { migrationsFolder: "drizzle" });
  const orgs = await admin<{ key: string; id: string }[]>`select key, id from organizations where key in ('plu-dev', 'isolation-lab')`;
  devOrg = orgs.find((org) => org.key === "plu-dev")?.id ?? "";
  const labOrg = orgs.find((org) => org.key === "isolation-lab")?.id ?? "";
  await admin`TRUNCATE TABLE
    follow_ups, tasks, document_references, lead_stage_events, leads, saved_views,
    customer_activities, customer_external_refs, contacts, customers,
    employees, organization_memberships, permission_grants, user_roles, users, roles
    RESTART IDENTITY CASCADE`;
  await admin.end({ timeout: 5 });
  await appSql`select set_config('app.current_org', ${devOrg}, false)`;
  const passwordHash = await bcrypt.hash("test-password", 4);
  const insertedRoles = await db.insert(roles).values([{ code: "owner" }, { code: "finance" }, { code: "sales" }]).returning();
  const roleId = Object.fromEntries(insertedRoles.map((role) => [role.code, role.id]));
  const inserted = await db.insert(users).values([
    { email: "owner@phase04.plu", name: "Owner", passwordHash },
    { email: "finance@phase04.plu", name: "Finance", passwordHash },
    { email: "sales@phase04.plu", name: "Sales", passwordHash },
  ]).returning();
  const byEmail = Object.fromEntries(inserted.map((user) => [user.email, user]));
  await db.insert(userRoles).values([
    { userId: byEmail["owner@phase04.plu"].id, roleId: roleId.owner },
    { userId: byEmail["finance@phase04.plu"].id, roleId: roleId.finance },
    { userId: byEmail["sales@phase04.plu"].id, roleId: roleId.sales },
  ]);
  await db.insert(organizationMemberships).values([
    { organizationId: devOrg, userId: byEmail["owner@phase04.plu"].id },
    { organizationId: devOrg, userId: byEmail["finance@phase04.plu"].id },
    { organizationId: devOrg, userId: byEmail["sales@phase04.plu"].id },
  ]);
  await db.insert(permissionGrants).values((["owner", "finance", "sales"] as const).flatMap((code) => TENANT_GRANTS[code].map(([resource, action]) => ({ organizationId: devOrg, roleId: roleId[code], resource, action }))));
  await appSql`select set_config('app.current_org', ${labOrg}, false)`;
  await db.insert(organizationMemberships).values({ organizationId: labOrg, userId: byEmail["owner@phase04.plu"].id });
  await db.insert(permissionGrants).values(TENANT_GRANTS.owner.map(([resource, action]) => ({ organizationId: labOrg, roleId: roleId.owner, resource, action })));
  await appSql`select set_config('app.current_org', ${devOrg}, false)`;
  const [flowers] = await db.select().from(departments).where(eq(departments.key, "flowers")).limit(1);
  const [employee] = await db.insert(employees).values({ organizationId: devOrg, userId: byEmail["sales@phase04.plu"].id, displayName: "Sales", departmentId: flowers?.id }).returning();
  salesEmployee = employee.id;
  owner = person(byEmail["owner@phase04.plu"].id, "owner@phase04.plu", "owner", devOrg);
  finance = person(byEmail["finance@phase04.plu"].id, "finance@phase04.plu", "finance", devOrg);
  sales = person(byEmail["sales@phase04.plu"].id, "sales@phase04.plu", "sales", devOrg);
  lab = person(byEmail["owner@phase04.plu"].id, "owner@phase04.plu", "owner", labOrg);
}, 60_000);

afterAll(async () => {
  await appSql.end({ timeout: 5 });
});

it("creates a customer once, a lead, a stage change, a task, and two follow-ups", async () => {
  const first = await createLead(owner, { title: "Wedding roses", newCustomerName: "هدى", newCustomerEmail: "huda@example.com", newCustomerPhone: "+966 55 100 2000", assignedEmployeeId: salesEmployee, source: "Walk-in" });
  const unconfirmed = await createLead(owner, { title: "Repeat order", newCustomerName: "Someone else", newCustomerEmail: "huda@example.com" });
  expect(unconfirmed.ok).toBe(false);
  const second = await createLead(owner, { title: "Repeat order", newCustomerName: "Someone else", newCustomerEmail: "huda@example.com", confirmCustomerId: first.ok ? (await getLead(owner, first.id))?.lead.customerId : "" });
  expect(first.ok && second.ok).toBe(true);
  if (!first.ok || !second.ok) return;
  expect(first.businessNumber).toMatch(/^LD-/);
  const stored = await withTenant(owner, () => currentDb().select().from(customers).where(eq(customers.emailNormalized, "huda@example.com")));
  expect(stored).toHaveLength(1);
  const detail = await getLead(owner, first.id);
  expect(detail?.lead.title).toBe("Wedding roses");
  expect(detail?.customerName).toBe("هدى");
  const lost = detail?.stages.find((stage) => stage.kind === "lost");
  expect((await moveLeadStage(owner, first.id, lost?.id ?? "", "", detail?.lead.recordVersion)).ok).toBe(false);
  expect((await moveLeadStage(owner, first.id, lost?.id ?? "", "Budget", detail?.lead.recordVersion)).ok).toBe(true);
  expect((await getLead(owner, first.id))?.history.length).toBe(2);
  const working = detail?.stages.find((stage) => stage.key === "working");
  const moved = await getLead(owner, first.id);
  expect((await moveLeadStage(sales, first.id, working?.id ?? "", "", moved?.lead.recordVersion)).ok).toBe(true);
  const task = await listTasks(owner, { view: "open" });
  const createdTask = await createTask(owner, { title: "Send proposal", leadId: first.id, dueOn: "2000-01-01", assignedEmployeeId: salesEmployee });
  expect(createdTask.ok).toBe(true);
  expect((await listTasks(owner, { view: "overdue" }))?.rows.some((row) => row.task.title === "Send proposal")).toBe(true);
  expect(task).toBeTruthy();
  expect((await recordFollowUp(owner, { leadId: first.id, scheduledOn: "2026-12-02", method: "Phone", body: "First call", outcome: "No answer" })).ok).toBe(true);
  expect((await recordFollowUp(owner, { leadId: first.id, scheduledOn: "2026-12-03", method: "Phone", body: "Second call", outcome: "Interested", nextOn: "2026-12-10" })).ok).toBe(true);
  const history = await withTenant(owner, () => currentDb().select().from(followUps).where(eq(followUps.leadId, first.id)));
  expect(history).toHaveLength(2);
  expect(history.map((row) => row.body).sort()).toEqual(["First call", "Second call"]);
  const visible = await listLeads(sales, {});
  expect(visible?.rows.some((row) => row.lead.id === first.id)).toBe(true);
  expect(await getLead(lab, first.id)).toBeNull();
  expect((await createLead(finance, { title: "No", customerId: stored[0].id })).ok).toBe(false);
  expect(hasGrant(sales, "crm.leads", "export")).toBe(false);
  expect(hasGrant(owner, "crm.leads", "export")).toBe(true);
  const sheet = await workbookBuffer(["Title"], [{ dataType: "text" }], [["=1+1"]], "Leads");
  expect(sheet.subarray(0, 2).toString()).toBe("PK");
  const counts = await taskCounts(owner);
  expect(counts?.overdue).toBeGreaterThan(0);
  expect((await listFollowUps(owner, { view: "history" }))?.total).toBeGreaterThan(0);
  const contact = await saveContact(owner, { customerId: stored[0].id, name: "Huda desk", isPrimary: true });
  expect(contact.ok).toBe(true);
  await withTenant(owner, async () => {
    const [existing] = await currentDb().select().from(datasets).where(eq(datasets.key, "contact")).limit(1);
    if (!existing) await currentDb().insert(datasets).values({ key: "contact", name: "Contacts" });
  });
  const field = await createField(technicalSession(owner), { datasetKey: "contact", key: `nickname${Date.now()}`, label: "Nickname", dataType: "text", sourceKind: "manual", description: "" });
  expect(field.ok ? "ok" : field.error).toBe("ok");
  if (!field.ok || !contact.ok) return;
  expect((await saveContactCustom(owner, contact.id, field.id, "Huda")).ok).toBe(true);
  expect((await saveCustomerCustom(finance, stored[0].id, field.id, "no")).ok).toBe(false);
  const started = Date.now();
  await listLeads(owner, { q: "Wedding" });
  expect(Date.now() - started).toBeLessThan(2000);
  const leadRows = await withTenant(owner, () => currentDb().select().from(leads).where(eq(leads.id, first.id)));
  expect(leadRows[0].businessNumber).toBe(first.businessNumber);
  await withTenant(owner, async () => {
    const [existing] = await currentDb().select().from(datasets).where(eq(datasets.key, "lead")).limit(1);
    if (!existing) await currentDb().insert(datasets).values({ key: "lead", name: "Leads" });
  });
  const leadField = await createField(technicalSession(owner), { datasetKey: "lead", key: `occasion${Date.now()}`, label: "Occasion", dataType: "text", sourceKind: "manual", description: "" });
  expect(leadField.ok ? "ok" : leadField.error).toBe("ok");
  if (!leadField.ok) return;
  expect((await saveLeadCustom(owner, first.id, leadField.id, "Wedding")).ok).toBe(true);
  expect((await getLead(owner, first.id))?.custom.some((item) => item.value === "Wedding")).toBe(true);
  expect((await saveLeadCustom(sales, first.id, leadField.id, "Changed")).ok).toBe(false);
  expect((await saveLeadCustom(finance, first.id, leadField.id, "No")).ok).toBe(false);
});

it("lists a hundred extra leads from the database", async () => {
  const [pipeline] = await withTenant(owner, () => currentDb().select().from(pipelines).where(eq(pipelines.key, "default")).limit(1));
  let stageId = "";
  await withTenant(owner, async () => {
    const [customer] = await currentDb().select().from(customers).limit(1);
    const [stage] = await currentDb().select().from(pipelineStages).where(eq(pipelineStages.pipelineId, pipeline.id)).limit(1);
    stageId = stage.id;
    await currentDb().insert(leads).values(Array.from({ length: 100 }, (_, index) => ({
      businessNumber: `LD-B${String(index).padStart(4, "0")}`,
      customerId: customer.id,
      pipelineId: pipeline.id,
      stageId: stage.id,
      title: `Bench ${index}`,
      createdBy: owner.userId,
    })));
  });
  const listStarted = Date.now();
  const listed = await listLeads(owner, { q: "Bench 12" });
  const listMs = Date.now() - listStarted;
  const boardStarted = Date.now();
  const board = await pipelineBoard(owner, pipeline.id, { take: { [stageId]: 200 } });
  const boardMs = Date.now() - boardStarted;
  const dashStarted = Date.now();
  const dash = await crmDashboard(owner);
  const dashMs = Date.now() - dashStarted;
  console.log(`PHASE04_BENCH list=${listMs} board=${boardMs} dashboard=${dashMs} matched=${listed?.total} boardRows=${board?.rows.length} active=${dash?.active}`);
  expect(listed?.rows.length).toBeGreaterThan(0);
  expect(board?.rows.length).toBeGreaterThan(100);
  expect(listMs).toBeLessThan(2000);
  expect(boardMs).toBeLessThan(2000);
  expect(dashMs).toBeLessThan(2000);
});
