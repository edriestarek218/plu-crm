import Link from "next/link";
import { redirect } from "next/navigation";
import { BarChart, DonutChart, FunnelChart, LineChart, Progress } from "@/components/charts";
import { CrmQuickLinks } from "@/components/crm-quick-links";
import { hasGrant } from "@/server/access";
import { canSeeOwnerMonthEnd, getSession } from "@/server/auth";
import { ownerOverview } from "@/server/owner/overview";

function money(value: number | null) {
  if (value == null) return "—";
  return `EGP ${value.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

export default async function OwnerOverviewPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canSeeOwnerMonthEnd(session)) redirect("/denied");
  const overview = await ownerOverview(session);
  if (!overview) redirect("/denied");
  const invoiceRows = overview.invoicesByDepartment.reduce((total, row) => total + row.count, 0);
  const approved = overview.invoicesByDepartment.reduce((total, row) => total + row.approved, 0);
  const excludedCopies = overview.invoicesByDepartment.reduce((total, row) => total + row.excluded, 0);
  const latestRatio = overview.latest?.target ? (overview.latest.revenue ?? 0) / overview.latest.target : null;
  const payrollMonth = overview.payroll.findLast((row) => row.withSalary > 0) ?? overview.payroll.at(-1);

  return (
    <main className="mx-auto max-w-6xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Owner</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Executive overview</h1>
        {hasGrant(session, "organization.users", "read") ? <Link className="text-sm underline" href="/admin/access">People and roles</Link> : null}
      </div>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">
        Review imported month-end results, invoice status and open CRM work. Individual salaries stay on the payroll page.
      </p>

      <CrmQuickLinks session={session} showDashboard />

      <section className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Executive summary">
        <article className="panel">
          <p className="text-xs uppercase tracking-[0.12em] text-ink/50">Latest verified revenue</p>
          <p className="mt-2 text-2xl text-leaf">{overview.latest ? money(overview.latest.revenue) : "No month-end rows"}</p>
          <p className="text-xs text-ink/55">{overview.latest ? overview.latest.month : "Import Owner Month-End to populate this."}</p>
        </article>
        <article className="panel">
          <p className="text-xs uppercase tracking-[0.12em] text-ink/50">Invoice ledger</p>
          <p className="mt-2 text-2xl text-leaf">{invoiceRows.toLocaleString("en-US")}</p>
          <p className="text-xs text-ink/55">{approved.toLocaleString("en-US")} finance-approved · {overview.exceptions.open} open exceptions{excludedCopies ? ` · ${excludedCopies} duplicate copies excluded` : ""}</p>
        </article>
        <article className="panel">
          <p className="text-xs uppercase tracking-[0.12em] text-ink/50">People</p>
          <p className="mt-2 text-2xl text-leaf">{overview.accounts.active} active</p>
          <p className="text-xs text-ink/55">{overview.accounts.suspended} suspended · {overview.people.reduce((total, row) => total + row.value, 0)} employee records</p>
        </article>
        <article className="panel">
          <p className="text-xs uppercase tracking-[0.12em] text-ink/50">Open work</p>
          <p className="mt-2 text-2xl text-leaf">{overview.crm.openLeads} leads</p>
          <p className="text-xs text-ink/55">{overview.crm.openTickets} open tickets · {overview.approvals} finance approval records</p>
        </article>
      </section>

      <section className="mt-4 grid gap-3 sm:grid-cols-2" aria-label="Detailed workspaces">
        <article className="panel">
          <h2 className="font-medium text-leaf"><Link className="underline underline-offset-4" href="/owner/month-end">Open month-end</Link></h2>
          <p className="mt-1 text-sm text-ink/65">
            {overview.latest ? `${overview.months.length} months on file · ${overview.latest.rows.length} department rows in ${overview.latest.month.slice(0, 7)}` : "No imported month-end rows yet."}
          </p>
        </article>
        {overview.seePayroll ? (
          <article className="panel">
            <h2 className="font-medium text-leaf"><Link className="underline underline-offset-4" href="/owner/payroll">Open payroll</Link></h2>
            <p className="mt-1 text-sm text-ink/65">
              {payrollMonth ? `${payrollMonth.month.slice(0, 7)} · ${payrollMonth.withSalary} of ${payrollMonth.rows} rows with salary entered · ${payrollMonth.transferred} transfers recorded` : "No payroll rows yet."}
            </p>
          </article>
        ) : null}
      </section>

      {overview.latest ? (
        <section className="panel mt-4">
          <Progress label={`${overview.latest.month} target`} value={overview.latest.revenue ?? 0} target={overview.latest.target} format={(value) => money(value)} />
          {latestRatio == null ? <p className="mt-2 text-xs text-ink/55">The latest month has no imported target, so achievement is not shown.</p> : null}
        </section>
      ) : (
        <p className="empty-state mt-4">No month-end rows are stored. Department targets and verified revenue appear here after the Owner Month-End sheet is imported.</p>
      )}

      <div className="panel-grid mt-4">
        {overview.months.length ? (
          <section className="panel">
            <BarChart title="Imported target and verified revenue" labels={overview.targetVsRevenue.labels} series={overview.targetVsRevenue.series} />
          </section>
        ) : null}
        {overview.revenueByDepartment.series.length > 1 ? (
          <section className="panel">
            <LineChart title="Verified revenue by department" labels={overview.revenueByDepartment.labels} series={overview.revenueByDepartment.series} area />
          </section>
        ) : null}
        {overview.months.length ? (
          <section className="panel">
            <LineChart title="Imported variable pay" labels={overview.variablePay.labels} series={overview.variablePay.series} />
          </section>
        ) : null}
        {overview.statuses.length ? (
          <section className="panel">
            <DonutChart title="Invoice calculation status" slices={overview.statuses} />
          </section>
        ) : null}
        <section className="panel">
          <FunnelChart title="Finance review" steps={[
            { label: "Invoice rows", value: invoiceRows },
            { label: "Still in review", value: Math.max(0, invoiceRows - approved) },
            { label: "Finance approved", value: approved },
          ]} />
        </section>
        {overview.people.length ? (
          <section className="panel">
            <DonutChart title="Employees by department" slices={overview.people} />
          </section>
        ) : null}
      </div>
    </main>
  );
}
