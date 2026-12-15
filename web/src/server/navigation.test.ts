import { describe, expect, it } from "vitest";
import { hasGrant, TECHNICAL_ROLE, type Session } from "./access";
import { breadcrumbs, focusNavigation, visibleNavigation, workspaceChoices } from "./navigation";
import { PLATFORM_GRANTS, TENANT_GRANTS } from "./permissions";

function session(roles: string[], grants: Array<[string, string]>): Session {
  return {
    userId: "00000000-0000-0000-0000-000000000001",
    email: "nav@test.plu",
    name: "Nav",
    roles,
    organizationId: "00000000-0000-0000-0000-000000000002",
    organizationName: "PLU",
    synthetic: true,
    grants: grants.map(([resource, action]) => `${resource}:${action}`),
  };
}

/** The imperative link list before Milestone 1, with the current Inbox label. */
function legacyLinks(s: Session) {
  const links: { href: string; label: string; workspace: string }[] = [{ href: "/", label: "Dashboard", workspace: "Dashboard" }];
  links.push({ href: "/me", label: "My Workspace", workspace: "My Work" });
  if (hasGrant(s, "crm.tasks", "read") || hasGrant(s, "crm.followups", "read")) links.push({ href: "/crm/my-work", label: "My Work", workspace: "My Work" });
  if (hasGrant(s, "daily_updates", "write") || hasGrant(s, "daily_updates", "review")) links.push({ href: "/daily-update", label: "Daily update", workspace: "My Work" });
  if (hasGrant(s, "files", "read")) links.push({ href: "/files", label: "Files", workspace: "My Work" });
  if (hasGrant(s, "organization.security", "read")) {
    links.push({ href: "/admin/security/access-history", label: "Access history", workspace: "Settings" });
    links.push({ href: "/admin/security/sessions", label: "Sessions", workspace: "Settings" });
  }
  if (hasGrant(s, "integration.tokens", "admin")) links.push({ href: "/admin/integrations", label: "Integrations", workspace: "Settings" });
  if (hasGrant(s, "organization.backups", "read")) links.push({ href: "/admin/backups", label: "Backups", workspace: "Settings" });
  if (hasGrant(s, "crm.customers", "read")) links.push({ href: "/crm/customers", label: "Customers", workspace: "Customers" });
  if (hasGrant(s, "crm.contacts", "read")) links.push({ href: "/crm/contacts", label: "Contacts", workspace: "Customers" });
  if (hasGrant(s, "crm.leads", "read")) links.push({ href: "/crm/leads", label: "Leads", workspace: "Sales" });
  if (hasGrant(s, "crm.pipeline", "read")) links.push({ href: "/crm/pipeline", label: "Pipeline", workspace: "Sales" });
  if (hasGrant(s, "crm.tasks", "read")) links.push({ href: "/crm/tasks", label: "Tasks", workspace: "Sales" });
  if (hasGrant(s, "crm.tasks", "read") || hasGrant(s, "crm.leads", "read")) links.push({ href: "/crm/calendar", label: "Calendar", workspace: "Sales" });
  if (hasGrant(s, "crm.followups", "read")) links.push({ href: "/crm/follow-ups", label: "Follow-ups", workspace: "Sales" });
  if (hasGrant(s, "crm.conversations", "read")) links.push({ href: "/crm/inbox", label: "Unified Inbox", workspace: "Service" });
  if (hasGrant(s, "crm.tickets", "read")) links.push({ href: "/crm/tickets", label: "Tickets", workspace: "Service" });
  if (hasGrant(s, "crm.channels", "read")) links.push({ href: "/crm/channels", label: "Channels", workspace: "Settings" });
  if (hasGrant(s, "crm.notifications", "read")) links.push({ href: "/crm/notifications", label: "Notifications", workspace: "Service" });
  if (hasGrant(s, "dashboard", "read")) links.push({ href: "/analytics", label: "Analytics", workspace: "Reports" });
  if (hasGrant(s, "organization.users", "read") || hasGrant(s, "formula", "publish") || hasGrant(s, "import", "commit") || hasGrant(s, "finance.reconciliation", "write")) {
    links.push({ href: "/admin/operations", label: "Background jobs", workspace: "Settings" });
  }
  if (hasGrant(s, "organization.users", "read")) links.push({ href: "/admin/access", label: "Access", workspace: "Employees" });
  if (hasGrant(s, "crm.conversations", "tenant") || hasGrant(s, "organization.users", "read")) links.push({ href: "/admin/supervision", label: "Supervision", workspace: "Employees" });
  if (hasGrant(s, "requests", "read")) links.push({ href: "/requests", label: "Requests", workspace: "Employees" });
  if (hasGrant(s, "crm.automation", "admin")) links.push({ href: "/admin/automation", label: "Routing and automation", workspace: "Employees" });
  if (hasGrant(s, "organization.settings", "read")) links.push({ href: "/settings/organization", label: "Organization", workspace: "Settings" });
  if (hasGrant(s, "sales.operations", "read") || hasGrant(s, "sales.orders", "read")) links.push({ href: "/sales", label: "Sales operations", workspace: "Sales" });
  if (hasGrant(s, "sales.orders", "read")) links.push({ href: "/sales/orders", label: "Order references", workspace: "Sales" });
  if (hasGrant(s, "sales.evidence", "read")) {
    links.push({ href: "/sales/evidence", label: "Evidence", workspace: "Sales" });
    links.push({ href: "/sales/handover", label: "Handover", workspace: "Sales" });
  }
  if (hasGrant(s, "sales.targets", "read")) links.push({ href: "/sales/targets", label: "Targets", workspace: "Sales" });
  if (hasGrant(s, "sales.targets", "write") || hasGrant(s, "commission.disputes", "review")) links.push({ href: "/sales/commission", label: "Team commission (draft)", workspace: "Sales" });
  if (hasGrant(s, "operations.workspace", "read")) {
    links.push({ href: "/operations", label: "Operations", workspace: "Operations" });
    if (hasGrant(s, "operations.incidents", "read")) links.push({ href: "/operations/incidents", label: "Incident log", workspace: "Operations" });
    if (hasGrant(s, "operations.date_changes", "read")) links.push({ href: "/operations/date-changes", label: "Date changes", workspace: "Operations" });
    links.push({ href: "/operations/quality", label: "Quality and approval", workspace: "Operations" });
    links.push({ href: "/operations/materials", label: "Materials and waste", workspace: "Operations" });
    links.push({ href: "/operations/training", label: "Training", workspace: "Operations" });
  }
  if (hasGrant(s, "marketing.campaigns", "read")) links.push({ href: "/marketing", label: "Campaigns", workspace: "Marketing" });
  if (hasGrant(s, "marketing.templates", "read")) links.push({ href: "/marketing/outreach", label: "Outreach", workspace: "Marketing" });
  if (hasGrant(s, "partners.cases", "read")) links.push({ href: "/partners", label: "Partner cases", workspace: "Partners" });
  if (hasGrant(s, "performance.scorecards", "read") && (hasGrant(s, "performance.scorecards", "department") || hasGrant(s, "performance.scorecards", "tenant"))) {
    links.push({ href: "/performance", label: "Scorecards", workspace: "Employees" });
  }
  if (hasGrant(s, "performance.kpis", "read")) links.push({ href: "/performance/kpis", label: "KPI policies", workspace: "Employees" });
  if (hasGrant(s, "performance.kpis", "read")) links.push({ href: "/performance/equations", label: "Equation library", workspace: "Employees" });
  if (hasGrant(s, "finance.invoices", "read")) links.push({ href: "/finance", label: "Finance", workspace: "Finance" });
  if (hasGrant(s, "owner.month_end", "read")) {
    links.push({ href: "/owner", label: "Overview", workspace: "Owner" });
    links.push({ href: "/owner/month-end", label: "Month-end", workspace: "Owner" });
  }
  if (hasGrant(s, "owner.payroll", "read")) links.push({ href: "/owner/payroll", label: "Payroll", workspace: "Owner" });
  if (hasGrant(s, "import", "commit") || hasGrant(s, "finance.invoices", "export")) links.push({ href: "/exchange", label: "Import / export", workspace: "Finance" });
  if (hasGrant(s, "studio", "read")) {
    links.push({ href: "/studio/columns", label: "Columns", workspace: "Studio" });
    links.push({ href: "/studio/equations", label: "Equations", workspace: "Studio" });
  }
  return links;
}

