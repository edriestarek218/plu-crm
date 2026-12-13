import { and, eq, inArray, ne, sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { TECHNICAL_ROLE, technicalResource, hasGrant, type Session } from "../access";
import { auditEvents, authSessions, departments, employees, organizationMemberships, organizations, permissionGrants, roles, teams, userRoles, users } from "../db/schema";
import { currentDb, withTenant } from "../tenant";
import { noteChange } from "../ops/changes";
import { generateTemporaryPassword, temporaryExpiry } from "../ops/passwords";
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
      employeeId: employees.id,
      managerEmployeeId: employees.managerEmployeeId,
      departmentId: employees.departmentId, teamId: employees.teamId,
    }).from(organizationMemberships)
      .innerJoin(users, eq(users.id, organizationMemberships.userId))
      .leftJoin(employees,and(eq(employees.userId, users.id), eq(employees.organizationId, session.organizationId!)))
      .leftJoin(userRoles, eq(userRoles.userId, users.id))
      .leftJoin(roles, eq(roles.id, userRoles.roleId))
      .where(eq(organizationMemberships.organizationId, session.organizationId!));
    const roleRows = await currentDb().select().from(roles);
    const departmentRows = await currentDb().select().from(departments).orderBy(departments.name);
    const teamRows = await currentDb().select().from(teams);
    const activeCount = people.filter((person, index, list) => person.active && list.findIndex((item) => item.userId === person.userId) === index).length;
    // One row per person: joins fan out for multiple roles/employee rows, so keep the first row that carries a role.
    const visible = people.filter(person => !people.some(row => row.userId === person.userId && row.role === TECHNICAL_ROLE));
    const unique = new Map<string, (typeof visible)[number]>();
    for (const person of visible) {
      const known = unique.get(person.userId);
      if (!known || (!known.role && person.role)) unique.set(person.userId, person);
    }
    const departmentNames = new Map(departmentRows.map(row => [row.id, row.name]));
    const teamNames = new Map(teamRows.map(row => [row.id, row.name]));
    const employeeNames = new Map(visible.filter(row => row.employeeId).map(row => [row.employeeId!, row.name]));
    const rolesByUser = new Map<string, Array<{ code: string; label: string }>>();
    for (const row of visible) {
      if (!row.role) continue;
      const list = rolesByUser.get(row.userId) ?? [];
      if (!list.some(item => item.code === row.role)) list.push({ code: row.role, label: row.roleLabel || row.role });
      rolesByUser.set(row.userId, list);
    }
    const directoryPeople = [...unique.values()]
      .map(person => ({
        ...person,
        roles: rolesByUser.get(person.userId) ?? [],
        managerName: person.managerEmployeeId ? employeeNames.get(person.managerEmployeeId) ?? "" : "",
        departmentName: person.departmentId ? departmentNames.get(person.departmentId) ?? "" : "",
        teamName: person.teamId ? teamNames.get(person.teamId) ?? "" : "",
      }))
      .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
    return { limit: org?.activeUserLimit ?? 15, activeCount, people: directoryPeople, roles: roleRows.filter(role => role.code !== TECHNICAL_ROLE), teams: teamRows, departments: departmentRows };
  });
}

async function protectedAccount(userId: string) {
  const assigned = await currentDb().select({ code: roles.code }).from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId)).where(eq(userRoles.userId, userId));
  return assigned.some(role => [TECHNICAL_ROLE, "platform_administrator"].includes(role.code));
}

/** Runs on the tenant transaction: a second connection would wait on the uncommitted user row. */
async function revokeSessions(userId: string) {
  await currentDb().update(authSessions).set({ revokedAt: new Date() }).where(eq(authSessions.userId, userId));
}

async function audit(session: Session, action: string, entity: string, entityId: string, before: unknown, after: unknown) {
  await currentDb().insert(auditEvents).values({ actorId: session.userId, action, entity, entityId, before: before ?? null, after: after ?? null });
}

async function grantsOfRole(organizationId: string, roleId: string) {
  const rows = await currentDb().select({ resource: permissionGrants.resource, action: permissionGrants.action }).from(permissionGrants)
    .where(and(eq(permissionGrants.roleId, roleId), eq(permissionGrants.organizationId, organizationId)));
  return [...new Set(rows.map(row => `${row.resource}:${row.action}`))].sort();
}

async function grantsOfUser(organizationId: string, userId: string) {
  const rows = await currentDb().select({ resource: permissionGrants.resource, action: permissionGrants.action }).from(userRoles)
    .innerJoin(permissionGrants, and(eq(permissionGrants.roleId, userRoles.roleId), eq(permissionGrants.organizationId, organizationId)))
    .where(eq(userRoles.userId, userId));
  return [...new Set(rows.map(row => `${row.resource}:${row.action}`))].sort();
}

