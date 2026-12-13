import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { canSeeFinance, canSeeOwnerMonthEnd, canSeeOwnerPayroll, canManageStudio, TECHNICAL_ROLE, technicalResource, type Session } from "./access";
import { db, sql } from "./db";
import { authSessions, roles, userRoles, users } from "./db/schema";

export type { Session };
export { canSeeFinance, canSeeOwnerMonthEnd, canSeeOwnerPayroll, canManageStudio };

type AccessRow = {
  organization_id: string | null;
  organization_name: string | null;
  synthetic: boolean | null;
  role_code: string;
  resource: string;
  action: string;
};

function secret() {
  return new TextEncoder().encode(process.env.AUTH_SECRET ?? "dev-only-plu-auth-secret-change-me");
}

function cookieSecure() {
  if (process.env.AUTH_COOKIE_SECURE === "false") return false;
  if (process.env.AUTH_COOKIE_SECURE === "true") return true;
  return process.env.NODE_ENV === "production";
}

async function loadAccess(userId: string) {
  return sql<AccessRow[]>`select * from app_user_access(${userId}::uuid)`;
}

function sessionFromAccess(
  user: { id: string; email: string; name: string },
  roleCodes: string[],
  access: AccessRow[],
  requestedOrg: string | null,
): Session {
  const organizations = new Map<string, { name: string; synthetic: boolean }>();
  for (const row of access) {
    if (row.organization_id) {
      organizations.set(row.organization_id, {
        name: row.organization_name ?? "Organization",
        synthetic: Boolean(row.synthetic),
      });
    }
  }
  const organizationId =
    requestedOrg && organizations.has(requestedOrg) ? requestedOrg : (organizations.keys().next().value ?? null);
  const organization = organizationId ? organizations.get(organizationId) : undefined;
  const grants = access
    .filter((row) => (organizationId ? row.organization_id === organizationId : row.organization_id === null))
    .filter(row => roleCodes.includes(TECHNICAL_ROLE) ? row.role_code === TECHNICAL_ROLE && technicalResource(row.resource) : !technicalResource(row.resource))
    .map((row) => `${row.resource}:${row.action}`);
  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    roles: roleCodes,
    organizationId,
    organizationName: organization?.name ?? null,
    synthetic: organization?.synthetic ?? false,
    grants: [...new Set(grants)],
    mustChangePassword: "mustChangePassword" in user ? Boolean((user as { mustChangePassword?: boolean }).mustChangePassword) : false,
  };
}

export async function getSession(): Promise<Session | null> {
  const jar = await cookies();
  const token = jar.get("plu_session")?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const userId = String(payload.sub);
    const sessionId = String(payload.sid ?? "");
    if (!sessionId) return null;
    const [live] = await db.select().from(authSessions).where(eq(authSessions.id, sessionId)).limit(1);
    if (!live || live.revokedAt || live.expiresAt.getTime() < Date.now() || live.userId !== userId) return null;
    if (Date.now() - live.lastSeenAt.getTime() > 30_000) {
      await db.update(authSessions).set({ lastSeenAt: new Date() }).where(eq(authSessions.id, sessionId));
    }
    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user || !user.active) return null;
    const links = await db
      .select({ code: roles.code })
      .from(userRoles)
      .innerJoin(roles, eq(roles.id, userRoles.roleId))
      .where(eq(userRoles.userId, user.id));
    const requested = jar.get("plu_org")?.value ?? null;
    const session = sessionFromAccess(user, links.map((link) => link.code), await loadAccess(user.id), requested);
    session.sessionId = sessionId;
    session.mustChangePassword = user.mustChangePassword;
    return session;
  } catch {
    return null;
  }
}

export async function setSession(session: Session) {
  const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000);
  const [created] = await db.insert(authSessions).values({ userId: session.userId, expiresAt }).returning();
  const token = await new SignJWT({ email: session.email, name: session.name, sid: created.id })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(session.userId)
    .setExpirationTime("12h")
    .sign(secret());
  session.sessionId = created.id;
  const jar = await cookies();
  jar.set("plu_session", token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: cookieSecure(),
  });
  if (session.organizationId) {
    jar.set("plu_org", session.organizationId, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: cookieSecure(),
    });
  } else {
    jar.delete("plu_org");
  }
}

export async function clearSession() {
  const session = await getSession();
  if (session?.sessionId) await db.update(authSessions).set({ revokedAt: new Date() }).where(eq(authSessions.id, session.sessionId));
  const jar = await cookies();
  jar.delete("plu_session");
  jar.delete("plu_org");
}

export async function revokeUserSessions(userId: string) {
  await db.update(authSessions).set({ revokedAt: new Date() }).where(eq(authSessions.userId, userId));
}

export async function authenticate(email: string, password: string): Promise<Session | null> {
  const [user] = await db.select().from(users).where(eq(users.email, email.toLowerCase())).limit(1);
  if (!user || !user.active) return null;
  if (user.passwordExpiresAt && user.passwordExpiresAt.getTime() < Date.now()) return null;
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) return null;
  const links = await db
    .select({ code: roles.code })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(eq(userRoles.userId, user.id));
  return sessionFromAccess(user, links.map((link) => link.code), await loadAccess(user.id), null);
}
