import Link from "next/link";
import { redirect } from "next/navigation";
import { saveViewAction } from "@/app/crm-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { leadChoices, listLeads } from "@/server/crm/leads";
import { loadSavedView } from "@/server/crm/views";

const LEAD_COLUMNS = [
  { key: "business_number", label: "Lead ID" },
  { key: "title", label: "Title" },
  { key: "customer", label: "Customer" },
  { key: "stage", label: "Stage" },
  { key: "status", label: "Status" },
  { key: "source", label: "Source" },
  { key: "priority", label: "Priority" },
  { key: "estimated_value", label: "Estimated value" },
] as const;

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; pipeline?: string; department?: string; page?: string; archived?: string; error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const saved = await loadSavedView(session, "lead");
  const query = { ...saved?.filters, ...params, page: Number(params.page ?? "1") };
  const [listed, choices] = await Promise.all([listLeads(session, query), leadChoices(session)]);
  if (!listed) redirect("/denied");
  return (
    <main className="mx-auto max-w-6xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Leads</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Leads</h1>
        <div className="flex items-center gap-3">
          {hasGrant(session, "crm.pipeline", "read") ? (
            <nav className="view-toggle" aria-label="Leads layout">
              <Link href="/crm/leads" aria-current="page">Table</Link>
              <Link href={params.pipeline ? `/crm/pipeline?pipeline=${encodeURIComponent(params.pipeline)}` : "/crm/pipeline"}>Board</Link>
            </nav>
          ) : null}
          <p className="text-sm text-ink/60">{listed.total} leads</p>
        </div>
      </div>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-ink/75">One lead is one record. Flowers and Events are pipelines and department filters, not a second copy of the lead. Estimated value is not verified revenue.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf">View saved.</p> : null}
      <form className="mt-6 grid gap-3 rounded-lg border border-line bg-porcelain p-4 sm:grid-cols-2 lg:grid-cols-4" action="/crm/leads">
        <label className="grid gap-1 text-sm">Search<input name="q" defaultValue={query.q ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">Status
          <select name="status" defaultValue={query.status ?? ""} className="rounded border border-line bg-white px-3 py-2"><option value="">All</option><option value="open">Open</option><option value="won">Won</option><option value="lost">Lost</option></select>
        </label>
        <label className="grid gap-1 text-sm">Department
          <select name="department" defaultValue={query.department ?? ""} className="rounded border border-line bg-white px-3 py-2"><option value="">All</option>{choices.departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select>
        </label>
        <label className="grid gap-1 text-sm">Pipeline
          <select name="pipeline" defaultValue={query.pipeline ?? ""} className="rounded border border-line bg-white px-3 py-2"><option value="">All</option>{choices.pipelines.map((pipeline) => <option key={pipeline.id} value={pipeline.id}>{pipeline.name}</option>)}</select>
        </label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="archived" value="yes" defaultChecked={params.archived === "yes"} /> Archived</label>
        <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Apply</button>
      </form>
      <form action={saveViewAction} className="mt-3 flex flex-wrap items-center gap-3 text-sm">
        <input type="hidden" name="datasetKey" value="lead" />
        <input type="hidden" name="viewMode" value="list" />
        <input type="hidden" name="q" value={query.q ?? ""} />
        <input type="hidden" name="status" value={query.status ?? ""} />
        {LEAD_COLUMNS.map((column) => (
          <label key={column.key} className="flex items-center gap-1"><input type="checkbox" name="column" value={column.key} defaultChecked={!saved?.columnKeys.length || saved.columnKeys.includes(column.key)} />{column.label}</label>
        ))}
        <button className="text-leaf underline decoration-gold underline-offset-4" type="submit">Save this view</button>
      </form>
      <div className="mt-4 flex flex-wrap gap-4 text-sm">
        {hasGrant(session, "crm.leads", "write") ? <Link className="text-leaf underline decoration-gold underline-offset-4" href="/crm/leads/new">Create lead</Link> : null}
        <a className="text-leaf underline decoration-gold underline-offset-4" href="/exchange/template?dataset=lead">Empty template</a>
        {hasGrant(session, "crm.leads", "export") ? <a className="text-leaf underline decoration-gold underline-offset-4" href="/crm/leads/export">Export CSV</a> : null}
        {hasGrant(session, "crm.leads", "export") ? <a className="text-leaf underline decoration-gold underline-offset-4" href="/crm/leads/export?format=xlsx">Export XLSX</a> : null}
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-start text-ink/55">{(saved?.columnKeys.length ? LEAD_COLUMNS.filter((column) => saved.columnKeys.includes(column.key)) : LEAD_COLUMNS.slice(0, 5)).map((column) => <th key={column.key} className="px-2 py-2">{column.label}</th>)}</tr></thead>
          <tbody>
            {listed.rows.map(({ lead, customerName, stageName }) => {
              const cells: Record<string, string> = { business_number: lead.businessNumber, title: lead.title, customer: customerName, stage: stageName, status: lead.status, source: lead.source, priority: lead.priority, estimated_value: lead.estimatedValue ?? "" };
              const columns = saved?.columnKeys.length ? LEAD_COLUMNS.filter((column) => saved.columnKeys.includes(column.key)) : LEAD_COLUMNS.slice(0, 5);
              return (
                <tr key={lead.id} className="border-t border-line">
                  {columns.map((column) => <td key={column.key} className="px-2 py-2">{column.key === "title" ? <Link className="text-leaf underline decoration-gold underline-offset-4" href={`/crm/leads/${lead.id}`}>{cells[column.key]}</Link> : column.key === "customer" ? <Link className="underline decoration-gold underline-offset-4" href={`/crm/customers/${lead.customerId}`}>{cells[column.key]}</Link> : cells[column.key]}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
        {listed.rows.length === 0 ? <p className="mt-4 text-sm text-ink/60">No leads match this view. The count is the stored total.</p> : null}
      </div>
      <p className="mt-4 text-sm text-ink/60">Page {listed.page} of {listed.pageCount}</p>
    </main>
  );
}
