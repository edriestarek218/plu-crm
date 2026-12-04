import { ActivityOverview } from "@/components/activity-overview";
import { TeamTable } from "@/components/team-table";
import type { ActivityFilters } from "@/server/analytics/crm-activity";
import { describeChange } from "@/server/analytics/change";
import { financeAnalytics } from "@/server/analytics/metrics";
import { teamActivity } from "@/server/analytics/team-activity";
import Link from "next/link";
import { redirect } from "next/navigation";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { customerMetrics } from "@/server/crm/customers";
import { crmDashboard } from "@/server/crm/leads";
import { inboxMetrics } from "@/server/crm/inbox";
import { ticketMetrics } from "@/server/crm/tickets";
import { taskCounts } from "@/server/crm/work";
import { invoiceMetrics } from "@/server/invoices";

// Metric ids below match docs/PLU_DASHBOARD_METRIC_REGISTRY.md. A card without an href has no safe filtered list.
export default async function DashboardPage({searchParams}:{searchParams:Promise<ActivityFilters>}) {
  const session = await getSession();
  if (!session) redirect("/login");
  const filters = await searchParams;
  const [metrics, people, pipeline, work, inbox, service, team, finance] = await Promise.all([
    invoiceMetrics(session), customerMetrics(session), crmDashboard(session, 30), taskCounts(session), inboxMetrics(session), ticketMetrics(session),
    teamActivity(session, filters), financeAnalytics(session, filters),
  ]);
  const statusCount = (label: string) => metrics?.statuses.find((row) => row.label === label)?.count ?? 0;
  const invoiceLink = (label: string) => `/finance/invoices?status=${encodeURIComponent(label)}`;

  const attention: { id: string; label: string; count: number; href: string }[] = [];
  const flag = (id: string, label: string, count: number | undefined, href: string) => { if (count && count > 0) attention.push({ id, label, count, href }); };
  flag("attention.tasks.overdue", "Overdue tasks", work?.overdue, "/crm/tasks?view=overdue");
  flag("attention.conversations.unassigned", "Unassigned conversations", inbox?.unassigned, "/crm/inbox?view=unassigned");
  flag("attention.conversations.unread", "Conversations with unread incoming messages", inbox?.unread, "/crm/inbox?view=unread");
  flag("attention.tickets.overdue", "Overdue tickets", service?.overdue, "/crm/tickets?view=overdue");
  flag("attention.tickets.reopened", "Reopened tickets", service?.reopened, "/crm/tickets?status=reopened");
  if (metrics) {
    for (const [id, label] of [["duplicate", "DUPLICATE INVOICE"], ["missing_lead", "MISSING LEAD ID"], ["incomplete_costs", "INCOMPLETE DIRECT COSTS"], ["negative_gp", "NEGATIVE GP — REVIEW"]] as const) {
      flag(`attention.invoices.${id}`, `Invoices flagged: ${label.toLowerCase()}`, statusCount(label), invoiceLink(label));
    }
  }
  const periodQuery = new URLSearchParams(Object.entries({ range: filters.range, from: filters.from, to: filters.to }).filter((entry): entry is [string, string] => Boolean(entry[1]))).toString();

  return (
    <main className="dash mx-auto max-w-6xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Dashboard</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Good day, {session.name}</h1>

      <section className="dash-section" aria-labelledby="dash-attention">
        <header><h2 id="dash-attention">Attention items</h2><p>Current counts for the records you can see. They do not change with the period.</p></header>
        {attention.length ? (
          <ul className="attention-list">{attention.map((item) => <li key={item.id}><Link href={item.href}><strong>{item.count}</strong><span>{item.label}</span></Link></li>)}</ul>
        ) : (
          <p className="dash-empty">Nothing is overdue, unassigned, unread, reopened, or flagged in the areas you can see.</p>
        )}
      </section>

      <section className="dash-section" aria-labelledby="dash-customers">
        <header><h2 id="dash-customers">Customer activity</h2><p>Records created in the selected period, in the organization timezone. The period applies to this section, Team performance, and Authorized financial results.</p></header>
        <ActivityOverview session={session} filters={filters} />
        {people ? (
          <div className="metric-grid" aria-label="Customer totals">
            <Metric label="Customers" value={String(people.customers)} href="/crm/customers" note="Current total" />
            <Metric label="Individuals" value={String(people.individuals)} note="Current total" />
            <Metric label="Businesses" value={String(people.businesses)} note="Current total" />
            <Metric label="Contacts" value={String(people.contacts)} href="/crm/contacts" note="Current total" />
          </div>
        ) : null}
        {people?.customers === 0 ? <p className="dash-empty">No customers are stored for this organization.</p> : null}
      </section>

      {pipeline || work ? (
        <section className="dash-section" aria-labelledby="dash-sales">
          <header><h2 id="dash-sales">Sales</h2><p>Open leads, tasks, and follow-ups as they stand now.{pipeline ? ` Won and lost use the last ${pipeline.days} days, counted by last update.` : ""}</p></header>
          {pipeline ? (
            <>
              <div className="metric-grid" aria-label="Leads">
                <Metric label="Active leads" value={String(pipeline.active)} href="/crm/leads?status=open" note="Current" />
                <Metric label="Assigned to you" value={String(pipeline.assigned)} href={pipeline.employeeId ? `/crm/leads?status=open&assigned=${pipeline.employeeId}` : undefined} note="Open leads, current" />
                <Metric label="Won" value={String(pipeline.won)} href="/crm/leads?status=won" note={`Last ${pipeline.days} days. The list shows every won lead.`} />
                <Metric label="Lost" value={String(pipeline.lost)} href="/crm/leads?status=lost" note={`Last ${pipeline.days} days. The list shows every lost lead.`} />
              </div>
              <p className="dash-note"><strong>Estimated open pipeline: {pipeline.estimatedValue}.</strong> This is the sum of stored lead estimates across currencies. It is not revenue, not a forecast, and not verified by finance.</p>
              {pipeline.stages.length ? <ul className="stage-list" aria-label="Open leads by stage">{pipeline.stages.map((stage) => <li key={stage.name}><span>{stage.name}</span><b>{stage.n}</b></li>)}</ul> : null}
              {pipeline.active === 0 ? <p className="dash-empty">No open leads are stored.</p> : null}
            </>
          ) : null}
          {work ? (
            <div className="metric-grid" aria-label="Tasks and follow-ups">
              <Metric label="Open tasks" value={String(work.open)} href="/crm/tasks?view=open" note="Current" />
              <Metric label="Overdue tasks" value={String(work.overdue)} href="/crm/tasks?view=overdue" note={`Due before ${work.today}`} tone={work.overdue ? "alert" : undefined} />
              <Metric label="Upcoming follow-ups" value={String(work.upcoming)} href="/crm/follow-ups" note="Next 7 days" />
            </div>
          ) : null}
        </section>
      ) : null}

      {inbox || service ? (
        <section className="dash-section" aria-labelledby="dash-service">
          <header><h2 id="dash-service">Customer service</h2><p>Current conversation and ticket counts. Unread counts only recorded incoming messages. These are not provider delivery statistics.</p></header>
          {inbox ? (
            <div className="metric-grid" aria-label="Conversations">
              <Metric label="Open conversations" value={String(inbox.open)} href="/crm/inbox?view=new_open" note="New or open" />
              <Metric label="Unassigned" value={String(inbox.unassigned)} href="/crm/inbox?view=unassigned" note="Shared queue" tone={inbox.unassigned ? "alert" : undefined} />
              <Metric label="Assigned to you" value={String(inbox.mine)} href="/crm/inbox?view=mine" note="Any status except archived" />
              <Metric label="Unread incoming" value={String(inbox.unread)} href="/crm/inbox?view=unread" note="Conversations, not messages" />
            </div>
          ) : null}
          {service ? (
            <>
              <div className="metric-grid" aria-label="Tickets">
                <Metric label="Open tickets" value={String(service.open)} href="/crm/tickets?view=open" note="Not resolved or closed" />
                <Metric label="Assigned to you" value={String(service.mine)} href="/crm/tickets?view=mine" note="Any status" />
                <Metric label="Overdue" value={String(service.overdue)} href="/crm/tickets?view=overdue" tone={service.overdue ? "alert" : undefined} />
                <Metric label="Resolved" value={String(service.resolved)} href="/crm/tickets?view=resolved" note="Current status" />
                <Metric label="Reopened" value={String(service.reopened)} href="/crm/tickets?status=reopened" note="Current status" />
              </div>
              {service.open === 0 ? <p className="dash-empty">No open tickets are stored.</p> : null}
            </>
          ) : null}
          {inbox?.open === 0 ? <p className="dash-empty">No open conversations are stored.</p> : null}
        </section>
      ) : null}

      {team?.canSee ? (
        <section className="dash-section" aria-labelledby="dash-team">
          <header>
            <h2 id="dash-team">Team performance</h2>
            <p>Authorized view. {team.current.label} in {team.zone}. Operational event counts only: not scores, rankings, weights, or commissions. AI replies are never counted as human replies.</p>
          </header>
          {team.error ? <p role="alert">{team.error}</p> : <TeamTable rows={team.rows} aiReplies={team.aiReplies} unattributed={team.unattributedHumanReplies} periodQuery={periodQuery} />}
          <p className="dash-link"><Link href={`/admin/supervision${periodQuery ? `?${periodQuery}` : ""}`}>Open supervision</Link></p>
        </section>
      ) : null}

      <section className="dash-section" aria-labelledby="dash-finance">
        <header><h2 id="dash-finance">Authorized financial results</h2><p>Shown only to roles with finance access. Counts of calculated or recorded events. No revenue, profit total, payroll, or commission is calculated on this page.</p></header>
        {metrics || finance ? (
          <>
            {finance && !finance.error ? (
              <div className="metric-grid" aria-label="Finance events in the period">
                {finance.cards.map((card) => {
                  const change = describeChange(card.value, card.comparison);
                  return <Metric key={card.id} label={card.label} value={String(card.value)} href={card.href} note={`${finance.current.label}. % change ${change.label}${change.direction === "none" ? "" : " vs previous"}`} title={`${card.definition} ${change.detail}`} />;
                })}
              </div>
            ) : null}
            {metrics ? (
              <>
                <p className="dash-note">Invoice ledger status uses the current calculated results (EQ-FIN-STATUS-001). It is a snapshot, not a period trend, and not approved revenue.</p>
                <div className="metric-grid" aria-label="Invoice ledger">
                  <Metric label="Invoice rows" value={String(metrics.invoiceCount)} href="/finance/invoices" note="Current total" />
                  <Metric label="Ready" value={String(statusCount("READY"))} href={invoiceLink("READY")} />
                  <Metric label="Duplicate invoice" value={String(statusCount("DUPLICATE INVOICE"))} href={invoiceLink("DUPLICATE INVOICE")} />
                  <Metric label="Missing lead" value={String(statusCount("MISSING LEAD ID"))} href={invoiceLink("MISSING LEAD ID")} />
                  <Metric label="Incomplete costs" value={String(statusCount("INCOMPLETE DIRECT COSTS"))} href={invoiceLink("INCOMPLETE DIRECT COSTS")} />
                  <Metric label="Negative gross profit" value={String(statusCount("NEGATIVE GP — REVIEW"))} href={invoiceLink("NEGATIVE GP — REVIEW")} />
                </div>
                {metrics.invoiceCount === 0 ? <p className="dash-empty">No invoices have been recorded.</p> : null}
              </>
            ) : null}
            <p className="dash-link"><Link href="/finance/reports">Open financial reports</Link></p>
          </>
        ) : (
          <div className="dash-empty">
            <strong>Financial results are unavailable.</strong>
            <p>
              {hasGrant(session, "platform.dashboard", "read")
                ? "Platform administration does not include tenant invoices, payroll, or other private business records."
                : "This role does not include the sales invoice ledger. No substitute figures are shown."}
            </p>
          </div>
        )}
      </section>
    </main>
  );
}

function Metric({ label, value, href, note, tone, title }: { label: string; value: string; href?: string; note?: string; tone?: "alert"; title?: string }) {
  const body = (
    <>
      <span className="metric-value">{value}</span>
      <span className="metric-label">{label}</span>
      {note ? <small>{note}</small> : null}
    </>
  );
  return href
    ? <Link href={href} className="metric metric-link" data-tone={tone} title={title}>{body}</Link>
    : <div className="metric" data-tone={tone} title={title}>{body}</div>;
}
