import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import {
  customerExternalRefs,
  customers,
  departments,
  employees,
  externalOrderRefs,
  integrationOutbox,
  leads,
  operationalEvidence,
  operationalHandovers,
  salesTargets,
} from "../db/schema";
import { CONFLICT, finishIdempotency, noteChange, reserveIdempotency } from "../ops/changes";
import { consumeRate } from "../ops/rate";
import { isUuid } from "../analytics/crm-activity";
import { customerVisibility } from "../crm/customers";
import { leadVisible } from "../crm/leads";
import { currentDb, withTenant } from "../tenant";

const ORDER_STATUSES = new Set(["requested", "acknowledged", "confirmed", "cancelled"]);
const EVIDENCE_TYPES = new Set([
  "sales_responsibility",
  "handover",
  "google_review_link",
  "client_requirement",
  "follow_up",
  "manager_review",
]);

async function actorEmployee(session: Session) {
  const [employee] = await currentDb().select().from(employees).where(eq(employees.userId, session.userId)).limit(1);
  return employee ?? null;
}

export async function ownScope(session: Session, kind: "order" | "evidence" | "handover") {
  if (hasGrant(session, "crm.leads", "tenant")) return undefined;
  const employee = await actorEmployee(session);
  if (!employee) {
    if (kind === "order") return eq(externalOrderRefs.createdBy, session.userId);
    if (kind === "evidence") return eq(operationalEvidence.createdBy, session.userId);
    return eq(operationalHandovers.actorId, session.userId);
  }
  if (hasGrant(session, "crm.leads", "department") && employee.departmentId) {
    const [department] = await currentDb().select().from(departments).where(eq(departments.id, employee.departmentId)).limit(1);
    if (!department) return sql`false`;
    const column = kind === "order" ? externalOrderRefs.department : kind === "evidence" ? operationalEvidence.department : operationalHandovers.department;
    return or(eq(column, department.name), eq(column, department.key));
  }
  if (kind === "order") {
    return or(
      eq(externalOrderRefs.createdBy, session.userId),
      sql`${externalOrderRefs.leadId} in (select id from leads where assigned_employee_id = ${employee.id} and organization_id = app_current_org())`,
    );
  }
  if (kind === "evidence") return or(eq(operationalEvidence.createdBy, session.userId), eq(operationalEvidence.employeeId, employee.id));
  return or(eq(operationalHandovers.actorId, session.userId), sql`${operationalHandovers.leadId} in (select id from leads where assigned_employee_id = ${employee.id} and organization_id = app_current_org())`);
}

async function publishEvent(input: { eventType: string; entityType: string; entityId: string; entityVersion: number; correlationId: string; dedupKey: string; payload: Record<string, unknown> }) {
  const [created] = await currentDb().insert(integrationOutbox).values({
    eventType: input.eventType,
    entityType: input.entityType,
    entityId: input.entityId,
    entityVersion: input.entityVersion,
    correlationId: input.correlationId,
    dedupKey: input.dedupKey,
    payload: input.payload,
  }).onConflictDoNothing().returning();
  if (created) return created;
  const [existing] = await currentDb().select().from(integrationOutbox).where(eq(integrationOutbox.dedupKey, input.dedupKey)).limit(1);
  return existing ?? null;
}

export async function matchCustomerReference(session: Session, input: { externalSource?: string; externalId?: string; displayName?: string }) {
  if (!hasGrant(session, "crm.customers", "read") && !hasGrant(session, "sales.orders", "read")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    if (input.externalSource?.trim() && input.externalId?.trim()) {
      const rows = await currentDb().select().from(customerExternalRefs).where(and(
        eq(customerExternalRefs.sourceLabel, input.externalSource.trim()),
        eq(customerExternalRefs.externalId, input.externalId.trim()),
        eq(customerExternalRefs.entityType, "customer"),
      ));
      const visible = await customerVisibility(session);
      const allowed = rows.length === 1
        ? await currentDb().select({ id: customers.id }).from(customers).where(and(eq(customers.id, rows[0].customerId), visible)).limit(1)
        : [];
      if (rows.length === 1) return allowed.length === 1 ? { ok: true as const, state: "exact" as const, customerId: rows[0].customerId } : { ok: true as const, state: "none" as const, customerId: null };
      if (rows.length > 1) return { ok: true as const, state: "ambiguous" as const, customerId: null };
    }
    const name = input.displayName?.trim();
    if (!name) return { ok: true as const, state: "none" as const, customerId: null };
    const named = await currentDb().select({ id: customers.id }).from(customers).where(and(eq(customers.displayName, name), await customerVisibility(session))).limit(2);
    if (named.length === 1) return { ok: true as const, state: "name" as const, customerId: named[0].id };
    if (named.length > 1) return { ok: true as const, state: "ambiguous" as const, customerId: null };
    return { ok: true as const, state: "none" as const, customerId: null };
  });
}

