import Link from "next/link";
import { redirect } from "next/navigation";
import { loadDraftKpisAction } from "@/app/performance-actions";
import { SubmitButton } from "@/components/submit-button";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { ROLE_LABELS } from "@/server/permissions";
import { listKpiSets } from "@/server/performance/kpis";

export default async function KpiPoliciesPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const sets = await listKpiSets(session);
  if (!sets) redirect("/denied");
  const params = await searchParams;
  return (
    <main className="mx-auto max-w-6xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50"><Link className="underline" href="/performance">Employee performance</Link></p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">KPI policies</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">
        Each role has a versioned KPI set. A set moves draft → in review → approved → active. The person who submits a set cannot approve it, and only an active set produces official scores. Activating a version retires the previous active one.
      </p>
      {params.error ? <p className="notice mt-4" data-tone="error">{params.error}</p> : null}
      {params.saved ? <p className="notice mt-4" data-tone="ok">{params.saved === "0" ? "Nothing new to load. The draft sets already exist." : `Loaded ${params.saved} draft KPI set(s).`}</p> : null}
      {hasGrant(session, "performance.kpis", "write") ? (
        <form action={loadDraftKpisAction} className="mt-5 flex flex-wrap items-center gap-3">
          <SubmitButton label="Load draft sets from the JDs document" pendingLabel="Loading" className="btn" />
          <span className="text-xs text-ink/55">Loads Sales Executive, Sales Team Leader and Operations sets as drafts. Targets stay empty until approved.</span>
        </form>
      ) : null}
      {sets.length === 0 ? <p className="empty-state mt-6">No KPI sets yet.</p> : (
        <div className="mt-6 overflow-x-auto">
          <table className="directory-table">
            <thead><tr><th>Set</th><th>Role</th><th>Version</th><th>Status</th><th>Items</th><th>Measurable from CRM</th><th>Total weight</th><th>Source</th></tr></thead>
            <tbody>
              {sets.map((set) => (
                <tr key={set.id}>
                  <td><Link className="underline" href={`/performance/kpis/${set.id}`}>{set.name}</Link></td>
                  <td>{ROLE_LABELS[set.roleCode] ?? set.roleCode}</td>
                  <td>v{set.version}</td>
                  <td><span className="pill" data-status={set.status}>{set.status.replace("_", " ")}</span></td>
                  <td>{set.items}</td>
                  <td>{set.measurable}</td>
                  <td>{Number(set.totalWeight).toFixed(0)}%</td>
                  <td><small>{set.sourceRef}</small></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
