import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { reportingDate } from "@/server/crm/leads";
import { taskReport } from "@/server/crm/task-report";
import { withTenant } from "@/server/tenant";

function monthBounds(today: string) {
  const [year, month] = today.split("-").map(Number);
  const next = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  return { from: `${year}-${String(month).padStart(2, "0")}-01`, to: next };
}

export default async function TaskReportPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const today = session.organizationId ? await withTenant(session, () => reportingDate()) : new Date().toISOString().slice(0, 10);
  const fallback = monthBounds(today);
  const from = params.from || fallback.from;
  const to = params.to || fallback.to;
  const rows = await taskReport(session, from, to);
  if (rows === null && !params.from) redirect("/denied");
  return (
    <main className="mx-auto max-w-5xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Tasks</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">On-time report</h1>
      <p className="mt-3 max-w-3xl text-sm text-ink/75">Tasks due in the period, per person. On time means completed on or before the due date in the organization timezone. Cancelled tasks are left out. The rate is blank when nothing was due.</p>
      <form className="mt-4 flex flex-wrap items-end gap-3 text-sm" action="/crm/tasks/report">
        <label className="grid gap-1">From<input type="date" name="from" defaultValue={from} className="rounded border border-line bg-white px-3 py-2" /></label>
        <label className="grid gap-1">To (not included)<input type="date" name="to" defaultValue={to} className="rounded border border-line bg-white px-3 py-2" /></label>
        <button className="rounded bg-leaf px-4 py-2 text-white" type="submit">Show</button>
      </form>
      {rows === null ? <p className="mt-6 text-sm text-red-800">Choose a start date before the end date.</p> : (
        <table className="mt-6 w-full text-start text-sm">
          <thead><tr className="border-b border-line text-ink/60"><th className="py-2">Person</th><th>Due</th><th>On time</th><th>Late</th><th>Open and overdue</th><th>On-time rate</th><th>Median hours to finish</th><th>No due date</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.employeeId ?? "none"} className="border-b border-line/60">
                <td className="py-2">{row.name}</td><td>{row.due}</td><td>{row.onTime}</td><td>{row.late}</td><td>{row.openOverdue}</td>
                <td>{row.onTimeRate == null ? "—" : `${row.onTimeRate}%`}</td><td>{row.medianCycleHours ?? "—"}</td><td>{row.noDueDate}</td>
              </tr>
            ))}
            {rows.length === 0 ? <tr><td colSpan={8} className="py-3 text-ink/60">No tasks in this period.</td></tr> : null}
          </tbody>
        </table>
      )}
    </main>
  );
}
