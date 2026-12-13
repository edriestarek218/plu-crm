import { redirect } from "next/navigation";
import { canSeeOwnerPayroll, getSession } from "@/server/auth";
import { listOwnerPayroll, listPayrollMonths, ownerPayrollOverview } from "@/server/payroll/service";
import { PayrollBoard } from "./payroll-board";

export default async function OwnerPayrollPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; department?: string; q?: string; status?: string; saved?: string; error?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canSeeOwnerPayroll(session)) redirect("/denied");
  const params = await searchParams;
  const months = await listPayrollMonths(session);
  const preferred =
    params.month ||
    months.find((item) => item.withSalary > 0)?.month ||
    months[0]?.month ||
    "";
  const [rows, overview] = await Promise.all([
    preferred
      ? listOwnerPayroll(session, {
          month: preferred,
          department: params.department,
          q: params.q,
          status: params.status,
        })
      : Promise.resolve([]),
    ownerPayrollOverview(session),
  ]);

  return (
    <main className="mx-auto max-w-6xl">
      <p className="text-xs text-ink/50">Owner only · salaries stay off finance roles</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Payroll</h1>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-ink/75">
        Pick a month, scan the team, edit one row at a time. Future empty months stay out of the way until you select them.
      </p>
      {params.saved ? <p className="mt-3 text-sm text-leaf">Saved.</p> : null}
      {params.error ? <p className="mt-3 text-sm text-rose-800">{params.error}</p> : null}
      <div className="mt-5 grid gap-3 sm:grid-cols-4">
        {[
          [overview.payrollRows, "All rows"],
          [overview.distinctEmployees, "People"],
          [overview.withSalary, "With salary"],
          [overview.transferred, "Transferred"],
        ].map(([value, label]) => (
          <div key={String(label)} className="rounded-lg border border-line bg-porcelain p-3">
            <p className="text-2xl text-leaf">{value}</p>
            <p className="text-xs text-ink/60">{label}</p>
          </div>
        ))}
      </div>
      <div className="mt-6">
        {preferred ? (
          <PayrollBoard
            months={months.map((item) => ({
              month: item.month,
              total: item.total,
              withSalary: item.withSalary,
              ready: item.ready,
            }))}
            selectedMonth={preferred}
            rows={rows.map((row) => ({
              id: row.id,
              periodMonth: row.periodMonth,
              department: row.department,
              employeeName: row.employeeName,
              roleLabel: row.roleLabel,
              salaryPayable: row.salaryPayable,
              approvedAdditions: row.approvedAdditions,
              approvedDeductions: row.approvedDeductions,
              salesVariablePay: row.salesVariablePay,
              backendBonus: row.backendBonus,
              finalPayroll: row.finalPayroll,
              monthLocked: row.monthLocked,
              incentiveVerified: row.incentiveVerified,
              ownerApproval: row.ownerApproval,
              payrollStatus: row.payrollStatus,
              transferDate: row.transferDate,
              transferReference: row.transferReference,
              notes: row.notes,
              recordVersion: row.recordVersion,
            }))}
            department={params.department}
            status={params.status}
            q={params.q}
          />
        ) : (
          <p className="rounded-lg border border-dashed border-line bg-porcelain px-4 py-6 text-sm">No payroll rows imported yet.</p>
        )}
      </div>
    </main>
  );
}