async function rolesOfUser(userId: string) {
  return currentDb().select({ id: roles.id, code: roles.code, label: roles.label }).from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId)).where(eq(userRoles.userId, userId));
}

/** A member may be changed only by someone who already holds every permission that member has. */
async function guardTarget(session: Session, userId: string) {
  const [member] = await currentDb().select().from(organizationMemberships)
    .where(and(eq(organizationMemberships.userId, userId), eq(organizationMemberships.organizationId, session.organizationId!))).limit(1);
  if (!member || await protectedAccount(userId)) return "Forbidden";
  const targetGrants = await grantsOfUser(session.organizationId!, userId);
  if (targetGrants.some(grant => !session.grants.includes(grant))) return "This person has permissions your role does not have. Ask an owner to make this change.";
  return null;
}

/** A role may be given only if it is tenant-owned or a standard role, and holds nothing the actor lacks. */
async function assignableRole(session: Session, roleCode: string) {
  const [role] = await currentDb().select().from(roles).where(eq(roles.code, roleCode)).limit(1);
  if (!role || [TECHNICAL_ROLE, "platform_administrator"].includes(role.code) || (role.organizationId && role.organizationId !== session.organizationId)) return { error: "Choose an approved role." } as const;
  const roleGrants = await grantsOfRole(session.organizationId!, role.id);
  if (roleGrants.some(grant => !session.grants.includes(grant))) return { error: ESCALATION } as const;
  return { role } as const;
}

async function activeOwnerIds(organizationId: string) {
  const owners = await currentDb().select({ id: users.id }).from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .innerJoin(users, eq(users.id, userRoles.userId))
    .innerJoin(organizationMemberships, eq(organizationMemberships.userId, users.id))
    .where(and(eq(roles.code, "owner"), eq(users.active, true), eq(organizationMemberships.organizationId, organizationId)));
  return new Set(owners.map((row) => row.id));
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
    const choice = await assignableRole(session, input.roleCode);
    if ("error" in choice) return { ok: false as const, error: choice.error };
    const temporaryPassword = input.password.trim() || generateTemporaryPassword();
    if (temporaryPassword.length < 8) return { ok: false as const, error: "Enter a password of at least 8 characters, or leave it blank to generate one." };
    const passwordHash = await bcrypt.hash(temporaryPassword, 10);
    const [user] = await currentDb().insert(users).values({
      email, name, passwordHash, active: true, mustChangePassword: true, passwordExpiresAt: temporaryExpiry(),
    }).onConflictDoNothing().returning();
    if (!user) return { ok: false as const, error: "That email is already in use." };
    await currentDb().insert(organizationMemberships).values({ organizationId: session.organizationId!, userId: user.id });
    await currentDb().insert(userRoles).values({ userId: user.id, roleId: choice.role.id });
    const [employee] = await currentDb().insert(employees).values({ organizationId: session.organizationId!, userId: user.id, displayName: name }).returning({ id: employees.id });
    await noteChange("user", user.id, "created", 1);
    await audit(session, "user.created", "user", user.id, null, { name, email, roles: [choice.role.code], employeeId: employee.id });
    return { ok: true as const, id: user.id, employeeId: employee.id, temporaryPassword };
  });
}