const normalize = (links: { href: string; label: string; workspace?: string; group?: string }[]) =>
  links.map((link) => `${link.workspace ?? link.group}|${link.label}|${link.href}`).sort();

const SESSIONS: Array<[string, Session]> = [
  ...Object.entries(TENANT_GRANTS).map(([role, grants]) => [role, session([role], grants)] as [string, Session]),
  ["platform_administrator", session(["platform_administrator"], PLATFORM_GRANTS)],
  ["scortech_technical", session([TECHNICAL_ROLE], [["studio", "read"], ["studio", "write"], ["formula", "publish"], ["finance.calculations", "configure"]])],
  ["no grants", session([], [])],
];

describe("declarative navigation", () => {
  it.each(SESSIONS)("shows exactly the legacy entries for %s", (_role, s) => {
    expect(normalize(visibleNavigation(s))).toEqual(normalize(legacyLinks(s)));
  });

  it("keeps the technical studio entries away from tenant owners", () => {
    const owner = session(["owner"], [...TENANT_GRANTS.owner, ["studio", "read"]]);
    expect(visibleNavigation(owner).some((item) => item.group === "Studio")).toBe(false);
  });

  it("only exposes Unified Inbox to sessions that can read conversations", () => {
    const inbox = (s: Session) => visibleNavigation(s).find((item) => item.href === "/crm/inbox");
    expect(inbox(session(["customer_support"], TENANT_GRANTS.customer_support))?.label).toBe("Unified Inbox");
    expect(inbox(session(["finance"], TENANT_GRANTS.finance))).toBeUndefined();
  });

  it("builds group, page and record breadcrumbs", () => {
    const items = visibleNavigation(session(["owner"], TENANT_GRANTS.owner));
    expect(breadcrumbs(items, "/crm/leads")).toEqual([{ label: "Sales" }, { label: "Leads", href: "/crm/leads" }]);
    expect(breadcrumbs(items, "/crm/customers/abc")).toEqual([{ label: "Customers", href: "/crm/customers" }, { label: "Record" }]);
    expect(breadcrumbs(items, "/owner/month-end")).toEqual([{ label: "Owner" }, { label: "Month-end", href: "/owner/month-end" }]);
    expect(breadcrumbs(items, "/")).toEqual([{ label: "Dashboard", href: "/" }]);
  });

  it("narrows but never widens navigation when a multi-role user focuses a workspace", () => {
    const grants = [...TENANT_GRANTS.finance, ...TENANT_GRANTS.customer_support];
    const multi = session(["finance", "customer_support"], grants);
    const all = visibleNavigation(multi);
    expect(workspaceChoices(multi.roles)).toEqual(["finance", "customer_support"]);
    const finance = focusNavigation(all, multi.roles, "finance");
    expect(finance.length).toBeLessThan(all.length);
    expect(finance.every((item) => all.includes(item))).toBe(true);
    expect(finance.some((item) => item.group === "Service")).toBe(false);
    expect(focusNavigation(all, multi.roles, "owner")).toEqual(all);
    const single = session(["sales"], TENANT_GRANTS.sales);
    expect(focusNavigation(visibleNavigation(single), single.roles, "finance")).toEqual(visibleNavigation(single));
  });
});
