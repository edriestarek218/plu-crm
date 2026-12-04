import Link from "next/link";
import { redirect } from "next/navigation";
import { RANGE_KEYS, reportingRange } from "@/server/analytics/periods";
import { analyticsReport } from "@/server/analytics/metrics";
import { getSession } from "@/server/auth";
import { invoiceMetrics } from "@/server/invoices";

const LABELS: Record<string, string> = {
  today: "Today",
  yesterday: "Yesterday",
  this_week: "This week",
  last_week: "Last week",
  last_7_days: "Last 7 days",
  this_month: "This month",
  last_month: "Last month",
  last_30_days: "Last 30 days",
  this_quarter: "This quarter",
  last_quarter: "Last quarter",
  this_year: "This year",
  last_year: "Last year",
};

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const rangeKey = RANGE_KEYS.includes(params.range as never) ? params.range! : "last_30_days";
  const report = await analyticsReport(session, rangeKey);
  const finance = await invoiceMetrics(session);
  if (!report) redirect("/denied");
  return (
    <main className="mx-auto max-w-5xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Analytics</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Activity</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-ink/75">Counts use records created in the organization timezone ({report.zone}). They are not employee scores, revenue, or a reconstructed historical backlog. {report.current.label} compared with the previous period of the same length.</p>
      <form className="mt-4" action="/analytics">
        <label className="grid w-fit gap-1 text-sm">Period
          <select name="range" defaultValue={rangeKey} className="rounded border border-line bg-white px-3 py-2">{Object.entries(LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
        </label>
        <button className="mt-3 rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Apply</button>
      </form>
      {report.cards.length === 0 ? <p className="mt-6 text-sm text-ink/70">This role has no activity metrics.</p> : null}
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {report.cards.map((card) => {
          const delta = card.comparison === null ? null : card.value - card.comparison;
          const percent = card.comparison ? Math.round((delta! / card.comparison) * 1000) / 10 : null;
          return (
            <article key={card.id} className="rounded-lg border border-line bg-porcelain p-4">
              <h2 className="text-sm text-ink/70">{card.label}</h2>
              <p className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">{card.value}</p>
              <p className="mt-2 text-sm text-ink/70">{card.comparison === null ? "Comparison unavailable" : card.comparison === 0 && card.value === 0 ? "No comparable data" : card.comparison === 0 ? "New activity" : `${delta! >= 0 ? "+" : ""}${delta} (${percent}%) versus the previous period`}</p>
              <p className="mt-2 text-xs leading-5 text-ink/60">{card.definition}</p>
              {card.series.length ? <p className="mt-2 text-xs text-ink/50">{card.series.map((point) => `${point.day.slice(5)} ${point.n}`).join(" · ")}</p> : <p className="mt-2 text-xs text-ink/50">No records in this period.</p>}
              <Link className="mt-3 inline-block text-sm text-leaf underline decoration-gold underline-offset-4" href={card.href}>Open the records</Link>
            </article>
          );
        })}
      </div>
      {finance ? (
        <section className="mt-8">
          <h2 className="text-lg text-leaf">Current invoice calculation</h2>
          <p className="mt-2 text-sm text-ink/70">{finance.invoiceCount} invoice records. These status counts are the current calculated results, including duplicate invoices as separate records. They are not a period trend. {reportingRange(rangeKey, report.zone).label} does not change this section.</p>
          <ul className="mt-3 grid gap-1 text-sm">{finance.statuses.map((status) => <li key={status.label}>{status.label}: {status.count}</li>)}</ul>
        </section>
      ) : null}
    </main>
  );
}
