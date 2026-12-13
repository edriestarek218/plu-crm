import { and, desc, eq, sql } from "drizzle-orm";
import { AccessError, hasGrant, type Session } from "../access";
import { auditEvents, employees, ownerMonthEndRows, ownerPayrollRows } from "../db/schema";
import { currentDb, withTenant } from "../tenant";
import { calculateLivePayroll } from "./engine";

function requireOwnerPayroll(session: Session, action: "read" | "write" | "import" | "export") {
  if (!session.organizationId || !hasGrant(session, "owner.payroll", action === "export" ? "export" : action === "import" ? "import" : action === "write" ? "write" : "read")) {
    throw new AccessError();
  }
}

function requireOwnerMonthEnd(session: Session, action: "read" | "write" | "import") {
  if (!session.organizationId || !hasGrant(session, "owner.month_end", action)) {
    throw new AccessError();
  }
}

function moneyOrNull(value: string | null | undefined) {
  if (value === null || value === undefined || value.trim() === "") return null;
  if (!/^-?\d+(\.\d+)?$/.test(value.trim())) return null;
  return value.trim();
}

export async function listPayrollMonths(session: Session) {
  requireOwnerPayroll(session, "read");
  return withTenant(session, async () => {
    const db = currentDb();
    const rows = await db
      .select({
        month: ownerPayrollRows.periodMonth,
        total: sql<number>`count(*)::int`,
        withSalary: sql<number>`count(*) filter (where ${ownerPayrollRows.salaryPayable} is not null)::int`,
        ready: sql<number>`count(*) filter (where ${ownerPayrollRows.payrollStatus} in ('APPROVED - NOT TRANSFERRED','TRANSFER REFERENCE MISSING','TRANSFER RECORDED'))::int`,
      })
      .from(ownerPayrollRows)
      .where(eq(ownerPayrollRows.organizationId, session.organizationId!))
      .groupBy(ownerPayrollRows.periodMonth)
      .orderBy(desc(ownerPayrollRows.periodMonth));
    return rows;
  });
}

export async function listOwnerPayroll(
  session: Session,
  filters: { month?: string; department?: string; q?: string; status?: string } = {},
) {
  requireOwnerPayroll(session, "read");
  return withTenant(session, async () => {
    const db = currentDb();
    const conditions = [eq(ownerPayrollRows.organizationId, session.organizationId!)];
    if (filters.month) conditions.push(eq(ownerPayrollRows.periodMonth, filters.month));
    if (filters.department) conditions.push(eq(ownerPayrollRows.department, filters.department));
    if (filters.status) conditions.push(eq(ownerPayrollRows.payrollStatus, filters.status));
    if (filters.q) {
      conditions.push(
        sql`(${ownerPayrollRows.employeeName} ilike ${`%${filters.q}%`} or ${ownerPayrollRows.roleLabel} ilike ${`%${filters.q}%`})`,
      );
    }
    const rows = await db
      .select()
      .from(ownerPayrollRows)
      .where(and(...conditions))
      .orderBy(ownerPayrollRows.department, ownerPayrollRows.employeeName)
      .limit(500);
    return rows;
  });
}

export const OWNER_MONTH_END_LIMIT = 2000;

export async function listOwnerMonthEnd(session: Session, filters: { month?: string; department?: string } = {}) {
  requireOwnerMonthEnd(session, "read");
  return withTenant(session, async () => {
    const db = currentDb();
    const conditions = [eq(ownerMonthEndRows.organizationId, session.organizationId!)];
    if (filters.month) conditions.push(eq(ownerMonthEndRows.periodMonth, filters.month));
    if (filters.department) conditions.push(eq(ownerMonthEndRows.department, filters.department));
    return db
      .select()
      .from(ownerMonthEndRows)
      .where(and(...conditions))
      .orderBy(desc(ownerMonthEndRows.periodMonth), ownerMonthEndRows.department)
      .limit(OWNER_MONTH_END_LIMIT);
  });
}

