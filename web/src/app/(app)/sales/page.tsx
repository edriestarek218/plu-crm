import Link from "next/link";
import { redirect } from "next/navigation";
import { BarChart } from "@/components/charts";
import { SalesNav } from "@/components/sales-nav";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { salesOverview } from "@/server/sales/operations";

export default async function SalesHome({ searchParams }: { searchParams: Promise<{ department?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!hasGrant(session, "sales.operations", "read") && !hasGrant(session, "crm.leads", "read")) redirect("/denied");
  const params = await searchParams;
  const overview = await salesOverview(session, params.department);
  if (!overview) redirect("/denied");
  const selected = overview.departments.find((department) => department.id === params.department);
  return (
    <main className="mx-auto max-w-5xl">
      <SalesNav current={selected ? `/sales?department=${selected.id}` : "/sales"} departments={overview.departments} />
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Sales operations</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">{selected ? selected.name : "Sales"}</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">Customer relationships, leads, follow-ups, and tasks stay in the CRM. This workspace filters them by department and keeps external order references separate from confirmed ERP execution. An invoice reference does not move a lead to Won.</p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Link href={selected ? `/crm/leads?department=${selected.id}` : "/crm/leads"} className="rounded-lg border border-line bg-porcelain p-4">
          <p className="text-3xl text-leaf">{overview.leads}</p>
          <p className="mt-1 text-sm">Leads in this view</p>
        </Link>
        <Link href="/sales/orders" className="rounded-lg border border-line bg-porcelain p-4">
          <p className="text-3xl text-leaf">{overview.orders}</p>
          <p className="mt-1 text-sm">Order references</p>
        </Link>
      </div>
      {overview.team.length ? (
        <section className="panel mt-6">
          <BarChart title="Open leads by assignee" labels={overview.team.map((row) => row.name)} series={[{ label: "Leads", values: overview.team.map((row) => row.leads) }]} />
          <table className="directory-table mt-3">
            <thead><tr><th>Assignee</th><th>Leads you can see</th></tr></thead>
            <tbody>
              {overview.team.map((row) => (
                <tr key={row.employeeId ?? "unassigned"}>
                  <td>{row.employeeId ? <Link className="underline" href={`/crm/leads?assigned=${row.employeeId}${selected ? `&department=${selected.id}` : ""}`}>{row.name}</Link> : row.name}</td>
                  <td>{row.leads}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
      <div className="mt-6 flex flex-wrap gap-3 text-sm">
        <Link className="rounded border border-line px-3 py-2" href="/crm/tasks">Tasks</Link>
        <Link className="rounded border border-line px-3 py-2" href="/crm/follow-ups">Follow-ups</Link>
        <Link className="rounded border border-line px-3 py-2" href="/sales/evidence">Evidence</Link>
        <Link className="rounded border border-line px-3 py-2" href="/sales/handover">Handover</Link>
      </div>
    </main>
  );
}
