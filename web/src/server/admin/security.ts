import { and, desc, eq, gt, inArray, isNull, like } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { isUuid } from "../analytics/crm-activity";
import { auditEvents, authSessions, organizationMemberships, users } from "../db/schema";
import { currentDb, withTenant } from "../tenant";

/** Sign-ins, failures, logouts and revocations in this organization, newest first. */
export async function accessHistory(session: Session) {
  if (!session.organizationId || !hasGrant(session, "organization.security", "read")) return null;
  return withTenant(session, async () => currentDb().select({
    id: auditEvents.id, action: auditEvents.action, createdAt: auditEvents.createdAt, after: auditEvents.after, userName: users.name,
  }).from(auditEvents).leftJoin(users, eq(users.id, auditEvents.actorId))
    .where(like(auditEvents.action, "auth.%")).orderBy(desc(auditEvents.createdAt)).limit(200));
}

const members = (organizationId: string) =>
  currentDb().select({ userId: organizationMemberships.userId }).from(organizationMemberships).where(eq(organizationMemberships.organizationId, organizationId));

/** Live (not revoked, not expired) sessions of this organization's members. */
export async function liveSessions(session: Session) {
  if (!session.organizationId || !hasGrant(session, "organization.security", "read")) return null;
  return withTenant(session, async () => currentDb().select({
    id: authSessions.id, userName: users.name, createdAt: authSessions.createdAt, lastSeenAt: authSessions.lastSeenAt,
    expiresAt: authSessions.expiresAt, ip: authSessions.ip, userAgent: authSessions.userAgent,
  }).from(authSessions).innerJoin(users, eq(users.id, authSessions.userId))
    .where(and(isNull(authSessions.revokedAt), gt(authSessions.expiresAt, new Date()), inArray(authSessions.userId, members(session.organizationId!))))
    .orderBy(desc(authSessions.lastSeenAt)));
}

/** Revokes one session of a member of this organization. getSession refuses it on the next request. */
export async function revokeSession(session: Session, sessionId: string) {
  if (!session.organizationId || !hasGrant(session, "organization.security", "write")) return { ok: false as const, error: "Forbidden" };
  if (!isUuid(sessionId)) return { ok: false as const, error: "That session is not active in this organization." };
  return withTenant(session, async () => {
    const [revoked] = await currentDb().update(authSessions).set({ revokedAt: new Date() })
      .where(and(eq(authSessions.id, sessionId), isNull(authSessions.revokedAt), inArray(authSessions.userId, members(session.organizationId!))))
      .returning({ userId: authSessions.userId });
    if (!revoked) return { ok: false as const, error: "That session is not active in this organization." };
    await currentDb().insert(auditEvents).values({ actorId: session.userId, action: "auth.session.revoked", entity: "user", entityId: revoked.userId, after: { sessionId } });
    return { ok: true as const };
  });
}
