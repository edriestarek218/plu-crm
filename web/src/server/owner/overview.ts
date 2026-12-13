import { eq, sql } from "drizzle-orm";
import { canSeeOwnerMonthEnd, canSeeOwnerPayroll, type Session } from "../access";
import {
  currentCalculations, departments, employees, financeApprovals, financeExceptions, leads, organizationMemberships,
  ownerMonthEndRows, ownerPayrollRows, salesInvoices, tickets, users,
} from "../db/schema";
import { currentDb, withTenant } from "../tenant";

const num = (value: string | null | undefined) => (value == null || value === "" ? null : Number(value));

/** Owner executive overview. Every figure is a stored or imported value; nothing is estimated here. */
export async function ownerOverview(session: Session) {
  if (!canSeeOwnerMonthEnd(session)) return null;
  const seePayroll = canSeeOwnerPayroll(session);
  return withTenant(session, async () => {
    const db = currentDb();
    const monthEnd = await db.select({
      month: ownerMonthEndRows.periodMonth,
      department: ownerMonthEndRows.department,
      target: ownerMonthEndRows.targetEgp,
      revenue: ownerMonthEndRows.verifiedRevenueEgp,
      variablePay: ownerMonthEndRows.totalVariablePayEgp,
      netProfit: ownerMonthEndRows.postIncentiveNetProfitEgp,
      controlStatus: ownerMonthEndRows.controlStatus,
      locked: ownerMonthEndRows.monthLocked,
      ownerApproved: ownerMonthEndRows.ownerApprovedSource,
    }).from(ownerMonthEndRows).orderBy(ownerMonthEndRows.periodMonth, ownerMonthEndRows.department);

    const months = [...new Set(monthEnd.map((row) => row.month))].sort();
    const departmentNames = [...new Set(monthEnd.map((row) => row.department))].sort();
    const sumFor = (month: string, key: "target" | "revenue" | "variablePay") => {
      const values = monthEnd.filter((row) => row.month === month).map((row) => num(row[key])).filter((value): value is number => value != null);
      return values.length ? values.reduce((total, value) => total + value, 0) : null;
    };
    const revenueByDepartment = departmentNames.map((department) => ({
      label: department,
      values: months.map((month) => num(monthEnd.find((row) => row.month === month && row.department === department)?.revenue)),
    }));

    const payroll = seePayroll ? await db.select({
      month: ownerPayrollRows.periodMonth,
      rows: sql<number>`count(*)::int`,
      finalPayroll: sql<string | null>`sum(${ownerPayrollRows.finalPayroll})::text`,
      variable: sql<string | null>`sum(coalesce(${ownerPayrollRows.salesVariablePay}, 0) + coalesce(${ownerPayrollRows.backendBonus}, 0))::text`,
      withSalary: sql<number>`count(${ownerPayrollRows.salaryPayable})::int`,
      transferred: sql<number>`count(*) filter (where ${ownerPayrollRows.transferDate} is not null or ${ownerPayrollRows.transferReference} <> '')::int`,
      unlinked: sql<number>`count(*) filter (where ${ownerPayrollRows.employeeId} is null)::int`,
    }).from(ownerPayrollRows).groupBy(ownerPayrollRows.periodMonth).orderBy(ownerPayrollRows.periodMonth) : [];

    const invoicesByDepartment = await db.select({
      department: salesInvoices.department,
      count: sql<number>`count(*)::int`,
      amount: sql<string>`coalesce(sum(${salesInvoices.amount}), 0)::text`,
      excluded: sql<number>`count(*) filter (where ${salesInvoices.disposition} in ('void', 'superseded'))::int`,
      approved: sql<number>`count(*) filter (where ${salesInvoices.reviewState} = 'approved' and ${salesInvoices.disposition} not in ('void', 'superseded'))::int`,
      approvedAmount: sql<string>`coalesce(sum(${salesInvoices.amount}) filter (where ${salesInvoices.reviewState} = 'approved' and ${salesInvoices.disposition} not in ('void', 'superseded')), 0)::text`,
    }).from(salesInvoices).groupBy(salesInvoices.department).orderBy(salesInvoices.department);

    const statuses = await db.select({ label: currentCalculations.resultText, count: sql<number>`count(*)::int` })
      .from(currentCalculations).where(eq(currentCalculations.fieldKey, "exception_status")).groupBy(currentCalculations.resultText);

    const [exceptions] = await db.select({
      open: sql<number>`count(*) filter (where ${financeExceptions.status} = 'open')::int`,
      total: sql<number>`count(*)::int`,
    }).from(financeExceptions);
    const [approvals] = await db.select({ total: sql<number>`count(*)::int` }).from(financeApprovals);

    const people = await db.select({
      department: departments.name,
      count: sql<number>`count(*)::int`,
    }).from(employees).leftJoin(departments, eq(departments.id, employees.departmentId))
      .where(eq(employees.organizationId, session.organizationId!)).groupBy(departments.name);
    const [accounts] = await db.select({
      active: sql<number>`count(distinct ${users.id}) filter (where ${users.active})::int`,
      suspended: sql<number>`count(distinct ${users.id}) filter (where not ${users.active})::int`,
    }).from(organizationMemberships).innerJoin(users, eq(users.id, organizationMemberships.userId))
      .where(eq(organizationMemberships.organizationId, session.organizationId!));

    const [crm] = await db.select({ openLeads: sql<number>`count(*) filter (where ${leads.archivedAt} is null and ${leads.status} = 'open')::int` }).from(leads);
    const [service] = await db.select({ openTickets: sql<number>`count(*) filter (where ${tickets.status} not in ('resolved', 'closed'))::int` }).from(tickets);

    const latest = months.at(-1) ?? null;
    return {
      months,
      monthEnd: monthEnd.map((row) => ({ ...row, target: num(row.target), revenue: num(row.revenue), variablePay: num(row.variablePay), netProfit: num(row.netProfit) })),
      targetVsRevenue: {
        labels: months.map((month) => month.slice(0, 7)),
        series: [
          { label: "Target", values: months.map((month) => sumFor(month, "target")) },
          { label: "Verified revenue", values: months.map((month) => sumFor(month, "revenue")) },
        ],
      },
      revenueByDepartment: { labels: months.map((month) => month.slice(0, 7)), series: revenueByDepartment },
      variablePay: { labels: months.map((month) => month.slice(0, 7)), series: [{ label: "Variable pay", values: months.map((month) => sumFor(month, "variablePay")) }] },
      latest: latest ? {
        month: latest,
        target: sumFor(latest, "target"),
        revenue: sumFor(latest, "revenue"),
        rows: monthEnd.filter((row) => row.month === latest),
      } : null,
      payroll: payroll.map((row) => ({ ...row, finalPayroll: num(row.finalPayroll), variable: num(row.variable) })),
      seePayroll,
      invoicesByDepartment: invoicesByDepartment.map((row) => ({ ...row, amount: Number(row.amount) })),
      statuses: statuses.map((row) => ({ label: row.label ?? "Unknown", value: Number(row.count) })),
      exceptions: { open: exceptions?.open ?? 0, total: exceptions?.total ?? 0 },
      approvals: approvals?.total ?? 0,
      people: people.map((row) => ({ label: row.department ?? "Unassigned", value: Number(row.count) })),
      accounts: { active: accounts?.active ?? 0, suspended: accounts?.suspended ?? 0 },
      crm: { openLeads: crm?.openLeads ?? 0, openTickets: service?.openTickets ?? 0 },
    };
  });
}

export function ownerOverviewHasData(overview: Awaited<ReturnType<typeof ownerOverview>>) {
  return Boolean(overview && (overview.months.length || overview.invoicesByDepartment.length));
}