export async function recordExternalOrder(session: Session, input: {
  sourceSystem: string;
  externalOrderId: string;
  department?: string;
  customerId?: string;
  confirmCustomerId?: string;
  externalCustomerSource?: string;
  externalCustomerId?: string;
  customerName?: string;
  leadId?: string;
  orderDate?: string;
  authorizedValue?: string;
  orderStatus?: string;
  executionStatus?: string;
  invoiceReference?: string;
  sourceVersion?: string;
  authoritative?: boolean;
  /** Payment and delivery visibility (O11-O14). Stored only from the authoritative source. */
  paymentStatus?: string;
  amountPaid?: string;
  paymentDueOn?: string;
  deliveryStatus?: string;
  promisedAt?: string;
  cancelReason?: string;
  refundStatus?: string;
  expectedVersion?: number;
  idempotencyKey?: string;
  correlationId?: string;
}, options?: { skipRate?: boolean }) {
  if (!hasGrant(session, "sales.orders", "write")) return { ok: false as const, error: "Forbidden" };
  if (!options?.skipRate) {
    const allowed = await consumeRate(`sales.order:${session.organizationId}:${session.userId}`, 60, 60);
    if (!allowed) return { ok: false as const, error: "Too many order references. Wait a minute and try again." };
  }
  return withTenant(session, async () => {
    const sourceSystem = input.sourceSystem.trim();
    const externalOrderId = input.externalOrderId.trim();
    if (!sourceSystem || !externalOrderId) return { ok: false as const, error: "Source application and external order id are required." };
    if (input.customerId?.trim() && !isUuid(input.customerId.trim())) return { ok: false as const, error: "The customer ID is not valid." };
    if (input.leadId && !isUuid(input.leadId)) return { ok: false as const, error: "The lead ID is not valid." };
    const requested = input.orderStatus?.trim() || "requested";
    if (!ORDER_STATUSES.has(requested)) return { ok: false as const, error: "That order status is not recognized." };
    if (requested !== "requested" && !input.authoritative) {
      return { ok: false as const, error: "PLU can record a request. Confirmation has to come from the authoritative source." };
    }
    const amountPaid = input.amountPaid?.trim() || null;
    if (amountPaid && !/^\d+(\.\d{1,4})?$/.test(amountPaid)) return { ok: false as const, error: "Enter the amount paid as a number." };
    // Payment and delivery are what the source system reports; a CRM user cannot set them.
    const fulfilment = input.authoritative ? {
      paymentStatus: input.paymentStatus?.trim() ?? "",
      amountPaid,
      paymentDueOn: input.paymentDueOn || null,
      deliveryStatus: input.deliveryStatus?.trim() ?? "",
      promisedAt: input.promisedAt ? new Date(input.promisedAt) : null,
      cancelReason: input.cancelReason?.trim() ?? "",
      refundStatus: input.refundStatus?.trim() ?? "",
    } : {};
    if (fulfilment.promisedAt && Number.isNaN(fulfilment.promisedAt.getTime())) return { ok: false as const, error: "The promised delivery time is not a valid date." };
    const hash = [sourceSystem, externalOrderId, requested, input.authoritative ? "1" : "0", input.authorizedValue ?? "", input.customerId ?? "", input.confirmCustomerId ?? ""].join("|");
    const reserved = await reserveIdempotency(session, "sales.order", input.idempotencyKey, hash);
    if (!reserved.fresh) {
      if (reserved.conflict) return { ok: false as const, error: "This order reference was already submitted with different details." };
      return { ok: true as const, id: reserved.recordId ?? "", replayed: true };
    }
    let customerId = input.customerId?.trim() || null;
    if (!customerId && (input.externalCustomerId || input.customerName)) {
      const match = await matchCustomerReference(session, {
        externalSource: input.externalCustomerSource,
        externalId: input.externalCustomerId,
        displayName: input.customerName,
      });
      if (!match.ok) return match;
      if (match.state === "ambiguous") return { ok: false as const, error: "More than one customer matches. Choose the customer explicitly." };
      if (match.state === "exact") customerId = match.customerId;
      if (match.state === "name") {
        if (input.confirmCustomerId !== match.customerId) return { ok: false as const, error: "A name match needs an explicit customer confirmation." };
        customerId = match.customerId;
      }
    }
    if (customerId) {
      const [customer] = await currentDb().select({ id: customers.id }).from(customers).where(eq(customers.id, customerId)).limit(1);
      if (!customer) return { ok: false as const, error: "The customer was not found in this organization." };
    }
    if (input.leadId) {
      const [lead] = await currentDb().select({ id: leads.id, status: leads.status }).from(leads).where(eq(leads.id, input.leadId)).limit(1);
      if (!lead) return { ok: false as const, error: "The lead was not found in this organization." };
    }
    const [existing] = await currentDb().select().from(externalOrderRefs).where(and(
      eq(externalOrderRefs.sourceSystem, sourceSystem),
      eq(externalOrderRefs.externalOrderId, externalOrderId),
    )).limit(1);
    if (existing) {
      if (input.expectedVersion !== undefined && existing.recordVersion !== input.expectedVersion) return { ok: false as const, conflict: true, error: CONFLICT };
      if (existing.authoritative && !input.authoritative) {
        return { ok: false as const, error: "The source system controls this order now. Changes have to come from it." };
      }
      if (customerId && existing.customerId && customerId !== existing.customerId) {
        return { ok: false as const, error: "This external order is already linked to a different customer." };
      }
      const [updated] = await currentDb().update(externalOrderRefs).set({
        customerId: customerId ?? existing.customerId,
        leadId: input.leadId || existing.leadId,
        department: input.department?.trim() || existing.department,
        orderDate: input.orderDate || existing.orderDate,
        authorizedValue: input.authorizedValue?.trim() || existing.authorizedValue,
        orderStatus: requested,
        executionStatus: input.executionStatus?.trim() || existing.executionStatus,
        invoiceReference: input.invoiceReference?.trim() || existing.invoiceReference,
        sourceVersion: input.sourceVersion?.trim() || existing.sourceVersion,
        authoritative: Boolean(input.authoritative),
        ...fulfilment,
        lastSyncedAt: new Date(),
        recordVersion: sql`${externalOrderRefs.recordVersion} + 1`,
        updatedAt: new Date(),
      }).where(and(eq(externalOrderRefs.id, existing.id), eq(externalOrderRefs.recordVersion, existing.recordVersion))).returning();
      if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
      await publishEvent({
        eventType: requested === existing.orderStatus ? "order.updated" : "order.status_changed",
        entityType: "external_order",
        entityId: updated.id,
        entityVersion: updated.recordVersion,
        correlationId: input.correlationId?.trim() || updated.id,
        dedupKey: `${sourceSystem}:${externalOrderId}:${updated.recordVersion}`,
        payload: { sourceSystem, externalOrderId, orderStatus: requested, authoritative: Boolean(input.authoritative) },
      });
      await noteChange("external_order", updated.id, "updated", updated.recordVersion);
      await finishIdempotency(session, "sales.order", input.idempotencyKey, updated.id);
      return { ok: true as const, id: updated.id, replayed: false };
    }
    const [created] = await currentDb().insert(externalOrderRefs).values({
      sourceSystem,
      externalOrderId,
      customerId,
      leadId: input.leadId || null,
      department: input.department?.trim() || "",
      orderDate: input.orderDate || null,
      authorizedValue: input.authorizedValue?.trim() || null,
      orderStatus: requested,
      executionStatus: input.executionStatus?.trim() || "",
      invoiceReference: input.invoiceReference?.trim() || "",
      sourceVersion: input.sourceVersion?.trim() || "",
      authoritative: Boolean(input.authoritative),
      ...fulfilment,
      lastSyncedAt: input.authoritative ? new Date() : null,
      createdBy: session.userId,
    }).returning();
    await publishEvent({
      eventType: "order.created",
      entityType: "external_order",
      entityId: created.id,
      entityVersion: created.recordVersion,
      correlationId: input.correlationId?.trim() || created.id,
      dedupKey: `${sourceSystem}:${externalOrderId}:1`,
      payload: { sourceSystem, externalOrderId, orderStatus: requested, authoritative: Boolean(input.authoritative) },
    });
    await noteChange("external_order", created.id, "created", created.recordVersion);
    await finishIdempotency(session, "sales.order", input.idempotencyKey, created.id);
    return { ok: true as const, id: created.id, replayed: false };
  });
}

