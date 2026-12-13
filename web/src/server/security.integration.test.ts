import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, expect, it } from "vitest";
import { type Session } from "@/server/access";
import { analyticsReport } from "@/server/analytics/metrics";
import { sql as appSql } from "@/server/db";
import { aiDispatchJobs, organizationMemberships, roles, userRoles } from "@/server/db/schema";
import { TENANT_GRANTS } from "@/server/permissions";
import { currentDb, withTenant } from "@/server/tenant";

const databaseUrl = process.env.DATABASE_URL ?? "";
const stamp = Date.now().toString(36);
const domain = "security.plu";
let devOrg = "";
let labOrg = "";
let owner: Session;
let seller: Session;
let foreignJobId = "";

function person(userId: string, email: string, role: keyof typeof TENANT_GRANTS, organizationId: string): Session {
  return {
    userId, email, name: role, roles: [role], organizationId, organizationName: "PLU", synthetic: true,
    grants: TENANT_GRANTS[role].map(([resource, action]) => `${resource}:${action}`),
  };
}

beforeAll(async () => {
  if (!databaseUrl.endsWith("/plu_test")) throw new Error(`Refusing to run security tests against ${databaseUrl}`);
  const admin = postgres(databaseUrl, { max: 1 });
  await migrate(drizzle(admin), { migrationsFolder: "drizzle" });
  const orgs = await admin<{ key: string; id: string }[]>`select key, id from organizations where key in ('plu-dev', 'isolation-lab')`;
  devOrg = orgs.find((org) => org.key === "plu-dev")?.id ?? "";
  labOrg = orgs.find((org) => org.key === "isolation-lab")?.id ?? "";
  await admin`delete from leads where business_number like ${`LD-SEC-%`}`;
  await admin`delete from customers where display_name like 'Security probe%'`;
  await admin`delete from organization_memberships where user_id in (select id from users where email like ${`%@${domain}`})`;
  await admin`delete from user_roles where user_id in (select id from users where email like ${`%@${domain}`})`;
  await admin`delete from employees where user_id in (select id from users where email like ${`%@${domain}`})`;
  await admin`delete from users where email like ${`%@${domain}`}`;

  const passwordHash = await bcrypt.hash("test-password", 4);
  const [ownerUser, sellerUser, otherUser] = await admin<{ id: string; email: string }[]>`
    insert into users (email, name, password_hash) values
      (${`owner@${domain}`}, 'Owner', ${passwordHash}),
      (${`seller@${domain}`}, 'Seller', ${passwordHash}),
      (${`other@${domain}`}, 'Other', ${passwordHash})
    returning id, email`;
  const [sellerEmployee] = await admin<{ id: string }[]>`insert into employees (organization_id, display_name, user_id) values (${devOrg}, 'Security seller', ${sellerUser.id}) returning id`;
  const [otherEmployee] = await admin<{ id: string }[]>`insert into employees (organization_id, display_name, user_id) values (${devOrg}, 'Security other', ${otherUser.id}) returning id`;
  const [pipeline] = await admin<{ id: string }[]>`select id from pipelines where organization_id = ${devOrg} order by created_at limit 1`;
  const [stage] = await admin<{ id: string }[]>`select id from pipeline_stages where pipeline_id = ${pipeline.id} order by sort_order limit 1`;
  const [customer] = await admin<{ id: string }[]>`insert into customers (organization_id, display_name, assigned_employee_id) values (${devOrg}, ${`Security probe ${stamp}`}, ${sellerEmployee.id}) returning id`;
  await admin`
    insert into leads (organization_id, business_number, customer_id, pipeline_id, stage_id, title, assigned_employee_id) values
      (${devOrg}, ${`LD-SEC-${stamp}-1`}, ${customer.id}, ${pipeline.id}, ${stage.id}, 'Seller lead', ${sellerEmployee.id}),
      (${devOrg}, ${`LD-SEC-${stamp}-2`}, ${customer.id}, ${pipeline.id}, ${stage.id}, 'Other lead', ${otherEmployee.id}),
      (${devOrg}, ${`LD-SEC-${stamp}-3`}, ${customer.id}, ${pipeline.id}, ${stage.id}, 'Other lead 2', ${otherEmployee.id})`;
  const [conversation] = await admin<{ id: string }[]>`select id from conversations where organization_id = ${labOrg} limit 1`;
  const [job] = await admin<{ id: string }[]>`
    insert into ai_dispatch_jobs (organization_id, conversation_id, expected_ownership_version, status)
    values (${labOrg}, ${conversation?.id ?? labOrg}, 1, 'pending') returning id`;
  foreignJobId = job.id;
  const adminDb = drizzle(admin);
  await adminDb.insert(roles).values([{ code: "owner" }, { code: "sales" }]).onConflictDoNothing();
  const roleRows = await adminDb.select().from(roles);
  const roleId = Object.fromEntries(roleRows.map((role) => [role.code, role.id]));
  await adminDb.insert(userRoles).values([{ userId: ownerUser.id, roleId: roleId.owner }, { userId: sellerUser.id, roleId: roleId.sales }]);
  await adminDb.insert(organizationMemberships).values([ownerUser, sellerUser, otherUser].map((user) => ({ organizationId: devOrg, userId: user.id })));
  await admin.end({ timeout: 5 });
  owner = person(ownerUser.id, ownerUser.email, "owner", devOrg);
  seller = person(sellerUser.id, sellerUser.email, "sales", devOrg);
}, 60_000);

