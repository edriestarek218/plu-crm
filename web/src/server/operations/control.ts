import { and, desc, eq, ne, or, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { auditEvents, departments, employees, eventDateChanges, leads, operationalHandovers, operationalIncidents, tasks } from "../db/schema";
import { CONFLICT, noteChange } from "../ops/changes";
import { countsAsException, dateChangeStatus, incidentCap } from "../performance/scoring";
import { currentDb, withTenant } from "../tenant";

export const INCIDENT_TYPES = ["Date / Calendar Control", "Readiness / Handover", "Execution Error", "Client Communication", "Payment / Financial Control", "Other"] as const;
export const SEVERITIES = ["Minor", "Major", "Critical"] as const;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function yesNo(value: string | undefined) {
  if (value === "yes") return true;
  if (value === "no") return false;
  return null;
}

async function actor(session: Session) {
  const [row] = await currentDb().select().from(employees).where(eq(employees.userId, session.userId)).limit(1);
  return row ?? null;
}

async function incidentScope(session: Session) {
  if (hasGrant(session, "operations.incidents", "tenant")) return undefined;
  const me = await actor(session);
  return me
    ? or(eq(operationalIncidents.createdBy, session.userId), eq(operationalIncidents.responsibleEmployeeId, me.id))
    : eq(operationalIncidents.createdBy, session.userId);
}

function dateChangeScope(session: Session) {
  if (hasGrant(session, "operations.date_changes", "tenant")) return undefined;
  return eq(eventDateChanges.createdBy, session.userId);
}

async function nextNumber(prefix: "INC" | "DATECHG") {
  const table = prefix === "INC" ? operationalIncidents : eventDateChanges;
  const column = prefix === "INC" ? operationalIncidents.incidentNumber : eventDateChanges.changeNumber;
  const [row] = await currentDb().select({ n: sql<number>`coalesce(max(nullif(regexp_replace(${column}, '\\D', '', 'g'), '')::int), 0)::int` }).from(table);
  return `${prefix}-${String((row?.n ?? 0) + 1).padStart(4, "0")}`;
}

function kpiMonth(date: string) {
  return `${date.slice(0, 7)}-01`;
}

function decorateIncident(row: typeof operationalIncidents.$inferSelect) {
  return {
    ...row,
    kpiMonth: kpiMonth(row.incidentDate),
    kpiCap: incidentCap(row.severity, row.preventable, row.substantiated),
    countsAsException: countsAsException(row.preventable, row.substantiated, row.managerVerified),
  };
}

export async function listIncidents(session: Session) {
  if (!session.organizationId || !hasGrant(session, "operations.incidents", "read")) return null;
  return withTenant(session, async () => {
    const scope = await incidentScope(session);
    const rows = await currentDb().select({ incident: operationalIncidents, responsible: employees.displayName }).from(operationalIncidents)
      .leftJoin(employees, eq(employees.id, operationalIncidents.responsibleEmployeeId))
      .where(scope).orderBy(desc(operationalIncidents.incidentDate), desc(operationalIncidents.createdAt)).limit(300);
    return rows.map((row) => ({ ...decorateIncident(row.incident), responsible: row.responsible ?? "" }));
  });
}

export async function recordIncident(session: Session, input: {
  incidentDate: string; leadRef?: string; department?: string; responsibleEmployeeId?: string; incidentType: string; severity: string;
  preventable?: string; substantiated?: string; clientComplaint?: string; financialImpact?: string; notes?: string;
}) {
  if (!session.organizationId || !hasGrant(session, "operations.incidents", "write")) return { ok: false as const, error: "Forbidden" };
  if (!DATE.test(input.incidentDate)) return { ok: false as const, error: "Enter the incident date." };
  if (!(INCIDENT_TYPES as readonly string[]).includes(input.incidentType)) return { ok: false as const, error: "Choose an incident type from the list." };
  if (!(SEVERITIES as readonly string[]).includes(input.severity)) return { ok: false as const, error: "Choose Minor, Major or Critical." };
  return withTenant(session, async () => {
    const responsible = input.responsibleEmployeeId?.trim() || null;
    if (responsible) {
      const [found] = await currentDb().select({ id: employees.id }).from(employees).where(eq(employees.id, responsible)).limit(1);
      if (!found) return { ok: false as const, error: "That employee was not found." };
    }
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const incidentNumber = await nextNumber("INC");
      const [created] = await currentDb().insert(operationalIncidents).values({
        incidentNumber, incidentDate: input.incidentDate, leadRef: input.leadRef?.trim() ?? "", department: input.department?.trim() ?? "",
        responsibleEmployeeId: responsible, incidentType: input.incidentType, severity: input.severity,
        preventable: yesNo(input.preventable), substantiated: yesNo(input.substantiated), clientComplaint: yesNo(input.clientComplaint), financialImpact: yesNo(input.financialImpact),
        notes: input.notes?.trim() ?? "", createdBy: session.userId,
      }).onConflictDoNothing().returning();
      if (created) {
        await noteChange("operational_incident", created.id, "created", 1);
        return { ok: true as const, id: created.id, number: created.incidentNumber };
      }
    }
    return { ok: false as const, error: "Could not allocate an incident number. Try again." };
  });
}