export async function listExternalOrders(session: Session, query: { department?: string } = {}) {
  if (!hasGrant(session, "sales.orders", "read")) return null;
  return withTenant(session, async () => {
    const scope = await ownScope(session, "order");
    const filters = [scope, query.department ? eq(externalOrderRefs.department, query.department) : undefined].filter(Boolean);
    return currentDb().select().from(externalOrderRefs).where(filters.length ? and(...filters as never[]) : undefined).orderBy(desc(externalOrderRefs.updatedAt)).limit(200);
  });
}

export async function recordEvidence(session: Session, input: { department?: string; leadId?: string; externalOrderRefId?: string; evidenceType: string; notes?: string; idempotencyKey?: string }) {
  if (!hasGrant(session, "sales.evidence", "write")) return { ok: false as const, error: "Forbidden" };
  if (!EVIDENCE_TYPES.has(input.evidenceType)) return { ok: false as const, error: "Choose a verified evidence type." };
  return withTenant(session, async () => {
    const reserved = await reserveIdempotency(session, "sales.evidence", input.idempotencyKey, `${input.evidenceType}|${input.leadId ?? ""}|${input.notes ?? ""}`);
    if (!reserved.fresh) {
      if (reserved.conflict) return { ok: false as const, error: "This evidence was already submitted with different details." };
      return { ok: true as const, id: reserved.recordId ?? "", replayed: true };
    }
    const employee = await actorEmployee(session);
    const [created] = await currentDb().insert(operationalEvidence).values({
      department: input.department?.trim() || "",
      employeeId: employee?.id,
      leadId: input.leadId || null,
      externalOrderRefId: input.externalOrderRefId || null,
      evidenceType: input.evidenceType,
      notes: input.notes?.trim() || "",
      createdBy: session.userId,
    }).returning();
    await noteChange("operational_evidence", created.id, "created", created.recordVersion);
    await finishIdempotency(session, "sales.evidence", input.idempotencyKey, created.id);
    return { ok: true as const, id: created.id, replayed: false };
  });
}

