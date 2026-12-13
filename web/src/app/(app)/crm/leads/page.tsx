import Link from "next/link";
import { redirect } from "next/navigation";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { leadChoices, listLeads } from "@/server/crm/leads";
import { LEAD_COLUMNS, leadCells, leadListQuery, leadTableQuery } from "@/server/crm/list-tables";
import { loadSavedView } from "@/server/crm/views";
import { listTableViews } from "@/server/table-views";
import { DataTable, type SavedTableView, type TableColumn } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";

const DEFAULT_VISIBLE = ["business_number", "title", "customer", "stage", "status"];

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  // The earlier "Remember these filters" view keeps applying its non-empty filters and column choice.
  const saved = await loadSavedView(session, "lead");
  const remembered = Object.fromEntries(Object.entries(saved?.filters ?? {}).filter(([key, value]) => value && ["q", "status"].includes(key)));
  const table = leadTableQuery(params, remembered);
  const [listed, choices, views] = await Promise.all([listLeads(session, leadListQuery(table)), leadChoices(session), listTableViews(session, "crm.leads")]);
  if (!listed) redirect("/denied");
  const visible = saved?.columnKeys.length ? saved.columnKeys : DEFAULT_VISIBLE;
  const pipelineName = new Map(choices.pipelines.map((pipeline) => [pipeline.id, pipeline.name]));
  const columns: TableColumn[] = [
    ...LEAD_COLUMNS.map((column): TableColumn => ({
      key: column.key,
      label: column.label,
      kind: column.key === "estimated_value" ? "money" : column.key === "status" ? "status" : column.key === "updated" ? "date" : undefined,
      filter: column.key === "estimated_value" ? "number" : column.key === "updated" ? undefined : ["stage", "status", "priority"].includes(column.key) ? "select" : "text",
      options: column.key === "status"
        ? [{ value: "open", label: "Open" }, { value: "won", label: "Won" }, { value: "lost", label: "Lost" }]
        : column.key === "priority"
          ? [{ value: "low", label: "Low" }, { value: "normal", label: "Normal" }, { value: "high", label: "High" }]
          : column.key === "stage"
            ? choices.stages.map((stage) => ({ value: stage.id, label: choices.pipelines.length > 1 ? `${pipelineName.get(stage.pipelineId) ?? ""} · ${stage.name}` : stage.name }))
            : undefined,
      hidden: !visible.includes(column.key),
      width: column.key === "title" ? 240 : column.key === "business_number" ? 130 : 150,
    })),
    { key: "pipeline", label: "Pipeline", filter: "select", filterOnly: true, options: choices.pipelines.map((pipeline) => ({ value: pipeline.id, label: pipeline.name })) },
    { key: "department", label: "Department", filter: "select", filterOnly: true, options: choices.departments.map((department) => ({ value: department.id, label: department.name })) },
    { key: "archived", label: "Archived", filter: "select", filterOnly: true, options: [{ value: "yes", label: "Show archived only" }] },
  ];
  const legacyView: SavedTableView[] = saved ? [{
    id: `legacy:${saved.id}`,
    name: "Mine (remembered filters)",
    readonly: true,
    state: {
      globalFilter: typeof saved.filters.q === "string" ? saved.filters.q : "",
      columnFilters: saved.filters.status ? [{ id: "status", value: String(saved.filters.status) }] : [],
      columnVisibility: Object.fromEntries(LEAD_COLUMNS.map((column) => [column.key, visible.includes(column.key)])),
    },
  }] : [];
  const canExport = hasGrant(session, "crm.leads", "export");
  const pipeline = table.filters.pipeline?.split("|")[0];
  const error = typeof params.error === "string" ? params.error : "";
  return (
    <main className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Sales"
        title="Leads"
        description="One lead is one record. Flowers and Events are pipelines, not copies of the lead. Estimated value is not verified revenue."
        actions={<>
          {hasGrant(session, "crm.pipeline", "read") ? (
            <nav className="view-toggle" aria-label="Leads layout">
              <Link href="/crm/leads" aria-current="page">Table</Link>
              <Link href={pipeline ? `/crm/pipeline?pipeline=${encodeURIComponent(pipeline)}` : "/crm/pipeline"}>Board</Link>
            </nav>
          ) : null}
          {hasGrant(session, "crm.leads", "write") ? <Link className="primary" href="/crm/leads/new">Create lead</Link> : null}
        </>}
      />
      {error ? <p className="notice mb-4" data-tone="error">{error}</p> : null}
      <DataTable
        viewKey="crm.leads"
        views={[...legacyView, ...views]}
        drawerTitle="Lead"
        emptyMessage="No leads yet."
        server={{ query: table, total: listed.total }}
        selectable
        columns={columns}
        rows={listed.rows.map((row) => ({ id: row.lead.id, href: `/crm/leads/${row.lead.id}`, cells: leadCells(row) }))}
        exportConfig={canExport ? { mode: "server", href: "/crm/leads/export", formats: ["xlsx", "csv"] } : undefined}
        bulkActions={canExport ? [{ key: "export", label: "Export selected (.xlsx)", href: "/crm/leads/export?format=xlsx&scope=selected&ids={ids}" }] : []}
        importConfig={{ href: hasGrant(session, "import", "commit") && hasGrant(session, "crm.leads", "write") ? "/exchange/import" : undefined, templateHref: "/exchange/template?dataset=lead" }}
      />
    </main>
  );
}
