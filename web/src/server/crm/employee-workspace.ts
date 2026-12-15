import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import {
  conversations,
  customers,
  departments,
  employees,
  followUps,
  leads,
  salesTargets,
  tasks,
  tickets,
} from "../db/schema";
import { currentDb, withTenant } from "../tenant";

async function actorEmployee(session: Session) {
  const [employee] = await currentDb().select().from(employees).where(eq(employees.userId, session.userId)).limit(1);
  return employee ?? null;
}

export async function employeeWorkspaceHome(session: Session) {
  if (!session.organizationId) return null;
  return withTenant(session, async () => {
    const me = await actorEmployee(session);
    if (!me) {
      return {
        employee: null,
        counts: { customers: 0, leads: 0, deals: 0, closedDeals: 0, conversations: 0, tickets: 0, tasks: 0, followUps: 0, targets: 0 },
        focus: null,
        queue: [],
      };
    }
    const [customerCount] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(customers).where(and(eq(customers.assignedEmployeeId, me.id), isNull(customers.archivedAt)));
    const [leadCount] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(leads).where(and(eq(leads.assignedEmployeeId, me.id), isNull(leads.archivedAt)));
    const [closedCount] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(leads).where(and(eq(leads.assignedEmployeeId, me.id), eq(leads.status, "won")));
    const [conversationCount] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(conversations).where(and(eq(conversations.assignedEmployeeId, me.id), isNull(conversations.archivedAt)));
    const [ticketCount] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(tickets).where(and(eq(tickets.assignedEmployeeId, me.id), isNull(tickets.archivedAt)));
    const [taskCount] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(tasks).where(and(eq(tasks.assignedEmployeeId, me.id), sql`${tasks.status} in ('open', 'in_progress')`));
    const [followUpCount] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(followUps).where(and(eq(followUps.employeeId, me.id), isNull(followUps.completedAt)));
    const [targetCount] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(salesTargets).where(eq(salesTargets.employeeId, me.id));
    const [openLeads] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(leads).where(and(eq(leads.assignedEmployeeId, me.id), eq(leads.status, "open"), isNull(leads.archivedAt)));
    const [followUpDue] = await currentDb().select({
      overdue: sql<number>`(count(*) filter (where ${followUps.scheduledOn} < current_date))::int`,
      today: sql<number>`(count(*) filter (where ${followUps.scheduledOn} = current_date))::int`,
    }).from(followUps).where(and(eq(followUps.employeeId, me.id), isNull(followUps.completedAt)));
    const [taskDue] = await currentDb().select({
      overdue: sql<number>`(count(*) filter (where ${tasks.dueOn} < current_date))::int`,
    }).from(tasks).where(and(eq(tasks.assignedEmployeeId, me.id), sql`${tasks.status} in ('open', 'in_progress')`));
    const [department] = me.departmentId
      ? await currentDb().select({ name: departments.name }).from(departments).where(eq(departments.id, me.departmentId)).limit(1)
      : [];
    const queue = await currentDb().select({
      id: followUps.id,
      scheduledOn: followUps.scheduledOn,
      method: followUps.method,
      overdue: sql<boolean>`${followUps.scheduledOn} < current_date`,
      customerName: customers.displayName,
      leadNumber: leads.businessNumber,
    }).from(followUps)
      .leftJoin(customers, eq(customers.id, followUps.customerId))
      .leftJoin(leads, eq(leads.id, followUps.leadId))
      .where(and(eq(followUps.employeeId, me.id), isNull(followUps.completedAt)))
      .orderBy(asc(followUps.scheduledOn))
      .limit(6);
    return {
      employee: me,
      focus: {
        department: department?.name ?? null,
        openLeads: openLeads?.n ?? 0,
        overdueFollowUps: followUpDue?.overdue ?? 0,
        dueTodayFollowUps: followUpDue?.today ?? 0,
        overdueTasks: taskDue?.overdue ?? 0,
      },
      queue,
      counts: {
        customers: customerCount?.n ?? 0,
        leads: leadCount?.n ?? 0,
        deals: leadCount?.n ?? 0,
        closedDeals: closedCount?.n ?? 0,
        conversations: conversationCount?.n ?? 0,
        tickets: ticketCount?.n ?? 0,
        tasks: taskCount?.n ?? 0,
        followUps: followUpCount?.n ?? 0,
        targets: targetCount?.n ?? 0,
      },
    };
  });
}

export async function myClosedDeals(session: Session) {
  if (!session.organizationId || !hasGrant(session, "crm.leads", "read")) return null;
  return withTenant(session, async () => {
    const me = await actorEmployee(session);
    if (!me) return [];
    return currentDb().select({
      lead: leads,
      customerName: customers.displayName,
    }).from(leads)
      .leftJoin(customers, eq(customers.id, leads.customerId))
      .where(and(eq(leads.assignedEmployeeId, me.id), eq(leads.status, "won")))
      .orderBy(desc(leads.updatedAt))
      .limit(100);
  });
}

export async function myPerformanceSnapshot(session: Session) {
  if (!session.organizationId) return null;
  return withTenant(session, async () => {
    const me = await actorEmployee(session);
    if (!me) return null;
    const home = await employeeWorkspaceHome(session);
    return {
      employeeId: me.id,
      displayName: me.displayName,
      periodLabel: "Current open assignments",
      metrics: home?.counts ?? {},
      note: "Weighted KPI scoring remains draft until the source policy document is approved.",
    };
  });
}