export async function reviewEvidence(session: Session, input: { id: string; expectedVersion: number; outcome: string }) {
  const canReview = hasGrant(session, "crm.leads", "department") || hasGrant(session, "crm.leads", "tenant") || hasGrant(session, "sales.targets", "write");
  if (!hasGrant(session, "sales.evidence", "write") || !canReview) {
    return { ok: false as const, error: "Forbidden" };
  }
  return withTenant(session, async () => {
    const [updated] = await currentDb().update(operationalEvidence).set({
      reviewerId: session.userId,
      reviewOutcome: input.outcome.trim(),
      recordVersion: sql`${operationalEvidence.recordVersion} + 1`,
    }).where(and(eq(operationalEvidence.id, input.id), eq(operationalEvidence.recordVersion, input.expectedVersion))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await noteChange("operational_evidence", updated.id, "reviewed", updated.recordVersion);
    return { ok: true as const };
  });
}

export async function listEvidence(session: Session, query: { department?: string } = {}) {
  if (!hasGrant(session, "sales.evidence", "read")) return null;
  return withTenant(session, async () => {
    const scope = await ownScope(session, "evidence");
    const filters = [scope, query.department ? eq(operationalEvidence.department, query.department) : undefined].filter(Boolean);
    return currentDb().select().from(operationalEvidence).where(filters.length ? and(...filters as never[]) : undefined).orderBy(desc(operationalEvidence.occurredAt)).limit(200);
  });
}

export async function recordHandover(session: Session, input: { department?: string; leadId?: string; externalOrderRefId?: string; status: "pending" | "complete"; note?: string; expectedVersion?: number; idempotencyKey?: string }) {
  if (!hasGrant(session, "sales.evidence", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const reserved = await reserveIdempotency(session, "sales.handover", input.idempotencyKey, `${input.leadId ?? ""}|${input.status}|${input.note ?? ""}`);
    if (!reserved.fresh) {
      if (reserved.conflict) return { ok: false as const, error: "This handover was already submitted with different details." };
      return { ok: true as const, id: reserved.recordId ?? "", replayed: true };
    }
    const [created] = await currentDb().insert(operationalHandovers).values({
      department: input.department?.trim() || "",
      leadId: input.leadId || null,
      externalOrderRefId: input.externalOrderRefId || null,
      handoverStatus: input.status,
      evidenceNote: input.note?.trim() || "",
      completedAt: input.status === "complete" ? new Date() : null,
      actorId: session.userId,
    }).returning();
    await noteChange("operational_handover", created.id, input.status, created.recordVersion);
    await finishIdempotency(session, "sales.handover", input.idempotencyKey, created.id);
    return { ok: true as const, id: created.id, replayed: false };
  });
}

/** Handovers the caller may see: their sales scope, plus every submitted form for Operations (drafts stay with Sales). Runs inside withTenant. */
export async function handoverVisible(session: Session) {
  const scope = await ownScope(session, "handover");
  if (!scope || !hasGrant(session, "operations.workspace", "write")) return scope;
  return or(scope, inArray(operationalHandovers.formState, ["submitted", "returned", "accepted"]));
}

export async function listHandovers(session: Session) {
  if (!hasGrant(session, "sales.evidence", "read") && !hasGrant(session, "sales.operations", "read")) return null;
  return withTenant(session, async () => {
    const scope = await handoverVisible(session);
    return currentDb().select().from(operationalHandovers).where(scope ?? undefined).orderBy(desc(operationalHandovers.updatedAt)).limit(200);
  });
}

export async function saveTarget(session: Session, input: { scope: "employee" | "department"; employeeId?: string; department?: string; periodLabel: string; targetType: string; targetValue: string; targetCommission?: string }) {
  if (!hasGrant(session, "sales.targets", "write")) return { ok: false as const, error: "Forbidden" };
  if (!input.periodLabel.trim() || !input.targetType.trim() || !input.targetValue.trim()) return { ok: false as const, error: "Period, type, and value are required." };
  if (!/^-?\d+(\.\d+)?$/.test(input.targetValue.trim())) return { ok: false as const, error: "Enter the target as a number. No target amount is assumed." };
  const targetCommission = input.targetCommission?.trim() || null;
  if (targetCommission && !/^\d+(\.\d{1,4})?$/.test(targetCommission)) return { ok: false as const, error: "Enter the target commission as a positive number, or leave it blank." };
  if (targetCommission && input.scope !== "employee") return { ok: false as const, error: "A target commission belongs to one employee's target." };
  if (input.scope === "employee" && !input.employeeId) return { ok: false as const, error: "Choose the employee this target belongs to." };
  if (input.scope === "department" && !input.department?.trim()) return { ok: false as const, error: "Choose the department this target belongs to." };
  return withTenant(session, async () => {
    const employeeId = input.scope === "employee" ? input.employeeId || null : null;
    let department = input.department?.trim() || "";
    if (employeeId) {
      const people = await targetEmployees(session);
      const person = people.find((row) => row.id === employeeId);
      if (!person) return { ok: false as const, error: "That employee is not in your scope." };
      department ||= person.department ?? "";
    }
    const prior = await currentDb().select().from(salesTargets).where(and(
      eq(salesTargets.scope, input.scope),
      eq(salesTargets.department, department),
      eq(salesTargets.periodLabel, input.periodLabel.trim()),
      eq(salesTargets.targetType, input.targetType.trim()),
      employeeId ? eq(salesTargets.employeeId, employeeId) : sql`${salesTargets.employeeId} is null`,
    )).orderBy(desc(salesTargets.version));
    const next = (prior[0]?.version ?? 0) + 1;
    const [created] = await currentDb().insert(salesTargets).values({
      scope: input.scope,
      employeeId,
      department,
      periodLabel: input.periodLabel.trim(),
      targetType: input.targetType.trim(),
      targetValue: input.targetValue.trim(),
      targetCommission,
      version: next,
      status: "draft",
      createdBy: session.userId,
    }).returning();
    await noteChange("sales_target", created.id, "draft", created.recordVersion);
    return { ok: true as const, id: created.id };
  });
}

/** Target types the KPI engine and commission preview read. Other labels are stored but not measured. */
export const TARGET_TYPES = ["Sales", "Revenue", "Qualified leads", "Conversion rate"] as const;

/** Employees a target can be set for: everyone visible to the user, excluding confidential payroll records. */
export async function targetEmployees(session: Session) {
  const rows = await currentDb().select({ id: employees.id, name: employees.displayName, department: departments.name, departmentId: employees.departmentId })
    .from(employees)
    .leftJoin(departments, eq(departments.id, employees.departmentId))
    .where(eq(employees.confidential, false))
    .orderBy(employees.displayName);
  if (hasGrant(session, "crm.leads", "tenant")) return rows;
  const me = await actorEmployee(session);
  if (!me) return [];
  if (hasGrant(session, "crm.leads", "department")) return rows.filter((row) => row.departmentId && row.departmentId === me.departmentId);
  return rows.filter((row) => row.id === me.id);
}

export async function targetChoices(session: Session) {
  if (!hasGrant(session, "sales.targets", "write")) return null;
  return withTenant(session, () => targetEmployees(session));
}

export async function approveTarget(session: Session, input: { id: string; expectedVersion: number }) {
  if (!hasGrant(session, "sales.targets", "approve")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [current] = await currentDb().select().from(salesTargets).where(eq(salesTargets.id, input.id)).limit(1);
    if (!current) return { ok: false as const, error: "Target was not found." };
    if (current.status === "approved") return { ok: true as const, id: current.id };
    const [updated] = await currentDb().update(salesTargets).set({ status: "approved" }).where(and(
      eq(salesTargets.id, input.id),
      eq(salesTargets.recordVersion, input.expectedVersion),
      eq(salesTargets.status, "draft"),
    )).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await noteChange("sales_target", updated.id, "approved", updated.recordVersion);
    return { ok: true as const, id: updated.id };
  });
}

