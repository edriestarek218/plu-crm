import type { NavEntry } from "@/lib/nav-path";
import { hasGrant, type Session } from "./access";

/** A grant expression: "resource:action", or any/all of nested rules. */
export type NavRule = string | { any: NavRule[] } | { all: NavRule[] };

export type NavItem = {
  href: string;
  label: string;
  rule?: NavRule;
  /** Reachable and searchable, but surfaced elsewhere in the shell (for example the bell). */
  railHidden?: boolean;
};

export type NavGroup = { key: string; label: string; items: NavItem[] };

export type VisibleNavItem = NavEntry;

const any = (...rules: NavRule[]): NavRule => ({ any: rules });
const all = (...rules: NavRule[]): NavRule => ({ all: rules });

/**
 * Every navigation entry and the grant that reveals it. Changing a rule here changes
 * what the shell shows; page-level authorization is enforced separately by each route.
 */
export const NAV_GROUPS: NavGroup[] = [
  { key: "Dashboard", label: "Dashboard", items: [{ href: "/", label: "Dashboard" }] },
  {
    key: "My Work",
    label: "My Work",
    items: [
      { href: "/me", label: "My Workspace" },
      { href: "/crm/my-work", label: "My Work", rule: any("crm.tasks:read", "crm.followups:read") },
      { href: "/daily-update", label: "Daily update", rule: any("daily_updates:write", "daily_updates:review") },
      { href: "/files", label: "Files", rule: "files:read" },
    ],
  },
  {
    key: "Customers",
    label: "Customers",
    items: [
      { href: "/crm/customers", label: "Customers", rule: "crm.customers:read" },
      { href: "/crm/contacts", label: "Contacts", rule: "crm.contacts:read" },
    ],
  },
  {
    key: "Sales",
    label: "Sales",
    items: [
      { href: "/crm/leads", label: "Leads", rule: "crm.leads:read" },
      { href: "/crm/pipeline", label: "Pipeline", rule: "crm.pipeline:read" },
      { href: "/crm/tasks", label: "Tasks", rule: "crm.tasks:read" },
      { href: "/crm/calendar", label: "Calendar", rule: any("crm.tasks:read", "crm.leads:read") },
      { href: "/crm/follow-ups", label: "Follow-ups", rule: "crm.followups:read" },
      { href: "/sales", label: "Sales operations", rule: any("sales.operations:read", "sales.orders:read") },
      { href: "/sales/orders", label: "Order references", rule: "sales.orders:read" },
      { href: "/sales/evidence", label: "Evidence", rule: "sales.evidence:read" },
      { href: "/sales/handover", label: "Handover", rule: "sales.evidence:read" },
      { href: "/sales/targets", label: "Targets", rule: "sales.targets:read" },
      { href: "/sales/commission", label: "Team commission (draft)", rule: any("sales.targets:write", "commission.disputes:review") },
    ],
  },
  {
    key: "Service",
    label: "Service",
    items: [
      { href: "/crm/inbox", label: "Unified Inbox", rule: "crm.conversations:read" },
      { href: "/crm/tickets", label: "Tickets", rule: "crm.tickets:read" },
      { href: "/crm/notifications", label: "Notifications", rule: "crm.notifications:read", railHidden: true },
    ],
  },
  {
    key: "Marketing",
    label: "Marketing",
    items: [
      { href: "/marketing", label: "Campaigns", rule: "marketing.campaigns:read" },
      { href: "/marketing/outreach", label: "Outreach", rule: "marketing.templates:read" },
    ],
  },
  { key: "Partners", label: "Partners", items: [{ href: "/partners", label: "Partner cases", rule: "partners.cases:read" }] },
  {
    key: "Operations",
    label: "Operations",
    items: [
      { href: "/operations", label: "Operations", rule: "operations.workspace:read" },
      { href: "/operations/incidents", label: "Incident log", rule: all("operations.workspace:read", "operations.incidents:read") },
      { href: "/operations/date-changes", label: "Date changes", rule: all("operations.workspace:read", "operations.date_changes:read") },
      { href: "/operations/quality", label: "Quality and approval", rule: "operations.workspace:read" },
      { href: "/operations/materials", label: "Materials and waste", rule: "operations.workspace:read" },
      { href: "/operations/training", label: "Training", rule: "operations.workspace:read" },
    ],
  },
  {
    key: "Finance",
    label: "Finance",
    items: [
      { href: "/finance", label: "Finance", rule: "finance.invoices:read" },
      { href: "/exchange", label: "Import / export", rule: any("import:commit", "finance.invoices:export") },
    ],
  },
  {
    key: "Owner",
    label: "Owner",
    items: [
      { href: "/owner", label: "Overview", rule: "owner.month_end:read" },
      { href: "/owner/month-end", label: "Month-end", rule: "owner.month_end:read" },
      { href: "/owner/payroll", label: "Payroll", rule: "owner.payroll:read" },
    ],
  },
  {
    key: "Employees",
    label: "Employees",
    items: [
      { href: "/performance", label: "Scorecards", rule: all("performance.scorecards:read", any("performance.scorecards:department", "performance.scorecards:tenant")) },
      { href: "/performance/kpis", label: "KPI policies", rule: "performance.kpis:read" },
      { href: "/performance/equations", label: "Equation library", rule: "performance.kpis:read" },
      { href: "/admin/access", label: "Access", rule: "organization.users:read" },
      { href: "/admin/supervision", label: "Supervision", rule: any("crm.conversations:tenant", "organization.users:read") },
      { href: "/requests", label: "Requests", rule: "requests:read" },
      { href: "/admin/automation", label: "Routing and automation", rule: "crm.automation:admin" },
    ],
  },
  { key: "Reports", label: "Reports", items: [{ href: "/analytics", label: "Analytics", rule: "dashboard:read" }] },
  {
    key: "Studio",
    label: "Studio",
    items: [
      { href: "/studio/columns", label: "Columns", rule: "studio:read" },
      { href: "/studio/equations", label: "Equations", rule: "studio:read" },
    ],
  },
  {
    key: "Settings",
    label: "Settings",
    items: [
      { href: "/settings/organization", label: "Organization", rule: "organization.settings:read" },
      { href: "/crm/channels", label: "Channels", rule: "crm.channels:read" },
      { href: "/admin/security/access-history", label: "Access history", rule: "organization.security:read" },
      { href: "/admin/security/sessions", label: "Sessions", rule: "organization.security:read" },
      { href: "/admin/integrations", label: "Integrations", rule: "integration.tokens:admin" },
      { href: "/admin/backups", label: "Backups", rule: "organization.backups:read" },
      {
        href: "/admin/operations",
        label: "Background jobs",
        rule: any("organization.users:read", "formula:publish", "import:commit", "finance.reconciliation:write"),
      },
    ],
  },
];

