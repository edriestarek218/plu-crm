"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import {
  Bell, BriefcaseBusiness, Building2, ChartNoAxesCombined, ChevronDown, ChevronRight, CircleDollarSign, Crown, Handshake, Headphones,
  LayoutDashboard, ListChecks, Megaphone, Menu, Pin, Search, Settings, SlidersHorizontal, Truck, Users, X,
} from "lucide-react";
import { logoutAction, setDirectionAction, setSidebarAction } from "@/app/actions";
import { globalSearchAction, markNotificationReadShellAction, setWorkspaceAction } from "@/app/shell-actions";
import { IconButton } from "@/components/ui/icon-button";
import { Popover } from "@/components/ui/popover";
import { translator } from "@/lib/i18n";
import { activeItem, breadcrumbs, type NavEntry } from "@/lib/nav-path";

export type ShellNotification = { id: string; body: string; kind: string; href: string; createdAt: string; read: boolean };
type SearchHit = Awaited<ReturnType<typeof globalSearchAction>>[number];

const icons = { Dashboard: LayoutDashboard, "My Work": ListChecks, Customers: Building2, Sales: BriefcaseBusiness, Service: Headphones, Finance: CircleDollarSign, Reports: ChartNoAxesCombined, Employees: Users, Owner: Crown, Operations: Truck, Marketing: Megaphone, Partners: Handshake, Settings, Studio: SlidersHorizontal };

