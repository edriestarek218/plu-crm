import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { isUuid } from "../analytics/crm-activity";
import { customerVisibility } from "../crm/customers";
import { leadVisible } from "../crm/leads";
import {
  customers,
  departments,
  employees,
  leads,
  materialLogEntries,
  operationalHandovers,
  qualityChecklistRunItems,
  qualityChecklistRuns,
  qualityChecklistTemplateItems,
  qualityChecklistTemplates,
  technicalApprovalAlternates,
  technicalApprovals,
  trainingCompetencies,
} from "../db/schema";
import { flowerWasteRatio } from "../equations/operations";
import { CONFLICT, noteChange } from "../ops/changes";
import { handoverVisible, ownScope } from "../sales/operations";
import { currentDb, withTenant } from "../tenant";

const DECIMAL = /^\d+(\.\d{1,4})?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const PAYMENT_STATUSES = ["unpaid", "deposit_paid", "paid_in_full", "credit_terms"] as const;
export const MATERIAL_TYPES = ["consumption", "waste", "damage", "extra_cost"] as const;
export const TRAINING_LEVELS = ["beginner", "developing", "competent", "expert"] as const;
export const TRAINING_STATUSES = ["planned", "in_progress", "ready_for_review", "signed_off"] as const;
export const CHECKLIST_ANSWERS = ["pass", "fail", "na"] as const;

const forbidden = { ok: false as const, error: "Forbidden" };
const fail = (error: string) => ({ ok: false as const, error });
const orgToday = sql`(now() at time zone (select reporting_timezone from organizations where id = app_current_org()))::date`;

async function me(session: Session) {
  const [row] = await currentDb().select({ id: employees.id, departmentId: employees.departmentId }).from(employees).where(eq(employees.userId, session.userId)).limit(1);
  return row ?? null;
}

async function visibleHandover(session: Session, id: string) {
  if (!isUuid(id)) return null;
  const scope = await handoverVisible(session);
  const [row] = await currentDb().select().from(operationalHandovers).where(and(eq(operationalHandovers.id, id), scope)).limit(1);
  return row ?? null;
}

// ---------------------------------------------------------------- Handover form (JD §4.4)

export type HandoverFormInput = {
  department?: string;
  leadId?: string;
  externalOrderRefId?: string;
  customerId?: string;
  orderNumber?: string;
  service?: string;
  specification?: string;
  quantity?: string;
  scheduledAt?: string;
  location?: string;
  approvedPrice?: string;
  approvedDiscount?: string;
  paymentStatus?: string;
  specialRequirements?: string;
};

/** The JD §4.4 fields a handover still lacks before it can be submitted. Discount and special requirements are optional. */
export function missingHandoverFields(row: typeof operationalHandovers.$inferSelect) {
  const missing: string[] = [];
  if (!row.customerId) missing.push("customer");
  if (!row.orderNumber.trim()) missing.push("order number");
  if (!row.service.trim()) missing.push("service");
  if (!row.specification.trim()) missing.push("specification");
  if (row.quantity == null) missing.push("quantity");
  if (!row.scheduledAt) missing.push("date and time");
  if (!row.location.trim()) missing.push("location");
  if (row.approvedPrice == null) missing.push("approved price");
  if (!row.paymentStatus) missing.push("payment status");
  if (!row.leadId && !row.externalOrderRefId) missing.push("linked lead or order");
  return missing;
}

