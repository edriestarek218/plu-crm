import Decimal from "decimal.js";
import { and, eq, sql } from "drizzle-orm";
import type { Session } from "../access";
import { employees, leads, salesInvoices, salesTargets } from "../db/schema";
import { draftEstimatedCommission } from "../crm/commission";
import { excludedDispositionSql } from "../finance/duplicates";
import { currentDb, withTenant } from "../tenant";

export type AmountStatus = "imported" | "estimated_draft" | "verified" | "approved_payable" | "paid";

export type PreviewInputs = {
  period: string;
  targets: Array<{ id: string; targetType: string; targetValue: string; version: number }>;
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
  if (revenueTargets.length === 0) missing.push(`No approved individual sales target for ${inputs.period}.`);
  if (revenueTargets.length > 1) missing.push(`More than one approved sales target exists for ${inputs.period}; a manager must keep one.`);
  if (inputs.approvedSales.invoices === 0) missing.push(`No finance-approved invoices are attributed to you for ${inputs.period}.`);
  if (inputs.approvedSales.unassignedPeriod > 0) missing.push(`${inputs.approvedSales.unassignedPeriod} approved invoices have no reporting period yet (payroll cycle date rule D10 is open).`);
  if (!inputs.targetCommission) missing.push("Your target commission amount has not been set. The commission framework is a management discussion draft.");

  const achievement = target && new Decimal(target.targetValue).gt(0) ? new Decimal(inputs.approvedSales.total).div(target.targetValue) : null;
  const estimate = target && inputs.targetCommission && inputs.approvedSales.invoices > 0
    ? draftEstimatedCommission({ approvedSales: inputs.approvedSales.total, approvedTarget: target.targetValue, targetCommission: inputs.targetCommission })
    : null;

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
    lines,
    missing,
    policyState: "draft" as const,
  };
}

export function currentPeriod(now = new Date()) {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

export async function myCommissionPreview(session: Session, period = currentPeriod()) {
  if (!session.organizationId) return null;
  return withTenant(session, async () => {
    const [employee] = await currentDb().select({ id: employees.id, name: employees.displayName }).from(employees)
      .where(and(eq(employees.userId, session.userId), eq(employees.organizationId, session.organizationId!))).limit(1);
    if (!employee) return { employee: null, preview: null };
    const targets = await currentDb().select({ id: salesTargets.id, targetType: salesTargets.targetType, targetValue: salesTargets.targetValue, version: salesTargets.version })
      .from(salesTargets)
      .where(and(eq(salesTargets.scope, "employee"), eq(salesTargets.employeeId, employee.id), eq(salesTargets.periodLabel, period), eq(salesTargets.status, "approved")));
    const latest = new Map<string, (typeof targets)[number]>();
    for (const target of targets) {
      const known = latest.get(target.targetType);
      if (!known || known.version < target.version) latest.set(target.targetType, target);
    }
    const [sales] = await currentDb().select({
      total: sql<string>`coalesce(sum(${salesInvoices.amount}) filter (where ${salesInvoices.reportingPeriod} = ${period}), 0)::text`,
      invoices: sql<number>`(count(*) filter (where ${salesInvoices.reportingPeriod} = ${period}))::int`,
      unassignedPeriod: sql<number>`(count(*) filter (where ${salesInvoices.reportingPeriod} is null))::int`,
    }).from(salesInvoices)
      .innerJoin(leads, eq(leads.id, salesInvoices.crmLeadId))
      .where(and(eq(salesInvoices.reviewState, "approved"), excludedDispositionSql, eq(leads.assignedEmployeeId, employee.id)));
    return {
      employee,
      preview: buildCommissionPreview({
        period,
        targets: [...latest.values()],
        approvedSales: { total: sales?.total ?? "0", invoices: sales?.invoices ?? 0, unassignedPeriod: sales?.unassignedPeriod ?? 0 },
        targetCommission: null,
      }),
    };
  });
}
