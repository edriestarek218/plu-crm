import Decimal from "decimal.js";
import { and, eq, sql, type SQL } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { departments, employees, leads, salesInvoices, salesTargets } from "../db/schema";
import { targetEmployees } from "../sales/operations";
import { draftEstimatedCommission } from "../crm/commission";
import { draftCommission, draftCommissionMultiplier, leaderSplitCommission } from "../equations/commission";
import { excludedDispositionSql } from "../finance/duplicates";
import { currentDb, withTenant } from "../tenant";

export type AmountStatus = "imported" | "estimated_draft" | "verified" | "approved_payable" | "paid";

export type PreviewInputs = {
  period: string;
  targets: Array<{ id: string; targetType: string; targetValue: string; version: number; targetCommission?: string | null }>;
  approvedSales: { total: string; invoices: number; unassignedPeriod: number };
  targetCommission: string | null;
};

export type PreviewLine = { status: AmountStatus; label: string; amount: string | null; reason: string };

const REVENUE_TARGET = /revenue|sales/i;

/** Builds the employee's commission preview. Never produces a payable or paid amount: no commission policy is approved. */
export function buildCommissionPreview(inputs: PreviewInputs) {
  const missing: string[] = [];
  const revenueTargets = inputs.targets.filter((target) => REVENUE_TARGET.test(target.targetType));
  const target = revenueTargets.length === 1 ? revenueTargets[0] : null;
  const targetCommission = inputs.targetCommission ?? target?.targetCommission ?? null;
  if (revenueTargets.length === 0) missing.push(`No approved individual sales target for ${inputs.period}.`);
  if (revenueTargets.length > 1) missing.push(`More than one approved sales target exists for ${inputs.period}; a manager must keep one.`);
  if (inputs.approvedSales.invoices === 0) missing.push(`No finance-approved invoices are attributed to you for ${inputs.period}.`);
  if (inputs.approvedSales.unassignedPeriod > 0) missing.push(`${inputs.approvedSales.unassignedPeriod} approved invoices have no reporting period yet (payroll cycle date rule D10 is open).`);
  if (!targetCommission) missing.push("Your target commission amount has not been set. The commission framework is a management discussion draft.");

  const achievement = target && new Decimal(target.targetValue).gt(0) ? new Decimal(inputs.approvedSales.total).div(target.targetValue) : null;
  const estimate = target && inputs.approvedSales.invoices > 0
    ? draftEstimatedCommission({ approvedSales: inputs.approvedSales.total, approvedTarget: target.targetValue, targetCommission })
    : null;
  const multiplier = inputs.approvedSales.invoices > 0 ? draftCommissionMultiplier(achievement?.toString()) : null;

  const lines: PreviewLine[] = [
    { status: "imported", label: "Imported commission", amount: null, reason: "Imported payroll values are owner-confidential and are not shown in personal workspaces." },
    estimate
      ? { status: "estimated_draft", label: "Draft estimate", amount: estimate.estimatedPayout, reason: `Draft tiers at ${new Decimal(estimate.achievement).mul(100).toFixed(1)}% achievement. Not approved policy.` }
      : { status: "estimated_draft", label: "Draft estimate", amount: null, reason: "Not calculated until every input below is available." },
    { status: "verified", label: "Verified commission", amount: null, reason: "No commission verification workflow is approved." },
    { status: "approved_payable", label: "Approved payable", amount: null, reason: "Requires an approved commission policy and owner approval. Draft estimates never transfer to payroll." },
    { status: "paid", label: "Paid", amount: null, reason: "Payments are recorded only by the owner in payroll." },
  ];
  return {
    period: inputs.period,
    target: target ? { value: target.targetValue, version: target.version, type: target.targetType } : null,
    approvedSales: inputs.approvedSales,
    achievement: achievement ? achievement.toFixed(4) : null,
    targetCommission,
    /** JD §3 draft (E92, E93). Q-01 is open: never payable, never written to payroll. */
    jd: { multiplier, draft: draftCommission(targetCommission, multiplier) },
    lines,
    missing,
    policyState: "draft" as const,
  };
}

