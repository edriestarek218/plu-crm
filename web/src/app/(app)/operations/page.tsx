import Link from "next/link";
import { redirect } from "next/navigation";
import { DonutChart } from "@/components/charts";
import { OperationsNav } from "@/components/operations-nav";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { operationsOverview } from "@/server/operations/control";

export default async function OperationsWorkspacePage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const overview = await operationsOverview(session);
  if (!overview) redirect("/denied");
  const manager = hasGrant(session, "operations.incidents", "tenant");
  const severity = Object.entries(overview.bySeverity).map(([label, value]) => ({ label, value })).filter((slice) => slice.value > 0);
  const changes = Object.entries(overview.changeStatus).map(([label, value]) => ({ label, value }));
  const handovers = Object.entries(overview.handovers).map(([label, value]) => ({ label, value }));
  return (
    <main className="mx-auto max-w-6xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Operations</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">{manager ? "Operations control" : "My operations work"}</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">
        Event readiness, handover, date changes and incidents, following the Events workbook controls. Production planning, stock and materials stay in the ERP, which is outside this phase.
      </p>
      <div className="mt-5"><OperationsNav current="/operations" /></div>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <article className="panel"><p className="text-xs uppercase tracking-[0.12em] text-ink/50">Incidents</p><p className="mt-2 text-2xl text-leaf">{overview.incidentTotal}</p><p className="text-xs text-ink/55">{overview.awaitingVerification} awaiting manager verification</p></article>
        <article className="panel"><p className="text-xs uppercase tracking-[0.12em] text-ink/50">KPI exceptions</p><p className="mt-2 text-2xl text-leaf">{overview.exceptions}</p><p className="text-xs text-ink/55">Preventable, substantiated and verified</p></article>
        <article className="panel"><p className="text-xs uppercase tracking-[0.12em] text-ink/50">Date changes</p><p className="mt-2 text-2xl text-leaf">{overview.changeTotal}</p><p className="text-xs text-ink/55">{overview.changeStatus["BLOCKED — DATE CONFLICT"] ?? 0} blocked by a conflict</p></article>
        <article className="panel"><p className="text-xs uppercase tracking-[0.12em] text-ink/50">Handovers</p><p className="mt-2 text-2xl text-leaf">{(overview.handovers.complete ?? 0)} complete</p><p className="text-xs text-ink/55">{overview.handovers.pending ?? 0} pending{manager ? "" : " (recorded by you)"}</p></article>
      </section>

      <div className="panel-grid mt-4">
        <section className="panel">{severity.length ? <DonutChart title="Incidents by severity" slices={severity} /> : <p className="empty-state">No incidents recorded.</p>}</section>
        <section className="panel">{changes.length ? <DonutChart title="Date change status" slices={changes} /> : <p className="empty-state">No date change requests.</p>}</section>
        <section className="panel">{handovers.length ? <DonutChart title="Handover status" slices={handovers} /> : <p className="empty-state">No handovers recorded.</p>}</section>
      </div>

      <section className="mt-6 grid gap-3 sm:grid-cols-3">
        <Link className="panel hover:border-leaf" href="/operations/incidents"><strong className="text-leaf">Log an incident</strong><p className="mt-1 text-sm text-ink/65">Severity, preventability and evidence. Managers verify.</p></Link>
        <Link className="panel hover:border-leaf" href="/operations/date-changes"><strong className="text-leaf">Request a date change</strong><p className="mt-1 text-sm text-ink/65">Checks the new date against won events and confirmed changes.</p></Link>
        <Link className="panel hover:border-leaf" href="/crm/tasks"><strong className="text-leaf">My tasks</strong><p className="mt-1 text-sm text-ink/65">{Object.entries(overview.myTasks).map(([status, n]) => `${n} ${status}`).join(" · ") || "No tasks assigned"}</p></Link>
      </section>
    </main>
  );
}
