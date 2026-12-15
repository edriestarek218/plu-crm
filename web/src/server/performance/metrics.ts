import Decimal from "decimal.js";
import { and, eq, gte, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { departments, employees, followUps, leadStageEvents, leads, operationalHandovers, operationalIncidents, organizations, pipelineStages, salesInvoices, salesTargets, tasks } from "../db/schema";
import { excludedDispositionSql } from "../finance/duplicates";
import { currentDb } from "../tenant";
import { countsAsException, incidentCap, percent, periodRange, type Measurement } from "./scoring";

export type MetricContext = { employeeIds: string[]; departments: string[]; period: string; today: string };

export const METRICS: Record<string, { label: string; unit: Measurement["unit"]; description: string; source: string }> = {
  individual_target: { label: "Individual target achievement", unit: "percent", description: "Finance-approved invoice amount on your leads for the period ÷ your approved sales target.", source: "sales_invoices (approved, reporting period) · sales_targets (approved)" },
  team_target: { label: "Team target achievement", unit: "percent", description: "Finance-approved invoice amount for the department ÷ the approved department sales target.", source: "sales_invoices · sales_targets (department scope)" },
  followup_compliance: { label: "Follow-up compliance", unit: "percent", description: "Follow-ups due in the period that were completed on or before their date.", source: "follow_ups" },
  conversion_rate: { label: "Conversion rate", unit: "percent", description: "Won ÷ (won + lost) leads closed in the period.", source: "leads" },
  new_qualified_leads: { label: "New opportunities", unit: "count", description: "Leads created and assigned in the period.", source: "leads" },
  crm_accuracy: { label: "CRM data accuracy", unit: "percent", description: "Open leads with a contact, an estimated value and a next follow-up date.", source: "leads" },
  task_completion: { label: "Task completion on time", unit: "percent", description: "Tasks due in the period completed on or before the due date.", source: "tasks" },
  handover_completion: { label: "Handover completion", unit: "percent", description: "Handovers on your leads recorded in the period that are complete.", source: "operational_handovers" },
  recorded_handover_completion: { label: "Handovers documented and complete", unit: "percent", description: "Handovers you recorded in the period that are complete.", source: "operational_handovers" },
};

async function reportingZone() {
  const [org] = await currentDb().select({ zone: organizations.reportingTimezone }).from(organizations).where(sql`${organizations.id} = app_current_org()`).limit(1);
  return org?.zone || "UTC";
}

function none(note: string, unit: Measurement["unit"] = "percent"): Measurement {
  return { value: null, numerator: null, denominator: null, unit, note };
}

async function approvedSalesAmount(ctx: MetricContext, scope: "employee" | "department") {
  const leadFilter = scope === "employee"
    ? inArray(leads.assignedEmployeeId, ctx.employeeIds)
    : inArray(leads.departmentId, currentDb().select({ id: departments.id }).from(departments).where(or(inArray(departments.name, ctx.departments), inArray(departments.key, ctx.departments))));
  const inPeriod = sql`${salesInvoices.reportingPeriod} = ${ctx.period}`;
  const [row] = await currentDb().select({
    total: sql<string>`coalesce(sum(${salesInvoices.amount}) filter (where ${inPeriod}), 0)::text`,
    n: sql<number>`(count(*) filter (where ${inPeriod}))::int`,
    unassigned: sql<number>`(count(*) filter (where ${salesInvoices.reportingPeriod} is null))::int`,
  })
    .from(salesInvoices)
    .innerJoin(leads, eq(leads.id, salesInvoices.crmLeadId))
    .where(and(eq(salesInvoices.reviewState, "approved"), excludedDispositionSql, leadFilter));
  return { total: row?.total ?? "0", invoices: row?.n ?? 0, unassignedPeriod: row?.unassigned ?? 0 };
}

async function approvedTarget(ctx: MetricContext, scope: "employee" | "department") {
  const rows = await currentDb().select().from(salesTargets).where(and(
    eq(salesTargets.scope, scope),
    eq(salesTargets.periodLabel, ctx.period),
    eq(salesTargets.status, "approved"),
    sql`${salesTargets.targetType} ~* '(sales|revenue)'`,
    scope === "employee" ? inArray(salesTargets.employeeId, ctx.employeeIds) : inArray(salesTargets.department, ctx.departments),
  ));
  const latest = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    const key = `${row.employeeId ?? ""}|${row.department}`;
    const known = latest.get(key);
    if (!known || known.version < row.version) latest.set(key, row);
  }
  return [...latest.values()].reduce((sum, row) => sum.plus(row.targetValue), new Decimal(0));
}