afterAll(async () => {
  await appSql.end({ timeout: 5 });
});

it("limits analytics lead counts to the viewer's record scope", async () => {
  const ownerReport = await analyticsReport(owner, "last_30_days");
  const sellerReport = await analyticsReport(seller, "last_30_days");
  const ownerLeads = ownerReport?.cards.find((card) => card.id === "leads.created")?.value ?? 0;
  const sellerLeads = sellerReport?.cards.find((card) => card.id === "leads.created")?.value ?? -1;
  expect(ownerLeads).toBeGreaterThanOrEqual(3);
  expect(sellerLeads).toBe(1);
  const sellerSeries = sellerReport?.cards.find((card) => card.id === "leads.created")?.series ?? [];
  expect(sellerSeries.reduce((total, point) => total + point.n, 0)).toBe(1);
});

it("does not show finance cards to a sales viewer", async () => {
  const sellerReport = await analyticsReport(seller, "last_30_days");
  expect(sellerReport?.cards.some((card) => card.id.startsWith("finance."))).toBe(false);
});

it("isolates ai dispatch jobs by organization through row-level security", async () => {
  const visible = await withTenant(owner, () => currentDb().select().from(aiDispatchJobs).where(eq(aiDispatchJobs.id, foreignJobId)));
  expect(visible).toHaveLength(0);
  const updated = await withTenant(owner, () => currentDb().update(aiDispatchJobs).set({ status: "dispatched" }).where(eq(aiDispatchJobs.id, foreignJobId)).returning());
  expect(updated).toHaveLength(0);
  const admin = postgres(databaseUrl, { max: 1 });
  const [state] = await admin<{ relrowsecurity: boolean; relforcerowsecurity: boolean }[]>`select relrowsecurity, relforcerowsecurity from pg_class where relname = 'ai_dispatch_jobs'`;
  const [job] = await admin<{ status: string }[]>`select status from ai_dispatch_jobs where id = ${foreignJobId}`;
  await admin.end({ timeout: 5 });
  expect(state).toEqual({ relrowsecurity: true, relforcerowsecurity: true });
  expect(job.status).toBe("pending");
});

it("keeps every organization-scoped table under row-level security", async () => {
  const admin = postgres(databaseUrl, { max: 1 });
  const rows = await admin<{ relname: string }[]>`
    select c.relname from pg_class c
    join information_schema.columns col on col.table_name = c.relname and col.column_name = 'organization_id' and col.table_schema = 'public'
    where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace and not c.relrowsecurity
      and c.relname not in ('roles')`;
  await admin.end({ timeout: 5 });
  expect(rows.map((row) => row.relname)).toEqual([]);
});
