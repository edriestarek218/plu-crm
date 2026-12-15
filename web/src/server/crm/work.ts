import { and, asc, desc, eq, isNull, or, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { customerActivities, customers, employees, followUps, leads, tasks } from "../db/schema";
import { finishIdempotency, noteChange, reserveIdempotency } from "../ops/changes";
import { currentDb, withTenant } from "../tenant";
import { getCustomer } from "./customers";
import { canAssignTo, leadVisible, reportingDate } from "./leads";

async function actorEmployee(session: Session) {
  const [employee] = await currentDb().select().from(employees).where(eq(employees.userId, session.userId)).limit(1);
  return employee ?? null;
}

export async function taskScope(session: Session) {
  if (hasGrant(session, "crm.tasks", "assign") && hasGrant(session, "crm.leads", "tenant")) return undefined;
  if (hasGrant(session, "crm.leads", "tenant")) return undefined;
  const employee = await actorEmployee(session);
  if (!employee) return sql`false`;
  return or(eq(tasks.assignedEmployeeId, employee.id), eq(leads.assignedEmployeeId, employee.id));
}

export async function createTask(session: Session, input: { title: string; description?: string; customerId?: string; leadId?: string; assignedEmployeeId?: string; dueOn?: string; priority?: string; notes?: string; idempotencyKey?: string }) {
  if (!session.organizationId || !hasGrant(session, "crm.tasks", "write")) return { ok: false as const, error: "Forbidden" };
  const title = input.title.trim();
  if (!title) return { ok: false as const, error: "Enter a task title." };
  if (!input.customerId && !input.leadId) return { ok: false as const, error: "Link the task to a customer or a lead." };
  return withTenant(session, async () => {
    if (!(await canAssignTo(session, "crm.tasks", input.assignedEmployeeId))) return { ok: false as const, error: "Forbidden" };
    let customerId = input.customerId || null;
    if (input.leadId) {
      const visible = await leadVisible(session);
      const [lead] = await currentDb().select().from(leads).where(and(eq(leads.id, input.leadId), visible)).limit(1);
      if (!lead) return { ok: false as const, error: "The lead was not found." };
      if (customerId && customerId !== lead.customerId) return { ok: false as const, error: "The lead belongs to a different customer." };
      customerId = lead.customerId;
    } else if (customerId) {
      const allowed = await getCustomer(session, customerId);
      if (!allowed) return { ok: false as const, error: "The customer was not found." };
    }
    const reserved = await reserveIdempotency(session, "task.create", input.idempotencyKey, `${title}|${input.leadId ?? ""}|${input.customerId ?? ""}`);
    if (!reserved.fresh) {
      if (reserved.conflict || !reserved.recordId) return { ok: false as const, error: "This task request was already submitted with different details." };
      return { ok: true as const, id: reserved.recordId };
    }
    const [created] = await currentDb().insert(tasks).values({
      title,
      description: input.description?.trim() ?? "",
      customerId,
      leadId: input.leadId || null,
      assignedEmployeeId: input.assignedEmployeeId || null,
      dueOn: input.dueOn || null,
      priority: input.priority === "high" || input.priority === "low" ? input.priority : "normal",
      notes: input.notes?.trim() ?? "",
      createdBy: session.userId,
    }).returning();
    await finishIdempotency(session, "task.create", input.idempotencyKey, created.id);
    await noteChange("task", created.id, "created", 1);
    if (customerId) {
      await currentDb().insert(customerActivities).values({ customerId, leadId: input.leadId || null, taskId: created.id, kind: "system", eventType: "task.created", body: title, actorId: session.userId });
    }
    return { ok: true as const, id: created.id };
  });
}

export async function completeTask(session: Session, id: string, expectedVersion: number) {
  if (!hasGrant(session, "crm.tasks", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const employee = await actorEmployee(session);
    const visible = hasGrant(session, "crm.leads", "tenant") || hasGrant(session, "crm.tasks", "assign")
      ? undefined
      : employee
        ? eq(tasks.assignedEmployeeId, employee.id)
        : sql`false`;
    const [task] = await currentDb().update(tasks).set({ status: "done", completedAt: new Date(), recordVersion: sql`${tasks.recordVersion} + 1`, updatedAt: new Date() }).where(and(eq(tasks.id, id), eq(tasks.status, "open"), eq(tasks.recordVersion, expectedVersion), visible)).returning();
    if (!task) return { ok: false as const, error: "Forbidden" };
    if (task.customerId) {
      await currentDb().insert(customerActivities).values({ customerId: task.customerId, leadId: task.leadId, taskId: task.id, kind: "system", eventType: "task.completed", body: task.title, actorId: session.userId });
    }
    return { ok: true as const };
  });
}

export async function listTasks(session: Session, query: { view?: string; assigned?: string; page?: number }) {
  if (!session.organizationId || !hasGrant(session, "crm.tasks", "read")) return null;
  return withTenant(session, async () => {
    const today = await reportingDate();
    const employee = await actorEmployee(session);
    const page = Math.max(1, query.page ?? 1);
    const filters = [isNull(tasks.archivedAt)];
    const scope = await taskScope(session);
    if (scope) filters.push(scope);
    if (query.assigned && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(query.assigned)) filters.push(eq(tasks.assignedEmployeeId, query.assigned));
    if (query.view === "mine" && employee) filters.push(eq(tasks.assignedEmployeeId, employee.id));
    if (query.view === "today") filters.push(eq(tasks.dueOn, today));
    if (query.view === "upcoming") filters.push(sql`${tasks.dueOn} > ${today}::date and ${tasks.status} = 'open'`);
    if (query.view === "overdue") filters.push(sql`${tasks.dueOn} < ${today}::date and ${tasks.status} = 'open'`);
    if (query.view === "done") filters.push(eq(tasks.status, "done"));
    if (!query.view || query.view === "open" || query.view === "mine" || query.view === "today") {
      if (query.view !== "done") filters.push(eq(tasks.status, "open"));
    }
    const where = and(...filters);
    const rows = await currentDb().select({ task: tasks, customerName: customers.displayName, leadTitle: leads.title })
      .from(tasks)
      .leftJoin(customers, eq(customers.id, tasks.customerId))
      .leftJoin(leads, eq(leads.id, tasks.leadId))
      .where(where)
      .orderBy(asc(tasks.dueOn))
      .limit(25)
      .offset((page - 1) * 25);
    const [count] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(tasks).leftJoin(leads, eq(leads.id, tasks.leadId)).where(where);
    return { rows, today, page, total: count?.n ?? 0, pageCount: Math.max(1, Math.ceil((count?.n ?? 0) / PAGE)) };
  });
}

const PAGE = 25;

export async function followUpScope(session: Session) {
  if (hasGrant(session, "crm.leads", "tenant")) return undefined;
  const employee = await actorEmployee(session);
  if (!employee) return sql`false`;
  return or(eq(followUps.employeeId, employee.id), eq(leads.assignedEmployeeId, employee.id));
}

export async function tasksForCustomer(session: Session, customerId: string) {
  if (!hasGrant(session, "crm.tasks", "read")) return [];
  return withTenant(session, async () => {
    const scope = await taskScope(session);
    return currentDb().select({ task: tasks }).from(tasks).leftJoin(leads, eq(leads.id, tasks.leadId)).where(and(eq(tasks.customerId, customerId), isNull(tasks.archivedAt), scope)).orderBy(desc(tasks.createdAt)).then((rows) => rows.map((row) => row.task));
  });
}

export async function tasksForLead(session: Session, leadId: string) {
  if (!hasGrant(session, "crm.tasks", "read")) return [];
  return withTenant(session, async () => {
    const scope = await taskScope(session);
    return currentDb().select({ task: tasks }).from(tasks).leftJoin(leads, eq(leads.id, tasks.leadId)).where(and(eq(tasks.leadId, leadId), isNull(tasks.archivedAt), scope)).orderBy(desc(tasks.createdAt)).then((rows) => rows.map((row) => row.task));
  });
}

export async function recordFollowUp(session: Session, input: { leadId?: string; customerId?: string; scheduledOn: string; method?: string; outcome?: string; body?: string; nextOn?: string; employeeId?: string }) {
  if (!session.organizationId || !hasGrant(session, "crm.followups", "write")) return { ok: false as const, error: "Forbidden" };
  if (!input.scheduledOn) return { ok: false as const, error: "Enter the follow-up date." };
  if (!input.leadId && !input.customerId) return { ok: false as const, error: "Link the follow-up to a lead or a customer." };
  return withTenant(session, async () => {
    let customerId = input.customerId || null;
    if (input.leadId) {
      const visible = await leadVisible(session);
      const [lead] = await currentDb().select().from(leads).where(and(eq(leads.id, input.leadId), visible)).limit(1);
      if (!lead) return { ok: false as const, error: "The lead was not found." };
      customerId = lead.customerId;
    } else if (customerId) {
      const allowed = await getCustomer(session, customerId);
      if (!allowed) return { ok: false as const, error: "The customer was not found." };
    }
    const [created] = await currentDb().insert(followUps).values({
      leadId: input.leadId || null,
      customerId,
      employeeId: input.employeeId || null,
      scheduledOn: input.scheduledOn,
      method: input.method?.trim() ?? "",
      outcome: input.outcome?.trim() ?? "",
      body: input.body?.trim() ?? "",
      nextOn: input.nextOn || null,
      completedAt: input.outcome?.trim() ? new Date() : null,
      createdBy: session.userId,
    }).returning();
    if (input.nextOn && input.leadId) {
      await currentDb().update(leads).set({ nextFollowUp: input.nextOn, updatedAt: new Date() }).where(eq(leads.id, input.leadId));
    }
    if (customerId) {
      await currentDb().insert(customerActivities).values({ customerId, leadId: input.leadId || null, followUpId: created.id, kind: "system", eventType: "followup.recorded", body: input.body?.trim() ?? input.method ?? "", actorId: session.userId });
    }
    return { ok: true as const, id: created.id };
  });
}

export async function listFollowUps(session: Session, query: { view?: string; page?: number }) {
  if (!session.organizationId || !hasGrant(session, "crm.followups", "read")) return null;
  return withTenant(session, async () => {
    const today = await reportingDate();
    const page = Math.max(1, query.page ?? 1);
    const filters = [];
    const scope = await followUpScope(session);
    if (scope) filters.push(scope);
    if (!hasGrant(session, "crm.leads", "tenant")) {
      const employee = await actorEmployee(session);
      if (!employee) return { rows: [], today, page, total: 0, pageCount: 1 };
    }
    if (query.view === "queue") filters.push(sql`${followUps.completedAt} is null`);
    if (query.view === "history") filters.push(sql`${followUps.completedAt} is not null`);
    const where = filters.length ? and(...filters) : undefined;
    const rows = await currentDb().select({ followUp: followUps, customerName: customers.displayName, leadTitle: leads.title, businessNumber: leads.businessNumber })
      .from(followUps)
      .leftJoin(customers, eq(customers.id, followUps.customerId))
      .leftJoin(leads, eq(leads.id, followUps.leadId))
      .where(where)
      .orderBy(desc(followUps.createdAt))
      .limit(25)
      .offset((page - 1) * 25);
    const [count] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(followUps).leftJoin(leads, eq(leads.id, followUps.leadId)).where(where);
    return { rows, today, page, total: count?.n ?? 0, pageCount: Math.max(1, Math.ceil((count?.n ?? 0) / 25)) };
  });
}

export async function followUpsForCustomer(session: Session, customerId: string) {
  if (!hasGrant(session, "crm.followups", "read")) return [];
  return withTenant(session, async () => {
    const scope = await followUpScope(session);
    return currentDb().select({ followUp: followUps }).from(followUps).leftJoin(leads, eq(leads.id, followUps.leadId)).where(and(eq(followUps.customerId, customerId), scope)).orderBy(desc(followUps.createdAt)).then((rows) => rows.map((row) => row.followUp));
  });
}

export async function followUpsForLead(session: Session, leadId: string) {
  if (!hasGrant(session, "crm.followups", "read")) return [];
  return withTenant(session, async () => {
    const scope = await followUpScope(session);
    return currentDb().select({ followUp: followUps }).from(followUps).leftJoin(leads, eq(leads.id, followUps.leadId)).where(and(eq(followUps.leadId, leadId), scope)).orderBy(desc(followUps.createdAt)).then((rows) => rows.map((row) => row.followUp));
  });
}

/** Current user's own tasks and follow-ups, grouped for the My Work workspace. Reuses existing tables and scopes. */
export async function myWork(session: Session) {
  const canTasks = hasGrant(session, "crm.tasks", "read");
  const canFollowUps = hasGrant(session, "crm.followups", "read");
  if (!session.organizationId || (!canTasks && !canFollowUps)) return null;
  return withTenant(session, async () => {
    const today = await reportingDate();
    const employee = await actorEmployee(session);
    const result = {
      today, canTasks, canFollowUps, hasEmployee: Boolean(employee),
      overdue: [] as TaskRow[], dueToday: [] as TaskRow[], upcoming: [] as TaskRow[], completed: [] as TaskRow[],
      queue: [] as FollowUpRow[], attempts: [] as FollowUpRow[],
    };
    if (!employee) return result;
    if (canTasks) {
      const scope = await taskScope(session);
      const base = () => currentDb().select({ task: tasks, customerName: customers.displayName, leadTitle: leads.title })
        .from(tasks)
        .leftJoin(customers, eq(customers.id, tasks.customerId))
        .leftJoin(leads, eq(leads.id, tasks.leadId));
      const mine = and(isNull(tasks.archivedAt), eq(tasks.assignedEmployeeId, employee.id), scope);
      const open = await base().where(and(mine, eq(tasks.status, "open"))).orderBy(sql`${tasks.dueOn} asc nulls last`, desc(tasks.createdAt)).limit(200);
      for (const row of open) {
        const due = row.task.dueOn;
        if (due && due < today) result.overdue.push(row);
        else if (due === today) result.dueToday.push(row);
        else result.upcoming.push(row);
      }
      result.completed = await base().where(and(mine, eq(tasks.status, "done"))).orderBy(desc(tasks.completedAt)).limit(8);
    }
    if (canFollowUps) {
      const scope = await followUpScope(session);
      const base = () => currentDb().select({ followUp: followUps, customerName: customers.displayName, leadTitle: leads.title, businessNumber: leads.businessNumber })
        .from(followUps)
        .leftJoin(customers, eq(customers.id, followUps.customerId))
        .leftJoin(leads, eq(leads.id, followUps.leadId));
      const mine = and(or(eq(followUps.employeeId, employee.id), eq(leads.assignedEmployeeId, employee.id)), scope);
      result.queue = await base().where(and(mine, sql`${followUps.completedAt} is null`)).orderBy(asc(followUps.scheduledOn)).limit(50);
      result.attempts = await base().where(and(mine, sql`${followUps.completedAt} is not null`)).orderBy(desc(followUps.completedAt)).limit(8);
    }
    return result;
  });
}

type TaskRow = { task: typeof tasks.$inferSelect; customerName: string | null; leadTitle: string | null };
type FollowUpRow = { followUp: typeof followUps.$inferSelect; customerName: string | null; leadTitle: string | null; businessNumber: string | null };

export async function taskCounts(session: Session) {
  if (!hasGrant(session, "crm.tasks", "read")) return null;
  return withTenant(session, async () => {
    const today = await reportingDate();
    const scope = await taskScope(session);
    const where = and(isNull(tasks.archivedAt), eq(tasks.status, "open"), scope);
    const [row] = await currentDb().select({
      open: sql<number>`count(*)::int`,
      overdue: sql<number>`count(*) filter (where ${tasks.dueOn} < ${today}::date)::int`,
    }).from(tasks).leftJoin(leads, eq(leads.id, tasks.leadId)).where(where);
    const followScope = await followUpScope(session);
    const [upcoming] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(followUps).leftJoin(leads, eq(leads.id, followUps.leadId)).where(and(sql`${followUps.completedAt} is null`, sql`${followUps.scheduledOn} >= ${today}::date`, sql`${followUps.scheduledOn} <= ${today}::date + 7`, followScope));
    return { open: row?.open ?? 0, overdue: row?.overdue ?? 0, upcoming: upcoming?.n ?? 0, today };
  });
}
