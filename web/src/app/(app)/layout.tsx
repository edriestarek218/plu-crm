import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { LiveRefresh } from "@/components/live-refresh";
import { Shell, type ShellLink } from "@/components/shell";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { brandSettings } from "@/server/db/schema";
import { currentDb, withTenant } from "@/server/tenant";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.mustChangePassword) redirect("/account/password");
  const jar = await cookies();
  const collapsed = jar.get("plu_sidebar")?.value === "collapsed";
  const brand = session.organizationId
    ? await withTenant(session, async () => {
        const [row] = await currentDb()
          .select()
          .from(brandSettings)
          .where(eq(brandSettings.organizationId, session.organizationId!))
          .limit(1);
        return row ?? null;
      })
    : null;
  const links: ShellLink[] = [{ href: "/", label: "Dashboard", workspace: "Overview" }];
  if (hasGrant(session, "crm.customers", "read")) {
    links.push({ href: "/crm/customers", label: "Customers", workspace: "CRM" });
  }
  if (hasGrant(session, "crm.contacts", "read")) {
    links.push({ href: "/crm/contacts", label: "Contacts", workspace: "CRM" });
  }
  if (hasGrant(session, "crm.leads", "read")) {
    links.push({ href: "/crm/leads", label: "Leads", workspace: "CRM" });
  }
  if (hasGrant(session, "crm.pipeline", "read")) {
    links.push({ href: "/crm/pipeline", label: "Pipeline", workspace: "CRM" });
  }
  if (hasGrant(session, "crm.tasks", "read")) {
    links.push({ href: "/crm/tasks", label: "Tasks", workspace: "CRM" });
  }
  if (hasGrant(session, "crm.followups", "read")) {
    links.push({ href: "/crm/follow-ups", label: "Follow-ups", workspace: "CRM" });
  }
  if (hasGrant(session, "crm.conversations", "read")) {
    links.push({ href: "/crm/inbox", label: "Inbox", workspace: "Customer service" });
  }
  if (hasGrant(session, "crm.tickets", "read")) {
    links.push({ href: "/crm/tickets", label: "Tickets", workspace: "Customer service" });
  }
  if (hasGrant(session, "crm.channels", "read")) {
    links.push({ href: "/crm/channels", label: "Channels", workspace: "Customer service" });
  }
  if (hasGrant(session, "crm.notifications", "read")) {
    links.push({ href: "/crm/notifications", label: "Notifications", workspace: "Customer service" });
  }
  if (hasGrant(session, "dashboard", "read")) {
    links.push({ href: "/analytics", label: "Analytics", workspace: "Overview" });
  }
  if (hasGrant(session, "organization.users", "read") || hasGrant(session, "formula", "publish") || hasGrant(session, "import", "commit") || hasGrant(session, "finance.reconciliation", "write")) {
    links.push({ href: "/admin/operations", label: "Operations", workspace: "Administration" });
  }
  if (hasGrant(session, "organization.users", "read")) {
    links.push({ href: "/admin/access", label: "Access", workspace: "Administration" });
  }
  if (hasGrant(session, "organization.settings", "read")) {
    links.push({ href: "/settings/organization", label: "Organization", workspace: "Configuration" });
  }
  if (hasGrant(session, "sales.operations", "read") || hasGrant(session, "sales.orders", "read")) {
    links.push({ href: "/sales", label: "Sales operations", workspace: "Sales" });
  }
  if (hasGrant(session, "sales.orders", "read")) {
    links.push({ href: "/sales/orders", label: "Order references", workspace: "Sales" });
  }
  if (hasGrant(session, "sales.evidence", "read")) {
    links.push({ href: "/sales/evidence", label: "Evidence", workspace: "Sales" });
    links.push({ href: "/sales/handover", label: "Handover", workspace: "Sales" });
  }
  if (hasGrant(session, "sales.targets", "read")) {
    links.push({ href: "/sales/targets", label: "Targets", workspace: "Sales" });
  }
  if (hasGrant(session, "finance.invoices", "read")) {
    links.push({ href: "/finance", label: "Finance", workspace: "Finance" });
    links.push({ href: "/finance/invoices", label: "Sales invoices", workspace: "Finance" });
    links.push({ href: "/finance/exceptions", label: "Exceptions", workspace: "Finance" });
    links.push({ href: "/finance/missing-invoices", label: "Missing invoices", workspace: "Finance" });
    links.push({ href: "/finance/reconciliation", label: "Reconciliation", workspace: "Finance" });
    links.push({ href: "/finance/signoff", label: "Signoff", workspace: "Finance" });
    links.push({ href: "/finance/chocolate", label: "Chocolate", workspace: "Finance" });
    links.push({ href: "/finance/reports", label: "Financial reports", workspace: "Finance" });
  }
  if (hasGrant(session, "import", "commit") || hasGrant(session, "finance.invoices", "export")) {
    links.push({ href: "/exchange", label: "Data exchange", workspace: "Finance" });
  }
  if (hasGrant(session, "studio", "read")) {
    links.push({ href: "/studio/columns", label: "Columns", workspace: "Configuration" });
    links.push({ href: "/studio/equations", label: "Equations", workspace: "Configuration" });
    links.push({ href: "/studio/coverage", label: "Coverage", workspace: "Configuration" });
  }

  return (
    <Shell
      productName={brand?.productName ?? "PLU"}
      attribution={brand?.attribution ?? "Powered by Scortech"}
      legallyCleared={brand?.nameLegallyCleared ?? false}
      organizationName={session.organizationName}
      synthetic={session.synthetic}
      userName={session.name}
      roleLabel={session.roles.join(", ") || "Signed in"}
      collapsed={collapsed}
      links={links}
    >
      <LiveRefresh />
      {children}
    </Shell>
  );
}
