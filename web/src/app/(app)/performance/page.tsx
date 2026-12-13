import Link from "next/link";
import { redirect } from "next/navigation";
import { BarChart } from "@/components/charts";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { currentPeriod } from "@/server/compensation/preview";
import { teamScorecards } from "@/server/performance/kpis";
import { listTableViews } from "@/server/table-views";
import { DataTable } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";

export default async function PerformancePage({ searchParams }: { searchParams: Promise<{ period?: string; department?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const period = /^\d{4}-\d{2}$/.test(params.period ?? "") ? params.period! : currentPeriod();
  const [result, views] = await Promise.all([
    // A department URL parameter still narrows scoring for existing links; the table's department filter replaces the old form field.
    teamScorecards(session, { period, department: params.department || undefined }),
    listTableViews(session, "performance.scorecards"),
  ]);
  if (!result) redirect("/denied");
  const scored = result.rows.filter((row) => row.score !== null);
  const withSet = result.rows.filter((row) => row.set);
  const scope = result.scope === "tenant" ? "Whole organization" : result.scope === "department" ? "Your department" : "Your own record";
  return (
    <main className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Employee performance"
        title="Scorecards"
        description="Scores are measured from CRM records for the period: follow-ups, leads, tasks, handovers and finance-approved invoices. Items that need a manager rating or data the CRM does not hold are excluded, never assumed. Only an active KPI set produces an official score."
        meta={<>
          <span>Scope: {scope}</span>
          {params.department ? <span>Department: {params.department} · <Link href={`/performance?period=${period}`}>Show all</Link></span> : null}
        </>}
        actions={<>
          <form className="period-picker" method="get">
            <label><span className="sr-only">Period</span><input type="month" name="period" defaultValue={period} aria-label="Period" /></label>
            <button className="btn" data-variant="quiet" type="submit">Show period</button>
          </form>
          {hasGrant(session, "performance.kpis", "read") ? <Link className="btn" data-variant="quiet" href="/performance/kpis">KPI policies</Link> : null}
        </>}
      />

      <section className="metric-strip">
        <div><span>People in view</span><strong>{result.rows.length}</strong></div>
        <div><span>With a KPI set</span><strong>{withSet.length}</strong><small>Matched through their role</small></div>
        <div><span>Scored this period</span><strong>{scored.length}</strong><small>{result.rows.length - scored.length} with no measurable data</small></div>
      </section>

      {scored.length ? (
        <section className="panel mt-4">
          <BarChart title={`Measured score, ${period}`} labels={scored.map((row) => row.employee.name)} series={[{ label: "Score %", values: scored.map((row) => Number(row.score)) }]} />
        </section>
      ) : null}

      <div className="mt-5">
        <DataTable
          viewKey="performance.scorecards"
          views={views}
          drawerTitle="Scorecard summary"
          emptyMessage="No employee records are visible in this scope."
          selectable
          exportConfig={{ mode: "client", filename: `scorecards-${period}` }}
          columns={[
            { key: "employee", label: "Employee", filter: "text", width: 200 },
            { key: "department", label: "Department", filter: "select", width: 150 },
            { key: "set", label: "KPI set", filter: "select", width: 220 },
            { key: "status", label: "Status", kind: "status", filter: "select", width: 120 },
            { key: "score", label: "Score", kind: "percent", filter: "number", width: 110 },
            { key: "official", label: "Official", filter: "select", width: 110 },
            { key: "coverage", label: "Weight measured", kind: "percent", filter: "number", width: 150 },
          ]}
          rows={result.rows.map((row) => ({
            id: row.employee.id,
            href: `/performance/${row.employee.id}?period=${period}`,
            cells: {
              employee: row.employee.name,
              department: row.employee.department ?? null,
              set: row.set ? `${row.set.name} v${row.set.version}` : "No set for this role",
              status: row.set?.status ?? null,
              score: row.score === null ? null : Number(row.score),
              official: row.score === null ? null : row.official ? "Official" : "Preview",
              coverage: row.coverage === null ? null : Number(row.coverage),
            },
          }))}
        />
      </div>
    </main>
  );
}