export async function updateMemberProfile(session: Session, userId: string, input: { name: string; email: string }) {
  if (!session.organizationId || !hasGrant(session, "organization.users", "write")) return { ok: false as const, error: "Forbidden" };
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false as const, error: "Enter a name and a valid email." };
  return withTenant(session, async () => {
    const denied = await guardTarget(session, userId);
    if (denied) return { ok: false as const, error: denied };
    const [before] = await currentDb().select({ name: users.name, email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
    if (!before) return { ok: false as const, error: "Forbidden" };
    if (email !== before.email) {
      const [taken] = await currentDb().select({ id: users.id }).from(users).where(and(eq(users.email, email), ne(users.id, userId))).limit(1);
      if (taken) return { ok: false as const, error: "That email is already in use." };
    }
    await currentDb().update(users).set({ name, email }).where(eq(users.id, userId));
    await currentDb().update(employees).set({ displayName: name }).where(and(eq(employees.userId, userId), eq(employees.organizationId, session.organizationId!)));
    if (email !== before.email) await revokeSessions(userId);
    await noteChange("user", userId, "profile", 1);
    await audit(session, "user.profile", "user", userId, before, { name, email });
    return { ok: true as const };
  });
}

export async function setMemberActive(session: Session, userId: string, active: boolean) {
  if (!session.organizationId || !hasGrant(session, "organization.users", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const denied = await guardTarget(session, userId);
    if (denied) return { ok: false as const, error: denied };
    if (!active) {
      const ownerIds = await activeOwnerIds(session.organizationId!);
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
    if (!active) await revokeSessions(userId);
    await noteChange("user", userId, active ? "activated" : "deactivated", 1);
    await audit(session, active ? "user.activated" : "user.suspended", "user", userId, { active: !active }, { active });
    return { ok: true as const };
  });
}

export async function createCustomRole(session: Session, input: { label: string; grants: string[] }) {
  if (!session.organizationId || !hasGrant(session, "organization.users", "write")) return { ok: false as const, error: "Forbidden" };
  const label = input.label.trim();
  if (!label) return { ok: false as const, error: "Enter a role name." };
  const requested = [...new Set(input.grants.map((grant) => grant.trim()).filter(Boolean))];
  if (requested.some((grant) => technicalResource(grant.split(":")[0]) || !session.grants.includes(grant))) return { ok: false as const, error: ESCALATION };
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
    await audit(session, "role.created", "role", role.id, null, { label, grants: requested.sort() });
    return { ok: true as const, id: role.id, code };
  });
}

export async function cloneRole(session: Session, roleId: string, label: string) {
  if (!session.organizationId || !hasGrant(session, "organization.users", "write")) return { ok: false as const, error: "Forbidden" };
  const source = await withTenant(session, async () => {
    const [role] = await currentDb().select().from(roles).where(eq(roles.id, roleId)).limit(1);
    if (!role || [TECHNICAL_ROLE, "platform_administrator"].includes(role.code) || (role.organizationId && role.organizationId !== session.organizationId)) return null;
    return grantsOfRole(session.organizationId!, role.id);
  });
  if (!source) return { ok: false as const, error: "Choose an approved role." };
  return createCustomRole(session, { label, grants: source });
}

/** Replace the grants of a tenant-owned custom role. Standard roles are fixed. */
export async function updateRoleGrants(session: Session, roleId: string, grants: string[]) {
  if (!session.organizationId || !hasGrant(session, "organization.users", "write")) return { ok: false as const, error: "Forbidden" };
  const requested = [...new Set(grants.map((grant) => grant.trim()).filter(Boolean))].sort();
  if (requested.some((grant) => technicalResource(grant.split(":")[0]) || !session.grants.includes(grant))) return { ok: false as const, error: ESCALATION };
  return withTenant(session, async () => {
    const [role] = await currentDb().select().from(roles).where(eq(roles.id, roleId)).limit(1);
    if (!role || role.organizationId !== session.organizationId) return { ok: false as const, error: "Only custom roles can be edited. Clone a standard role to change it." };
    const holders = await currentDb().select({ userId: userRoles.userId }).from(userRoles)
      .innerJoin(organizationMemberships, and(eq(organizationMemberships.userId, userRoles.userId), eq(organizationMemberships.organizationId, session.organizationId!)))
      .where(eq(userRoles.roleId, role.id));
    if (holders.some(holder => holder.userId === session.userId)) return { ok: false as const, error: "You hold this role. Ask another administrator to change it." };
    const before = await grantsOfRole(session.organizationId!, role.id);
    const kept = before.filter(grant => !session.grants.includes(grant));
    if (kept.length) return { ok: false as const, error: ESCALATION };
    await currentDb().delete(permissionGrants).where(and(eq(permissionGrants.roleId, role.id), eq(permissionGrants.organizationId, session.organizationId!)));
    if (requested.length) {
      await currentDb().insert(permissionGrants).values(requested.map((grant) => {
        const [resource, action] = grant.split(":");
        return { organizationId: session.organizationId, roleId: role.id, resource, action };
      }));
    }
    await noteChange("role", role.id, "grants", 1);
    await audit(session, "role.grants", "role", role.id, { grants: before }, { grants: requested, affectedUsers: holders.length });
    return { ok: true as const, affectedUsers: holders.length };
  });
}

