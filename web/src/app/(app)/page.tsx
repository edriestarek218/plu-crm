import { ActivityOverview } from "@/components/activity-overview";
import { InvoiceSnapshot } from "@/components/invoice-snapshot";
import { crmActivity, type ActivityFilters } from "@/server/analytics/crm-activity";
import { canSuperviseTeam, teamVisibility } from "@/server/analytics/team-activity";
import { ArrowUpRight, Check, CircleAlert, ClipboardList, Inbox, Target, Ticket, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { customerMetrics } from "@/server/crm/customers";
import { openLeadCount } from "@/server/crm/leads";
import { inboxMetrics } from "@/server/crm/inbox";
import { ticketMetrics } from "@/server/crm/tickets";
import { taskCounts } from "@/server/crm/work";
import { invoiceMetrics } from "@/server/invoices";

type OverviewTile = { label: string; value: number; href: string; icon: LucideIcon };
type AttentionItem = { label: string; count: number; href: string };

export default async function DashboardPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const filter = (key: keyof ActivityFilters) => typeof query[key] === "string" ? query[key] : undefined;
  const filters = { range: filter("range"), from: filter("from"), to: filter("to"), department: filter("department"), employee: filter("employee") };
  const [ledger, people, openLeads, work, inbox, tickets, activity] = await Promise.all([
    invoiceMetrics(session), customerMetrics(session), openLeadCount(session), taskCounts(session),
    inboxMetrics(session), ticketMetrics(session), crmActivity(session, filters),
  ]);
  const tiles: OverviewTile[] = [];
  if (inbox) tiles.push({ label: "Open conversations", value: inbox.open, href: "/crm/inbox?view=new_open", icon: Inbox });
  if (work) tiles.push({ label: "Open tasks", value: work.open, href: "/crm/tasks?view=open", icon: ClipboardList });
  if (tickets) tiles.push({ label: "Open tickets", value: tickets.open, href: "/crm/tickets?view=open&status=&priority=&q=", icon: Ticket });
  if (openLeads !== null) tiles.push({ label: "Active leads", value: openLeads, href: "/crm/leads?status=open&q=", icon: Target });
  if (people) tiles.push({ label: "Customers", value: people.customers, href: "/crm/customers", icon: Users });

  const attention: AttentionItem[] = [];
  const flag = (label: string, count: number | undefined, href: string) => {
    if (count) attention.push({ label, count, href });
  };
  flag("Overdue tasks", work?.overdue, "/crm/tasks?view=overdue");
  flag("Overdue tickets", tickets?.overdue, "/crm/tickets?view=overdue&status=&priority=&q=");
  flag("Reopened tickets", tickets?.reopened, "/crm/tickets?status=reopened&view=all&priority=&q=");
  flag("Unassigned conversations", inbox?.unassigned, "/crm/inbox?view=unassigned");
  flag("Unread conversations", inbox?.unread, "/crm/inbox?view=unread");

  const showQueue = Boolean(work || tickets || inbox);
  const showTeam = canSuperviseTeam(session) && Object.values(teamVisibility(session)).some(Boolean);
  const showReports = hasGrant(session, "finance.analytics", "read");
  const showRail = showQueue || Boolean(ledger) || showTeam || showReports;

  return (
    <main className="crm-home">
      <header className="crm-home-hero">
        <p>Workspace overview</p>
        <h1>Good day, {session.name}</h1>
      </header>

      {tiles.length ? (
        <section className="crm-home-totals" aria-labelledby="crm-home-current">
          <h2 id="crm-home-current">At a glance <span>Current totals</span></h2>
          <ul className="crm-home-tiles">
            {tiles.map(({ label, value, href, icon: Icon }) => (
              <li key={href}>
                <Link href={href} className="crm-home-tile">
                  <span className="crm-home-tile-icons"><Icon aria-hidden="true" /><ArrowUpRight aria-hidden="true" /></span>
                  <strong>{value.toLocaleString("en-US")}</strong>
                  <span>{label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="crm-home-board" data-split={Boolean(activity && showRail)}>
        {showRail ? (
          <div className="crm-home-rail">
            {showQueue ? (
              <section className="crm-home-panel" aria-labelledby="crm-home-attention">
                <h2 id="crm-home-attention">Needs attention</h2>
                {attention.length ? (
                  <ul className="crm-home-rows">
                    {attention.map(({ label, count, href }) => (
                      <li key={href}><Link href={href}><CircleAlert aria-hidden="true" /><span>{label}</span><strong>{count.toLocaleString("en-US")}</strong></Link></li>
                    ))}
                  </ul>
                ) : <p className="crm-home-clear"><Check aria-hidden="true" /> No CRM items need attention.</p>}
              </section>
            ) : null}
            {ledger ? (
              <InvoiceSnapshot ledger={ledger} showReports={showReports} showExceptions={hasGrant(session, "finance.exceptions", "read")} />
            ) : showReports ? (
              <Link className="crm-home-destination" href="/finance/reports">Finance reports <ArrowUpRight aria-hidden="true" /></Link>
            ) : null}
            {showTeam ? (
              <Link className="crm-home-destination" href="/admin/supervision">Open supervision <ArrowUpRight aria-hidden="true" /></Link>
            ) : null}
          </div>
        ) : null}
        {activity ? <ActivityOverview report={activity} filters={filters} /> : null}
      </div>
      {!tiles.length && !showRail && !activity ? <p className="crm-home-panel">No workspace metrics are available for this role.</p> : null}
    </main>
  );
}
