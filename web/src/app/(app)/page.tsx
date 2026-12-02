import Link from "next/link";
import { redirect } from "next/navigation";
import { hasGrant } from "@/server/access";
import { getSession, isOwner } from "@/server/auth";
import { customerMetrics } from "@/server/crm/customers";
import { crmDashboard } from "@/server/crm/leads";
import { inboxMetrics } from "@/server/crm/inbox";
import { ticketMetrics } from "@/server/crm/tickets";
import { taskCounts } from "@/server/crm/work";
import { invoiceMetrics } from "@/server/invoices";

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const metrics = await invoiceMetrics(session);
  const people = await customerMetrics(session);
  const pipeline = await crmDashboard(session, 30);
  const work = await taskCounts(session);
  const inbox = await inboxMetrics(session);
  const service = await ticketMetrics(session);
  const statusCount = (label: string) => metrics?.statuses.find((row) => row.label === label)?.count ?? 0;

  return (
    <main className="mx-auto max-w-5xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Dashboard</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Good day, {session.name}</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-ink/75">
        {session.organizationName ?? "No tenant is assigned to this account."} This home shows only records your role is allowed to read.
      </p>

      {people ? (
        <section className="mt-8" aria-label="Customers">
          <h2 className="text-sm font-medium uppercase tracking-[0.12em] text-ink/55">Customers</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric label="Customers" value={String(people.customers)} />
            <Metric label="Individuals" value={String(people.individuals)} />
            <Metric label="Businesses" value={String(people.businesses)} />
            <Metric label="Contacts" value={String(people.contacts)} />
          </div>
          {people.customers === 0 ? <p className="mt-4 text-sm text-ink/75">No customers are stored for this organization.</p> : null}
          <Link href="/crm/customers" className="mt-4 inline-block text-sm text-leaf underline decoration-gold underline-offset-4">Open customers</Link>
        </section>
      ) : null}
      {pipeline ? (
        <section className="mt-8" aria-label="Leads">
          <h2 className="text-sm font-medium uppercase tracking-[0.12em] text-ink/55">Leads</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric label="Active leads" value={String(pipeline.active)} />
            <Metric label="Assigned to you" value={String(pipeline.assigned)} />
            <Metric label="Won" value={String(pipeline.won)} />
            <Metric label="Lost" value={String(pipeline.lost)} />
          </div>
          <p className="mt-3 text-sm text-ink/70">Estimated open pipeline value {pipeline.estimatedValue}. This is not verified revenue. Won and lost counts use the last {pipeline.days} days.</p>
          {pipeline.newCustomers !== null ? <p className="mt-1 text-sm text-ink/70">New customers in this period: {pipeline.newCustomers}.</p> : null}
          <ul className="mt-3 grid gap-1 text-sm">{pipeline.stages.map((stage) => <li key={stage.name}>{stage.name}: {stage.n}</li>)}</ul>
          {pipeline.active === 0 ? <p className="mt-3 text-sm text-ink/75">No open leads are stored.</p> : null}
          <Link href="/crm/leads?status=open" className="mt-4 inline-block text-sm text-leaf underline decoration-gold underline-offset-4">Open leads</Link>
        </section>
      ) : null}
      {work ? (
        <section className="mt-8" aria-label="Tasks">
          <h2 className="text-sm font-medium uppercase tracking-[0.12em] text-ink/55">Tasks and follow-ups</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <Metric label="Open tasks" value={String(work.open)} />
            <Metric label="Overdue tasks" value={String(work.overdue)} />
            <Metric label="Upcoming follow-ups" value={String(work.upcoming)} />
          </div>
          <Link href="/crm/tasks?view=overdue" className="mt-4 inline-block text-sm text-leaf underline decoration-gold underline-offset-4">Open overdue tasks</Link>
        </section>
      ) : null}
      {inbox ? (
        <section className="mt-8" aria-label="Conversations">
          <h2 className="text-sm font-medium uppercase tracking-[0.12em] text-ink/55">Conversations</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric label="Open conversations" value={String(inbox.open)} />
            <Metric label="Unassigned" value={String(inbox.unassigned)} />
            <Metric label="Assigned to you" value={String(inbox.mine)} />
            <Metric label="Unread incoming" value={String(inbox.unread)} />
          </div>
          <p className="mt-3 text-sm text-ink/70">Unread counts only recorded incoming messages. Drafts, outgoing records, and internal notes are excluded. These are not provider delivery statistics.</p>
          {inbox.open === 0 ? <p className="mt-3 text-sm text-ink/75">No open conversations are stored.</p> : null}
          <Link href="/crm/inbox" className="mt-4 inline-block text-sm text-leaf underline decoration-gold underline-offset-4">Open inbox</Link>
        </section>
      ) : null}
      {service ? (
        <section className="mt-8" aria-label="Tickets">
          <h2 className="text-sm font-medium uppercase tracking-[0.12em] text-ink/55">Tickets</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric label="Open tickets" value={String(service.open)} />
            <Metric label="Assigned to you" value={String(service.mine)} />
            <Metric label="Overdue" value={String(service.overdue)} />
            <Metric label="Resolved" value={String(service.resolved)} />
            <Metric label="Reopened" value={String(service.reopened)} />
          </div>
          <ul className="mt-3 grid gap-1 text-sm">{service.byStatus.map((row) => <li key={row.status}>{row.status}: {row.n}</li>)}</ul>
          <ul className="mt-2 grid gap-1 text-sm">{service.byPriority.map((row) => <li key={row.priority}>{row.priority}: {row.n}</li>)}</ul>
          {service.open === 0 ? <p className="mt-3 text-sm text-ink/75">No open tickets are stored.</p> : null}
          <Link href="/crm/tickets" className="mt-4 inline-block text-sm text-leaf underline decoration-gold underline-offset-4">Open tickets</Link>
        </section>
      ) : null}
      {metrics ? (
        <section className="mt-8" aria-label="Invoice ledger">
          <h2 className="text-sm font-medium uppercase tracking-[0.12em] text-ink/55">Sales invoice ledger</h2>
          <p className="mt-1 text-xs text-ink/55">Source: sales_invoices and current_calculations for this organization, where exception status is stored.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Metric label="Invoice rows" value={String(metrics.invoiceCount)} />
            <Metric label="Ready" value={String(statusCount("READY"))} />
            <Metric label="Duplicate invoice" value={String(statusCount("DUPLICATE INVOICE"))} />
            <Metric label="Missing lead" value={String(statusCount("MISSING LEAD ID"))} />
            <Metric label="Incomplete costs" value={String(statusCount("INCOMPLETE DIRECT COSTS"))} />
            <Metric label="Negative gross profit" value={String(statusCount("NEGATIVE GP — REVIEW"))} />
          </div>
          {metrics.invoiceCount === 0 ? (
            <p className="mt-4 max-w-xl text-sm leading-6 text-ink/75">The sales invoice ledger is empty. These zeroes are the stored counts, not sample performance.</p>
          ) : null}
          {isOwner(session) ? (
            <p className="mt-4 text-sm text-ink/75">{metrics.publishedFormulas} published formulas are active for this organization.</p>
          ) : null}
          <Link href="/finance/invoices" className="mt-4 inline-block text-sm text-leaf underline decoration-gold underline-offset-4">
            Open the ledger
          </Link>
        </section>
      ) : (
        <section className="mt-8 rounded-lg border border-line bg-porcelain px-5 py-6">
          <h2 className="font-medium">Invoice metrics are unavailable</h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-ink/75">
            {hasGrant(session, "platform.dashboard", "read")
              ? "Platform administration does not include tenant invoices, payroll, or other private business records."
              : "This role does not include the sales invoice ledger. No substitute figures are shown."}
          </p>
        </section>
      )}
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-line bg-porcelain px-4 py-4">
      <p className="font-[family-name:var(--font-display)] text-3xl text-leaf">{value}</p>
      <p className="mt-1 text-sm text-ink/70">{label}</p>
    </div>
  );
}
