import bcrypt from "bcryptjs";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Session } from "@/server/access";
import {
  addMemberRole, assignPlacement, assignRole, cloneRole, createCustomRole, createMember, effectivePermissions,
  removeMemberRole, resetMemberAccess, roleCatalog, setMemberActive, updateMemberProfile, updateRoleGrants,
} from "@/server/admin/directory";
import { sql as appSql } from "@/server/db";
import { TENANT_GRANTS } from "@/server/permissions";

const databaseUrl = process.env.DATABASE_URL ?? "";
const stamp = Date.now().toString(36);
const domain = `access-${stamp}.plu`;
let org = "";
let owner: Session;

function sessionFor(userId: string, email: string, roles: string[], grants: string[]): Session {
  return { userId, email, name: email, roles, organizationId: org, organizationName: "Access lab", synthetic: true, grants };
}

const ownerGrants = TENANT_GRANTS.owner.map(([resource, action]) => `${resource}:${action}`);

beforeAll(async () => {
  if (!databaseUrl.endsWith("/plu_test")) throw new Error(`Refusing to run access tests against ${databaseUrl}`);
  const admin = postgres(databaseUrl, { max: 1 });
  await migrate(drizzle(admin), { migrationsFolder: "drizzle" });
  const [created] = await admin<{ id: string }[]>`insert into organizations (key, name) values (${`access-lab-${stamp}`}, 'Access lab') returning id`;
  org = created.id;
  await admin`insert into roles (code, label) values ('owner', 'Owner'), ('sales', 'Sales'), ('employee', 'Employee') on conflict (code) do nothing`;
  const [ownerRole] = await admin<{ id: string }[]>`select id from roles where code = 'owner'`;
  const [salesRole] = await admin<{ id: string }[]>`select id from roles where code = 'sales'`;
  const [employeeRole] = await admin<{ id: string }[]>`select id from roles where code = 'employee'`;
  for (const [role, code] of [[ownerRole.id, "owner"], [salesRole.id, "sales"], [employeeRole.id, "employee"]] as const) {
    for (const [resource, action] of TENANT_GRANTS[code]) {
      await admin`insert into permission_grants (organization_id, role_id, resource, action) values (${org}, ${role}, ${resource}, ${action})`;
    }
  }
  const passwordHash = await bcrypt.hash("test-password", 4);
  const [ownerUser] = await admin<{ id: string; email: string }[]>`insert into users (email, name, password_hash) values (${`owner@${domain}`}, 'Lab owner', ${passwordHash}) returning id, email`;
  await admin`insert into organization_memberships (organization_id, user_id) values (${org}, ${ownerUser.id})`;
  await admin`insert into user_roles (user_id, role_id) values (${ownerUser.id}, ${ownerRole.id})`;
  await admin`insert into employees (organization_id, user_id, display_name) values (${org}, ${ownerUser.id}, 'Lab owner')`;
  await admin.end({ timeout: 5 });
  owner = sessionFor(ownerUser.id, ownerUser.email, ["owner"], ownerGrants);
}, 60_000);

afterAll(async () => {
  await appSql.end({ timeout: 5 });
});

