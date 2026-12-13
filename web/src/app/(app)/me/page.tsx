import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowUpRight,
  CalendarClock,
  Check,
  ClipboardList,
  Inbox,
  LockKeyhole,
  MessageSquare,
  type LucideIcon,
} from "lucide-react";
import { getSession } from "@/server/auth";
import { currentPeriod, myCommissionPreview } from "@/server/compensation/preview";
import { employeeWorkspaceHome } from "@/server/crm/employee-workspace";

type Counts = NonNullable<Awaited<ReturnType<typeof employeeWorkspaceHome>>>["counts"];
type Destination = { href: string; label: string; desc: string; grant?: string; count?: keyof Counts };

/** A link is shown only when the role can open the page behind it. */
const GROUPS: Array<{ title: string; items: Destination[] }> = [
  {
    title: "Sell",
    items: [
      { href: "/crm/customers?view=mine", label: "My Customers", desc: "Customers assigned to you", grant: "crm.customers:read", count: "customers" },
      { href: "/crm/leads?view=mine", label: "My Leads", desc: "Leads you own", grant: "crm.leads:read", count: "leads" },
      { href: "/crm/pipeline?view=mine", label: "My Deals", desc: "Pipeline cards assigned to you", grant: "crm.pipeline:read" },
      { href: "/me/closed-deals", label: "My Closed Deals", desc: "Won deals attributed to you", grant: "crm.leads:read", count: "closedDeals" },
    ],
  },
  {
    title: "Serve",
    items: [
      { href: "/crm/inbox?view=mine", label: "My Conversations", desc: "Assigned conversations", grant: "crm.conversations:read", count: "conversations" },
      { href: "/crm/tickets?view=mine", label: "My Tickets", desc: "Tickets assigned to you", grant: "crm.tickets:read", count: "tickets" },
    ],
  },
  {
    title: "Plan",
    items: [
      { href: "/crm/my-work", label: "My Work", desc: "Tasks and follow-up queue", grant: "crm.tasks:read" },
      { href: "/crm/tasks?view=mine", label: "My Tasks", desc: "Open tasks", grant: "crm.tasks:read", count: "tasks" },
      { href: "/crm/follow-ups?view=mine", label: "My Follow-ups", desc: "Scheduled contact attempts", grant: "crm.followups:read", count: "followUps" },
    ],
  },
  {
    title: "Earn",
    items: [
      { href: "/sales/targets", label: "My Targets", desc: "Published targets you can read", grant: "sales.targets:read", count: "targets" },
      { href: "/me/performance", label: "My Performance", desc: "Scorecard and workload" },
      { href: "/me/monthly-results", label: "My Monthly Results", desc: "Draft results workspace" },
      { href: "/me/commission", label: "My Commission", desc: "Draft-only preview" },
    ],
  },
  {
    title: "Account",
    items: [{ href: "/account/password", label: "My Profile", desc: "Password and account security" }],
  },
];

/** Achievement levels from the seller "My Target" sheet. */
const LADDER = [0.8, 0.9, 1, 1.1, 1.2];