export function allows(session: Session, rule: NavRule | undefined): boolean {
  if (!rule) return true;
  if (typeof rule === "string") {
    const at = rule.lastIndexOf(":");
    return hasGrant(session, rule.slice(0, at), rule.slice(at + 1));
  }
  if ("any" in rule) return rule.any.some((inner) => allows(session, inner));
  return rule.all.every((inner) => allows(session, inner));
}

export function visibleNavigation(session: Session): VisibleNavItem[] {
  return NAV_GROUPS.flatMap((group) =>
    group.items
      .filter((item) => allows(session, item.rule))
      .map((item) => ({ href: item.href, label: item.label, group: group.key, ...(item.railHidden ? { railHidden: true } : {}) })),
  );
}

export { activeItem, breadcrumbs, type Crumb } from "@/lib/nav-path";

/**
 * Workspace focus narrows the rail to a role's usual groups. It filters entries the user can
 * already see and never adds any; route authorization is unaffected.
 */
export const ROLE_WORKSPACES: Record<string, string[]> = {
  owner: NAV_GROUPS.map((group) => group.key),
  finance: ["Dashboard", "My Work", "Finance", "Reports"],
  sales: ["Dashboard", "My Work", "Customers", "Sales", "Service"],
  sales_manager: ["Dashboard", "My Work", "Customers", "Sales", "Service", "Employees", "Reports"],
  manager: ["Dashboard", "My Work", "Customers", "Sales", "Service", "Employees", "Reports"],
  customer_support: ["Dashboard", "My Work", "Customers", "Service"],
  marketing: ["Dashboard", "My Work", "Customers", "Marketing", "Partners", "Reports"],
  operations_manager: ["Dashboard", "My Work", "Operations", "Sales", "Employees"],
  operations_member: ["Dashboard", "My Work", "Operations", "Sales"],
  employee: ["Dashboard", "My Work"],
  platform_administrator: ["Dashboard", "Employees", "Settings"],
  scortech_technical: ["Dashboard", "Studio", "Settings"],
};

export function workspaceChoices(roles: string[]) {
  return roles.filter((role) => ROLE_WORKSPACES[role]);
}

export function focusNavigation(items: VisibleNavItem[], roles: string[], workspace: string | undefined) {
  if (!workspace || !workspaceChoices(roles).includes(workspace) || workspaceChoices(roles).length < 2) return items;
  const groups = new Set(ROLE_WORKSPACES[workspace]);
  return items.filter((item) => groups.has(item.group));
}
