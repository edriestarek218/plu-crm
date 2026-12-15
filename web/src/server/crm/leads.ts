import Decimal from "decimal.js";
import { and, asc, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { saveConfigurableValue } from "../columns";
import { createCustomer, customFields, getCustomer } from "./customers";
import {
  customerActivities,
  customers,
  departments,
  employees,
  organizations,
  leadCounters,
  leadStageEvents,
  leads,
  pipelineStages,
  pipelines,
} from "../db/schema";
import { CONFLICT, finishIdempotency, noteChange, reserveIdempotency } from "../ops/changes";
import { currentDb, withTenant } from "../tenant";
import { normalizeEmail, normalizePhone, splitTags } from "./identity";
import { cleanProbability } from "./pipelines";
import { missingStageFields, runStageAutomation } from "./automation";
import { pickAssignee } from "./routing";
import { notifyEvent } from "../notify";

const PAGE_SIZE = 25;
const DEFAULT_PAGE_SIZE = PAGE_SIZE;
export const MAX_PAGE_SIZE = 2000;

export type LeadInput = {
  title: string;
  description?: string;
  customerId?: string;
  newCustomerName?: string;
  newCustomerEmail?: string;
  newCustomerPhone?: string;
  contactId?: string;
  departmentId?: string;
  assignedEmployeeId?: string;
  pipelineId?: string;
  source?: string;
  priority?: string;
  estimatedValue?: string;
  /** 0-100 override of the stage probability; blank clears it, undefined leaves it unchanged. */
  probability?: string;
  currency?: string;
  expectedClose?: string;
  nextFollowUp?: string;
  tags?: string;
  importedLeadId?: string;
  confirmCustomerId?: string;
  expectedVersion?: number;
  idempotencyKey?: string;
};

async function actorEmployee(session: Session) {
  const [employee] = await currentDb().select().from(employees).where(eq(employees.userId, session.userId)).limit(1);
  return employee ?? null;
}

export async function leadVisible(session: Session) {
  return leadScope(session);
}

async function leadScope(session: Session) {
  if (hasGrant(session, "crm.leads", "tenant")) return undefined;
  const employee = await actorEmployee(session);
  if (!employee) return sql`false`;
  if (hasGrant(session, "crm.leads", "department") && employee.departmentId) {
    return or(eq(leads.assignedEmployeeId, employee.id), eq(leads.departmentId, employee.departmentId));
  }
  return eq(leads.assignedEmployeeId, employee.id);
}

function canReadLeads(session: Session) {
  return Boolean(session.organizationId) && hasGrant(session, "crm.leads", "read");
}

async function nextBusinessNumber(organizationId: string) {
  await currentDb().insert(leadCounters).values({ organizationId, nextValue: 1 }).onConflictDoUpdate({
    target: leadCounters.organizationId,
    set: { nextValue: sql`${leadCounters.nextValue} + 1` },
  });
  const [row] = await currentDb().select().from(leadCounters).where(eq(leadCounters.organizationId, organizationId)).limit(1);
  return `LD-${String(row?.nextValue ?? 1).padStart(5, "0")}`;
}

async function defaultPipeline(departmentId?: string | null) {
  if (departmentId) {
    const [match] = await currentDb().select().from(pipelines).where(and(eq(pipelines.departmentId, departmentId), isNull(pipelines.archivedAt))).limit(1);
    if (match) return match;
  }
  const [fallback] = await currentDb().select().from(pipelines).where(and(eq(pipelines.key, "default"), isNull(pipelines.archivedAt))).limit(1);
  return fallback ?? null;
}

async function firstOpenStage(pipelineId: string) {
  const [stage] = await currentDb()
    .select()
    .from(pipelineStages)
    .where(and(eq(pipelineStages.pipelineId, pipelineId), eq(pipelineStages.kind, "open"), isNull(pipelineStages.archivedAt)))
    .orderBy(asc(pipelineStages.sortOrder))
    .limit(1);
  return stage ?? null;
}

async function resolveCustomer(session: Session, input: LeadInput) {
  if (input.customerId) {
    const allowed = await getCustomer(session, input.customerId);
    if (!allowed || allowed.customer.archivedAt) return { ok: false as const, error: "Choose a customer you can access." };
    return { ok: true as const, id: allowed.customer.id };
  }
  const name = input.newCustomerName?.trim() ?? "";
  if (!name) return { ok: false as const, error: "Choose a customer or enter a new customer name." };
  const email = input.newCustomerEmail ? normalizeEmail(input.newCustomerEmail) : "";
  const phone = input.newCustomerPhone ? normalizePhone(input.newCustomerPhone) : "";
  const emailMatches = email
    ? await currentDb().select({ id: customers.id }).from(customers).where(and(isNull(customers.archivedAt), eq(customers.emailNormalized, email)))
    : [];
  const phoneMatches = phone
    ? await currentDb().select({ id: customers.id }).from(customers).where(and(isNull(customers.archivedAt), eq(customers.phoneNormalized, phone)))
    : [];
  const emailIds = new Set(emailMatches.map((row) => row.id));
  const phoneIds = new Set(phoneMatches.map((row) => row.id));
  if (email && phone && emailIds.size && phoneIds.size && [...emailIds].every((id) => !phoneIds.has(id))) {
    return { ok: false as const, error: "The email and phone point to different customers. Choose the customer explicitly." };
  }
  const matchIds = [...new Set([...emailIds, ...phoneIds])];
  if (matchIds.length > 1) return { ok: false as const, error: "More than one customer matches. Choose the customer explicitly." };
  if (matchIds.length === 1) {
    const allowed = await getCustomer(session, matchIds[0]);
    if (!allowed) return { ok: false as const, error: "A matching customer is outside your access. An owner can link it." };
    if (input.confirmCustomerId !== allowed.customer.id) {
      return { ok: false as const, error: "Confirm this customer before creating the lead.", confirmCustomerId: allowed.customer.id, confirmName: allowed.customer.displayName };
    }
    return { ok: true as const, id: allowed.customer.id };
  }
  const created = await createCustomer(session, { displayName: name, email: input.newCustomerEmail, phone: input.newCustomerPhone });
  if (!created.ok) return created;
  return { ok: true as const, id: created.id };
}

/**
 * Assigning work to someone else needs `<resource>:assign`. Without it a writer may only leave the record
 * unassigned or assign it to their own employee record. Runs inside withTenant.
 */
export async function canAssignTo(session: Session, resource: "crm.leads" | "crm.tasks", employeeId: string | null | undefined) {
  if (!employeeId || hasGrant(session, resource, "assign")) return true;
  const [own] = await currentDb().select({ id: employees.id }).from(employees).where(eq(employees.userId, session.userId)).limit(1);
  return own?.id === employeeId;
}

export async function createLead(session: Session, input: LeadInput) {
  if (!session.organizationId || !hasGrant(session, "crm.leads", "write")) return { ok: false as const, error: "Forbidden" };
  const title = input.title.trim();
  if (!title) return { ok: false as const, error: "Enter a lead title." };
  return withTenant(session, async () => {
    if (!(await canAssignTo(session, "crm.leads", input.assignedEmployeeId))) return { ok: false as const, error: "Forbidden" };
    const customer = await resolveCustomer(session, input);
    if (!customer.ok) return customer;
    const pipeline = input.pipelineId
      ? (await currentDb().select().from(pipelines).where(eq(pipelines.id, input.pipelineId)).limit(1))[0]
      : await defaultPipeline(input.departmentId);
    if (!pipeline) return { ok: false as const, error: "No pipeline is configured." };
    const stage = await firstOpenStage(pipeline.id);
    if (!stage) return { ok: false as const, error: "The pipeline has no open stage." };
    const reserved = await reserveIdempotency(session, "lead.create", input.idempotencyKey, `${title}|${customer.id}`);
    if (!reserved.fresh) {
      if (reserved.conflict || !reserved.recordId) return { ok: false as const, conflict: true, error: "This lead request was already submitted with different details." };
      const [prior] = await currentDb().select().from(leads).where(eq(leads.id, reserved.recordId)).limit(1);
      return { ok: true as const, id: reserved.recordId, businessNumber: prior?.businessNumber ?? "" };
    }
    const businessNumber = await nextBusinessNumber(session.organizationId!);
    const departmentId = input.departmentId || pipeline.departmentId || null;
    // Routing applies only when nobody was chosen; the routed person did not need the assign grant to be picked.
    const assignedEmployeeId = input.assignedEmployeeId || (await pickAssignee(departmentId));
    const [created] = await currentDb().insert(leads).values({
      businessNumber,
      importedLeadId: input.importedLeadId?.trim() || null,
      customerId: customer.id,
      contactId: input.contactId || null,
      departmentId,
      assignedEmployeeId,
      pipelineId: pipeline.id,
      stageId: stage.id,
      title,
      description: input.description?.trim() ?? "",
      source: input.source?.trim() ?? "",
      priority: input.priority === "high" || input.priority === "low" ? input.priority : "normal",
      estimatedValue: input.estimatedValue?.trim() ? input.estimatedValue.trim() : null,
      currency: input.currency?.trim() ?? "",
      expectedClose: input.expectedClose || null,
      nextFollowUp: input.nextFollowUp || null,
      tags: splitTags(input.tags),
      createdBy: session.userId,
    }).returning();
    await finishIdempotency(session, "lead.create", input.idempotencyKey, created.id);
    await noteChange("lead", created.id, "created", 1);
    await currentDb().insert(leadStageEvents).values({ leadId: created.id, toStageId: stage.id, actorId: session.userId, reason: "Created" });
    if (created.assignedEmployeeId) {
      await notifyEvent(session, "lead.assigned", { type: "lead", id: created.id, version: created.recordVersion }, { assigneeEmployeeId: created.assignedEmployeeId, departmentId }, `Lead ${created.businessNumber} was assigned to you.`);
    }
    await currentDb().insert(customerActivities).values({
      customerId: customer.id,
      leadId: created.id,
      kind: "system",
      eventType: "lead.created",
      body: `${created.businessNumber} ${title}`,
      actorId: session.userId,
    });
    return { ok: true as const, id: created.id, businessNumber: created.businessNumber };
  });
}

export async function updateLead(session: Session, id: string, input: LeadInput) {
  if (!hasGrant(session, "crm.leads", "write")) return { ok: false as const, error: "Forbidden" };
  if (!input.title.trim()) return { ok: false as const, error: "Enter a lead title." };
  return withTenant(session, async () => {
    const visible = await leadScope(session);
    const [existing] = await currentDb().select().from(leads).where(and(eq(leads.id, id), visible)).limit(1);
    if (!existing) return { ok: false as const, error: "Forbidden" };
    if (input.expectedVersion === undefined || input.expectedVersion !== existing.recordVersion) return { ok: false as const, conflict: true, error: CONFLICT };
    const probability = input.probability === undefined ? existing.probability : cleanProbability(input.probability);
    if (probability === false) return { ok: false as const, error: "Enter a probability from 0 to 100." };
    const assigneeChanged = (input.assignedEmployeeId || null) !== existing.assignedEmployeeId;
    if (assigneeChanged && !(await canAssignTo(session, "crm.leads", input.assignedEmployeeId))) {
      return { ok: false as const, error: "Forbidden" };
    }
    const [updated] = await currentDb().update(leads).set({
      title: input.title.trim(),
      description: input.description?.trim() ?? "",
      contactId: input.contactId || null,
      departmentId: input.departmentId || null,
      assignedEmployeeId: input.assignedEmployeeId || null,
      source: input.source?.trim() ?? "",
      priority: input.priority === "high" || input.priority === "low" ? input.priority : "normal",
      estimatedValue: input.estimatedValue?.trim() ? input.estimatedValue.trim() : null,
      probability,
      currency: input.currency?.trim() ?? "",
      expectedClose: input.expectedClose || null,
      nextFollowUp: input.nextFollowUp || null,
      tags: splitTags(input.tags),
      recordVersion: sql`${leads.recordVersion} + 1`,
      updatedAt: new Date(),
    }).where(and(eq(leads.id, id), eq(leads.recordVersion, input.expectedVersion ?? -1))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await noteChange("lead", id, "updated", updated.recordVersion);
    await currentDb().insert(customerActivities).values({
      customerId: existing.customerId,
      leadId: id,
      kind: "system",
      eventType: assigneeChanged ? "lead.assigned" : "lead.updated",
      body: input.title.trim(),
      actorId: session.userId,
    });
    if (assigneeChanged && updated.assignedEmployeeId) {
      await notifyEvent(session, "lead.assigned", { type: "lead", id, version: updated.recordVersion }, { assigneeEmployeeId: updated.assignedEmployeeId, departmentId: updated.departmentId }, `Lead ${updated.businessNumber} was assigned to you.`);
    }
    return { ok: true as const };
  });
}

export async function moveLeadStage(session: Session, id: string, stageId: string, reason = "", expectedVersion?: number) {
  if (!hasGrant(session, "crm.leads", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const visible = await leadScope(session);
    const [lead] = await currentDb().select().from(leads).where(and(eq(leads.id, id), visible, isNull(leads.archivedAt))).limit(1);
    if (!lead) return { ok: false as const, error: "Forbidden" };
    const [stage] = await currentDb().select().from(pipelineStages).where(and(eq(pipelineStages.id, stageId), eq(pipelineStages.pipelineId, lead.pipelineId), isNull(pipelineStages.archivedAt))).limit(1);
    if (!stage) return { ok: false as const, error: "That stage is not in this pipeline." };
    if (stage.kind === "lost" && !reason.trim()) return { ok: false as const, error: "A lost lead needs a reason." };
    if (stage.id === lead.stageId) return { ok: true as const };
    if (expectedVersion === undefined || expectedVersion !== lead.recordVersion) return { ok: false as const, conflict: true, error: CONFLICT };
    const missing = await missingStageFields(stage.id, lead);
    if (missing.length) return { ok: false as const, error: `Fill in ${missing.join(", ")} before moving to ${stage.name}.` };
    const status = stage.kind === "won" ? "won" : stage.kind === "lost" ? "lost" : "open";
    const [moved] = await currentDb().update(leads).set({
      stageId: stage.id,
      status,
      lostReason: stage.kind === "lost" ? reason.trim() : lead.lostReason,
      recordVersion: sql`${leads.recordVersion} + 1`,
      updatedAt: new Date(),
    }).where(and(eq(leads.id, id), eq(leads.recordVersion, expectedVersion))).returning();
    if (!moved) return { ok: false as const, conflict: true, error: CONFLICT };
    await noteChange("lead", id, "stage", moved.recordVersion);
    await currentDb().insert(leadStageEvents).values({ leadId: id, fromStageId: lead.stageId, toStageId: stage.id, reason: reason.trim(), actorId: session.userId });
    await currentDb().insert(customerActivities).values({
      customerId: lead.customerId,
      leadId: id,
      kind: "system",
      eventType: "lead.stage",
      body: stage.name,
      actorId: session.userId,
    });
    await runStageAutomation(session, moved, stage.name);
    return { ok: true as const };
  });
}

export async function archiveLead(session: Session, id: string) {
  if (!hasGrant(session, "crm.leads", "archive")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const visible = await leadScope(session);
    const [lead] = await currentDb().update(leads).set({ archivedAt: new Date(), updatedAt: new Date() }).where(and(eq(leads.id, id), visible, isNull(leads.archivedAt))).returning();
    if (!lead) return { ok: false as const, error: "Forbidden" };
    await currentDb().insert(customerActivities).values({ customerId: lead.customerId, leadId: id, kind: "system", eventType: "lead.archived", body: lead.businessNumber, actorId: session.userId });
    return { ok: true as const };
  });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type LeadListQuery = {
  q?: string;
  pipeline?: string;
  stage?: string;
  assigned?: string;
  department?: string;
  status?: string;
  archived?: string;
  page?: number;
  pageSize?: number;
  pipelines?: string[];
  stages?: string[];
  departments?: string[];
  statuses?: string[];
  priorities?: string[];
  businessNumber?: string;
  title?: string;
  customer?: string;
  source?: string;
  valueMin?: string;
  valueMax?: string;
  /** Restrict to these records (selected-row export). An empty list matches nothing. */
  ids?: string[];
  sort?: { id: string; desc: boolean } | null;
};

export const LEAD_SORTS = ["business_number", "title", "customer", "stage", "status", "source", "priority", "estimated_value", "updated"] as const;

function leadOrder(sort: LeadListQuery["sort"]) {
  if (!sort) return [desc(leads.updatedAt), desc(leads.id)];
  const column = {
    business_number: leads.businessNumber,
    title: leads.title,
    customer: customers.displayName,
    stage: pipelineStages.sortOrder,
    status: leads.status,
    source: leads.source,
    priority: sql`case ${leads.priority} when 'low' then 0 when 'normal' then 1 when 'high' then 2 else 3 end`,
    estimated_value: leads.estimatedValue,
    updated: leads.updatedAt,
  }[sort.id] ?? leads.updatedAt;
  return [sort.desc ? sql`${column} desc nulls last` : sql`${column} asc nulls last`, sort.desc ? desc(leads.id) : asc(leads.id)];
}

export async function listLeads(session: Session, query: LeadListQuery) {
  if (!canReadLeads(session)) return null;
  const PAGE_SIZE = Math.min(Math.max(query.pageSize ?? DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);
  return withTenant(session, async () => {
    const page = Math.max(1, query.page ?? 1);
    const visible = await leadScope(session);
    const filters = [query.archived === "yes" ? sql`${leads.archivedAt} is not null` : isNull(leads.archivedAt)];
    if (visible) filters.push(visible);
    const ids = (values: (string | undefined)[]) => values.filter((value): value is string => Boolean(value && UUID.test(value)));
    const pipelineIds = ids([query.pipeline, ...(query.pipelines ?? [])]);
    if (pipelineIds.length) filters.push(inArray(leads.pipelineId, pipelineIds));
    const stageIds = ids([query.stage, ...(query.stages ?? [])]);
    if (stageIds.length) filters.push(inArray(leads.stageId, stageIds));
    const assigned = ids([query.assigned]);
    if (assigned.length) filters.push(inArray(leads.assignedEmployeeId, assigned));
    const departmentIds = ids([query.department, ...(query.departments ?? [])]);
    if (departmentIds.length) filters.push(inArray(leads.departmentId, departmentIds));
    const statuses = [query.status, ...(query.statuses ?? [])].filter((value): value is string => value === "open" || value === "won" || value === "lost");
    if (statuses.length) filters.push(inArray(leads.status, statuses));
    const priorities = (query.priorities ?? []).filter((value) => ["low", "normal", "high"].includes(value));
    if (priorities.length) filters.push(inArray(leads.priority, priorities));
    if (query.businessNumber?.trim()) filters.push(ilike(leads.businessNumber, `%${query.businessNumber.trim()}%`));
    if (query.title?.trim()) filters.push(ilike(leads.title, `%${query.title.trim()}%`));
    if (query.customer?.trim()) filters.push(ilike(customers.displayName, `%${query.customer.trim()}%`));
    if (query.source?.trim()) filters.push(ilike(leads.source, `%${query.source.trim()}%`));
    if (query.valueMin) filters.push(sql`${leads.estimatedValue} >= ${query.valueMin}::numeric`);
    if (query.valueMax) filters.push(sql`${leads.estimatedValue} <= ${query.valueMax}::numeric`);
    if (query.ids) filters.push(query.ids.length ? inArray(leads.id, ids(query.ids)) : sql`false`);
    const term = query.q?.trim();
    if (term) {
      const pattern = `%${term}%`;
      filters.push(or(ilike(leads.title, pattern), ilike(leads.businessNumber, pattern), ilike(leads.importedLeadId, pattern), sql`${leads.id}::text ilike ${pattern}`)!);
    }
    const where = and(...filters);
    const [count] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(leads)
      .innerJoin(customers, eq(customers.id, leads.customerId))
      .where(where);
    const rows = await currentDb().select({
      lead: leads,
      customerName: customers.displayName,
      stageName: pipelineStages.name,
      stageKind: pipelineStages.kind,
    }).from(leads)
      .innerJoin(customers, eq(customers.id, leads.customerId))
      .innerJoin(pipelineStages, eq(pipelineStages.id, leads.stageId))
      .where(where)
      .orderBy(...leadOrder(query.sort))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE);
    return { rows, page, pageSize: PAGE_SIZE, total: count?.n ?? 0, pageCount: Math.max(1, Math.ceil((count?.n ?? 0) / PAGE_SIZE)) };
  });
}

export async function getLead(session: Session, id: string) {
  if (!canReadLeads(session)) return null;
  return withTenant(session, async () => {
    const visible = await leadScope(session);
    const [row] = await currentDb().select({
      lead: leads,
      customerName: customers.displayName,
      stageName: pipelineStages.name,
      stageKind: pipelineStages.kind,
      stageProbability: pipelineStages.probability,
      pipelineName: pipelines.name,
    }).from(leads)
      .innerJoin(customers, eq(customers.id, leads.customerId))
      .innerJoin(pipelineStages, eq(pipelineStages.id, leads.stageId))
      .innerJoin(pipelines, eq(pipelines.id, leads.pipelineId))
      .where(and(eq(leads.id, id), visible))
      .limit(1);
    if (!row) return null;
    const [history, activity, stages] = await Promise.all([
      currentDb().select().from(leadStageEvents).where(eq(leadStageEvents.leadId, id)).orderBy(desc(leadStageEvents.createdAt)),
      hasGrant(session, "crm.activity", "read")
        ? currentDb().select().from(customerActivities).where(and(eq(customerActivities.leadId, id), eq(customerActivities.kind, "system"))).orderBy(desc(customerActivities.createdAt))
        : Promise.resolve([]),
      currentDb().select().from(pipelineStages).where(and(eq(pipelineStages.pipelineId, row.lead.pipelineId), isNull(pipelineStages.archivedAt))).orderBy(asc(pipelineStages.sortOrder)),
    ]);
    const today = await reportingDate();
    const custom = await customFields(session, "lead", id);
    const nextAction = row.lead.archivedAt
      ? ""
      : row.lead.nextFollowUp && row.lead.nextFollowUp < today
        ? "The next follow-up date is overdue."
        : row.lead.status === "open" && !row.lead.assignedEmployeeId
          ? "This lead is not assigned."
          : "";
    const probability = effectiveProbability(row.lead, { probability: row.stageProbability });
    return { ...row, history, activity, stages, nextAction, custom, probability, weighted: weightedValue(row.lead.estimatedValue, probability) };
  });
}

export async function saveLeadCustom(session: Session, leadId: string, fieldId: string, value: string, expectedVersion?: number) {
  if (!hasGrant(session, "crm.leads", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const visible = await leadScope(session);
    const [lead] = await currentDb().select({ id: leads.id }).from(leads).where(and(eq(leads.id, leadId), visible)).limit(1);
    if (!lead) return { ok: false as const, error: "Forbidden" };
    return saveConfigurableValue(session, fieldId, leadId, value, { skipRecalc: true, expectedVersion });
  });
}

export async function pipelineBoard(session: Session, pipelineId: string, query: { q?: string; assigned?: string; department?: string; from?: string; to?: string; take?: Record<string, number> }) {
  if (!canReadLeads(session) || !hasGrant(session, "crm.pipeline", "read")) return null;
  return withTenant(session, async () => {
    const [pipeline] = await currentDb().select().from(pipelines).where(eq(pipelines.id, pipelineId)).limit(1);
    if (!pipeline) return null;
    const stages = await currentDb().select().from(pipelineStages).where(and(eq(pipelineStages.pipelineId, pipelineId), isNull(pipelineStages.archivedAt))).orderBy(asc(pipelineStages.sortOrder));
    const visible = await leadScope(session);
    const filters = [eq(leads.pipelineId, pipelineId), isNull(leads.archivedAt)];
    if (visible) filters.push(visible);
    if (query.assigned) filters.push(eq(leads.assignedEmployeeId, query.assigned));
    if (query.department) filters.push(eq(leads.departmentId, query.department));
    if (query.q?.trim()) filters.push(ilike(leads.title, `%${query.q.trim()}%`));
    if (query.from) filters.push(sql`${leads.expectedClose} >= ${query.from}::date`);
    if (query.to) filters.push(sql`${leads.expectedClose} <= ${query.to}::date`);
    const rows: { lead: typeof leads.$inferSelect; customerName: string }[] = [];
    const shown: Record<string, number> = {};
    for (const stage of stages) {
      const limit = Math.min(500, Math.max(25, query.take?.[stage.id] ?? 25));
      shown[stage.id] = limit;
      const batch = await currentDb().select({ lead: leads, customerName: customers.displayName }).from(leads).innerJoin(customers, eq(customers.id, leads.customerId)).where(and(...filters, eq(leads.stageId, stage.id))).orderBy(desc(leads.updatedAt)).limit(limit);
      rows.push(...batch);
    }
    const counts = await currentDb().select({
      stageId: leads.stageId,
      n: sql<number>`count(*)::int`,
      value: sql<string>`coalesce(sum(${leads.estimatedValue}), 0)::text`,
      // E107: null (blank), not 0, when no lead in the stage has both a value and a probability.
      weighted: sql<string | null>`round(sum(${leads.estimatedValue} * coalesce(${leads.probability}, (select ps.probability from pipeline_stages ps where ps.id = ${leads.stageId})) / 100), 2)::text`,
    }).from(leads).where(and(...filters)).groupBy(leads.stageId);
    return { pipeline, stages, rows, counts, shown };
  });
}

export async function listPipelines(session: Session) {
  if (!session.organizationId || !hasGrant(session, "crm.pipeline", "read")) return [];
  return withTenant(session, () => currentDb().select().from(pipelines).where(isNull(pipelines.archivedAt)).orderBy(asc(pipelines.name)));
}

export async function leadsForCustomer(session: Session, customerId: string) {
  if (!canReadLeads(session)) return [];
  return withTenant(session, async () => {
    const visible = await leadScope(session);
    return currentDb().select({ lead: leads, stageName: pipelineStages.name }).from(leads)
      .innerJoin(pipelineStages, eq(pipelineStages.id, leads.stageId))
      .where(and(eq(leads.customerId, customerId), isNull(leads.archivedAt), visible))
      .orderBy(desc(leads.updatedAt));
  });
}

export async function openLeadCount(session: Session) {
  if (!canReadLeads(session)) return null;
  return withTenant(session, async () => {
    const visible = await leadScope(session);
    const [row] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(leads)
      .where(and(visible, isNull(leads.archivedAt), eq(leads.status, "open")));
    return row?.n ?? 0;
  });
}

export async function crmDashboard(session: Session, days = 30) {
  if (!canReadLeads(session) && !hasGrant(session, "crm.tasks", "read")) return null;
  return withTenant(session, async () => {
    const today = await reportingDate();
    const visible = canReadLeads(session) ? await leadScope(session) : sql`false`;
    const filters = [isNull(leads.archivedAt)];
    if (visible) filters.push(visible);
    const where = and(...filters);
    const [totals] = await currentDb().select({
      active: sql<number>`count(*) filter (where ${leads.status} = 'open')::int`,
      won: sql<number>`count(*) filter (where ${leads.status} = 'won' and ${leads.updatedAt} >= now() - (${days} || ' days')::interval)::int`,
      lost: sql<number>`count(*) filter (where ${leads.status} = 'lost' and ${leads.updatedAt} >= now() - (${days} || ' days')::interval)::int`,
      value: sql<string>`coalesce(sum(${leads.estimatedValue}) filter (where ${leads.status} = 'open'), 0)::text`,
    }).from(leads).where(where);
    const stages = await currentDb().select({
      name: pipelineStages.name,
      n: sql<number>`count(*)::int`,
    }).from(leads).innerJoin(pipelineStages, eq(pipelineStages.id, leads.stageId)).where(and(where, eq(leads.status, "open"))).groupBy(pipelineStages.name, pipelineStages.sortOrder).orderBy(asc(pipelineStages.sortOrder));
    const employee = await actorEmployee(session);
    const assigned = employee
      ? (await currentDb().select({ n: sql<number>`count(*)::int` }).from(leads).where(and(where, eq(leads.assignedEmployeeId, employee.id), eq(leads.status, "open"))))[0]?.n ?? 0
      : 0;
    const [people] = await currentDb().select({
      created: sql<number>`count(*) filter (where ${customers.createdAt} >= now() - (${days} || ' days')::interval)::int`,
    }).from(customers).where(isNull(customers.archivedAt));
    return {
      today,
      days,
      active: totals?.active ?? 0,
      won: totals?.won ?? 0,
      lost: totals?.lost ?? 0,
      estimatedValue: totals?.value ?? "0",
      stages,
      assigned,
      employeeId: employee?.id ?? null,
      newCustomers: hasGrant(session, "crm.customers", "tenant") ? people?.created ?? 0 : null,
    };
  });
}

export async function reportingDate() {
  const [org] = await currentDb().select({ tz: organizations.reportingTimezone }).from(organizations).where(sql`${organizations.id} = app_current_org()`).limit(1);
  const zone = org?.tz || "UTC";
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  } catch {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  }
}

export async function leadChoices(session: Session) {
  if (!canReadLeads(session)) return { employees: [], departments: [], customers: [], pipelines: [], stages: [], leads: [] };
  return withTenant(session, async () => {
    const [people, teams, boards, stages] = await Promise.all([
      currentDb().select().from(employees).orderBy(asc(employees.displayName)),
      currentDb().select().from(departments).orderBy(asc(departments.name)),
      currentDb().select().from(pipelines).where(isNull(pipelines.archivedAt)).orderBy(asc(pipelines.name)),
      currentDb().select({ id: pipelineStages.id, name: pipelineStages.name, pipelineId: pipelineStages.pipelineId })
        .from(pipelineStages).where(isNull(pipelineStages.archivedAt)).orderBy(asc(pipelineStages.pipelineId), asc(pipelineStages.sortOrder)),
    ]);
    return { employees: people, departments: teams, customers: [] as { id: string; displayName: string }[], pipelines: boards, stages, leads: [] as { id: string; title: string; businessNumber: string }[] };
  });
}

export async function findLeadByImportedId(importedLeadId: string) {
  if (!importedLeadId) return [];
  return currentDb().select().from(leads).where(and(eq(leads.importedLeadId, importedLeadId), isNull(leads.archivedAt)));
}

/** The lead's own probability (0-100) if set, else its stage's default, else blank. */
export function effectiveProbability(lead: { probability: string | null }, stage: { probability: string | null }) {
  return lead.probability ?? stage.probability ?? null;
}

/** E107 weighted pipeline value: estimated value x probability / 100. Blank when either input is blank. */
export function weightedValue(estimatedValue: string | null, probability: string | null) {
  if (estimatedValue == null || probability == null) return null;
  return new Decimal(estimatedValue).times(probability).dividedBy(100).toFixed(2);
}

/**
 * Records that a person qualified the lead. The first mark stands; later calls change nothing.
 * Qualification is manual until the client defines "qualified" (TECH_PLAN_GAP_CLOSURE.md section 7).
 */
export async function markLeadQualified(session: Session, id: string) {
  if (!session.organizationId || !hasGrant(session, "crm.leads", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [lead] = await currentDb().select({ id: leads.id, qualifiedAt: leads.qualifiedAt }).from(leads).where(and(eq(leads.id, id), await leadScope(session))).limit(1);
    if (!lead) return { ok: false as const, error: "Forbidden" };
    if (lead.qualifiedAt) return { ok: true as const, already: true };
    const [updated] = await currentDb().update(leads).set({ qualifiedAt: new Date(), qualifiedBy: session.userId, recordVersion: sql`${leads.recordVersion} + 1`, updatedAt: new Date() })
      .where(and(eq(leads.id, id), isNull(leads.qualifiedAt))).returning({ version: leads.recordVersion });
    if (updated) await noteChange("lead", id, "qualified", updated.version);
    return { ok: true as const, already: !updated };
  });
}
