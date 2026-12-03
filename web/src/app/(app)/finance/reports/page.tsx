import Link from "next/link";
import { redirect } from "next/navigation";
import { FinanceNav } from "@/components/finance-nav";
import { RANGE_KEYS } from "@/server/analytics/periods";
import { analyticsReport, rememberAnalyticsRange, savedAnalyticsRange } from "@/server/analytics/metrics";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { invoiceMetrics } from "@/server/invoices";

export default async function FinanceReportsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!hasGrant(session, "finance.analytics", "read")) redirect("/denied");
  const params = await searchParams;
  const requested = RANGE_KEYS.includes(params.range as never) ? params.range! : "";
  if (requested) await rememberAnalyticsRange(session, requested);
  const rangeKey = requested || await savedAnalyticsRange(session);
  const report = await analyticsReport(session, rangeKey);
  const current = await invoiceMetrics(session);
  if (!report) redirect("/denied");
  const cards = report.cards.filter((card) => card.id.startsWith("finance."));
  return (
    <main className="mx-auto max-w-5xl">
      <FinanceNav current="/finance/reports" />
      <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Financial reports</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">Event metrics use detected, resolved, and approval timestamps. The invoice status counts below are the current calculation, including duplicate invoices as separate records, and they do not change with the period. Incomplete gross profit is excluded from any approved total because approval is a separate event. Duplicate invoice references are not treated as authoritative revenue.</p>
      <form className="mt-4" action="/finance/reports">
        <label className="grid w-fit gap-1 text-sm">Period
          <select name="range" defaultValue={rangeKey} className="rounded border border-line bg-white px-3 py-2">
            {RANGE_KEYS.map((key) => <option key={key} value={key}>{key.replaceAll("_", " ")}</option>)}
          </select>
        </label>
        <button className="mt-3 rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Apply</button>
      </form>
      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {cards.map((card) => {
          const delta = card.comparison === null ? null : card.value - card.comparison;
          const percent = card.comparison ? Math.round((delta! / card.comparison) * 1000) / 10 : null;
          const change = card.comparison === 0 && card.value === 0 ? "No comparable data" : card.comparison === 0 ? "New activity" : `${delta! >= 0 ? "+" : ""}${delta} (${percent}%) versus the previous period`;
          return (
            <Link key={card.id} href={card.href} className="rounded-lg border border-line bg-porcelain p-4">
              <p className="text-3xl text-leaf">{card.value}</p>
              <p className="mt-1 text-sm">{card.label}</p>
              <p className="mt-2 text-xs text-ink/70">{change}</p>
              <p className="mt-2 text-xs text-ink/60">{card.definition}</p>
            </Link>
          );
        })}
      </div>
      {current ? (
        <section className="mt-8">
          <h2 className="text-lg text-leaf">Current calculation snapshot</h2>
          <p className="mt-2 text-sm text-ink/70">{current.invoiceCount} invoice records. These counts are not a historical trend.</p>
        </section>
      ) : null}
    </main>
  );
}