export async function updateOwnerPayrollEntry(
  session: Session,
  input: {
    id: string;
    expectedVersion: number;
    salaryPayable?: string;
    approvedAdditions?: string;
    approvedDeductions?: string;
    salesVariablePay?: string;
    backendBonus?: string;
    monthLocked?: string;
    incentiveVerified?: string;
    transferDate?: string;
    transferReference?: string;
    notes?: string;
  },
) {
  requireOwnerPayroll(session, "write");
  return withTenant(session, async () => {
    const db = currentDb();
    const [existing] = await db.select().from(ownerPayrollRows).where(eq(ownerPayrollRows.id, input.id)).limit(1);
    if (!existing) return { ok: false as const, error: "Payroll row not found." };
    if (existing.recordVersion !== input.expectedVersion) {
      return { ok: false as const, error: "This payroll row changed. Reload and try again." };
    }

    const salaryPayable = input.salaryPayable !== undefined ? moneyOrNull(input.salaryPayable) : existing.salaryPayable;
    const approvedAdditions =
      input.approvedAdditions !== undefined ? moneyOrNull(input.approvedAdditions) : existing.approvedAdditions;
    const approvedDeductions =
      input.approvedDeductions !== undefined ? moneyOrNull(input.approvedDeductions) : existing.approvedDeductions;
    const salesVariablePay =
      input.salesVariablePay !== undefined ? moneyOrNull(input.salesVariablePay) : existing.salesVariablePay;
    const backendBonus = input.backendBonus !== undefined ? moneyOrNull(input.backendBonus) : existing.backendBonus;
    const monthLocked = input.monthLocked !== undefined ? input.monthLocked.trim() : existing.monthLocked;
    const incentiveVerified =
      input.incentiveVerified !== undefined ? input.incentiveVerified.trim() : existing.incentiveVerified;
    const transferDate = input.transferDate !== undefined ? (input.transferDate.trim() || null) : existing.transferDate;
    const transferReference =
      input.transferReference !== undefined ? input.transferReference.trim() : existing.transferReference;
    const notes = input.notes !== undefined ? input.notes : existing.notes;

    const calc = calculateLivePayroll({
      employeeName: existing.employeeName,
      salaryPayable,
      approvedAdditions,
      approvedDeductions,
      salesVariablePay,
      backendBonus,
      monthLocked,
      incentiveVerified,
      transferDate,
      transferReference,
    });

    const [updated] = await db
      .update(ownerPayrollRows)
      .set({
        salaryPayable,
        approvedAdditions,
        approvedDeductions,
        salesVariablePay,
        backendBonus,
        monthLocked,
        incentiveVerified,
        ownerApproval: calc.ownerApproval,
        finalPayroll: calc.finalPayroll,
        payrollStatus: calc.payrollStatus,
        transferDate,
        transferReference,
        notes,
        recordVersion: existing.recordVersion + 1,
        updatedAt: new Date(),
      })
      .where(and(eq(ownerPayrollRows.id, existing.id), eq(ownerPayrollRows.recordVersion, existing.recordVersion)))
      .returning();

    if (!updated) return { ok: false as const, error: "This payroll row changed. Reload and try again." };

    await db.insert(auditEvents).values({
      organizationId: session.organizationId!,
      actorId: session.userId,
      action: "owner.payroll.update",
      entity: "owner_payroll_rows",
      entityId: updated.id,
      before: {
        salaryPayable: existing.salaryPayable,
        finalPayroll: existing.finalPayroll,
        payrollStatus: existing.payrollStatus,
        recordVersion: existing.recordVersion,
      },
      after: {
        salaryPayable: updated.salaryPayable,
        finalPayroll: updated.finalPayroll,
        payrollStatus: updated.payrollStatus,
        recordVersion: updated.recordVersion,
      },
    });

    return { ok: true as const, row: updated };
  });
}

export async function ownerPayrollOverview(session: Session) {
  requireOwnerPayroll(session, "read");
  return withTenant(session, async () => {
    const db = currentDb();
    const [counts] = await db
      .select({
        rows: sql<number>`count(*)::int`,
        withSalary: sql<number>`count(*) filter (where ${ownerPayrollRows.salaryPayable} is not null)::int`,
        transferred: sql<number>`count(*) filter (where ${ownerPayrollRows.payrollStatus} = 'TRANSFER RECORDED')::int`,
        employees: sql<number>`count(distinct ${ownerPayrollRows.employeeName})::int`,
      })
      .from(ownerPayrollRows)
      .where(eq(ownerPayrollRows.organizationId, session.organizationId!));
    const [monthEnd] = await db
      .select({ rows: sql<number>`count(*)::int` })
      .from(ownerMonthEndRows)
      .where(eq(ownerMonthEndRows.organizationId, session.organizationId!));
    return {
      payrollRows: counts?.rows ?? 0,
      withSalary: counts?.withSalary ?? 0,
      transferred: counts?.transferred ?? 0,
      distinctEmployees: counts?.employees ?? 0,
      monthEndRows: monthEnd?.rows ?? 0,
    };
  });
}

export async function resolveEmployeeId(organizationId: string, displayName: string) {
  const db = currentDb();
  const matches = await db
    .select()
    .from(employees)
    .where(and(eq(employees.organizationId, organizationId), eq(employees.displayName, displayName)))
    .limit(2);
  return matches.length === 1 ? matches[0].id : null;
}