/** Manager verification is what makes an incident count against operations KPIs. The reporter cannot verify their own entry. */
export async function verifyIncident(session: Session, input: { id: string; expectedVersion: number; verified: boolean; note?: string }) {
  if (!session.organizationId || !hasGrant(session, "operations.incidents", "verify")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [row] = await currentDb().select().from(operationalIncidents).where(eq(operationalIncidents.id, input.id)).limit(1);
    if (!row) return { ok: false as const, error: "Incident not found." };
    if (row.createdBy === session.userId) return { ok: false as const, error: "Someone other than the reporter verifies an incident." };
    const [updated] = await currentDb().update(operationalIncidents).set({
      managerVerified: input.verified, verifiedBy: session.userId, verifiedAt: new Date(),
      notes: input.note?.trim() ? `${row.notes}${row.notes ? "\n" : ""}${input.note.trim()}` : row.notes,
      recordVersion: sql`${operationalIncidents.recordVersion} + 1`, updatedAt: new Date(),
    }).where(and(eq(operationalIncidents.id, row.id), eq(operationalIncidents.recordVersion, input.expectedVersion))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await currentDb().insert(auditEvents).values({ actorId: session.userId, action: input.verified ? "incident.verified" : "incident.unverified", entity: "operational_incident", entityId: row.id, before: { managerVerified: row.managerVerified }, after: { managerVerified: input.verified } });
    return { ok: true as const };
  });
}

async function conflictsFor(row: { id?: string; leadRef: string; requestedDate: string }) {
  const [won] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(leads)
    .where(and(eq(leads.status, "won"), eq(leads.expectedClose, row.requestedDate), ne(leads.businessNumber, row.leadRef)));
  const confirmed = await currentDb().select().from(eventDateChanges).where(and(
    eq(eventDateChanges.finalDate, row.requestedDate),
    eq(eventDateChanges.approved, true),
    eq(eventDateChanges.calendarUpdated, true),
    ne(eventDateChanges.leadRef, row.leadRef),
    ...(row.id ? [ne(eventDateChanges.id, row.id)] : []),
  ));
  return (won?.n ?? 0) + confirmed.length;
}

export async function listDateChanges(session: Session) {
  if (!session.organizationId || !hasGrant(session, "operations.date_changes", "read")) return null;
  return withTenant(session, async () => {
    const rows = await currentDb().select().from(eventDateChanges).where(dateChangeScope(session)).orderBy(desc(eventDateChanges.requestDate), desc(eventDateChanges.createdAt)).limit(300);
    const result = [];
    for (const row of rows) {
      const conflicts = await conflictsFor(row);
      result.push({ ...row, conflicts, ...dateChangeStatus({ conflicts, approved: row.approved, calendarUpdated: row.calendarUpdated, requestedDate: row.requestedDate, finalDate: row.finalDate }) });
    }
    return result;
  });
}

export async function requestDateChange(session: Session, input: { leadRef: string; department?: string; currentEventDate?: string; requestedDate: string; clientEvidence?: string; notes?: string }) {
  if (!session.organizationId || !hasGrant(session, "operations.date_changes", "write")) return { ok: false as const, error: "Forbidden" };
  if (!input.leadRef.trim()) return { ok: false as const, error: "Enter the Lead ID or event number." };
  if (!DATE.test(input.requestedDate)) return { ok: false as const, error: "Enter the requested new date." };
  if (input.currentEventDate && !DATE.test(input.currentEventDate)) return { ok: false as const, error: "The current event date is not a valid date." };
  if (!input.clientEvidence?.trim()) return { ok: false as const, error: "Client request evidence is required." };
  return withTenant(session, async () => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const changeNumber = await nextNumber("DATECHG");
      const [created] = await currentDb().insert(eventDateChanges).values({
        changeNumber, leadRef: input.leadRef.trim(), department: input.department?.trim() ?? "", requestDate: new Date().toISOString().slice(0, 10),
        currentEventDate: input.currentEventDate || null, requestedDate: input.requestedDate, clientEvidence: input.clientEvidence!.trim(), notes: input.notes?.trim() ?? "", createdBy: session.userId,
      }).onConflictDoNothing().returning();
      if (created) {
        await noteChange("event_date_change", created.id, "requested", 1);
        return { ok: true as const, id: created.id, number: created.changeNumber };
      }
    }
    return { ok: false as const, error: "Could not allocate a change number. Try again." };
  });
}

