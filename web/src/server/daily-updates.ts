import { and, eq, sql } from "drizzle-orm";
import { hasGrant, type Session } from "./access";
import { isUuid } from "./analytics/crm-activity";
import { dailyUpdates, departments, employees } from "./db/schema";
import { currentDb, withTenant } from "./tenant";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The org-timezone calendar day of `at`. Runs inside withTenant. */
async function orgDay(at: Date) {
  const [row] = await currentDb().execute<{ day: string }>(sql`
    select to_char((${at.toISOString()}::timestamptz at time zone (select reporting_timezone from organizations where id = app_current_org()))::date, 'YYYY-MM-DD') as day`);
  return row.day;
}

async function me(session: Session) {
  const [row] = await currentDb().select({ id: employees.id, departmentId: employees.departmentId }).from(employees).where(eq(employees.userId, session.userId)).limit(1);
  return row ?? null;
}

/** JD §6 end-of-day update: one per employee per org-timezone day. Submitting again the same day edits it. */
export async function submitDailyUpdate(session: Session, input: { done: string; blockers?: string; plan: string }, now = new Date()) {
  if (!session.organizationId || !hasGrant(session, "daily_updates", "write")) return { ok: false as const, error: "Forbidden" };
  const done = input.done.trim();
  const plan = input.plan.trim();
  if (!done && !plan) return { ok: false as const, error: "Write what you completed or your plan for tomorrow." };
  return withTenant(session, async () => {
    const mine = await me(session);
    if (!mine) return { ok: false as const, error: "Your account has no employee record." };
    const workDate = await orgDay(now);
    const values = { done, blockers: input.blockers?.trim() ?? "", plan, updatedAt: new Date() };
    await currentDb().insert(dailyUpdates).values({ employeeId: mine.id, workDate, ...values })
      .onConflictDoUpdate({ target: [dailyUpdates.organizationId, dailyUpdates.employeeId, dailyUpdates.workDate], set: values });
    return { ok: true as const, workDate };
  });
}

export async function myDailyUpdate(session: Session, now = new Date()) {
  if (!session.organizationId || !hasGrant(session, "daily_updates", "write")) return null;
  return withTenant(session, async () => {
    const workDate = await orgDay(now);
    const mine = await me(session);
    const [row] = mine ? await currentDb().select().from(dailyUpdates).where(and(eq(dailyUpdates.employeeId, mine.id), eq(dailyUpdates.workDate, workDate))).limit(1) : [];
    return { workDate, update: row ?? null, hasEmployee: Boolean(mine) };
  });
}

/**
 * A reviewer's view of one day: updates from their department (any department with daily_updates:tenant) and who is
 * missing. Missing = employees with an active user account and no update that day.
 */
export async function teamDailyUpdates(session: Session, query: { date?: string; departmentId?: string } = {}, now = new Date()) {
  if (!session.organizationId || !hasGrant(session, "daily_updates", "review")) return null;
  return withTenant(session, async () => {
    const workDate = query.date && DATE.test(query.date) ? query.date : await orgDay(now);
    const tenant = hasGrant(session, "daily_updates", "tenant");
    const mine = await me(session);
    const departmentId = tenant ? (isUuid(query.departmentId) ? query.departmentId! : null) : mine?.departmentId ?? null;
    if (!tenant && !departmentId) return { workDate, departmentId, departments: [], updates: [], missing: [] };
    const people = await currentDb().execute<{ id: string; name: string; department: string | null }>(sql`
      select e.id, e.display_name as name, d.name as department from employees e
      join users u on u.id = e.user_id and u.active
      left join departments d on d.id = e.department_id
      where not e.confidential ${departmentId ? sql`and e.department_id = ${departmentId}` : sql``}
      order by e.display_name`);
    const updates = await currentDb().select({ update: dailyUpdates, name: employees.displayName }).from(dailyUpdates)
      .innerJoin(employees, eq(employees.id, dailyUpdates.employeeId))
      .where(and(eq(dailyUpdates.workDate, workDate), departmentId ? eq(employees.departmentId, departmentId) : undefined))
      .orderBy(employees.displayName);
    const submitted = new Set(updates.map((row) => row.update.employeeId));
    return {
      workDate,
      departmentId,
      departments: tenant ? await currentDb().select({ id: departments.id, name: departments.name }).from(departments).orderBy(departments.name) : [],
      updates,
      missing: [...people].filter((person) => !submitted.has(person.id)),
    };
  });
}