export function Shell({
  productName, brand, organizationName, synthetic, userName, roleLabel, collapsed, rtl, items, workspaces, workspace, notifications, children,
}: {
  productName: string;
  /** Organization brand; colours are validated #rrggbb values from brand_settings. */
  brand: { logoUrl: string | null; primary: string | null; accent: string | null };
  organizationName: string | null; synthetic: boolean; userName: string; roleLabel: string; collapsed: boolean; rtl: boolean;
  /** Entries visible to this user, already narrowed by the workspace focus. */
  items: NavEntry[];
  workspaces: { key: string; label: string }[];
  workspace: string | null;
  notifications: { enabled: boolean; unread: number; items: ShellNotification[] };
  children: React.ReactNode;
}) {
  const path = usePathname();
  const t = translator(rtl ? "ar" : "en");
  const drawer = useRef<HTMLDialogElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  // A manual open/close choice is tied to the page it was made on, so navigating falls back to the active group.
  const [choice, setChoice] = useState<{ path: string; name: string } | null>(null);
  const group = choice && choice.path === path ? choice.name : null;
  const current = activeItem(items, path);
  const inbox = items.find((item) => item.href === "/crm/inbox");
  const rail = items.filter((item) => !item.railHidden);
  const groups = [...new Set(rail.map((item) => item.group))];
  const crumbs = breadcrumbs(items, path);
  const initials = userName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("");
  const avatar = <b className="avatar" aria-hidden="true">{initials}</b>;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && event.target.closest("input,textarea,select,[contenteditable=true]");
      if ((event.key === "k" && (event.ctrlKey || event.metaKey)) || (event.key === "/" && !typing)) {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  function navigation(mobile: boolean) {
    return <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <div className="rail-brand">{brand.logoUrl ? <img src={brand.logoUrl} alt="" className="h-8 w-8 rounded object-contain" /> : null}<b>{productName}</b><span>Powered by ScorTech</span></div>
      <nav aria-label="Workspaces">{groups.map((name) => {
        const entries = rail.filter((item) => item.group === name);
        const Icon = icons[name as keyof typeof icons] || Settings;
        const open = (group ?? current?.group) === name;
        const active = current?.group === name;
        return <div key={name} className="rail-group" data-active={active}>{entries.length === 1
          ? <Link href={entries[0].href} aria-current={current?.href === entries[0].href ? "page" : undefined} title={t(name)} onClick={() => drawer.current?.close()}><Icon aria-hidden="true" /><span>{t(name)}</span></Link>
          : <>
            <button type="button" aria-expanded={open} title={t(name)} onClick={() => setChoice({ path, name: open ? "" : name })}><Icon aria-hidden="true" /><span>{t(name)}</span><ChevronDown className="caret" aria-hidden="true" /></button>
            {open && <div className="subnav">{entries.map((item) => <Link key={item.href} href={item.href} aria-current={current?.href === item.href ? "page" : undefined} onClick={() => drawer.current?.close()}>{t(item.label)}</Link>)}</div>}
          </>}</div>;
      })}</nav>
      <div className="rail-foot">{mobile
        ? <button type="button" onClick={() => drawer.current?.close()}><X aria-hidden="true" /><span>{t("Close")}</span></button>
        : <form action={setSidebarAction}><input type="hidden" name="return" value={path} /><input type="hidden" name="collapsed" value={String(!collapsed)} /><button title={t(collapsed ? "Pin navigation" : "Unpin navigation")}><Pin aria-hidden="true" /><span>{t(collapsed ? "Pin navigation" : "Unpin navigation")}</span></button></form>}
      </div>
    </>;
  }

  const brandStyle = { ...(brand.primary ? { "--emerald": brand.primary } : {}), ...(brand.accent ? { "--color-gold": brand.accent } : {}) } as React.CSSProperties;
  return <div className="app-frame" style={brandStyle}>
    <a className="skip-link" href="#workspace">{t("Skip to content")}</a>
    <aside data-sidebar data-collapsed={collapsed} className="app-rail">{navigation(false)}</aside>
    <dialog ref={drawer} className="drawer app-rail" aria-label={t("Menu")}>{navigation(true)}</dialog>
    <header className="app-bar">
      <IconButton className="mobile-trigger" label={t("Menu")} onClick={() => drawer.current?.showModal()}><Menu aria-hidden="true" /></IconButton>
      <nav aria-label="Breadcrumb" className="crumbs">
        <ol>
          <li className="crumb-org">{organizationName ?? productName}</li>
          {crumbs.map((crumb, index) => {
            const last = index === crumbs.length - 1;
            return <li key={`${crumb.label}-${index}`}>
              <ChevronRight className="crumb-sep" aria-hidden="true" />
              {crumb.href && !last ? <Link href={crumb.href}>{t(crumb.label)}</Link> : <span aria-current={last ? "page" : undefined}>{t(crumb.label)}</span>}
            </li>;
          })}
        </ol>
      </nav>
      <div className="bar-tools">
        {inbox ? (
          <Link href={inbox.href} aria-current={path === inbox.href ? "page" : undefined} className="shrink-0 whitespace-nowrap px-2 text-sm font-semibold text-leaf">
            {t(inbox.label)}
          </Link>
        ) : null}
        <button type="button" className="search-trigger" aria-label={t("Search records and pages")} data-tip="Ctrl K" onClick={() => setSearchOpen(true)}>
          <Search aria-hidden="true" /><span>{t("Search")}</span><kbd>Ctrl K</kbd>
        </button>
        {notifications.enabled ? <NotificationMenu notifications={notifications} t={t} /> : null}
        <ProfileMenu userName={userName} roleLabel={roleLabel} organizationName={organizationName} avatar={avatar} rtl={rtl} path={path} workspaces={workspaces} workspace={workspace} t={t} />
      </div>
    </header>
    <div id="workspace" tabIndex={-1} className="workspace">{synthetic && <small className="environment">{t("Demo workspace")}</small>}{children}</div>
    {searchOpen ? <CommandSearch items={items} t={t} onClose={() => setSearchOpen(false)} /> : null}
  </div>;
}

function NotificationMenu({ notifications, t }: { notifications: { unread: number; items: ShellNotification[] }; t: (s: string) => string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [read, setRead] = useState<Set<string>>(new Set());
  const unread = Math.max(0, notifications.unread - notifications.items.filter((item) => !item.read && read.has(item.id)).length);
  const label = unread ? `${t("Notifications")}, ${unread} ${t("unread")}` : t("Notifications");
  return <Popover label={t("Notifications")} align="end" className="notify-panel" trigger={(props) => (
    <IconButton {...props} label={label} className="notify-trigger">
      <Bell aria-hidden="true" />{unread ? <span className="badge" aria-hidden="true">{unread > 99 ? "99+" : unread}</span> : null}
    </IconButton>
  )}>
    {(close) => <>
      <div className="popover-head"><strong>{t("Notifications")}</strong>{unread ? <span className="muted">{unread} {t("unread")}</span> : null}</div>
      {notifications.items.length ? <ul className="notify-list">{notifications.items.map((item) => {
        const isRead = item.read || read.has(item.id);
        return <li key={item.id} data-unread={!isRead}>
          <Link href={item.href} onClick={close}><span>{item.body || item.kind}</span><small>{new Date(item.createdAt).toLocaleString()}</small></Link>
          {!isRead ? <button type="button" className="link-btn" disabled={pending} onClick={() => start(async () => {
            const result = await markNotificationReadShellAction(item.id);
            if (result.ok) {
              setRead((prev) => new Set(prev).add(item.id));
              router.refresh();
            }
          })}>{t("Mark read")}</button> : null}
        </li>;
      })}</ul> : <p className="popover-empty">{t("No notifications.")}</p>}
      <Link className="popover-foot" href="/crm/notifications" onClick={close}>{t("View all notifications")}</Link>
    </>}
  </Popover>;
}

function ProfileMenu({ userName, roleLabel, organizationName, avatar, rtl, path, workspaces, workspace, t }: {
  userName: string; roleLabel: string; organizationName: string | null; avatar: React.ReactNode; rtl: boolean; path: string;
  workspaces: { key: string; label: string }[]; workspace: string | null; t: (s: string) => string;
}) {
  return <Popover label={t("Profile")} align="end" role="dialog" className="profile-panel" trigger={(props) => (
    <IconButton {...props} label={`${t("Profile")}: ${userName}`} className="profile-trigger">{avatar}</IconButton>
  )}>
    <div className="profile-id"><strong>{userName}</strong><span>{roleLabel}</span>{organizationName ? <span>{organizationName}</span> : null}</div>
    {workspaces.length > 1 ? <form action={setWorkspaceAction} className="profile-workspace">
      <input type="hidden" name="return" value={path} />
      <label>{t("Workspace")}
        <select name="workspace" defaultValue={workspace ?? ""} onChange={(event) => event.currentTarget.form?.requestSubmit()}>
          <option value="">{t("All workspaces")}</option>
          {workspaces.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
        </select>
      </label>
      <noscript><button>{t("Workspace")}</button></noscript>
    </form> : null}
    <form action={setDirectionAction}>
      <input type="hidden" name="return" value={path} /><input type="hidden" name="dir" value={rtl ? "ltr" : "rtl"} />
      <button className="menu-item" lang={rtl ? "en" : "ar"}>{t("Language")}: {rtl ? "English" : "العربية"}</button>
    </form>
    <Link className="menu-item" href="/account/password">{t("Change password")}</Link>
    <form action={logoutAction}><button className="menu-item">{t("Sign out")}</button></form>
  </Popover>;
}

function CommandSearch({ items, t, onClose }: { items: NavEntry[]; t: (s: string) => string; onClose: () => void }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [records, setRecords] = useState<{ q: string; hits: SearchHit[] } | null>(null);
  const [active, setActive] = useState(0);
  const term = query.trim().toLowerCase();
  const pages = items.filter((item) => !term || t(item.label).toLowerCase().includes(term) || t(item.group).toLowerCase().includes(term)).slice(0, term ? 8 : 6);
  const hits = records && records.q === query.trim() ? records.hits : [];
  const searching = query.trim().length >= 2 && (!records || records.q !== query.trim());
  const options = [
    ...pages.map((item) => ({ key: `p:${item.href}`, href: item.href, label: t(item.label), detail: t(item.group) })),
    ...hits.map((hit) => ({ key: `r:${hit.href}:${hit.label}`, href: hit.href, label: hit.label, detail: `${t(hit.kind)}${hit.detail ? ` · ${hit.detail}` : ""}` })),
  ];

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const result = await globalSearchAction(q);
      if (!stale) setRecords({ q, hits: result });
    }, 220);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query]);

  function go(href: string) {
    dialog.current?.close();
    onClose();
    router.push(href);
  }

  return <dialog ref={dialog} className="plu-dialog command" aria-label={t("Search records and pages")} onClose={onClose}>
    <div className="command-input">
      <Search aria-hidden="true" />
      <input
        autoFocus
        role="combobox"
        aria-expanded={options.length > 0}
        aria-controls="command-results"
        aria-activedescendant={options[active] ? `cmd-${active}` : undefined}
        aria-label={t("Search records and pages")}
        placeholder={t("Search records and pages")}
        value={query}
        onChange={(event) => { setQuery(event.target.value); setActive(0); }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") { event.preventDefault(); setActive((index) => Math.min(index + 1, options.length - 1)); }
          if (event.key === "ArrowUp") { event.preventDefault(); setActive((index) => Math.max(index - 1, 0)); }
          if (event.key === "Enter" && options[active]) { event.preventDefault(); go(options[active].href); }
        }}
      />
      <IconButton label={t("Close")} onClick={() => dialog.current?.close()}><X aria-hidden="true" /></IconButton>
    </div>
    <ul id="command-results" role="listbox" aria-label={t("Search records and pages")} className="command-results">
      {pages.length ? <li role="presentation" className="command-group">{t("Pages")}</li> : null}
      {options.map((option, index) => <Fragment key={option.key}>
        {index === pages.length && hits.length ? <li role="presentation" className="command-group">{t("Records")}</li> : null}
        <li id={`cmd-${index}`} role="option" aria-selected={index === active} onMouseEnter={() => setActive(index)} onClick={() => go(option.href)}>
          <span>{option.label}</span><small>{option.detail}</small>
        </li>
      </Fragment>)}
    </ul>
    <p className="command-status" role="status">
      {searching ? t("Searching") : query.trim().length < 2 ? t("Type at least two characters to search records.") : !options.length ? t("No matches.") : null}
    </p>
  </dialog>;
}