/** Approval and calendar confirmation. A date that conflicts with a won event or a confirmed change cannot be confirmed. */
export async function decideDateChange(session: Session, input: { id: string; expectedVersion: number; approved: boolean; calendarUpdated: boolean; finalDate?: string; note?: string }) {
  if (!session.organizationId || !hasGrant(session, "operations.date_changes", "approve")) return { ok: false as const, error: "Forbidden" };
  if (input.finalDate && !DATE.test(input.finalDate)) return { ok: false as const, error: "The final date is not a valid date." };
  return withTenant(session, async () => {
    const [row] = await currentDb().select().from(eventDateChanges).where(eq(eventDateChanges.id, input.id)).limit(1);
    if (!row) return { ok: false as const, error: "Date change not found." };
    if (row.createdBy === session.userId) return { ok: false as const, error: "The requester cannot approve their own date change." };
    const conflicts = await conflictsFor(row);
    if (input.approved && conflicts > 0) return { ok: false as const, error: "The requested date conflicts with another won event or confirmed change. It cannot be approved." };
    const [updated] = await currentDb().update(eventDateChanges).set({
      approved: input.approved, approvedBy: session.userId, approvedAt: new Date(),
      calendarUpdated: input.approved ? input.calendarUpdated : false,
      finalDate: input.approved ? input.finalDate || null : null,
      notes: input.note?.trim() ? `${row.notes}${row.notes ? "\n" : ""}${input.note.trim()}` : row.notes,
      recordVersion: sql`${eventDateChanges.recordVersion} + 1`, updatedAt: new Date(),
    }).where(and(eq(eventDateChanges.id, row.id), eq(eventDateChanges.recordVersion, input.expectedVersion))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await currentDb().insert(auditEvents).values({ actorId: session.userId, action: input.approved ? "date_change.approved" : "date_change.rejected", entity: "event_date_change", entityId: row.id, before: { approved: row.approved }, after: { approved: input.approved, finalDate: updated.finalDate } });
    return { ok: true as const };
  });
}

export async function operationsOverview(session: Session) {
  if (!session.organizationId || !hasGrant(session, "operations.workspace", "read")) return null;
  return withTenant(session, async () => {
    const incidentWhere = hasGrant(session, "operations.incidents", "read") ? await incidentScope(session) : sql`false`;
    const incidents = await currentDb().select({ severity: operationalIncidents.severity, verified: operationalIncidents.managerVerified, preventable: operationalIncidents.preventable, substantiated: operationalIncidents.substantiated, n: sql<number>`count(*)::int` })
      .from(operationalIncidents).where(incidentWhere).groupBy(operationalIncidents.severity, operationalIncidents.managerVerified, operationalIncidents.preventable, operationalIncidents.substantiated);
    const bySeverity = Object.fromEntries(SEVERITIES.map((severity) => [severity, incidents.filter((row) => row.severity === severity).reduce((sum, row) => sum + row.n, 0)]));
    const exceptions = incidents.filter((row) => countsAsException(row.preventable, row.substantiated, row.verified)).reduce((sum, row) => sum + row.n, 0);
    const awaitingVerification = incidents.filter((row) => !row.verified).reduce((sum, row) => sum + row.n, 0);
    const changes = hasGrant(session, "operations.date_changes", "read") ? (await listDateChanges(session)) ?? [] : [];
    const changeStatus: Record<string, number> = {};
    for (const change of changes) changeStatus[change.status] = (changeStatus[change.status] ?? 0) + 1;
    const handovers = await currentDb().select({ status: operationalHandovers.handoverStatus, n: sql<number>`count(*)::int` }).from(operationalHandovers)
      .where(hasGrant(session, "operations.incidents", "tenant") ? undefined : eq(operationalHandovers.actorId, session.userId))
      .groupBy(operationalHandovers.handoverStatus);
    const me = await actor(session);
    const myTasks = me ? await currentDb().select({ status: tasks.status, n: sql<number>`count(*)::int` }).from(tasks).where(eq(tasks.assignedEmployeeId, me.id)).groupBy(tasks.status) : [];
    const people = await currentDb().select({ id: employees.id, name: employees.displayName }).from(employees).where(eq(employees.confidential, false)).orderBy(employees.displayName);
    const departmentRows = await currentDb().select({ name: departments.name }).from(departments);
    return {
      bySeverity, exceptions, awaitingVerification,
      incidentTotal: incidents.reduce((sum, row) => sum + row.n, 0),
      changeStatus, changeTotal: changes.length,
      handovers: Object.fromEntries(handovers.map((row) => [row.status, row.n])),
      myTasks: Object.fromEntries(myTasks.map((row) => [row.status, row.n])),
      people, departments: [...new Set(departmentRows.map((row) => row.name))],
      employeeId: me?.id ?? null,
    };
  });
}