/** Creates or edits a draft (or returned) structured handover. Sales only, within the caller's handover scope. */
export async function saveHandoverForm(session: Session, input: HandoverFormInput & { id?: string; expectedVersion?: number }) {
  if (!session.organizationId || !hasGrant(session, "sales.evidence", "write")) return forbidden;
  for (const [label, value] of [["lead", input.leadId], ["order", input.externalOrderRefId], ["customer", input.customerId]] as const) {
    if (value?.trim() && !isUuid(value.trim())) return fail(`The ${label} ID is not valid.`);
  }
  for (const [label, value] of [["quantity", input.quantity], ["approved price", input.approvedPrice], ["approved discount", input.approvedDiscount]] as const) {
    if (value?.trim() && !DECIMAL.test(value.trim())) return fail(`Enter the ${label} as a number.`);
  }
  if (input.quantity?.trim() && Number(input.quantity) <= 0) return fail("The quantity must be more than zero.");
  const scheduledAt = input.scheduledAt?.trim() ? new Date(input.scheduledAt) : null;
  if (scheduledAt && Number.isNaN(scheduledAt.getTime())) return fail("The date and time is not valid.");
  const paymentStatus = input.paymentStatus?.trim() ?? "";
  if (paymentStatus && !PAYMENT_STATUSES.includes(paymentStatus as never)) return fail("Choose a payment status.");
  return withTenant(session, async () => {
    const leadId = input.leadId?.trim() || null;
    const customerId = input.customerId?.trim() || null;
    if (leadId && !(await currentDb().select({ id: leads.id }).from(leads).where(and(eq(leads.id, leadId), await leadVisible(session))).limit(1)).length) return fail("The lead was not found in your scope.");
    if (customerId && !(await currentDb().select({ id: customers.id }).from(customers).where(and(eq(customers.id, customerId), await customerVisibility(session))).limit(1)).length) return fail("The customer was not found in your scope.");
    const values = {
      department: input.department?.trim() ?? "",
      leadId,
      externalOrderRefId: input.externalOrderRefId?.trim() || null,
      customerId,
      orderNumber: input.orderNumber?.trim() ?? "",
      service: input.service?.trim() ?? "",
      specification: input.specification?.trim() ?? "",
      quantity: input.quantity?.trim() || null,
      scheduledAt,
      location: input.location?.trim() ?? "",
      approvedPrice: input.approvedPrice?.trim() || null,
      approvedDiscount: input.approvedDiscount?.trim() || null,
      paymentStatus,
      specialRequirements: input.specialRequirements?.trim() ?? "",
    };
    if (!input.id) {
      const [created] = await currentDb().insert(operationalHandovers).values({ ...values, formState: "draft", handoverStatus: "pending", actorId: session.userId }).returning();
      await noteChange("operational_handover", created.id, "draft", created.recordVersion);
      return { ok: true as const, id: created.id };
    }
    const current = await visibleHandover(session, input.id);
    if (!current || !(await ownScopeAllows(session, current.id))) return fail("Handover not found.");
    if (current.formState !== "draft" && current.formState !== "returned") return fail("Only a draft or returned handover can be edited.");
    const [updated] = await currentDb().update(operationalHandovers).set({ ...values, recordVersion: sql`${operationalHandovers.recordVersion} + 1`, updatedAt: new Date() })
      .where(and(eq(operationalHandovers.id, current.id), eq(operationalHandovers.recordVersion, input.expectedVersion ?? -1))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await noteChange("operational_handover", updated.id, "edited", updated.recordVersion);
    return { ok: true as const, id: updated.id };
  });
}

/** Sales edits only within its own handover scope, not through the Operations review visibility. Runs inside withTenant. */
async function ownScopeAllows(session: Session, id: string) {
  const scope = await ownScope(session, "handover");
  return (await currentDb().select({ id: operationalHandovers.id }).from(operationalHandovers).where(and(eq(operationalHandovers.id, id), scope)).limit(1)).length > 0;
}

export async function submitHandoverForm(session: Session, id: string, expectedVersion: number) {
  if (!session.organizationId || !hasGrant(session, "sales.evidence", "write")) return forbidden;
  return withTenant(session, async () => {
    const current = await visibleHandover(session, id);
    if (!current || !(await ownScopeAllows(session, id))) return fail("Handover not found.");
    if (current.formState !== "draft" && current.formState !== "returned") return fail("Only a draft or returned handover can be submitted.");
    const missing = missingHandoverFields(current);
    if (missing.length) return fail(`Complete the handover first: ${missing.join(", ")}.`);
    const [updated] = await currentDb().update(operationalHandovers).set({
      formState: "submitted", submittedBy: session.userId, submittedAt: new Date(), returnGaps: [], recordVersion: sql`${operationalHandovers.recordVersion} + 1`, updatedAt: new Date(),
    }).where(and(eq(operationalHandovers.id, id), eq(operationalHandovers.recordVersion, expectedVersion))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await noteChange("operational_handover", id, "submitted", updated.recordVersion);
    return { ok: true as const };
  });
}

/** Operations accepts a submitted handover, or returns it to Sales with the listed gaps. Nobody reviews their own submission. */
export async function reviewHandoverForm(session: Session, id: string, decision: "accept" | "return", gaps: string[], expectedVersion: number) {
  if (!session.organizationId || !hasGrant(session, "operations.workspace", "write")) return forbidden;
  const listed = gaps.map((gap) => gap.trim()).filter(Boolean);
  if (decision === "return" && listed.length === 0) return fail("List at least one gap for Sales to fix.");
  if (decision !== "accept" && decision !== "return") return fail("Choose accept or return.");
  return withTenant(session, async () => {
    const current = await visibleHandover(session, id);
    if (!current) return fail("Handover not found.");
    if (current.formState !== "submitted") return fail("Only a submitted handover can be reviewed.");
    if (current.submittedBy === session.userId) return fail("You cannot review a handover you submitted.");
    const now = new Date();
    const [updated] = await currentDb().update(operationalHandovers).set(decision === "accept"
      ? { formState: "accepted", handoverStatus: "complete", completedAt: now, reviewedBy: session.userId, reviewedAt: now, recordVersion: sql`${operationalHandovers.recordVersion} + 1`, updatedAt: now }
      : { formState: "returned", returnGaps: listed, returnCount: sql`${operationalHandovers.returnCount} + 1`, reviewedBy: session.userId, reviewedAt: now, recordVersion: sql`${operationalHandovers.recordVersion} + 1`, updatedAt: now },
    ).where(and(eq(operationalHandovers.id, id), eq(operationalHandovers.recordVersion, expectedVersion))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await noteChange("operational_handover", id, decision === "accept" ? "accepted" : "returned", updated.recordVersion);
    return { ok: true as const };
  });
}

/** One handover with its approvals, checklist runs and material entries. */
export async function getHandover(session: Session, id: string) {
  if (!session.organizationId || (!hasGrant(session, "sales.evidence", "read") && !hasGrant(session, "operations.workspace", "read"))) return null;
  return withTenant(session, async () => {
    const handover = await visibleHandover(session, id);
    if (!handover) return null;
    const approvals = await currentDb().select({ approval: technicalApprovals, department: departments.name }).from(technicalApprovals)
      .leftJoin(departments, eq(departments.id, technicalApprovals.departmentId))
      .where(eq(technicalApprovals.handoverId, id)).orderBy(desc(technicalApprovals.createdAt));
    const runs = await currentDb().select().from(qualityChecklistRuns).where(eq(qualityChecklistRuns.handoverId, id)).orderBy(desc(qualityChecklistRuns.createdAt));
    const items = runs.length ? await currentDb().select().from(qualityChecklistRunItems).where(inArray(qualityChecklistRunItems.runId, runs.map((run) => run.id))).orderBy(asc(qualityChecklistRunItems.sortOrder)) : [];
    const materials = await currentDb().select().from(materialLogEntries).where(eq(materialLogEntries.handoverId, id)).orderBy(desc(materialLogEntries.occurredOn));
    const [customer] = handover.customerId ? await currentDb().select({ name: customers.displayName }).from(customers).where(and(eq(customers.id, handover.customerId), await customerVisibility(session))).limit(1) : [];
    return {
      handover,
      customerName: customer?.name ?? null,
      missing: missingHandoverFields(handover),
      approvals,
      runs: runs.map((run) => ({ ...run, items: items.filter((item) => item.runId === run.id) })),
      materials,
      departments: await currentDb().select({ id: departments.id, name: departments.name }).from(departments).orderBy(departments.name),
    };
  });
}

// ---------------------------------------------------------------- Technical approval (JD §4.2, §4.5)

/** How the caller may approve for a department: holding the grant in that department, or as its appointed alternate. Runs inside withTenant. */
async function approverBasis(session: Session, departmentId: string) {
  const mine = await me(session);
  if (!mine) return null;
  if (mine.departmentId === departmentId && hasGrant(session, "operations.technical_approval", "approve")) return "grant" as const;
  const [alternate] = await currentDb().select().from(technicalApprovalAlternates).where(eq(technicalApprovalAlternates.departmentId, departmentId)).limit(1);
  return alternate?.employeeId === mine.id ? ("alternate" as const) : null;
}

export async function requestTechnicalApproval(session: Session, handoverId: string, departmentId: string) {
  if (!session.organizationId || !hasGrant(session, "operations.workspace", "write")) return forbidden;
  if (!isUuid(departmentId)) return fail("Choose a department.");
  return withTenant(session, async () => {
    const handover = await visibleHandover(session, handoverId);
    if (!handover) return fail("Handover not found.");
    if (handover.formState !== "accepted") return fail("Operations must accept the handover before technical approval.");
    const existing = await currentDb().select({ status: technicalApprovals.status }).from(technicalApprovals)
      .where(and(eq(technicalApprovals.handoverId, handoverId), eq(technicalApprovals.departmentId, departmentId), inArray(technicalApprovals.status, ["pending", "approved"])));
    if (existing.length) return fail(`This department's approval is already ${existing[0].status}.`);
    const [created] = await currentDb().insert(technicalApprovals).values({ handoverId, departmentId, requestedBy: session.userId }).returning();
    await noteChange("technical_approval", created.id, "requested", 1);
    return { ok: true as const, id: created.id };
  });
}

/** Approve or reject. Never automatic; the requester and the handover's submitter can never decide; reject needs a note. */
export async function decideTechnicalApproval(session: Session, id: string, decision: "approved" | "rejected", note: string, expectedVersion: number) {
  if (!session.organizationId) return forbidden;
  if (decision !== "approved" && decision !== "rejected") return fail("Choose approve or reject.");
  if (decision === "rejected" && !note.trim()) return fail("Give a reason for the rejection.");
  if (!isUuid(id)) return fail("Approval not found.");
  return withTenant(session, async () => {
    const [approval] = await currentDb().select().from(technicalApprovals).where(eq(technicalApprovals.id, id)).limit(1);
    if (!approval) return fail("Approval not found.");
    const basis = await approverBasis(session, approval.departmentId);
    if (!basis) return forbidden;
    if (approval.status !== "pending") return fail(`This approval is already ${approval.status}.`);
    const [handover] = await currentDb().select({ submittedBy: operationalHandovers.submittedBy }).from(operationalHandovers).where(eq(operationalHandovers.id, approval.handoverId)).limit(1);
    if (approval.requestedBy === session.userId || handover?.submittedBy === session.userId) return fail("You cannot approve work you submitted or asked approval for.");
    const [updated] = await currentDb().update(technicalApprovals).set({
      status: decision, note: note.trim(), decidedBy: session.userId, decidedAs: basis, decidedAt: new Date(), recordVersion: sql`${technicalApprovals.recordVersion} + 1`,
    }).where(and(eq(technicalApprovals.id, id), eq(technicalApprovals.recordVersion, expectedVersion), eq(technicalApprovals.status, "pending"))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await noteChange("technical_approval", id, decision, updated.recordVersion);
    return { ok: true as const };
  });
}

/** Appoints (or clears, with a blank employee) the alternate approver for a department. Managers only. */
export async function setApprovalAlternate(session: Session, departmentId: string, employeeId: string) {
  if (!session.organizationId || !hasGrant(session, "operations.workspace", "admin")) return forbidden;
  if (!isUuid(departmentId) || (employeeId && !isUuid(employeeId))) return fail("Choose a department and an employee.");
  return withTenant(session, async () => {
    if (!employeeId) {
      await currentDb().delete(technicalApprovalAlternates).where(eq(technicalApprovalAlternates.departmentId, departmentId));
    } else {
      await currentDb().insert(technicalApprovalAlternates).values({ departmentId, employeeId, appointedBy: session.userId })
        .onConflictDoUpdate({ target: [technicalApprovalAlternates.organizationId, technicalApprovalAlternates.departmentId], set: { employeeId, appointedBy: session.userId, appointedAt: new Date() } });
    }
    await noteChange("technical_approval_alternate", departmentId, employeeId ? "appointed" : "cleared", 1);
    return { ok: true as const };
  });
}

/** Per department: grant holders, the alternate, and the pending approvals the caller may decide. */
export async function approvalBoard(session: Session) {
  if (!session.organizationId || !hasGrant(session, "operations.workspace", "read")) return null;
  return withTenant(session, async () => {
    const depts = await currentDb().select({ id: departments.id, name: departments.name }).from(departments).orderBy(departments.name);
    const holders = await currentDb().execute<{ department_id: string; name: string }>(sql`
      select distinct e.department_id, e.display_name as name from employees e
      join users u on u.id = e.user_id and u.active
      join user_roles ur on ur.user_id = e.user_id
      join permission_grants pg on pg.role_id = ur.role_id and pg.organization_id = app_current_org() and pg.resource = 'operations.technical_approval' and pg.action = 'approve'
      order by e.display_name`);
    const alternates = await currentDb().select({ departmentId: technicalApprovalAlternates.departmentId, employeeId: technicalApprovalAlternates.employeeId, name: employees.displayName })
      .from(technicalApprovalAlternates).leftJoin(employees, eq(employees.id, technicalApprovalAlternates.employeeId));
    const pending = await currentDb().select({ approval: technicalApprovals, orderNumber: operationalHandovers.orderNumber }).from(technicalApprovals)
      .innerJoin(operationalHandovers, eq(operationalHandovers.id, technicalApprovals.handoverId))
      .where(eq(technicalApprovals.status, "pending")).orderBy(asc(technicalApprovals.createdAt));
    const mine = [];
    for (const row of pending) if (await approverBasis(session, row.approval.departmentId)) mine.push(row);
    const people = hasGrant(session, "operations.workspace", "admin") ? await currentDb().select({ id: employees.id, name: employees.displayName }).from(employees).where(eq(employees.confidential, false)).orderBy(employees.displayName) : [];
    return {
      departments: depts.map((dept) => ({
        ...dept,
        holders: holders.filter((row) => row.department_id === dept.id).map((row) => row.name),
        alternate: alternates.find((row) => row.departmentId === dept.id) ?? null,
      })),
      pending: mine,
      people,
    };
  });
}

// ---------------------------------------------------------------- Quality checklists (JD §4.5)

export async function listChecklistTemplates(session: Session) {
  if (!session.organizationId || !hasGrant(session, "operations.workspace", "read")) return null;
  return withTenant(session, async () => {
    const templates = await currentDb().select().from(qualityChecklistTemplates).orderBy(qualityChecklistTemplates.kind);
    const items = await currentDb().select().from(qualityChecklistTemplateItems).orderBy(asc(qualityChecklistTemplateItems.sortOrder));
    return templates.map((template) => ({ ...template, items: items.filter((item) => item.templateId === template.id) }));
  });
}

/** Adds an item (no id) or edits one. Managers only. Past runs keep their own copy. */
export async function saveChecklistItem(session: Session, input: { templateId: string; id?: string; label: string; required: boolean; active: boolean; sortOrder?: number }) {
  if (!session.organizationId || !hasGrant(session, "operations.workspace", "admin")) return forbidden;
  const label = input.label.trim();
  if (!label) return fail("Enter the checklist item.");
  if (!isUuid(input.templateId) || (input.id && !isUuid(input.id))) return fail("Checklist not found.");
  return withTenant(session, async () => {
    const values = { label, required: input.required, active: input.active, sortOrder: input.sortOrder ?? 0 };
    const [row] = input.id
      ? await currentDb().update(qualityChecklistTemplateItems).set(values).where(and(eq(qualityChecklistTemplateItems.id, input.id), eq(qualityChecklistTemplateItems.templateId, input.templateId))).returning()
      : await currentDb().insert(qualityChecklistTemplateItems).values({ ...values, templateId: input.templateId }).returning();
    if (!row) return fail("Checklist item not found.");
    await currentDb().update(qualityChecklistTemplates).set({ updatedAt: new Date() }).where(eq(qualityChecklistTemplates.id, input.templateId));
    return { ok: true as const, id: row.id };
  });
}

export async function startChecklistRun(session: Session, handoverId: string, kind: string) {
  if (!session.organizationId || !hasGrant(session, "operations.workspace", "write")) return forbidden;
  return withTenant(session, async () => {
    const handover = await visibleHandover(session, handoverId);
    if (!handover || handover.formState !== "accepted") return fail("Start a checklist on an accepted handover.");
    const [template] = await currentDb().select().from(qualityChecklistTemplates).where(eq(qualityChecklistTemplates.kind, kind)).limit(1);
    if (!template) return fail("Choose the Flowers or Events checklist.");
    const items = await currentDb().select().from(qualityChecklistTemplateItems).where(and(eq(qualityChecklistTemplateItems.templateId, template.id), eq(qualityChecklistTemplateItems.active, true))).orderBy(asc(qualityChecklistTemplateItems.sortOrder));
    if (!items.length) return fail("This checklist has no active items.");
    const [run] = await currentDb().insert(qualityChecklistRuns).values({ templateId: template.id, kind: template.kind, handoverId, startedBy: session.userId }).returning();
    await currentDb().insert(qualityChecklistRunItems).values(items.map((item) => ({ runId: run.id, label: item.label, required: item.required, sortOrder: item.sortOrder })));
    await noteChange("quality_checklist_run", run.id, "started", 1);
    return { ok: true as const, id: run.id };
  });
}

/** Run rows visible through their handover. Runs inside withTenant. */
async function visibleRun(session: Session, runId: string) {
  if (!isUuid(runId)) return null;
  const [run] = await currentDb().select().from(qualityChecklistRuns).where(eq(qualityChecklistRuns.id, runId)).limit(1);
  return run && (await visibleHandover(session, run.handoverId)) ? run : null;
}

export async function answerChecklistItem(session: Session, itemId: string, answer: string, note = "") {
  if (!session.organizationId || !hasGrant(session, "operations.workspace", "write")) return forbidden;
  if (!CHECKLIST_ANSWERS.includes(answer as never)) return fail("Answer pass, fail or N/A.");
  if (!isUuid(itemId)) return fail("Checklist item not found.");
  return withTenant(session, async () => {
    const [item] = await currentDb().select().from(qualityChecklistRunItems).where(eq(qualityChecklistRunItems.id, itemId)).limit(1);
    const run = item ? await visibleRun(session, item.runId) : null;
    if (!item || !run) return fail("Checklist item not found.");
    if (run.status !== "open") return fail("This checklist is already completed.");
    await currentDb().update(qualityChecklistRunItems).set({ answer, note: note.trim(), answeredBy: session.userId, answeredAt: new Date() }).where(eq(qualityChecklistRunItems.id, itemId));
    return { ok: true as const };
  });
}

/** Completes a run. Refused while a required item is unanswered. Result: passed unless an item failed. */
export async function completeChecklistRun(session: Session, runId: string) {
  if (!session.organizationId || !hasGrant(session, "operations.workspace", "write")) return forbidden;
  return withTenant(session, async () => {
    const run = await visibleRun(session, runId);
    if (!run) return fail("Checklist not found.");
    if (run.status !== "open") return fail("This checklist is already completed.");
    const items = await currentDb().select().from(qualityChecklistRunItems).where(eq(qualityChecklistRunItems.runId, runId));
    const open = items.filter((item) => item.required && !item.answer);
    if (open.length) return fail(`Answer every required item first (${open.length} left).`);
    const result = items.some((item) => item.answer === "fail") ? "failed" : "passed";
    const [updated] = await currentDb().update(qualityChecklistRuns).set({ status: "completed", result, completedBy: session.userId, completedAt: new Date() })
      .where(and(eq(qualityChecklistRuns.id, runId), eq(qualityChecklistRuns.status, "open"))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await noteChange("quality_checklist_run", runId, result, 2);
    return { ok: true as const, result };
  });
}

// ---------------------------------------------------------------- Material, waste, damage and extra-cost log (JD §4.3, E65)

export async function recordMaterial(session: Session, input: { entryType: string; item: string; quantity?: string; unit?: string; cost?: string; departmentId: string; occurredOn?: string; reason?: string; handoverId?: string }) {
  if (!session.organizationId || !hasGrant(session, "operations.workspace", "write")) return forbidden;
  if (!MATERIAL_TYPES.includes(input.entryType as never)) return fail("Choose consumption, waste, damage or extra cost.");
  if (!input.item.trim()) return fail("Enter the item.");
  const quantity = input.quantity?.trim() || null;
  const cost = input.cost?.trim() || null;
  if (quantity && (!DECIMAL.test(quantity) || Number(quantity) <= 0)) return fail("Enter the quantity as a positive number.");
  if (!quantity && input.entryType !== "extra_cost") return fail("Enter the quantity.");
  if (cost && !DECIMAL.test(cost)) return fail("Enter the cost as a number, or leave it blank if unknown.");
  if (input.entryType !== "consumption" && !input.reason?.trim()) return fail("Give the reason for waste, damage or an extra cost.");
  if (input.occurredOn?.trim() && !DATE.test(input.occurredOn.trim())) return fail("Enter the date as YYYY-MM-DD.");
  if (!isUuid(input.departmentId)) return fail("Choose a department.");
  if (input.handoverId?.trim() && !isUuid(input.handoverId.trim())) return fail("The handover reference is not valid.");
  return withTenant(session, async () => {
    if (input.handoverId?.trim() && !(await visibleHandover(session, input.handoverId.trim()))) return fail("The handover was not found.");
    const [created] = await currentDb().insert(materialLogEntries).values({
      entryType: input.entryType,
      item: input.item.trim(),
      quantity,
      unit: input.unit?.trim() ?? "",
      cost,
      departmentId: input.departmentId,
      occurredOn: input.occurredOn?.trim() || sql`${orgToday}`,
      reason: input.reason?.trim() ?? "",
      handoverId: input.handoverId?.trim() || null,
      createdBy: session.userId,
    }).returning();
    await noteChange("material_log_entry", created.id, "recorded", 1);
    return { ok: true as const, id: created.id };
  });
}

/** Manager verification. Never of one's own entry; a rejection needs a note. */
export async function verifyMaterial(session: Session, id: string, decision: "verified" | "rejected", note: string, expectedVersion: number) {
  if (!session.organizationId || !hasGrant(session, "operations.workspace", "admin")) return forbidden;
  if (decision !== "verified" && decision !== "rejected") return fail("Choose verify or reject.");
  if (decision === "rejected" && !note.trim()) return fail("Give a reason for the rejection.");
  if (!isUuid(id)) return fail("Entry not found.");
  return withTenant(session, async () => {
    const [entry] = await currentDb().select().from(materialLogEntries).where(eq(materialLogEntries.id, id)).limit(1);
    if (!entry) return fail("Entry not found.");
    if (entry.createdBy === session.userId) return fail("You cannot verify an entry you recorded.");
    if (entry.status !== "pending") return fail(`This entry is already ${entry.status}.`);
    const [updated] = await currentDb().update(materialLogEntries).set({ status: decision, verifyNote: note.trim(), verifiedBy: session.userId, verifiedAt: new Date(), recordVersion: sql`${materialLogEntries.recordVersion} + 1` })
      .where(and(eq(materialLogEntries.id, id), eq(materialLogEntries.recordVersion, expectedVersion), eq(materialLogEntries.status, "pending"))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await noteChange("material_log_entry", id, decision, updated.recordVersion);
    return { ok: true as const };
  });
}

/** Entries for a month (YYYY-MM, dates already in the org timezone) and, per department, the verified waste total feeding E65. */
export async function materialLog(session: Session, month: string) {
  if (!session.organizationId || !hasGrant(session, "operations.workspace", "read")) return null;
  if (!/^\d{4}-\d{2}$/.test(month)) return null;
  return withTenant(session, async () => {
    const start = `${month}-01`;
    const inMonth = sql`${materialLogEntries.occurredOn} >= ${start}::date and ${materialLogEntries.occurredOn} < (${start}::date + interval '1 month')`;
    const entries = await currentDb().select({ entry: materialLogEntries, department: departments.name }).from(materialLogEntries)
      .leftJoin(departments, eq(departments.id, materialLogEntries.departmentId)).where(inMonth).orderBy(desc(materialLogEntries.occurredOn), desc(materialLogEntries.createdAt)).limit(500);
    const totals = await currentDb().select({
      departmentId: materialLogEntries.departmentId,
      department: departments.name,
      verifiedWaste: sql<string | null>`(sum(${materialLogEntries.cost}) filter (where ${materialLogEntries.entryType} = 'waste' and ${materialLogEntries.status} = 'verified'))::text`,
      wasteMissingCost: sql<number>`(count(*) filter (where ${materialLogEntries.entryType} = 'waste' and ${materialLogEntries.status} = 'verified' and ${materialLogEntries.cost} is null))::int`,
      pending: sql<number>`(count(*) filter (where ${materialLogEntries.status} = 'pending'))::int`,
    }).from(materialLogEntries).leftJoin(departments, eq(departments.id, materialLogEntries.departmentId)).where(inMonth).groupBy(materialLogEntries.departmentId, departments.name);
    return {
      entries,
      // Flower supply purchases are ERP data PLU does not hold, so the E65 ratio stays blank.
      totals: totals.map((row) => ({ ...row, supplyPurchases: null, wasteRatio: flowerWasteRatio(row.verifiedWaste, null) })),
      departments: await currentDb().select({ id: departments.id, name: departments.name }).from(departments).orderBy(departments.name),
    };
  });
}

// ---------------------------------------------------------------- Training plan and competencies (JD §4.5)

export async function saveCompetency(session: Session, input: { id?: string; employeeId: string; competency: string; level: string; targetOn?: string; status: string; notes?: string; expectedVersion?: number }) {
  if (!session.organizationId || !hasGrant(session, "operations.workspace", "admin")) return forbidden;
  if (!input.competency.trim()) return fail("Enter the competency.");
  if (!TRAINING_LEVELS.includes(input.level as never)) return fail("Choose a level.");
  if (!TRAINING_STATUSES.includes(input.status as never) || input.status === "signed_off") return fail("Choose a status. Use sign-off to complete a competency.");
  if (input.targetOn?.trim() && !DATE.test(input.targetOn.trim())) return fail("Enter the target date as YYYY-MM-DD.");
  if (!isUuid(input.employeeId) || (input.id && !isUuid(input.id))) return fail("Choose an employee.");
  return withTenant(session, async () => {
    const values = { employeeId: input.employeeId, competency: input.competency.trim(), level: input.level, targetOn: input.targetOn?.trim() || null, status: input.status, notes: input.notes?.trim() ?? "" };
    if (!input.id) {
      const [created] = await currentDb().insert(trainingCompetencies).values({ ...values, createdBy: session.userId }).returning();
      return { ok: true as const, id: created.id };
    }
    const [updated] = await currentDb().update(trainingCompetencies).set({ ...values, signedOffBy: null, signedOffAt: null, recordVersion: sql`${trainingCompetencies.recordVersion} + 1`, updatedAt: new Date() })
      .where(and(eq(trainingCompetencies.id, input.id), eq(trainingCompetencies.recordVersion, input.expectedVersion ?? -1))).returning();
    return updated ? { ok: true as const, id: updated.id } : { ok: false as const, conflict: true, error: CONFLICT };
  });
}

/** The employee moves their own competency to in progress or ready for review. */
export async function setOwnCompetencyStatus(session: Session, id: string, status: string) {
  if (!session.organizationId) return forbidden;
  if (status !== "in_progress" && status !== "ready_for_review") return fail("Choose in progress or ready for review.");
  if (!isUuid(id)) return fail("Competency not found.");
  return withTenant(session, async () => {
    const mine = await me(session);
    if (!mine) return forbidden;
    const [updated] = await currentDb().update(trainingCompetencies).set({ status, recordVersion: sql`${trainingCompetencies.recordVersion} + 1`, updatedAt: new Date() })
      .where(and(eq(trainingCompetencies.id, id), eq(trainingCompetencies.employeeId, mine.id), sql`${trainingCompetencies.status} <> 'signed_off'`)).returning({ id: trainingCompetencies.id });
    return updated ? { ok: true as const } : fail("Only your own open competency can be updated.");
  });
}

/** Manager sign-off. Never of one's own competency. */
export async function signOffCompetency(session: Session, id: string, expectedVersion: number) {
  if (!session.organizationId || !hasGrant(session, "operations.workspace", "admin")) return forbidden;
  if (!isUuid(id)) return fail("Competency not found.");
  return withTenant(session, async () => {
    const mine = await me(session);
    const [row] = await currentDb().select().from(trainingCompetencies).where(eq(trainingCompetencies.id, id)).limit(1);
    if (!row) return fail("Competency not found.");
    if (mine?.id === row.employeeId) return fail("You cannot sign off your own competency.");
    if (row.status === "signed_off") return fail("Already signed off.");
    const [updated] = await currentDb().update(trainingCompetencies).set({ status: "signed_off", signedOffBy: session.userId, signedOffAt: new Date(), recordVersion: sql`${trainingCompetencies.recordVersion} + 1`, updatedAt: new Date() })
      .where(and(eq(trainingCompetencies.id, id), eq(trainingCompetencies.recordVersion, expectedVersion))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await noteChange("training_competency", id, "signed_off", updated.recordVersion);
    return { ok: true as const };
  });
}

/** Managers see every plan; anyone else sees only their own. */
export async function trainingPlans(session: Session) {
  if (!session.organizationId) return null;
  return withTenant(session, async () => {
    const manager = hasGrant(session, "operations.workspace", "admin");
    const mine = await me(session);
    if (!manager && !mine) return { manager, rows: [], people: [] };
    const rows = await currentDb().select({ competency: trainingCompetencies, employee: employees.displayName }).from(trainingCompetencies)
      .innerJoin(employees, eq(employees.id, trainingCompetencies.employeeId))
      .where(manager ? undefined : eq(trainingCompetencies.employeeId, mine!.id))
      .orderBy(employees.displayName, asc(trainingCompetencies.targetOn));
    const people = manager ? await currentDb().select({ id: employees.id, name: employees.displayName }).from(employees).where(eq(employees.confidential, false)).orderBy(employees.displayName) : [];
    return { manager, myEmployeeId: mine?.id ?? null, rows, people };
  });
}
