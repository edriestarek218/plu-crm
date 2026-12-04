"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { logoutAction, setDirectionAction, setSidebarAction } from "@/app/actions";

export type ShellLink = { href: string; label: string; workspace: string };

export function Shell({
  productName,
  attribution,
  legallyCleared,
  organizationName,
  synthetic,
  userName,
  roleLabel,
  collapsed,
  links,
  children,
}: {
  productName: string;
  attribution: string;
  legallyCleared: boolean;
  organizationName: string | null;
  synthetic: boolean;
  userName: string;
  roleLabel: string;
  collapsed: boolean;
  links: ShellLink[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const crumbs = crumbsFor(pathname, links);
  const workspaces = links.reduce<Array<{ name: string; links: ShellLink[] }>>((groups, link) => {
    const current = groups.at(-1);
    if (!current || current.name !== link.workspace) groups.push({ name: link.workspace, links: [link] });
    else current.links.push(link);
    return groups;
  }, []);

  return (
    <div className="min-h-screen bg-paper text-ink md:grid" style={{ gridTemplateColumns: collapsed ? "4.5rem 1fr" : "16.5rem 1fr" }}>
      <aside
        data-sidebar
        data-collapsed={collapsed ? "true" : "false"}
        className={`${open ? "fixed inset-0 z-20 w-72" : "hidden"} border-e border-white/10 bg-leaf text-porcelain md:sticky md:top-0 md:block md:h-screen`}
      >
        <div className="flex h-full flex-col px-3 py-5">
          <div className="border-b border-gold/50 px-2 pb-5">
            <p className="font-[family-name:var(--font-display)] text-3xl tracking-tight">{collapsed ? productName.slice(0, 1) : productName}</p>
            {collapsed ? null : <p className="mt-1 text-xs tracking-wide text-gold">{attribution}</p>}
            {collapsed || legallyCleared ? null : (
              <p className="mt-2 text-[11px] leading-4 text-porcelain/70">Working name. Not a statement of legal clearance.</p>
            )}
          </div>
          <nav className="mt-5 grid min-h-0 flex-1 content-start gap-1 overflow-y-auto" aria-label="Workspaces">
            {workspaces.map((group) => (
              <div key={group.name} className="grid gap-1">
                {collapsed ? null : <p className="px-3 pt-3 text-[11px] uppercase tracking-[0.14em] text-gold/80">{group.name}</p>}
                {group.links.map((link) => {
                  const active = pathname === link.href || (link.href !== "/" && pathname.startsWith(link.href));
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      onClick={() => setOpen(false)}
                      className={`rounded-md px-3 py-2 text-sm ${active ? "bg-porcelain/10 text-gold" : "text-porcelain/85 hover:bg-porcelain/5"}`}
                      aria-current={active ? "page" : undefined}
                    >
                      {collapsed ? link.label.slice(0, 1) : link.label}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
          <div className="mt-auto border-t border-white/10 pt-4 text-sm">
            {collapsed ? null : (
              <>
                <p className="px-2 font-medium">{userName}</p>
                <p className="px-2 text-xs text-porcelain/70">{roleLabel}</p>
                <p className="mt-2 px-2 text-xs text-porcelain/70">{organizationName ?? "No organization"}</p>
              </>
            )}
            <form action={setSidebarAction} className="mt-3 hidden md:block">
              <input type="hidden" name="collapsed" value={collapsed ? "false" : "true"} />
              <input type="hidden" name="return" value={pathname} />
              <button className="w-full rounded-md px-3 py-2 text-start text-xs text-porcelain/80 hover:bg-porcelain/5" type="submit">
                {collapsed ? "Expand sidebar" : "Collapse sidebar"}
              </button>
            </form>
            <form action={logoutAction} className="mt-1">
              <button className="w-full rounded-md px-3 py-2 text-start text-xs text-porcelain/80 hover:bg-porcelain/5" type="submit">
                {collapsed ? "Out" : "Sign out"}
              </button>
            </form>
          </div>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="flex items-center gap-3 border-b border-line bg-porcelain px-4 py-3">
          <button className="rounded-md border border-line px-3 py-1.5 text-sm md:hidden" type="button" onClick={() => setOpen((value) => !value)}>
            Menu
          </button>
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-[0.14em] text-ink/55">{organizationName ?? "PLU"}</p>
            <nav aria-label="Breadcrumb" className="truncate text-sm text-ink/80">
              {crumbs.map((crumb, index) => (
                <span key={crumb.href}>
                  {index > 0 ? <span className="px-1 text-ink/35">/</span> : null}
                  <Link href={crumb.href}>{crumb.label}</Link>
                </span>
              ))}
            </nav>
          </div>
          <div className="ms-auto flex items-center gap-2">
            <form action={setDirectionAction}>
              <input type="hidden" name="return" value={pathname} />
              <input type="hidden" name="dir" value="ltr" />
              <button className="rounded-md px-2 py-1.5 text-sm hover:bg-paper" type="submit">
                English
              </button>
            </form>
            <form action={setDirectionAction}>
              <input type="hidden" name="return" value={pathname} />
              <input type="hidden" name="dir" value="rtl" />
              <button className="rounded-md px-2 py-1.5 text-sm hover:bg-paper" type="submit">
                العربية
              </button>
            </form>
          </div>
        </header>
        {synthetic ? (
          <p className="border-b border-gold/60 bg-porcelain px-4 py-2 text-sm text-ink/80">
            Synthetic development organization. Figures on this screen are not client performance.
          </p>
        ) : null}
        <div className="px-4 py-6 md:px-8">{children}</div>
      </div>
    </div>
  );
}

function crumbsFor(pathname: string, links: ShellLink[]) {
  if (pathname.startsWith("/studio/equations/")) {
    return [
      { href: "/", label: "Dashboard" },
      { href: "/studio/equations", label: "Equations" },
      { href: pathname, label: "Equation" },
    ];
  }
  if (pathname.startsWith("/studio/coverage")) {
    return [
      { href: "/", label: "Dashboard" },
      { href: "/studio/coverage", label: "Coverage" },
    ];
  }
  if (pathname.startsWith("/studio/columns")) {
    return [
      { href: "/", label: "Dashboard" },
      { href: "/studio/columns", label: "Columns" },
    ];
  }
  if (pathname.startsWith("/studio/equations")) {
    return [
      { href: "/", label: "Dashboard" },
      { href: "/studio/equations", label: "Equations" },
    ];
  }
  if (pathname.startsWith("/crm/leads/")) {
    return [
      { href: "/", label: "Dashboard" },
      { href: "/crm/leads", label: "Leads" },
      { href: pathname, label: "Lead" },
    ];
  }
  if (pathname.startsWith("/crm/customers/")) {
    return [
      { href: "/", label: "Dashboard" },
      { href: "/crm/customers", label: "Customers" },
      { href: pathname, label: "Profile" },
    ];
  }
  if (pathname.startsWith("/crm")) {
    const label = pathname.includes("inbox") ? "Inbox" : pathname.includes("tickets") ? "Tickets" : pathname.includes("channels") ? "Channels" : pathname.includes("notifications") ? "Notifications" : pathname.includes("follow-ups") ? "Follow-ups" : pathname.includes("tasks") ? "Tasks" : pathname.includes("pipeline") ? "Pipeline" : pathname.includes("leads") ? "Leads" : pathname.includes("contacts") ? "Contacts" : pathname.includes("analytics") ? "Analytics" : pathname.includes("operations") ? "Operations" : pathname.includes("settings") ? "Organization" : pathname.includes("admin") ? "Access" : "Customers";
    return [
      { href: "/", label: "Dashboard" },
      { href: pathname, label },
    ];
  }
  if (pathname.startsWith("/exchange")) {
    return [
      { href: "/", label: "Dashboard" },
      { href: "/exchange", label: "Data exchange" },
    ];
  }
  if (pathname.startsWith("/sales")) {
    return [
      { href: "/", label: "Dashboard" },
      { href: "/sales", label: "Sales" },
      { href: pathname, label: pathname === "/sales" ? "Overview" : "Workspace" },
    ];
  }
  if (pathname.startsWith("/finance")) {
    return [
      { href: "/", label: "Dashboard" },
      { href: "/finance", label: "Finance" },
      { href: pathname, label: pathname === "/finance" ? "Overview" : "Workspace" },
    ];
  }
  const current = links.find((link) => link.href === pathname);
  return [{ href: "/", label: current?.label ?? "Dashboard" }];
}
