import Link from "next/link";
import { redirect } from "next/navigation";
import { recordSnapshotAction, reviewSnapshotAction } from "@/app/performance-actions";
import { ScorecardView } from "@/components/scorecard-view";
import { SubmitButton } from "@/components/submit-button";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { currentPeriod } from "@/server/compensation/preview";
import { employeeScorecard } from "@/server/performance/kpis";

export default async function EmployeeScorecardPage({ params, searchParams }: { params: Promise<{ employeeId: string }>; searchParams: Promise<{ period?: string; error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { employeeId } = await params;
  const query = await searchParams;
  const period = /^\d{4}-\d{2}$/.test(query.period ?? "") ? query.period! : currentPeriod();
  const result = await employeeScorecard(session, { employeeId, period });
  if (!result) redirect("/denied");
  if (!result.employee) redirect("/denied");
  const canWrite = hasGrant(session, "performance.scorecards", "write");
  return (
    <main className="mx-auto max-w-6xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50"><Link className="underline" href={`/performance?period=${period}`}>Scorecards</Link></p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">{result.employee.name}</h1>
      <p className="mt-1 text-sm text-ink/65">{result.employee.department ?? "No department"} · {result.set ? <>{result.set.name} v{result.set.version} <span className="pill" data-status={result.set.status}>{result.set.status.replace("_", " ")}</span></> : "No KPI set applies to this person's role."}</p>
      {query.error ? <p className="notice mt-4" data-tone="error">{query.error}</p> : null}
      {query.saved ? <p className="notice mt-4" data-tone="ok">Saved.</p> : null}
      <form className="filter-bar mt-5" method="get">
        <label>Period<input type="month" name="period" defaultValue={period} /></label>
        <button className="btn" type="submit">Apply</button>
      </form>
      {result.card && result.set ? <ScorecardView card={result.card} setStatus={result.set.status} /> : <p className="empty-state mt-6">Load or activate a KPI set for this role to see a scorecard.</p>}

      {canWrite && result.set ? (
        <form action={recordSnapshotAction} className="mt-6 flex flex-wrap items-center gap-3">
          <input type="hidden" name="employeeId" value={result.employee.id} />
          <input type="hidden" name="period" value={period} />
          <SubmitButton label={`Record ${period} scorecard`} pendingLabel="Recording" className="btn" disabled={result.set.status !== "active"} />
          {result.set.status !== "active" ? <span className="text-xs text-ink/55">Recording is available once an owner activates this KPI set.</span> : null}
        </form>
      ) : null}

      <section className="mt-8">
        <h2 className="text-2xl text-leaf">History</h2>
        {result.snapshots.length === 0 ? <p className="empty-state mt-3">No scorecards recorded yet.</p> : (
          <div className="mt-3 overflow-x-auto">
            <table className="directory-table">
              <thead><tr><th>Period</th><th>Set version</th><th>Score</th><th>Coverage</th><th>Recorded</th><th>Review</th></tr></thead>
              <tbody>
                {result.snapshots.map((snapshot) => (
                  <tr key={snapshot.id}>
                    <td>{snapshot.periodLabel}</td>
                    <td>v{snapshot.setVersion}</td>
                    <td>{snapshot.score === null ? "No data" : `${Number(snapshot.score).toFixed(2)}%`}</td>
                    <td>{Number(snapshot.coverage).toFixed(0)}%</td>
                    <td>{snapshot.recordedAt.toISOString().slice(0, 10)}</td>
                    <td>
                      {snapshot.status === "reviewed" ? <><span className="pill" data-status="approved">Reviewed</span><small className="block text-ink/55">{snapshot.reviewNote}</small></> : canWrite ? (
                        <form action={reviewSnapshotAction} className="flex flex-wrap gap-2">
                          <input type="hidden" name="id" value={snapshot.id} />
                          <input type="hidden" name="employeeId" value={result.employee!.id} />
                          <input name="note" required placeholder="Review note" aria-label="Review note" className="rounded border border-line px-2 py-1 text-sm" />
                          <SubmitButton label="Mark reviewed" className="btn" />
                        </form>
                      ) : <span className="pill" data-status="draft">Awaiting review</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
