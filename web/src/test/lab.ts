import bcrypt from "bcryptjs";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import type { Session } from "@/server/access";
import { TENANT_GRANTS } from "@/server/permissions";

type Role = keyof typeof TENANT_GRANTS;
export type Person = { session: Session; employeeId: string; userId: string };

const ACCOUNTS: Array<[string, Role, "flowers" | "events"]> = [
  ["owner", "owner", "events"],
  ["finance", "finance", "flowers"],
  ["leader", "sales_manager", "flowers"],
  ["seller", "sales", "flowers"],
  ["quiet", "sales", "flowers"],
  ["eventseller", "sales", "events"],
  ["opslead", "operations_manager", "events"],
  ["opsmember", "operations_member", "events"],
];

/** A fresh organization on plu_test with one person per common role, two departments, a pipeline and a customer. */
export async function createLab(name: string) {
  const databaseUrl = process.env.DATABASE_URL ?? "";
  // plu_test, or plu_test_<suffix> so parallel work can use separate databases.
  if (!/\/plu_test(_[a-z0-9]+)?$/.test(databaseUrl)) throw new Error(`Refusing to build a test lab against ${databaseUrl}`);
  const stamp = `${name}-${Date.now().toString(36)}`;
  const admin = postgres(databaseUrl, { max: 1, onnotice: () => {} });
  await migrate(drizzle(admin), { migrationsFolder: "drizzle" });
  const [org] = await admin<{ id: string }[]>`insert into organizations (key, name) values (${stamp}, ${name}) returning id`;
  await admin`select set_config('app.current_org', ${org.id}, false)`;
  const [flowers] = await admin<{ id: string }[]>`insert into departments (organization_id, key, name) values (${org.id}, 'flowers', 'Flowers') returning id`;
  const [events] = await admin<{ id: string }[]>`insert into departments (organization_id, key, name) values (${org.id}, 'events', 'Events') returning id`;
  const departments = { flowers: flowers.id, events: events.id };
  for (const [, role] of ACCOUNTS) await admin`insert into roles (code, label) values (${role}, ${role}) on conflict (code) do nothing`;
  const roleId = Object.fromEntries((await admin<{ id: string; code: string }[]>`select id, code from roles`).map((row) => [row.code, row.id]));
  for (const role of new Set(ACCOUNTS.map(([, role]) => role))) {
    for (const [resource, action] of TENANT_GRANTS[role]) {
      await admin`insert into permission_grants (organization_id, role_id, resource, action) values (${org.id}, ${roleId[role]}, ${resource}, ${action}) on conflict do nothing`;
    }
  }
  const passwordHash = await bcrypt.hash("test-password", 4);
  const people: Record<string, Person & { departmentId: string }> = {};
  for (const [person, role, department] of ACCOUNTS) {
    const email = `${person}@${stamp}.plu`;
    const [user] = await admin<{ id: string }[]>`insert into users (email, name, password_hash) values (${email}, ${person}, ${passwordHash}) returning id`;
    await admin`insert into organization_memberships (organization_id, user_id) values (${org.id}, ${user.id})`;
    await admin`insert into user_roles (user_id, role_id) values (${user.id}, ${roleId[role]})`;
    const [employee] = await admin<{ id: string }[]>`insert into employees (organization_id, user_id, department_id, display_name) values (${org.id}, ${user.id}, ${departments[department]}, ${person}) returning id`;
    people[person] = {
      userId: user.id,
      employeeId: employee.id,
      departmentId: departments[department],
      session: {
        userId: user.id, email, name: person, roles: [role], organizationId: org.id, organizationName: name, synthetic: true,
        grants: TENANT_GRANTS[role].map(([resource, action]) => `${resource}:${action}`),
      },
    };
  }
  const [pipeline] = await admin<{ id: string }[]>`insert into pipelines (organization_id, key, name, department_id) values (${org.id}, 'lab', 'Lab', ${flowers.id}) returning id`;
  const stages: Record<string, string> = {};
  for (const [index, [key, kind]] of [["new", "open"], ["proposal", "open"], ["won", "won"], ["lost", "lost"]].entries()) {
    const [stage] = await admin<{ id: string }[]>`insert into pipeline_stages (organization_id, pipeline_id, key, name, kind, sort_order) values (${org.id}, ${pipeline.id}, ${key}, ${key}, ${kind}, ${index}) returning id`;
    stages[key] = stage.id;
  }

  /** A customer assigned to `owner` (a person key) in that person's department. */
  async function customer(displayName: string, owner = "seller", extra: { phone?: string; email?: string } = {}) {
    const [row] = await admin<{ id: string }[]>`insert into customers (organization_id, display_name, assigned_employee_id, department_id, phone, phone_normalized, email, email_normalized)
      values (${org.id}, ${displayName}, ${people[owner].employeeId}, ${people[owner].departmentId}, ${extra.phone ?? null}, ${extra.phone ?? null}, ${extra.email ?? null}, ${extra.email?.toLowerCase() ?? null}) returning id`;
    return row.id;
  }

  async function lead(customerId: string, owner = "seller", extra: { value?: string; stage?: string; status?: string } = {}) {
    const number = `LD-${stamp}-${Math.random().toString(36).slice(2, 8)}`;
    const [row] = await admin<{ id: string }[]>`insert into leads (organization_id, business_number, customer_id, department_id, assigned_employee_id, pipeline_id, stage_id, title, status, estimated_value)
      values (${org.id}, ${number}, ${customerId}, ${flowers.id}, ${people[owner].employeeId}, ${pipeline.id}, ${stages[extra.stage ?? "new"]}, ${number}, ${extra.status ?? "open"}, ${extra.value ?? null}) returning id`;
    return row.id;
  }

  return { org: org.id, admin, people, departments, pipeline: pipeline.id, stages, customer, lead, close: () => admin.end({ timeout: 5 }) };
}

export type Lab = Awaited<ReturnType<typeof createLab>>;