export async function roleCatalog(session: Session) {
  if (!session.organizationId || !hasGrant(session, "organization.users", "read")) return [];
  return withTenant(session, async () => {
    const roleRows = (await currentDb().select().from(roles))
      .filter(role => ![TECHNICAL_ROLE, "platform_administrator"].includes(role.code) && (!role.organizationId || role.organizationId === session.organizationId));
    const grantRows = await currentDb().select({ roleId: permissionGrants.roleId, resource: permissionGrants.resource, action: permissionGrants.action })
      .from(permissionGrants).where(eq(permissionGrants.organizationId, session.organizationId!));
    const holderRows = await currentDb().select({ roleId: userRoles.roleId, userId: userRoles.userId, name: users.name }).from(userRoles)
      .innerJoin(users, eq(users.id, userRoles.userId))
      .innerJoin(organizationMemberships, and(eq(organizationMemberships.userId, userRoles.userId), eq(organizationMemberships.organizationId, session.organizationId!)));
    return roleRows.map(role => ({
      id: role.id,
      code: role.code,
      label: role.label || role.code,
      custom: role.organizationId === session.organizationId,
      grants: [...new Set(grantRows.filter(row => row.roleId === role.id).map(row => `${row.resource}:${row.action}`))].sort(),
      holders: holderRows.filter(row => row.roleId === role.id).map(row => ({ userId: row.userId, name: row.name })),
    })).filter(role => role.custom || role.grants.length > 0).sort((a, b) => Number(a.custom) - Number(b.custom) || a.label.localeCompare(b.label));
  });
}

export async function effectivePermissions(session: Session, userId: string) {
  if (!session.organizationId || !hasGrant(session, "organization.users", "read")) return null;
  return withTenant(session, async () => {
    const [member] = await currentDb().select().from(organizationMemberships)
      .where(and(eq(organizationMemberships.userId, userId), eq(organizationMemberships.organizationId, session.organizationId!))).limit(1);
    if (!member || await protectedAccount(userId)) return null;
    return { roles: await rolesOfUser(userId), grants: await grantsOfUser(session.organizationId!, userId) };
  });
}

/** Replace all roles with one. Kept for the single-role form. */
export async function assignRole(session: Session, userId: string, roleCode: string) {
  if (!session.organizationId || !hasGrant(session, "organization.users", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const denied = await guardTarget(session, userId);
    if (denied) return { ok: false as const, error: denied };
    const choice = await assignableRole(session, roleCode);
    if ("error" in choice) return { ok: false as const, error: choice.error };
    const ownerIds = await activeOwnerIds(session.organizationId!);
    if (roleCode !== "owner" && ownerIds.has(userId) && ownerIds.size < 2) return { ok: false as const, error: "The organization must keep one active owner." };
    const before = (await rolesOfUser(userId)).map(role => role.code);
    await currentDb().delete(userRoles).where(eq(userRoles.userId, userId));
    await currentDb().insert(userRoles).values({ userId, roleId: choice.role.id });
    await noteChange("user", userId, "role", 1);
    await audit(session, "user.roles", "user", userId, { roles: before }, { roles: [roleCode] });
    return { ok: true as const };
  });
}

export async function addMemberRole(session: Session, userId: string, roleCode: string) {
  if (!session.organizationId || !hasGrant(session, "organization.users", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const denied = await guardTarget(session, userId);
    if (denied) return { ok: false as const, error: denied };
    const choice = await assignableRole(session, roleCode);
    if ("error" in choice) return { ok: false as const, error: choice.error };
    const before = (await rolesOfUser(userId)).map(role => role.code);
    if (before.includes(roleCode)) return { ok: true as const };
    await currentDb().insert(userRoles).values({ userId, roleId: choice.role.id }).onConflictDoNothing();
    await noteChange("user", userId, "role", 1);
    await audit(session, "user.roles", "user", userId, { roles: before }, { roles: [...before, roleCode] });
    return { ok: true as const };
  });
}

export async function removeMemberRole(session: Session, userId: string, roleCode: string) {
  if (!session.organizationId || !hasGrant(session, "organization.users", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const denied = await guardTarget(session, userId);
    if (denied) return { ok: false as const, error: denied };
    const current = await rolesOfUser(userId);
    const target = current.find(role => role.code === roleCode);
    if (!target) return { ok: true as const };
    if (current.length < 2) return { ok: false as const, error: "Each account keeps at least one role. Assign another role first." };
    const ownerIds = await activeOwnerIds(session.organizationId!);
    if (roleCode === "owner" && ownerIds.has(userId) && ownerIds.size < 2) return { ok: false as const, error: "The organization must keep one active owner." };
    await currentDb().delete(userRoles).where(and(eq(userRoles.userId, userId), eq(userRoles.roleId, target.id)));
    await noteChange("user", userId, "role", 1);
    await audit(session, "user.roles", "user", userId, { roles: current.map(role => role.code) }, { roles: current.filter(role => role.code !== roleCode).map(role => role.code) });
    return { ok: true as const };
  });
}

