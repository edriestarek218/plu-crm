import { redirect } from "next/navigation";
import { SalesNav } from "@/components/sales-nav";
import { SubmitButton } from "@/components/submit-button";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listTargets, salesOverview } from "@/server/sales/operations";
import { approveTargetAction, saveTargetAction } from "@/app/sales-actions";

export default async function TargetsPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const overview = await salesOverview(session);
  const rows = await listTargets(session);
  if (!overview || !rows) redirect("/denied");
  return (
    <main className="mx-auto max-w-5xl">
      <SalesNav current="/sales/targets" departments={overview.departments} />
      <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Targets</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">A target is a stored value for a period. Approving it keeps that version. A later change adds a new version. Achievement is unpublished because the reporting period is still pending approval.</p>
      {params.error ? <p className="mt-4 rounded border border-line bg-porcelain px-3 py-2 text-sm">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf">Saved.</p> : null}
      {hasGrant(session, "sales.targets", "write") ? (
        <form action={saveTargetAction} className="mt-6 grid gap-3 rounded-lg border border-line bg-porcelain p-4 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">Scope
            <select name="scope" className="rounded border border-line bg-white px-3 py-2"><option value="department">Department</option><option value="employee">Employee</option></select>
          </label>
          <label className="grid gap-1 text-sm">Department<input name="department" list="sales-departments" className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Employee ID<input name="employeeId" className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Period<input name="periodLabel" required placeholder="2026-11" className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Type<input name="targetType" required className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Value<input name="targetValue" required inputMode="decimal" className="rounded border border-line px-3 py-2" /></label>
          <div className="sm:col-span-2"><SubmitButton label="Save draft" /></div>
          <datalist id="sales-departments">{overview.departments.map((department) => <option key={department.id} value={department.name} />)}</datalist>
        </form>
      ) : null}
      <ul className="mt-6 grid gap-3">
        {rows.length === 0 ? <li className="text-sm text-ink/60">No targets have been entered.</li> : rows.map((row) => (
          <li key={row.id} className="rounded-lg border border-line bg-porcelain p-4 text-sm">
            <p className="text-leaf">{row.scope} · {row.department || "Unassigned"} · v{row.version}</p>
            <p className="mt-1">{row.periodLabel} · {row.targetType} · {row.targetValue} · {row.status}</p>
            {hasGrant(session, "sales.targets", "write") && row.status === "draft" ? (
              <form action={approveTargetAction} className="mt-3">
                <input type="hidden" name="id" value={row.id} />
                <input type="hidden" name="expectedVersion" value={row.recordVersion} />
                <SubmitButton label="Approve this version" />
              </form>
            ) : null}
          </li>
        ))}
      </ul>
    </main>
  );
}
