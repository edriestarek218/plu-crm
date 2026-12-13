import { and, asc, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { customFields, getCustomer } from "./customers";
import { getLead } from "./leads";
import { createTask } from "./work";
import {
  customerActivities,
  customers,
  employees,
  internalNotes,
  notifications,
  ticketCategories,
  ticketConversationLinks,
  ticketCounters,
  ticketEvents,
  ticketPriorities,
  tickets,
  ticketStatuses,
} from "../db/schema";
import { finishIdempotency, noteChange, reserveIdempotency } from "../ops/changes";
import { currentDb, withTenant } from "../tenant";

const PAGE = 25;

async function actorEmployee(session: Session) {
  const [employee] = await currentDb().select().from(employees).where(eq(employees.userId, session.userId)).limit(1);
  return employee ?? null;
}

export async function ticketScope(session: Session) {
  if (hasGrant(session, "crm.tickets", "tenant")) return undefined;
  const employee = await actorEmployee(session);
  if (!employee) return sql`false`;
  if (hasGrant(session, "crm.tickets", "department") && employee.departmentId) {
    return or(eq(tickets.assignedEmployeeId, employee.id), eq(tickets.departmentId, employee.departmentId));
  }
  return eq(tickets.assignedEmployeeId, employee.id);
}

function canRead(session: Session) {
  return Boolean(session.organizationId) && hasGrant(session, "crm.tickets", "read");
}

async function nextTicketNumber(organizationId: string) {
  await currentDb().insert(ticketCounters).values({ organizationId, nextValue: 1 }).onConflictDoUpdate({
    target: ticketCounters.organizationId,
    set: { nextValue: sql`${ticketCounters.nextValue} + 1` },
  });
  const [row] = await currentDb().select().from(ticketCounters).where(eq(ticketCounters.organizationId, organizationId)).limit(1);
  return `TK-${String(row?.nextValue ?? 1).padStart(5, "0")}`;
}

async function notify(session: Session, employeeId: string | null, kind: string, recordId: string, body: string, version: number) {
  if (!employeeId) return;
  const [employee] = await currentDb().select({ userId: employees.userId }).from(employees).where(eq(employees.id, employeeId)).limit(1);
  if (!employee?.userId || employee.userId === session.userId) return;
  await currentDb().insert(notifications).values({
    userId: employee.userId,
    kind,
    recordType: "ticket",
    recordId,
    body,
    dedupeKey: `${kind}:${recordId}:${employee.userId}:${version}`,
  }).onConflictDoNothing();
}

export async function ticketCatalog(session: Session) {
  if (!canRead(session)) return null;
  return withTenant(session, async () => ({
    categories: await currentDb().select().from(ticketCategories).orderBy(asc(ticketCategories.sortOrder)),
    statuses: await currentDb().select().from(ticketStatuses).orderBy(asc(ticketStatuses.sortOrder)),
    priorities: await currentDb().select().from(ticketPriorities).orderBy(asc(ticketPriorities.sortOrder)),
    employees: await currentDb().select({ id: employees.id, displayName: employees.displayName }).from(employees).orderBy(asc(employees.displayName)),
  }));
}

export async function createTicket(session: Session, input: { subject: string; description?: string; customerId?: string; conversationId?: string; leadId?: string; categoryId?: string; priority?: string; departmentId?: string; dueOn?: string; idempotencyKey?: string }) {
  if (!session.organizationId || !hasGrant(session, "crm.tickets", "write")) return { ok: false as const, error: "Forbidden" };
  const subject = input.subject.trim();
  if (!subject) return { ok: false as const, error: "Enter a subject." };
  return withTenant(session, async () => {
    if (input.customerId) {
      const allowed = await getCustomer(session, input.customerId);
      if (!allowed) return { ok: false as const, error: "Choose a customer you can access." };
    }
    if (input.leadId) {
      const lead = await getLead(session, input.leadId);
      if (!lead) return { ok: false as const, error: "Choose a lead you can access." };
    }
    const reserved = await reserveIdempotency(session, "ticket.create", input.idempotencyKey, `${subject}|${input.customerId ?? ""}`);
    if (!reserved.fresh) {
      if (reserved.conflict || !reserved.recordId) return { ok: false as const, error: "This ticket request was already submitted with different details." };
      const [prior] = await currentDb().select().from(tickets).where(eq(tickets.id, reserved.recordId)).limit(1);
      return { ok: true as const, id: reserved.recordId, ticketNumber: prior?.ticketNumber ?? "" };
    }
    const ticketNumber = await nextTicketNumber(session.organizationId!);
    const [created] = await currentDb().insert(tickets).values({
      ticketNumber,
      subject,
      description: input.description?.trim() ?? "",
      customerId: input.customerId || null,
      conversationId: input.conversationId || null,
      leadId: input.leadId || null,
      categoryId: input.categoryId || null,
      priority: input.priority || "normal",
      departmentId: input.departmentId || null,
      dueOn: input.dueOn || null,
      createdBy: session.userId,
    }).returning();
    if (input.conversationId) {
      await currentDb().insert(ticketConversationLinks).values({ ticketId: created.id, conversationId: input.conversationId }).onConflictDoNothing();
    }
    await finishIdempotency(session, "ticket.create", input.idempotencyKey, created.id);
    await noteChange("ticket", created.id, "created", 1);
    await currentDb().insert(ticketEvents).values({ ticketId: created.id, kind: "status", toValue: "new", actorId: session.userId, reason: "Created" });
    if (created.customerId) {
      await currentDb().insert(customerActivities).values({ customerId: created.customerId, kind: "system", eventType: "ticket.created", body: created.ticketNumber, actorId: session.userId });
    }
    return { ok: true as const, id: created.id, ticketNumber: created.ticketNumber };
  });
}

export async function listTickets(session: Session, query: { q?: string; view?: string; status?: string; priority?: string; category?: string; department?: string; assigned?: string; page?: number }) {
  if (!canRead(session)) return null;
  return withTenant(session, async () => {
    const visible = await ticketScope(session);
    const filters = [isNull(tickets.archivedAt)];
    if (visible) filters.push(visible);
    const view = query.view || "all";
    if (view === "mine") {
      const employee = await actorEmployee(session);
      if (!employee) filters.push(sql`false`);
      else filters.push(eq(tickets.assignedEmployeeId, employee.id));
    }
    if (view === "unassigned") filters.push(isNull(tickets.assignedEmployeeId));
    if (view === "open") filters.push(sql`${tickets.status} not in ('resolved', 'closed')`);
    if (view === "overdue") filters.push(sql`${tickets.dueOn} < current_date and ${tickets.status} not in ('resolved', 'closed')`);
    if (view === "resolved") filters.push(eq(tickets.status, "resolved"));
    if (query.status) filters.push(eq(tickets.status, query.status));
    if (query.priority) filters.push(eq(tickets.priority, query.priority));
    if (query.category) filters.push(eq(tickets.categoryId, query.category));
    if (query.department) filters.push(eq(tickets.departmentId, query.department));
    if (query.assigned) filters.push(eq(tickets.assignedEmployeeId, query.assigned));
    if (query.q?.trim()) {
      const pattern = `%${query.q.trim()}%`;
      filters.push(or(ilike(tickets.subject, pattern), ilike(tickets.ticketNumber, pattern), ilike(customers.displayName, pattern))!);
    }
    const where = and(...filters);
    const page = Math.max(1, query.page ?? 1);
    const rows = await currentDb().select({ ticket: tickets, customerName: customers.displayName })
      .from(tickets)
      .leftJoin(customers, eq(customers.id, tickets.customerId))
      .where(where)
      .orderBy(desc(tickets.updatedAt))
      .limit(PAGE)
      .offset((page - 1) * PAGE);
    const [count] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(tickets).leftJoin(customers, eq(customers.id, tickets.customerId)).where(where);
    const counts = await currentDb().select({ status: tickets.status, n: sql<number>`count(*)::int` }).from(tickets).where(and(isNull(tickets.archivedAt), visible)).groupBy(tickets.status);
    return { rows, page, total: count?.n ?? 0, pageCount: Math.max(1, Math.ceil((count?.n ?? 0) / PAGE)), counts };
  });
}

export async function ticketBoard(session: Session, take: Record<string, number> = {}) {
  if (!canRead(session)) return null;
  return withTenant(session, async () => {
    const visible = await ticketScope(session);
    const statuses = await currentDb().select().from(ticketStatuses).where(eq(ticketStatuses.enabled, true)).orderBy(asc(ticketStatuses.sortOrder));
    const counts = await currentDb().select({ status: tickets.status, n: sql<number>`count(*)::int` }).from(tickets).where(and(isNull(tickets.archivedAt), visible)).groupBy(tickets.status);
    const rows: { ticket: typeof tickets.$inferSelect; customerName: string | null; shownLimit: number }[] = [];
    for (const status of statuses) {
      const limit = Math.min(500, Math.max(25, take[status.key] ?? 25));
      const batch = await currentDb().select({ ticket: tickets, customerName: customers.displayName }).from(tickets)
        .leftJoin(customers, eq(customers.id, tickets.customerId))
        .where(and(isNull(tickets.archivedAt), eq(tickets.status, status.key), visible))
        .orderBy(desc(tickets.updatedAt))
        .limit(limit);
      rows.push(...batch.map((row) => ({ ...row, shownLimit: limit })));
    }
    return { statuses, counts, rows };
  });
}

export async function getTicket(session: Session, id: string) {
  if (!canRead(session)) return null;
  return withTenant(session, async () => {
    const visible = await ticketScope(session);
    const [row] = await currentDb().select({ ticket: tickets, customerName: customers.displayName }).from(tickets)
      .leftJoin(customers, eq(customers.id, tickets.customerId))
      .where(and(eq(tickets.id, id), visible))
      .limit(1);
    if (!row) return null;
    const events = await currentDb().select().from(ticketEvents).where(eq(ticketEvents.ticketId, id)).orderBy(desc(ticketEvents.createdAt));
    const notes = hasGrant(session, "crm.notes", "read")
      ? await currentDb().select().from(internalNotes).where(eq(internalNotes.ticketId, id)).orderBy(desc(internalNotes.createdAt))
      : [];
    const links = await currentDb().select().from(ticketConversationLinks).where(eq(ticketConversationLinks.ticketId, id));
    const custom = await customFields(session, "ticket", id);
    return { ...row, events, notes, links, custom };
  });
}

export async function updateTicket(session: Session, id: string, input: { priority?: string; status?: string; summary?: string; reason?: string; assignedEmployeeId?: string; version: number; dueOn?: string }) {
  if (!hasGrant(session, "crm.tickets", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const visible = await ticketScope(session);
    const [current] = await currentDb().select().from(tickets).where(and(eq(tickets.id, id), visible)).limit(1);
    if (!current) return { ok: false as const, error: "Forbidden" };
    const patch: Partial<typeof tickets.$inferInsert> = { updatedAt: new Date(), assignmentVersion: current.assignmentVersion + 1 };
    if (input.priority && input.priority !== current.priority) {
      const [priority] = await currentDb().select().from(ticketPriorities).where(and(eq(ticketPriorities.key, input.priority), eq(ticketPriorities.enabled, true))).limit(1);
      if (!priority) return { ok: false as const, error: "That priority is not available." };
      patch.priority = input.priority;
    }
    if (input.status && input.status !== current.status) {
      const [status] = await currentDb().select().from(ticketStatuses).where(and(eq(ticketStatuses.key, input.status), eq(ticketStatuses.enabled, true))).limit(1);
      if (!status) return { ok: false as const, error: "That status is not available." };
      if ((status.kind === "resolved" || status.kind === "closed") && !hasGrant(session, "crm.tickets", "resolve")) return { ok: false as const, error: "Forbidden" };
      if (status.requiresSummary && !input.summary?.trim()) return { ok: false as const, error: "Enter a resolution summary." };
      if (status.key === "reopened" && !input.reason?.trim()) return { ok: false as const, error: "Enter a reason for reopening." };
      patch.status = input.status;
      patch.resolutionSummary = input.summary?.trim() || current.resolutionSummary;
      patch.reopenReason = status.key === "reopened" ? input.reason!.trim() : current.reopenReason;
      patch.resolvedAt = status.kind === "resolved" ? new Date() : current.resolvedAt;
      patch.closedAt = status.kind === "closed" ? new Date() : current.closedAt;
    }
    if (input.assignedEmployeeId !== undefined && input.assignedEmployeeId !== (current.assignedEmployeeId ?? "")) {
      const me = await actorEmployee(session);
      const claimingSelf = Boolean(me && input.assignedEmployeeId === me.id);
      if (!claimingSelf && !hasGrant(session, "crm.tickets", "assign")) return { ok: false as const, error: "Forbidden" };
      patch.assignedEmployeeId = input.assignedEmployeeId || null;
    }
    if (input.dueOn !== undefined) patch.dueOn = input.dueOn || null;
    const [updated] = await currentDb().update(tickets).set(patch).where(and(eq(tickets.id, id), eq(tickets.assignmentVersion, input.version))).returning();
    if (!updated) return { ok: false as const, error: "Someone else updated this ticket. Refresh and try again." };
    if (patch.status) {
      await currentDb().insert(ticketEvents).values({ ticketId: id, kind: "status", fromValue: current.status, toValue: patch.status, actorId: session.userId, reason: input.summary || input.reason || "Status changed" });
      if (current.customerId) await currentDb().insert(customerActivities).values({ customerId: current.customerId, kind: "system", eventType: "ticket.status", body: `${current.ticketNumber}: ${current.status} to ${patch.status}`, actorId: session.userId });
      await notify(session, updated.assignedEmployeeId, "ticket.status", id, updated.ticketNumber, updated.assignmentVersion);
    }
    if (patch.priority) await currentDb().insert(ticketEvents).values({ ticketId: id, kind: "priority", fromValue: current.priority, toValue: patch.priority, actorId: session.userId, reason: "Priority changed" });
    if (patch.assignedEmployeeId !== undefined) {
      await currentDb().insert(ticketEvents).values({ ticketId: id, kind: "assignment", fromEmployeeId: current.assignedEmployeeId, toEmployeeId: patch.assignedEmployeeId, actorId: session.userId, reason: "Assignment changed" });
      await notify(session, patch.assignedEmployeeId ?? null, "ticket.assigned", id, updated.ticketNumber, updated.assignmentVersion);
    }
    await noteChange("ticket", id, patch.status ? "status" : "updated", updated.assignmentVersion);
    return { ok: true as const };
  });
}

export async function addInternalNote(session: Session, input: { body: string; customerId?: string; leadId?: string; conversationId?: string; ticketId?: string }) {
  if (!hasGrant(session, "crm.notes", "write")) return { ok: false as const, error: "Forbidden" };
  const body = input.body.trim();
  if (!body) return { ok: false as const, error: "Enter a note." };
  return withTenant(session, async () => {
    if (input.ticketId) {
      const ticket = await getTicket(session, input.ticketId);
      if (!ticket) return { ok: false as const, error: "Forbidden" };
    }
    await currentDb().insert(internalNotes).values({
      body,
      customerId: input.customerId || null,
      leadId: input.leadId || null,
      conversationId: input.conversationId || null,
      ticketId: input.ticketId || null,
      actorId: session.userId,
    });
    const customerId = input.customerId;
    if (customerId) await currentDb().insert(customerActivities).values({ customerId, kind: "note", eventType: "note.added", body: "Internal note added.", actorId: session.userId });
    return { ok: true as const };
  });
}

export async function linkTicketConversation(session: Session, ticketId: string, conversationId: string) {
  if (!hasGrant(session, "crm.tickets", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const ticket = await getTicket(session, ticketId);
    if (!ticket) return { ok: false as const, error: "Forbidden" };
    await currentDb().insert(ticketConversationLinks).values({ ticketId, conversationId }).onConflictDoNothing();
    return { ok: true as const };
  });
}

export async function ticketsForCustomer(session: Session, customerId: string) {
  if (!canRead(session)) return [];
  return withTenant(session, async () => {
    const visible = await ticketScope(session);
    return currentDb().select().from(tickets).where(and(eq(tickets.customerId, customerId), visible)).orderBy(desc(tickets.updatedAt));
  });
}

export async function notesForCustomer(session: Session, customerId: string) {
  if (!hasGrant(session, "crm.notes", "read")) return [];
  return withTenant(session, () => currentDb().select().from(internalNotes).where(eq(internalNotes.customerId, customerId)).orderBy(desc(internalNotes.createdAt)));
}

export async function ticketMetrics(session: Session) {
  if (!canRead(session)) return null;
  return withTenant(session, async () => {
    const visible = await ticketScope(session);
    const employee = await actorEmployee(session);
    const [row] = await currentDb().select({
      open: sql<number>`count(*) filter (where ${tickets.status} not in ('resolved', 'closed'))::int`,
      mine: sql<number>`count(*) filter (where ${tickets.assignedEmployeeId} = ${employee?.id ?? "00000000-0000-0000-0000-000000000000"})::int`,
      overdue: sql<number>`count(*) filter (where ${tickets.dueOn} < current_date and ${tickets.status} not in ('resolved', 'closed'))::int`,
      resolved: sql<number>`count(*) filter (where ${tickets.status} = 'resolved')::int`,
      reopened: sql<number>`count(*) filter (where ${tickets.status} = 'reopened')::int`,
    }).from(tickets).where(and(isNull(tickets.archivedAt), visible));
    const byStatus = await currentDb().select({ status: tickets.status, n: sql<number>`count(*)::int` }).from(tickets).where(and(isNull(tickets.archivedAt), visible)).groupBy(tickets.status);
    const byPriority = await currentDb().select({ priority: tickets.priority, n: sql<number>`count(*)::int` }).from(tickets).where(and(isNull(tickets.archivedAt), visible)).groupBy(tickets.priority);
    return { open: row?.open ?? 0, mine: row?.mine ?? 0, overdue: row?.overdue ?? 0, resolved: row?.resolved ?? 0, reopened: row?.reopened ?? 0, byStatus, byPriority };
  });
}

export async function createTicketTask(session: Session, ticketId: string, title: string) {
  const ticket = await getTicket(session, ticketId);
  if (!ticket) return { ok: false as const, error: "Forbidden" };
  return createTask(session, { title, customerId: ticket.ticket.customerId ?? undefined, leadId: ticket.ticket.leadId ?? undefined });
}

export async function findTicketByNumber(number: string) {
  if (!number) return [];
  return currentDb().select().from(tickets).where(eq(tickets.ticketNumber, number));
}