export async function listTargets(session: Session) {
  if (!hasGrant(session, "sales.targets", "read")) return null;
  return withTenant(session, async () => {
    if (hasGrant(session, "crm.leads", "tenant") || hasGrant(session, "sales.targets", "write")) {
      return currentDb().select().from(salesTargets).orderBy(desc(salesTargets.createdAt)).limit(200);
    }
    const employee = await actorEmployee(session);
    if (!employee) return [];
    return currentDb().select().from(salesTargets).where(or(
      eq(salesTargets.scope, "department"),
      eq(salesTargets.employeeId, employee.id),
    )).orderBy(desc(salesTargets.createdAt)).limit(200);
  });
}

export async function salesOverview(session: Session, department?: string) {
  if (!hasGrant(session, "sales.operations", "read") && !hasGrant(session, "crm.leads", "read")) return null;
  return withTenant(session, async () => {
    const departmentRows = await currentDb().select().from(departments).orderBy(departments.name);
    const selected = departmentRows.find((row) => row.id === department);
    const leadScope = hasGrant(session, "crm.leads", "read") ? await leadVisible(session) : sql`false`;
    const leadFilters = [leadScope, selected ? eq(leads.departmentId, selected.id) : undefined].filter(Boolean);
    const leadWhere = leadFilters.length ? and(...(leadFilters as [typeof leadScope])) : undefined;
    const [leadCount] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(leads).where(leadWhere);
    const seesTeam = hasGrant(session, "crm.leads", "tenant") || hasGrant(session, "crm.leads", "department");
    const team = seesTeam
      ? await currentDb().select({
          employeeId: leads.assignedEmployeeId,
          name: employees.displayName,
          leads: sql<number>`count(*)::int`,
        }).from(leads)
          .leftJoin(employees, eq(employees.id, leads.assignedEmployeeId))
          // The chart is "Open leads by assignee": won, lost and archived leads do not belong in it.
          .where(and(leadWhere, eq(leads.status, "open"), isNull(leads.archivedAt)))
          .groupBy(leads.assignedEmployeeId, employees.displayName)
          .orderBy(sql`count(*) desc`)
          .limit(20)
      : [];
    const orderScope = hasGrant(session, "sales.orders", "read") ? await ownScope(session, "order") : sql`false`;
    const orderFilters = [orderScope, selected ? eq(externalOrderRefs.department, selected.name) : undefined].filter(Boolean);
    const [orderCount] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(externalOrderRefs).where(orderFilters.length ? and(...orderFilters as never[]) : undefined);
    return {
      departments: departmentRows,
      leads: leadCount?.n ?? 0,
      orders: orderCount?.n ?? 0,
      team: team.map((row) => ({ employeeId: row.employeeId, name: row.name ?? "Unassigned", leads: Number(row.leads) })),
    };
  });
}

export async function replayEvent(session: Session, dedupKey: string) {
  if (!hasGrant(session, "sales.orders", "read")) return null;
  return withTenant(session, async () => {
    const [row] = await currentDb().select().from(integrationOutbox).where(eq(integrationOutbox.dedupKey, dedupKey)).limit(1);
    return row ?? null;
  });
}
