import { and, eq, sql } from "drizzle-orm";
import type { Session } from "./access";
import { employees, notificationRules, notifications } from "./db/schema";
import { currentDb } from "./tenant";

export type NotifyEvent = "lead.assigned" | "task.assigned" | "lead.stage_changed" | "request.submitted" | "request.decided" | "commission.query_raised" | "commission.query_answered";

export type NotifyContext = {
  assigneeEmployeeId?: string | null;
  departmentId?: string | null;
  reviewerEmployeeId?: string | null;
  requesterUserId?: string | null;
};

async function userOfEmployee(employeeId: string | null | undefined) {
  if (!employeeId) return [];
  const [row] = await currentDb().select({ userId: employees.userId }).from(employees).where(eq(employees.id, employeeId)).limit(1);
  return row?.userId ? [row.userId] : [];
}

async function recipientsFor(recipient: string, context: NotifyContext): Promise<string[]> {
  if (recipient === "assignee") return userOfEmployee(context.assigneeEmployeeId);
  if (recipient === "reviewer") return userOfEmployee(context.reviewerEmployeeId);
  if (recipient === "requester") return context.requesterUserId ? [context.requesterUserId] : [];
  if (recipient === "department_managers") {
    if (!context.departmentId) return [];
    const rows = await currentDb().execute<{ user_id: string }>(sql`
      select distinct e.user_id from employees e
      join user_roles ur on ur.user_id = e.user_id
      join permission_grants pg on pg.role_id = ur.role_id and pg.organization_id = app_current_org() and pg.resource = 'crm.leads' and pg.action = 'assign'
      where e.department_id = ${context.departmentId} and e.user_id is not null`);
    return rows.map((row) => row.user_id);
  }
  if (recipient.startsWith("role:")) {
    const rows = await currentDb().execute<{ user_id: string }>(sql`
      select distinct ur.user_id from user_roles ur
      join roles r on r.id = ur.role_id and r.code = ${recipient.slice(5)}
      join organization_memberships m on m.user_id = ur.user_id and m.organization_id = app_current_org()`);
    return rows.map((row) => row.user_id);
  }
  return [];
}

/**
 * Sends in-app notifications for `event` to the recipients its active rules name. The actor is never notified of
 * their own action. Bodies must stay generic (a record number, not customer details): the reader may later lose access.
 * Runs inside withTenant.
 */
export async function notifyEvent(session: Session, event: NotifyEvent, record: { type: string; id: string; version: number }, context: NotifyContext, body: string) {
  const rules = await currentDb().select({ recipient: notificationRules.recipient }).from(notificationRules)
    .where(and(eq(notificationRules.event, event), eq(notificationRules.active, true)));
  const users = new Set<string>();
  for (const rule of rules) for (const userId of await recipientsFor(rule.recipient, context)) users.add(userId);
  users.delete(session.userId);
  for (const userId of users) {
    await currentDb().insert(notifications).values({
      userId,
      kind: event,
      recordType: record.type,
      recordId: record.id,
      body,
      dedupeKey: `${event}:${record.id}:${userId}:${record.version}`,
    }).onConflictDoNothing();
  }
  return users.size;
}
