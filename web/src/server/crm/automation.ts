import { and, asc, eq, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { leads, pipelineStages, pipelines, stageAutomations, tasks } from "../db/schema";
import { notifyEvent } from "../notify";
import { noteChange } from "../ops/changes";
import { currentDb, withTenant } from "../tenant";

type Lead = typeof leads.$inferSelect;

/** Lead fields a stage may require before a lead enters it. */
export const REQUIRABLE_FIELDS: Record<string, { label: string; value: (lead: Lead) => unknown }> = {
  estimated_value: { label: "Estimated value", value: (lead) => lead.estimatedValue },
  expected_close: { label: "Expected close", value: (lead) => lead.expectedClose },
  next_follow_up: { label: "Next follow-up", value: (lead) => lead.nextFollowUp },
  contact_id: { label: "Contact", value: (lead) => lead.contactId },
  assigned_employee_id: { label: "Assigned employee", value: (lead) => lead.assignedEmployeeId },
  source: { label: "Source", value: (lead) => lead.source },
  description: { label: "Description", value: (lead) => lead.description },
  probability: { label: "Probability", value: (lead) => lead.probability },
};

async function automationFor(stageId: string) {
  const [row] = await currentDb().select().from(stageAutomations).where(and(eq(stageAutomations.stageId, stageId), eq(stageAutomations.active, true))).limit(1);
  return row ?? null;
}

/** Labels of required fields the lead leaves blank for this stage. Runs inside withTenant, before the move. */
export async function missingStageFields(stageId: string, lead: Lead) {
  const automation = await automationFor(stageId);
  if (!automation) return [];
  return automation.requiredFields.filter((key) => {
    const value = REQUIRABLE_FIELDS[key]?.value(lead);
    return value == null || (typeof value === "string" && !value.trim());
  }).map((key) => REQUIRABLE_FIELDS[key]?.label ?? key);
}

/**
 * After a lead enters a stage: create the stage's task (unless one from this automation is still open for the lead)
 * and send the stage-change notification when the automation asks for it. Runs inside withTenant, after the move.
 */
export async function runStageAutomation(session: Session, lead: Lead, stageName: string) {
  const automation = await automationFor(lead.stageId);
  if (!automation) return;
  if (automation.createTaskTitle.trim()) {
    const [open] = await currentDb().select({ id: tasks.id }).from(tasks)
      .where(and(eq(tasks.leadId, lead.id), eq(tasks.automationId, automation.id), sql`${tasks.status} in ('open', 'in_progress')`)).limit(1);
    if (!open) {
      const dueOn = automation.createTaskDueDays == null ? null : sql`(now() at time zone (select reporting_timezone from organizations where id = app_current_org()))::date + ${automation.createTaskDueDays}::int`;
      const [created] = await currentDb().insert(tasks).values({
        title: automation.createTaskTitle.trim(),
        customerId: lead.customerId,
        leadId: lead.id,
        assignedEmployeeId: lead.assignedEmployeeId,
        dueOn,
        automationId: automation.id,
        createdBy: session.userId,
      }).returning();
      await noteChange("task", created.id, "created", 1);
      if (created.assignedEmployeeId) {
        await notifyEvent(session, "task.assigned", { type: "task", id: created.id, version: 1 }, { assigneeEmployeeId: created.assignedEmployeeId }, "A task was assigned to you.");
      }
    }
  }
  if (automation.notify) {
    await notifyEvent(session, "lead.stage_changed", { type: "lead", id: lead.id, version: lead.recordVersion }, { assigneeEmployeeId: lead.assignedEmployeeId, departmentId: lead.departmentId }, `${lead.businessNumber} moved to ${stageName}.`);
  }
}

export async function listStageAutomations(session: Session) {
  if (!session.organizationId || !hasGrant(session, "crm.automation", "admin")) return null;
  return withTenant(session, () => currentDb().select({ stage: pipelineStages, pipelineName: pipelines.name, automation: stageAutomations })
    .from(pipelineStages)
    .innerJoin(pipelines, eq(pipelines.id, pipelineStages.pipelineId))
    .leftJoin(stageAutomations, eq(stageAutomations.stageId, pipelineStages.id))
    .where(sql`${pipelineStages.archivedAt} is null and ${pipelines.archivedAt} is null`)
    .orderBy(asc(pipelines.name), asc(pipelineStages.sortOrder)));
}

export async function saveStageAutomation(session: Session, input: { stageId: string; createTaskTitle?: string; createTaskDueDays?: string; notify?: boolean; requiredFields?: string[]; active?: boolean }) {
  if (!session.organizationId || !hasGrant(session, "crm.automation", "admin")) return { ok: false as const, error: "Forbidden" };
  const required = [...new Set(input.requiredFields ?? [])];
  if (required.some((key) => !REQUIRABLE_FIELDS[key])) return { ok: false as const, error: "A required field is not recognized." };
  const days = input.createTaskDueDays?.trim() ? Number(input.createTaskDueDays) : null;
  if (days != null && (!Number.isInteger(days) || days < 0 || days > 365)) return { ok: false as const, error: "Enter the due days as a whole number from 0 to 365." };
  return withTenant(session, async () => {
    const [stage] = await currentDb().select({ id: pipelineStages.id }).from(pipelineStages).where(eq(pipelineStages.id, input.stageId)).limit(1);
    if (!stage) return { ok: false as const, error: "The stage was not found." };
    const values = { createTaskTitle: input.createTaskTitle?.trim() ?? "", createTaskDueDays: days, notify: Boolean(input.notify), requiredFields: required, active: input.active ?? true, updatedAt: new Date() };
    await currentDb().insert(stageAutomations).values({ stageId: stage.id, ...values }).onConflictDoUpdate({ target: [stageAutomations.organizationId, stageAutomations.stageId], set: values });
    return { ok: true as const };
  });
}
