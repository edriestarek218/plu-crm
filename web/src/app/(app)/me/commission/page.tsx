import { redirect } from "next/navigation";
import { DRAFT_COMMISSION_TIERS, draftEstimatedCommission } from "@/server/crm/commission";
import { currentPeriod, myCommissionPreview } from "@/server/compensation/preview";
import { getSession } from "@/server/auth";
import { hasGrant } from "@/server/access";
import { listCommissionQueries } from "@/server/compensation/queries";
import { raiseCommissionQueryAction, withdrawCommissionQueryAction } from "@/app/jd-actions";
import { SubmitButton } from "@/components/submit-button";
import { DRAFT_LABEL } from "@/server/equations/commission";


function pct(value: string | null | undefined) {
  return value == null ? "—" : `${(Number(value) * 100).toFixed(1)}%`;
}

const STATUS_LABEL = {
  imported: "Imported",
  estimated_draft: "Estimated (draft)",
  verified: "Verified",
  approved_payable: "Approved payable",
  paid: "Paid",
} as const;

function money(value: string | null) {
  return value == null ? "—" : `EGP ${Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

function positive(value: string | undefined) {
  return value && /^\d+(\.\d+)?$/.test(value) && Number(value) > 0 ? value : null;
}

export default async function MyCommissionPage({ searchParams }: { searchParams: Promise<{ period?: string; sales?: string; target?: string; commission?: string; error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const period = /^\d{4}-\d{2}$/.test(params.period ?? "") ? params.period! : currentPeriod();
  const [result, queries] = await Promise.all([myCommissionPreview(session, period), listCommissionQueries(session)]);
  const myQueries = (queries ?? []).filter((row) => row.query.requesterUserId === session.userId);
  const preview = result?.preview ?? null;
  const sales = positive(params.sales);
  const target = positive(params.target);
  const commission = positive(params.commission);
  const whatIf = sales && target && commission ? draftEstimatedCommission({ approvedSales: sales, approvedTarget: target, targetCommission: commission }) : null;
  return (
    <main className="mx-auto max-w-4xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">My Workspace</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">My Commission</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">
        The commission framework is a management discussion draft. Nothing on this page is approved, payable or paid, and no amount here moves into payroll.
      </p>

      <form className="mt-5 flex flex-wrap items-end gap-3" method="get">
        <label className="grid gap-1 text-sm">Period<input type="month" name="period" defaultValue={period} className="rounded border border-line bg-white px-3 py-2" /></label>
        <button className="rounded-full border border-leaf px-4 py-2 text-sm text-leaf" type="submit">Show</button>
      </form>

      {params.error ? <p className="notice mt-4" data-tone="error" role="alert">{params.error}</p> : null}
      {params.saved ? <p className="notice mt-4" data-tone="ok">Saved.</p> : null}

      {!result?.employee ? <p className="empty-state mt-6">Your account has no employee record yet, so no commission can be previewed.</p> : null}

      {preview ? (
        <>
          <section className="mt-6 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-ink/10 bg-white/70 p-4">
              <p className="text-xs uppercase tracking-[0.12em] text-ink/50">Approved target</p>
              <p className="mt-2 text-2xl text-leaf">{preview.target ? money(preview.target.value) : "Not set"}</p>
              {preview.target ? <p className="text-xs text-ink/55">{preview.target.type} · version {preview.target.version}</p> : null}
            </div>
            <div className="rounded-2xl border border-ink/10 bg-white/70 p-4">
              <p className="text-xs uppercase tracking-[0.12em] text-ink/50">Finance-approved sales</p>
              <p className="mt-2 text-2xl text-leaf">{money(preview.approvedSales.total)}</p>
              <p className="text-xs text-ink/55">{preview.approvedSales.invoices} invoices in {preview.period}</p>
            </div>
            <div className="rounded-2xl border border-ink/10 bg-white/70 p-4">
              <p className="text-xs uppercase tracking-[0.12em] text-ink/50">Achievement</p>
              <p className="mt-2 text-2xl text-leaf">{preview.achievement ? `${(Number(preview.achievement) * 100).toFixed(1)}%` : "—"}</p>
              {preview.achievement ? <div className="mt-2 h-2 rounded-full bg-ink/10"><div className="h-2 rounded-full bg-leaf" style={{ width: `${Math.min(100, Number(preview.achievement) * 100)}%` }} /></div> : null}
            </div>
          </section>

          {preview.missing.length ? (
            <section className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-4" role="status">
              <h2 className="text-sm font-medium text-amber-900">Blocked by missing data</h2>
              <ul className="mt-2 list-disc pl-5 text-sm text-amber-900">{preview.missing.map((reason) => <li key={reason}>{reason}</li>)}</ul>
            </section>
          ) : null}

          <section className="mt-6 overflow-x-auto">
            <table className="directory-table">
              <thead><tr><th>Status</th><th>Amount</th><th>Why</th></tr></thead>
              <tbody>
                {preview.lines.map((line) => (
                  <tr key={line.status}><td><span className="pill">{STATUS_LABEL[line.status]}</span></td><td>{money(line.amount)}</td><td className="text-sm text-ink/70">{line.reason}</td></tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="mt-6 rounded-2xl border border-amber-300 bg-amber-50/60 p-4">
            <h2 className="text-lg text-leaf">JD commission draft (E92–E94)</h2>
            <p className="mt-1 text-sm font-medium text-amber-900">{DRAFT_LABEL}</p>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
              <div><dt className="text-ink/55">Target commission</dt><dd className="text-xl text-leaf">{money(preview.targetCommission)}</dd></div>
              <div><dt className="text-ink/55">Multiplier (E92)</dt><dd className="text-xl text-leaf">{preview.jd.multiplier == null ? "—" : `${(Number(preview.jd.multiplier) * 100).toFixed(0)}%`}</dd></div>
              <div><dt className="text-ink/55">{preview.leader ? "Personal component (E93)" : "Draft commission (E93)"}</dt><dd className="text-xl text-leaf">{money(preview.jd.draft)}</dd></div>
            </dl>
            {preview.leader ? (
              <dl className="mt-3 grid gap-3 border-t border-amber-200 pt-3 text-sm sm:grid-cols-3">
                <div><dt className="text-ink/55">Team achievement</dt><dd className="text-xl text-leaf">{pct(preview.leader.teamAchievement)}</dd></div>
                <div><dt className="text-ink/55">Team component (E93)</dt><dd className="text-xl text-leaf">{money(preview.leader.teamDraft)}</dd></div>
                <div><dt className="text-ink/55">Team-leader draft, 50/50 (E94)</dt><dd className="text-xl text-leaf">{money(preview.leader.split)}</dd></div>
                {preview.leader.missing.length ? <ul className="list-disc pl-5 text-amber-900 sm:col-span-3">{preview.leader.missing.map((reason) => <li key={reason}>{reason}</li>)}</ul> : null}
              </dl>
            ) : null}
            <p className="mt-2 text-xs text-ink/55">Blank inputs give a blank result, never 0. These figures are never written to payroll.</p>
          </section>
        </>
      ) : null}

      {queries ? (
        <section className="mt-8 rounded-2xl border border-ink/10 bg-white/70 p-4">
          <h2 className="text-lg text-leaf">Commission queries</h2>
          <p className="mt-1 text-sm text-ink/70">Query a month or a line. A reviewer answers, then resolves or rejects it.</p>
          <ul className="mt-3 grid gap-2 text-sm">
            {myQueries.map(({ query }) => (
              <li key={query.id} className="rounded-lg border border-line bg-porcelain px-4 py-3">
                <span className="pill">{query.status}</span> {query.period}{query.line ? ` · ${query.line}` : ""} · {query.reason}
                {query.answer ? <p className="mt-1"><span className="text-ink/60">Answer: </span>{query.answer}</p> : null}
                {query.closedNote ? <p className="mt-1"><span className="text-ink/60">Closing note: </span>{query.closedNote}</p> : null}
                {query.status === "open" || query.status === "answered" ? (
                  <form action={withdrawCommissionQueryAction} className="mt-2"><input type="hidden" name="id" value={query.id} /><SubmitButton label="Withdraw" className="rounded border border-line px-3 py-1 text-sm" /></form>
                ) : null}
              </li>
            ))}
            {myQueries.length === 0 ? <li className="text-ink/60">You have not raised a query.</li> : null}
          </ul>
          {hasGrant(session, "commission.disputes", "write") ? (
            <form action={raiseCommissionQueryAction} className="mt-4 grid gap-3 sm:grid-cols-3">
              <input type="hidden" name="period" value={period} />
              <label className="grid gap-1 text-sm">Line
                <select name="line" className="rounded border border-line bg-white px-3 py-2"><option value="">Whole month ({period})</option>{Object.entries(STATUS_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}<option value="jd_draft">JD commission draft</option></select>
              </label>
              <label className="grid gap-1 text-sm sm:col-span-2">Reason<input name="reason" required className="rounded border border-line bg-white px-3 py-2" /></label>
              <SubmitButton label="Raise query" />
            </form>
          ) : null}
        </section>
      ) : null}

      <section className="mt-8 rounded-2xl border border-ink/10 bg-white/70 p-4">
        <h2 className="text-lg text-leaf">What-if calculator</h2>
        <p className="mt-1 text-sm text-ink/70">Uses only the numbers you enter and the draft tiers below. The result is hypothetical.</p>
        <form method="get" className="mt-3 grid gap-3 sm:grid-cols-4">
          <input type="hidden" name="period" value={period} />
          <label className="grid gap-1 text-sm">Approved sales<input name="sales" inputMode="decimal" defaultValue={params.sales ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Target<input name="target" inputMode="decimal" defaultValue={params.target ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Target commission<input name="commission" inputMode="decimal" defaultValue={params.commission ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
          <button className="self-end rounded-full bg-leaf px-4 py-2 text-sm text-white" type="submit">Calculate</button>
        </form>
        {whatIf ? (
          <p className="mt-3 text-sm" role="status">Hypothetical: achievement {(Number(whatIf.achievement) * 100).toFixed(1)}% · payout rate {(Number(whatIf.payoutRate) * 100).toFixed(0)}% · {money(whatIf.estimatedPayout)} <span className="pill">Draft · not payable</span></p>
        ) : params.sales || params.target || params.commission ? <p className="mt-3 text-sm text-red-800" role="alert">Enter three positive numbers.</p> : null}
        <table className="directory-table mt-4">
          <thead><tr><th>Achievement</th><th>Payout rate (draft)</th></tr></thead>
          <tbody>
            {DRAFT_COMMISSION_TIERS.map((tier) => (
              <tr key={tier.rate}><td>{tier.minExclusive == null ? `Below ${Number(tier.maxExclusive) * 100}%` : tier.maxExclusive == null ? `${Number(tier.minExclusive) * 100}% and above` : `${Number(tier.minExclusive) * 100}% to below ${Number(tier.maxExclusive) * 100}%`}</td><td>{Number(tier.rate) * 100}%</td></tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-ink/55">Source: “JDs, KPIs &amp; Commissions — Management Discussion Draft”, section 3.1. Full-band versus marginal payout is undecided.</p>
      </section>
    </main>
  );
}
