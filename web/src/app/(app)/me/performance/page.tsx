import Link from "next/link";
import { redirect } from "next/navigation";
import { ScorecardView } from "@/components/scorecard-view";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { currentPeriod } from "@/server/compensation/preview";
import { myPerformanceSnapshot } from "@/server/crm/employee-workspace";
import { employeeScorecard } from "@/server/performance/kpis";

const COUNT_LABELS: Record<string, string> = {
  customers: "Customers assigned",
  leads: "Open leads",
  deals: "Deals",
  closedDeals: "Won deals",
  conversations: "Conversations",
  tickets: "Tickets",
  tasks: "Open tasks",
  followUps: "Open follow-ups",
  targets: "Targets on file",
};

export default async function MyPerformancePage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const period = /^\d{4}-\d{2}$/.test(query.period ?? "") ? query.period! : currentPeriod();
  const snapshot = await myPerformanceSnapshot(session);
  if (!snapshot) redirect("/denied");
  const scorecard = hasGrant(session, "performance.scorecards", "read") ? await employeeScorecard(session, { period }) : null;
  return (
    <main className="mx-auto max-w-5xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50"><Link className="underline" href="/me">My Workspace</Link></p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">My Performance</h1>
      <form className="filter-bar mt-5" method="get">
        <label>Period<input type="month" name="period" defaultValue={period} /></label>
        <button className="btn" type="submit">Apply</button>
      </form>
      {scorecard?.card && scorecard.set ? (
        <>
          <p className="mt-4 text-sm text-ink/70">{scorecard.set.name} v{scorecard.set.version} <span className="pill" data-status={scorecard.set.status}>{scorecard.set.status.replace("_", " ")}</span></p>
          <ScorecardView card={scorecard.card} setStatus={scorecard.set.status} />
        </>
      ) : (
        <p className="empty-state mt-4">No KPI set applies to your role yet, so no scorecard is shown.</p>
      )}
      <h2 className="mt-8 text-2xl text-leaf">Current workload</h2>
      <dl className="mt-3 grid gap-3 sm:grid-cols-3">
        {Object.entries(snapshot.metrics).map(([key, value]) => (
          <div key={key} className="panel">
            <dt className="text-xs uppercase tracking-[0.12em] text-ink/45">{COUNT_LABELS[key] ?? key}</dt>
            <dd className="mt-2 text-2xl text-leaf">{String(value)}</dd>
          </div>
        ))}
      </dl>
    </main>
  );
}
