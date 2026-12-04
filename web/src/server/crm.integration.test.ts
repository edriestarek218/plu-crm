import { technicalSession } from "@/test/technical-session";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Session } from "@/server/access";
import { createField } from "@/server/columns";
import {
  archiveCustomer,
  createCustomer,
  customerMetrics,
  getCustomer,
  listCustomers,
  saveContact,
  saveCustomerCustom,
  updateCustomer,
} from "@/server/crm/customers";
import { db, sql as appSql } from "@/server/db";
import { contacts, customers, datasets, employees, fields, organizationMemberships, permissionGrants, roles, userRoles, users } from "@/server/db/schema";
import { confirmExchangeImport, exportDataset, saveExchangeProfile, stageExchangeImport } from "@/server/exchange/service";
import { TENANT_GRANTS } from "@/server/permissions";
import { currentDb, withTenant } from "@/server/tenant";

const databaseUrl = process.env.DATABASE_URL ?? "";
let devOrg = "";
let labOrg = "";
let owner: Session;
let sales: Session;
let finance: Session;
let lab: Session;
let salesEmployee = "";

function person(userId: string, email: string, role: "owner" | "finance" | "sales", organizationId: string): Session {
  return {
    userId,
    email,
    name: role,
    roles: [role],
    organizationId,
    organizationName: "PLU",
    synthetic: true,
    grants: TENANT_GRANTS[role].map(([resource, action]) => `${resource}:${action}`),
  };
}

beforeAll(async () => {
  if (!databaseUrl.endsWith("/plu_test")) throw new Error(`Refusing to run customer tests against ${databaseUrl}`);
  const admin = postgres(databaseUrl, { max: 1 });
  await migrate(drizzle(admin), { migrationsFolder: "drizzle" });
  const orgs = await admin<{ key: string; id: string }[]>`select key, id from organizations where key in ('plu-dev', 'isolation-lab')`;
  devOrg = orgs.find((org) => org.key === "plu-dev")?.id ?? "";
  labOrg = orgs.find((org) => org.key === "isolation-lab")?.id ?? "";
  await admin`TRUNCATE TABLE
    customer_activities, customer_external_refs, contacts, customers,
    exchange_job_rows, exchange_jobs, exchange_profile_fields, exchange_profile_events, exchange_profiles,
    field_values, field_permissions, field_revisions, fields, datasets,
    employees, organization_memberships, permission_grants, user_roles, users, roles
    RESTART IDENTITY CASCADE`;
  await admin.end({ timeout: 5 });
  await appSql`select set_config('app.current_org', ${devOrg}, false)`;
  const passwordHash = await bcrypt.hash("test-password", 4);
  const insertedRoles = await db.insert(roles).values([{ code: "owner" }, { code: "finance" }, { code: "sales" }]).returning();
  const roleId = Object.fromEntries(insertedRoles.map((role) => [role.code, role.id]));
  const inserted = await db.insert(users).values([
    { email: "owner@crm.plu", name: "Owner", passwordHash },
    { email: "finance@crm.plu", name: "Finance", passwordHash },
    { email: "sales@crm.plu", name: "Sales", passwordHash },
  ]).returning();
  const byEmail = Object.fromEntries(inserted.map((user) => [user.email, user]));
  await db.insert(userRoles).values([
    { userId: byEmail["owner@crm.plu"].id, roleId: roleId.owner },
    { userId: byEmail["finance@crm.plu"].id, roleId: roleId.finance },
    { userId: byEmail["sales@crm.plu"].id, roleId: roleId.sales },
  ]);
  await db.insert(organizationMemberships).values([
    { organizationId: devOrg, userId: byEmail["owner@crm.plu"].id },
    { organizationId: devOrg, userId: byEmail["finance@crm.plu"].id },
    { organizationId: devOrg, userId: byEmail["sales@crm.plu"].id },
  ]);
  await db.insert(permissionGrants).values((["owner", "finance", "sales"] as const).flatMap((code) => TENANT_GRANTS[code].map(([resource, action]) => ({ organizationId: devOrg, roleId: roleId[code], resource, action }))));
  await appSql`select set_config('app.current_org', ${labOrg}, false)`;
  await db.insert(organizationMemberships).values({ organizationId: labOrg, userId: byEmail["owner@crm.plu"].id });
  await db.insert(permissionGrants).values(TENANT_GRANTS.owner.map(([resource, action]) => ({ organizationId: labOrg, roleId: roleId.owner, resource, action })));
  await appSql`select set_config('app.current_org', ${devOrg}, false)`;
  const [employee] = await db.insert(employees).values({ organizationId: devOrg, userId: byEmail["sales@crm.plu"].id, displayName: "Sales" }).returning();
  salesEmployee = employee.id;
  owner = person(byEmail["owner@crm.plu"].id, "owner@crm.plu", "owner", devOrg);
  finance = person(byEmail["finance@crm.plu"].id, "finance@crm.plu", "finance", devOrg);
  sales = person(byEmail["sales@crm.plu"].id, "sales@crm.plu", "sales", devOrg);
  lab = person(byEmail["owner@crm.plu"].id, "owner@crm.plu", "owner", labOrg);
  const [customerDataset] = await db.insert(datasets).values({ key: "customer", name: "Customers" }).returning();
  const [contactDataset] = await db.insert(datasets).values({ key: "contact", name: "Contacts" }).returning();
  await db.insert(fields).values([
    ["customer", customerDataset.id, "display_name", "text", "context", "Display name", true],
    ["customer", customerDataset.id, "kind", "text", "context", "Kind", true],
    ["customer", customerDataset.id, "email", "text", "manual", "Email", false],
    ["customer", customerDataset.id, "phone", "text", "manual", "Phone", false],
    ["contact", contactDataset.id, "customer_id", "text", "context", "Customer", true],
    ["contact", contactDataset.id, "name", "text", "context", "Name", true],
    ["contact", contactDataset.id, "email", "text", "manual", "Email", false],
  ].map(([datasetKey, datasetId, key, dataType, sourceKind, label, required], index) => ({
    datasetId: String(datasetId),
    key: String(key),
    dataType: String(dataType),
    sourceKind: String(sourceKind),
    label: String(label),
    required: Boolean(required),
    protected: Boolean(required),
    sortOrder: (index + 1) * 10,
  })));
}, 60_000);

