import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { isUuid } from "../analytics/crm-activity";
import { commissionQueries, employees } from "../db/schema";
import { notifyEvent } from "../notify";
import { CONFLICT, noteChange } from "../ops/changes";
import { currentDb, withTenant } from "../tenant";

const forbidden = { ok: false as const, error: "Forbidden" };

async function me(session: Session) {
  const [row] = await currentDb().select({ id: employees.id, departmentId: employees.departmentId }).from(employees).where(eq(employees.userId, session.userId)).limit(1);
  return row ?? null;
}

/** Queries a reviewer may handle: all with commission.disputes:tenant, else those of employees in their department. Runs inside withTenant. */
async function reviewScope(session: Session) {
  if (!hasGrant(session, "commission.disputes", "review")) return sql`false`;
  if (hasGrant(session, "commission.disputes", "tenant")) return undefined;
  const mine = await me(session);
  return mine?.departmentId
    ? inArray(commissionQueries.employeeId, currentDb().select({ id: employees.id }).from(employees).where(eq(employees.departmentId, mine.departmentId)))
    : sql`false`;
}

/** JD §3.5: an employee queries a commission month (and optionally one line of it). */
export async function raiseCommissionQuery(session: Session, input: { period: string; line?: string; reason: string }) {
  if (!session.organizationId || !hasGrant(session, "commission.disputes", "write")) return forbidden;
  if (!/^\d{4}-\d{2}$/.test(input.period)) return { ok: false as const, error: "Choose the commission month." };
  if (!input.reason.trim()) return { ok: false as const, error: "Explain what you are querying." };
  return withTenant(session, async () => {
    const mine = await me(session);
    if (!mine) return { ok: false as const, error: "Your account has no employee record." };
    const [created] = await currentDb().insert(commissionQueries).values({
      employeeId: mine.id, requesterUserId: session.userId, period: input.period, line: input.line?.trim() ?? "", reason: input.reason.trim(),
    }).returning();
    await noteChange("commission_query", created.id, "open", 1);
    await notifyEvent(session, "commission.query_raised", { type: "commission_query", id: created.id, version: 1 }, { departmentId: mine.departmentId }, "A commission query is waiting for review.");
    return { ok: true as const, id: created.id };
  });
}

async function reviewable(session: Session, id: string) {
  if (!isUuid(id)) return null;
  const [row] = await currentDb().select().from(commissionQueries).where(and(eq(commissionQueries.id, id), await reviewScope(session))).limit(1);
  return row ?? null;
}

/** A reviewer answers an open query. Nobody answers their own query. */
export async function answerCommissionQuery(session: Session, id: string, answer: string, expectedVersion: number) {
  if (!session.organizationId || !hasGrant(session, "commission.disputes", "review")) return forbidden;
  if (!answer.trim()) return { ok: false as const, error: "Write the answer." };
  return withTenant(session, async () => {
    const row = await reviewable(session, id);
    if (!row) return forbidden;
    if (row.requesterUserId === session.userId) return { ok: false as const, error: "You cannot answer your own query." };
    if (row.status !== "open") return { ok: false as const, error: `This query is already ${row.status}.` };
    const [updated] = await currentDb().update(commissionQueries).set({
      status: "answered", answer: answer.trim(), answeredBy: session.userId, answeredAt: new Date(), recordVersion: sql`${commissionQueries.recordVersion} + 1`, updatedAt: new Date(),
    }).where(and(eq(commissionQueries.id, id), eq(commissionQueries.recordVersion, expectedVersion), eq(commissionQueries.status, "open"))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await noteChange("commission_query", id, "answered", updated.recordVersion);
    await notifyEvent(session, "commission.query_answered", { type: "commission_query", id, version: updated.recordVersion }, { requesterUserId: updated.requesterUserId }, "Your commission query was answered.");
    return { ok: true as const };
  });
}

/** A reviewer closes an answered query as resolved or rejected. Rejecting needs a note. */
export async function closeCommissionQuery(session: Session, id: string, outcome: "resolved" | "rejected", note: string, expectedVersion: number) {
  if (!session.organizationId || !hasGrant(session, "commission.disputes", "review")) return forbidden;
  if (outcome !== "resolved" && outcome !== "rejected") return { ok: false as const, error: "Choose resolved or rejected." };
  if (outcome === "rejected" && !note.trim()) return { ok: false as const, error: "Give a reason for the rejection." };
  return withTenant(session, async () => {
    const row = await reviewable(session, id);
    if (!row) return forbidden;
    if (row.requesterUserId === session.userId) return { ok: false as const, error: "You cannot close your own query." };
    if (row.status !== "answered") return { ok: false as const, error: "Answer the query before closing it." };
    const [updated] = await currentDb().update(commissionQueries).set({
      status: outcome, closedNote: note.trim(), closedBy: session.userId, closedAt: new Date(), recordVersion: sql`${commissionQueries.recordVersion} + 1`, updatedAt: new Date(),
    }).where(and(eq(commissionQueries.id, id), eq(commissionQueries.recordVersion, expectedVersion), eq(commissionQueries.status, "answered"))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await noteChange("commission_query", id, outcome, updated.recordVersion);
    return { ok: true as const };
  });
}

export async function withdrawCommissionQuery(session: Session, id: string) {
  if (!session.organizationId || !hasGrant(session, "commission.disputes", "write") || !isUuid(id)) return forbidden;
  return withTenant(session, async () => {
    const [updated] = await currentDb().update(commissionQueries).set({ status: "withdrawn", closedAt: new Date(), recordVersion: sql`${commissionQueries.recordVersion} + 1`, updatedAt: new Date() })
      .where(and(eq(commissionQueries.id, id), eq(commissionQueries.requesterUserId, session.userId), inArray(commissionQueries.status, ["open", "answered"]))).returning({ id: commissionQueries.id });
    return updated ? { ok: true as const } : { ok: false as const, error: "Only your own open or answered query can be withdrawn." };
  });
}

/** The caller's own queries, plus those in their review scope. */
export async function listCommissionQueries(session: Session) {
  if (!session.organizationId || (!hasGrant(session, "commission.disputes", "write") && !hasGrant(session, "commission.disputes", "review"))) return null;
  return withTenant(session, async () => {
    const scope = await reviewScope(session);
    return currentDb().select({ query: commissionQueries, employee: employees.displayName }).from(commissionQueries)
      .innerJoin(employees, eq(employees.id, commissionQueries.employeeId))
      .where(or(eq(commissionQueries.requesterUserId, session.userId), scope ?? sql`true`))
      .orderBy(desc(commissionQueries.createdAt)).limit(200);
  });
}
