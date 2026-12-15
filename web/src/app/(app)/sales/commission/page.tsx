import { redirect } from "next/navigation";
import { SubmitButton } from "@/components/submit-button";
import { answerCommissionQueryAction, closeCommissionQueryAction } from "@/app/jd-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { currentPeriod, teamCommissionPreview } from "@/server/compensation/preview";
import { listCommissionQueries } from "@/server/compensation/queries";
import { DRAFT_LABEL } from "@/server/equations/commission";

const input = "rounded border border-line bg-white px-3 py-2";

function money(value: string | null | undefined) {
  return value == null ? "—" : `EGP ${Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

function pct(value: string | null | undefined) {
  return value == null ? "—" : `${(Number(value) * 100).toFixed(1)}%`;
}

export default async function TeamCommissionPage({ searchParams }: { searchParams: Promise<{ period?: string; error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const period = /^\d{4}-\d{2}$/.test(query.period ?? "") ? query.period! : currentPeriod();
  const canReview = hasGrant(session, "commission.disputes", "review");
  const [team, queries] = await Promise.all([teamCommissionPreview(session, period), canReview ? listCommissionQueries(session) : null]);
  if (!team && !queries) redirect("/denied");
  const toReview = (queries ?? []).filter((row) => row.query.requesterUserId !== session.userId);
  return (
    <main className="mx-auto max-w-6xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Sales</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Team commission (draft)</h1>
      <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">{DRAFT_LABEL} Nothing here moves into payroll.</p>
      {query.error ? <p className="notice mt-4" data-tone="error" role="alert">{query.error}</p> : null}
      {query.saved ? <p className="notice mt-4" data-tone="ok">Saved.</p> : null}

      {team ? (
        <>
          <form method="get" className="mt-5 flex items-end gap-3">
            <label className="grid gap-1 text-sm">Period<input type="month" name="period" defaultValue={period} className={input} /></label>
            <button className="rounded-full border border-leaf px-4 py-2 text-sm text-leaf" type="submit">Show</button>
          </form>
          <section className="mt-6 overflow-x-auto">
            <table className="directory-table">
              <thead><tr><th>Employee</th><th>Target</th><th>Approved sales</th><th>Achievement</th><th>Target commission</th><th>Multiplier (E92)</th><th>Draft (E93)</th><th>Team leader 50/50 (E94)</th></tr></thead>
              <tbody>
                {team.map(({ employee, preview }) => (
                  <tr key={employee.id}>
                    <td>{employee.name}</td>
                    <td>{money(preview.target?.value)}</td>
                    <td>{money(preview.approvedSales.total)}</td>
                    <td>{pct(preview.achievement)}</td>
                    <td>{money(preview.targetCommission)}</td>
                    <td>{preview.jd.multiplier == null ? "—" : `${(Number(preview.jd.multiplier) * 100).toFixed(0)}%`}</td>
                    <td>{money(preview.jd.draft)}</td>
                    <td>{preview.leader ? `${money(preview.leader.split)} (team ${pct(preview.leader.teamAchievement)})` : "—"}</td>
                  </tr>
                ))}
                {team.length === 0 ? <tr><td colSpan={8} className="text-ink/60">No employees in your scope.</td></tr> : null}
              </tbody>
            </table>
          </section>
        </>
      ) : null}

      {queries ? (
        <section className="mt-8">
          <h2 className="text-lg text-leaf">Commission queries to review</h2>
          <ul className="mt-2 grid gap-3 text-sm">
            {toReview.map(({ query: row, employee }) => (
              <li key={row.id} className="rounded-lg border border-line bg-porcelain p-4">
                <p><span className="pill">{row.status}</span> {employee} · {row.period}{row.line ? ` · ${row.line}` : ""}</p>
                <p className="mt-1">{row.reason}</p>
                {row.answer ? <p className="mt-1"><span className="text-ink/60">Answer: </span>{row.answer}</p> : null}
                {row.status === "open" ? (
                  <form action={answerCommissionQueryAction} className="mt-2 flex flex-wrap items-end gap-2">
                    <input type="hidden" name="id" value={row.id} /><input type="hidden" name="expectedVersion" value={row.recordVersion} />
                    <label className="grid flex-1 gap-1">Answer<input name="answer" required className={input} /></label>
                    <SubmitButton label="Answer" />
                  </form>
                ) : null}
                {row.status === "answered" ? (
                  <form action={closeCommissionQueryAction} className="mt-2 flex flex-wrap items-end gap-2">
                    <input type="hidden" name="id" value={row.id} /><input type="hidden" name="expectedVersion" value={row.recordVersion} />
                    <label className="grid flex-1 gap-1">Note (needed to reject)<input name="note" className={input} /></label>
                    <button name="outcome" value="resolved" className="rounded bg-leaf px-3 py-2 text-white" type="submit">Resolve</button>
                    <button name="outcome" value="rejected" className="rounded border border-line px-3 py-2" type="submit">Reject</button>
                  </form>
                ) : null}
              </li>
            ))}
            {toReview.length === 0 ? <li className="text-ink/60">No queries in your scope.</li> : null}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
