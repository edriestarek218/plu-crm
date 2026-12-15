import { SignJWT, jwtVerify } from "jose";
import { cookies, headers } from "next/headers";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { canSeeFinance, canSeeOwnerMonthEnd, canSeeOwnerPayroll, canManageStudio, TECHNICAL_ROLE, technicalResource, type Session } from "./access";
import { db, sql } from "./db";
import { auditEvents, authSessions, users } from "./db/schema";
import { authSecret } from "./dev-defaults";
import { currentDb, withOrganization } from "./tenant";

export type RequestMeta = { ip: string; userAgent: string };

/** Client IP and user agent for the access history. The first X-Forwarded-For hop is the client when a proxy sets it. */
export async function requestMeta(): Promise<RequestMeta> {
  const list = await headers();
  const ip = (list.get("x-forwarded-for")?.split(",")[0] ?? list.get("x-real-ip") ?? "").trim();
  return { ip: ip.slice(0, 64), userAgent: (list.get("user-agent") ?? "").slice(0, 300) };
}

/** Writes an auth event into each organization given; with none it is stored without an organization (platform-only). Never pass the password. */
export async function recordAuthEvent(organizationIds: string[], action: string, userId: string | null, after: Record<string, unknown>) {
  const row = { actorId: userId, action, entity: "user", entityId: userId ?? "unknown", after };
  if (!organizationIds.length) {
    await db.insert(auditEvents).values({ ...row, organizationId: null });
    return;
  }
  for (const organizationId of new Set(organizationIds)) {
    await withOrganization(organizationId, async () => { await currentDb().insert(auditEvents).values({ ...row, organizationId }); });
  }
}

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
  return new TextEncoder().encode(authSecret());
}

function cookieSecure() {
  if (process.env.AUTH_COOKIE_SECURE === "false") return false;
  if (process.env.AUTH_COOKIE_SECURE === "true") return true;
  return process.env.NODE_ENV === "production";
}

async function loadAccess(userId: string) {
  return sql<AccessRow[]>`select * from app_user_access(${userId}::uuid)`;
}

/** Role codes, including tenant custom roles that RLS on `roles` hides before an organization is chosen. */
async function loadRoleCodes(userId: string) {
  const rows = await sql<{ code: string }[]>`select app_user_roles(${userId}::uuid) as code`;
  return rows.map((row) => row.code);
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
    const requested = jar.get("plu_org")?.value ?? null;
    const session = sessionFromAccess(user, await loadRoleCodes(user.id), await loadAccess(user.id), requested);
    session.sessionId = sessionId;
    session.mustChangePassword = user.mustChangePassword;
    return session;
  } catch {
    return null;
  }
}

export async function setSession(session: Session) {
  const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000);
  const [created] = await db.insert(authSessions).values({ userId: session.userId, expiresAt, ...(await requestMeta()) }).returning();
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
  if (session?.sessionId) {
    await db.update(authSessions).set({ revokedAt: new Date() }).where(eq(authSessions.id, session.sessionId));
    if (session.organizationId) await recordAuthEvent([session.organizationId], "auth.logout", session.userId, { sessionId: session.sessionId });
  }
  const jar = await cookies();
  jar.delete("plu_session");
  jar.delete("plu_org");
}

export async function revokeUserSessions(userId: string) {
  await db.update(authSessions).set({ revokedAt: new Date() }).where(eq(authSessions.userId, userId));
}

/** Checks the password and records the attempt in the access history. `meta` carries the client IP and user agent. */
export async function authenticate(email: string, password: string, meta: RequestMeta = { ip: "", userAgent: "" }): Promise<Session | null> {
  const [user] = await db.select().from(users).where(eq(users.email, email.toLowerCase())).limit(1);
  // An unknown identifier is not stored: people sometimes type a password into the email field.
  if (!user) {
    await recordAuthEvent([], "auth.login.failed", null, { reason: "unknown_account", ...meta });
    return null;
  }
  const access = await loadAccess(user.id);
  const organizationIds = access.flatMap((row) => (row.organization_id ? [row.organization_id] : []));
  const reason = !user.active ? "inactive"
    : user.passwordExpiresAt && user.passwordExpiresAt.getTime() < Date.now() ? "password_expired"
    : !(await bcrypt.compare(password, user.passwordHash)) ? "bad_password"
    : null;
  if (reason) {
    await recordAuthEvent(organizationIds, "auth.login.failed", user.id, { reason, ...meta });
    return null;
  }
  const session = sessionFromAccess(user, await loadRoleCodes(user.id), access, null);
  await recordAuthEvent(session.organizationId ? [session.organizationId] : [], "auth.login.succeeded", user.id, meta);
  return session;
}