function egp(value: number) {
  return `EGP ${value.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

function periodName(period: string) {
  const [year, month] = period.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, 1)));
}

function shortDate(iso: string) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
}

export default async function MyWorkspacePage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const period = currentPeriod();
  const [home, commission] = await Promise.all([employeeWorkspaceHome(session), myCommissionPreview(session, period)]);
  const allowed = (item: Destination) => !item.grant || session.grants.includes(item.grant);
  const employee = home?.employee ?? null;
  const focus = home?.focus ?? null;
  const preview = commission?.preview ?? null;

  const target = preview?.target ? Number(preview.target.value) : null;
  const sales = Number(preview?.approvedSales.total ?? 0);
  const achievement = target ? sales / target : 0;
  const nextLevel = target ? LADDER.find((level) => sales < target * level) ?? null : null;
  const ringLength = 2 * Math.PI * 52;

  const today: Array<{ label: string; value: number; href: string; icon: LucideIcon; alert?: boolean; grant: string }> = focus ? [
    { label: "Overdue follow-ups", value: focus.overdueFollowUps, href: "/crm/follow-ups?view=mine", icon: CalendarClock, alert: true, grant: "crm.followups:read" },
    { label: "Follow-ups due today", value: focus.dueTodayFollowUps, href: "/crm/follow-ups?view=mine", icon: Inbox, grant: "crm.followups:read" },
    { label: "Overdue tasks", value: focus.overdueTasks, href: "/crm/tasks?view=mine", icon: ClipboardList, alert: true, grant: "crm.tasks:read" },
    { label: "Assigned conversations", value: home!.counts.conversations, href: "/crm/inbox?view=mine", icon: MessageSquare, grant: "crm.conversations:read" },
  ].filter((tile) => session.grants.includes(tile.grant)) : [];

  const book: Array<{ label: string; value: number }> = employee ? [
    { label: "Customers", value: home!.counts.customers },
    { label: "Open leads", value: focus?.openLeads ?? 0 },
    { label: "Won deals", value: home!.counts.closedDeals },
    { label: "Open tickets", value: home!.counts.tickets },
  ] : [];

  return (
    <main className="me-home">
      <section className="me-hero" aria-labelledby="me-title">
        <div className="me-hero-intro">
          <p className="me-eyebrow">{focus?.department ? `${focus.department} · My Workspace` : "My Workspace"}</p>
          <h1 id="me-title">{employee ? `Welcome back, ${employee.displayName.split(" ")[0]}` : "My Workspace"}</h1>
          <p className="me-hero-sub">Reporting period · {periodName(period)}</p>
          {employee ? (
            <div className="me-hero-actions">
              {session.grants.includes("crm.tasks:read") ? <Link href="/crm/my-work" className="me-btn-gold">Open my work <ArrowUpRight aria-hidden="true" /></Link> : null}
              {session.grants.includes("crm.conversations:read") ? <Link href="/crm/inbox?view=mine" className="me-btn-ghost">My inbox</Link> : null}
            </div>
          ) : (
            <p className="me-hero-empty">Your account has no employee record yet. Ask the owner to link one to see your target and queues.</p>
          )}
        </div>

        {employee ? (
          <div className="me-target" aria-label="Monthly sales target">
            <div className="me-target-head">
              <p>{periodName(period).split(" ")[0]} sales target</p>
              <strong>{target ? egp(target) : "Not published"}</strong>
            </div>
            {target ? (
              <>
                <div className="me-target-body">
                  <svg viewBox="0 0 120 120" className="me-ring" role="img" aria-label={`${(achievement * 100).toFixed(1)}% of target achieved`}>
                    <circle cx="60" cy="60" r="52" className="me-ring-track" />
                    <circle cx="60" cy="60" r="52" className="me-ring-fill" transform="rotate(-90 60 60)" strokeDasharray={`${Math.min(1, achievement) * ringLength} ${ringLength}`} />
                    <text x="60" y="58" className="me-ring-value">{(achievement * 100).toFixed(0)}%</text>
                    <text x="60" y="76" className="me-ring-label">achieved</text>
                  </svg>
                  <dl className="me-target-facts">
                    <div><dt>Finance-approved sales</dt><dd>{egp(sales)}</dd></div>
                    <div><dt>Approved invoices</dt><dd>{preview!.approvedSales.invoices}</dd></div>
                    <div>
                      <dt>{nextLevel ? `To reach ${Math.round(nextLevel * 100)}%` : "Top level"}</dt>
                      <dd>{nextLevel ? egp(target * nextLevel - sales) : "Reached 120%"}</dd>
                    </div>
                  </dl>
                </div>
                <ol className="me-ladder" aria-label="Achievement levels">
                  {LADDER.map((level) => (
                    <li key={level} data-reached={sales >= target * level} data-target={level === 1}>
                      <span>{Math.round(level * 100)}%</span>
                      <small>{egp(target * level)}</small>
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              <p className="me-target-empty">No approved individual target for {periodName(period)} yet. Your manager publishes it from Manager Controls.</p>
            )}
          </div>
        ) : null}
      </section>

      {today.length ? (
        <section aria-labelledby="me-today">
          <h2 id="me-today" className="me-section-title">Today <span>What needs you first</span></h2>
          <ul className="me-today">
            {today.map(({ label, value, href, icon: Icon, alert }) => (
              <li key={label}>
                <Link href={href} className="me-today-tile" data-alert={Boolean(alert && value > 0)}>
                  <Icon aria-hidden="true" />
                  <strong>{value.toLocaleString("en-US")}</strong>
                  <span>{label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {employee ? (
        <div className="me-board">
          {session.grants.includes("crm.followups:read") ? (
            <section className="me-panel" aria-labelledby="me-queue">
              <div className="me-panel-head">
                <h2 id="me-queue">Follow-up queue</h2>
                <Link href="/crm/follow-ups?view=mine" className="me-inline-link">View all <ArrowUpRight aria-hidden="true" /></Link>
              </div>
              {home!.queue.length ? (
                <ul className="me-queue">
                  {home!.queue.map((item) => (
                    <li key={item.id} data-overdue={item.overdue}>
                      <time dateTime={item.scheduledOn}>{shortDate(item.scheduledOn)}</time>
                      <div>
                        <strong>{item.customerName ?? "Unlinked contact"}</strong>
                        <small>{[item.leadNumber, item.method].filter(Boolean).join(" · ") || "Follow-up"}</small>
                      </div>
                      {item.overdue ? <span className="me-badge">Overdue</span> : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="me-clear"><Check aria-hidden="true" /> No open follow-ups. You are all caught up.</p>
              )}
            </section>
          ) : null}

          <section className="me-panel" aria-labelledby="me-book">
            <h2 id="me-book">My book</h2>
            <dl className="me-book">
              {book.map(({ label, value }) => (
                <div key={label}><dt>{label}</dt><dd>{value.toLocaleString("en-US")}</dd></div>
              ))}
            </dl>
          </section>
        </div>
      ) : null}

      <section aria-labelledby="me-all">
        <h2 id="me-all" className="me-section-title">Everything in your workspace</h2>
        <div className="me-groups">
          {GROUPS.map((group) => {
            const items = group.items.filter(allowed);
            if (!items.length) return null;
            return (
              <nav key={group.title} className="me-group" aria-label={group.title}>
                <h3>{group.title}</h3>
                <ul>
                  {items.map((item) => (
                    <li key={item.href}>
                      <Link href={item.href}>
                        <span><b>{item.label}</b><small>{item.desc}</small></span>
                        {employee && item.count ? <em>{home!.counts[item.count].toLocaleString("en-US")}</em> : <ArrowUpRight aria-hidden="true" />}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            );
          })}
        </div>
      </section>

      <p className="me-privacy"><LockKeyhole aria-hidden="true" /> Only you and authorized supervisors can see this workspace. Access is checked on the server for every view.</p>
    </main>
  );
}