describe("owner administration", () => {
  let sellerId = "";
  let delegateId = "";
  let delegate: Session;

  it("creates an employee account linked to a stable employee record and audits it", async () => {
    const created = await createMember(owner, { name: "Lab seller", email: `seller@${domain}`, password: "", roleCode: "sales" });
    expect(created).toMatchObject({ ok: true });
    if (!created.ok) return;
    sellerId = created.id;
    expect(created.employeeId).toMatch(/^[0-9a-f-]{36}$/);
    expect(created.temporaryPassword.length).toBeGreaterThanOrEqual(8);
    const access = await effectivePermissions(owner, sellerId);
    expect(access?.roles.map((role) => role.code)).toEqual(["sales"]);
    expect(access?.grants).toContain("crm.leads:write");
    expect(access?.grants).not.toContain("owner.payroll:read");
    const admin = postgres(databaseUrl, { max: 1 });
    const audits = await admin<{ action: string; actor_id: string }[]>`select action, actor_id from audit_events where entity_id = ${sellerId} order by created_at`;
    await admin.end({ timeout: 5 });
    expect(audits[0]).toEqual({ action: "user.created", actor_id: owner.userId });
  });

  it("holds several roles and keeps at least one", async () => {
    expect((await addMemberRole(owner, sellerId, "employee")).ok).toBe(true);
    expect((await effectivePermissions(owner, sellerId))?.roles.map((role) => role.code).sort()).toEqual(["employee", "sales"]);
    expect((await removeMemberRole(owner, sellerId, "employee")).ok).toBe(true);
    const lastRole = await removeMemberRole(owner, sellerId, "sales");
    expect(lastRole.ok).toBe(false);
  });

  it("edits a profile without changing the employee identity", async () => {
    const before = await effectivePermissions(owner, sellerId);
    expect((await updateMemberProfile(owner, sellerId, { name: "Lab seller renamed", email: `seller2@${domain}` })).ok).toBe(true);
    expect(await effectivePermissions(owner, sellerId)).toEqual(before);
    expect((await updateMemberProfile(owner, sellerId, { name: "x", email: `owner@${domain}` })).ok).toBe(false);
  });

  it("refuses the technical role and unknown roles", async () => {
    expect((await addMemberRole(owner, sellerId, "scortech_technical")).ok).toBe(false);
    expect((await addMemberRole(owner, sellerId, "platform_administrator")).ok).toBe(false);
    expect((await createCustomRole(owner, { label: "Studio", grants: ["studio:write"] })).ok).toBe(false);
  });

  it("prevents a delegated administrator from escalating or taking over the owner", async () => {
    const role = await createCustomRole(owner, { label: "People admin", grants: ["organization.users:read", "organization.users:write", "crm.leads:read"] });
    expect(role.ok).toBe(true);
    if (!role.ok) return;
    const created = await createMember(owner, { name: "Lab delegate", email: `delegate@${domain}`, password: "", roleCode: role.code });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    delegateId = created.id;
    delegate = sessionFor(delegateId, `delegate@${domain}`, [role.code], ["organization.users:read", "organization.users:write", "crm.leads:read"]);
    expect((await assignRole(delegate, delegateId, "owner")).error).toMatch(/only permissions/);
    expect((await addMemberRole(delegate, delegateId, "owner")).ok).toBe(false);
    expect((await createMember(delegate, { name: "Sneaky", email: `sneaky@${domain}`, password: "", roleCode: "owner" })).ok).toBe(false);
    expect((await resetMemberAccess(delegate, owner.userId)).ok).toBe(false);
    expect((await setMemberActive(delegate, owner.userId, false)).ok).toBe(false);
    expect((await updateMemberProfile(delegate, owner.userId, { name: "Owner", email: `taken@${domain}` })).ok).toBe(false);
    expect((await createCustomRole(delegate, { label: "Payroll", grants: ["owner.payroll:read"] })).ok).toBe(false);
  });

  it("keeps the last active owner", async () => {
    expect((await setMemberActive(owner, owner.userId, false)).error).toMatch(/one active owner/);
    expect((await assignRole(owner, owner.userId, "sales")).error).toMatch(/one active owner/);
  });

  it("clones a standard role, edits the copy and reports affected people", async () => {
    const catalog = await roleCatalog(owner);
    const sales = catalog.find((role) => role.code === "sales");
    expect(sales?.custom).toBe(false);
    const clone = await cloneRole(owner, sales!.id, "Senior seller");
    expect(clone.ok).toBe(true);
    if (!clone.ok) return;
    expect((await addMemberRole(owner, sellerId, clone.code)).ok).toBe(true);
    expect((await removeMemberRole(owner, sellerId, "sales")).ok).toBe(true);
    const trimmed = sales!.grants.filter((grant) => grant !== "crm.leads:write");
    const edited = await updateRoleGrants(owner, clone.id, trimmed);
    expect(edited).toEqual({ ok: true, affectedUsers: 1 });
    const access = await effectivePermissions(owner, sellerId);
    expect(access?.grants).not.toContain("crm.leads:write");
    expect(access?.grants).toContain("crm.leads:read");
    expect((await updateRoleGrants(owner, clone.id, [...trimmed, "studio:write"])).ok).toBe(false);
    expect((await updateRoleGrants(owner, sales!.id, trimmed)).ok).toBe(false);
  });

  it("assigns a manager and rejects reporting cycles", async () => {
    expect((await assignPlacement(owner, sellerId, "", "", delegateId)).ok).toBe(true);
    expect((await assignPlacement(owner, delegateId, "", "", sellerId)).error).toMatch(/reports to this person/);
    expect((await assignPlacement(owner, sellerId, "", "", sellerId)).ok).toBe(false);
  });
});