export async function resetMemberAccess(session: Session, userId: string) {
  if (!session.organizationId || !hasGrant(session, "organization.users", "write")) return { ok: false as const, error: "Forbidden" };
  const temporaryPassword = generateTemporaryPassword();
  return withTenant(session, async () => {
    const denied = await guardTarget(session, userId);
    if (denied) return { ok: false as const, error: denied };
    await currentDb().update(users).set({
      passwordHash: await bcrypt.hash(temporaryPassword, 10),
      mustChangePassword: true,
      passwordExpiresAt: temporaryExpiry(),
    }).where(eq(users.id, userId));
    await revokeSessions(userId);
    await noteChange("user", userId, "credential-reset", 1);
    await audit(session, "user.credential_reset", "user", userId, null, { mustChangePassword: true });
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
    await audit(session, "team.created", "team", team.id, null, { name: label });
    return { ok: true as const, id: team.id };
  });
}

export async function assignPlacement(session: Session, userId: string, departmentId: string, teamId: string, managerUserId = "") {
  if (!session.organizationId || !hasGrant(session, "organization.users", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [employee] = await currentDb().select().from(employees).where(and(eq(employees.userId, userId), eq(employees.organizationId, session.organizationId!))).limit(1);
    const denied = await guardTarget(session, userId);
    if (denied) return { ok: false as const, error: denied };
    if (departmentId && !(await currentDb().select({id:departments.id}).from(departments).where(and(eq(departments.id,departmentId),eq(departments.organizationId,session.organizationId!))).limit(1)).length) return {ok:false as const,error:"Choose an available department."};
    if (teamId && !(await currentDb().select({id:teams.id}).from(teams).where(and(eq(teams.id,teamId),eq(teams.organizationId,session.organizationId!))).limit(1)).length) return {ok:false as const,error:"Choose an available team."};
    if (!employee) return { ok: false as const, error: "This person has no employee record." };
    let managerEmployeeId: string | null = null;
    if (managerUserId) {
      const [manager] = await currentDb().select({ id: employees.id }).from(employees)
        .where(and(eq(employees.userId, managerUserId), eq(employees.organizationId, session.organizationId!))).limit(1);
      if (!manager || manager.id === employee.id) return { ok: false as const, error: "Choose a different manager." };
      const chain = new Set<string>([employee.id]);
      let cursor: string | null = manager.id;
      while (cursor) {
        if (chain.has(cursor)) return { ok: false as const, error: "That manager reports to this person. Choose a different manager." };
        chain.add(cursor);
        const [row] = await currentDb().select({ next: employees.managerEmployeeId }).from(employees).where(eq(employees.id, cursor)).limit(1);
        cursor = row?.next ?? null;
      }
      managerEmployeeId = manager.id;
    }
    const before = { departmentId: employee.departmentId, teamId: employee.teamId, managerEmployeeId: employee.managerEmployeeId };
    const after = { departmentId: departmentId || null, teamId: teamId || null, managerEmployeeId };
    await currentDb().update(employees).set(after).where(eq(employees.id, employee.id));
    await noteChange("employee", employee.id, "placement", 1);
    await audit(session, "employee.placement", "employee", employee.id, before, after);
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

export async function endMemberSessions(session:Session,userId:string) {
  if (!session.organizationId || !hasGrant(session,"organization.users","write")) return {ok:false as const,error:"Forbidden"};
  return withTenant(session,async ()=>{
    const denied = await guardTarget(session, userId);
    if (denied) return { ok: false as const, error: denied };
    await currentDb().update(authSessions).set({revokedAt:new Date()}).where(eq(authSessions.userId,userId));
    await noteChange("user",userId,"sessions-revoked",1);
    await audit(session, "user.sessions_revoked", "user", userId, null, null);
    return {ok:true as const};
  });
}

export async function accessAudit(session: Session, limit = 50) {
  if (!session.organizationId || !hasGrant(session, "organization.users", "read")) return [];
  return withTenant(session, async () => currentDb().select({
    id: auditEvents.id, action: auditEvents.action, entity: auditEvents.entity, entityId: auditEvents.entityId,
    before: auditEvents.before, after: auditEvents.after, createdAt: auditEvents.createdAt, actorName: users.name,
  }).from(auditEvents).leftJoin(users, eq(users.id, auditEvents.actorId))
    .where(inArray(auditEvents.entity, ["user", "role", "team", "employee"]))
    .orderBy(sql`${auditEvents.createdAt} desc`).limit(limit));
}
