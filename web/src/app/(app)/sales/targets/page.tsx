import { redirect } from "next/navigation";
import { SalesNav } from "@/components/sales-nav";
import { SubmitButton } from "@/components/submit-button";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { TARGET_TYPES, listTargets, salesOverview, targetChoices } from "@/server/sales/operations";
import { approveTargetAction, saveTargetAction } from "@/app/sales-actions";

export default async function TargetsPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const [overview, rows, people] = await Promise.all([salesOverview(session), listTargets(session), targetChoices(session)]);
  if (!overview || !rows) redirect("/denied");
  const names = new Map((people ?? []).map((person) => [person.id, person.name]));
  const canApprove = hasGrant(session, "sales.targets", "approve");
  return (
    <main className="mx-auto max-w-5xl">
      <SalesNav current="/sales/targets" departments={overview.departments} />
      <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Targets</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">A target is a stored value for a period. Approving it keeps that version. A later change adds a new version. Approved Sales and Revenue targets feed the individual and team target KPIs; nothing is assumed when no target is approved.</p>
      {params.error ? <p className="notice mt-4" data-tone="error">{params.error}</p> : null}
      {params.saved ? <p className="notice mt-4" data-tone="ok">Saved.</p> : null}
      {people ? (
        <form action={saveTargetAction} className="panel form-grid mt-6">
          <label>Scope
            <select name="scope" defaultValue="employee"><option value="employee">One employee</option><option value="department">Whole department</option></select>
          </label>
          <label>Employee <span className="text-xs text-ink/55">(employee scope)</span>
            <select name="employeeId" defaultValue="">
              <option value="">Choose…</option>
              {people.map((person) => <option key={person.id} value={person.id}>{person.name}{person.department ? ` — ${person.department}` : ""}</option>)}
            </select>
          </label>
          <label>Department <span className="text-xs text-ink/55">(department scope; defaults to the employee&apos;s)</span>
            <select name="department" defaultValue="">
              <option value="">Choose…</option>
              {overview.departments.map((department) => <option key={department.id} value={department.name}>{department.name}</option>)}
            </select>
          </label>
          <label>Period<input type="month" name="periodLabel" required /></label>
          <label>Type
            <select name="targetType" required defaultValue="">
              <option value="" disabled>Choose…</option>
              {TARGET_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </label>
          <label>Value<input name="targetValue" required inputMode="decimal" placeholder="e.g. 150000" /></label>
          <label>Target commission <span className="text-xs text-ink/55">(employee scope; optional, EGP)</span><input name="targetCommission" inputMode="decimal" placeholder="Blank if not agreed" /></label>
          <div><SubmitButton label="Save draft" className="btn" /></div>
        </form>
      ) : null}
      {rows.length === 0 ? <p className="empty-state mt-6">No targets have been entered.</p> : (
        <div className="mt-6 overflow-x-auto">
          <table className="directory-table">
            <thead><tr><th>Period</th><th>Scope</th><th>For</th><th>Type</th><th>Value</th><th>Target commission</th><th>Version</th><th>Status</th><th /></tr></thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.periodLabel}</td>
                  <td>{row.scope === "employee" ? "Employee" : "Department"}</td>
                  <td>{row.employeeId ? names.get(row.employeeId) ?? "Employee outside your view" : row.department || "Unassigned"}</td>
                  <td>{row.targetType}</td>
                  <td dir="ltr">{Number(row.targetValue).toLocaleString("en-AE")}</td>
                  <td dir="ltr">{row.targetCommission == null ? "—" : Number(row.targetCommission).toLocaleString("en-AE")}</td>
                  <td>v{row.version}</td>
                  <td><span className="pill" data-status={row.status}>{row.status}</span></td>
                  <td>
                    {canApprove && row.status === "draft" ? (
                      <form action={approveTargetAction}>
                        <input type="hidden" name="id" value={row.id} />
                        <input type="hidden" name="expectedVersion" value={row.recordVersion} />
                        <SubmitButton label="Approve" className="btn" />
                      </form>
                    ) : row.status === "draft" ? <span className="text-xs text-ink/55">Awaiting owner approval</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