afterAll(async () => {
  await appSql.end({ timeout: 5 });
});

it("creates an individual and a business without merging them", async () => {
  const arabic = await createCustomer(owner, { displayName: "ليلى أحمد", phone: "+966 55 123 4567", preferredLanguage: "ar" });
  const business = await createCustomer(owner, { displayName: "North Studio", kind: "business", email: "studio@example.com" });
  expect(arabic.ok && business.ok).toBe(true);
  if (!arabic.ok || !business.ok) return;
  const detail = await getCustomer(owner, arabic.id);
  expect(detail?.customer.displayName).toBe("ليلى أحمد");
  expect(detail?.customer.phone).toBe("+966 55 123 4567");
  expect(detail?.customer.phoneNormalized).toBe("+966551234567");
  const listed = await listCustomers(owner, {});
  expect(listed?.total).toBe(2);
  expect(await customerMetrics(finance)).toBeNull();
  expect((await listCustomers(lab, {}))?.total).toBe(0);
  expect(await getCustomer(lab, arabic.id)).toBeNull();
});

it("keeps several contacts on one customer and one primary", async () => {
  const listed = await listCustomers(owner, { q: "North Studio" });
  const customerId = listed?.rows[0]?.id ?? "";
  const first = await saveContact(owner, { customerId, name: "Nora", email: "nora@example.com", isPrimary: true });
  const second = await saveContact(owner, { customerId, name: "Hana", phone: "+44 20 7946 0958", isPrimary: true });
  expect(first.ok && second.ok).toBe(true);
  const detail = await getCustomer(owner, customerId);
  expect(detail?.contacts.filter((contact) => !contact.archivedAt)).toHaveLength(2);
  expect(detail?.contacts.find((contact) => contact.name === "Hana")?.isPrimary).toBe(true);
  expect(detail?.contacts.find((contact) => contact.name === "Nora")?.isPrimary).toBe(false);
  expect(detail?.activity.some((event) => event.eventType === "contact.created")).toBe(true);
});

it("limits sales to an assigned customer and archives without deleting", async () => {
  const created = await createCustomer(owner, { displayName: "Assigned buyer", assignedEmployeeId: salesEmployee });
  const hidden = await createCustomer(owner, { displayName: "Owner only" });
  expect(created.ok && hidden.ok).toBe(true);
  if (!created.ok || !hidden.ok) return;
  const visible = await listCustomers(sales, {});
  expect(visible?.rows.map((row) => row.displayName)).toContain("Assigned buyer");
  expect(visible?.rows.map((row) => row.displayName)).not.toContain("Owner only");
  expect(await getCustomer(sales, hidden.id)).toBeNull();
  expect((await updateCustomer(sales, hidden.id, { displayName: "Changed" })).ok).toBe(false);
  expect((await archiveCustomer(owner, created.id)).ok).toBe(true);
  expect((await listCustomers(owner, {}))?.rows.some((row) => row.id === created.id)).toBe(false);
  expect((await listCustomers(owner, { archived: "yes" }))?.rows.some((row) => row.id === created.id)).toBe(true);
});

