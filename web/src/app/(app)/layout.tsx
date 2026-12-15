import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { LiveRefresh } from "@/components/live-refresh";
import { Shell, type ShellNotification } from "@/components/shell";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listNotifications } from "@/server/crm/inbox";
import { brandSettings } from "@/server/db/schema";
import { focusNavigation, visibleNavigation, workspaceChoices } from "@/server/navigation";
import { ROLE_LABELS } from "@/server/permissions";
import { currentDb, withTenant } from "@/server/tenant";

const RECORD_ROUTES: Record<string, (id: string) => string> = {
  conversation: (id) => `/crm/inbox?c=${id}`,
  ticket: (id) => `/crm/tickets/${id}`,
  lead: (id) => `/crm/leads/${id}`,
  customer: (id) => `/crm/customers/${id}`,
};

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.mustChangePassword) redirect("/account/password");
  const jar = await cookies();
  const collapsed = jar.get("plu_sidebar")?.value !== "expanded";
  const notificationsEnabled = hasGrant(session, "crm.notifications", "read");
  const [brand, notices] = await Promise.all([
    session.organizationId
      ? withTenant(session, async () => {
          const [row] = await currentDb()
            .select()
            .from(brandSettings)
            .where(eq(brandSettings.organizationId, session.organizationId!))
            .limit(1);
          return row ?? null;
        })
      : null,
    notificationsEnabled ? listNotifications(session).catch(() => []) : [],
  ]);
  const choices = workspaceChoices(session.roles);
  const workspace = jar.get("plu_workspace")?.value ?? null;
  const items = focusNavigation(visibleNavigation(session), session.roles, workspace ?? undefined);
  const notificationItems: ShellNotification[] = notices.slice(0, 8).map((row) => ({
    id: row.id,
    body: row.body,
    kind: row.kind,
    href: RECORD_ROUTES[row.recordType]?.(row.recordId) ?? "/crm/notifications",
    createdAt: row.createdAt.toISOString(),
    read: Boolean(row.readAt),
  }));

  return (
    <Shell
      productName={brand?.productName ?? "PLU"}
      brand={{ logoUrl: brand?.logoFile ? `/api/branding/logo?v=${brand.logoFile}` : null, primary: brand?.primaryColor ?? null, accent: brand?.accentColor ?? null }}
      rtl={jar.get("plu_dir")?.value === "rtl"}
      organizationName={session.organizationName}
      synthetic={session.synthetic}
      userName={session.name}
      roleLabel={session.roles.map((role) => ROLE_LABELS[role] ?? role).join(", ") || "Signed in"}
      collapsed={collapsed}
      items={items}
      workspaces={choices.map((role) => ({ key: role, label: ROLE_LABELS[role] ?? role }))}
      workspace={choices.length > 1 && workspace && choices.includes(workspace) ? workspace : null}
      notifications={{ enabled: notificationsEnabled, unread: notices.filter((row) => !row.readAt).length, items: notificationItems }}
    >
      <LiveRefresh />
      {children}
    </Shell>
  );
}
