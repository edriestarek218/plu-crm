import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { Session } from "@/server/access";
import { listCustomers } from "@/server/crm/customers";
import { customerListQuery, customerTableQuery } from "@/server/crm/list-tables";
import { db, sql as appSql } from "@/server/db";
import { organizationMemberships, roles, userRoles, users } from "@/server/db/schema";
import { TENANT_GRANTS } from "@/server/permissions";
import { globalRoles } from "@/test/roles";

const session = vi.hoisted(() => ({ current: null as Session | null }));
vi.mock("@/server/auth", () => ({ getSession: async () => session.current }));

const { GET: exportCustomers } = await import("@/app/(app)/crm/customers/export/route");

const databaseUrl = process.env.DATABASE_URL ?? "";
const PREFIX = "M1X List";
let admin: ReturnType<typeof postgres>;
let devOrg = "";
let owner: Session;
const ids: string[] = [];

async function download(query: string) {
  const response = await exportCustomers(new Request(`http://plu.local/crm/customers/export?${query}`));
  return response;
}

async function csvRows(query: string) {
  const response = await download(query);
  expect(response.status).toBe(200);
  const bytes = new Uint8Array(await response.arrayBuffer());
  expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  // csvCell quotes every cell; fixture values contain no commas or quotes.
  return new TextDecoder().decode(bytes).split("\n").map((line) => line.split(",").map((cell) => cell.replace(/^"|"$/g, "")));
}

beforeAll(async () => {
  if (!databaseUrl.endsWith("/plu_test")) throw new Error(`Refusing to run list export tests against ${databaseUrl}`);
  admin = postgres(databaseUrl, { max: 1, onnotice: () => {} });
  await migrate(drizzle(admin), { migrationsFolder: "drizzle" });
  const [org] = await admin<{ id: string }[]>`select id from organizations where key = 'plu-dev'`;
  devOrg = org.id;
  await admin`select set_config('app.current_org', ${devOrg}, false)`;
  await appSql`select set_config('app.current_org', ${devOrg}, false)`;

  let [role] = await db.select().from(roles).where(eq(roles.code, "owner")).limit(1);
  if (!role) [role] = await globalRoles(["owner"]);
  const email = "list-export-owner@m1.plu";
  let [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!user) [user] = await db.insert(users).values({ email, name: "List Owner", passwordHash: await bcrypt.hash("test-password", 4) }).returning();
  await db.insert(userRoles).values({ userId: user.id, roleId: role.id }).onConflictDoNothing();
  await db.insert(organizationMemberships).values({ organizationId: devOrg, userId: user.id }).onConflictDoNothing();
  owner = {
    userId: user.id,
    email,
    name: "List Owner",
    roles: ["owner"],
    organizationId: devOrg,
    organizationName: "PLU",
    synthetic: true,
    grants: TENANT_GRANTS.owner.map(([resource, action]) => `${resource}:${action}`),
  };

  await admin`delete from customers where display_name like ${`${PREFIX}%`}`;
  // 30 records: more than one page, so filtering and sorting must happen in SQL rather than on a loaded page.
  for (let index = 0; index < 30; index += 1) {
    const number = String(index).padStart(2, "0");
    const [row] = await admin<{ id: string }[]>`
      insert into customers (organization_id, display_name, kind, status, email)
      values (${devOrg}, ${`${PREFIX} ${number}`}, ${index % 2 ? "business" : "individual"}, ${index % 3 ? "active" : "inactive"}, ${`list${number}@m1.plu`})
      returning id`;
    ids.push(row.id);
  }
});

afterAll(async () => {
  await admin`delete from customers where display_name like ${`${PREFIX}%`}`;
  await admin?.end({ timeout: 5 });
});

beforeEach(() => {
  session.current = owner;
});

it("filters, sorts and paginates customers on the server across the whole dataset", async () => {
  const table = customerTableQuery({ q: PREFIX, "f.kind": "business", sort: "-name", page: "2", size: "10" });
  const listed = await listCustomers(owner, customerListQuery(table));
  expect(listed?.total).toBe(15);
  expect(listed?.pageCount).toBe(2);
  expect(listed?.rows.map((row) => row.displayName)).toEqual(
    ["09", "07", "05", "03", "01"].map((number) => `${PREFIX} ${number}`),
  );
  const combined = await listCustomers(owner, customerListQuery(customerTableQuery({ q: PREFIX, "f.kind": "business", "f.status": "inactive" })));
  expect(combined?.rows.map((row) => row.displayName).sort()).toEqual(["03", "09", "15", "21", "27"].map((number) => `${PREFIX} ${number}`));
});

it("exports the filtered scope with only the requested columns, in table order", async () => {
  const rows = await csvRows(`format=csv&scope=filtered&q=${encodeURIComponent(PREFIX)}&f.kind=business&sort=-name&columns=name,kind,passwordHash`);
  expect(rows[0]).toEqual(["Display name", "Kind"]);
  expect(rows).toHaveLength(16);
  expect(rows[1]).toEqual([`${PREFIX} 29`, "business"]);
  expect(rows[15]).toEqual([`${PREFIX} 01`, "business"]);
  expect(rows.slice(1).every((row) => row[1] === "business")).toBe(true);
});

it("exports only selected records, and all records with legacy columns when no options are given", async () => {
  const picked = [ids[4], ids[11], ids[20]];
  const selected = await csvRows(`format=csv&scope=selected&ids=${picked.join(",")}&columns=name,email`);
  expect(selected.slice(1).map((row) => row[0]).sort()).toEqual([`${PREFIX} 04`, `${PREFIX} 11`, `${PREFIX} 20`]);
  expect(selected[1]).toHaveLength(2);

  const legacy = await download("");
  expect(legacy.headers.get("content-disposition")).toContain('filename="customers.csv"');
  const legacyRows = (await legacy.text()).split("\n");
  expect(legacyRows[0]).toBe('"Display name","Kind","Status","Email","Phone"');
  expect(legacyRows.filter((line) => line.startsWith(`"${PREFIX}`))).toHaveLength(30);

  const xlsx = await download(`format=xlsx&scope=selected&ids=${picked.join(",")}&columns=all`);
  expect(xlsx.headers.get("content-type")).toContain("spreadsheetml");
  const bytes = new Uint8Array(await xlsx.arrayBuffer());
  expect(String.fromCharCode(bytes[0], bytes[1])).toBe("PK");
});

it("respects export grants, row scope and the selected-record limit", async () => {
  session.current = { ...owner, grants: owner.grants.filter((grant) => grant !== "crm.customers:export") };
  expect((await download("format=csv")).status).toBe(403);

  // Read and export grants without tenant scope and without an employee record: no customer rows are visible.
  session.current = { ...owner, roles: ["sales"], grants: ["crm.customers:read", "crm.customers:export"] };
  const scoped = await csvRows(`format=csv&scope=filtered&q=${encodeURIComponent(PREFIX)}`);
  expect(scoped.slice(1).filter((row) => row.join("").length)).toHaveLength(0);

  session.current = owner;
  const tooMany = Array.from({ length: 201 }, () => ids[0]).join(",");
  expect((await download(`format=csv&scope=selected&ids=${tooMany}`)).status).toBe(400);
});
