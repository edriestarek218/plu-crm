import { and, eq, sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { hasGrant, type Session } from "../access";
import { authSessions, employees, organizationMemberships, organizations, permissionGrants, roles, teams, userRoles, users } from "../db/schema";
import { currentDb, withTenant } from "../tenant";
import { noteChange } from "../ops/changes";
import { generateTemporaryPassword, temporaryExpiry } from "../ops/passwords";
import { revokeUserSessions } from "../auth";

const ESCALATION = "You can grant only permissions your own role already has.";

export async function accessDirectory(session: Session) {
  if (!session.organizationId || !hasGrant(session, "organization.users", "read")) return null;
  return withTenant(session, async () => {
    const [org] = await currentDb().select().from(organizations).where(eq(organizations.id, session.organizationId!)).limit(1);
    const people = await currentDb().select({
      userId: users.id,
      name: users.name,
      email: users.email,
      active: users.active,
      role: roles.code,
      roleLabel: roles.label,
    }).from(organizationMemberships)
      .innerJoin(users, eq(users.id, organizationMemberships.userId))
      .leftJoin(userRoles, eq(userRoles.userId, users.id))
      .leftJoin(roles, eq(roles.id, userRoles.roleId))
      .where(eq(organizationMemberships.organizationId, session.organizationId!));
    const roleRows = await currentDb().select().from(roles);
    const teamRows = await currentDb().select().from(teams);
    const activeCount = people.filter((person, index, list) => person.active && list.findIndex((item) => item.userId === person.userId) === index).length;
    return { limit: org?.activeUserLimit ?? 15, activeCount, people, roles: roleRows, teams: teamRows };
  });
}

async function activeMembers(organizationId: string) {
  const rows = await currentDb().select({ id: users.id }).from(organizationMemberships)
    .innerJoin(users, eq(users.id, organizationMemberships.userId))
    .where(and(eq(organizationMemberships.organizationId, organizationId), eq(users.active, true)));
  return new Set(rows.map((row) => row.id)).size;
}

export async function createMember(session: Session, input: { name: string; email: string; password: string; roleCode: string }) {
  if (!session.organizationId || !hasGrant(session, "organization.users", "write")) return { ok: false as const, error: "Forbidden" };
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  if (!name || !email) return { ok: false as const, error: "Enter a name and email." };
  return withTenant(session, async () => {
    await currentDb().execute(sql`select pg_advisory_xact_lock(hashtext(${session.organizationId}))`);
    const [org] = await currentDb().select().from(organizations).where(eq(organizations.id, session.organizationId!)).limit(1);
    const limit = org?.activeUserLimit ?? 15;
    if (await activeMembers(session.organizationId!) >= limit) return { ok: false as const, error: `This organization is limited to ${limit} active accounts.` };
    const [role] = await currentDb().select().from(roles).where(eq(roles.code, input.roleCode)).limit(1);
    if (!role || role.code === "platform_administrator") return { ok: false as const, error: "Choose an approved role." };
    const temporaryPassword = input.password.trim() || generateTemporaryPassword();
    if (temporaryPassword.length < 8) return { ok: false as const, error: "Enter a password of at least 8 characters, or leave it blank to generate one." };
    const passwordHash = await bcrypt.hash(temporaryPassword, 10);
    const [user] = await currentDb().insert(users).values({
      email, name, passwordHash, active: true, mustChangePassword: true, passwordExpiresAt: temporaryExpiry(),
    }).onConflictDoNothing().returning();
    if (!user) return { ok: false as const, error: "That email is already in use." };
    await currentDb().insert(organizationMemberships).values({ organizationId: session.organizationId!, userId: user.id });
    await currentDb().insert(userRoles).values({ userId: user.id, roleId: role.id });
    await currentDb().insert(employees).values({ organizationId: session.organizationId!, userId: user.id, displayName: name });
    await noteChange("user", user.id, "created", 1);
    return { ok: true as const, id: user.id, temporaryPassword };
  });
}

export async function setMemberActive(session: Session, userId: string, active: boolean) {
  if (!hasGrant(session, "organization.users", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [member] = await currentDb().select().from(organizationMemberships).where(and(eq(organizationMemberships.userId, userId), eq(organizationMemberships.organizationId, session.organizationId!))).limit(1);
    if (!member) return { ok: false as const, error: "Forbidden" };
    if (!active) {
      const owners = await currentDb().select({ id: users.id }).from(userRoles)
        .innerJoin(roles, eq(roles.id, userRoles.roleId))
        .innerJoin(users, eq(users.id, userRoles.userId))
        .innerJoin(organizationMemberships, eq(organizationMemberships.userId, users.id))
        .where(and(eq(roles.code, "owner"), eq(users.active, true), eq(organizationMemberships.organizationId, session.organizationId!)));
      const ownerIds = new Set(owners.map((row) => row.id));
      if (ownerIds.has(userId) && ownerIds.size < 2) return { ok: false as const, error: "The organization must keep one active owner." };
    } else {
      await currentDb().execute(sql`select pg_advisory_xact_lock(hashtext(${session.organizationId}))`);
      const [org] = await currentDb().select().from(organizations).where(eq(organizations.id, session.organizationId!)).limit(1);
      const [target] = await currentDb().select().from(users).where(eq(users.id, userId)).limit(1);
      if (target && !target.active && await activeMembers(session.organizationId!) >= (org?.activeUserLimit ?? 15)) {
        return { ok: false as const, error: `This organization is limited to ${org?.activeUserLimit ?? 15} active accounts.` };
      }
    }
    await currentDb().update(users).set({ active }).where(eq(users.id, userId));
    if (!active) await revokeUserSessions(userId);
    await noteChange("user", userId, active ? "activated" : "deactivated", 1);
    return { ok: true as const };
  });
}

export async function createCustomRole(session: Session, input: { label: string; grants: string[] }) {
  if (!session.organizationId || !hasGrant(session, "organization.users", "write")) return { ok: false as const, error: "Forbidden" };
  const label = input.label.trim();
  if (!label) return { ok: false as const, error: "Enter a role name." };
  const requested = input.grants.map((grant) => grant.trim()).filter(Boolean);
  if (requested.some((grant) => !session.grants.includes(grant))) return { ok: false as const, error: ESCALATION };
  return withTenant(session, async () => {
    const code = `custom.${session.organizationId!.slice(0, 8)}.${label.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 24)}.${Date.now().toString(36)}`;
    const [role] = await currentDb().insert(roles).values({ code, label, organizationId: session.organizationId }).returning();
    if (requested.length) {
      await currentDb().insert(permissionGrants).values(requested.map((grant) => {
        const [resource, action] = grant.split(":");
        return { organizationId: session.organizationId, roleId: role.id, resource, action };
      }));
    }
    await noteChange("role", role.id, "created", 1);
    return { ok: true as const, id: role.id };
  });
}

export async function assignRole(session: Session, userId: string, roleCode: string) {
  if (!hasGrant(session, "organization.users", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [member] = await currentDb().select().from(organizationMemberships).where(and(eq(organizationMemberships.userId, userId), eq(organizationMemberships.organizationId, session.organizationId!))).limit(1);
    if (!member) return { ok: false as const, error: "Forbidden" };
    const [role] = await currentDb().select().from(roles).where(eq(roles.code, roleCode)).limit(1);
    if (!role || role.code === "platform_administrator") return { ok: false as const, error: "Choose an approved role." };
    if (role.organizationId && role.organizationId !== session.organizationId) return { ok: false as const, error: "Forbidden" };
    if (roleCode !== "owner") {
      const owners = await currentDb().select({ id: users.id }).from(userRoles)
        .innerJoin(roles, eq(roles.id, userRoles.roleId))
        .innerJoin(users, eq(users.id, userRoles.userId))
        .innerJoin(organizationMemberships, eq(organizationMemberships.userId, users.id))
        .where(and(eq(roles.code, "owner"), eq(users.active, true), eq(organizationMemberships.organizationId, session.organizationId!)));
      const ownerIds = new Set(owners.map((row) => row.id));
      if (ownerIds.has(userId) && ownerIds.size < 2) return { ok: false as const, error: "The organization must keep one active owner." };
    }
    await currentDb().delete(userRoles).where(eq(userRoles.userId, userId));
    await currentDb().insert(userRoles).values({ userId, roleId: role.id });
    await noteChange("user", userId, "role", 1);
    return { ok: true as const };
  });
}

export async function resetMemberAccess(session: Session, userId: string) {
  if (!hasGrant(session, "organization.users", "write")) return { ok: false as const, error: "Forbidden" };
  const temporaryPassword = generateTemporaryPassword();
  return withTenant(session, async () => {
    const [member] = await currentDb().select().from(organizationMemberships).where(and(eq(organizationMemberships.userId, userId), eq(organizationMemberships.organizationId, session.organizationId!))).limit(1);
    if (!member) return { ok: false as const, error: "Forbidden" };
    await currentDb().update(users).set({
      passwordHash: await bcrypt.hash(temporaryPassword, 10),
      mustChangePassword: true,
      passwordExpiresAt: temporaryExpiry(),
    }).where(eq(users.id, userId));
    await revokeUserSessions(userId);
    await noteChange("user", userId, "credential-reset", 1);
    return { ok: true as const, temporaryPassword };
  });
}

export async function createTeam(session: Session, name: string) {
  if (!session.organizationId || !hasGrant(session, "organization.users", "write")) return { ok: false as const, error: "Forbidden" };
  const label = name.trim();
  if (!label) return { ok: false as const, error: "Enter a team name." };
  return withTenant(session, async () => {
    const [team] = await currentDb().insert(teams).values({ name: label }).onConflictDoNothing().returning();
    if (!team) return { ok: false as const, error: "That team already exists." };
    return { ok: true as const, id: team.id };
  });
}

export async function assignPlacement(session: Session, userId: string, departmentId: string, teamId: string) {
  if (!hasGrant(session, "organization.users", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [employee] = await currentDb().select().from(employees).where(and(eq(employees.userId, userId), eq(employees.organizationId, session.organizationId!))).limit(1);
    if (!employee) return { ok: false as const, error: "This person has no employee record." };
    await currentDb().update(employees).set({
      departmentId: departmentId || null,
      teamId: teamId || null,
    }).where(eq(employees.id, employee.id));
    await noteChange("employee", employee.id, "placement", 1);
    return { ok: true as const };
  });
}

export async function listMemberSessions(session: Session, userId: string) {
  if (!hasGrant(session, "organization.users", "read")) return [];
  return withTenant(session, async () => {
    const [member] = await currentDb().select().from(organizationMemberships).where(and(eq(organizationMemberships.userId, userId), eq(organizationMemberships.organizationId, session.organizationId!))).limit(1);
    if (!member) return [];
    return currentDb().select().from(authSessions).where(eq(authSessions.userId, userId));
  });
}