async function targetAchievement(ctx: MetricContext, scope: "employee" | "department"): Promise<Measurement> {
  if (scope === "employee" && ctx.employeeIds.length === 0) return none("No employee record is linked to this account.");
  if (scope === "department" && ctx.departments.length === 0) return none("No department is assigned.");
  const target = await approvedTarget(ctx, scope);
  if (target.lte(0)) return none(`No approved ${scope === "employee" ? "individual" : "department"} sales target for ${ctx.period}.`);
  const sales = await approvedSalesAmount(ctx, scope);
  if (sales.invoices === 0 && sales.unassignedPeriod > 0) return none(`${sales.unassignedPeriod} approved invoices have no reporting period yet (period rule D10 is open), so achievement is not measured.`);
  if (sales.invoices === 0) return { value: "0.00", numerator: "0", denominator: target.toFixed(2), unit: "percent", note: `No finance-approved invoices linked to CRM leads for ${ctx.period}.` };
  return { value: new Decimal(sales.total).div(target).mul(100).toFixed(2), numerator: new Decimal(sales.total).toFixed(2), denominator: target.toFixed(2), unit: "percent", note: `${sales.invoices} approved invoices` };
}

export async function measure(metricKey: string, ctx: MetricContext): Promise<Measurement> {
  const { start, end } = periodRange(ctx.period);
  const ids = ctx.employeeIds;
  if (metricKey === "individual_target") return targetAchievement(ctx, "employee");
  if (metricKey === "team_target") return targetAchievement(ctx, "department");
  if (!METRICS[metricKey]) return none("Unknown metric.");
  if (ids.length === 0) return none("No employee record is linked to this account.", METRICS[metricKey].unit);
  const upTo = ctx.today < end ? ctx.today : end;
  if (metricKey === "followup_compliance") {
    // One due item per lead and due date (E39): the same pair logged twice counts once, and is on time if any entry was.
    const zone = await reportingZone();
    const pair = sql`(coalesce(${followUps.leadId}::text, ${followUps.customerId}::text, ${followUps.id}::text), ${followUps.scheduledOn})`;
    const [row] = await currentDb().select({
      due: sql<number>`count(distinct ${pair})::int`,
      onTime: sql<number>`(count(distinct ${pair}) filter (where ${followUps.completedAt} is not null and (${followUps.completedAt} at time zone ${zone})::date <= ${followUps.scheduledOn}))::int`,
    }).from(followUps).where(and(inArray(followUps.employeeId, ids), gte(followUps.scheduledOn, start), lt(followUps.scheduledOn, end), sql`${followUps.scheduledOn} <= ${upTo}::date`));
    return percent(row?.onTime ?? 0, row?.due ?? 0);
  }
  if (metricKey === "conversion_rate") {
    // Close date = the latest move into a won/lost stage, in the reporting timezone. Imported leads without a stage event fall back to updated_at.
    const zone = await reportingZone();
    const closedEvent = currentDb().select({ at: sql`max(${leadStageEvents.createdAt})` }).from(leadStageEvents)
      .innerJoin(pipelineStages, eq(pipelineStages.id, leadStageEvents.toStageId))
      .where(and(eq(leadStageEvents.leadId, leads.id), inArray(pipelineStages.kind, ["won", "lost"])));
    const closedOn = sql`((coalesce((${closedEvent}), ${leads.updatedAt})) at time zone ${zone})::date`;
    const [row] = await currentDb().select({
      closed: sql<number>`count(*)::int`,
      won: sql<number>`(count(*) filter (where ${leads.status} = 'won'))::int`,
    }).from(leads).where(and(inArray(leads.assignedEmployeeId, ids), inArray(leads.status, ["won", "lost"]), sql`${closedOn} >= ${start}::date`, sql`${closedOn} < ${end}::date`));
    return percent(row?.won ?? 0, row?.closed ?? 0);
  }
  if (metricKey === "new_qualified_leads") {
    const [row] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(leads)
      .where(and(inArray(leads.assignedEmployeeId, ids), gte(leads.createdAt, new Date(`${start}T00:00:00Z`)), lt(leads.createdAt, new Date(`${end}T00:00:00Z`))));
    return { value: String(row?.n ?? 0), numerator: String(row?.n ?? 0), denominator: null, unit: "count", note: "" };
  }
  if (metricKey === "crm_accuracy") {
    const [row] = await currentDb().select({
      open: sql<number>`count(*)::int`,
      complete: sql<number>`(count(*) filter (where ${leads.contactId} is not null and ${leads.estimatedValue} is not null and ${leads.nextFollowUp} is not null))::int`,
    }).from(leads).where(and(inArray(leads.assignedEmployeeId, ids), eq(leads.status, "open"), isNull(leads.archivedAt)));
    return percent(row?.complete ?? 0, row?.open ?? 0);
  }
  if (metricKey === "task_completion") {
    const [row] = await currentDb().select({
      due: sql<number>`count(*)::int`,
      onTime: sql<number>`(count(*) filter (where ${tasks.completedAt} is not null and ${tasks.completedAt}::date <= ${tasks.dueOn}))::int`,
    }).from(tasks).where(and(inArray(tasks.assignedEmployeeId, ids), isNotNull(tasks.dueOn), gte(tasks.dueOn, start), lt(tasks.dueOn, end), sql`${tasks.dueOn} <= ${upTo}::date`, isNull(tasks.archivedAt)));
    return percent(row?.onTime ?? 0, row?.due ?? 0);
  }
  if (metricKey === "handover_completion") {
    const [row] = await currentDb().select({
      all: sql<number>`count(*)::int`,
      complete: sql<number>`(count(*) filter (where ${operationalHandovers.handoverStatus} = 'complete'))::int`,
    }).from(operationalHandovers)
      .innerJoin(leads, eq(leads.id, operationalHandovers.leadId))
      .where(and(inArray(leads.assignedEmployeeId, ids), gte(operationalHandovers.createdAt, new Date(`${start}T00:00:00Z`)), lt(operationalHandovers.createdAt, new Date(`${end}T00:00:00Z`))));
    return percent(row?.complete ?? 0, row?.all ?? 0);
  }
  if (metricKey === "recorded_handover_completion") {
    const [row] = await currentDb().select({
      all: sql<number>`count(*)::int`,
      complete: sql<number>`(count(*) filter (where ${operationalHandovers.handoverStatus} = 'complete'))::int`,
    }).from(operationalHandovers)
      .where(and(
        inArray(operationalHandovers.actorId, currentDb().select({ id: employees.userId }).from(employees).where(and(inArray(employees.id, ids), isNotNull(employees.userId)))),
        gte(operationalHandovers.createdAt, new Date(`${start}T00:00:00Z`)),
        lt(operationalHandovers.createdAt, new Date(`${end}T00:00:00Z`)),
      ));
    return percent(row?.complete ?? 0, row?.all ?? 0);
  }
  return none("Unknown metric.");
}

/** Lowest cap among verified KPI exceptions for the period, or null when none apply. */
export async function operationsCap(ctx: MetricContext) {
  if (ctx.employeeIds.length === 0) return null;
  const { start, end } = periodRange(ctx.period);
  const rows = await currentDb().select().from(operationalIncidents).where(and(
    inArray(operationalIncidents.responsibleEmployeeId, ctx.employeeIds),
    gte(operationalIncidents.incidentDate, start),
    lt(operationalIncidents.incidentDate, end),
  ));
  const caps: string[] = [];
  for (const row of rows) {
    if (!countsAsException(row.preventable, row.substantiated, row.managerVerified)) continue;
    const cap = incidentCap(row.severity, row.preventable, row.substantiated);
    if (cap !== null) caps.push(cap);
  }
  return caps.length ? caps.reduce((low, cap) => (new Decimal(cap).lt(low) ? cap : low)) : null;
}
