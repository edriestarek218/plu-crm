import { and, desc, eq, or, sql } from "drizzle-orm";
import { hasGrant, type Session } from "./access";
import { employees, internalRequests } from "./db/schema";
import { notifyEvent } from "./notify";
import { CONFLICT, noteChange } from "./ops/changes";
import { currentDb, withTenant } from "./tenant";

export const REQUEST_TYPES = ["general", "leave", "absence"] as const;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

async function ownEmployee(session: Session) {
  const [row] = await currentDb().select({ id: employees.id }).from(employees).where(eq(employees.userId, session.userId)).limit(1);
  return row?.id ?? null;
}

/** Employees (other than the caller) whose role holds requests:review in this organization. Runs inside withTenant. */
async function reviewers(session: Session) {
  return currentDb().execute<{ id: string; name: string }>(sql`
    select distinct e.id, e.display_name as name from employees e
    join users u on u.id = e.user_id and u.active
    join user_roles ur on ur.user_id = e.user_id
    join permission_grants pg on pg.role_id = ur.role_id and pg.organization_id = app_current_org() and pg.resource = 'requests' and pg.action = 'review'
    where e.user_id <> ${session.userId}
    order by e.display_name`);
}

export async function reviewerChoices(session: Session) {
  if (!session.organizationId || !hasGrant(session, "requests", "write")) return [];
  return withTenant(session, async () => [...await reviewers(session)]);
}

export async function submitRequest(session: Session, input: { type: string; title: string; body?: string; reviewerEmployeeId: string; startsOn?: string; endsOn?: string }) {
  if (!session.organizationId || !hasGrant(session, "requests", "write")) return { ok: false as const, error: "Forbidden" };
  const title = input.title.trim();
  if (!REQUEST_TYPES.includes(input.type as (typeof REQUEST_TYPES)[number])) return { ok: false as const, error: "Choose a request type." };
  if (!title) return { ok: false as const, error: "Enter a title." };
  const startsOn = input.startsOn?.trim() || null;
  const endsOn = input.endsOn?.trim() || null;
  if ((startsOn && !DATE.test(startsOn)) || (endsOn && !DATE.test(endsOn))) return { ok: false as const, error: "Enter dates as YYYY-MM-DD." };
  if (input.type !== "general" && (!startsOn || !endsOn)) return { ok: false as const, error: "Leave and absence requests need a start and an end date." };
  if (startsOn && endsOn && endsOn < startsOn) return { ok: false as const, error: "The end date is before the start date." };
  return withTenant(session, async () => {
    if (!(await reviewers(session)).some((row) => row.id === input.reviewerEmployeeId)) {
      return { ok: false as const, error: "Choose a reviewer who can approve requests. You cannot review your own request." };
    }
    const [created] = await currentDb().insert(internalRequests).values({
      type: input.type, title, body: input.body?.trim() ?? "", requesterUserId: session.userId, reviewerEmployeeId: input.reviewerEmployeeId, startsOn, endsOn,
    }).returning();
    await noteChange("request", created.id, "submitted", 1);
    await notifyEvent(session, "request.submitted", { type: "request", id: created.id, version: 1 }, { reviewerEmployeeId: created.reviewerEmployeeId }, `A ${created.type} request is waiting for your review.`);
    return { ok: true as const, id: created.id };
  });
}

export async function decideRequest(session: Session, id: string, decision: "approved" | "rejected", note: string, expectedVersion: number) {
  if (!session.organizationId || !hasGrant(session, "requests", "review")) return { ok: false as const, error: "Forbidden" };
  if (decision !== "approved" && decision !== "rejected") return { ok: false as const, error: "Choose approve or reject." };
  if (decision === "rejected" && !note.trim()) return { ok: false as const, error: "Give a reason for the rejection." };
  return withTenant(session, async () => {
    const me = await ownEmployee(session);
    const [request] = await currentDb().select().from(internalRequests).where(eq(internalRequests.id, id)).limit(1);
    if (!request || !me || request.reviewerEmployeeId !== me || request.requesterUserId === session.userId) return { ok: false as const, error: "Forbidden" };
    if (request.status !== "submitted") return { ok: false as const, error: `This request is already ${request.status}.` };
    const [updated] = await currentDb().update(internalRequests).set({
      status: decision, decisionNote: note.trim(), decidedAt: new Date(), recordVersion: sql`${internalRequests.recordVersion} + 1`, updatedAt: new Date(),
    }).where(and(eq(internalRequests.id, id), eq(internalRequests.recordVersion, expectedVersion), eq(internalRequests.status, "submitted"))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await noteChange("request", id, decision, updated.recordVersion);
    await notifyEvent(session, "request.decided", { type: "request", id, version: updated.recordVersion }, { requesterUserId: updated.requesterUserId }, `Your ${updated.type} request was ${decision}.`);
    return { ok: true as const };
  });
}

export async function withdrawRequest(session: Session, id: string) {
  if (!session.organizationId || !hasGrant(session, "requests", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [updated] = await currentDb().update(internalRequests).set({ status: "withdrawn", recordVersion: sql`${internalRequests.recordVersion} + 1`, updatedAt: new Date() })
      .where(and(eq(internalRequests.id, id), eq(internalRequests.requesterUserId, session.userId), eq(internalRequests.status, "submitted"))).returning({ id: internalRequests.id });
    return updated ? { ok: true as const } : { ok: false as const, error: "Only a submitted request of your own can be withdrawn." };
  });
}

/** Requests the caller made or must review. */
export async function listRequests(session: Session) {
  if (!session.organizationId || !hasGrant(session, "requests", "read")) return null;
  return withTenant(session, async () => {
    const me = await ownEmployee(session);
    return currentDb().select({ request: internalRequests, reviewerName: employees.displayName }).from(internalRequests)
      .leftJoin(employees, eq(employees.id, internalRequests.reviewerEmployeeId))
      .where(or(eq(internalRequests.requesterUserId, session.userId), me ? eq(internalRequests.reviewerEmployeeId, me) : sql`false`))
      .orderBy(desc(internalRequests.createdAt)).limit(200);
  });
}

export async function getRequest(session: Session, id: string) {
  if (!session.organizationId || !hasGrant(session, "requests", "read")) return null;
  return withTenant(session, async () => {
    const me = await ownEmployee(session);
    const [row] = await currentDb().select({ request: internalRequests, reviewerName: employees.displayName }).from(internalRequests)
      .leftJoin(employees, eq(employees.id, internalRequests.reviewerEmployeeId))
      .where(and(eq(internalRequests.id, id), or(eq(internalRequests.requesterUserId, session.userId), me ? eq(internalRequests.reviewerEmployeeId, me) : sql`false`))).limit(1);
    return row ?? null;
  });
}
