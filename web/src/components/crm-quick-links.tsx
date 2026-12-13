import Link from "next/link";
import { hasGrant, type Session } from "@/server/access";

const CRM_LINKS = [
  { href: "/crm/inbox", label: "Unified Inbox", resource: "crm.conversations" },
  { href: "/crm/tasks", label: "Tasks", resource: "crm.tasks" },
  { href: "/crm/tickets", label: "Tickets", resource: "crm.tickets" },
  { href: "/crm/leads", label: "Leads", resource: "crm.leads" },
  { href: "/crm/customers", label: "Customers", resource: "crm.customers" },
];

export function CrmQuickLinks({ session, showDashboard = false }: { session: Session; showDashboard?: boolean }) {
  if (!session.organizationId) return null;
  const links = CRM_LINKS.filter(({ resource }) => hasGrant(session, resource, "read"));
  if (!links.length) return null;

  return (
    <section className="dash-section" aria-labelledby="crm-quick-links">
      <header>
        <h2 id="crm-quick-links">CRM quick actions</h2>
        <p>Jump to the workspace you need.</p>
      </header>
      <nav className="mt-4 flex flex-wrap items-center gap-2" aria-label="CRM quick actions">
        {links.map(({ href, label }) => (
          <Link key={href} href={href} className="btn" data-variant={href === "/crm/inbox" ? undefined : "quiet"}>{label}</Link>
        ))}
        {showDashboard ? <Link className="ms-2 text-sm text-leaf underline" href="/">View CRM dashboard</Link> : null}
      </nav>
    </section>
  );
}