export function currentPeriod(now = new Date()) {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

type PreviewEmployee = { id: string; name: string; userId: string | null; departmentId: string | null };

/** Latest approved version per target type, or the department's when departmentName is given. Runs inside withTenant. */
async function approvedTargets(period: string, where: { employeeId: string } | { departmentName: string }) {
  const targets = await currentDb().select({ id: salesTargets.id, targetType: salesTargets.targetType, targetValue: salesTargets.targetValue, version: salesTargets.version, targetCommission: salesTargets.targetCommission })
    .from(salesTargets)
    .where(and(
      "employeeId" in where ? and(eq(salesTargets.scope, "employee"), eq(salesTargets.employeeId, where.employeeId)) : and(eq(salesTargets.scope, "department"), eq(salesTargets.department, where.departmentName)),
      eq(salesTargets.periodLabel, period), eq(salesTargets.status, "approved"),
    ));
  const latest = new Map<string, (typeof targets)[number]>();
  for (const target of targets) {
    const known = latest.get(target.targetType);
    if (!known || known.version < target.version) latest.set(target.targetType, target);
  }
  return [...latest.values()];
}

/** Finance-approved sales on leads assigned to the given employees. Runs inside withTenant. */
async function approvedSalesOf(period: string, assignees: SQL) {
  const [sales] = await currentDb().select({
    total: sql<string>`coalesce(sum(${salesInvoices.amount}) filter (where ${salesInvoices.reportingPeriod} = ${period}), 0)::text`,
    invoices: sql<number>`(count(*) filter (where ${salesInvoices.reportingPeriod} = ${period}))::int`,
    unassignedPeriod: sql<number>`(count(*) filter (where ${salesInvoices.reportingPeriod} is null))::int`,
  }).from(salesInvoices)
    .innerJoin(leads, eq(leads.id, salesInvoices.crmLeadId))
    .where(and(eq(salesInvoices.reviewState, "approved"), excludedDispositionSql, assignees));
  return { total: sales?.total ?? "0", invoices: sales?.invoices ?? 0, unassignedPeriod: sales?.unassignedPeriod ?? 0 };
}

/**
 * Draft commission for one employee (E92–E94). The team-leader split (E94) applies when the employee's role holds
 * sales.targets:write: team achievement = approved sales of the department's employees ÷ the approved department target.
 * Runs inside withTenant.
 */
export async function previewForEmployee(employee: PreviewEmployee, period: string) {
  const preview = buildCommissionPreview({
    period,
    targets: await approvedTargets(period, { employeeId: employee.id }),
    approvedSales: await approvedSalesOf(period, eq(leads.assignedEmployeeId, employee.id)),
    targetCommission: null,
  });
  const [leaderRole] = employee.userId && employee.departmentId ? await currentDb().execute<{ ok: number }>(sql`
    select 1 as ok from user_roles ur join permission_grants pg on pg.role_id = ur.role_id and pg.organization_id = app_current_org()
    where ur.user_id = ${employee.userId} and pg.resource = 'sales.targets' and pg.action = 'write' limit 1`) : [];
  if (!leaderRole || !employee.departmentId) return { ...preview, leader: null };
  const [department] = await currentDb().select({ name: departments.name }).from(departments).where(eq(departments.id, employee.departmentId)).limit(1);
  const team = buildCommissionPreview({
    period,
    targets: department ? await approvedTargets(period, { departmentName: department.name }) : [],
    approvedSales: await approvedSalesOf(period, sql`${leads.assignedEmployeeId} in (select id from employees where department_id = ${employee.departmentId})`),
    targetCommission: preview.targetCommission,
  });
  return {
    ...preview,
    leader: {
      teamAchievement: team.achievement,
      teamDraft: team.jd.draft,
      split: leaderSplitCommission(preview.jd.draft, team.jd.draft),
      missing: team.missing.filter((reason) => !reason.includes("target commission")).map((reason) => `Team: ${reason.replace("individual sales target", "department sales target")}`),
    },
  };
}

export async function myCommissionPreview(session: Session, period = currentPeriod()) {
  if (!session.organizationId) return null;
  return withTenant(session, async () => {
    const [employee] = await currentDb().select({ id: employees.id, name: employees.displayName, userId: employees.userId, departmentId: employees.departmentId }).from(employees)
      .where(and(eq(employees.userId, session.userId), eq(employees.organizationId, session.organizationId!))).limit(1);
    if (!employee) return { employee: null, preview: null };
    return { employee, preview: await previewForEmployee(employee, period) };
  });
}

/** Manager view: the draft for every employee the caller can set targets for. */
export async function teamCommissionPreview(session: Session, period = currentPeriod()) {
  if (!session.organizationId || !hasGrant(session, "sales.targets", "write")) return null;
  return withTenant(session, async () => {
    const people = await targetEmployees(session);
    const rows = [];
    // shortcut: a few queries per employee, fine for a sales team of ~10; batch if teams grow past ~50.
    for (const person of people) {
      const [employee] = await currentDb().select({ id: employees.id, name: employees.displayName, userId: employees.userId, departmentId: employees.departmentId }).from(employees).where(eq(employees.id, person.id)).limit(1);
      if (employee) rows.push({ employee, preview: await previewForEmployee(employee, period) });
    }
    return rows;
  });
}