it("imports customers and contacts without merging on a repeated email", async () => {
  const saved = await saveExchangeProfile(owner, {
    name: "Customer sheet",
    sourceLabel: "Customer sheet",
    fileFormat: "csv",
    datasetKey: "customer",
    headerRow: 1,
    worksheet: "",
    identityFields: ["external_source", "external_id"],
    defaults: {},
    importMode: "upsert",
    mappings: [
      { sourceHeader: "Name", fieldKey: "display_name", required: true },
      { sourceHeader: "Email", fieldKey: "email", required: false },
      { sourceHeader: "Source", fieldKey: "external_source", required: true },
      { sourceHeader: "External", fieldKey: "external_id", required: true },
    ],
  });
  expect(saved.ok).toBe(true);
  if (!saved.ok) return;
  const first = await stageExchangeImport(owner, saved.id, "customers.csv", Buffer.from("Name,Email,Source,External\nAtlas,atlas@example.com,Showroom,A-1\n"));
  expect(first.ok).toBe(true);
  if (!first.ok) return;
  expect((await confirmExchangeImport(owner, first.jobId)).ok).toBe(true);
  const again = await stageExchangeImport(owner, saved.id, "customers.csv", Buffer.from("Name,Email,Source,External\nAtlas renamed,atlas@example.com,Showroom,A-1\n"));
  expect(again.ok).toBe(true);
  if (!again.ok) return;
  expect(again.summary.update).toBe(1);
  expect((await confirmExchangeImport(owner, again.jobId)).ok).toBe(true);
  const rows = await withTenant(owner, () => currentDb().select().from(customers).where(eq(customers.emailNormalized, "atlas@example.com")));
  expect(rows).toHaveLength(1);
  expect(rows[0].displayName).toBe("Atlas renamed");
  const duplicate = await stageExchangeImport(owner, saved.id, "duplicate.csv", Buffer.from("Name,Email,Source,External\nOther,atlas@example.com,Showroom,A-2\n"));
  expect(duplicate.ok).toBe(true);
  if (!duplicate.ok) return;
  expect(duplicate.summary.review).toBe(1);
  expect((await confirmExchangeImport(owner, duplicate.jobId)).ok).toBe(false);
  const denied = await stageExchangeImport(finance, saved.id, "customers.csv", Buffer.from("Name,Email,Source,External\nNope,nope@example.com,Showroom,A-3\n"));
  expect(denied.ok).toBe(false);
});

it("stores a custom customer field and keeps invoice export authorization", async () => {
  const listed = await listCustomers(owner, { q: "ليلى" });
  const customerId = listed?.rows[0]?.id ?? "";
  const created = await createField(technicalSession(owner), { datasetKey: "customer", key: "nickname", label: "Nickname", dataType: "text", sourceKind: "manual", description: "" });
  expect(created.ok).toBe(true);
  if (!created.ok) return;
  expect((await saveCustomerCustom(owner, customerId, created.id, "Laila")).ok).toBe(true);
  const detail = await getCustomer(owner, customerId);
  expect(detail?.custom.find((item) => item.field.key === "nickname")?.value).toBe("Laila");
  expect((await saveCustomerCustom(finance, customerId, created.id, "no")).ok).toBe(false);
  const exported = await exportDataset(sales, { format: "csv" });
  expect(exported.ok).toBe(false);
});

it("does not import a contact for an unknown customer", async () => {
  const saved = await saveExchangeProfile(owner, {
    name: "Contact sheet",
    sourceLabel: "Contact sheet",
    fileFormat: "csv",
    datasetKey: "contact",
    headerRow: 1,
    worksheet: "",
    identityFields: ["customer_id", "email"],
    defaults: {},
    importMode: "upsert",
    mappings: [
      { sourceHeader: "Customer", fieldKey: "customer_id", required: true },
      { sourceHeader: "Name", fieldKey: "name", required: true },
      { sourceHeader: "Email", fieldKey: "email", required: true },
    ],
  });
  expect(saved.ok).toBe(true);
  if (!saved.ok) return;
  const staged = await stageExchangeImport(owner, saved.id, "contacts.csv", Buffer.from("Customer,Name,Email\n00000000-0000-0000-0000-000000000000,Missing,missing@example.com\n"));
  expect(staged.ok).toBe(true);
  if (!staged.ok) return;
  expect(staged.summary.review).toBe(1);
  expect((await confirmExchangeImport(owner, staged.jobId)).ok).toBe(false);
  const count = await withTenant(owner, () => currentDb().select().from(contacts));
  expect(count.filter((contact) => contact.email === "missing@example.com")).toHaveLength(0);
});
